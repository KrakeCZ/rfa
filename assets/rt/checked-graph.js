import {openGraph} from './onnx.js?v=check95'

// Only used with the built-in, hash-checked graphs. The first tile of
// each shape is checked against WASM before any GPU data reaches a file.
export function compareTile(cpu,gpu){
  if(cpu.length!==gpu.length||!gpu.every((v,i)=>Math.abs(v-cpu[i])<=1/255))
    throw Error('Výstup WebGPU se liší od CPU.')
}

export async function checkedGraph(bytes,gpu,disableFusion=false,open=openGraph,split=null){
  const tested=new Set()
  let engine,trunk,upload
  // The split BRVE head always consumes the same packed feature shape.
  // Refresh its contents on every tile, keeping one GPU allocation per job.
  function uploadFeatures(data,shape){
    const {ort}=engine,device=ort.env?.webgpu?.device
    if(!device||!ort.Tensor.fromGpuBuffer)return
    if(!upload){
      const buffer=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC})
      try{
        const tensor=ort.Tensor.fromGpuBuffer(buffer,{dims:shape,dataType:'float32'})
        upload={buffer,tensor}
      }catch(error){buffer.destroy();throw error}
    }
    device.queue.writeBuffer(upload.buffer,0,data)
    return upload.tensor
  }
  const create=backend=>open(bytes,backend,1,undefined,disableFusion)
  async function predict(runtime,input,output,data,shape,expected,consume){
    const shared=split&&runtime===engine&&input==='packed'?uploadFeatures(data,shape):null
    const tensor=shared??new runtime.ort.Tensor('float32',data,shape)
    let result
    try{
      result=(await runtime.session.run({[input]:tensor}))[output]
      if(result.type!=='float32'||result.dims.join()!==expected.join())throw Error('Chybný tvar výstupu.')
      runtime.verify(result)
      const values=await result.getData()
      if(!values.every(Number.isFinite))throw Error('Neplatné hodnoty výstupu.')
      // Keep the WASM output alive until the GPU session has consumed it.
      if(consume)return await consume(values)
      return values.slice()
    }finally{result?.dispose();if(!shared)tensor.dispose()}
  }
  async function run(input,output,data,shape,expected){
    const key=shape.join()
    const args=[input,output,data,shape,expected]
    let reference
    if(gpu&&!tested.has(key)){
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
        values=await predict(trunk,input,'packed',data,shape,dims,
          packed=>predict(engine,'packed',output,packed,dims,expected))
      }else{
        engine??=await create(gpu?'webgpu':'wasm')
        values=await predict(engine,...args)
      }
      if(reference){
        compareTile(reference,values)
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
    finally{
      try{upload?.tensor.dispose()}finally{upload?.buffer.destroy();upload=null}
    }
  }
  return {run,close}
}
