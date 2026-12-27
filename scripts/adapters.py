"""Rebuild parameter-free ONNX templates from pinned, locally reviewed sources.
Run outside the site build. See docs/ADAPTERY.md. No network or pickle execution
in the browser. The developer tool runs only the exact pinned Python sources.
"""

import base64, gzip, hashlib, io, json, sys
from pathlib import Path
import numpy as np
import onnx
import onnxruntime as ort
import torch
from torch import nn
from torch._subclasses.fake_tensor import FakeTensorMode
import yaml

SOURCES = {
    "ret.py": "1567c89d55285a3c1a4d4ca33f288b1fd98dc6b6bbdf971eda02d745f9087631",
    "model_lle_6channel.py": "7da4f9c232dc650ed188803fbab84a953e20230fd327f234b5b41fd2d48d3440",
    "utils.py": "1f853b93bf90abce2922a7de7f8c54ea4feacb03de406a9a2d4f95bc327aa108",
    "CVPR_model.py": "f39b47832fcb92c9bbc3ed2c66acbcd2dc6d78aac1a7dbcc35517c3edfd77fc7",
    "Zero-DCE++_model.py": "508ad1b0eece0b2a99503ba8b4461a9695b79ecf1b30b046be16f7aaa99c20e3",
    "basicsr_models_archs_MultinexNano_arch.py": "e9dedb6e1a6ffae1fa6e9879313cfa7321cb2d3e8eb62e81227e47cdc194d8da",
    "basicsr_models_archs_Multinex_arch.py": "a2ce69fc3b0169b3302a85b8a7165a0b08f3cafb0d0882814ee6e68fb276bff8",
    "MultinexNano_LOLv1.yml": "53c42fb0f782ef4acd58ba25d47f07db67f1da774eb8e588ca71773f6063484e",
    "Multinex_LOL-v1.yml": "352b0de13169f237db54d27652e77dd39179d9744872ae1e0cd2f7a2bd21e95c",
}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def verified(path, digest):
    data = path.read_bytes()
    if sha(data) != digest:
        raise ValueError(f"Checksum mismatch for {path.name}")
    return data


def src(name):
    scope = {}
    # Isolate inference classes from unused training-only dependencies.
    code = (
        verified(root / name, SOURCES[name])
        .decode()
        .replace("from loss import LossFunction", "")
    )
    if name == "model_lle_6channel.py":
        scope.update(src("utils.py"))
        code = code[code.index("class MobileIELLENetS(") :]
    exec(code, scope)
    return scope


class Wrap(nn.Module):
    def __init__(self, m, k):
        super().__init__()
        self.m, self.k = m, k

    def forward(self, x):
        y = self.m(x)
        if self.k == "sci":
            return (x / y).clamp(0, 1)
        if self.k == "plus":
            return y[0]
        return y


def build(k, f):
    s = torch.load(f, map_location="cpu", weights_only=True)
    s = s.get("params", s)
    if k in ["nano", "multi"]:
        name = "MultinexNano_LOLv1.yml" if k == "nano" else "Multinex_LOL-v1.yml"
        c = yaml.safe_load(verified(root / name, SOURCES[name]))["network_g"]
        t = c.pop("type")
        c.update(
            base_channels=s["illum_stem.weight"].shape[0],
            target_params=None,
            width_mult=1.0,
        )
        m = src("basicsr_models_archs_" + t + "_arch.py")[t](**c)
    elif k == "ret":
        m = src("ret.py")["RetinexFormer"](stage=1, n_feat=40, num_blocks=[1, 2, 2])
    elif k == "plus":
        m = src("Zero-DCE++_model.py")["enhance_net_nopool"](12)
    elif k == "mobile":
        m = src("model_lle_6channel.py")["MobileIELLENetS"](32)
    else:
        m = src("CVPR_model.py")["EnhanceNetwork"](1, 3)
        s = {n[8:]: v for n, v in s.items() if n.startswith("enhance.")}
    m.load_state_dict(s)
    return Wrap(m, k).eval()


def fold_float_constants(graph):
    """Avoid unsupported float64 Cast kernels in the browser's WebGPU runtime."""
    constants = {}
    for node in graph.node:
        if node.op_type == "Constant":
            for attr in node.attribute:
                if attr.name == "value":
                    constants[node.output[0]] = attr.t
        elif node.op_type == "Cast" and node.input[0] in constants:
            target = next(a.i for a in node.attribute if a.name == "to")
            if target == onnx.TensorProto.FLOAT:
                values = onnx.numpy_helper.to_array(constants[node.input[0]])
                node.CopyFrom(onnx.helper.make_node(
                    "Constant", [], list(node.output), name=node.name,
                    value=onnx.numpy_helper.from_array(values.astype(np.float32)),
                ))
    # Keep shared constants if any other node consumes them.
    used = {name for node in graph.node for name in node.input}
    used.update(out.name for out in graph.output)
    for i in reversed(range(len(graph.node))):
        node = graph.node[i]
        if node.op_type == "Constant" and node.output[0] not in used:
            del graph.node[i]


def hvi_recipe(raw, edge, graphs):
    """Keep the original ONNX tensor section outside the site, including its metadata."""
    model = onnx.load_from_string(raw)
    graph = model.graph
    fold_float_constants(graph)
    onnx.checker.check_model(model)
    complete = model.SerializeToString()
    # In the pinned file, all initializers follow the nodes. Copy the unchanged
    # suffix as one block rather than shipping hundreds of parameter ranges.
    first = graph.initializer[0].SerializeToString()
    src, dst = raw.index(first), complete.index(first)
    assert raw[src:] == complete[dst:]
    assert all(t.raw_data and complete.index(t.SerializeToString()) >= dst
               for t in graph.initializer)
    size = len(raw) - src
    buf = complete[:dst] + bytes(size)
    key = "hvi-" + sha(buf)[:8]
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 2
    sessions = [ort.InferenceSession(data, opt, providers=["CPUExecutionProvider"])
                for data in (raw, complete)]
    x = np.random.default_rng(42).random((1, 3, edge, edge), dtype=np.float32)
    feeds = {k: np.ones(1, dtype=np.float32) for k in ("alpha_s", "alpha_i", "gamma")}
    for img in (x, x * 0, x * 0.01):
        outputs = [s.run(None, dict(feeds, input=img))[0] for s in sessions]
        np.testing.assert_allclose(*outputs, rtol=0, atol=1 / 255, equal_nan=False)
    graphs[key] = base64.b64encode(gzip.compress(buf, mtime=0)).decode()
    return dict(template=key, digest=sha(complete), slots=[dst, src, size])


def generate(root):
    torch.manual_seed(123)
    torch.set_num_threads(2)
    catalog = json.loads(
        (Path(__file__).resolve().parents[1] / "assets/rt/profiles.js")
        .read_text(encoding="utf-8")
        .split("export const profiles=", 1)[1]
    )
    graphs, recipes = {}, {}
    files = {
        "9b4810dc51322fab70be8658ee0ad1df64a54aa814497b7849767baa2ff32cd1": [
            "ret",
            "ret.pth",
        ],
        "5639e09aa5dc71e0c8a8ca96917e067a4fc6baf47f544ae085d4d1d7d0bf7c51": [
            "mobile",
            "result_model_best.pt",
        ],
        "657fa1f280cae1035df0d5cbe628e91f2d0f28660df608a3fa3f7e9a71da5a13": [
            "sci",
            "CVPR_weights_difficult.pt",
        ],
        "b17326a26a93bf187ecbab217f9d3c57467a8b56020d4d9ff600ba257bbffb36": [
            "sci",
            "CVPR_weights_easy.pt",
        ],
        "4ff1e7e66e8f18114f790e5085ca4c936f0858e329e7ad1cb65b8aa09a9c6916": [
            "sci",
            "CVPR_weights_medium.pt",
        ],
        "ca8855b90df9a80fa4195a831f33d3476b1964f787eb70602797c773067f3b84": [
            "plus",
            "Zero-DCE++_snapshots_Zero_DCE++_Epoch99.pth",
        ],
        "ed3e9fafef4bc15a7e84450d002eb564bb1d1e18345432a30b0bfbc7b7b535e4": [
            "nano",
            "pretrained_weights_Multinex-Nano_LOL_v1.pth",
        ],
        "444533ea24ce2a65266f314b5a6bcc0d52e01cf9fe962b292140d130739c5155": [
            "nano",
            "pretrained_weights_Multinex-Nano_LOL_v2_real.pth",
        ],
        "c22c3ecdad93d705ad2107a578b978b1eebaf8eb621b55ffdcc02f11ee14099e": [
            "nano",
            "pretrained_weights_Multinex-Nano_LOL_v2_synthetic.pth",
        ],
        "ae645550106880ee55750d6fb5d0e71982073cdf8e2a39606e115fca21f26c93": [
            "multi",
            "pretrained_weights_Multinex_LOL-v1.pth",
        ],
        "40b2eff005f76ca3b1e90d68a8dadedddd2110eb3ffc68744625e927523c422c": [
            "multi",
            "pretrained_weights_Multinex_LOL-v2-real.pth",
        ],
        "bb628a80f70f6aa763fd010e77eb071aaf77e30941704988bc19ba0250aa36c6": [
            "multi",
            "pretrained_weights_Multinex_LOL-v2-syn.pth",
        ],
    }
    for entry in catalog:
        if entry.get("hvi"):
            raw = verified(root / "hvi.onnx", entry["hash"])
            recipes[entry["hash"]] = hvi_recipe(raw, entry["edge"], graphs)
            print(entry["name"], recipes[entry["hash"]]["template"])
            continue
        if entry["hash"] not in files:
            continue
        k, name = files[entry["hash"]]
        edge = entry["edge"]
        f = root / name
        raw = verified(f, entry["hash"])
        m = build(k, f)
        x = torch.rand(1, 3, edge, edge)
        b = io.BytesIO()
        torch.onnx.export(
            m,
            x,
            b,
            input_names=["input"],
            output_names=["output"],
            do_constant_folding=False,
            dynamo=False,
            opset_version=17,
        )
        g = onnx.load_from_string(b.getvalue())
        fold_float_constants(g.graph)
        onnx.checker.check_model(g)
        with FakeTensorMode():
            d = torch.load(f, map_location="cpu", weights_only=True)
            d = d.get("params", d)
        slots = []
        complete = g.SerializeToString()
        for i, t in enumerate(g.graph.initializer):
            key = ("enhance." if k == "sci" else "") + t.name[2:]
            a = d[key]
            pos = (
                a.untyped_storage()._checkpoint_offset
                + a.storage_offset() * a.element_size()
            )
            n = len(t.raw_data)
            assert n > 0 and t.raw_data == raw[pos : pos + n], (f, key, n)
            t.raw_data = hashlib.shake_256(str(i).encode()).digest(n)
            slots.append((pos, n))
        buf = bytearray(g.SerializeToString())
        offsets = []
        for t, (pos, n) in zip(g.graph.initializer, slots):
            start = buf.index(t.SerializeToString()) + t.SerializeToString().index(
                t.raw_data
            )
            buf[start : start + n] = bytes(n)
            offsets.extend((start, pos, n))
        # Rehydrate to prove the template has no executable structure copied from the file.
        test = bytearray(buf)
        for start, pos, n in zip(*[iter(offsets)] * 3):
            test[start : start + n] = raw[pos : pos + n]
        assert test == complete
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = 2
        ref = ort.InferenceSession(complete, opt, providers=["CPUExecutionProvider"])
        for img in (x, x * 0, x * 0.01):
            y = ref.run(None, {"input": img.numpy()})[0]
            np.testing.assert_allclose(y, m(img).detach().numpy(), rtol=0, atol=1 / 255, equal_nan=False)
        key = k + "-" + sha(buf)[:8]
        graphs[key] = base64.b64encode(gzip.compress(buf, mtime=0)).decode()

        recipes[entry["hash"]] = dict(template=key, digest=sha(complete), slots=offsets)
        print(entry["name"], key)
    if set(recipes) != {p["hash"] for p in catalog if p.get("edge")}:
        raise ValueError("Missing profiles")
    (root / "recipes.js").write_text(
        "// Generated by scripts/adapters.py. Gzip ONNX structures with all parameter bytes zeroed.\nexport const templates="
        + json.dumps(graphs, indent=2)
        + "\nexport const recipes={\n"
        + ",\n".join(
            "  " + json.dumps(k) + ":" + json.dumps(v, separators=(",", ":"))
            for k, v in recipes.items()
        )
        + "\n}\n"
    )


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Assertions must be enabled")
    root = Path(sys.argv[1]).resolve()
    if root.is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Use an external working directory")
    generate(root)
