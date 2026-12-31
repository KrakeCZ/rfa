"""Remove BRVE export-time casts that require an unavailable double kernel."""
import numpy as np
from onnx import TensorProto, helper, numpy_helper


def fold_brve_constants(model):
    nodes = model.graph.node
    # Only fold literal constants in the pinned BRVE export. In particular
    # never evaluate or embed initializer tensors from the checkpoint.
    constants = {n.output[0]: n.attribute[0].t for n in nodes
                 if n.op_type == 'Constant' and not n.domain and n.attribute[0].name == 'value'}
    folded = set()
    bounds = 0
    for node in nodes:
        if node.domain or node.op_type != 'Cast' or node.input[0] not in constants:
            continue
        literal = constants[node.input[0]]
        target = next(a.i for a in node.attribute if a.name == 'to')
        value = numpy_helper.to_array(literal)
        if literal.data_type == TensorProto.DOUBLE and target == TensorProto.FLOAT:
            if value.size != 1 or value.item() not in (-1, 1):
                raise ValueError('Unexpected BRVE clipping bound')
            value = value.astype(np.float32)
            bounds += 1
        elif literal.data_type != TensorProto.INT64 or target != TensorProto.INT64:
            continue
        folded.add(node.input[0])
        node.CopyFrom(helper.make_node('Constant', [], list(node.output), name=node.name,
                                      value=numpy_helper.from_array(value)))
    if bounds != 240:
        raise ValueError(f'Expected 240 BRVE clipping bounds, got {bounds}')
    used = {name for node in nodes for name in node.input} | {out.name for out in model.graph.output}
    unused = folded - used
    kept = [node for node in nodes if node.output[0] not in unused]
    del nodes[:]
    nodes.extend(kept)


def hybrid_recipe(model, extended=False, deep=False, centre_only=False):
    """Build two graphs as slices of the verified model plus weight-free literals."""
    import base64
    import hashlib
    import onnx
    from copy import deepcopy

    full = model.SerializeToString()
    trunk = deepcopy(model)
    g = trunk.graph
    conv, reshape, add, divisor, divide, gather, transpose = g.node[-7:]
    assert conv.name == '/generator/conv_out/Conv' and gather.name == '/Gather'
    assert list(conv.input[1:]) == [t.name for t in g.initializer[-2:]]
    assert list(g.initializer[-2].dims) == [4, 24, 3, 3]
    feature, skip = conv.input[0], add.input[0]
    node = helper.make_node
    def info(name, channels):
        return helper.make_tensor_value_info(name, TensorProto.FLOAT, [1, channels, 128, 128])

    # The last decoder block is frame-local. Pass its two input maps
    # for the centre frame only. Its channel attention reduces spatial axes.
    before, after = [], []
    cut = 77 if extended else 7
    if centre_only:
        assert not deep and not extended
        cut = 1232
        fusion = g.node[-cut-1].output[0]
        assert fusion == '/generator/fusion/Add_output_0'
        decoder = list(g.node[-cut:-7])
        # Only the middle frame is used after fusion. The stage2 operations
        # are independent along the batch axis, including channel attention.
        assert all('/stage2/' in n.name or n.op_type == 'Constant' for n in decoder)
        maps, extra, params = [fusion], [g.node[0], g.node[1], g.node[19], *decoder], 126
    elif deep:
        # Keep the original three-frame temporal work on CPU. The last
        # two resolutions operate independently on each batch item.
        assert extended
        cut = 385
        decoder = list(g.node[-cut:-7])
        low, skip1, fusion = [g.node[i].output[0] for i in (-386, -1164, -1233)]
        assert decoder[0].input[0] == low and decoder[-1].output[0] == feature
        maps, sizes, params = [low, skip1, fusion], [12, 24, 24, 4], 38
        alias = g.node[0]
        assert alias.name == 'Identity_3897' and alias.input[0] == g.initializer[-16].name
        extra = [alias, g.node[-13345], *decoder]
        # Reinterpret the 48x64x64 plane as 12x128x128 for transport only.
        def reshape(source, target, shape):
            key = target + '_shape'
            return [node('Constant', [], [key], value=numpy_helper.from_array(np.array(shape, np.int64))),
                    node('Reshape', [source, key], [target])]
        before = reshape('middleLow', 'middle', [1, 12, 128, 128])
        after = reshape('lowPacked', low, [1, 48, 64, 64])
    elif extended:
        decoder = list(g.node[-77:-7])
        left, right = g.node[-78].output[0], g.node[-1233].output[0]
        assert decoder[-1].output[0] == feature and decoder[-1].input[1] == right
        assert decoder[-2].input[1] == left
        minus_one = g.node[-13345]
        assert numpy_helper.to_array(minus_one.attribute[0].t).item() == -1
        maps, extra, params = [left, right], [minus_one, *decoder], 8
    else:
        maps, extra, params = [feature], [], 2
    if not deep:
        sizes = [24]*len(maps)+[4]
    outputs = ['lowPacked', *maps[1:]] if deep else maps
    channels = sum(sizes)
    head = helper.make_model(helper.make_graph([
        node('Split', ['packed', 'sizes'], [*outputs, 'residual'], axis=1), *after,
        *extra, conv, node('Add', [conv.output[0], 'residual'], ['sum']), divisor,
        node('Div', ['sum', divisor.output[0]], ['scaled']),
        node('Transpose', ['scaled'], ['result'], perm=[0, 2, 3, 1])],
        'BRVE reconstruction', [info('packed', channels)], list(g.output),
        [*g.initializer[-params:], numpy_helper.from_array(np.array(sizes, np.int64), 'sizes')]),
        opset_imports=list(trunk.opset_import), ir_version=trunk.ir_version)

    centre = gather.input[1]
    del g.node[-cut:]
    if centre_only:
        del g.node[:2]
    elif deep:
        del g.node[0]
    last_cpu = g.node[-1]
    del g.initializer[-params:]
    del g.output[:]
    names = ['middle', 'skip1', 'fusion'] if deep else ['middle', 'fusion'][:len(maps)]
    gathered = ['middleLow', *names[1:]] if deep else names
    pack = [
        node('Constant', [], ['centreIndex'], value=numpy_helper.from_array(np.array([1], np.int64))),
        *(node('Gather', [source, 'centreIndex'], [name], axis=0) for source,name in zip(maps,gathered)), *before,
        node('Gather', [skip, centre], ['residual'], axis=1),
        node('Concat', [*names, 'residual'], ['packed'], axis=1)]
    g.node.extend(pack)
    # Strict verification keeps all original nodes, parameters and result.
    # A second output exposes exactly the same features as the split trunk.
    checked = deepcopy(model)
    original = model.graph
    checked.graph.node.extend(pack)
    checked.graph.output.append(info('packed', channels))
    onnx.checker.check_model(checked)
    g.output.append(info('packed', channels))
    onnx.checker.check_model(trunk)
    onnx.checker.check_model(head)

    def recipe(part, spans):
        binary = part.SerializeToString()
        pieces = []
        cursor = 0
        for first, last in spans:
            start = full.index(first.SerializeToString())
            end = full.index(last.SerializeToString(), start) + len(last.SerializeToString())
            pos = binary.index(full[start:end], cursor)
            pieces.extend([base64.b64encode(binary[cursor:pos]).decode(), [start, end]])
            cursor = pos + end - start
        pieces.append(base64.b64encode(binary[cursor:]).decode())
        if sum(len(s) for s in pieces if isinstance(s, str)) > 4096:
            raise ValueError('Unexpected data outside shared BRVE spans')
        return dict(parts=pieces, digest=hashlib.sha256(binary).hexdigest())

    spans = [(decoder[0], conv)] if extended or centre_only else []
    spans.append((head.graph.initializer[0], head.graph.initializer[-2]))
    return dict(trunk=recipe(trunk, [(g.node[0], last_cpu), (g.initializer[0], g.initializer[-1])]),
                checked=recipe(checked, [(original.node[0], original.node[-1]),
                                         (original.initializer[0], original.initializer[-1])]),
                head=recipe(head, spans))
