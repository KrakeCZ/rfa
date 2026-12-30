import {threadLimit} from '../lab/policy.js?v=auto1'

// An output on the requested device does not guarantee all ops ran there.
export async function openGraph(bytes,accelerator,threads,target,disableFusion=false,externalData){
  const gpu=accelerator==='webgpu',nn=accelerator==='webnn'
  if(gpu&&!navigator.gpu)throw Error('WebGPU není k dispozici.')
  if(nn&&(!navigator.ml?.createContext||typeof self.MLGraphBuilder!=='function'))throw Error('WebNN není dostupné.')
  const ort=nn?await import('../ort/ort.all.min.mjs'):gpu?await import('../ort/ort.webgpu.min.mjs'):await import('../ort/ort.wasm.min.mjs')
  const count=!gpu&&!nn&&[2,4].includes(threads)&&threads<=threadLimit()?threads:1
  ort.env.wasm.numThreads=count
  ort.env.wasm.wasmPaths=new URL('../ort/',import.meta.url).href
  const location=nn?'ml-tensor':gpu?'gpu-buffer':null
  const session=await ort.InferenceSession.create(bytes,{externalData,...(nn?
    {executionProviders:[{name:'webnn',deviceType:target==='gpu'?'gpu':'npu'},'wasm'],preferredOutputLocation:location}:gpu?
    {executionProviders:['webgpu'],preferredOutputLocation:location,...(disableFusion?{graphOptimizationLevel:'disabled'}:{})}:
    {executionProviders:['wasm'],...(disableFusion?{graphOptimizationLevel:'disabled'}:{})})})
  const backend=nn?'ONNX · WebNN požadováno / CPU':gpu?'ONNX · WebGPU':'ONNX · CPU'+(count>1?' · limit '+count+' vlákna':'')
  function verify(output){
    if(location&&output.location!==location)throw Error('Modul nepotvrdil akceleraci.')
  }
  return {ort,session,backend,verify}
}
