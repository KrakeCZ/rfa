// Six Cosmic Clarity graphs and a separate pinned Real-ESRGAN conversion.
// No external data or user-provided graph is executed before the hash check.
let session,ort,codec,effects,title,usingGpu
let shape,outCodec,upscale
async function setup(file,accelerator,sr) {
  const gpu=accelerator==='webgpu',nn=accelerator==='webnn'
  upscale=sr
  shape=sr?[1,3,128,128]:[1,3,256,256]
  if(!file||file.size>20*1024*1024)throw Error('Vyber ONNX z tabulky Cosmic Clarity do 20 MiB.')
  const bytes=await file.arrayBuffer()
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  const hash=Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')
  const {checkONNX}=await import('./known.js?v=1')
  title=checkONNX(hash,sr)
  if(sr) {
    // This exact x4v3 conversion reuses the input dim_param names for
    // output H/W. ORT's NHWC planner then reuses a 128² buffer for 512².
    // Rename only the two output symbols, retaining protobuf field lengths.
    // file.arrayBuffer() is private to this worker. No weights are changed.
    if(gpu||nn){
      const suffix='\x0a\x08\x12\x06height\x0a\x07\x12\x05width\x42\x02\x10\x0e'
      const tail=new Uint8Array(bytes,bytes.byteLength-suffix.length)
      if(String.fromCharCode(...tail)!==suffix)throw Error('Nečekaný popis rozměrů Real-ESRGAN.')
      tail.set(new TextEncoder().encode(suffix.replace('height','out_h4').replace('width','outw4')))
    }
  }
  postMessage({type:'note',message:'Ověřeno · '+title+' · spouštím ONNX Runtime…'})
  const api=await import('../live/custom.js?v=studio1')
  effects=await import('../live/effects.js?v=studio2')
  if(gpu&&!navigator.gpu)throw Error('WebGPU není k dispozici.')
  if(nn&&(!navigator.ml?.createContext||typeof self.MLGraphBuilder!=='function'))throw Error('WebNN není dostupné.')
  ort=nn?await import('../ort/ort.all.min.mjs'):gpu?await import('../ort/ort.webgpu.min.mjs'):await import('../ort/ort.wasm.min.mjs')
  ort.env.wasm.numThreads=1
  ort.env.wasm.wasmPaths=new URL('../ort/',self.location.href).href
  session=await ort.InferenceSession.create(bytes,nn?
    {executionProviders:[{name:'webnn',deviceType:'npu'},'wasm']}:gpu?
    {executionProviders:['webgpu'],preferredOutputLocation:'gpu-buffer'}:
    {executionProviders:['wasm']})
  usingGpu=gpu
  const image=api.imageSpec(shape,'float32')
  codec=api.codec({input:image,output:image},{inRange:'unit',outRange:'unit',order:'rgb'})
  if(sr){
    const out=api.imageSpec([1,3,512,512],'float32')
    outCodec=api.codec({input:out,output:out},{inRange:'unit',outRange:'unit',order:'rgb'})
  }
  postMessage({type:'ready',confirmed:!nn,backend:nn?'ONNX · WebNN požadováno / CPU':gpu?'ONNX · WebGPU':'ONNX · CPU',title})
}
self.onmessage=async({data})=>{
  try {
    if(data.type==='init')return await setup(data.file,data.options?.accelerator,data.kind==='sr')
    let {rgba,w,h,tuning}=data
    const start=performance.now()
    const source=effects.beforeModel(rgba,tuning)
    const input=new ort.Tensor('float32',codec.pack(rgba,w,h),shape)
    let output
    try {
      ;({output}=await session.run({input}))
      if(output.dims.join()!==(upscale?'1,3,512,512':shape.join()))throw Error('Nečekaný rozměr ONNX.')
      if(usingGpu&&output.location!=='gpu-buffer')throw Error('Chybí výstup na GPU.')
      if(upscale) {
        w=h=512
        rgba=new Uint8ClampedArray(w*h*4).fill(255)
        outCodec.unpack(rgba,w,h,await output.getData())
      } else codec.unpack(rgba,w,h,await output.getData())
    } finally {output?.dispose();input.dispose()}
    effects.afterModel(rgba,source,tuning)
    postMessage({type:'frame',pixels:rgba,w,h,ms:performance.now()-start},[rgba.buffer])
  } catch(e) {
    postMessage({type:'error',retry:!!title,error:title&&!/^Web(NN|GPU) není/.test(e.message)?'ONNX se nespustil. Zkus aktuální prohlížeč s WASM SIMD nebo jiný model.':e.message})
  }
}
