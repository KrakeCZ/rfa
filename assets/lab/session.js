export const labels={wasm:'CPU',webgpu:'WebGPU',webnn:'WebNN'}
export function backendLabel(requested,actual){
  if(requested==='wasm'||/GPU|WebNN/.test(actual))return actual
  return actual+' · záloha CPU místo '+labels[requested]
}

// One outstanding request. Keep the unmodified tile until success so a
// failed accelerated frame can be retried on CPU, even during video export.
export function session(config,signal,report) {
  let worker,accelerator=config.accelerator,ready=false,backend=''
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
      try{worker.postMessage(msg)}catch(e){end(null,e)}
    })
  }
  async function process(rgba,w,h) {
    signal.throwIfAborted()
    try {
      if(!ready){
        worker=new Worker(onnx?'./assets/rt/astro-worker.js?v=lab6':'./assets/rt/camera-worker.js?v=lab7')
        const msg=await ask({type:'init',kind:config.kind,edge:config.edge,file:config.file,
          options:{hash:config.hash,accelerator}})
        backend=msg.backend
        if(config.strict&&accelerator!=='wasm'&&!(accelerator==='webgpu'?/GPU/:/WebNN/).test(backend))
          throw Error('Pouze CPU')
        backend=backendLabel(config.accelerator,backend)
        ready=true
      }
      return await ask({type:'frame',rgba,w,h,edge:config.edge,number:1,tuning:config.frameTuning})
    }catch(e){
      close()
      if(config.strict||e.retry===false||accelerator==='wasm'||signal.aborted)throw e
      accelerator='wasm'
      report(labels[config.accelerator]+' selhalo. Opakuji výpočet na CPU…')
      return process(rgba,w,h)
    }
  }
  return {process,close,get backend(){return backend}}
}
