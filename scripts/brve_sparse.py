"""Generate weight-free spans for the verified BRVE sign diagnostic."""

import base64
import hashlib
import json
import sys
from pathlib import Path

import onnx
from onnx import TensorProto as T
from onnx import helper as h

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tests"))
from brve_sign import verified_model


def generate(path):
    model = verified_model(path)
    original = model.SerializeToString()
    g = model.graph
    nodes = list(g.node)
    signs = [i for i, n in enumerate(nodes) if n.op_type == "Sign"][::2]
    taps = [nodes[i].input[0] for i in signs]
    if len(set(taps)) != 120 or not all(
        n.endswith("/move0/Add_output_0") for n in taps
    ):
        raise ValueError("Unexpected BRVE graph")

    def recipe(graph, groups):
        onnx.checker.check_model(graph)
        raw = graph.SerializeToString()
        parts = []
        cursor = 0
        for first, last in groups + [(g.initializer[0], g.initializer[-1])]:
            start = original.index(first.SerializeToString())
            end = original.index(last.SerializeToString(), start) + len(
                last.SerializeToString()
            )
            pos = raw.index(original[start:end], cursor)
            literal = raw[cursor:pos]
            if len(literal) > 32768:
                raise ValueError("Unexpected literal")
            parts.extend([base64.b64encode(literal).decode(), [start, end]])
            cursor = pos + end - start
        if len(raw) - cursor > 65536:
            raise ValueError("Unexpected metadata")
        parts.append(base64.b64encode(raw[cursor:]).decode())
        return {"parts": parts, "digest": hashlib.sha256(raw).hexdigest()}

    # Expose only selected values to JS. Do not feed selections into the CPU prediction.
    ref = onnx.ModelProto()
    ref.CopyFrom(model)
    r = ref.graph
    del r.node[:]

    def const(name, dtype, dims, values):
        r.node.append(
            h.make_node(
                "Constant", [], [name], value=h.make_tensor(name, dtype, dims, values)
            )
        )

    const("end", T.INT64, [1], [1])
    const("flat", T.INT64, [1], [-1])
    const("margin", T.FLOAT, [], [0.0001])
    const("largest", T.FLOAT, [], [3.4028234663852886e38])
    groups = []
    start = 0
    for k, i in enumerate(signs):
        tag = f"p{k}"
        groups.append((nodes[start], nodes[i - 1]))
        r.node.extend(nodes[start:i])
        start = i

        def op(kind, args, suffix, tag=tag, **kwargs):
            result = tag + suffix
            r.node.append(h.make_node(kind, args, [result], **kwargs))
            return result

        vec = op("Reshape", [taps[k], "flat"], "x")
        mag = op("Abs", [vec], "a")
        # Select non-finite values too, so the host can reject them.
        outside = op("Greater", [mag, "margin"], "b")
        finite = op("LessOrEqual", [mag, "largest"], "c")
        mask = op("Not", [op("And", [outside, finite], "d")], "e")
        ids = op("Reshape", [op("NonZero", [mask], "f"), "flat"], "g")
        count = op("Size", [ids], "len")
        nearest = op("ArgMin", [mag], "arg", axis=0, keepdims=1)
        # Append the nearest element only when the selection is empty.
        extra = op(
            "Slice", [nearest, op("Reshape", [count, "flat"], "from"), "end"], "extra"
        )
        indices = op(
            "Cast", [op("Concat", [ids, extra], "both", axis=0)], "i", to=T.INT32
        )
        values = op("Gather", [vec, indices], "v", axis=0)
        size = op("Cast", [op("Size", [vec], "s")], "n", to=T.INT32)
        r.output.extend(
            [
                h.make_tensor_value_info(indices, T.INT32, [None]),
                h.make_tensor_value_info(values, T.FLOAT, [None]),
                h.make_tensor_value_info(size, T.INT32, []),
            ]
        )
    groups.append((nodes[start], nodes[-1]))
    r.node.extend(nodes[start:])
    baseline = recipe(ref, groups)
    groups = []
    start = 0
    del g.node[:]
    g.node.append(
        h.make_node(
            "Constant", [], ["vec"], value=h.make_tensor("v", T.INT64, [1], [-1])
        )
    )
    for k, i in enumerate(signs):
        tag = f"fix{k}"
        groups.append((nodes[start], nodes[i - 1]))
        g.node.extend(nodes[start:i])
        start = i + 1
        g.input.extend(
            [
                h.make_tensor_value_info(tag + "i", T.INT32, [None]),
                h.make_tensor_value_info(tag + "v", T.FLOAT, [None]),
            ]
        )
        g.node.extend(
            [
                h.make_node("Shape", [taps[k]], [tag + "s"]),
                h.make_node("Reshape", [taps[k], "vec"], [tag + "f"]),
                h.make_node(
                    "ScatterElements",
                    [tag + "f", tag + "i", tag + "v"],
                    [tag + "p"],
                    axis=0,
                ),
                h.make_node("Reshape", [tag + "p", tag + "s"], [tag]),
                h.make_node("Sign", [tag], list(nodes[i].output)),
            ]
        )
    groups.append((nodes[start], nodes[-1]))
    g.node.extend(nodes[start:])
    data = {"cpu": baseline, "gpu": recipe(model, groups)}
    (ROOT / "assets/rt/brve-sparse-data.js").write_text(
        "// Generated by scripts/brve_sparse.py. No trained parameters.\nexport default "
        + json.dumps(data, separators=(",", ":"))
        + "\n"
    )


if __name__ == "__main__":
    generate(Path(sys.argv[1]))
