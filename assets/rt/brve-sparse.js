import recipe from './brve-sparse-data.js?v=sparse132'
import {assembleBrve} from './temporal.js?v=sparse132'
import {openGraph} from './onnx.js?v=check95'

// Only the input to Sign is patched. The continuous DACA path is unchanged.
export function selectSigns(values){
  let count=0,min=Infinity,closest=0
  for(let i=0;i<values.length;i++){
    const a=Math.abs(values[i])
    if(!Number.isFinite(a))throw Error('Neplatná aktivace BRVE.')
    if(a<=0.0001)count++
    if(a<min){min=a;closest=i}
  }
  if(!values.length||count>1048576)throw Error('Nepodporovaná velikost oprav BRVE.')
  // Keep the closest point if there are no candidates. Some providers
  // cannot dispatch a scatter with empty indices.
  const indices=new Int32Array(count||1),updates=new Float32Array(count||1)
  if(!count){
    indices[0]=closest
    updates[0]=values[closest]
  }else{
    for(let i=0,j=0;i<values.length;i++)if(Math.abs(values[i])<=0.0001){
      indices[j]=i
      updates[j++]=values[i]
    }
  }
  return {indices,updates}
}

async function reference(runtime,data,collect){
  const frames=new runtime.ort.Tensor('float32',data,[1,3,128,128,4])
  let results
  try{
    results=await runtime.session.run({frames})
    if(results.result.dims.join()!=='1,128,128,4')throw Error('Chybný tvar RAW.')
    const raw=results.result.data.slice(),patches=[]
    let positions=0,bytes=0
    if(collect){
      for(const name of runtime.session.outputNames.slice(1)){
        const values=results[name].data
        const part=selectSigns(values)
        positions+=values.length
        bytes+=part.indices.byteLength+part.updates.byteLength
        if(bytes>32*1024*1024)throw Error('Překročen limit oprav BRVE.')
        patches.push(part)
      }
      if(positions!==73506816||patches.length!==120)throw Error('Neúplné aktivace BRVE.')
    }
    return {raw,patches,bytes}
  }finally{
    frames.dispose()
    for(const t of Object.values(results??{}))t.dispose()
  }
}

export async function sparseProbe(bytes,report=()=>{},data=Float32Array.from({length:196608},(_,i)=>(i%199)/1000)){
  report('BRVE · referenční RAW na CPU')
  const base=await openGraph(bytes,'wasm',1)
  let raw
  try{raw=(await reference(base,data,false)).raw}finally{await base.session.release()}
  report('BRVE · výběr pozic ze 120 aktivací CPU')
  const cpu=await openGraph(await assembleBrve(bytes,recipe.cpu),'wasm',1)
  let ref
  try{ref=await reference(cpu,data,true)}finally{await cpu.session.release()}
  if(raw.length!==65536||!raw.every((x,i)=>Number.isFinite(x)&&x===ref.raw[i]))
    throw Error('Referenční RAW BRVE se změnil.')
  report('BRVE · WebGPU a porovnání RAW')
  const gpu=await openGraph(await assembleBrve(bytes,recipe.gpu),'webgpu',1)
  const feeds={}
  let result
  try{
    feeds.frames=new gpu.ort.Tensor('float32',data,[1,3,128,128,4])
    for(const [k,{indices,updates}] of ref.patches.entries()){
      feeds['fix'+k+'i']=new gpu.ort.Tensor('int32',indices,[indices.length])
      feeds['fix'+k+'v']=new gpu.ort.Tensor('float32',updates,[updates.length])
    }
    result=(await gpu.session.run(feeds)).result
    gpu.verify(result)
    if(result.dims.join()!=='1,128,128,4'||result.type!=='float32')throw Error('Chybný výstup BRVE.')
    const out=await result.getData()
    let maxError=0,over=0
    for(let i=0;i<raw.length;i++){
      const delta=Math.abs(out[i]-raw[i])
      if(!Number.isFinite(delta))throw Error('Neplatný výstup BRVE.')
      maxError=Math.max(delta,maxError)
      if(delta>1/255)over++
    }
    return {checked:1,total:raw.length,maxError,over,patchBytes:ref.bytes,layers:ref.patches.length}
  }finally{
    result?.dispose()
    for(const t of Object.values(feeds))t.dispose()
    await gpu.session.release()
  }
}
