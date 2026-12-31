import {sides} from '../live/input-size.js?v=lite109'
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

// Only called on a fresh, digest-checked graph. These opset 17 exports
// end with two float32 NCHW ValueInfo records and the opset import.
// Match the entire suffix before changing the four two-byte varints.
export function setGraphSize(graph,profile,n){
  if(n===profile.edge)return
  if(!sides(profile).includes(n))throw Error('Nepodporovaný rozměr grafu.')
  if(profile.hvi)return // Both HVI exports have symbolic spatial dimensions.
  function suffix(side){
    const dim=[10,3,8,128|(side&127),side>>7]
    const tensor=[18,24,10,22,8,1,18,18,10,2,8,1,10,2,8,3,...dim,...dim]
    const ascii=name=>Array.from(name,c=>c.charCodeAt(0))
    return [90,33,10,5,...ascii('input'),...tensor,
      98,34,10,6,...ascii('output'),...tensor,...(profile.retinex?[66,4,10,0,16,17]:[66,2,16,17])]
  }
  const expected=suffix(profile.edge),offset=graph.length-expected.length
  if(!expected.every((byte,i)=>graph[offset+i]===byte))throw Error('Graf nemá očekávaný tvar vstupu a výstupu.')
  if(profile.sizes==='former'){
    // Scalar INT64 Constant.raw_data feeding Unsqueeze -> Concat -> Reshape
    // in the pinned LOL-v1 recipe. Never rewrite weights or channel counts.
    const spatial={
      128:[2993,3353,269094,269274],
      16384:[3713,10419,13032,15648,18519,269634,273295,275911,278537],
      64:[46285,46465,88057,88237,196366,196546,232056,232236],
      4096:[46825,53528,56172,58819,61721,88597,92245,94880,97525,196906,200561,203208,205865,232596,236253,238900,241557],
      32:[124877,125041,162658,162822],
      1024:[125369,131424,133836,136251,138897,163150,166457,168860,171273]
    }
    const view=new DataView(graph.buffer,graph.byteOffset,graph.byteLength)
    for(const [value,positions] of Object.entries(spatial)){
      if(graph.length!==6736603||positions.some(i=>view.getUint32(i,true)!==+value||view.getUint32(i+4,true)))
        throw Error('Nečekaný tvar mezivýsledků Retinexformeru.')
    }
    for(const [value,positions] of Object.entries(spatial)){
      const resized=value*(n/128)**(value>=1024?2:1)
      for(const i of positions)view.setUint32(i,resized,true)
    }
  }
  graph.set(suffix(n),offset)
}

export async function familyEngine(bytes,spec,accelerator,api,threads,target,capture=false){
  const gpu=accelerator==='webgpu',nn=accelerator==='webnn'
  if(gpu&&!navigator.gpu)throw Error('WebGPU není k dispozici.')
  const graph=spec.profile.retinex||(spec.profile.hvi&&!gpu&&!nn)?new Uint8Array(bytes):await materialize(bytes,spec.hash)
  setGraphSize(graph,spec.profile,spec.input.w)
  const {openGraph}=await import('./onnx.js?v=auto1')
  const {ort,session,backend,verify}=await openGraph(graph,accelerator,threads,target)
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
      verify(output)
      codec.unpack(pixels,w,h,await output.getData())
      return {pixels,w,h}
    } finally {output?.dispose();input.dispose()}
  }
  if(gpu&&!spec.profile.hvi&&/^MobileIE|^Multinex/.test(spec.profile.name)){
    const attach=async()=>{
      const {ortVideo}=await import('./model-video.js?v=video122')
      ortVideo(run,ort,session,spec.input,capture?graph:null)
    }
    if(capture){
      await attach()
      await run.prepareVideo()
    }else run.video=async(...args)=>{
      await attach()
      return run.video(...args)
    }
  }
  return {run,confirmed:!nn,backend}
}
