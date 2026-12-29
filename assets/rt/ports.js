// Fixed, explicit ONNX contracts. No scripts or Python checkpoints in the manifest.
export function validate(model){
  if(model?.version!==1||!/^([a-f0-9]{64})$/.test(model.sha256))throw Error('Profil vyžaduje version 1 a SHA-256.')
  let size=0
  for(const ports of [model.inputs,model.outputs]){
    if(!Array.isArray(ports)||!ports.length||ports.length>8)throw Error('Podporujeme 1 až 8 vstupů a výstupů.')
    const names=new Set()
    for(const {name,shape} of ports){
      if(typeof name!=='string'||!/^[-a-zA-Z0-9._:/]{1,128}$/.test(name)||name in Object.prototype||names.has(name))throw Error('Chybné nebo opakované jméno tenzoru.')
      names.add(name)
      if(!Array.isArray(shape)||shape.length>5||!shape.every(d=>Number.isInteger(d)&&d>0&&d<=8192))throw Error('Vyžaduji pevné rozměry tenzorů.')
      size+=elements(shape)
    }
  }
  if(size>16777216)throw Error('Součet tenzorů překračuje 64 MiB.')
  const names=new Set()
  for(const port of model.inputs){
    if(typeof port.file!=='string'||!port.file.endsWith('.f32')||names.has(port.file))throw Error('Každý vstup musí mít vlastní soubor .f32.')
    names.add(port.file)
  }
  return model
}
const elements=shape=>shape.reduce((a,b)=>a*b,1)
export function verifyTensor(port,data,shape){
  if(!(data instanceof Float32Array)||shape.join()!==port.shape.join()||data.length!==elements(port.shape)||!data.every(Number.isFinite))
    throw Error('Nesouhlasí tvar, typ nebo hodnoty tenzoru '+port.name)
}
function verifyPorts(expected,actual){
  if(expected.length!==actual.length)throw Error('Nesouhlasí počet tenzorů.')
  for(const {name,shape} of expected){
    const t=actual.find(v=>v.name===name)
    if(!t?.isTensor||t.type!=='float32'||t.shape.length!==shape.length||
      t.shape.some((d,i)=>typeof d==='number'&&d>0&&d!==shape[i]))throw Error('Nesouhlasí port '+name)
  }
}
async function run({file,manifest,inputs,sid,ratio,simd,family}){
  let packed
  if(family){
    if(sid)throw Error('Vyber pouze jednu rodinu.')
    const {packSequence}=await import('./sequences.js')
    packed=await packSequence(family,inputs,simd)
    if(!file&&!manifest)return [{name:family,shape:packed.shape,blob:new Blob([packed.data]),backend:family}]
  }
  if(sid){
    if(inputs.length!==1||!inputs[0].name.toLowerCase().endsWith('.dng')||inputs[0].size>72*1048576)
      throw Error('SID vyžaduje jeden Bayer DNG do 72 MiB.')
    const {readCFA}=await import('../lab/cfa.js?v=tiles')
    const {packSid}=await import('../lab/sid.js')
    packed=packSid(readCFA(await inputs[0].arrayBuffer(),'SID'),ratio,simd)
    if(!file&&!manifest)return [{name:'sid',shape:packed.shape,blob:new Blob([packed.data]),backend:packed.backend}]
  }
  if(!file?.size||file.size>128*1048576||!manifest?.size||manifest.size>16384)throw Error('Vyber ONNX do 128 MiB a profil JSON do 16 KiB.')
  const profile=validate(JSON.parse(await manifest.text()))
  const bytes=await file.arrayBuffer()
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  if(hash!==profile.sha256)throw Error('SHA-256 nesouhlasí s profilem.')
  if(!family&&inputs.length!==profile.inputs.length)throw Error('Chybí vstup nebo byl vybrán soubor navíc.')
  const values=[]
  if(packed){
    const [input]=profile.inputs,[output]=profile.outputs
    if(profile.inputs.length!==1||profile.outputs.length!==1||input.file!==(family||'sid')+'.f32'||
       (family&&profile.family!==family)||
       output.shape.join()!==(packed.output||[1,2*packed.shape[1],2*packed.shape[2],3]).join())
      throw Error('Ověř název rodiny, jeden vstup .f32 a odpovídající RGB výstup NHWC.')
    verifyTensor(input,packed.data,packed.shape)
    values.push(packed.data)
  }else for(const port of profile.inputs){
    const input=inputs.find(f=>f.name===port.file)
    if(input?.size!==elements(port.shape)*4)throw Error('Zkontroluj velikost souboru '+port.file)
    const v=new Float32Array(await input.arrayBuffer())
    verifyTensor(port,v,port.shape)
    values.push(v)
  }
  const {openGraph}=await import('./onnx.js?v=200')
  const {session,ort}=await openGraph(bytes,'wasm',1)
  try{
    verifyPorts(profile.inputs,session.inputMetadata)
    verifyPorts(profile.outputs,session.outputMetadata)
    const feeds=Object.fromEntries(profile.inputs.map(({name,shape},i)=>[name,new ort.Tensor('float32',values[i],shape)]))
    const result=await session.run(feeds)
    return profile.outputs.map(port=>{
      const t=result[port.name]
      verifyTensor(port,t.data,t.dims)
      return {name:family?family+'-'+port.name:port.name,shape:t.dims,blob:new Blob([t.data])}
    })
  }finally{await session.release()}
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope)self.onmessage=async({data})=>{
  try{postMessage({outputs:await run(data)})}catch(e){postMessage({error:e.message})}
}
