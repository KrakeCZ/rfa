"""Opt-in WASM parity check. Run after building with python tests/brve_shared.py brve.pth."""
import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CHECK = """async () => {
  const {openGraph}=await import('/assets/rt/onnx.js')
  const {materializeSequence,splitBrve,assembleBrve}=await import('/assets/rt/temporal.js')
  const {default:recipes}=await import('/assets/rt/brve-split.js')
  const {bytes}=await materializeSequence('brve',document.querySelector('#probe').files[0])
  const shape=[1,3,128,128,4],data=new Float32Array(3*128*128*4)
  async function evaluate(model){
    const r=await openGraph(model,'wasm')
    const frames=new r.ort.Tensor('float32',data,shape)
    let out
    try{
      out=await r.session.run({frames})
      const copy={}
      for(const [name,tensor] of Object.entries(out)){
        const arr=await tensor.getData()
        if(!arr.every(Number.isFinite))throw Error(name)
        copy[name]=arr.slice()
      }
      return copy
    }finally{
      frames.dispose()
      for(const t of Object.values(out??{}))t.dispose()
      await r.session.release()
    }
  }
  function same(x,y){
    return x.length===y.length&&x.every((v,i)=>Object.is(v,y[i]))
  }
  const checks=[]
  for(const amplitude of [.02,1]){
    let seed=3
    for(let i=0;i<data.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      data[i]=seed/4294967296*amplitude
    }
    const original=await evaluate(bytes)
    const {default:recipe}=await import('/assets/rt/brve-stages.js')
    const tapped=await evaluate(await assembleBrve(bytes,recipe.baseline))
    if(!same(original.result,tapped.result))throw Error('Staged reference mismatch '+amplitude)
    for(const [name,dims] of Object.entries(recipe.shapes)){
      if(tapped[name].length!==dims.reduce((a,b)=>a*b))throw Error(name)
    }
    checks.push({mode:'full',amplitude,raw:tapped.result.length,taps:Object.keys(recipe.shapes).length})
    const fusion=await splitBrve(bytes,'fusion')
    const {packed}=await evaluate(fusion.trunk)
    const head=await openGraph(fusion.head,'wasm')
    const input=new head.ort.Tensor('float32',packed,[1,28,128,128])
    let output
    try{
      output=(await head.session.run({packed:input})).result
      const values=await output.getData()
      if(values.length!==original.result.length||!values.every((v,i)=>Math.abs(v-original.result[i])<=1/255))throw Error('Centre frame mismatch '+amplitude)
    }finally{output?.dispose();input.dispose();await head.session.release()}
    checks.push({mode:'fusion',amplitude,packed:packed.length})
    for(const [mode,key] of [['base-checked','base'],['last-checked','decoder'],['deep','deep']]){
      const parts=recipes[key].trunk.parts
      const old=new Blob(parts.map(p=>typeof p==='string'?
        Uint8Array.from(atob(p),c=>c.charCodeAt(0)):bytes.subarray(...p)))
      const separate=await evaluate(new Uint8Array(await old.arrayBuffer()))
      const split=await splitBrve(bytes,mode)
      const shared=await evaluate(split.trunk)
      if(!same(original.result,shared.result)||!same(separate.packed,shared.packed))
        throw Error('BRVE mismatch '+mode+' '+amplitude)
      checks.push({mode,amplitude,raw:shared.result.length,packed:shared.packed.length})
    }
  }
  return checks
}"""

if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=ROOT/'_site')) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
        page = browser.new_page()
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.evaluate("document.body.appendChild(Object.assign(document.createElement('input'),{type:'file',id:'probe'}))")
        page.set_input_files('#probe', Path(sys.argv[1]))
        print(page.evaluate(CHECK))
        browser.close()
