// Fixed Zero-DCE graph shared by the camera and photo workers. The caller
// verifies the checkpoint before passing the same packed bytes as engine/zero.c.
const common=`
struct Shape { w:u32, h:u32, nw:u32, nh:u32 }
@group(0) @binding(0) var<uniform> s:Shape;
@group(0) @binding(1) var<storage,read> image:array<u32>;
@group(0) @binding(2) var<storage,read_write> result:array<u32>;
fn pack(v:vec3f)->u32 { return pack4x8unorm(vec4f(v,1.0)); }
`
const fast=common+`
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=s.w || id.y>=s.h){return;}
  let i=id.y*s.w+id.x;
  let rgb=unpack4x8unorm(image[i]).rgb;
  let y=dot(rgb,vec3f(.213,.715,.072));
  result[i]=pack(1.5*(y+1.3*(rgb-y))-23.75/255.0);
}`
// Preserve the integer box average used by preview.c before the first layer.
const resize=common.replace('result:array<u32>','result:array<vec4f>')+`
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=s.nw || id.y>=s.nh){return;}
  let scale=vec2u(s.w,s.h);
  let dims=vec2u(s.nw,s.nh);
  let lo=id.xy*scale/dims;
  let hi=max(lo+1u,(id.xy+1u)*scale/dims);
  var sum=vec3u(0);
  for(var y=lo.y;y<hi.y;y++){
    for(var x=lo.x;x<hi.x;x++){
      let p=image[y*s.w+x];
      sum+=vec3u(p,p>>8u,p>>16u)&vec3u(255u);
    }
  }
  let n=(hi.x-lo.x)*(hi.y-lo.y);
  result[id.y*s.nw+id.x]=vec4f(vec3f((sum+n/2u)/n)/255.0,0.0);
}`
// One thread produces four adjacent channels. A second feature map is
// concatenated for the final three convolutions. Each layer has SAME padding.
const conv=`
struct Layer { w:u32, h:u32, nw:u32, nh:u32, banks:u32, groups:u32, outputs:u32, last:u32 }
@group(0) @binding(0) var<uniform> s:Layer;
@group(0) @binding(1) var<storage,read> a:array<vec4f>;
@group(0) @binding(2) var<storage,read> b:array<vec4f>;
@group(0) @binding(3) var<storage,read> weights:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> dest:array<vec4f>;
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=s.nw || id.y>=s.nh){return;}
  let group=id.z;
  var acc=weights[group];
  for(var k=0u;k<9u;k++){
    let x=id.x+k%3u-1u;
    let y=id.y+k/3u-1u;
    if(x>=s.nw || y>=s.nh){continue;}
    let offset=(y*s.nw+x)*s.groups;
    for(var bank=0u;bank<s.banks;bank++){
      let base=s.outputs+((k*s.banks+bank)*s.groups*4u)*s.outputs+group;
      for(var i=0u;i<s.groups;i++){
        var v=a[offset+i];
        if(bank==1u){v=b[offset+i];}
        let j=base+i*4u*s.outputs;
        acc+=v.x*weights[j];
        acc+=v.y*weights[j+s.outputs];
        acc+=v.z*weights[j+2u*s.outputs];
        acc+=v.w*weights[j+3u*s.outputs];
      }
    }
  }
  var outValue=max(acc,vec4f(0.0));
  if(s.last!=0u){outValue=tanh(clamp(acc,vec4f(-9.0),vec4f(9.0)));}
  dest[(id.y*s.nw+id.x)*s.outputs+group]=outValue;
}`
const apply=common+`
@group(0) @binding(3) var<storage,read> curves:array<f32>;
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=s.w || id.y>=s.h){return;}
  let p=id.y*s.w+id.x;
  var v=unpack4x8unorm(image[p]).rgb;
  let dims=vec2u(s.nw,s.nh);
  let xy=(vec2f(id.xy)+0.5)*vec2f(dims)/vec2f(f32(s.w),f32(s.h))-0.5;
  let lo=vec2u(max(floor(xy),vec2f(0.0)));
  let hi=min(vec2u(floor(xy)+1.0),dims-1u);
  let t=fract(xy);
  let a=(lo.y*s.nw+lo.x)*24u;
  let b=(lo.y*s.nw+hi.x)*24u;
  let c=(hi.y*s.nw+lo.x)*24u;
  let d=(hi.y*s.nw+hi.x)*24u;
  for(var i=0u;i<8u;i++){
    var coeff:vec3f;
    for(var channel=0u;channel<3u;channel++){
      let q=i*3u+channel;
      coeff[channel]=mix(mix(curves[a+q],curves[b+q],t.x),mix(curves[c+q],curves[d+q],t.x),t.y);
    }
    v+=coeff*(v*v-v);
  }
  result[p]=pack(v);
}`

function filters(bytes,l) {
  const inputs=l===0?3:l<4?32:64, outputs=l===6?24:32
  const stride=l===0?4:inputs
  const start=[13624,17272,54328,91384,128440,202360,276280][l]
  const bias=[13304,332008,332568,333128,333688,334248,334556][l]
  const src=new Float32Array(bytes,start,9*inputs*outputs)
  const dst=new Float32Array((1+9*stride)*outputs)
  dst.set(new Float32Array(bytes,bias,outputs))
  for(let o=0;o<outputs;o++)for(let k=0;k<9;k++)for(let i=0;i<inputs;i++) {
    const v=src[(o*9+k)*inputs+i]
    dst[(1+k*stride+i)*outputs+o]=Math.abs(v)<1e-30?0:v
  }
  return dst
}

// Only convolution products and intermediate feature maps use f16.
// Keep accumulation, tanh, resize and final curve application in float32.
function mixedLayer(){
  return 'enable f16;\n'+conv.replaceAll('array<vec4f>','array<vec4h>')
    .replace('var acc=weights[group];','var acc=vec4f(weights[group]);')
    .replace(/acc\+=(v\.[xyzw]\*weights\[.+?\]);/g,'acc+=vec4f($1);')
    .replace('=outValue;','=vec4h(outValue);')
}
export async function gpuEngine(weights,onLost,requestHalf=false) {
  if(requestHalf&&weights&&typeof Float16Array==='function'){
    let trial,reference
    try{
      trial=await createEngine(weights,null,true)
      reference=await createEngine(weights,null,false)
      const probe=Uint8ClampedArray.from({length:32*32*4},(_,i)=>
        i%4===3?255:i<2048?(i*17)%64:(i*91)%256)
      const expected=(await reference(probe.slice(),32,32,32)).pixels
      const actual=(await trial(probe,32,32,32)).pixels
      let max=0,total=0
      for(let i=0;i<actual.length;i++){
        const d=Math.abs(expected[i]-actual[i])
        max=Math.max(max,d)
        total+=d
      }
      const mean=total/(32*32*3)
      if(max>3||mean>.5)throw Error('FP16 RGB')
      trial.precision={mode:'mixed',max,mean}
      trial.monitor(onLost)
      return trial
    }catch{trial?.close()}finally{reference?.close()}
  }
  const run=await createEngine(weights,onLost,false)
  run.precision={mode:requestHalf?'fallback':'fp32'}
  return run
}
async function createEngine(weights,onLost,half) {
  const adapter=await navigator.gpu?.requestAdapter()
  if(!adapter)throw Error('WebGPU není k dispozici.')
  if(half&&!adapter.features.has('shader-f16'))throw Error('shader-f16')
  const device=await adapter.requestDevice({requiredFeatures:half?['shader-f16']:[]})
  let failed=false
  device.lost.then(()=>{failed=true;onLost?.()})
  device.onuncapturederror=()=>{failed=true}
  const U=GPUBufferUsage
  const pipeline=code=>device.createComputePipelineAsync({
    layout:'auto',compute:{module:device.createShaderModule({code}),entryPoint:'main'}
  })
  const shaders=half?[
    'enable f16;\n'+resize.replace('array<vec4f>','array<vec4h>').replace('=vec4f(vec3f((sum+n/2u)/n)/255.0,0.0);','=vec4h(vec4f(vec3f((sum+n/2u)/n)/255.0,0.0));'),
    mixedLayer(),
    'enable f16;\n'+apply.replace('array<f32>','array<f16>').replace(/curves\[.\+q\]/g,'f32($&)')
  ]:weights?[resize,conv,apply]:[fast]
  const [first,layer,last]=await Promise.all(shaders.map(pipeline)).catch(e=>{device.destroy();throw e})
  const upload=(array,usage)=>{
    const buffer=device.createBuffer({size:array.byteLength,usage:usage|U.COPY_DST})
    device.queue.writeBuffer(buffer,0,array)
    return buffer
  }
  const kernels=weights&&Array.from({length:7},(_,i)=>{
    const data=filters(weights,i)
    // Use a raw word view for GPU bindings without Float16Array support.
    return upload(half?new Uint16Array(new Float16Array(data).buffer):data,U.STORAGE)
  })
  let cache
  function allocate(w,h,nw,nh) {
    const buffers=[],steps=[]
    function keep(b){buffers.push(b);return b}
    const alloc=(size,usage=U.STORAGE)=>keep(device.createBuffer({size,usage}))
    const shape=(...extra)=>keep(upload(new Uint32Array([w,h,nw,nh,...extra]),U.UNIFORM))
    const add=(pipe,list,x,y,z=1)=>{
      const entries=list.map((buffer,binding)=>({binding,resource:{buffer}}))
      const group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries})
      steps.push({pipe,group,x:Math.ceil(x/8),y:Math.ceil(y/8),z})
    }
    const size=w*h*4, input=alloc(size,U.STORAGE|U.COPY_DST)
    const output=alloc(size,U.STORAGE|U.COPY_SRC),read=alloc(size,U.COPY_DST|U.MAP_READ)
    const dims=shape()
    if(!weights)add(first,[dims,input,output],w,h)
    else {
      const bytes=half?2:4
      const rgb=alloc(nw*nh*4*bytes)
      const [a,b,c,d,e]=Array.from({length:5},()=>alloc(nw*nh*32*bytes))
      add(first,[dims,input,rgb],nw,nh)
      const layers=[[rgb,rgb,a],[a,a,b],[b,b,c],[c,c,d],[c,d,e],[b,e,d],[a,d,c]]
      layers.forEach(([left,right,out],i)=>{
        const channels=i===6?6:8
        const params=shape(i<4?1:2,i===0?1:8,channels,Number(i===6))
        add(layer,[params,left,right,kernels[i],out],nw,nh,channels)
      })
      add(last,[dims,input,output,c],w,h)
    }
    return {buffers,steps,input,output,read,size}
  }
  const run=async(pixels,w,h,edge)=>{
    const scale=weights?edge/Math.max(w,h):1
    const nw=Math.round(w*scale),nh=Math.round(h*scale)
    if(failed||nw<1||nh<1||nw>640||nh>640||weights&&edge>512)throw Error('WebGPU není dostupné pro tento rozměr.')
    const key=[w,h,nw,nh].join()
    device.pushErrorScope('out-of-memory')
    device.pushErrorScope('validation')
    if(cache?.key!==key) {
      cache?.buffers.forEach(b=>b.destroy())
      cache={key,...allocate(w,h,nw,nh)}
    }
    const {steps,input,output,read,size}=cache
    device.queue.writeBuffer(input,0,pixels)
    const encoder=device.createCommandEncoder()
    const pass=encoder.beginComputePass()
    for(const {pipe,group,x,y,z} of steps) {
      pass.setPipeline(pipe)
      pass.setBindGroup(0,group)
      pass.dispatchWorkgroups(x,y,z)
    }
    pass.end()
    encoder.copyBufferToBuffer(output,0,read,0,size)
    device.queue.submit([encoder.finish()])
    const [validation,memory]=await Promise.all([device.popErrorScope(),device.popErrorScope()])
    if(failed||validation||memory)throw Error(validation?.message||'WebGPU nedokončilo výpočet.')
    await read.mapAsync(GPUMapMode.READ)
    try {pixels.set(new Uint8Array(read.getMappedRange()))} finally {read.unmap()}
    if(failed)throw Error('Spojení s GPU bylo přerušeno.')
    return {pixels,w,h}
  }
  if(!weights){
    let renderer
    run.closeVideo=()=>{const old=renderer;renderer=null;old?.close()}
    run.video=async(...args)=>{
      renderer??=await (await import('./video-gpu.js?v=video122')).videoRenderer(device)
      const image=await renderer(...args)
      if(failed){image.close();throw Error('WebGPU')}
      return image
    }
  }
  run.close=()=>{onLost=null;device.destroy()}
  run.monitor=handler=>{onLost=handler}
  return run
}
