"""Isolate BRVE convolutions 1–11. Only local, verified LLRVD weights."""

import argparse
import json
from pathlib import Path

import onnx
from brve_sign import evaluate, verified_model
from onnx import TensorProto, helper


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


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("weights", type=Path)
    parser.add_argument(
        "--gpu-inputs",
        action="store_true",
        help="Use operands produced by the ONNX WebGPU session.",
    )
    args = parser.parse_args()
    script = Path(__file__).with_suffix(".js").read_text()
    rows = evaluate(args.weights, script, probe, args.gpu_inputs)
    print(json.dumps({"gpuInputs": args.gpu_inputs, "results": rows}, indent=2))
    expected = [
        (s, k) for s in ("sign", "dark", "flat", "bright") for k in range(1, 12)
    ]
    if [(r["sample"], r["layer"]) for r in rows] != expected or any(
        r["total"]
        != (1179648 if r["layer"] <= 4 else 589824 if r["layer"] <= 8 else 294912)
        for r in rows
    ):
        raise SystemExit("Incomplete BRVE convolution probe")
    if any(r["blocked"]["different"] or r["blocked"]["max"] for r in rows):
        raise SystemExit("Blocked convolution differs from WASM")
