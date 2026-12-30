"""Optional reference check. Install ai-edge-litert, tflite and numpy.
Run python tests/lite_sizes.py mobile.tflite cpga.tflite from the repo root.
"""
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys

from ai_edge_litert.interpreter import Interpreter
import numpy as np
import tflite

PREPARE = """
import {readCustom} from './assets/live/custom.js'
import {readFileSync} from 'node:fs'
const file=new Blob([readFileSync(process.argv[1])])
const {bytes}=await readCustom(file,Number(process.argv[2]))
process.stdout.write(new Uint8Array(bytes))
"""


def reference(source, shape):
    # Use schema accessors and runtime shape inference independently of JS.
    data = bytearray(source)
    if shape[1] == 3:
        width = shape[-1]
        model = tflite.Model.GetRootAsModel(data, 0)
        graph = model.Subgraphs(0)
        for index in (17, 19, 36, 45, 63):
            buf = model.Buffers(graph.Tensors(index).Buffer()).DataAsNumpy()
            if index in (17, 19):
                buf.view('<f4')[:] = 1 / width
            else:
                dims = buf.view('<i4')
                dims[dims == 256] = width
        for index in (60, 90):
            options = graph.Operators(index).BuiltinOptions()
            for field in (6, 8, 10, 12):
                struct.pack_into('<i', data, options.Pos + options.Offset(field), width)
    runtime = Interpreter(model_content=bytes(data), num_threads=1)
    runtime.resize_tensor_input(runtime.get_input_details()[0]['index'], shape)
    return runtime


def run(runtime, image):
    runtime.allocate_tensors()
    runtime.set_tensor(runtime.get_input_details()[0]['index'], image)
    runtime.invoke()
    return runtime.get_tensor(runtime.get_output_details()[0]['index'])


def check(paths):
    profiles = json.loads(Path('assets/rt/profiles.js').read_text().split('profiles=')[1])
    files = {hashlib.sha256(p.read_bytes()).hexdigest(): p for p in paths}
    for profile in profiles:
        if not profile.get('nativeWidth'):
            continue
        path = files[profile['hash']]
        source = path.read_bytes()
        mobile = profile['sizes'] == 'mobile'
        for width in ((192, 240, 288, 384, 480, 600) if mobile else (128, 160, 192, 224, 256)):
            shape = (1, width * 2 // 3, width, 3) if mobile else (1, 3, width, width)
            data = subprocess.check_output(['node', '--input-type=module', '-e', PREPARE, str(path), str(width)])
            if width == profile['nativeWidth']:
                assert data == source
            image = np.random.default_rng(108).uniform(.01, .3, size=shape).astype('f')
            actual = run(Interpreter(model_content=data, num_threads=1), image)
            expected = run(reference(source, shape), image)
            assert actual.shape == expected.shape == shape and np.isfinite(actual).all()
            print(profile['name'], shape, abs(actual - expected).max())
            np.testing.assert_array_equal(actual, expected)


if __name__ == '__main__':
    check(map(Path, sys.argv[1:]))
