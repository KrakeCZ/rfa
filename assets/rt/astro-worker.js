// Six Cosmic Clarity graphs and pinned super-resolution models.
// No external data or user-provided graph is executed before the hash check.
let session,ort,codec,effects,title,verify
let shape,outCodec,upscale,side
// Only called after checking the entire Qualcomm v0.70.0 ZIP digest.
// Read exactly its two DEFLATE streams, never filenames from the archive.
async function quickSR(bytes){
  async function extract(start,length,size){
    const stream=new Blob([new Uint8Array(bytes,start,length)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    const data=new Uint8Array(await new Response(stream).arrayBuffer())
    if(data.length!==size)throw Error('Chybná velikost dat QuickSRNet.')
    return data
  }
  return {model:await extract(125461,3196,21632),
    externalData:[{path:'quicksrnetsmall.data',data:await extract(799,124564,132480)}]}
}
async function setup(file,accelerator,sr,threads,target) {
  const gpu=accelerator==='webgpu',nn=accelerator==='webnn'
  upscale=sr
  if(!file||file.size>(sr?128:20)*1024*1024)throw Error('Soubor modelu chybí nebo je příliš velký.')
  const bytes=await file.arrayBuffer()
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  const hash=Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')
  const {checkONNX,srModels,SR}=await import('./known.js?v=bulk117')
  title=checkONNX(hash,sr)
  const spec=sr&&srModels.find(m=>m.hash===hash)
  const edge=sr?(spec.edge??128):256
  shape=[1,3,edge,edge]
  side=sr?edge*spec.scale:256
  const bundle=spec?.archive?await quickSR(bytes):{model:bytes}
  if(sr&&hash===SR) {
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
  const api=await import('../live/custom.js?v=lite109')
  effects=await import('../live/effects.js?v=studio2')
  const {openGraph}=await import('./onnx.js?v=sr116')
  const graph=await openGraph(bundle.model,accelerator,threads,target,false,bundle.externalData)
  ;({ort,session,verify}=graph)
  const image=api.imageSpec(shape,'float32')
  codec=api.codec({input:image,output:image},{inRange:'unit',outRange:'unit',order:'rgb'})
  if(sr){
    const out=api.imageSpec([1,3,side,side],'float32')
    outCodec=api.codec({input:out,output:out},{inRange:'unit',outRange:'unit',order:'rgb'})
  }
  postMessage({type:'ready',confirmed:!nn,backend:graph.backend,title})
}
self.onmessage=async({data})=>{
  try {
    if(data.type==='init')return await setup(data.file,data.options?.accelerator,data.kind==='sr',data.options?.threads,data.options?.target)
    let {rgba,w,h,tuning}=data
    const start=performance.now()
    const source=effects.beforeModel(rgba,tuning)
    const input=new ort.Tensor('float32',codec.pack(rgba,w,h),shape)
    let output
    try {
      output=(await session.run({[session.inputNames[0]]:input}))[session.outputNames[0]]
      if(output.dims.join()!==[1,3,side,side].join())throw Error('Nečekaný rozměr ONNX.')
      verify(output)
      if(upscale) {
        w=h=side
        rgba=new Uint8ClampedArray(w*h*4).fill(255)
        outCodec.unpack(rgba,w,h,await output.getData())
      } else codec.unpack(rgba,w,h,await output.getData())
    } finally {output?.dispose();input.dispose()}
    effects.afterModel(rgba,source,tuning)
    postMessage({type:'frame',pixels:rgba,w,h,ms:performance.now()-start},[rgba.buffer])
  } catch(e) {
    postMessage({type:'error',retry:!!title,error:title&&!/^(Web(NN|GPU) není|Modul nepotvrdil)/.test(e.message)?'ONNX se nespustil. Zkus aktuální prohlížeč s WASM SIMD nebo jiný model.':e.message})
  }
}
