"""Opt-in Chromium integration test with a synthetic camera and SwiftShader."""
import json
import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from browser import Handler, ROOT, VIDEO, sqrt_graph


def report(page, path):
    with page.expect_download() as save:
        page.click('#report')
    data = json.loads(save.value.path().read_text(encoding='utf-8'))
    assert data['framePath'] == path and data['engine'] == 'WebGPU', data
    assert data['pipeline']['samples'] >= 5
    print(path, data['pipeline'], flush=True)


def split_transfer(browser, url):
    """Two tiny ONNX ReLUs exercise the BRVE handoff without trained weights."""
    def varint(n):
        return bytes([n]) if n < 128 else bytes([128 + n % 128]) + varint(n >> 7)

    def field(key, value):
        if isinstance(value, int):
            return varint(8 * key) + varint(value)
        return varint(8 * key + 2) + varint(len(value)) + value

    def tensor(name):
        shape = b''.join(field(1, field(1, d)) for d in [1, 28, 128, 128])
        dtype = field(1, 1) + field(2, shape)
        return field(1, name) + field(2, field(1, dtype))

    def model(x, y):
        node = field(1, x) + field(2, y) + field(4, b'Relu')
        graph = field(1, node) + field(2, b'check') + field(11, tensor(x)) + field(12, tensor(y))
        return list(field(1, 8) + field(7, graph) + field(8, field(2, 17)))

    page = browser.new_page()
    page.goto(url + 'kamera/?mode=fast')
    page.evaluate("""async graphs=>{
      const {checkedGraph,exportGraph}=await import('../assets/rt/checked-graph.js')
      const [full,trunk,head]=graphs.map(b=>new Uint8Array(b))
      const {openGraph}=await import('../assets/rt/onnx.js?v=check95')
      let bound,destination
      async function open(...args){
        const runtime=await openGraph(...args)
        if(args[1]==='webgpu'){
          const run=runtime.session.run.bind(runtime.session)
          runtime.session.run=(feeds,fetches)=>{
            const tensor=feeds.packed
            if(tensor.location!=='gpu-buffer'||(bound&&bound!==tensor.gpuBuffer))
              throw Error('Expected one shared GPU input')
            bound=tensor.gpuBuffer
            const buffer=fetches?.result?.gpuBuffer
            if(!buffer||(destination&&buffer!==destination))throw Error('Expected one shared GPU output')
            destination=buffer
            return run(feeds,fetches)
          }
        }
        return runtime
      }
      const graph=await checkedGraph(full,true,false,open,{trunk,head})
      const dims=[1,28,128,128],a=new Float32Array(28*128*128)
      try{
        for(let k=0;k<8;k++){
          for(let i=0;i<a.length;i++)a[i]=(i%17)-k
          const out=await graph.run('frames','result',a,dims,dims)
          if(out.length!==a.length||!out.every((x,i)=>x===Math.max(0,a[i])))
            throw Error('Split handoff mismatch at step '+k)
        }
      }finally{await graph.close()}
      if(!bound)throw Error('Missing GPU input')
      bound=destination=null
      const tiles=await exportGraph(full,true,false,open,{trunk,head})
      let previous
      try{
        for(let k=0;k<4;k++){
          for(let i=0;i<a.length;i++)a[i]=(i%17)-k
          const out=await tiles.runTile('frames','result',a,dims,dims)
          if(tiles.quality.fallback||(previous&&out!==previous)||!out.every((x,i)=>x===Math.max(0,a[i])))
            throw Error('Stale GPU tile '+k)
          previous=out
        }
      }finally{await tiles.close()}
      const {makeBridge}=await import('../assets/rt/brve-bridge.js')
      const left=await openGraph(trunk,'webgpu',1)
      const right=await openGraph(head,'webgpu',1)
      const levels=new Float32Array(56)
      levels[55]=.25
      const bridge=await makeBridge(left.ort,{frames:dims,packed:dims},{packed:levels})
      try{
        const ref=new Float32Array(a.length)
        for(const [x,y,expected] of [[0,2**-26,1],[.249,.251,1],[.25,.251,1],[.5,.501,0],[.5,.6,1],[0,0,0]]){
          a.fill(0)
          ref.fill(0)
          a[a.length-1]=x
          ref[a.length-1]=y
          const {count,signFix,signChanges}=await bridge.run(left,a,{packed:ref})
          if(signChanges!==Number(signFix))throw Error("BRVE sign count")
          if(count!==expected||signFix!==(y===2**-26||y===.251))throw Error('Incorrect BRVE correction count')
          const {result}=await right.session.run({packed:bridge.input('packed')})
          try{
            const data=await result.getData()
            if(data.at(-1)!==Math.fround(expected?y:x))throw Error('Incorrect BRVE handoff')
          }finally{result.dispose()}
        }
        a.fill(.25)
        ref.fill(.25)
        ref[ref.length-1]=.251
        ref[ref.length-2]=.249
        const both=await bridge.run(left,a,{packed:ref})
        if(!both.signFix||both.signChanges!==2||both.count!==1)throw Error('Two crossings in one tensor')
        const local=await makeBridge(left.ort,{frames:dims,packed:dims},{packed:levels},true)
        try{
          for(const large of [false,true,false]){
            a.fill(.5)
            ref.fill(.501)
            a[a.length-1]=.25
            ref[a.length-1]=large?.6:.251
            const q=await local.run(left,a,{packed:ref})
            if(q.signChanges!==1||q.whole!==Number(large)||q.count!==1)throw Error('BRVE local counters')
            const {result}=await right.session.run({packed:local.input('packed')})
            try{
              const output=await result.getData()
              if(output.at(-1)!==ref.at(-1)||output[0]!== (large?ref[0]:a[0]))throw Error('BRVE local correction')
            }finally{result.dispose()}
          }
        }finally{local.close()}
        const direct=await makeBridge(left.ort,{frames:dims,packed:dims})
        try{
          for(const value of [.25,.5,0]){
            a.fill(value)
            await direct.forward(left,a)
            const {result}=await right.session.run({packed:direct.input('packed')})
            try{
              const output=await result.getData()
              if(!output.every(x=>x===value))throw Error('Stale BRVE output without corrections')
            }finally{result.dispose()}
          }
        }finally{direct.close()}
      }finally{
        await Promise.all([left.session.release(),right.session.release()])
        bridge.close()
      }
    }""", [model(b'frames', b'result'), model(b'frames', b'packed'), model(b'packed', b'result')])
    page.close()
    print('8/8 ONNX WASM -> WebGPU split handoffs passed', flush=True)


def check(browser, url):
    page = browser.new_page(viewport={'width': 390, 'height': 820})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url + 'kamera/?mode=fast')
    # Asymmetric stripes make both mirroring and the crop boundaries observable.
    assert page.evaluate('''async () => {
      const {videoRenderer}=await import('../assets/live/video-gpu.js?v=1')
      const device=await (await navigator.gpu.requestAdapter()).requestDevice()
      let writes=0
      const write=device.queue.writeBuffer.bind(device.queue)
      device.queue.writeBuffer=(...args)=>{writes++;return write(...args)}
      const render=await videoRenderer(device)
      const c=new OffscreenCanvas(160,80), g=c.getContext('2d')
      for(let i=0;i<4;i++){
        g.fillStyle=['red','lime','blue','white'][i]
        g.fillRect(i*40,0,40,80)
      }
      const frame=new VideoFrame(c,{timestamp:0})
      for(const [mirror,crop] of [[false,1],[false,1],[true,1],[true,2]]){
        const bitmap=await render(frame,80,40,mirror,crop)
        bitmap.close()
      }
      const out=await render(frame,80,40,true,2)
      if(writes!==3)throw Error('Geometry uploads '+writes)
      render.close()
      const dest=new OffscreenCanvas(160,40).getContext('2d')
      dest.drawImage(out,0,0)
      const rgb=x=>Array.from(dest.getImageData(x,20,1,1).data).slice(0,3)
      out.close()
      frame.close()
      device.destroy()
      return [rgb(5),rgb(75)]
    }''') == [[0,0,255],[0,255,0]]
    page.evaluate(VIDEO)
    page.click('[data-mode=fast]')
    page.select_option('#accelerator', 'webgpu')
    page.select_option('#previewSize', '640')
    page.click('#start')
    expect(page.locator('#device')).to_contain_text('WebGPU', timeout=20000)
    page.wait_for_timeout(3000)
    report(page, 'rgba')
    page.check('#videoGpu')
    expect(page.locator('#videoGpuStatus')).to_contain_text('Aktivní', timeout=15000)
    page.wait_for_timeout(3000)
    report(page, 'videoFrame')
    # Read both canvases in one task, including the moving red rectangle.
    result = page.evaluate("""() => {
      const read=id=>document.getElementById(id).getContext('2d').getImageData(0,0,640,360).data
      const a=read('original'), b=read('processed')
      let diff=0, red=0
      for(let i=0;i<a.length;i+=4){
        if(a[i]>160)red++
        const y=.213*a[i]+.715*a[i+1]+.072*a[i+2]
        for(let j=0;j<3;j++){
          const ref=Math.max(0,Math.min(255,Math.round(1.5*(y+1.3*(a[i+j]-y))-23.75)))
          diff=Math.max(diff,Math.abs(ref-b[i+j]))
        }
      }
      return [diff,red,a.slice(-4)[0]]
    }""")
    print('Max error, red area, background', result)
    assert result[0] <= 2 and result[1] == 140*360 and abs(result[2]-38)<=1
    page.select_option('#color','gray',force=True)
    expect(page.locator('#videoGpuStatus')).to_contain_text('Běžná cesta')
    page.wait_for_timeout(2000)
    report(page,'rgba')
    page.select_option('#color','rgb',force=True)
    expect(page.locator('#videoGpuStatus')).to_contain_text('Aktivní')
    page.click('#stopCam')
    assert page.evaluate('videoTrack.readyState==="ended"')
    # Simulate a blocked shader module and require stock WebGPU to keep running.
    page.route('**/video-gpu.js*', lambda route: route.abort())
    page.click('#start')
    expect(page.locator('#videoGpuStatus')).to_contain_text('Přímý přenos selhal', timeout=15000)
    page.wait_for_timeout(2500)
    report(page,'rgba')
    assert page.evaluate('window.calls===2')
    page.click('#stopCam')
    page.goto(url+'#hwManager')
    page.click('#bufferTest')
    expect(page.locator('#bufferDownload')).to_be_visible(timeout=145000)
    with page.expect_download() as save:
        page.click('#bufferDownload')
    results=json.loads(save.value.path().read_text())['results']
    print('GPU buffer results', results, flush=True)
    assert results['onnx']['ok'] and results['lite']['ok'], results
    # CI runs a known software GPU. Neither stale replay nor falling back
    # to the ordinary session is a pass for this fixed control graph.
    assert results['capture']['ok'] and results['warm']['ok'], results
    for result in results.values():
        if result['ok']:
            assert len(result['times'])==3 and result['maxError']<0.002
    assert not errors, errors
    page.close()


def models(browser,url):
    p=browser.new_page(viewport={'width':390,'height':820})
    p.on('console',lambda msg:print(msg.text[:500],flush=True))
    p.goto(url+'kamera/?mode=custom')
    # Opset 17 Sqrt, input/output float32 [1,3,64,96]. Change input between passes.
    samples=p.evaluate("""async()=>{
      const {ortVideo}=await import('../assets/rt/model-video.js')
      const ort=await import('../assets/ort/ort.webgpu.min.mjs')
      ort.env.wasm.numThreads=1
      ort.env.wasm.wasmPaths=new URL('../assets/ort/',location.href).href
      const bytes=Uint8Array.from(atob('CAg6YAoVCgVpbnB1dBIGb3V0cHV0IgRTcXJ0EgR0ZXN0Wh8KBWlucHV0EhYKFAgBEhAKAggBCgIIAwoCCEAKAghgYiAKBm91dHB1dBIWChQIARIQCgIIAQoCCAMKAghACgIIYEIECgAQEQ=='),x=>x.charCodeAt(0))
      const session=await ort.InferenceSession.create(bytes,{executionProviders:['webgpu'],preferredOutputLocation:'gpu-buffer'})
      const run=ortVideo(()=>{},ort,session,{w:96,h:64,layout:'NCHW',shape:[1,3,64,96]},bytes)
      const device=ort.env.webgpu.device
      const external=device.importExternalTexture.bind(device)
      let imports=0
      device.importExternalTexture=(...args)=>{imports++;return external(...args)}
      const c=new OffscreenCanvas(160,80),g=c.getContext('2d'),samples=[]
      for(const color of ['#004000','#400000']){
        g.fillStyle=color;g.fillRect(0,0,80,80)
        g.fillStyle='#000040';g.fillRect(80,0,80,80)
        const f=new VideoFrame(c,{timestamp:0})
        const image=await run.video(f,80,40,true,2)
        g.drawImage(image,0,0);image.close();f.close()
        for(const x of [85,155])samples.push([...g.getImageData(x,20,1,1).data].slice(0,3))
      }
      if(imports!==2)throw Error('Expected one texture per frame')
      await run.closeVideo()
      await run.closeVideo()
      console.log('graph capture validation',run.capture)
      if(run.capture!=='verified')throw Error('Capture control failed')
      // A broken candidate returns a valid buffer without writing any output.
      // Its zeroes must never reach the canvas, and it must be released once.
      let released=0
      const broken={env:ort.env,Tensor:ort.Tensor,InferenceSession:{create:async()=>({
        run:async(_,outputs)=>outputs,release:async()=>{released++}
      })}}
      const fallback=ortVideo(()=>{},broken,session,{w:96,h:64,layout:'NCHW',shape:[1,3,64,96]},bytes)
      for(const color of ['#004000','#400000']){
        g.fillStyle=color;g.fillRect(0,0,160,80)
        const frame=new VideoFrame(c,{timestamp:0})
        const image=await fallback.video(frame,80,40,false,1)
        g.drawImage(image,0,0);image.close();frame.close()
        const actual=[...g.getImageData(120,20,1,1).data].slice(0,3)
        if(actual.join()!==(color==='#004000'?'0,128,0':'128,0,0'))throw Error('Stale output')
      }
      await fallback.closeVideo()
      if(fallback.capture!=='fallback'||released!==1)throw Error('Invalid capture cleanup')
      console.log('Invalid capture rejected, two fresh frames passed')
      await session.release()
      return samples
    }""")
    print('direct ONNX',samples,flush=True)
    assert samples==[[0,0,128],[0,128,0],[0,0,128],[128,0,0]]
    p.evaluate(VIDEO)
    p.click('#custom')
    p.set_input_files('#file',dict(name='sqrt.tflite',mimeType='application/octet-stream',buffer=sqrt_graph()))
    expect(p.locator('#customSize')).to_contain_text('pevný profil')
    p.select_option('#accelerator','webgpu')
    p.check('#videoGpu')
    p.click('#start')
    expect(p.locator('#videoGpuStatus')).to_contain_text('Aktivní',timeout=30000)
    p.wait_for_timeout(1500)
    error=p.evaluate("""()=> {
      const read=c=>c.getContext('2d').getImageData(c.width>>1,c.height-4,1,1).data
      const a=read(document.querySelector('#original')),b=read(document.querySelector('#processed'))
      return a[3]===255&&b[3]===255?Math.max(...[0,1,2].map(i=>Math.abs(Math.sqrt(a[i]*255)-b[i]))):999
    }""")
    print('direct LiteRT error',error,flush=True)
    assert error<3
    p.select_option('#color','gray',force=True)
    expect(p.locator('#videoGpuStatus')).to_contain_text('Běžná cesta')
    p.click('#stopCam')
    p.close()


if __name__ == '__main__':
    if os.getenv('RUNNER_OS')=='Linux':
        from sid_native import verify
        verify()
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=ROOT/'_site')) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            cases=[check,models,split_transfer]
            if os.getenv('GITHUB_EVENT_NAME')=='pull_request' or os.getenv('TEST_TRAINED_VIDEO')=='1':
                from trained_video import trained, precision_pair, portrait_sr
                cases.extend([precision_pair,trained,portrait_sr])
            # Release the software GPU and WASM heaps between heavy model suites.
            for test in cases:
                browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_PATH'),args=[
                    '--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader',
                    '--disable-vulkan-surface','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
                try:
                    test(browser, f'http://127.0.0.1:{server.server_port}/')
                finally:
                    browser.close()
