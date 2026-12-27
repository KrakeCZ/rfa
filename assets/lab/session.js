export const labels={wasm:'CPU',webgpu:'WebGPU',webnn:'WebNN'}
export function matches(requested,actual){
  if(requested==='wasm')return !/WebGPU|WebNN/.test(actual)
  return requested==='webgpu'?/\bWebGPU\b/.test(actual):/\bWebNN\b/.test(actual)
}
export function fallbackReason(message='',running=false){
  // Never include arbitrary driver errors or local file names in reports.
  if(message.includes('JSPI'))return 'LiteRT vyžaduje JSPI a relaxed SIMD.'
  if(/není dostupné|není k dispozici/.test(message))return 'Rozhraní není dostupné ve výpočetním vlákně.'
  if(/příliš dlouho|trvá dlouho/.test(message))return 'Vypršel časový limit.'
  return running?'Výpočet se přerušil.':'Akceleraci se nepodařilo spustit.'
}
export function backendLabel(requested,actual,reason){
  if(matches(requested,actual))return actual
  return actual+' · záloha CPU místo '+labels[requested]+' · '+(reason||'Modul zvolil CPU.').replace(/\.$/,'')
}

// One outstanding request. Keep the unmodified tile until success so a
// failed accelerated frame can be retried on CPU, even during video export.
export function session(config,signal,report) {
  let worker,accelerator=config.accelerator,ready=false,backend=''
  let reason
  const onnx=['sr','astro'].includes(config.kind)
  const close=()=>{worker?.terminate();worker=null;ready=false}
  function ask(msg) {
    signal.throwIfAborted()
    return new Promise((resolve,reject)=>{
      const abort=()=>end(null,signal.reason)
      const timer=setTimeout(()=>end(null,Error('Výpočet trval příliš dlouho.')),config.strict?45000:180000)
      function end(data,error){
        clearTimeout(timer)
        signal.removeEventListener('abort',abort)
        if(error)reject(error)
        else resolve(data)
      }
      signal.addEventListener('abort',abort,{once:true})
      worker.onerror=()=>end(null,Error('Chyba výpočetního modulu.'))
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
        worker=new Worker(onnx?'./assets/rt/astro-worker.js?v=lab7':'./assets/rt/camera-worker.js?v=families1')
        const msg=await ask({type:'init',kind:config.kind,edge:config.edge,file:config.file,
          options:{hash:config.hash,accelerator}})
        backend=msg.backend
        if(config.strict&&msg.confirmed===false)throw Error('Nelze ověřit akceleraci')
        if(!matches(accelerator,backend)){
          if(config.strict||accelerator==='wasm'||/WebGPU|WebNN/.test(backend))throw Error('Pouze CPU nebo jiný backend')
          // LiteRT has already compiled for CPU. Do not retry CPU on CPU failure.
          accelerator='wasm'
          config.onFallback?.()
        }
        backend=backendLabel(config.accelerator,backend,reason)
        report('Počítám · '+backend)
        ready=true
      }
      return await ask({type:'frame',rgba,w,h,edge:config.edge,number:1,tuning:config.frameTuning})
    }catch(e){
      const running=ready
      close()
      if(config.strict||e.retry===false||accelerator==='wasm'||signal.aborted)throw e
      reason=fallbackReason(e.message,running)
      config.onFallback?.()
      accelerator='wasm'
      report(labels[config.accelerator]+' selhalo. Opakuji výpočet na CPU…')
      return process(rgba,w,h)
    }
  }
  return {process,close,get backend(){return backend}}
}
