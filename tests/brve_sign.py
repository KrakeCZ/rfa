"""Optional BRVE diagnostic. Report the first six pre-Sign tensors, not final image error.

Run after building the site with Python onnx and Playwright installed.
Only the pinned checkpoint is accepted. No model or image is written to disk.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
import sys
import threading

import onnx
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def verified_model(path):
    data = subprocess.check_output(['node', '--input-type=module', '-e', """
      import {materializeSequence} from './assets/rt/temporal.js'
      import {readFileSync} from 'node:fs'
      const file=new Blob([readFileSync(process.argv[1])])
      process.stdout.write((await materializeSequence('brve',file)).bytes)
    """, str(path.resolve())], cwd=ROOT)
    return onnx.load_model_from_string(data)


def prefix(path):
    model = verified_model(path)
    graph = model.graph
    # Activation Sign alternates with weight Sign in this exact ONNX export.
    signs = [node for node in graph.node if node.op_type == 'Sign']
    assert len(signs) == 240
    names = [node.input[0] for node in signs[:12:2]]
    assert all(name.endswith('/move0/Add_output_0') for name in names)
    needed = set(names)
    nodes = []
    for node in reversed(graph.node):
        if needed.intersection(node.output):
            needed.update(node.input)
            nodes.append(node)
    params = [p for p in graph.initializer if p.name in needed]
    del graph.node[:]
    graph.node.extend(reversed(nodes))
    del graph.initializer[:]
    graph.initializer.extend(params)
    del graph.output[:]
    for name in names:
        graph.output.append(onnx.helper.make_tensor_value_info(name, onnx.TensorProto.FLOAT, None))
    return model.SerializeToString()


PROBE = """async disableFusion => {
  const {openGraph}=await import('/assets/rt/onnx.js')
  const bytes=new Uint8Array(await document.querySelector('#signProbe').files[0].arrayBuffer())
  const data=new Float32Array(3*128*128*4)
  let seed=3
  for(let i=0;i<data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    data[i]=seed/4294967296*.02
  }
  async function run(backend){
    const r=await openGraph(bytes,backend,1,undefined,disableFusion&&backend==='webgpu')
    const frames=new r.ort.Tensor('float32',data,[1,3,128,128,4])
    const values={}
    let out
    try{
      out=await r.session.run({frames})
      for(const [name,tensor] of Object.entries(out)){
        r.verify(tensor)
        values[name]=(await tensor.getData()).slice()
      }
      return values
    }finally{
      for(const t of Object.values(out||{}))t.dispose()
      frames.dispose()
      await r.session.release()
    }
  }
  const cpu=await run('wasm'),gpu=await run('webgpu')
  return Object.keys(cpu).map(name=>{
    const a=cpu[name],b=gpu[name]
    if(!a.length||a.length!==b.length)throw Error(name)
    let max=0,flips=0,first
    for(let i=0;i<a.length;i++){
      max=Math.max(max,Math.abs(a[i]-b[i]))
      if(Math.sign(a[i])!==Math.sign(b[i])){
        flips++
        first??={index:i,cpu:a[i],gpu:b[i]}
      }
    }
    if(!Number.isFinite(max))throw Error(name)
    return {name,max,flips,first}
  })
}"""


def evaluate(path, script, build=prefix, argument=None, reference=None):
    probe = build(path)
    flags = ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
             '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--disable-vulkan-surface']
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=ROOT/'_site')) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                     args=flags if os.getenv('SWIFTSHADER') == '1' else [])
        page = browser.new_page()
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.evaluate("document.body.appendChild(Object.assign(document.createElement('input'),{type:'file',id:'signProbe'}))")
        page.set_input_files('#signProbe', dict(name='probe.onnx', mimeType='application/octet-stream', buffer=probe))
        if reference is not None:
            page.evaluate("document.body.appendChild(Object.assign(document.createElement('input'),{type:'file',id:'referenceProbe'}))")
            page.set_input_files('#referenceProbe', dict(name='reference.onnx', mimeType='application/octet-stream', buffer=reference))
        try:
            if argument is None:
                argument = os.getenv('BRVE_DISABLE_FUSION') == '1'
            return page.evaluate(script, argument)
        finally:
            browser.close()


if __name__ == '__main__':
    results = evaluate(Path(sys.argv[1]), PROBE)
    assert len(results) == 6
    for row in results:
        print(row)
