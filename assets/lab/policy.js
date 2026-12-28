// Take one snapshot per job. A settings change must not alter an in-flight export.
export function threadLimit(){
  return available??=detectLimit()
}
let available
function detectLimit(){
  if(!globalThis.crossOriginIsolated||typeof SharedArrayBuffer!=='function')return 1
  try{
    const memory=new WebAssembly.Memory({initial:1,maximum:1,shared:true})
    if(memory.buffer instanceof SharedArrayBuffer)return Math.min(4,globalThis.navigator?.hardwareConcurrency||1)
  }catch{}
  return 1
}
export function policy(){
  const gpu=globalThis.document?.getElementById('nnFallback')?.value!=='cpu'
  const requested=Number(globalThis.document?.getElementById('cpuThreads')?.value)
  const target=globalThis.document?.getElementById('nnTarget')?.value
  const power=globalThis.document?.getElementById('nnPower')?.value
  return {gpu,...(['low-power','high-performance'].includes(power)?{power}:{}),...(['gpu','npu'].includes(target)?{target}:{}),threads:[2,4].includes(requested)&&requested<=threadLimit()?requested:1}
}
export function nextBackend(current,settings){
  if(current==='webnn'&&settings.gpu)return 'webgpu'
  return current==='wasm'?null:'wasm'
}
export function transition(previous,current,reason){
  return [previous,current==='webnn'?'WebNN · '+reason:'WebGPU · '+reason].filter(Boolean).join(' → ')
}
