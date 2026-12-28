// Probe the same execution environment as inference, without requesting a camera.
self.onmessage=async()=>{
  const {nnStatus,inspectNN}=await import('../live/nn-support.js?v=auto1')
  const flags={logical:navigator.hardwareConcurrency||null,isolated:!!self.crossOriginIsolated,
    shared:typeof SharedArrayBuffer==='function',webnn:nnStatus()==='available',
    webgpu:!!navigator.gpu?.requestAdapter,adapter:false,fp16:null,subgroups:null,software:null,
    simd:null,relaxed:null,jspi:null}
  try{
    const response=await fetch('../live/preview.wasm')
    if(response.ok)flags.simd=WebAssembly.validate(await response.arrayBuffer())
  }catch{}
  try{
    const rt=await import('./index.js')
    flags.jspi=await rt.supportsFeature('jspi')
    flags.relaxed=await rt.supportsFeature('relaxedSimd')
  }catch{}
  try{
    const adapter=await navigator.gpu?.requestAdapter()
    if(adapter){
      flags.adapter=true
      flags.fp16=adapter.features.has('shader-f16')
      flags.subgroups=adapter.features.has('subgroups')
      flags.software=adapter.info?.isFallbackAdapter??adapter.isFallbackAdapter??null
    }
  }catch{}
  flags.nnWorker=await Promise.race([inspectNN(),new Promise(resolve=>setTimeout(()=>resolve({status:'timeout'}),6000))])
  postMessage(flags)
}
