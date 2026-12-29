"""Optional Chromium check with local Zero-DCE, Real-ESRGAN or catalog weights."""
import argparse
import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright
from browser import Handler, ROOT


def select_weights(page, filename):
    page.evaluate("""() => {
        const f=document.createElement('input')
        f.type='file'
        f.id='testWeights'
        document.body.append(f)
    }""")
    page.set_input_files('#testWeights', filename)


def check(page, url, filename):
    page.goto(url)
    page.locator('#quality option').first.wait_for(state='attached')
    # Use the same hash verification and generated test data on both paths.
    select_weights(page, filename)
    return page.evaluate("""async() => {
      const weights=document.getElementById('testWeights').files[0]
      const {gpuEngine}=await import('../assets/live/webgpu.js')
      const {readWeights}=await import('../assets/live/models.js')
      const {bytes,name}=await readWeights(weights)
      if(name!=='zero')throw Error('Expected Zero-DCE')
      const {instance:{exports:z}}=await WebAssembly.instantiate(
        await (await fetch('../assets/live/preview.wasm')).arrayBuffer())
      new Uint8Array(z.memory.buffer,z.model_ptr(),bytes.byteLength).set(new Uint8Array(bytes))
      z.prepare()
      const zero=await gpuEngine(bytes), fast=await gpuEngine(null)
      const mixed=await gpuEngine(bytes,null,true)
      const checks=[]
      for(const [w,h,edge] of [[128,96,64],[96,128,64],[97,129,128],[128,96,64]]) {
        const pixels=new Uint8ClampedArray(w*h*4)
        for(let i=0;i<pixels.length;i++) pixels[i]=(i%4===3?255:(i*17)%90)
        const cpu=new Uint8ClampedArray(z.memory.buffer,z.image_ptr(),pixels.length)
        cpu.set(pixels)
        if(!z.preview(w,h,edge)) throw Error('CPU preview failed')
        const result=await zero(pixels.slice(),w,h,edge)
        const half=await mixed(pixels.slice(),w,h,edge)
        const matrix=await fast(pixels.slice(),w,h)
        const ref=pixels.slice()
        for(let i=0;i<pixels.length;i+=4){
          const y=.213*ref[i]+.715*ref[i+1]+.072*ref[i+2]
          for(let j=i;j<i+3;j++)ref[j]=1.5*(y+1.3*(ref[j]-y))-23.75
        }
        const diff=(a,b)=>a.reduce((m,v,i)=>Math.max(m,Math.abs(v-b[i])),0)
        checks.push({w,h,edge,precision:mixed.precision,mixed:diff(result.pixels,half.pixels),zero:diff(cpu,result.pixels),fast:diff(ref,matrix.pixels)})
      }
      return checks
    }""")


def check_onnx(page, url, filename, family):
    # No fetching, patching or rebundling weights in this test. Exercise
    # the actual worker and fail if the GPU run silently selected the CPU.
    page.goto(url)
    select_weights(page, filename)
    return page.evaluate("""async family => {
      const {session}=await import('./assets/lab/session.js')
      const {difference,pattern}=await import('./assets/lab/performance.js')
      const file=document.querySelector('#testWeights').files[0]
      const {readCustom}=await import('./assets/live/custom.js')
      const spec=family?(await readCustom(file)).spec:null
      if(family&&!spec.profile?.edge)throw Error('Select an ONNX or PT/PTH catalog profile')
      const edge=family?spec.profile.edge:128
      const out=family?edge:512
      const input=pattern(edge,edge)
      async function run(accelerator){
        const c={kind:family?'custom':'sr',edge,file,accelerator,hash:spec?.hash,strict:true,
          frameTuning:{color:'rgb',ranges:{order:'rgb',inRange:'unit',outRange:'unit'}}}
        const engine=session(c,new AbortController().signal,()=>{})
        try{
          const frame=await engine.process(input,edge,edge)
          if(frame.w!==out||frame.h!==out||frame.pixels.length!==out*out*4)
            throw Error('Unexpected output shape')
          if(accelerator==='webgpu'&&engine.backend!=='ONNX · WebGPU')
            throw Error(engine.backend)
          return frame.pixels
        }finally{engine.close()}
      }
      return difference(await run('wasm'),await run('webgpu'))
    }""", family)


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('weights', type=Path)
    modes = args.add_mutually_exclusive_group()
    modes.add_argument('--sr', action='store_true', help='Check pinned Real-ESRGAN x4v3 ONNX instead of Zero-DCE')
    modes.add_argument('--family', action='store_true', help='Check a catalog PT, PTH or ONNX model')
    args.add_argument('--swiftshader', action='store_true', help='Use software WebGPU for correctness only')
    options = args.parse_args()
    flags = ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
             '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--disable-vulkan-surface'] if options.swiftshader else []
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=ROOT/'_site')) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('BROWSER_PATH'), args=flags)
            url = f'http://127.0.0.1:{server.server_port}/'
            if options.sr or options.family:
                mae = check_onnx(browser.new_page(), url, options.weights, options.family)
                print(options.weights.name, 'WebGPU vs CPU RGB MAE:', mae)
                assert mae <= 2
            else:
                for row in check(browser.new_page(), url+'kamera/', options.weights):
                    print(row)
                    assert row['mixed'] <= 3,row
                    assert max(row['zero'], row['fast']) <= 1, row
            browser.close()
        server.shutdown()
