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
// Only image adapters know the exact dimensions before opening the graph.
// Keep ordinary tensor profiles fixed and validate the resolved memory budget.
export function resolveProfile(model,packed,family){
  if(!packed)return validate(model)
  const output=packed.output||[1,2*packed.shape[1],2*packed.shape[2],3]
  if(model?.inputs?.length!==1||model?.outputs?.length!==1||
      model.inputs[0]?.file!==(family||'sid')+'.f32'||
      (family?model.family!==family:model.family!=null&&model.family!=='sid'))
    throw Error('Ověř rodinu, jeden vstup .f32 a jeden RGB výstup NHWC.')
  function resolve(port,shape){
    if(!Array.isArray(port?.shape)||port.shape.length!==shape.length||
        port.shape.some((d,i)=>d!==shape[i]&&!(d==='*'&&i>0&&i<shape.length-1)))
      throw Error('Rozměry profilu neodpovídají snímkům. Očekávám '+shape.join(' × ')+'.')
    return {...port,shape:[...shape]}
  }
  return validate({...model,inputs:[resolve(model.inputs[0],packed.shape)],outputs:[resolve(model.outputs[0],output)]})
}

async function rgbPreview(data,[,h,w]){
  const canvas=new OffscreenCanvas(w,h)
  const ctx=canvas.getContext('2d')
  const rgba=ctx.createImageData(w,h)
  let clipped=0
  for(let i=0,j=0;i<data.length;j+=4){
    for(let c=0;c<3;c++){
      const v=data[i++]
      if(v<0||v>1)clipped++
      rgba.data[j+c]=Math.round(255*Math.max(0,Math.min(1,v)))
    }
    rgba.data[j+3]=255
  }
  ctx.putImageData(rgba,0,0)
  return {png:await canvas.convertToBlob({type:'image/png'}),clipped}
}
async function run({file,manifest,inputs,floatHandle,sid,ratio,simd,family,video,gpu,color,decoder,diagnostic,clipCount}){
  const jpeg=family==='brve'&&inputs.some(f=>/\.(?:jpe?g|heic|heif)$/i.test(f.name))
  if(jpeg&&(!diagnostic||diagnostic==='clip')&&(!file||manifest))
    throw Error('BRVE JPEG · vyber původní váhy PTH bez JSON.')
  if(diagnostic==='clip'){
    if(family!=='brve'||!video||!file||manifest||gpu)throw Error('Neplatný test úseku BRVE.')
    const {probeClip}=await import('./brve-clip.js?v=jxl152')
    return [await probeClip(file,inputs,clipCount,progress=>postMessage({progress}))]
  }
  if(diagnostic){
    if(!file||manifest||!gpu)throw Error('Pro test vyber původní váhy bez profilu JSON.')
    if(sid){
      const {sonyGraph}=await import('./sony.js?v=stream156')
      const {checkedGraph}=await import('./checked-graph.js?v=run115')
      const graph=await checkedGraph(await sonyGraph(file),true)
      try{
        await graph.run('raw','rgb',Float32Array.from({length:64*64*4},(_,i)=>(i%199)/1000),[1,64,64,4],[1,128,128,3])
        return [{quality:graph.quality}]
      }finally{await graph.close()}
    }
    const count=family==='fastllve'?(video?.count||inputs.length||3):family==='brve'?3:1
    if(![1,3,5,7].includes(count)||family==='fastllve'&&count===1)throw Error('Vyber 3, 5 nebo 7 snímků.')
    const {probeTemporal}=await import('./temporal.js?v=compact133')
    return [{quality:await probeTemporal(family,file,count,decoder,progress=>postMessage({progress}))}]
  }
  if(['independent','local','sparse'].includes(decoder))throw Error('Tento režim BRVE je pouze pro diagnostiku.')
  if(video){
    if(!['brve','fastllve','realbasicvsr'].includes(family)||sid||!file||manifest)
      throw Error('Pro video vyber původní váhy FastLLVE, RealBasicVSR nebo BRVE a nech JSON prázdný.')
    const {sequenceVideo}=await import('./sequence-video.js?v=color153')
    return [await sequenceVideo(family,file,inputs,{...video,gpu,color,decoder},(progress,fraction)=>postMessage({progress,fraction}))]
  }
  let packed
  if(family){
    if(sid)throw Error('Vyber pouze jednu rodinu.')
    const {packSequence}=await import('./sequences.js?v=stream156')
    const native=!!file&&!manifest&&['brve','fastllve','two-shots','glow-fm'].includes(family)
    packed=jpeg?await (await import('./brve-jpeg.js?v=photo145')).packJpeg(inputs):await packSequence(family,inputs,simd,native,color)
    if(native){
      if(family==='brve'&&!jpeg){
        const {brveStill}=await import('./brve-still.js?v=stream156')
        let convert
        if(color){
          const {displayMatrix,colorPreview}=await import('./dng-color.js?v=color153')
          const matrix=displayMatrix(packed.sensors[1].colorProfile())
          convert=values=>colorPreview(values,matrix)
        }
        const {floatOutput}=await import('./float-output.js')
        const raw=packed.sensors[0]
        const output=await floatOutput(floatHandle,raw.w*raw.h*4,raw.flipY,
          save=>brveStill(file,packed,progress=>postMessage({progress,family}),gpu,decoder,convert,save))
        return [{...output,calibrated:!!color}]
      }
      const {runTemporal,previewRaw}=await import('./temporal.js?v=brve124')
      const {name,shape,values,raw,quality}=await runTemporal(family,file,packed,progress=>postMessage({progress,family}),ratio,gpu,decoder)
      const output={name:jpeg?'brve-jpeg-experiment-'+inputs.length:name,shape,quality,blob:new Blob([values]),raw,calibrated:false}
      try{Object.assign(output,await rgbPreview(raw?previewRaw(values):values,shape))}
      catch{output.previewFailed=true}
      return [output]
    }
    if(!file&&!manifest)return [{name:family,shape:packed.shape,blob:new Blob([packed.data]),backend:family}]
  }
  if(sid){
    const cap=manifest?72:512
    if(inputs.length!==1||!inputs[0].name.toLowerCase().endsWith('.dng')||inputs[0].size>cap*1048576)
      throw Error('SID vyžaduje jeden Bayer DNG do '+cap+' MiB.')
    const {readBayer}=await import('../lab/cfa.js?v=color153')
    const {packSid,sidFileBands}=await import('../lab/sid.js?v=stream156')
    const raw=manifest?await readBayer(await inputs[0].arrayBuffer(),'SID')
      :await (await import('../lab/bayer-file.js?v=stream156')).openBayer(inputs[0],'SID')
    if(file&&!manifest){
      const {runSony}=await import('./sony.js?v=stream156')
      const {floatOutput}=await import('./float-output.js')
      const {asRGGB}=await import('./bayer.js')
      return [await floatOutput(floatHandle,raw.w*raw.h*12,asRGGB(raw).flipY,
        save=>runSony(file,raw,ratio,simd,progress=>postMessage({progress}),gpu,save))]
    }
    if(!file&&!manifest){
      const {floatOutput}=await import('./float-output.js')
      return [await floatOutput(floatHandle,raw.w*raw.h*4,false,async save=>{
        const parts=[]
        let backend,offset=0
        for await(const band of sidFileBands(raw,ratio,simd)){
          if(save)await save(band.data,offset)
          else parts.push(new Blob([band.data]))
          offset+=band.data.byteLength
          backend=band.backend
          if(raw.load||save)postMessage({progress:'SID · '+Math.round(offset*100/(raw.w*raw.h*4))+' %',fraction:offset/(raw.w*raw.h*4)})
        }
        const blob=save?undefined:new Blob(parts)
        if(!save&&blob.size!==raw.w*raw.h*4)throw Error('Neúplný tenzor SID.')
        return {name:'sid',shape:[1,raw.h/2,raw.w/2,4],blob,backend}
      })]
    }
    packed=packSid(raw,ratio,simd)
  }
  if(!file?.size||file.size>128*1048576||!manifest?.size||manifest.size>16384)throw Error('Vyber ONNX do 128 MiB a profil JSON do 16 KiB.')
  const profile=resolveProfile(JSON.parse(await manifest.text()),packed,family)
  const bytes=await file.arrayBuffer()
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  if(hash!==profile.sha256)throw Error('SHA-256 nesouhlasí s profilem.')
  if(!family&&inputs.length!==profile.inputs.length)throw Error('Chybí vstup nebo byl vybrán soubor navíc.')
  const values=[]
  if(packed){
    const [input]=profile.inputs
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
    const outputs=profile.outputs.map(port=>{
      const t=result[port.name]
      verifyTensor(port,t.data,t.dims)
      return {name:family?family+'-'+port.name:port.name,shape:t.dims,blob:new Blob([t.data])}
    })
    if(packed){
      const t=result[profile.outputs[0].name]
      try{Object.assign(outputs[0],await rgbPreview(t.data,t.dims))}
      catch{outputs[0].previewFailed=true}
    }
    return outputs
  }finally{await session.release()}
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope)self.onmessage=async({data})=>{
  try{postMessage({outputs:await run(data)})}catch(e){postMessage({error:e.message,retryCPU:e.retryCPU})}
}
