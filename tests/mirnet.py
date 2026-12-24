"""One reproducible numeric LiteRT test using the synthetic 512x384 fixture."""
import hashlib
from pathlib import Path
import sys
import time
import zipfile

import numpy as np
from ai_edge_litert.interpreter import Interpreter
from PIL import Image

archive=Path(sys.argv[1])
compressed='c66d6d986d010341fa245c80628d663e95610e5253e845f5fee11f5635d0737f'
digest='bd9fc6274f55154a1f4d03fa01d166bfa0ce27c2cda46f0d9256e598dcb93b8b'
if hashlib.sha256(archive.read_bytes()).hexdigest()!=compressed:
    raise ValueError('Unexpected archive hash')
with zipfile.ZipFile(archive) as files:
    model=files.read('fixed_shape/mirnet_dr.tflite')
if hashlib.sha256(model).hexdigest()!=digest:
    raise ValueError('Unexpected model hash')
rt=Interpreter(model_content=model,num_threads=2)
rt.allocate_tensors()
a,b=rt.get_input_details()[0],rt.get_output_details()[0]
for item in (a,b):
    print(item['name'],item['dtype'],item['shape'],flush=True)
    assert list(item['shape'])==[1,400,400,3] and item['dtype']==np.float32
pixels=np.asarray(Image.open('assets/pred.png'))
assert pixels.shape==(384,512,3)
# Nearest pixel centres, 400x300 content with black bands above and below.
x=(np.arange(400)*2+1)*512//800
y=(np.arange(300)*2+1)*384//600
sample=np.zeros((1,400,400,3),dtype=np.float32)
sample[0,50:350]=pixels[y[:,None],x]/np.float32(255)
rt.set_tensor(a['index'],sample)
start=time.monotonic()
rt.invoke()
full=rt.get_tensor(b['index'])
result=full[0,50:350]
first=full.ravel()[:1000]
print('Range of first 1000 outputs',first.min(),first.max())
print('Clipped channel values in crop',int(np.count_nonzero((result<0)|(result>1))))
assert np.isfinite(result).all()
diff=np.abs(result-sample[0,50:350])
print('CPU seconds',round(time.monotonic()-start,2),'range',result.min(),result.max(),'mean delta',diff.mean())
assert diff.mean()>0 and result.max()>result.min()
display=np.clip(np.rint(result*255),0,255).astype('uint8')
if len(sys.argv)>2:
    Path(sys.argv[2]).write_bytes(display.tobytes())
else:
    reference=np.asarray(Image.open('assets/mirnet.png'))
    difference=np.abs(display.astype(float)-reference)
    print('Mean absolute difference',difference.mean())
    assert difference.mean()<2.0
