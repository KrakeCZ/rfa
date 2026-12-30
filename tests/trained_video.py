"""Opt-in upstream integration. No trained data are bundled or persisted."""
import hashlib
import json
import re
import zlib
from urllib.request import urlopen
from urllib.error import URLError
from browser import ROOT

COMPARE = """async ({kind,hash,side})=>{
  const file=document.querySelector('#file').files[0]
  const worker=new Worker('../assets/rt/camera-worker.js')
  function ask(msg,transfer=[]){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('worker timeout')),kind==='custom'?180000:60000)
      worker.onmessage=({data})=>{
        if(['ready','frame','error','lost','videoFallback'].includes(data.type)){
          clearTimeout(timer)
          if(data.type==='ready'||data.type==='frame')resolve(data)
          else reject(Error(data.error||data.type))
        }
      }
      worker.postMessage(msg,transfer)
    })
  }
  try{
    const options={live:true,capture:kind==='custom',accelerator:'webgpu',threads:1,hash,side}
    const ready=await ask({type:'init',kind,file,edge:side,options})
    if(!ready.support.directVideo)return {unsupported:ready.backend}
    const {w,h}=side?{w:side,h:side}:(await (await import('../assets/live/custom.js')).readCustom(file)).spec.input
    const c=new OffscreenCanvas(w,h),g=c.getContext('2d')
    const tuning={color:'rgb',ranges:{order:'rgb',inRange:'unit',outRange:'unit'}}
    const errors=[]
    for(const color of ['#203048','#704030']){
      g.fillStyle=color;g.fillRect(0,0,w,h)
      const rgba=g.getImageData(0,0,w,h).data
      const msg={type:'frame',edge:side,w,h,tuning,mirror:false,crop:1}
      const ref=await ask({...msg,rgba},[rgba.buffer])
      const videoFrame=new VideoFrame(c,{timestamp:0})
      const {bitmap,capture}=await ask({...msg,videoFrame},[videoFrame])
      g.drawImage(bitmap,-w,0)
      bitmap.close()
      const out=g.getImageData(0,0,w,h).data
      let max=0,sum=0
      for(let i=0;i<out.length;i++){
        const d=Math.abs(out[i]-ref.pixels[i])
        max=Math.max(max,d);sum+=d
      }
      errors.push({capture,max,mean:sum/(w*h*3)})
    }
    return {backend:ready.backend,errors}
  }finally{worker.terminate()}
}"""


def trained(browser,url):
    retinex(browser,url)
    profiles=json.loads((ROOT/'assets/rt/profiles.js').read_text().split('export const profiles=')[1])
    source=(ROOT/'assets/live/models.js').read_text()
    def value(key):
        return re.search(r"const "+key+r" = '([^']+)'",source)[1]
    cases=[p for p in profiles if p['name'] in ('MobileIE-6Ch','Multinex-Nano · LOL-v1','Multinex · LOL-v1','MobileIE · LOL-v1')]
    cases.append(dict(name='MIRNet',url=value('MIR_URL'),hash=value('MIR')))
    failures=[]
    for case in cases:
        name=case['name']
        try:
            with urlopen(case['url'],timeout=25) as f:
                data=f.read(35782911 if name=='MIRNet' else 48000000)
        except (URLError,TimeoutError) as e:
            print('Skipped download',name,str(e),flush=True)
            continue
        if name=='MIRNet':
            assert hashlib.sha256(data[100:]).hexdigest()==value('PACKED')
            data=zlib.decompress(data[100:],-15)
        assert hashlib.sha256(data).hexdigest()==case['hash'],name
        p=browser.new_page()
        p.on('console',lambda msg:print(msg.text[:300],flush=True) if 'VideoFrame' in msg.text else None)
        try:
            p.goto(url+'kamera/')
            # A detached file picker avoids invoking the camera UI import handler.
            p.evaluate("""()=>{document.querySelector('#file').id='oldFile'
              const f=document.createElement('input');f.type='file';f.id='file';document.body.append(f)}""")
            p.set_input_files('#file',dict(name='mirnet_dr.tflite' if name=='MIRNet' else case['url'].split('/')[-1],mimeType='application/octet-stream',buffer=data))
            mir=name=='MIRNet'
            result=p.evaluate(COMPARE,dict(kind='mir' if mir else 'custom',hash=case['hash'],
                                           side=64 if mir else 128 if case.get('sizes') else None))
            print('direct trained',name,result,flush=True)
            if name.startswith(('MobileIE-6Ch','Multinex')):
                if not result.get('errors') or any(row.get('capture')!='verified' for row in result['errors']):
                    failures.append(name)
                    continue
            if 'errors' in result:
                if not all(row['max']<=4 and row['mean']<1 for row in result['errors']):
                    failures.append(name)
        except Exception as error:
            print('direct failure',name,str(error)[:350],flush=True)
            failures.append(name)
        finally:
            p.close()
    assert not failures,failures


def precision_pair(browser,url):
    """Compare two pinned exports. Weight storage does not prove native half arithmetic."""
    root='https://huggingface.co/mlboydaisuke/zero-dce-litert/resolve/bebd79ce198baea5a9df22bc6c2ff5820dc6ab65/'
    files=[]
    for suffix,digest in [('', '5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1'),
                          ('_fp16','b440524026213a6e8c522232099ebb04ebb5b29c59ae90911df708e3208dbe0f')]:
        name='zerodce_512'+suffix+'.tflite'
        try:
            with urlopen(root+name+'?download=true',timeout=30) as f:
                data=f.read(400000)
        except (URLError,TimeoutError) as e:
            print('FP16 pair download unavailable',str(e),flush=True)
            return
        assert hashlib.sha256(data).hexdigest()==digest
        files.append(dict(name=name,mimeType='application/octet-stream',buffer=data))
    p=browser.new_page()
    try:
        p.goto(url+'kamera/')
        p.evaluate("""()=>{const f=document.createElement('input');f.type='file'
          f.multiple=true;f.id='pair';document.body.append(f)}""")
        p.set_input_files('#pair',files)
        result=p.evaluate("""async()=>{
          const a=new Uint8ClampedArray(512*512*4)
          let seed=5
          for(let i=0;i<a.length;i+=4){
            seed=(Math.imul(seed,1664525)+1013904223)>>>0
            const x=i/4%512,y=i>>11
            const v=y<200?x/8:y<400?x/8+(seed>>>28):x/2
            a.set([v,.8*v,1.2*v,255],i)
          }
          async function run(file){
            const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))]
              .map(v=>v.toString(16).padStart(2,'0')).join('')
            const w=new Worker('../assets/rt/camera-worker.js')
            try{
              return await new Promise((resolve,reject)=>{
                const timer=setTimeout(()=>reject(Error('Pair timeout')),90000)
                w.onerror=()=>reject(Error('Worker'))
                w.onmessage=({data})=>{
                  if(data.type==='ready')w.postMessage({type:'frame',rgba:a,w:512,h:512,
                    tuning:{color:'rgb',ranges:{order:'rgb',inRange:'unit',outRange:'unit'}}})
                  if(data.type==='error')reject(Error(data.error))
                  if(data.type==='frame'){clearTimeout(timer);resolve(data)}
                }
                w.postMessage({type:'init',kind:'custom',file,options:{hash,accelerator:'wasm'}})
              })
            }finally{w.terminate()}
          }
          const [fp32,fp16]=document.querySelector('#pair').files
          const x=await run(fp32),y=await run(fp16)
          let max=0,sum=0,clip=0
          const bias=[0,0,0]
          for(let i=0;i<a.length;i++)if(i%4!==3){
            const d=y.pixels[i]-x.pixels[i]
            bias[i%4]+=d/262144
            if(y.pixels[i]===255&&x.pixels[i]!==255)clip++
            sum+=Math.abs(d);max=Math.max(max,Math.abs(d))
          }
          return {max,mae:sum/786432,bias,clip,ms32:x.ms,ms16:y.ms}
        }""")
        print('FP16 vs FP32 Zero-DCE LiteRT WASM',result,flush=True)
        pair=p.evaluate("""async()=>{
          const {comparePair}=await import('../assets/lab/model-precision.js')
          const files=Array.from(document.querySelector('#pair').files)
          const signal=new AbortController().signal
          try{await comparePair([files[0],files[0]],signal,()=>{});throw Error('duplicate accepted')}
          catch(e){if(!e.message.includes('SHA-256'))throw e}
          const updates=[]
          try{
            const pair=await comparePair(files.reverse(),signal,msg=>updates.push(msg))
            for(const type of ['FP32','FP16']){
              const steps=updates.filter(m=>m.includes(type)&&m.includes('opakování ')&&m.includes(' / 5'))
              if(steps.length!==5||steps.some((m,i)=>!m.endsWith((i+1)+' / 5')))throw Error('Missing progress: '+updates)
            }
            return pair
          }
          catch(e){if(e.message.includes('Nepotvrzená GPU'))return {unsupported:e.message};throw e}
        }""")
        print('FP16 vs FP32 trained WebGPU',pair,flush=True)
        if 'unsupported' not in pair:
            assert pair['mae']<3 and pair['fp32']['medianMs']>0 and pair['fp16']['medianMs']>0
    finally:
        p.close()


def portrait_sr(browser,url):
    from tempfile import TemporaryDirectory
    from pathlib import Path
    from playwright.sync_api import expect
    import subprocess
    link='https://huggingface.co/Heliosoph/realesrgan-onnx/resolve/488e5dda07333179f229a6205d92135eea4c25e9/realesr-general-x4v3.onnx?download=true'
    try:
        with urlopen(link,timeout=30) as f:
            model=f.read(6000000)
    except (URLError,TimeoutError) as e:
        print('SR download unavailable',str(e),flush=True)
        return
    assert hashlib.sha256(model).hexdigest()=='09b757accd747d7e423c1d352b3e8f23e77cc5742d04bae958d4eb8082b76fa4'
    p=browser.new_page()
    try:
        p.goto(url)
        p.wait_for_selector('#before[data-ready]')
        p.click('#fast')
        p.set_input_files('#srFile',dict(name='x4v3.onnx',mimeType='application/octet-stream',buffer=model))
        p.click('#movie summary')
        with TemporaryDirectory() as d:
            for mode,src,duration,dst in [('sr', '72x128',11,'288,512'),('sr','288x512',1,'1152,2048'),
                                          ('sr2','256x144',1,'512,288'),('sr3','144x256',1,'432,768')]:
                p.select_option('#videoSize',mode)
                clip=Path(d)/(src+'.webm')
                subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size='+src+':rate=1',
                    '-f','lavfi','-i','sine=frequency=440','-t',str(duration),'-c:v','libvpx','-c:a','libopus',str(clip)],check=True)
                p.set_input_files('#clip',str(clip))
                p.click('#convert')
                expect(p.locator('#labStatus')).to_contain_text('se zvukem',timeout=160000)
                with p.expect_download() as save:
                    p.click('#labDownload')
                result=subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0',
                    '-show_entries','stream=width,height,nb_read_frames','-of','csv=p=0',str(save.value.path())])
                print('Portrait SR',src,result,p.inner_text('#labStatus'),flush=True)
                assert result.decode().strip()==dst+','+str(duration)
    finally:
        p.close()


def retinex(browser,url):
    base='https://raw.githubusercontent.com/weichen582/RetinexNet/fdc15ebc179209d17c77371a825df351a5be3ff5/model/'
    parts={}
    try:
        for name in ['Decom','Relight']:
            link=base+name+'/RetinexNet-tensorflow.data-00000-of-00001'
            with urlopen(link,timeout=25) as f:
                parts[link]=f.read(5000000)
    except (URLError,TimeoutError) as e:
        print('Skipped download RetinexNet',str(e),flush=True)
        return
    p=browser.new_page()
    try:
        p.route(base+'**',lambda route:route.fulfill(body=parts[route.request.url],headers={'Access-Control-Allow-Origin':'*'}))
        p.goto(url)
        p.wait_for_selector('#before[data-ready]')
        p.click('#custom')
        p.click('#families summary')
        p.click('#getRetinex')
        from playwright.sync_api import expect
        expect(p.locator("#chosen")).to_contain_text("RetinexNet",timeout=20000)
        rgb=p.evaluate("""async ()=>{
          const {downloadRetinex}=await import('./assets/rt/retinex.js')
          const file=await downloadRetinex()
          const api=await import('./assets/live/custom.js')
          const {bytes,spec}=await api.readCustom(file)
          const ort=await import('./assets/ort/ort.wasm.min.mjs')
          ort.env.wasm.numThreads=1
          ort.env.wasm.wasmPaths=new URL('./assets/ort/',location.href).href
          const session=await ort.InferenceSession.create(bytes,{executionProviders:['wasm']})
          const result=[]
          for(const color of [[32,48,72],[112,64,48]]){
            const data=new Float32Array(3*16384)
            color.forEach((v,c)=>data.fill(v/255,c*16384,(c+1)*16384))
            const input=new ort.Tensor('float32',data,spec.input.shape)
            const {output}=await session.run({input})
            result.push(color.map((_,c)=>output.data[c*16384+8256]*255))
            output.dispose();input.dispose()
          }
          await session.release()
          const {setGraphSize}=await import('./assets/rt/family.js')
          const {sides}=await import('./assets/live/input-size.js')
          for(const n of sides(spec.profile).slice(1)){
            const graph=new Uint8Array(bytes.slice(0))
            setGraphSize(graph,spec.profile,n)
            const s=await ort.InferenceSession.create(graph,{executionProviders:['wasm']})
            const data=new Float32Array(3*n*n)
            ;[32,48,72].forEach((v,c)=>data.fill(v/255,c*n*n,(c+1)*n*n))
            const input=new ort.Tensor('float32',data,[1,3,n,n])
            const {output}=await s.run({input})
            if(output.dims.join()!==input.dims.join()||!output.data.every(Number.isFinite))throw Error('RetinexNet '+n)
            const mid=n*n/2+n/2
            if(result[0].some((v,c)=>Math.abs(output.data[mid+c*n*n]*255-v)>.3))throw Error('RetinexNet center '+n)
            output.dispose();input.dispose();await s.release()
          }
          return result
        }""")
        print('RetinexNet WASM 128–256',rgb,flush=True)
        for actual,ref in zip(rgb,[[77.44,128.62,194.13],[183.44,102.18,78.07]]):
            assert all(abs(a-b)<0.2 for a,b in zip(actual,ref))
    finally:
        p.close()
