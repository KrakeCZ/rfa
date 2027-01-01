"""Opt-in segmented BRVE test. No reference values enter the candidate path."""

import argparse
import json
from pathlib import Path

import numpy as np
import onnx
from brve_conv import probe, segments, split_pool, split_stem
from brve_sign import evaluate, verified_model
from onnx import helper


def weight_source(group, name):
    """Find the pinned binary kernel before scaling and clipping."""
    prefix = name.rsplit("/", 1)[0]
    (source,) = [
        n.input[0] for n in group if n.op_type == "Abs" and n.name == prefix + "/Abs"
    ]
    return source


def residual_before_bias(model):
    """Match the observed WASM order for the pinned 1x1 projections."""
    changed = 0
    graph = model.graph
    nodes = list(graph.node)
    for conv in list(nodes):
        if conv.op_type != "Conv" or "/conv_skip/" not in conv.name:
            continue
        (add,) = [n for n in nodes if n.op_type == "Add" and conv.output[0] in n.input]
        (bias,) = [t for t in graph.initializer if t.name == conv.input[2]]
        if (
            len(bias.dims) != 1
            or sum(bias.name in n.input for n in nodes) != 1
            or sum(conv.output[0] in n.input for n in nodes) != 1
        ):
            raise ValueError(f"Unexpected projection topology: {conv.name}")
        changed += 1
        del conv.input[2]
        channels = bias.dims[0]
        del bias.dims[:]
        bias.dims.extend([1, channels, 1, 1])
        out = add.output[0]
        add.output[0] = out + "_without_bias"
        nodes.insert(
            nodes.index(add) + 1,
            helper.make_node("Add", [add.output[0], bias.name], [out]),
        )
    del graph.node[:]
    graph.node.extend(nodes)
    return changed


def ordered_resize(model, side):
    """Expand the pinned 2x half-pixel resize into four ordered products."""
    graph = model.graph
    (op,) = [n for n in graph.node if n.op_type == "Resize"]
    attr = {a.name: helper.get_attribute_value(a) for a in op.attribute}
    if (
        attr["mode"] != b"linear"
        or attr["coordinate_transformation_mode"] != b"half_pixel"
    ):
        raise ValueError(op.name)
    offset = list(graph.node).index(op)
    ops = []
    pos = np.maximum(0, np.arange(side * 2, dtype=np.float32) * 0.5 - 0.25)
    lo = pos.astype(np.int64)
    frac = (pos - lo).astype(np.float32)
    frac[-1] = 0.5  # WASM splits the last pixel across coincident neighbours.
    for i, index in enumerate((lo, np.minimum(lo + 1, side - 1))):
        graph.initializer.append(onnx.numpy_helper.from_array(index, f"idx{i}"))
        ops.append(
            helper.make_node("Gather", [op.input[0], f"idx{i}"], [f"row{i}"], axis=2)
        )
    for k in range(4):
        y, x = divmod(k, 2)
        weights = (1 - frac, frac)
        graph.initializer.append(
            onnx.numpy_helper.from_array(weights[y][:, None] * weights[x], f"factor{k}")
        )
        ops.append(
            helper.make_node("Gather", [f"row{y}", f"idx{x}"], [f"corner{k}"], axis=3)
        )
        ops.append(helper.make_node("Mul", [f"corner{k}", f"factor{k}"], [f"term{k}"]))
    total = "term0"
    for k in range(1, 4):
        out = op.output[0] if k == 3 else f"sum{k}"
        ops.append(helper.make_node("Add", [total, f"term{k}"], [out]))
        total = out
    nodes = list(graph.node)
    nodes[offset : offset + 1] = ops
    del graph.node[:]
    graph.node.extend(nodes)


def build(path, ordered_weights=False, residual_first=False, resize=False):
    prefix = probe(path)
    stem = split_stem([prefix, next(segments(prefix))])
    model = verified_model(path)
    g = model.graph
    reference = model.SerializeToString()
    shapes = {
        v.name: v for v in onnx.shape_inference.infer_shapes(model).graph.value_info
    }
    params = {t.name: t for t in g.initializer}
    nodes = list(g.node)
    cuts = [
        i
        for i, n in enumerate(nodes)
        if n.op_type == "Conv" and "/binary_conv/" in n.name
    ]
    if len(cuts) != 120:
        raise ValueError("Unexpected topology")
    last = {x: i for i, n in enumerate(nodes) for x in n.input}
    constants = {n.output[0]: n for n in nodes if n.op_type in ("Constant", "Identity")}
    parts = [reference]
    configs = []
    start = 0
    projections = 0
    pools = 0
    for end in [*cuts, len(nodes)]:
        group = nodes[start:end]
        outputs = [
            x
            for n in group
            if n.op_type not in ("Constant", "Identity")
            for x in n.output
            if last.get(x, -1) > end
        ]
        config = {
            "downsample": any(
                n.op_type == "AveragePool"
                and ("/down12/" in n.name or "/down23/" in n.name)
                for n in group
            )
        }
        if end < len(nodes):
            conv = nodes[end]
            attr = {a.name: helper.get_attribute_value(a) for a in conv.attribute}
            kernel = attr["kernel_shape"][0]
            stride = attr["strides"][0]
            if (
                kernel not in (3, 5)
                or stride not in (1, 2)
                or attr
                != {
                    "pads": [kernel // 2] * 4,
                    "strides": [stride] * 2,
                    "kernel_shape": [kernel] * 2,
                    "group": 1,
                    "dilations": [1, 1],
                }
            ):
                raise ValueError(conv.name)
            config.update(
                inputs=list(conv.input),
                dst=conv.output[0],
                stride=stride,
                kernel=kernel,
            )
            outputs.extend(conv.input)
            if ordered_weights:
                name = conv.input[1]
                raw = weight_source(group, name)
                # The candidate receives original kernel values, never WASM results.
                constants[name] = helper.make_node("Identity", [raw], [name])
            for n in group:
                if n.op_type == "Sigmoid":
                    (sign,) = [
                        t
                        for t in group
                        if t.op_type == "Sign" and "/binary_conv/" not in t.name
                    ]
                    (weight,) = [
                        t for t in group if t.op_type == "Conv" and "/daca/" in t.name
                    ]
                    w = onnx.numpy_helper.to_array(params[weight.input[1]])
                    if w.shape != (1, 3, 3):
                        raise ValueError(weight.name)
                    outputs.remove(n.output[0])
                    outputs.append(sign.input[0])
                    config["attention"] = {
                        "name": n.output[0],
                        "input": sign.input[0],
                        "weights": w.flatten().tolist(),
                    }
        else:
            outputs = ["result"]
        outputs = list(dict.fromkeys(outputs))
        needed = set(outputs)
        kept = []
        for n in reversed(group):
            if (
                n.output[0] in needed
                and n.output[0] != stem["name"]
                and n.output[0] not in constants
            ):
                kept.append(n)
                needed.update(n.input)
        const = [constants[x] for x in sorted(needed & constants.keys())]
        needed.update(x for n in const for x in n.input)
        kept = const + kept[::-1]
        inputs = sorted(
            needed - params.keys() - {x for n in kept for x in n.output} - {""}
        )

        def info(x):
            if x == "frames":
                return g.input[0]
            if x == "result":
                return g.output[0]
            if x in params:
                return helper.make_tensor_value_info(x, 1, list(params[x].dims))
            t = shapes[x].type.tensor_type
            return helper.make_tensor_value_info(
                x, t.elem_type, [None] * len(t.shape.dim)
            )

        graph = helper.make_graph(
            kept,
            "brve",
            [info(x) for x in inputs],
            [info(x) for x in outputs],
            [params[x] for x in sorted(needed & params.keys())],
        )
        sub = helper.make_model(
            graph, opset_imports=model.opset_import, ir_version=model.ir_version
        )
        if residual_first:
            projections += residual_before_bias(sub)
        if resize:
            side = {17: 32, 22: 64, 53: 16, 71: 32, 96: 64, 114: 32, 119: 64}.get(
                len(configs) + 1
            )
            if side:
                ordered_resize(sub, side)
        pools += split_pool(sub)
        parts.append(sub.SerializeToString())
        config["outputs"] = outputs
        config["release"] = [x for x in inputs if last.get(x, 0) <= end]
        configs.append(config)
        start = end + 1
    if residual_first and projections != 44:
        raise ValueError("Incomplete projection rewrite")
    if pools != 7 or sum("attention" in c for c in configs) != 76:
        raise ValueError("Incomplete chain")
    return parts, {
        "stem": stem,
        "configs": configs,
        "sizes": list(map(len, parts)),
        "complete": True,
        "orderedWeights": ordered_weights,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("weights", type=Path)
    parser.add_argument(
        "--sample", choices=["sign", "dark", "bright", "flat"], default="sign"
    )
    parser.add_argument("--seed", type=int, default=3)
    parser.add_argument(
        "--optimization",
        choices=["default", "down", "disabled", "keep5"],
        default="default",
        help="Disable ORT graph optimizations in down12/down23, all segments or all except segment 5",
    )
    parser.add_argument(
        "--dynamic-variance",
        action="store_true",
        help="Derive the DACA sample variance divisor from storage sizes",
    )
    parser.add_argument(
        "--ordered-weights",
        action="store_true",
        help="Compute binary weights in WGSL with fixed reduction order",
    )
    parser.add_argument(
        "--residual-first",
        action="store_true",
        help="Add projection bias after residual",
    )
    parser.add_argument(
        "--ordered-resize",
        action="store_true",
        help="Use four ordered half-pixel products for 128x128 probes",
    )
    args = parser.parse_args()
    if not 0 <= args.seed < 2**32:
        parser.error("Use a uint32 seed")
    parts, options = build(
        args.weights, args.ordered_weights, args.residual_first, args.ordered_resize
    )
    options.update(
        dynamicVariance=args.dynamic_variance,
        sample=args.sample,
        seed=args.seed,
        optimization=args.optimization,
    )
    down = [i for i, c in enumerate(options["configs"], 1) if c["downsample"]]
    if down != [6, 10, 31, 34, 103, 107]:
        raise ValueError(f"Unexpected downsampling segments {down}")
    script = Path(__file__).with_name("brve_conv.js").read_text()
    tapped = onnx.load_from_string(parts[0])
    for spec in options["configs"][:-1]:
        tapped.graph.output.append(
            helper.make_tensor_value_info(spec["inputs"][0], 1, [None] * 4)
        )
    onnx.checker.check_model(tapped)
    row = evaluate(
        args.weights,
        script,
        lambda _: b"".join(parts),
        options,
        reference=tapped.SerializeToString(),
    )
    row["orderedResize"] = args.ordered_resize
    row["residualFirst"] = args.residual_first
    print(json.dumps(row), flush=True)
    if (
        row["orderedWeights"] != args.ordered_weights
        or row["dynamicVariance"] != args.dynamic_variance
        or row["optimization"] != args.optimization
        or row["layers"] != 120
        or row["positions"] != 73506816
        or row["flips"]
        or row["raw"]["over"]
        or not 0 <= row["raw"]["max"] <= 1 / 255
    ):
        raise SystemExit("Rejected: sign changes, RAW or incomplete chain")
