import {nnStatus} from '../live/nn-support.js?v=auto1'
import {session,labels} from './session.js?v=bulk117'

export function eta(seconds,part){
  if(seconds<2||part<=0||part>=1)return ''
  const left=Math.ceil(seconds*(1-part)/part)
  if(left<60)return ' · zbývá asi '+left+' s'
  return ' · zbývá asi '+(left<3600?Math.ceil(left/60)+' min':(left/3600).toFixed(1)+' h')
}

// Request only while visible. A late grant after cancellation must be released.
export function keepAwake(signal,display,doc=document,api=navigator.wakeLock){
  let lock,pending=false,closed=false
  async function acquire(){
    if(closed||pending||doc.visibilityState!=='visible'||lock&&!lock.released)return
    pending=true
    try{
      const current=await api.request('screen')
      if(closed){await current.release();return}
      lock=current
      display('Displej zůstává zapnutý.')
      current.addEventListener('release',()=>{
        if(!closed&&lock===current){lock=null;display('Ochrana displeje skončila.')}
      },{once:true})
    }catch{if(!closed)display('Displej se může uspat.')}
    finally{pending=false}
  }
  function stop(){
    if(closed)return
    closed=true
    doc.removeEventListener('visibilitychange',acquire)
    signal.removeEventListener('abort',stop)
    display('')
    lock?.release().catch(()=>{})
  }
  doc.addEventListener('visibilitychange',acquire)
  signal.addEventListener('abort',stop,{once:true})
  acquire()
  return stop
}

export function profile(c){
  // Zero-DCE, MIRNet and SR accept only pinned weights. Other files use their digest.
  return 'vision-v1.3:'+JSON.stringify([c.kind,c.hash,c.w,c.h,c.tuning.color,c.tuning.manual,c.tuning.ranges,
    navigator.userAgent,navigator.hardwareConcurrency,!!navigator.gpu,nnStatus()==='available',...(c.policy?.power?[c.policy.power]:[]),...(c.policy?.target?[c.policy.target]:[]),...(c.policy?.threads>1?[c.policy.threads]:[])])
}
export function saved(key){
  try{
    const x=JSON.parse(localStorage.getItem(key))
    if(x?.id==='webnn'&&x.nnRevision!==2)return
    if(x&&Object.hasOwn(labels,x.id)&&Date.now()-x.time<30*86400000)return x.id
  }catch{}
}
export function remember(key,id){
  try{
    if(id)localStorage.setItem(key,JSON.stringify({id,time:Date.now(),...(id==='webnn'?{nnRevision:2}:{})}))
    else localStorage.removeItem(key)
    return true
  }catch{return false}
}

export function pattern(w,h){
  const pixels=new Uint8ClampedArray(4*w*h)
  for(let i=0;i<w*h;i++){
    const x=i%w,y=Math.floor(i/w)
    pixels.set([x%256,y%256,(x+3*y)%128,255],4*i)
  }
  return pixels
}
export function difference(a,b){
  if(a.length!==b.length)return Infinity
  let sum=0
  for(let i=0;i<a.length;i+=4)
    for(let k=0;k<3;k++)sum+=Math.abs(a[i+k]-b[i+k])
  return sum/(a.length*.75)
}
export async function benchmark(config,signal,notify,create=session,now=()=>performance.now(),limits=null,retryTiming=false){
  const {w,h}=config,input=pattern(w,h),rows=[]
  let reference
  for(const candidate of limits||Object.keys(labels)){
    const accelerator=limits?'wasm':candidate
    const label=limits?'CPU × '+candidate:labels[accelerator]
    signal.throwIfAborted()
    const c={...config,accelerator,strict:true}
    if(limits)c.policy={...config.policy,threads:candidate}
    const engine=create(c,signal,notify)
    const row={accelerator}
    if(limits)row.threads=candidate
    rows.push(row)
    try{
      notify(label+' · zahřívání…')
      const run=async()=>{
        const result=await engine.process(input,w,h)
        const scale=c.kind==='sr'?(c.nativeScale??4):1
        if(result.w!==w*scale||result.h!==h*scale||result.pixels?.length!==4*result.w*result.h)
          throw Error('Neplatné rozměry')
        if(result.devices){
          row.devices=result.devices
          row.request=result.route
        }
        return result.pixels
      }
      const warm=await run()
      row.backend=engine.backend
      const uncertain=row.backend.includes('požadováno')
      if(limits&&(!row.backend.includes('ONNX')||(candidate>1&&!row.backend.includes('limit '+candidate+' '))))
        throw Error('Limit vláken nepotvrzen')
      if(accelerator==='wasm'&&!reference){
        reference=warm
        config.file=c.file
      }else if(!reference)throw Error('Chybí srovnání CPU')
      // Only retry timing noise. Never retry a failed accuracy or backend check.
      for(let attempt=0;attempt<2;attempt++){
        const times=[]
        let error=0
        for(let n=1;n<=5;n++){
          signal.throwIfAborted()
          notify(label+(attempt?' · opakuji kvůli kolísání ':' · měření ')+n+' / 5')
          const start=now(),pixels=await run()
          times.push(Math.max(.01,now()-start))
          error=Math.max(error,difference(reference,pixels))
        }
        times.sort((a,b)=>a-b)
        row.mae=error
        row.ms=times[2]
        row.samples=times
        if(uncertain)row.error='Nelze ověřit akceleraci'
        else if(error>2)row.error='Odchylka od CPU'
        else if(times[4]>Math.max(3*row.ms,row.ms+20)){
          if(retryTiming&&!attempt){
            row.retried=true
            continue
          }
          row.error='Kolísání času'
        }
        break
      }
    }catch(e){
      signal.throwIfAborted()
      row.error=e.message||'Nedostupné'
      if(!reference)break
    }finally{engine.close()}
  }
  if(limits){
    const best=rows.filter(r=>!r.error).sort((a,b)=>a.ms-b.ms)[0]
    return {test:'onnx-cpu-threads',bestThreads:best?.threads,rows}
  }
  // WebNN on CPU is a valid execution path. Strict sessions reject silent fallback.
  const winner=rows.filter(r=>!r.error).sort((a,b)=>a.ms-b.ms)[0]?.accelerator
  return {winner,rows}
}
