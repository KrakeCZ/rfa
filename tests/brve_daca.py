"""Compare constant and runtime variance divisors on identical WASM pre-Sign inputs."""

import argparse
import json
from pathlib import Path

import onnx
from brve_chain import build
from brve_sign import evaluate


def probe(path):
    parts, options = build(path)
    model = onnx.shape_inference.infer_shapes(onnx.load_from_string(parts[0]))
    graph = model.graph
    shapes = {v.name: v for v in graph.value_info}
    taps = [
        dict(layer=i, **c["attention"])
        for i, c in enumerate(options["configs"], 1)
        if "attention" in c
    ]
    for tap in taps:
        graph.output.extend([shapes[tap["input"]], shapes[tap["name"]]])
    onnx.checker.check_model(model)
    return model.SerializeToString(), taps


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("weights", type=Path)
    parser.add_argument("--sample", choices=["dark", "sign"], default="dark")
    parser.add_argument("--seed", type=int, default=7231)
    args = parser.parse_args()
    if not 0 <= args.seed < 2**32:
        parser.error("Use a uint32 seed")
    data, taps = probe(args.weights)
    rows = evaluate(
        args.weights,
        Path(__file__).with_name("brve_conv.js").read_text(),
        lambda _: data,
        {"sizes": [len(data)], "daca": taps, "sample": args.sample, "seed": args.seed},
    )
    print(json.dumps({"sample": args.sample, "seed": args.seed, "results": rows}))
    if (
        sum(r["total"] for r in rows) != 11664
        or len(rows) != 76
        or [r["layer"] for r in rows] != [a["layer"] for a in taps]
    ):
        raise SystemExit("Incomplete DACA audit")
    if any(r["total"] <= 0 or r["dynamic"] != {"different": 0, "max": 0} for r in rows):
        raise SystemExit("DACA mismatch")
