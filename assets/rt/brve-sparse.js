import recipe from './brve-sparse-data.js?v=compact133'
import {assembleBrve} from './temporal.js?v=compact133'
import {openGraph} from './onnx.js?v=check95'

// Pinned synthetic sign fixture only. Generated from the untouched WASM
// graph. See tests/brve_staged.py --sparse. Never substitute output pixels.
const referenceDigest='21ae9737bb42b49286852fa55eca04c4e7583e8ee8d53812ad0798a5ef03bc3c'

export function checkPatch(indices,updates,size){
  if(!(indices instanceof Int32Array)||!(updates instanceof Float32Array)||
    !Number.isSafeInteger(size)||size<=0||indices.length!==updates.length||
    indices.length<1||indices.length>1048576)throw Error('Chybná velikost oprav BRVE.')
  for(let i=0;i<indices.length;i++){
    if(indices[i]<0||indices[i]>=size||(i&&indices[i]<=indices[i-1])||!Number.isFinite(updates[i]))
      throw Error('Neplatná oprava BRVE.')
  }
  return {indices,updates}
}

async function reference(runtime,data,collect){
  const frames=new runtime.ort.Tensor('float32',data,[1,3,128,128,4])
  let results
  try{
    results=await runtime.session.run({frames})
    if(results.result.dims.join()!=='1,128,128,4'||results.result.type!=='float32')
      throw Error('Chybný tvar RAW.')
    const raw=results.result.data.slice(),patches=[]
    if(raw.length!==65536||!raw.every(Number.isFinite))throw Error('Neplatný RAW BRVE.')
    let positions=0,bytes=0
    if(collect){
      for(let k=0;k<120;k++){
        const key='p'+k,size=results[key+'n'].data[0]
        const part=checkPatch(results[key+'i'].data,results[key+'v'].data,size)
        positions+=size
        bytes+=part.indices.byteLength+part.updates.byteLength
        if(bytes>32*1024*1024)throw Error('Překročen limit oprav BRVE.')
        patches.push({indices:part.indices.slice(),updates:part.updates.slice()})
      }
      if(positions!==73506816||Object.keys(results).length!==361)throw Error('Neúplné aktivace BRVE.')
    }
    return {raw,patches,bytes}
  }finally{
    frames.dispose()
    for(const t of Object.values(results??{}))t.dispose()
  }
}

export async function sparseProbe(bytes,report=()=>{},input){
  const data=input??Float32Array.from({length:196608},(_,i)=>(i%199)/1000)
  report('BRVE · RAW a výběr pozic ze 120 aktivací CPU')
  const cpu=await openGraph(await assembleBrve(bytes,recipe.cpu),'wasm',1)
  let ref
  try{ref=await reference(cpu,data,true)}finally{await cpu.session.release()}
  const raw=ref.raw
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),
    b=>b.toString(16).padStart(2,'0')).join('')
  // Unknown inputs and unrecognised platform rounding require direct comparison.
  const direct=input!==undefined||digest!==referenceDigest
  if(direct){
    report('BRVE · nezávislé ověření původního RAW na CPU')
    const base=await openGraph(bytes,'wasm',1)
    try{
      const original=await reference(base,data,false)
      if(!raw.every((x,i)=>x===original.raw[i]))throw Error('Referenční RAW BRVE se změnil.')
    }finally{await base.session.release()}
  }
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
    return {checked:1,cpuRuns:direct?2:1,total:raw.length,maxError,over,patchBytes:ref.bytes,layers:ref.patches.length}
  }finally{
    result?.dispose()
    for(const t of Object.values(feeds))t.dispose()
    await gpu.session.release()
  }
}
