"""Opt-in numerical comparison, not a dataset benchmark. See docs/STUDIO.md."""
import base64
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import threading

import numpy as np
from playwright.sync_api import sync_playwright
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from sequence_graphs import model_for, torch

# Capture the actual inputs/outputs from the Studio probe without modifying
# the application or running a second implementation of its split.
PROBE = """async () => {
  const {materializeSequence, splitBrve, probeFusion}=await import('/assets/rt/temporal.js')
  const {checkedGraph}=await import('/assets/rt/checked-graph.js')
  const {bytes}=await materializeSequence('brve',document.querySelector('#probe').files[0])
  async function send(key, index, floats){
    const u=new Uint8Array(floats.buffer,floats.byteOffset,floats.byteLength)
    let s=''
    for(let i=0;i<u.length;i+=16384)s+=String.fromCharCode(...u.subarray(i,i+16384))
    await window.capture(key,index,btoa(s))
  }
  async function create(...args){
    const graph=await checkedGraph(...args), gpu=args[1]
    let i=0
    return {close:graph.close, async run(...inputs){
      if(!gpu)await send('input',i,inputs[2])
      const y=await graph.run(...inputs)
      await send(gpu?'fusion':'wasm',i++,y)
      return y
    }}
  }
  return probeFusion(bytes,await splitBrve(bytes,'fusion'),undefined,create)
}"""


def browser_samples(path):
    samples = [{} for _ in range(5)]

    def capture(key, i, data):
        if key not in ('input', 'fusion', 'wasm') or not 0 <= i < 5 or key in samples[i]:
            raise ValueError('Unexpected BRVE sample')
        shape = (1, 3, 128, 128, 4) if key == 'input' else (128, 128, 4)
        values = np.frombuffer(base64.b64decode(data, validate=True), '<f4').reshape(shape)
        if not np.isfinite(values).all():
            raise ValueError('Non-finite BRVE sample')
        samples[i][key] = values.copy()

    flags = ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
             '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--disable-vulkan-surface']
    handler = partial(SimpleHTTPRequestHandler, directory=ROOT / '_site')
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                         args=flags if os.getenv('SWIFTSHADER') == '1' else [])
            page = browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            page.expose_function('capture', capture)
            page.evaluate("document.body.appendChild(Object.assign(document.createElement('input'),{type:'file',id:'probe'}))")
            page.set_input_files('#probe', path)
            quality = page.evaluate(PROBE)
            if quality['checked'] != 5 or quality['maxError'] > 1/255:
                raise ValueError(quality)
            print(json.dumps(dict(chromium=browser.version, torch=torch.__version__, quality=quality)), flush=True)
            browser.close()
        finally:
            server.shutdown()
    return samples


def metrics(x, y):
    if x.shape != (128, 128, 4) or y.shape != x.shape:
        raise ValueError('Unexpected RAW shape')
    x, y = x.astype(np.float64), y.astype(np.float64)
    delta = np.abs(x - y)
    if not np.isfinite(delta).all():
        raise ValueError('Non-finite RAW difference')
    rmse = np.sqrt(np.mean(delta**2))

    def blur(a):
        return gaussian_filter(a, (1.5, 1.5, 0), radius=(5, 5, 0))[5:-5, 5:-5]

    a, b = blur(x), blur(y)
    cov = blur(x*y) - a*b
    var = blur(x*x) - a*a + blur(y*y) - b*b
    ssim = ((2*a*b + .0001)*(2*cov + .0009))/((a*a + b*b + .0001)*(var + .0009))
    return dict(max_abs=delta.max(), over=int((delta > 1/255).sum()), rmse=rmse,
                psnr_db=-20*np.log10(rmse) if rmse else 'inf', ssim=ssim.mean())


def main(root):
    torch.set_num_threads(1)
    model, _ = model_for(root, 'brve')
    samples = browser_samples(root / 'brve.pth')
    with torch.inference_mode():
        for threads, key in [(1, 'torch1'), (1, 'repeat'), (2, 'torch2')]:
            torch.set_num_threads(threads)
            for row in samples:
                row[key] = model(torch.from_numpy(row['input'].copy()))[0].numpy().copy()
    for i, row in enumerate(samples):
        for x, y in [('torch1', 'repeat'), ('torch1', 'torch2'), ('torch1', 'wasm'),
                     ('torch1', 'fusion'), ('wasm', 'fusion')]:
            report = metrics(row[x], row[y])
            print(json.dumps(dict(sample=i+1, left=x, right=y, **report), allow_nan=False))
            if x == 'wasm' and report['over']:
                raise ValueError('Fusion exceeds Studio tolerance')


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve())
