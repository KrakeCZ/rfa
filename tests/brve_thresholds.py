"""Check the channel thresholds against native ONNX Sign on the pinned model.

Run python tests/brve_thresholds.py path/to/brve.pth with onnx and onnxruntime.
"""
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
import onnx
import onnxruntime as ort

ROOT = Path(__file__).resolve().parents[1]


def verify(weights):
    binary = subprocess.check_output(['node', '--input-type=module', '-e', """
      import {materializeSequence} from './assets/rt/temporal.js'
      import {readFileSync} from 'node:fs'
      const file=new Blob([readFileSync(process.argv[1])])
      process.stdout.write((await materializeSequence('brve',file)).bytes)
    """, str(weights.resolve())], cwd=ROOT)
    recipe = json.loads((ROOT/'assets/rt/brve-stages.js').read_text().split('export default ')[1])
    model = onnx.load_model_from_string(binary)
    g = model.graph
    # Fixed independent pairs of source and activation indices in the signed export.
    pairs = [(96, 138), (226, 268), (2038, 2042), (2196, 2200),
             (2196, 5046), (2038, 7807), (1502, 11931), (12131, 12177)]
    assert sum(map(len, recipe['biases'].values())) == len(pairs)
    for i in sorted({i for pair in pairs for i in pair}):
        g.output.append(onnx.helper.make_tensor_value_info(g.node[i].output[0], onnx.TensorProto.FLOAT, None))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    session = ort.InferenceSession(model.SerializeToString(), options, providers=['CPUExecutionProvider'])
    rng = np.random.default_rng(3)
    for scale in (.02, 1):
        inputs = rng.random((1, 3, 128, 128, 4), dtype=np.float32) * scale
        outputs = dict(zip([x.name for x in g.output], session.run(None, {'frames': inputs})))
        offsets = {key: iter(values) for key, values in recipe['biases'].items()}
        checked = 0
        for source, sign in pairs:
            assert g.node[sign].op_type == 'Sign'
            name = g.node[source].output[0]
            x = outputs[name]
            t = -np.frombuffer(binary, '<f4', x.shape[1], next(offsets[name])).reshape(1,-1,1,1)
            predicted = np.where(x < t, -1, np.where(x > t, 1, 0))
            np.testing.assert_array_equal(predicted, outputs[g.node[sign].output[0]])
            checked += x.size
        print(scale, len(pairs), checked, 'signs matched')


if __name__ == '__main__':
    verify(Path(sys.argv[1]))
