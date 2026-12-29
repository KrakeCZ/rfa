// Isolated arithmetic probe. No change to model tensors or inference.
async function measure(device,type,input){
  const usage=GPUBufferUsage
  const size=input.byteLength
  const buffers=[]
  function allocate(usage){
    const b=device.createBuffer({size,usage})
    buffers.push(b)
    return b
  }
  try{
    const src=allocate(usage.STORAGE|usage.COPY_DST)
    const dst=allocate(usage.STORAGE|usage.COPY_SRC)
    const read=allocate(usage.COPY_DST|usage.MAP_READ)
    device.queue.writeBuffer(src,0,input)
    const code=`${type==='f16'?'enable f16;':''}
      @group(0) @binding(0) var<storage,read> src:array<f32>;
      @group(0) @binding(1) var<storage,read_write> dst:array<f32>;
      @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3<u32>){
        var y=${type}(src[id.x]);
        for(var i=0;i<8;i++){ y=y+0.25*y*(1.0-y); }
        dst[id.x]=f32(y);
      }`
    const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module:device.createShaderModule({code}),entryPoint:'main'}})
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[src,dst].map((buffer,binding)=>({binding,resource:{buffer}}))})
    const times=[]
    let values
    for(let i=0;i<6;i++){
      const start=performance.now(),encoder=device.createCommandEncoder()
      const pass=encoder.beginComputePass()
      pass.setPipeline(pipeline)
      pass.setBindGroup(0,group)
      pass.dispatchWorkgroups(input.length/64)
      pass.end()
      encoder.copyBufferToBuffer(dst,0,read,0,size)
      device.queue.submit([encoder.finish()])
      await read.mapAsync(GPUMapMode.READ)
      if(i)times.push(performance.now()-start)
      if(i===5)values=new Float32Array(read.getMappedRange().slice(0))
      read.unmap()
    }
    return {ms:times.sort((a,b)=>a-b)[2],values}
  }finally{buffers.forEach(b=>b.destroy())}
}
export async function precision(signal){
  signal?.throwIfAborted()
  const adapter=await navigator.gpu?.requestAdapter()
  signal?.throwIfAborted()
  if(!adapter?.features.has('shader-f16'))return 'WebGPU s shader-f16 není dostupné.'
  const device=await adapter.requestDevice({requiredFeatures:['shader-f16']})
  const destroy=()=>device.destroy()
  signal?.addEventListener('abort',destroy,{once:true})
  try{
    signal?.throwIfAborted()
    const input=Float32Array.from({length:65536},(_,i)=>i/65535)
    const full=await measure(device,'f32',input)
    const half=await measure(device,'f16',input)
    let max=0
    for(let i=0;i<input.length;i++){
      let ref=input[i]
      for(let j=0;j<8;j++)ref+=.25*ref*(1-ref)
      if(!(Math.abs(full.values[i]-ref)<.00001&&Math.abs(half.values[i]-ref)<.01))throw Error()
      max=Math.max(max,Math.abs(full.values[i]-half.values[i]))
    }
    return 'FP32 '+full.ms.toFixed(2)+' ms · FP16 '+half.ms.toFixed(2)+' ms · největší rozdíl '+(max*255).toFixed(3)+' / 255'
  }finally{signal?.removeEventListener('abort',destroy);device.destroy()}
}
