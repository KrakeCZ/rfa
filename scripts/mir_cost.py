"""Count dense convolution MACs of the pinned MIRNet DR graph. No inference."""
import hashlib
import math
from pathlib import Path
import sys

import tflite

weights = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(weights).hexdigest() != 'bd9fc6274f55154a1f4d03fa01d166bfa0ce27c2cda46f0d9256e598dcb93b8b':
    raise SystemExit('Expected original mirnet_dr.tflite')
model = tflite.Model.GetRootAsModel(weights, 0)
graph = model.Subgraphs(0)
layers = []
for i in range(graph.OperatorsLength()):
    op = graph.Operators(i)
    code = model.OperatorCodes(op.OpcodeIndex()).BuiltinCode()
    if code != tflite.BuiltinOperator.CONV_2D:
        continue
    batch, height, width, channels = graph.Tensors(op.Outputs(0)).ShapeAsNumpy().tolist()
    shape = graph.Tensors(op.Inputs(1)).ShapeAsNumpy().tolist()
    assert batch == 1 and shape[0] == channels and height == width and width in (1, 100, 200, 400)
    layers.append((width, math.prod(shape)))

print(len(layers), 'CONV_2D operations')
print('side   GMAC/frame   TMAC/s at 30 fps')
for side in (32, 48, 64, 96, 128, 160, 192, 256, 320, 384, 400):
    mac = sum((1 if width == 1 else width * side // 400)**2 * kernel for width, kernel in layers)
    print(f'{side:4}   {mac/1e9:10.3f}   {30*mac/1e12:10.3f}')
