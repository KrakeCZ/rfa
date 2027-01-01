"""Isolate BRVE convolutions 1–11. Only local, verified LLRVD weights."""

import argparse
import json
from pathlib import Path

import onnx
from brve_sign import evaluate, verified_model
from onnx import TensorProto, helper


def split_pool(model):
    """Match WASM's vertical pairs before horizontal pairs on even feature maps."""
    nodes = []
    count = 0
    for n in model.graph.node:
        if n.op_type != "AveragePool":
            nodes.append(n)
            continue
        attrs = {a.name: helper.get_attribute_value(a) for a in n.attribute}
        if attrs != {
            "kernel_shape": [2, 2],
            "strides": [2, 2],
            "pads": [0] * 4,
            "ceil_mode": 0,
            "count_include_pad": 1,
        }:
            raise ValueError("Unexpected pooling configuration")
        mid = n.output[0] + "_vertical"
        for label, x, y, shape in (
            ("vertical", n.input[0], mid, [2, 1]),
            ("horizontal", mid, n.output[0], [1, 2]),
        ):
            nodes.append(
                helper.make_node(
                    "AveragePool",
                    [x],
                    [y],
                    name=n.name + "_" + label,
                    **{**attrs, "kernel_shape": shape, "strides": shape},
                )
            )
        count += 1
    del model.graph.node[:]
    model.graph.node.extend(nodes)
    onnx.checker.check_model(model)
    return count


def probe(path):
    model = verified_model(path)
    g = model.graph
    convs = [n for n in g.node if n.op_type == "Conv" and "/binary_conv/" in n.name][
        :11
    ]
    outputs = {}
    for conv, label, stride in zip(
        convs,
        [
            "main.2.0",
            "main.2.1",
            "main.2.2",
            "encoder_level1.0",
            "down12",
            "encoder_level2.0",
            "encoder_level2.1",
            "encoder_level2.2",
            "down23",
            "encoder_level3.0",
            "encoder_level3.1",
        ],
        [1, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1],
        strict=True,
    ):
        attrs = {a.name: helper.get_attribute_value(a) for a in conv.attribute}
        if (
            not conv.name.endswith("/" + label + "/binary_conv/Conv")
            or attrs["strides"] != [stride] * 2
            or attrs["pads"] != [1] * 4
            or attrs["kernel_shape"] != [3, 3]
            or attrs["group"] != 1
            or attrs["dilations"] != [1, 1]
            or len(conv.input) != stride + 1
        ):
            raise ValueError("Unexpected BRVE convolution")
        for name in [*conv.input, conv.output[0]]:
            outputs[name] = 1 if name in conv.input[2:] else 4
    needed = set(outputs)
    nodes = []
    for n in reversed(g.node):
        if needed.intersection(n.output):
            nodes.append(n)
            needed.update(n.input)
    params = [p for p in g.initializer if p.name in needed]
    del g.node[:]
    g.node.extend(reversed(nodes))
    del g.initializer[:]
    g.initializer.extend(params)
    del g.output[:]
    for name, rank in outputs.items():
        g.output.append(
            helper.make_tensor_value_info(name, TensorProto.FLOAT, [None] * rank)
        )
    onnx.checker.check_model(model)
    return model.SerializeToString()


def segments(data):
    """Split after each binary convolution, carrying skips and attention forward."""
    model = onnx.load_from_string(data)
    g = model.graph
    convs = [n for n in g.node if n.op_type == "Conv" and "/binary_conv/" in n.name]
    start = 0
    for end, conv in enumerate(g.node):
        if conv not in convs:
            continue
        nodes = list(g.node[start : end + 1])
        used = {x for n in nodes for x in n.input}
        future = {x for n in g.node[end + 1 :] for x in n.input}
        # Scalar shape constants may be shared across cuts.
        constants = [
            n for n in g.node[:start] if n.op_type == "Constant" and n.output[0] in used
        ]
        params = [p for p in g.initializer if p.name in used]
        inputs = (
            used
            - {x for n in constants + nodes for x in n.output}
            - {p.name for p in params}
        )
        outputs = [*conv.input, conv.output[0]]
        outputs.extend(
            x
            for n in nodes
            if n.op_type != "Constant"
            for x in n.output
            if x in future and x not in outputs
        )

        def info(x, bias=conv.input[2:]):
            if x == "frames":
                return g.input[0]
            return helper.make_tensor_value_info(
                x, TensorProto.FLOAT, [None] * (1 if x in bias else 4)
            )

        part = onnx.ModelProto()
        part.CopyFrom(model)
        part.graph.CopyFrom(
            helper.make_graph(
                constants + nodes,
                conv.name,
                [info(x) for x in sorted(inputs)],
                [info(x) for x in outputs],
                params,
            )
        )
        onnx.checker.check_model(part)
        yield part.SerializeToString()
        start = end + 1


def split_stem(parts):
    """Replace the pinned LLRVD feature convolution, retaining its LeakyRelu."""
    model, first = [onnx.load_from_string(data) for data in parts[:2]]
    g = model.graph
    conv = g.node[17]
    attrs = {a.name: helper.get_attribute_value(a) for a in conv.attribute}
    if (
        conv.name != "/generator/feat_extract/main/main.0/Conv"
        or conv.input[0] != g.node[16].output[0]
        or first.graph.node[17] != conv
        or attrs
        != {
            "kernel_shape": [3, 3],
            "strides": [1, 1],
            "pads": [1] * 4,
            "dilations": [1, 1],
            "group": 1,
        }
    ):
        raise ValueError("Unexpected feature convolution")
    weights, bias = [
        onnx.numpy_helper.to_array(next(t for t in g.initializer if t.name == name))
        for name in conv.input[1:]
    ]
    scale = float(onnx.numpy_helper.to_array(g.node[4].attribute[0].t))
    if weights.shape != (24, 4, 3, 3) or bias.shape != (24,) or scale != 48.75:
        raise ValueError("Unexpected feature parameters")
    name = conv.output[0]
    nodes = [
        n for i, n in enumerate(first.graph.node) if i >= 18 or n.op_type == "Constant"
    ]
    del first.graph.node[:]
    first.graph.node.extend(nodes)
    del first.graph.input[:]
    info = helper.make_tensor_value_info(name, TensorProto.FLOAT, [3, 24, 128, 128])
    first.graph.input.append(info)
    g.output.append(info)
    for i, part in enumerate([model, first]):
        onnx.checker.check_model(part)
        parts[i] = part.SerializeToString()
    return {
        "name": name,
        "weights": weights.flatten().tolist(),
        "bias": bias.tolist(),
        "scale": scale,
    }


def attention_inputs(parts):
    # The last cut ends at Conv, so it has no outgoing attention branch.
    reference = onnx.load_from_string(parts[0])
    specs = {}
    for layer in (1, 2, 3, 4, 6, 7, 8, 10):
        part = onnx.load_from_string(parts[layer])
        g = part.graph
        (conv,) = [n for n in g.node if n.op_type == "Conv" and "/daca/" in n.name]
        (sigmoid,) = [n for n in g.node if n.op_type == "Sigmoid"]
        (sign,) = [
            n for n in g.node if n.op_type == "Sign" and "/binary_conv/" not in n.name
        ]
        weights = onnx.numpy_helper.to_array(
            next(t for t in g.initializer if t.name == conv.input[1])
        )
        producer = {x: n for n in g.node for x in n.output}
        transpose = producer[conv.input[0]]
        concat = producer[transpose.input[0]]
        if (
            transpose.op_type != "Transpose"
            or concat.op_type != "Concat"
            or [producer[x].op_type for x in concat.input]
            != ["Squeeze", "ReduceMean", "Sqrt"]
            or producer[producer[concat.input[1]].input[0]].input[0] != sign.input[0]
        ):
            raise ValueError("Unexpected DACA statistics order or source")
        name = sigmoid.output[0]
        if weights.shape != (1, 3, 3) or name not in [v.name for v in g.output]:
            raise ValueError("Unexpected attention layout")
        g.output.append(
            helper.make_tensor_value_info(sign.input[0], TensorProto.FLOAT, [None] * 4)
        )
        reference.graph.output.append(
            helper.make_tensor_value_info(name, TensorProto.FLOAT, [None] * 4)
        )
        onnx.checker.check_model(part)
        parts[layer] = part.SerializeToString()
        specs[str(layer)] = {
            "input": sign.input[0],
            "name": name,
            "weights": weights.flatten().tolist(),
        }
    onnx.checker.check_model(reference)
    parts[0] = reference.SerializeToString()
    return specs


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("weights", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--chain",
        choices=["native", "blocked", "stem", "daca", "pool"],
        help="Feed each WebGPU result to the next segment.",
    )
    mode.add_argument(
        "--gpu-inputs",
        action="store_true",
        help="Use operands produced by the ONNX WebGPU session.",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=3,
        help="Unsigned 32-bit seed for dark and bright in chain mode",
    )
    args = parser.parse_args()
    if not 0 <= args.seed < 2**32 or (not args.chain and args.seed != 3):
        parser.error("Use --chain and a uint32 seed")
    script = Path(__file__).with_suffix(".js").read_text()
    if args.chain:
        data = probe(args.weights)
        parts = [data, *segments(data)]
        if len(parts) != 12:
            raise ValueError("Unexpected segment count")
        stem = split_stem(parts) if args.chain in ("stem", "daca", "pool") else None
        attention = attention_inputs(parts) if args.chain in ("daca", "pool") else {}
        if args.chain == "pool":
            for k in (6, 10):
                part = onnx.load_from_string(parts[k])
                if split_pool(part) != 1:
                    raise ValueError("Expected one pool per downsampling stage")
                parts[k] = part.SerializeToString()
        rows = evaluate(
            args.weights,
            script,
            lambda _: b"".join(parts),
            {
                "attention": attention,
                "seed": args.seed,
                "stem": stem,
                "chain": args.chain,
                "sizes": list(map(len, parts)),
            },
        )
    else:
        rows = evaluate(args.weights, script, probe, args.gpu_inputs)
    print(
        json.dumps(
            {
                "chain": args.chain,
                "seed": args.seed,
                "gpuInputs": bool(args.gpu_inputs or args.chain),
                "results": rows,
            },
            indent=2,
        )
    )
    expected = [
        (s, k) for s in ("sign", "dark", "flat", "bright") for k in range(1, 12)
    ]
    if [(r["sample"], r["layer"]) for r in rows] != expected or any(
        r["total"]
        != (1179648 if r["layer"] <= 4 else 589824 if r["layer"] <= 8 else 294912)
        for r in rows
    ):
        raise SystemExit("Incomplete BRVE convolution probe")
    if args.chain in ("daca", "pool") and any(
        bool(r.get("attention")) != (r["layer"] in (1, 2, 3, 4, 6, 7, 8, 10))
        for r in rows
    ):
        raise SystemExit("Incomplete DACA measurements")
    if args.chain in ("stem", "daca", "pool") and (
        any(
            r["stem"] != {"total": 1179648, "different": 0, "max": 0}
            for r in rows
            if r["layer"] == 1
        )
        or any(any(r["changes"]) for r in rows)
    ):
        raise SystemExit("Feature convolution or operands differ from WASM")
    if args.chain == "native":
        if any(r["nativeDifferent"] or r["nativeMax"] for r in rows):
            raise SystemExit("Native convolution differs from WASM")
    elif any(r["blocked"]["different"] or r["blocked"]["max"] for r in rows):
        raise SystemExit("Blocked convolution differs from WASM")
