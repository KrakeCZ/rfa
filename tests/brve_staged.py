"""Opt-in real BRVE regression. Pass the pinned brve.pth after building the site."""
import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CHECK = """async local => {
  const {materializeSequence}=await import('/assets/rt/temporal.js')
  const {stagedBrve}=await import('/assets/rt/brve-pipeline.js')
  const {openGraph}=await import('/assets/rt/onnx.js')
  const {bytes}=await materializeSequence('brve',document.querySelector('#probe').files[0])
  const shape=[1,3,128,128,4],data=new Float32Array(196608)
  let seed=3
  const samples=[
    ['sign',i=>(i%199)/1000],
    ['dark',()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*.02],
    ['flat',()=>.01]
  ]
  const refs=[]
  const cpu=await openGraph(bytes,'wasm',1)
  try{
    for(const [,value] of samples){
      for(let i=0;i<data.length;i++)data[i]=value(i)
      const frames=new cpu.ort.Tensor('float32',data,shape)
      let outputs
      try{
        outputs=await cpu.session.run({frames})
        refs.push({input:data.slice(),raw:(await outputs.result.getData()).slice()})
      }finally{
        frames.dispose()
        outputs?.result.dispose()
      }
    }
  }finally{await cpu.session.release()}
  const graph=stagedBrve(bytes,undefined,undefined,local)
  try{
    for(const [i,{input,raw}] of refs.entries()){
      const start=performance.now(),progress=[]
      const got=await graph.run('frames','result',input,shape,[1,128,128,4],m=>progress.push(m))
      const error=got.reduce((a,v,j)=>Math.max(a,Math.abs(v-raw[j])),0)
      if(got.length!==raw.length||!(error<=1/255)||progress.length!==9||graph.quality.checked!==i+1)
        throw Error('BRVE '+samples[i][0]+' '+error)
      if(graph.quality.gpuChecks!==12*(i+1))throw Error('Missing GPU checks')
      if(local&&(graph.quality.replaced||graph.quality.whole+graph.quality.patched<graph.quality.corrected||
          !Number.isFinite(graph.quality.savedBytes)))throw Error('BRVE local check failed')
      console.log(JSON.stringify({name:samples[i][0],error,ms:performance.now()-start,...graph.quality}))
    }
    if(graph.quality.replaced===samples.length)throw Error('All final tiles fell back to CPU')
  }finally{await graph.close()}
}"""

INDEPENDENT = """async () => {
  const {probeTemporal}=await import('/assets/rt/temporal.js')
  const q=await probeTemporal('brve',document.querySelector('#probe').files[0],3,'independent',
    name=>console.log(JSON.stringify({name})))
  if(q.checked!==3||q.total!==196608||q.samples.length!==3||
     q.samples.some(s=>!Number.isFinite(s.maxError))||
     q.samples.reduce((n,s)=>n+s.over,0)!==q.over)
    throw Error('Incomplete BRVE comparison')
  console.log(JSON.stringify({name:'summary',...q}))
  if(q.over)throw Error('Raw BRVE exceeds 1/255 without CPU corrections')
}"""

SPARSE = """async () => {
  const {materializeSequence}=await import('/assets/rt/temporal.js')
  const {sparseProbe}=await import('/assets/rt/brve-sparse.js')
  const {bytes}=await materializeSequence('brve',document.querySelector('#probe').files[0])
  // Print a reproducible fingerprint from the unmodified model, never a GPU output.
  const {openGraph}=await import('/assets/rt/onnx.js')
  const original=await openGraph(bytes,'wasm',1)
  const fixture=new original.ort.Tensor('float32',Float32Array.from({length:196608},(_,i)=>(i%199)/1000),[1,3,128,128,4])
  let base
  try{
    base=await original.session.run({frames:fixture})
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',base.result.data)),
      b=>b.toString(16).padStart(2,'0')).join('')
    console.log(JSON.stringify({name:'original-sign-sha256',hash}))
  }finally{fixture.dispose();base?.result.dispose();await original.session.release()}
  let seed=3
  for(const [name,value] of [['sign',i=>(i%199)/1000],['dark',()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*.02],
    ['flat',()=>.01],['bright',i=>{if(!i)seed=3;return (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296}]]){
    const q=await sparseProbe(bytes,msg=>console.log(JSON.stringify({name,msg})),Float32Array.from({length:196608},(_,i)=>value(i)))
    console.log(JSON.stringify({name,...q}))
    if(q.cpuRuns!==2||q.over!==0||q.layers!==120||q.total!==65536||!(q.maxError<=1/255)||!(q.patchBytes>0&&q.patchBytes<=33554432))
      throw Error('BRVE sparse check failed')
  }
}"""

if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=ROOT/'_site')) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        flags = ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
                 '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--disable-vulkan-surface']
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                     args=flags if os.getenv('SWIFTSHADER') == '1' else [])
        page = browser.new_page()
        page.on('console', lambda msg: print(msg.text, flush=True) if msg.text.startswith('{"name"') else None)
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.evaluate("document.body.appendChild(Object.assign(document.createElement('input'),{type:'file',id:'probe'}))")
        page.set_input_files('#probe', Path(sys.argv[1]))
        page.evaluate(SPARSE if "--sparse" in sys.argv else INDEPENDENT if '--independent' in sys.argv else CHECK, '--local' in sys.argv)
        browser.close()
