// One frame in flight, one GPUDevice shared with the model. The only mapped
// data are a four-byte invalid-value flag. The page receives a paired bitmap.
const common=`
struct Geometry {
  view: vec2f, transform: vec2f,
  size: vec2u, inner: vec2u,
  pad: vec2u, planar: u32, unused: u32
}
@group(0) @binding(0) var source: texture_external;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var<uniform> g: Geometry;
fn camera(uv:vec2f)->vec3f {
  return textureSampleBaseClampToEdge(source,linearSampler,(uv-0.5)*g.transform+0.5).rgb;
}
fn offsets(pos:vec2u)->vec3u {
  let i=pos.y*g.size.x+pos.x;
  let plane=g.size.x*g.size.y;
  return select(vec3u(i*3u)+vec3u(0,1,2),vec3u(i)+vec3u(0u,plane,plane*2u),g.planar!=0u);
}
`
const pack=common+`
@group(0) @binding(3) var<storage,read_write> rgb:array<f32>;
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
  let p=id.xy;
  if(any(p>=g.size)){return;}
  var value=vec3f(0);
  if(all(p>=g.pad)&&all(p<g.pad+g.inner)){
    value=camera((vec2f(p-g.pad)+0.5)/vec2f(g.inner));
  }
  let i=offsets(p);
  rgb[i.x]=value.r; rgb[i.y]=value.g; rgb[i.z]=value.b;
}`
const display=common+`
@group(0) @binding(3) var<storage,read> result:array<f32>;
@group(0) @binding(4) var<storage,read_write> invalid:atomic<u32>;
fn pixel(p:vec2i)->vec3f{
  let i=offsets(vec2u(clamp(p,vec2i(0),vec2i(g.inner)-1))+g.pad);
  let v=vec3f(result[i.x],result[i.y],result[i.z]);
  if(any((bitcast<vec3u>(v)&vec3u(0x7f800000u))==vec3u(0x7f800000u))){atomicStore(&invalid,1u);}
  return clamp(v,vec3f(0),vec3f(1));
}
@vertex fn vertex(@builtin(vertex_index) n:u32)->@builtin(position) vec4f {
  let xy=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
  return vec4f(xy[n],0,1);
}
@fragment fn fragment(@builtin(position) p:vec4f)->@location(0) vec4f{
  let uv=fract(p.xy/g.view);
  if(p.x<g.view.x){return vec4f(camera(uv),1);}
  let t=uv*vec2f(g.inner)-0.5;
  let a=vec2i(floor(t)); let f=fract(t);
  let top=mix(pixel(a),pixel(a+vec2i(1,0)),f.x);
  let bottom=mix(pixel(a+vec2i(0,1)),pixel(a+vec2i(1,1)),f.x);
  return vec4f(mix(top,bottom,f.y),1);
}`
export function geometry(W,H,w,h){
  const k=Math.min(W/w,H/h)
  const x=Math.max(1,Math.round(w*k)),y=Math.max(1,Math.round(h*k))
  return [W,H,x,y,(W-x)>>1,(H-y)>>1]
}
export async function videoModel(device,spec,bind){
  const cleanup=[]
  const onClose=fn=>cleanup.push(fn)
  async function close(){
    for(const release of cleanup.splice(0).reverse()){
      try{await release()}catch{}
    }
  }
  try{
    const render=await createRenderer(device,spec,bind,onClose)
    render.close=close
    return render
  }catch(error){await close();throw error}
}
async function createRenderer(device,spec,bind,onClose){
  const {w:W,h:H,layout}=spec
  const size=Math.ceil(W*H*12/16)*16
  const buffer=(size,usage)=>{
    const value=device.createBuffer({size,usage})
    onClose(()=>value.destroy())
    return value
  }
  const U=GPUBufferUsage
  const src=buffer(size,U.STORAGE|U.COPY_SRC|U.COPY_DST)
  const infer=await bind(src,onClose)
  const flag=buffer(4,U.STORAGE|U.COPY_DST|U.COPY_SRC)
  const check=buffer(4,U.COPY_DST|U.MAP_READ)
  const uniform=buffer(48,U.UNIFORM|U.COPY_DST)
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear'})
  const canvas=new OffscreenCanvas(1,1),ctx=canvas.getContext('webgpu')
  const format=navigator.gpu.getPreferredCanvasFormat()
  ctx.configure({device,format,alphaMode:'opaque'})
  onClose(()=>ctx.unconfigure())
  const prep=await device.createComputePipelineAsync({layout:'auto',
    compute:{module:device.createShaderModule({code:pack}),entryPoint:'main'}})
  const module=device.createShaderModule({code:display})
  const render=await device.createRenderPipelineAsync({layout:'auto',
    vertex:{module,entryPoint:'vertex'},fragment:{module,entryPoint:'fragment',targets:[{format}]}})
  function group(pipeline,texture,...buffers){
    return device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:texture},
      {binding:1,resource:sampler},...[uniform,...buffers].map((buffer,i)=>({binding:i+2,resource:{buffer}}))
    ]})
  }
  const params=new ArrayBuffer(48)
  const transform=new Float32Array(params,0,4),dims=new Uint32Array(params,16)
  let previous
  return async(frame,w,h,mirror,crop)=>{
    if(canvas.width!==2*w)canvas.width=2*w
    if(canvas.height!==h)canvas.height=h
    device.pushErrorScope('validation')
    let error
    try{
      // The worker keeps this VideoFrame open through both submissions.
      const texture=device.importExternalTexture({source:frame})
      if(!previous||previous.w!==w||previous.h!==h||previous.mirror!==mirror||previous.crop!==crop){
        transform.set([w,h,(mirror?-1:1)/crop,1/crop])
        dims.set([...geometry(W,H,w,h),Number(layout==='NCHW')])
        device.queue.writeBuffer(uniform,0,params)
        previous={w,h,mirror,crop}
      }
      const cmd=device.createCommandEncoder()
      cmd.clearBuffer(flag)
      const compute=cmd.beginComputePass()
      compute.setPipeline(prep)
      compute.setBindGroup(0,group(prep,texture,src))
      compute.dispatchWorkgroups(Math.ceil(W/8),Math.ceil(H/8))
      compute.end()
      device.queue.submit([cmd.finish()])
      await infer(async output=>{
        const draw=device.createCommandEncoder()
        const pass=draw.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),
          loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}]})
        pass.setPipeline(render)
        pass.setBindGroup(0,group(render,texture,output,flag))
        pass.draw(3)
        pass.end()
        draw.copyBufferToBuffer(flag,0,check,0,4)
        device.queue.submit([draw.finish()])
        await check.mapAsync(GPUMapMode.READ)
        const failed=new Uint32Array(check.getMappedRange())[0]
        check.unmap()
        if(failed)throw Error('Non-finite RGB')
      })
    }finally{error=await device.popErrorScope()}
    if(error)throw Error(error.message)
    return canvas.transferToImageBitmap()
  }
}
export function attachVideo(run,device,spec,bind){
  let render
  run.closeVideo=async()=>{
    const old=render
    render=null
    await old?.close()
  }
  run.prepareVideo=async()=>{render??=await videoModel(device,spec,bind)}
  run.video=async(...args)=>{
    if(!render)await run.prepareVideo()
    return render(...args)
  }
  return run
}
export function liteVideo(run,rt,model,spec){
  return attachVideo(run,rt.getWebGpuDevice(),spec,(src,onClose)=>{
    const input=new rt.Tensor(src,spec.shape,'float32')
    onClose(()=>input.delete())
    return async consume=>{
      const outputs=await model.run(input)
      try{
        if(outputs.length!==1)throw Error('Output count')
        await consume(await outputs[0].toGpuBuffer())
      }finally{outputs.forEach(output=>output.delete())}
    }
  })
}
// Validation uses the same storage and tensor identities as live replay.
// Reject a stale output even when its values are finite and in range.
export function compatibleReplay(expected,actual){
  return expected.length===actual.length&&expected.length>0&&expected.every((v,i)=>
    Number.isFinite(v)&&Number.isFinite(actual[i])&&Math.abs(v-actual[i])<=.0005)
}
export function ortVideo(run,ort,session,spec,graph=null){
  const device=ort.env.webgpu.device
  return attachVideo(run,device,spec,async(src,onClose)=>{
    const dst=device.createBuffer({size:src.size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST})
    onClose(()=>dst.destroy())
    const tensor=b=>ort.Tensor.fromGpuBuffer(b,{dims:spec.shape,dataType:'float32'})
    const input=tensor(src)
    onClose(()=>input.dispose())
    const output=tensor(dst)
    onClose(()=>output.dispose())
    async function execute(engine){
      const cmd=device.createCommandEncoder()
      cmd.clearBuffer(dst)
      device.queue.submit([cmd.finish()])
      const result=await engine.run({input},{output})
      if(result.output.location!=='gpu-buffer'||result.output.gpuBuffer!==dst)throw Error('GPU binding')
    }
    let candidate
    onClose(()=>candidate?.release())
    async function revert(){
      run.capture='fallback'
      try{await candidate?.release()}catch{}
      candidate=null
    }
    if(graph){
      const n=spec.w*spec.h*3
      let read
      try{
        read=device.createBuffer({size:n*4,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
        candidate=await ort.InferenceSession.create(graph,{executionProviders:['webgpu'],enableGraphCapture:true})
        const pattern=Float32Array.from({length:n},(_,i)=>(i%251)/512)
        async function sample(engine){
          device.queue.writeBuffer(src,0,pattern)
          await execute(engine)
          const cmd=device.createCommandEncoder()
          cmd.copyBufferToBuffer(dst,0,read,0,n*4)
          device.queue.submit([cmd.finish()])
          await read.mapAsync(GPUMapMode.READ)
          try{return new Float32Array(read.getMappedRange()).slice()}finally{read.unmap()}
        }
        device.queue.writeBuffer(src,0,pattern)
        await execute(candidate)
        await execute(candidate)
        let previous
        for(let i=0;i<2;i++){
          for(let j=0;j<n;j++)pattern[j]=1-pattern[j]
          const expected=await sample(session)
          if((previous&&compatibleReplay(previous,expected))||!compatibleReplay(expected,await sample(candidate)))
            throw Error('Replay mismatch')
          previous=expected
        }
        run.capture='verified'
      }catch{await revert()}finally{read?.destroy()}
    }
    return async consume=>{
      if(candidate){
        try{await execute(candidate)}catch{await revert();await execute(session)}
      }else await execute(session)
      await consume(dst)
    }
  })
}
