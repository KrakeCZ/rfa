"""Audit all binary kernels of the pinned BRVE model on WebGPU."""

import argparse
import json
from pathlib import Path

import onnx
from brve_chain import build, weight_source
from brve_sign import evaluate
from onnx import helper


def probe(path):
    parts, options = build(path)
    model = onnx.load_from_string(parts[0])
    graph = model.graph
    del graph.output[:]
    del graph.input[:]
    kernels = []
    needed = set()
    for spec in options["configs"][:-1]:
        name = spec["inputs"][1]
        raw = weight_source(graph.node, name)
        kernels.append([name, raw])
        for key in (name, raw):
            graph.output.append(
                helper.make_tensor_value_info(key, onnx.TensorProto.FLOAT, [None] * 4)
            )
            needed.add(key)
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
    return model.SerializeToString(), kernels


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("weights", type=Path)
    args = parser.parse_args()
    data, kernels = probe(args.weights)
    rows = evaluate(
        args.weights,
        Path(__file__).with_name("brve_conv.js").read_text(),
        lambda _: data,
        {"sizes": [len(data)], "kernels": kernels},
    )
    print(json.dumps(rows))
    if len(rows) != 120 or sum(r["total"] for r in rows) != 4344768:
        raise SystemExit("Incomplete binary weight audit")
    if any(r["different"] or r["max"] for r in rows):
        raise SystemExit("Binary weights differ from WASM")
