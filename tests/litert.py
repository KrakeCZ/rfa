"""Compare the fixed WebAssembly graph against LiteRT on numeric test vectors."""
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile
import numpy as np
from ai_edge_litert.interpreter import Interpreter

path=Path(sys.argv[1])
digest='5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1'
assert hashlib.sha256(path.read_bytes()).hexdigest()==digest
rt=Interpreter(model_path=str(path),num_threads=2)
rt.allocate_tensors()
a,b=rt.get_input_details()[0],rt.get_output_details()[0]
for item in (a,b):
    assert list(item['shape'])==[1,512,512,3] and item['dtype']==np.float32
Y,X=np.indices((512,512))
rng=np.random.default_rng(42)
vectors={
    'ramp':np.stack([X//2,Y//2,(X+Y)//4],-1).astype('uint8'),
    'dark':rng.integers(0,40,(512,512,3),dtype=np.uint8),
    'mixed':rng.integers(0,256,(512,512,3),dtype=np.uint8)
}
with tempfile.TemporaryDirectory() as tmp:
    src,out=Path(tmp)/'input', Path(tmp)/'output'
    for k,data in vectors.items():
        rgba=np.full((512,512,4),255,dtype=np.uint8)
        rgba[:,:,:3]=data
        rgba.tofile(src)
        subprocess.run(['node','tests/zero.mjs',sys.argv[2],str(path),str(src),str(out)],check=True)
        rt.set_tensor(a['index'],data[None].astype('float32')/255)
        rt.invoke()
        ref=rt.get_tensor(b['index'])[0]
        assert np.isfinite(ref).all()
        test=np.fromfile(out,dtype=np.uint8).reshape((512,512,4))
        delta=np.abs(np.rint(ref*255)-test[:,:,:3])
        print(k,'max',delta.max(),'mean',delta.mean(),'changed',np.count_nonzero(delta),flush=True)
        assert delta.max()<=1 and delta.mean()<0.001 and np.all(test[:,:,3]==255)
