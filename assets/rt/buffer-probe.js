// Fixed, weight-free SQRT graphs. LiteRT uses tests/browser.py:sqrt_graph.
// ONNX: IR 9, opset 17, Sqrt(x)->y on the same float32 shape.
const dims=[1,64,96,3],count=64*96*3,size=count*4
const decode=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0))
const liteGraph='GAAAAFRGTDMAAA4AFAAQAAwACAAAAAQADgAAABAAAAA8AAAAGAAAAAMAAAABAAAACAAAAAQABAAEAAAAAQAAABAAAAAMAAwACwAAAAAABAAMAAAASwAAAAAAAEsBAAAAFAAAAAAADgAYAAgAEAAMAAQAFAAOAAAALAAAABwAAABEAAAASAAAAAQAAAAEAAAAbWFpbgAAAAACAAAAXAAAADQAAAABAAAAEAAAAAAACgAMAAAACAAEAAoAAAAIAAAADAAAAAEAAAABAAAAAQAAAAAAAADo////OAAAAAQAAAAGAAAAcmVzdWx0AAAMAAwABAAAAAAACAAMAAAAFAAAAAQAAAAFAAAAaW1hZ2UAAAAEAAAAAQAAAEAAAABgAAAAAwAAAA=='
const onnxGraph='CAk6TwoMCgF4EgF5IgRTcXJ0EgVwcm9iZVobCgF4EhYKFAgBEhAKAggBCgIIQAoCCGAKAggDYhsKAXkSFgoUCAESEAoCCAEKAghACgIIYAoCCANCBAoAEBE='
function storage(device){
  return device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST})
}
async function check(device,source,run){
  const read=device.createBuffer({size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
  let maxError=0,mismatch
  const times=[]
  const sample=(j,i)=>((j+97*i)%251+1)/256
  try{
    for(let i=0;i<3;i++){
      const values=Float32Array.from({length:count},(_,j)=>sample(j,i))
      device.queue.writeBuffer(source,0,values)
      const start=performance.now()
      await run(async buffer=>{
        const cmd=device.createCommandEncoder()
        cmd.copyBufferToBuffer(buffer,0,read,0,size)
        device.queue.submit([cmd.finish()])
        await read.mapAsync(GPUMapMode.READ)
        times.push(Math.round((performance.now()-start)*100)/100)
        const out=new Float32Array(read.getMappedRange())
        let previousError=i?0:null
        for(let j=0;j<count;j++){
          maxError=Math.max(maxError,Math.abs(out[j]-Math.sqrt(values[j])))
          if(i)previousError=Math.max(previousError,Math.abs(out[j]-Math.sqrt(sample(j,i-1))))
        }
        read.unmap()
        if(!(maxError<0.002))mismatch={ok:false,reason:'mismatch',pass:i+1,
          maxError,previousError,matchesPrevious:i>0&&previousError<0.002,times}
      })
      if(mismatch)return mismatch
    }
    return {ok:true,times,maxError}
  }finally{read.destroy()}
}
async function onnx(capture,warm=false){
  const ort=await import('../ort/ort.webgpu.min.mjs')
  ort.env.wasm.numThreads=1
  ort.env.wasm.wasmPaths=new URL('../ort/',self.location.href).href
  const session=await ort.InferenceSession.create(decode(onnxGraph),{
    executionProviders:['webgpu'],enableGraphCapture:capture
  })
  const device=ort.env.webgpu.device
  const src=storage(device),dst=storage(device)
  const tensor=b=>ort.Tensor.fromGpuBuffer(b,{dims,dataType:'float32'})
  const x=tensor(src),y=tensor(dst)
  try{
    // Some runtimes record commands during their second call. Keep those
    // calls outside validation, then check every fresh input independently.
    if(warm){
      device.queue.writeBuffer(src,0,new Float32Array(count).fill(.25))
      for(let j=0;j<2;j++)await session.run({x},{y})
      await device.queue.onSubmittedWorkDone()
    }
    return await check(device,src,async verify=>{
      if(warm){
        const cmd=device.createCommandEncoder()
        cmd.clearBuffer(dst)
        device.queue.submit([cmd.finish()])
      }
      const result=await session.run({x},{y})
      if(result.y.location!=='gpu-buffer'||result.y.gpuBuffer!==dst)throw Error('Wrong output buffer')
      await verify(dst)
    })
  }finally{
    await session.release()
    x.dispose();y.dispose();src.destroy();dst.destroy()
  }
}
async function lite(){
  const rt=await import('./index.js')
  const jspi=await rt.supportsFeature('jspi')&&await rt.supportsFeature('relaxedSimd')
  await rt.loadLiteRt(new URL('./',self.location.href).href,{jspi})
  const device=rt.getWebGpuDevice()
  if(!device)throw Error('LiteRT WebGPU unavailable')
  const model=await rt.loadAndCompile(decode(liteGraph),{accelerator:'webgpu'})
  if(!model.isFullyAccelerated||model.options?.accelerator!=='webgpu')throw Error('Unconfirmed acceleration')
  const src=storage(device)
  const input=new rt.Tensor(src,dims,'float32')
  try{
    return await check(device,src,async verify=>{
      const [out]=await model.run(input)
      try{await verify(await out.toGpuBuffer())}finally{out.delete()}
    })
  }finally{input.delete();model.delete?.();src.destroy()}
}
self.onmessage=async({data})=>{
  try{postMessage(data==='lite'?await lite():await onnx(data==='capture'||data==='warm',data==='warm'))}
  catch(e){postMessage({ok:false,reason:String(e.message).slice(0,200)})}
}
