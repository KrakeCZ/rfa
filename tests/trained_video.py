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
      const timer=setTimeout(()=>reject(Error('worker timeout')),60000)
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
    const options={live:true,accelerator:'webgpu',threads:1,hash,side}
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
      const {bitmap}=await ask({...msg,videoFrame},[videoFrame])
      g.drawImage(bitmap,-w,0)
      bitmap.close()
      const out=g.getImageData(0,0,w,h).data
      let max=0,sum=0
      for(let i=0;i<out.length;i++){
        const d=Math.abs(out[i]-ref.pixels[i])
        max=Math.max(max,d);sum+=d
      }
      errors.push({max,mean:sum/(w*h*3)})
    }
    return {backend:ready.backend,errors}
  }finally{worker.terminate()}
}"""


def trained(browser,url):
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
            if 'errors' in result:
                if not all(row['max']<=4 and row['mean']<1 for row in result['errors']):
                    failures.append(name)
        except Exception as error:
            print('direct failure',name,str(error)[:350],flush=True)
            failures.append(name)
        finally:
            p.close()
    assert not failures,failures
