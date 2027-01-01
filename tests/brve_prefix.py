"""Measure pre-Sign drift in the first five LLRVD layers. No RAW verdict."""

import argparse
import json
from pathlib import Path

import onnx
from brve_chain import build
from brve_sign import evaluate
from onnx import helper


def prefix(path, ordered_weights=False):
    parts, options = build(path, ordered_weights)
    parts = parts[:6]
    options["configs"] = options["configs"][:5]
    model = onnx.load_from_string(parts[0])
    graph = model.graph
    del graph.output[:]
    names = []
    for i, config in enumerate(options["configs"], 1):
        segment = onnx.load_from_string(parts[i])
        (sign,) = [
            op
            for op in segment.graph.node
            if op.op_type == "Sign" and op.output[0] == config["inputs"][0]
        ]
        name = sign.input[0]
        names.append(name)
        tap = helper.make_tensor_value_info(name, onnx.TensorProto.FLOAT, [None] * 4)
        graph.output.append(tap)
        if name not in config["outputs"]:
            segment.graph.output.append(tap)
            config["outputs"].append(name)
            onnx.checker.check_model(segment)
            parts[i] = segment.SerializeToString()

    needed = set(names)
    keep = []
    for op in reversed(graph.node):
        if needed.intersection(op.output):
            keep.append(op)
            needed.update(op.input)
    del graph.node[:]
    graph.node.extend(reversed(keep))
    params = [t for t in graph.initializer if t.name in needed]
    del graph.initializer[:]
    graph.initializer.extend(params)
    onnx.checker.check_model(model)
    parts[0] = model.SerializeToString()
    options.update(sizes=list(map(len, parts)), trace=names, dynamicVariance=True)
    return b"".join(parts), options


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("weights", type=Path)
    parser.add_argument(
        "--optimization", choices=["default", "disabled"], default="default"
    )
    parser.add_argument("--seed", type=int, default=7231)
    parser.add_argument("--ordered-weights", action="store_true")
    args = parser.parse_args()
    if not 0 <= args.seed < 2**32:
        parser.error("Use a uint32 seed")
    data, options = prefix(args.weights, args.ordered_weights)
    options.update(optimization=args.optimization, sample="dark", seed=args.seed)
    rows = evaluate(
        args.weights,
        Path(__file__).with_name("brve_conv.js").read_text(),
        lambda _: data,
        options,
    )
    print(
        json.dumps(
            {
                "orderedWeights": args.ordered_weights,
                "seed": args.seed,
                "optimization": args.optimization,
                "rows": rows,
            }
        )
    )
    if len(rows) != 5 or any(row["different"] or row["flips"] for row in rows):
        raise SystemExit("Pre-Sign mismatch or incomplete prefix")
