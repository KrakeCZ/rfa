import {openGraph} from './onnx.js?v=check95'

// Only used with the built-in, hash-checked graphs. The first tile of
// each shape is checked against WASM before any GPU data reaches a file.
export function compareTile(cpu,gpu){
  if(cpu.length!==gpu.length||!gpu.every((v,i)=>Math.abs(v-cpu[i])<=1/255))
    throw Error('Výstup WebGPU se liší od CPU.')
}

export async function checkedGraph(bytes,gpu,disableFusion=false,open=openGraph,split=null,reuseInput=false,diagnostic=true){
  const tested=new Set()
  const verifyEvery=split?.verifyEvery
  let engine,trunk,upload,readback
  const quality={checked:0,replaced:0,maxError:0}
  function releaseOutput(){
    const old=readback
    readback=null
    try{old?.tensor.dispose()}finally{old?.buffer.destroy();old?.staging.destroy()}
  }
  // BRVE and serial FastLLVE tiles have fixed outputs. Bind both ends of the GPU graph once
  // and copy directly from mapped staging memory to the caller's array.
  function bindOutput(dims){
    const {ort}=engine,device=ort.env?.webgpu?.device
    if(!device?.createCommandEncoder||!ort.Tensor.fromGpuBuffer)return
    if(readback&&readback.key!==dims.join())releaseOutput()
    if(!readback){
      const size=dims.reduce((a,b)=>a*b,4)
      const buffer=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST})
      let staging
      try{
        staging=device.createBuffer({size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
        const tensor=ort.Tensor.fromGpuBuffer(buffer,{dims,dataType:'float32'})
        readback={key:dims.join(),tensor,buffer,staging,async read(destination){
          const commands=device.createCommandEncoder()
          commands.copyBufferToBuffer(buffer,0,staging,0,size)
          device.queue.submit([commands.finish()])
          await staging.mapAsync(GPUMapMode.READ)
          try{
            const mapped=new Float32Array(staging.getMappedRange())
            if(!destination)return mapped.slice()
            destination.set(mapped)
            return destination
          }
          finally{staging.unmap()}
        }}
      }catch(error){staging?.destroy();buffer.destroy();throw error}
    }
    return readback
  }
  function releaseUpload(){
    const old=upload
    upload=null
    try{old?.tensor.dispose()}finally{old?.buffer.destroy()}
  }
  // FastLLVE windows can change shape. BRVE uses a fixed feature shape.
  // Refresh its contents on every tile, keeping one GPU allocation per job.
  function uploadFeatures(data,shape){
    const {ort}=engine,device=ort.env?.webgpu?.device
    if(!device||!ort.Tensor.fromGpuBuffer)return
    const key=shape.join()
    if(upload&&upload.key!==key)releaseUpload()
    if(!upload){
      const buffer=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC})
      try{
        const tensor=ort.Tensor.fromGpuBuffer(buffer,{dims:shape,dataType:'float32'})
        upload={buffer,tensor,key}
      }catch(error){buffer.destroy();throw error}
    }
    device.queue.writeBuffer(upload.buffer,0,data)
    return upload.tensor
  }
  const create=backend=>open(bytes,backend,1,undefined,disableFusion)
  async function predict(runtime,input,output,data,shape,expected,consume,destination){
    const shared=gpu&&runtime===engine&&(reuseInput||(split&&input==='packed'))?uploadFeatures(data,shape):null
    const tensor=shared??new runtime.ort.Tensor('float32',data,shape)
    let result
    try{
      const target=shared&&(split||reuseInput&&destination)?bindOutput(expected):null
      result=(await runtime.session.run({[input]:tensor},target?{[output]:target.tensor}:undefined))[output]
      if(target&&result!==target.tensor)throw Error('WebGPU nepoužilo připravený výstup.')
      if(result.type!=='float32'||result.dims.join()!==expected.join())throw Error('Chybný tvar výstupu.')
      runtime.verify(result)
      const values=target?await target.read(destination):await result.getData()
      for(let i=0;i<values.length;i++)if(!Number.isFinite(values[i]))throw Error('Neplatné hodnoty výstupu.')
      // Keep the WASM output alive until the GPU session has consumed it.
      if(consume)return await consume(values)
      if(target)return values
      if(!destination)return values.slice()
      if(destination.length!==values.length)throw Error('Chybná délka dlaždice.')
      destination.set(values)
      return destination
    }finally{if(result!==readback?.tensor)result?.dispose();if(!shared)tensor.dispose()}
  }
  // Strict BRVE adds a second output to the original CPU graph. Keep the
  // reference independent of GPU work and run the temporal layers only once.
  async function checkedSplit(input,output,data,shape,expected,dims){
    const tensor=new trunk.ort.Tensor('float32',data,shape)
    let results
    async function read(t,shape){
      if(t?.type!=='float32'||t.dims.join()!==shape.join())throw Error('Chybný tvar výstupu BRVE.')
      trunk.verify(t)
      const values=await t.getData()
      if(!values.every(Number.isFinite))throw Error('Neplatné hodnoty výstupu BRVE.')
      return values
    }
    try{
      results=await trunk.session.run({[input]:tensor})
      const reference=(await read(results[output],expected)).slice()
      const packed=await read(results.packed,dims)
      const values=await predict(engine,'packed',output,packed,dims,expected)
      return {reference,values}
    }finally{
      for(const result of Object.values(results??{}))result.dispose()
      tensor.dispose()
    }
  }
  async function run(input,output,data,shape,expected,report,destination){
    const key=shape.join()
    const args=[input,output,data,shape,expected]
    let reference
    if(diagnostic&&gpu&&!verifyEvery&&!tested.has(key)){
      const cpu=await create('wasm')
      try{reference=await predict(cpu,...args)}
      finally{await cpu.session.release()}
    }
    try{
      let values
      if(gpu&&split){
        trunk??=await open(split.trunk,'wasm',1)
        const dims=[1,split.channels??28,128,128]
        engine??=await open(split.head,'webgpu',1)
        if(verifyEvery){
          const pair=await checkedSplit(...args,dims)
          reference=pair.reference
          values=pair.values
        }else{
          values=await predict(trunk,input,'packed',data,shape,dims,
            packed=>predict(engine,'packed',output,packed,dims,expected,null,destination))
        }
      }else{
        engine??=await create(gpu?'webgpu':'wasm')
        values=await predict(engine,...args,null,destination)
      }
      if(reference){
        if(verifyEvery){
          let delta=0
          if(reference.length!==values.length)throw Error('Chybná délka výstupu BRVE.')
          for(let i=0;i<values.length;i++)delta=Math.max(delta,Math.abs(reference[i]-values[i]))
          quality.checked++
          quality.maxError=Math.max(quality.maxError,delta)
          if(delta>1/255){
            quality.replaced++
            return reference
          }
        }else compareTile(reference,values)
        tested.add(key)
      }
      return values
    }catch(error){
      if(gpu)throw Object.assign(Error(error?.message||'Chyba WebGPU'),{retryCPU:true})
      throw error
    }
  }
  async function close(){
    try{await Promise.all([engine?.session.release(),trunk?.session.release()])}
    finally{try{releaseOutput()}finally{releaseUpload()}}
  }
  return {run,close,quality}
}

// No reference inference on the export path. A failed GPU is retired for
// the rest of the job. The caller still owns the original input tile.
export async function exportGraph(bytes,gpu,disableFusion=false,open=openGraph,split=null,reuse=false,threads=1){
  if(split?.verifyEvery||split?.full)throw Error('Kontrolní graf patří do diagnostiky.')
  // The UI passes an explicit CPU limit. openGraph also checks isolation in the worker.
  const launch=threads===1?open:(model,backend,count,...rest)=>
    open(model,backend,backend==='wasm'?threads:count,...rest)
  let active=await checkedGraph(bytes,gpu,disableFusion,launch,split,reuse,false)
  const quality={fallback:false}
  let tile
  // Only serial consumers may borrow this result until the next tile.
  // Keep the scratch array across a GPU -> CPU retry, never a mapped view.
  function runTile(input,output,data,shape,expected){
    const length=expected.reduce((a,b)=>a*b,1)
    if(tile?.length!==length)tile=new Float32Array(length)
    return run(input,output,data,shape,expected,undefined,tile)
  }
  async function run(...args){
    try{return await active.run(...args)}
    catch(error){
      if(!gpu||!error.retryCPU)throw error
      gpu=false
      quality.fallback=true
      split=null
      try{await active.close()}catch{}
      active=await checkedGraph(bytes,false,disableFusion,launch,null,false,false)
      return active.run(...args)
    }
  }
  return {quality,runTile,run,close(){tile=null;return active.close()}}
}
