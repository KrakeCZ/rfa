"""Optional BRVE clip comparison with real weights. See docs/STUDIO.md."""
import base64
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import sys
import tempfile
import threading
import time

import numpy as np
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from sequence_graphs import model_for, torch

PROBE = """async () => {
  const {materializeSequence}=await import('/assets/rt/temporal.js')
  const {openClip}=await import('/assets/rt/brve-clip.js')
  const [file,input]=document.querySelector('#probe').files
  const {bytes}=await materializeSequence('brve',file)
  const data=new Float32Array(await input.arrayBuffer())
  const frames=Array.from({length:data.length/65536},(_,i)=>data.subarray(i*65536,(i+1)*65536))
  const graph=await openClip(bytes)
  try{
    const start=performance.now()
    const out=await graph.process(frames)
    const elapsed=performance.now()-start
    for(const frame of out){
      const bytes=new Uint8Array(frame.buffer)
      let s=''
      for(let j=0;j<bytes.length;j+=16384)s+=String.fromCharCode(...bytes.subarray(j,j+16384))
      await window.capture(btoa(s))
    }
    return elapsed/1000
  }finally{await graph.close()}
}"""


def compare(root, count):
    if not 3 <= count <= 50:
        raise ValueError('Expected 3..50 frames')
    torch.set_num_threads(1)
    model, _ = model_for(root, 'brve')
    x = np.random.default_rng(42).uniform(0, .02, (1, count, 4, 128, 128)).astype('<f4')
    with torch.inference_mode():
        start = time.perf_counter()
        ref = model.generator(torch.from_numpy(x))[0].numpy().transpose(0, 2, 3, 1)
        print('PyTorch seconds', time.perf_counter()-start, flush=True)
    del model
    results = []
    handler = partial(SimpleHTTPRequestHandler, directory=ROOT/'_site')
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        path = Path(tmp)/'frames.raw'
        x.transpose(0, 1, 3, 4, 2).tofile(path)
        try:
            browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
            page = browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            page.evaluate("document.body.appendChild(Object.assign(document.createElement('input'),{type:'file',multiple:true,id:'probe'}))")
            page.set_input_files('#probe', [root/'brve.pth', path])
            page.expose_function('capture', lambda s: results.append(np.frombuffer(base64.b64decode(s, validate=True), '<f4').reshape(128, 128, 4)))
            print('WASM seconds', page.evaluate(PROBE), flush=True)
            browser.close()
        finally:
            server.shutdown()
    if len(results) != count or ref.shape != (count, 128, 128, 4):
        raise ValueError('Missing BRVE frames')
    delta = np.abs(np.stack(results).astype(np.float64)-ref)
    if not np.isfinite(delta).all():
        raise ValueError('Non-finite RAW values')
    print('frames', count, 'max', delta.max(), 'mean', delta.mean(),
          'over 1/255', int((delta > 1/255).sum()), 'of', delta.size)
    # This compares two different runtimes. It never authorizes an export.


if __name__ == '__main__':
    compare(Path(sys.argv[1]).resolve(), int(sys.argv[2]))
