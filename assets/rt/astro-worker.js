// Six Cosmic Clarity graphs and a separate pinned Real-ESRGAN conversion.
// No external data or user-provided graph is executed before the hash check.
const names=new Map([
 ['d9c3ab0ee808cbbe576aa3ea4c806b1e3117e47d807603bf03c0bb2f849667a6','DarkStar'],
 ['c9e743b2df74a7be82336650233f903abb6a47e3a8d478668893f8e912b28a46','Denoise'],
 ['21691f14cfa59fea9bd0c6c912830cc70e25cd410f3fb07660c4aab2fd6817a0','Nonstellar R2'],
 ['27729fb769300849a858a169db767bacfe5a884f20e1ffdd5db7c69e750b0f5a','Stellar'],
 ['710af1d2c85cc28f893a30e2b7da4d8ce97a7645580f9ef7bae44be21ec06df7','Satellite Removal'],
 ['ef7a152f50e688f1b71faf99f73dc212089ff1dd6ad48cb59be67297f276a7ce','SuperRes']
])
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
  if(hash==='57c42837ad47a4d19edc50f3c5a2012c8c583ecccf29d3df5c4ecf8e88237c20')
    throw Error('Detektor stopy vrací jen skóre. Vyber obrazový model z tabulky.')
  title=names.get(hash)
  if(sr) {
    if(hash!=='09b757accd747d7e423c1d352b3e8f23e77cc5742d04bae958d4eb8082b76fa4')
      throw Error('Vyber přesný převod Real-ESRGAN x4v3 z odkazu.')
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
    title='Real-ESRGAN ×4'
  }
  if(!title)throw Error('Neznámý otisk ONNX. Použij některý ze šesti uvedených obrazových modelů.')
  postMessage({type:'note',message:'Ověřeno · '+title+' · spouštím ONNX Runtime…'})
  const api=await import('../live/custom.js?v=studio1')
  effects=await import('../live/effects.js?v=studio1')
  if(gpu&&!navigator.gpu)throw Error('WebGPU není k dispozici.')
  if(nn&&!navigator.ml?.createContext)throw Error('WebNN není dostupné.')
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
  postMessage({type:'ready',backend:nn?'ONNX · WebNN požadováno / CPU':gpu?'ONNX · WebGPU':'ONNX · CPU',title})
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
    postMessage({type:'error',retry:!!title,error:title?'ONNX se nespustil. Zkus aktuální prohlížeč s WASM SIMD nebo jiný model.':e.message})
  }
}
