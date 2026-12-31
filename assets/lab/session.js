import {computeWorker} from '../live/nn-window.js?v=auto1'
import {nnReasons} from '../live/nn-support.js?v=auto1'
import {policy,nextBackend,transition} from './policy.js?v=auto1'
export const labels={wasm:'CPU',webgpu:'WebGPU',webnn:'WebNN'}
export function matches(requested,actual){
  if(requested==='wasm')return !/WebGPU|WebNN/.test(actual)
  return requested==='webgpu'?/\bWebGPU\b/.test(actual):/\bWebNN\b/.test(actual)
}
export function fallbackReason(message='',running=false){
  // Never include arbitrary driver errors or local file names in reports.
  if(Object.values(nnReasons).includes(message))return message
  if(message.includes('nepotvrdil'))return 'Modul nepotvrdil akceleraci.'
  if(message.includes('JSPI'))return 'LiteRT vyžaduje JSPI a relaxed SIMD.'
  if(/není dostupné|není k dispozici/.test(message))return 'Rozhraní není dostupné ve výpočetním vlákně.'
  if(/příliš dlouho|trvá dlouho/.test(message))return 'Vypršel časový limit.'
  return running?'Výpočet se přerušil.':'Akceleraci se nepodařilo spustit.'
}
export function backendLabel(requested,actual,reason){
  if(matches(requested,actual))return actual
  const backup=/WebGPU/.test(actual)?'WebGPU':'CPU'
  const engine=actual===backup?'':actual+' · '
  const label=labels[requested],prefix=label+' · '
  const detail=reason?.startsWith(prefix)&&!reason.includes(' → ')?reason.slice(prefix.length):reason
  return engine+'záloha '+backup+' místo '+label+' · '+(detail||'Modul zvolil CPU.').replace(/\.$/,'')
}

// One outstanding request. Keep the unmodified tile until success so a
// failed frame can be retried on another backend, even during video export.
export function session(config,signal,report) {
  let worker,accelerator=config.accelerator,ready=false,backend=''
  let reason,reopened=false
  const settings=config.policy||policy()
  const onnx=['sr','astro'].includes(config.kind)
  const close=()=>{worker?.terminate();worker=null;ready=false}
  function ask(msg) {
    signal.throwIfAborted()
    return new Promise((resolve,reject)=>{
      const abort=()=>end(null,signal.reason)
      // A 64 px SwinIR-L tile is a single blocking WASM call. Keep short
      // deadlines for initialization, accelerated paths and benchmarks.
      const slowTile=msg.type==='frame'&&config.kind==='sr'&&config.edge===64&&accelerator==='wasm'&&!config.strict
      const timer=setTimeout(()=>end(null,Error('Výpočet trval příliš dlouho.')),config.strict?45000:slowTile?600000:180000)
      function end(data,error){
        clearTimeout(timer)
        signal.removeEventListener('abort',abort)
        if(error)reject(error)
        else resolve(data)
      }
      signal.addEventListener('abort',abort,{once:true})
      worker.onmessageerror=worker.onerror=()=>end(null,Error('Chyba výpočetního modulu.'))
      worker.onmessage=({data})=>{
        if(data.type==='note')return report(data.message)
        if(data.type==='verified'){config.file=data.file;config.onVerified?.(data.file);return}
        if(data.error)return end(null,Object.assign(Error(data.error),{retry:data.retry}))
        end(data)
      }
      // CPU export owns a disposable getImageData buffer. Measurements
      // reuse their input, and accelerated frames need a copy for retry.
      const move=config.transferFrames&&!config.strict&&accelerator==='wasm'&&msg.type==='frame'
      try{worker.postMessage(msg,move?[msg.rgba.buffer]:[])}catch(e){end(null,e)}
    })
  }
  async function process(rgba,w,h) {
    signal.throwIfAborted()
    try {
      if(!ready){
        worker=computeWorker(new URL(onnx?'../rt/astro-worker.js?v=bulk117':'../rt/camera-worker.js?v=lite109',import.meta.url),accelerator,config.kind)
        const msg=await ask({type:'init',kind:config.kind,edge:config.edge,file:config.file,
          options:{side:config.w,hash:config.hash,accelerator,power:settings.power,target:settings.target,threads:settings.threads}})
        backend=msg.backend
        if(config.strict&&msg.confirmed===false)throw Error('Nelze ověřit akceleraci')
        if(!matches(accelerator,backend)){
          if(accelerator==='webnn'&&settings.gpu&&!config.strict)throw Error('Modul nepotvrdil akceleraci.')
          if(config.strict||accelerator==='wasm'||/WebGPU|WebNN/.test(backend))throw Error('Pouze CPU nebo jiný backend')
          // LiteRT has already compiled for CPU. Do not retry CPU on CPU failure.
          reason=transition(reason,accelerator,'Modul zvolil CPU.')
          accelerator='wasm'
          config.onFallback?.()
        }
        backend=backendLabel(config.accelerator,backend,reason)
        report('Počítám · '+backend+(config.kind==='sr'&&config.edge===64&&accelerator==='wasm'&&!config.strict?
          ' · SwinIR-L · první dlaždice může trvat několik minut.':''))
        ready=true
      }
      const frame=await ask({type:'frame',rgba,w,h,edge:config.edge,number:1,tuning:config.frameTuning})
      if(frame.devices&&accelerator==='webnn')backend=frame.backend
      return frame
    }catch(e){
      const running=ready
      close()
      if(config.strict||e.retry===false||accelerator==='wasm'||signal.aborted)throw e
      if(running&&accelerator==='webnn'&&e.message===nnReasons.lost&&!reopened&&!settings.gpu){
        reopened=true
        report('Obnovuji WebNN a opakuji stejný snímek…')
        return process(rgba,w,h)
      }
      reason=transition(reason,accelerator,fallbackReason(e.message,running))
      config.onFallback?.()
      accelerator=nextBackend(accelerator,settings)
      report(reason+' Zkouším '+labels[accelerator]+'…')
      return process(rgba,w,h)
    }
  }
  return {process,close,get backend(){return backend}}
}
