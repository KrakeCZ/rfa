"""Opt-in segmented BRVE test. No reference values enter the candidate path."""

import argparse
import json
from pathlib import Path

import onnx
from brve_conv import probe, segments, split_pool, split_stem
from brve_sign import evaluate, verified_model
from onnx import helper


def build(path):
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
                and n.op_type not in ("Constant", "Identity")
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
        pools += split_pool(sub)
        parts.append(sub.SerializeToString())
        config["outputs"] = outputs
        config["release"] = [x for x in inputs if last.get(x, 0) <= end]
        configs.append(config)
        start = end + 1
    if pools != 7 or sum("attention" in c for c in configs) != 76:
        raise ValueError("Incomplete chain")
    return parts, {
        "stem": stem,
        "configs": configs,
        "sizes": list(map(len, parts)),
        "complete": True,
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
    args = parser.parse_args()
    if not 0 <= args.seed < 2**32:
        parser.error("Use a uint32 seed")
    parts, options = build(args.weights)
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
    print(json.dumps(row), flush=True)
    if (
        row["dynamicVariance"] != args.dynamic_variance
        or row["optimization"] != args.optimization
        or row["layers"] != 120
        or row["positions"] != 73506816
        or row["flips"]
        or row["raw"]["over"]
        or not 0 <= row["raw"]["max"] <= 1 / 255
    ):
        raise SystemExit("Rejected: sign changes, RAW or incomplete chain")
