// The checkpoint is only a byte source. Never deserialize pickle, ZIP or user code.
export async function materialize(bytes,hash){
  const {templates,recipes}=await import('./recipes.js?v=2')
  const record=recipes[hash]
  if(!record)throw Error('Chybí ověřený profil.')
  const {template,digest,slots}=record
  const packed=Uint8Array.from(atob(templates[template]),c=>c.charCodeAt(0))
  const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
  const graph=new Uint8Array(await new Response(stream).arrayBuffer())
  for(let i=0;i<slots.length;i+=3){
    const dst=slots[i],src=slots[i+1],n=slots[i+2]
    graph.set(new Uint8Array(bytes,src,n),dst)
  }
  const sum=await crypto.subtle.digest('SHA-256',graph)
  if(Array.from(new Uint8Array(sum),v=>v.toString(16).padStart(2,'0')).join('')!==digest)
    throw Error('Sestavený graf nesouhlasí s profilem. Aktualizuj offline balíček.')
  return graph
}

export async function familyEngine(bytes,spec,accelerator,api){
  const gpu=accelerator==='webgpu',nn=accelerator==='webnn'
  if(gpu&&!navigator.gpu)throw Error('WebGPU není k dispozici.')
  const graph=spec.profile.hvi&&!gpu&&!nn?new Uint8Array(bytes):await materialize(bytes,spec.hash)
  const ort=nn?await import('../ort/ort.all.min.mjs'):gpu?await import('../ort/ort.webgpu.min.mjs'):await import('../ort/ort.wasm.min.mjs')
  ort.env.wasm.numThreads=1
  ort.env.wasm.wasmPaths=new URL('../ort/',self.location.href).href
  const session=await ort.InferenceSession.create(graph,nn?
    {executionProviders:[{name:'webnn',deviceType:'npu'},'wasm']}:gpu?
    {executionProviders:['webgpu'],preferredOutputLocation:'gpu-buffer'}:
    {executionProviders:['wasm']})
  const names=spec.profile.hvi?['input','alpha_s','alpha_i','gamma']:['input']
  if(session.inputNames.join()!==names.join()||session.outputNames.join()!=='output')
    throw Error('Nečekané rozhraní modelu.')
  const constants={}
  for(const name of names.slice(1))constants[name]=new ort.Tensor('float32',Float32Array.of(1),[1])
  let codec,key
  async function run(pixels,w,h,{manual,ranges}){
    const next=JSON.stringify([manual,ranges])
    if(key!==next){
      codec=api.codec(spec,{...ranges,manual})
      key=next
    }
    const input=new ort.Tensor('float32',codec.pack(pixels,w,h),spec.input.shape)
    let output
    try {
      ;({output}=await session.run({input,...constants}))
      if(output.dims.join()!==spec.output.shape.join()||output.type!=='float32')
        throw Error('Výstup neodpovídá profilu.')
      if(gpu&&output.location!=='gpu-buffer')throw Error('Chybí výstup na GPU.')
      codec.unpack(pixels,w,h,await output.getData())
      return {pixels,w,h}
    } finally {output?.dispose();input.dispose()}
  }
  return {run,confirmed:!nn,backend:nn?'ONNX · WebNN požadováno / CPU':gpu?'ONNX · WebGPU':'ONNX · CPU'}
}
