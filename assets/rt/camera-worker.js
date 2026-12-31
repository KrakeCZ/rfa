// Classic worker for the LiteRT Emscripten loader. Images stay in this worker
// and its parent. All runtime code is served from the Pages origin.
let night,onLost
let runner, backend, limit, family, effects, confirmed=true
const note=message=>postMessage({type:'note',message})
const clamp=v=>Math.max(0,Math.min(255,Math.round(v)))
async function zeroEngine(weights) {
  const response=await fetch('../live/preview.wasm')
  if(!response.ok) throw Error('Nepodařilo se načíst výpočetní modul pro Zero-DCE.')
  const {instance:{exports:z}}=await WebAssembly.instantiate(await response.arrayBuffer())
  new Uint8Array(z.memory.buffer,z.model_ptr(),weights.byteLength).set(new Uint8Array(weights))
  z.prepare()
  backend='WASM SIMD'
  return (pixels,w,h,edge)=>{
    const data=new Uint8ClampedArray(z.memory.buffer,z.image_ptr(),w*h*4)
    data.set(pixels)
    if(!z.preview(w,h,edge)) throw Error('Neplatná velikost snímku.')
    pixels.set(data)
    return {pixels,w,h}
  }
}
function matrix(pixels,w,h) {
  for(let i=0;i<pixels.length;i+=4) {
    const y=.213*pixels[i]+.715*pixels[i+1]+.072*pixels[i+2]
    for(let j=i;j<i+3;j++) pixels[j]=1.5*(y+1.3*(pixels[j]-y))-23.75
  }
  return {pixels,w,h}
}
async function compile(bytes,options) {
  const rt=await import('./index.js')
  // LiteRT 2.6 needs the JSPI build for WebNN and partitioned WebGPU.
  // The loader silently picks compat instead if relaxed SIMD is absent.
  const jspi=options.accelerator!=='wasm'&&await rt.supportsFeature('jspi')&&await rt.supportsFeature('relaxedSimd')
  if(options.accelerator==='webnn'&&!jspi)
    throw Error('WebNN v LiteRT vyžaduje JSPI a relaxed SIMD.')
  note('Načítám runtime LiteRT…')
  await rt.loadLiteRt(new URL('./',self.location.href).href,{jspi})
  const gpu=options.accelerator==='webgpu'&&rt.getWebGpuDevice()
  const nn=options.accelerator==='webnn',target=options.target==='gpu'?'gpu':'npu'
  const graphs=[]
  if(nn){
    const {graphDevices}=await import('../live/nn-support.js?v=auto1')
    self.visionGraphReady=graph=>graphs.push(graphDevices(graph))
  }
  let model
  try{
    note('Kompiluji model v LiteRT…')
    model=await rt.loadAndCompile(new Uint8Array(bytes),nn?
      {accelerator:'webnn',webNNOptions:{devicePreference:target}}:{accelerator:gpu?'webgpu':'wasm'})
  }finally{if(nn)delete self.visionGraphReady}
  // A partial graph can have *zero* accelerated ops. Do not rank it
  // as a confirmed device in the automatic selector.
  const active=model.options?.accelerator
  backend='LiteRT · CPU'
  if(active==='webnn'||(gpu&&active==='webgpu')){
    if(gpu&&onLost)gpu.lost?.then(onLost)
    confirmed=model.isFullyAccelerated
    backend='LiteRT · '+(active==='webnn'?'WebNN':'WebGPU')
    if(active==='webnn'&&!confirmed)throw Error('WebNN · Modul nepotvrdil akceleraci.')
    if(active==='webnn'){
      const devices=graphs.every(g=>g.length)?[...new Set(graphs.flat())]:[]
      liteNN={devices,route:target}
    }
    if(!confirmed)backend+=' požadováno / CPU · akcelerace nepotvrzena'
  }
  return {rt,model}
}
function withLiteVideo(run,options,rt,model,spec){
  if(options.live&&options.accelerator==='webgpu'&&model.isFullyAccelerated&&
    model.options?.accelerator==='webgpu'&&spec.c===3&&spec.dtype==='float32'){
    run.video=async(...args)=>{
      const {liteVideo}=await import('./model-video.js?v=video122')
      liteVideo(run,rt,model,spec)
      return run.video(...args)
    }
  }
  return run
}
async function mirEngine(weights,n,api,options) {
  note('Připravuji MIRNet a LiteRT…')
  api.resizeMirnet(weights,n)
  const {rt,model}=await compile(weights,options)
  for(const tensors of [model.getInputDetails(),model.getOutputDetails()]) {
    if(tensors.length!==1 || tensors[0].dtype!=='float32' || Array.from(tensors[0].shape).join()!==[1,n,n,3].join())
      throw Error('Tvar MIRNetu neodpovídá zvolené velikosti.')
  }
  const rgb=new Float32Array(n*n*3)
  const run=async(pixels,w,h,{manual},timing)=>{
    const {inScale=255,inOffset=0,outScale=255,outOffset=0}=manual||{}
    const x=(n-w)>>1,y=(n-h)>>1
    if(x<0||y<0) throw Error('Snímek přesahuje rozlišení MIRNetu.')
    rgb.fill(-inOffset)
    for(let row=0;row<h;row++) {
      let d=((y+row)*n+x)*3, s=row*w*4
      for(let col=0;col<w;col++,s+=4) {
        rgb[d++]=pixels[s]/inScale-inOffset
        rgb[d++]=pixels[s+1]/inScale-inOffset
        rgb[d++]=pixels[s+2]/inScale-inOffset
      }
    }
    let input,output
    try {
      const start=timing?performance.now():0
      input=new rt.Tensor(rgb,[1,n,n,3])
      ;[output]=await model.run(input)
      const values=await output.data()
      if(timing)timing.runtimeMs=performance.now()-start
      for(let row=0;row<h;row++) {
        let s=((y+row)*n+x)*3, d=row*w*4
        for(let col=0;col<w;col++,d+=4) {
          for(let k=0;k<3;k++) {
            const value=values[s++]
            if(!Number.isFinite(value)) throw Error('MIRNet vrátil neplatnou hodnotu.')
            pixels[d+k]=clamp(value*outScale+outOffset)
          }
        }
      }
      return {pixels,w,h}
    } finally {output?.delete();input?.delete()}
  }
  return withLiteVideo(run,options,rt,model,{shape:[1,n,n,3],layout:'NHWC',w:n,h:n,c:3,dtype:'float32'})
}
async function customEngine(file,options) {
  const api=await import('../live/custom.js?v=lite109')
  const {bytes,spec:original}=await api.readCustom(file,options.side)
  const spec=options.side==null||options.side===original.input.w?original:
    (await import('../live/input-size.js?v=lite109')).sized(original,options.side)
  if(spec.hash!==options.hash)throw Error('Soubor se změnil. Vyber ho znovu.')
  if(spec.profile?.edge){
    note('Sestavuji profil · '+spec.profile.name)
    const {familyEngine}=await import('./family.js?v=run115')
    const engine=await familyEngine(bytes,spec,options.accelerator,api,options.threads,options.target,options.capture)
    confirmed=engine.confirmed
    backend=engine.backend
    return engine.run
  }
  let adapter,adapterKey
  note('Načítám LiteRT pro vlastní model…')
  let model,rt
  try {
    ;({rt,model}=await compile(bytes,options))
  } catch(e) {
    if(e.message?.startsWith('WebNN'))throw e
    throw Error('Vlastní model se nepodařilo sestavit. Zkontroluj podporu operací, velikost modelu a volnou paměť.')
  }
  api.matchRuntime(model,spec)
  const run=async(pixels,w,h,{manual,ranges})=>{
    const key=JSON.stringify([manual,ranges])
    if(adapterKey!==key) {
      adapter=api.codec(spec,{...ranges,manual})
      adapterKey=key
    }
    const data=adapter.pack(pixels,w,h)
    let input,outputs
    try {
      input=new rt.Tensor(data,spec.input.shape)
      outputs=await model.run(input)
      if(outputs.length!==1)throw Error('Očekávám jediný výstupní obraz.')
      const values=await outputs[0].data()
      adapter.unpack(pixels,w,h,values)
      return {pixels,w,h}
    } finally {
      outputs?.forEach(t=>t.delete())
      input?.delete()
    }
  }
  if(spec.input.dtype!==spec.output.dtype||spec.input.shape.join()!==spec.output.shape.join())return run
  return withLiteVideo(run,options,rt,model,spec.input)
}
let pageContext=false, liteNN
async function nn(weights,{target,pageNN,power}) {
  if(!pageContext){
    const {nnEngine}=await import('../live/webnn.js?v=rgb')
    const {nnReasons}=await import('../live/nn-support.js?v=auto1')
    try{runner=await nnEngine(weights,onLost,target,power)}
    catch(e){
      // A worker can expose the interface but reject context creation.
      // Never retry access denied by policy on a different global.
      if(pageNN!=='available'||e.message!==nnReasons.context)throw e
      pageContext=true
    }
  }
  if(pageContext){
    const {windowEngine}=await import('../live/nn-window.js?v=rgb')
    runner=await windowEngine(weights,onLost,target,power)
  }
  backend='WebNN'+(pageContext?' · přes stránku':'')
}
async function gpu(weights,half=false) {
  note('Připravuji WebGPU…')
  const {gpuEngine}=await import('../live/webgpu.js?v=run115')
  runner=await gpuEngine(weights,onLost,half)
  backend=!half?'WebGPU':runner.precision.mode==='mixed'?'WebGPU · FP16/32':'WebGPU · návrat FP32'
}
async function init({kind,file,edge,options={}}) {
  effects=await import('../live/effects.js?v=studio2')
  const {nnStatus,nnReasons}=await import('../live/nn-support.js?v=auto1')
  const nnState=nnStatus()
  if(options.accelerator==='webnn'&&nnState!=='available'){
    if(!['absent','partial'].includes(nnState))throw Error(nnReasons[nnState])
    if(!['fast','zero'].includes(kind)||!options.pageNN)throw Error(nnReasons.worker)
    if(options.pageNN!=='available')throw Error(nnReasons[nnState==='partial'?'partial':options.pageNN])
    pageContext=true
  }
  if(options.live)onLost=()=>postMessage({type:'lost'})
  family=kind
  limit=edge
  if(kind==='fast') {
    if(options.accelerator==='webgpu')await gpu()
    else if(options.accelerator==='webnn')await nn(null,options)
    else {runner=matrix;backend='CPU · RGB'}
  } else if(kind==='custom') {
    runner=await customEngine(file,options)
  } else {
    const api=await import('../live/models.js?v=prep1')
    if(!file && kind==='zero') {
      note('Načítám Zero-DCE z knihovny nebo od autorů…')
      try {
        file=await api.downloadZero()
      } catch {throw Error('Model se nepodařilo stáhnout. Vyber soubor z telefonu nebo zkus Fast Retinex.')}
    }
    if(!file) throw Error('Nejdřív vyber soubor s modelem.')
    const {name,bytes}=await api.readWeights(file,note)
    if(name!==kind) throw Error('Soubor neodpovídá zvolenému modelu.')
    // Keep the verified model in parent memory while switching modes.
    postMessage({type:'verified',kind,file})
    if(kind==='zero')note(options.accelerator==='webnn'?'Sestavuji graf Zero-DCE ve WebNN…':'Připravuji Zero-DCE…')
    if(kind==='zero'&&options.accelerator==='webgpu')await gpu(bytes,options.half)
    else if(kind==='zero'&&options.accelerator==='webnn')await nn(bytes,options)
    else runner=kind==='zero'?await zeroEngine(bytes):await mirEngine(bytes,edge,api,options)
  }
  const support={graphCapture:runner.capture,precision:runner.precision,directVideo:!!runner.video,webgpu:!!navigator.gpu?.requestAdapter,webnn:nnState==='available',nnState,pageContext}
  postMessage({type:'ready',backend,confirmed,support})
}
self.onmessage=async({data})=>{
  try {
    if(data.type==='init'){
      if(data.ack)postMessage({type:'started'})
      return await init(data)
    }
    const {rgba,w,h,edge,number}=data
    if(data.videoFrame){
      let bitmap
      try{
        const start=performance.now()
        if(!runner.video||!(w>0&&h>0&&w<=1024&&h<=1024))throw Error('video')
        bitmap=await runner.video(data.videoFrame,w,h,data.mirror,data.crop)
        postMessage({type:'frame',number,w,h,bitmap,capture:runner.capture,ms:performance.now()-start},[bitmap])
      }catch(e){
        console.warn('VideoFrame',e.name,String(e.message).slice(0,250))
        bitmap?.close()
        try{await runner?.closeVideo?.()}catch{}
        postMessage({type:'videoFallback'})
      }finally{data.videoFrame.close()}
      return
    }
    const max=family==='custom'?1024:640
    if(!runner||w<1||h<1||w>max||h>max||rgba.length!==w*h*4||
       (family==='mir' && edge!==limit)) throw Error('Neplatný vstup kamery.')
    // The drawing is copied OUTSIDE the timer so every run gets identical
    // unprocessed pixels. No extra copies or warm-ups on the live path.
    const options=family==='zero'?edge:data.tuning
    const samples=[]
    const mirTimings=data.benchmark&&family==='mir'?[]:undefined
    const preStart=performance.now()
    let tracking
    if(data.night&&!data.benchmark){
      night??=(await import('../live/night.js?v=1')).nightFilter()
      tracking=night(rgba,w,h,data.night)
    }else night=null
    let result,ms,firstMs
    for(let i=0;i<=(data.benchmark?5:0);i++) {
      if(i)postMessage({type:'progress',sample:i})
      const input=data.benchmark?rgba.slice():rgba
      const start=tracking?preStart:performance.now()
      const source=effects.beforeModel(input,data.tuning)
      const timing=mirTimings&&i?{}:undefined
      result=await runner(input,w,h,options,timing)
      effects.afterModel(result.pixels,source,data.tuning)
      ms=performance.now()-start
      if(timing)mirTimings.push({...timing,otherMs:Math.max(0,ms-timing.runtimeMs)})
      if(i===0)firstMs=ms
      else samples.push(ms)
    }
    if(liteNN)Object.assign(result,liteNN)
    if(result.devices){
      const names=result.devices.map(d=>d.toUpperCase()).join(' + ')
      result.backend=backend+' · '+(names||'zařízení nezjištěno')
    }
    postMessage({type:'frame',...result,number,ms,firstMs,samples,mirTimings,tracking},[result.pixels.buffer])
  } catch(e) {
    const error=e.name==='CompileError' ? 'Tento prohlížeč nepodporuje potřebné WebAssembly. Vyzkoušej Fast Retinex.' :
      /(fetch|module|wasm|memory|litert|script|abort)/i.test(String(e)) ? 'Modul se nepodařilo spustit. Zkus menší rozlišení, aktuální prohlížeč nebo Fast Retinex.' : e.message
    postMessage({type:'error',error})
  }
}
