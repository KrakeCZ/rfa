// Fixed BRVE outputs stay in application-owned GPU buffers. Read only one
// status word per intermediate. Keep the final RAW comparison on the host.
const code=local=>`
@group(0) @binding(0) var<storage, read_write> value: array<u32>;
@group(0) @binding(1) var<storage, read> reference: array<f32>;
@group(0) @binding(2) var<storage, read_write> status: atomic<u32>;

struct Limits {
  area: u32,
  channels: u32,
  branches: u32,
  threshold: array<f32>
}
@group(0) @binding(3) var<storage, read> limits: Limits;

// Compare against -bias directly. Equality is a distinct Sign output.
fn changed(a:f32,b:f32,i:u32) -> bool {
  if (limits.branches==0u) {return false;}
  let c=(i/limits.area)%limits.channels;
  for(var k=0u;k<limits.branches;k++){
    let t=limits.threshold[c+k*limits.channels];
    if ((a<t)!=(b<t) || (a>t)!=(b>t)) {return true;}
  }
  return false;
}
@compute @workgroup_size(128)
fn check(@builtin(global_invocation_id) id: vec3u) {
  let i=id.x;
  if (i>=arrayLength(&value)) {return;}
  let bits=value[i];
  if ((bits & 0x7f800000u)==0x7f800000u || (bitcast<u32>(reference[i]) & 0x7f800000u)==0x7f800000u) {
    atomicOr(&status,4u);
  } else if (changed(bitcast<f32>(bits),reference[i],i)) {
    // Keep the low three flags. Count positions crossing at least one
    // threshold in the same word (all fixed tensors have < 2^29 entries).
    atomicAdd(&status,8u);
    ${local?'value[i]=bitcast<u32>(reference[i]);':''}
  }
  // Check original bits even when the value crossed a threshold.
  if (abs(bitcast<f32>(bits)-reference[i])>=1.0/255.0) {
    // Conservatively include the f32 rounding boundary.
    atomicOr(&status,2u);
  }
  if (i==0u) {atomicOr(&status,1u);}
}`

export async function makeBridge(ort,shapes,thresholds,local=false){
  const device=ort.env.webgpu.device
  const {STORAGE,COPY_SRC,COPY_DST,MAP_READ}=GPUBufferUsage
  const usage=STORAGE|COPY_SRC|COPY_DST
  const pipeline=thresholds&&await device.createComputePipelineAsync({layout:'auto',
    compute:{module:device.createShaderModule({code:code(local)}),entryPoint:'check'}})
  const slots=new Map(),buffers=new Set()
  const stride=device.limits.minStorageBufferOffsetAlignment
  const align=n=>Math.ceil(n/stride)*stride
  let refs,flags,read
  function buffer(size,usage){
    const b=device.createBuffer({size,usage})
    buffers.add(b)
    return b
  }
  function slot(name){
    if(!slots.has(name)){
      const dims=shapes[name],size=dims.reduce((n,d)=>n*d,4)
      const gpu=buffer(size,usage)
      const tensor=ort.Tensor.fromGpuBuffer(gpu,{dataType:'float32',dims})
      if(!thresholds){
        slots.set(name,{gpu,tensor,size})
        return slots.get(name)
      }
      const levels=thresholds[name]
      const config=new Uint32Array(3+(levels?.length||1))
      config.set(levels?[dims[2]*dims[3],dims[1],levels.length/dims[1]]:[1,1,0])
      if(levels)new Float32Array(config.buffer,12).set(levels)
      const limits=buffer(config.byteLength,STORAGE|COPY_DST)
      device.queue.writeBuffer(limits,0,config)
      slots.set(name,{gpu,tensor,size,limits})
    }
    return slots.get(name)
  }
  function reserve(old,size,usage){
    if(old&&old.size>=size)return old
    if(old){old.destroy();buffers.delete(old)}
    return buffer(size,usage)
  }
  async function forward(runtime,frames){
    const {session}=runtime
    if(runtime.ort.env.webgpu.device!==device)throw Error('Změna zařízení WebGPU.')
    const names=session.outputNames
    const feeds={},targets={}
    for(const name of names)targets[name]=slot(name).tensor
    for(const name of session.inputNames){
      feeds[name]=slot(name).tensor
      if(name==='frames')device.queue.writeBuffer(slot(name).gpu,0,frames)
    }
    const result=await session.run(feeds,targets)
    for(const name of names){
      if(result[name]!==targets[name])throw Error('Chybí výstup v bufferu BRVE.')
      runtime.verify(result[name])
    }
  }
  async function run(runtime,frames,ref){
    await forward(runtime,frames)
    const names=runtime.session.outputNames
    const bytes=names.reduce((n,k)=>n+align(slot(k).size),0)
    const length=stride*names.length
    refs=reserve(refs,bytes,usage)
    flags=reserve(flags,length,usage)
    read=reserve(read,length,MAP_READ|COPY_DST)
    const cmd=device.createCommandEncoder()
    cmd.clearBuffer(flags)
    const pass=cmd.beginComputePass()
    const offsets=[]
    let offset=0
    for(const [i,name] of names.entries()){
      const {gpu,size}=slot(name)
      if(ref[name]?.byteLength!==size)throw Error('Chybí reference BRVE.')
      offsets.push(offset)
      device.queue.writeBuffer(refs,offset,ref[name])
      pass.setPipeline(pipeline)
      pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:gpu,size}},
        {binding:1,resource:{buffer:refs,offset,size}},
        {binding:2,resource:{buffer:flags,offset:i*stride,size:4}},
        {binding:3,resource:{buffer:slot(name).limits}}
      ]}))
      pass.dispatchWorkgroups(Math.ceil(size/512))
      offset+=align(size)
    }
    pass.end()
    for(let i=0;i<names.length;i++)cmd.copyBufferToBuffer(flags,i*stride,read,i*4,4)
    device.queue.submit([cmd.finish()])
    await read.mapAsync(GPUMapMode.READ,0,4*names.length)
    let count=0,signChanges=0,whole=0,patched=0,savedBytes=0
    try{
      const status=new Uint32Array(read.getMappedRange(0,4*names.length))
      const fix=device.createCommandEncoder()
      for(const [i,name] of names.entries()){
        if(status[i]===1)continue
        if((status[i]&5)!==1)throw Error('Chyba kontroly BRVE na GPU.')
        signChanges+=status[i]>>>3
        const {gpu,size}=slot(name)
        count++
        if(local&&!(status[i]&2)){
          patched+=status[i]>>>3
          savedBytes+=size
        }else{
          fix.copyBufferToBuffer(refs,offsets[i],gpu,0,size)
          whole++
        }
      }
      if(whole)device.queue.submit([fix.finish()])
    }finally{read.unmap()}
    return {count,whole,patched,savedBytes,signFix:signChanges>0,signChanges}
  }
  function close(){
    for(const {tensor} of slots.values())tensor.dispose()
    for(const b of buffers)b.destroy()
  }
  return {run,forward,close,input:name=>slots.get(name)?.tensor}
}
