import recipe from './brve-clip-recipe.js'
import {assembleBrve} from './temporal.js?v=brve124'
import {openGraph} from './onnx.js?v=check95'

const [raw,features,initial,shifted]=recipe.names
const pixels=128*128,plane=pixels*4,width=pixels*24
const dims={frames:[1,3,128,128,4],[raw]:[1,3,4,128,128],[features]:[3,24,128,128],
  [initial]:[1,3,24,128,128],[shifted]:[1,3,24,128,128]}

async function run(runtime,inputs,outputs){
  const feeds={},values={}
  let result
  try{
    for(const name of runtime.session.inputNames)
      feeds[name]=new runtime.ort.Tensor('float32',inputs[name],dims[name])
    result=await runtime.session.run(feeds)
    for(const [i,name] of runtime.session.outputNames.entries()){
      const tensor=result[name],key=outputs[i]
      if(tensor.type!=='float32'||tensor.dims.join()!==dims[key].join())throw Error('Chybný tvar BRVE.')
      const data=await tensor.getData()
      if(!data.every(Number.isFinite))throw Error('Neplatná hodnota BRVE.')
      values[key]=data.slice()
    }
    return values
  }finally{
    for(const t of [...Object.values(feeds),...Object.values(result??{})])t.dispose()
  }
}

export async function openClip(bytes){
  const sessions={}
  async function close(){
    await Promise.all(Object.values(sessions).map(r=>r.session.release()))
  }
  try{
    for(const key of ['encode','step','decode'])
      sessions[key]=await openGraph(await assembleBrve(bytes,recipe[key]),'wasm',1)
  }catch(error){await close();throw error}
  async function process(frames,progress=()=>{}){
    return recurrent(frames,async data=>run(sessions.encode,{frames:data},[raw,features,initial]),
      async data=>(await run(sessions.step,{[initial]:data},[shifted]))[shifted],
      async batch=>(await run(sessions.decode,batch,[raw]))[raw],progress)
  }
  return {process,close}
}

// Keep at most two encoder batches. Each shift finalizes the oldest
// frame and carries the two remaining feature maps into the next step.
export async function recurrent(frames,encode,step,decode,progress=()=>{}){
  const n=frames.length
  if(n<3||n>50||frames.some(x=>!(x instanceof Float32Array)||x.length!==plane))
    throw Error('BRVE potřebuje 3 až 50 dlaždic RAW.')
  const state=new Float32Array(3*width),pending=[],out=[]
  let index=0
  async function emit(value){
    const batch=pending[0],slot=index%3
    batch[shifted].set(value,slot*width)
    index++
    if(slot!==2&&index!==n)return
    const values=await decode(batch)
    for(let i=0;i<=slot;i++){
      const frame=new Float32Array(plane)
      for(let j=0;j<pixels;j++)for(let c=0;c<4;c++)
        frame[j*4+c]=values[i*plane+c*pixels+j]
      out.push(frame)
    }
    pending.shift()
  }
  for(let start=0;start<n;start+=3){
    const input=new Float32Array(3*plane)
    for(let i=0;i<3;i++)input.set(frames[Math.min(start+i,n-1)],i*plane)
    const batch=await encode(input)
    batch[shifted]=new Float32Array(3*width)
    pending.push(batch)
    for(let i=0;i<3&&start+i<n;i++){
      const j=start+i
      state.set(batch[initial].subarray(i*width,(i+1)*width),Math.min(2,j)*width)
      if(j<2)continue
      const next=await step(state)
      await emit(next.subarray(0,width))
      state.set(next.subarray(width))
      progress(j-1,n-2)
    }
  }
  await emit(state.subarray(0,width))
  await emit(state.subarray(width,2*width))
  return out
}

// Use one Bayer-aligned centre tile per DNG and release the file before
// loading the next. Small images repeat the edge of the packed RAW plane.
export function centreTile(sensor){
  const w=sensor.w/2,h=sensor.h/2
  const x0=Math.max(0,Math.floor((w-128)/2)),y0=Math.max(0,Math.floor((h-128)/2))
  const data=new Float32Array(plane)
  for(let i=0;i<plane;i++){
    const x=2*Math.min(w-1,x0+((i>>2)%128))+(i&1)
    const y=2*Math.min(h-1,y0+(i>>9))+((i>>1)&1)
    const black=sensor.blackAt?sensor.blackAt(x,y):Array.isArray(sensor.black)?sensor.black[i%4]:sensor.black
    const level=(sensor.at(x,y)-black)/(sensor.white-(sensor.maxBlack??black))
    if(!Number.isFinite(level))throw Error('Chybná kalibrace RAW.')
    data[i]=Math.min(1,Math.max(0,level))
  }
  return data
}

export async function probeClip(file,files,count,progress){
  if(![3,5,7,10,25,50].includes(count))throw Error('Neplatná délka testu BRVE.')
  if(files.length&&files.length<count)throw Error('Vyber alespoň '+count+' DNG nebo JPEG, případně zruš výběr pro syntetický test.')
  const {materializeSequence}=await import('./temporal.js?v=brve124')
  const {bytes}=await materializeSequence('brve',file)
  const frames=[]
  let source='syntetický vstup'
  if(files.length){
    const {negatives,isJpegSeries}=await import('./sequence-video.js?v=series128')
    source=isJpegSeries(files)?'JPEG experiment':'DNG'
    for await(const {raw:sensor} of negatives(files,25,true)){
      frames.push(centreTile(sensor))
      progress(source+' '+frames.length+' / '+count)
      if(frames.length===count)break
    }
  }else{
    let seed=42
    for(let i=0;i<count;i++)frames.push(Float32Array.from({length:plane},
      ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*.02))
  }
  progress('Připravuji tři části BRVE na CPU…')
  const graph=await openClip(bytes)
  try{
    const start=performance.now()
    const result=await graph.process(frames,(i,n)=>progress('Časový krok '+i+' / '+n))
    const ms=performance.now()-start
    if(result.length!==count||!result.every(x=>x.length===plane&&x.every(Number.isFinite))||!(ms>0))
      throw Error('Neúplný test BRVE.')
    return {count,ms,source}
  }finally{await graph.close()}
}
