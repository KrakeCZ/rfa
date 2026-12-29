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


def hybrid_recipe(model):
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

    head = helper.make_model(helper.make_graph([
        node('Split', ['packed', 'sizes'], [feature, 'residual'], axis=1),
        conv, node('Add', [conv.output[0], 'residual'], ['sum']), divisor,
        node('Div', ['sum', divisor.output[0]], ['scaled']),
        node('Transpose', ['scaled'], ['result'], perm=[0, 2, 3, 1])],
        'BRVE reconstruction', [info('packed', 28)], list(g.output),
        [*g.initializer[-2:], numpy_helper.from_array(np.array([24, 4], np.int64), 'sizes')]),
        opset_imports=list(trunk.opset_import), ir_version=trunk.ir_version)

    # Conv operates independently on the three frames. Select the middle
    # features before reconstruction, avoiding both unused output frames.
    centre = gather.input[1]
    del g.node[-7:]
    del g.initializer[-2:]
    del g.output[:]
    g.node.extend([
        node('Constant', [], ['centreIndex'], value=numpy_helper.from_array(np.array([1], np.int64))),
        node('Gather', [feature, 'centreIndex'], ['middle'], axis=0),
        node('Gather', [skip, centre], ['residual'], axis=1),
        node('Concat', ['middle', 'residual'], ['packed'], axis=1)])
    g.output.append(info('packed', 28))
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

    return dict(trunk=recipe(trunk, [(g.node[0], g.node[-5]), (g.initializer[0], g.initializer[-1])]),
                head=recipe(head, [(head.graph.initializer[0], head.graph.initializer[1])]))
