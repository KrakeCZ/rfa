// Both sides are sampled from the same frame. The main thread receives one
// transferable bitmap, without mapping the full result into JavaScript.
const code=`
@group(0) @binding(0) var source:texture_external;
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var<uniform> shape:vec4f;

@vertex fn vertex(@builtin(vertex_index) n:u32)->@builtin(position) vec4f {
  let xy=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
  return vec4f(xy[n],0,1);
}
@fragment fn fragment(@builtin(position) p:vec4f)->@location(0) vec4f {
  let uv=fract(p.xy/shape.xy);
  let sampleUV=(uv-0.5)*shape.zw+0.5;
  let rgb=textureSampleBaseClampToEdge(source,linearSampler,sampleUV).rgb;
  let y=dot(rgb,vec3f(.213,.715,.072));
  let enhanced=1.5*(y+1.3*(rgb-y))-23.75/255.0;
  return vec4f(select(rgb,enhanced,p.x>=shape.x),1);
}`

export async function videoRenderer(device){
  const canvas=new OffscreenCanvas(1,1)
  const ctx=canvas.getContext('webgpu')
  const format=navigator.gpu.getPreferredCanvasFormat()
  const module=device.createShaderModule({code})
  const pipeline=await device.createRenderPipelineAsync({
    layout:'auto',vertex:{module,entryPoint:'vertex'},
    fragment:{module,entryPoint:'fragment',targets:[{format}]}
  })
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear'})
  const shape=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  ctx.configure({device,format,alphaMode:'opaque'})
  const params=new Float32Array(4)
  let previous
  const render=async(frame,w,h,mirror,crop)=>{
    if(canvas.width!==2*w)canvas.width=2*w
    if(canvas.height!==h)canvas.height=h
    device.pushErrorScope('validation')
    let error
    try{
      const texture=device.importExternalTexture({source:frame})
      if(!previous||previous.w!==w||previous.h!==h||previous.mirror!==mirror||previous.crop!==crop){
        params.set([w,h,(mirror?-1:1)/crop,1/crop])
        device.queue.writeBuffer(shape,0,params)
        previous={w,h,mirror,crop}
      }
      const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:texture},{binding:1,resource:sampler},{binding:2,resource:{buffer:shape}}
      ]})
      const encoder=device.createCommandEncoder()
      const pass=encoder.beginRenderPass({colorAttachments:[{
        view:ctx.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]
      }]})
      pass.setPipeline(pipeline)
      pass.setBindGroup(0,group)
      pass.draw(3)
      pass.end()
      device.queue.submit([encoder.finish()])
    }finally{error=await device.popErrorScope()}
    if(error)throw Error(error.message)
    // The bitmap carries the submitted texture. Avoid a device-wide fence.
    return canvas.transferToImageBitmap()
  }
  render.close=()=>{shape.destroy();ctx.unconfigure()}
  return render
}
