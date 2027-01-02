// Fixed local checkpoints only. Never unpack a Python archive or interpret its code.
export async function recipe(family){
  switch(family){
    case 'realbasicvsr':return import('./realbasicvsr-recipe.js')
    case 'two-shots':return import('./two-shots-recipe.js')
    case 'glow-fm':return import('./glow-fm-recipe.js')
    case 'brve':return import('./brve-recipe.js?v=brve96')
    case 'fastllve':return import('./fastllve-recipe.js')
    default:throw Error('Neznámá rodina modelu.')
  }
}
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
  b=>b.toString(16).padStart(2,'0')).join('')

export async function materializeSequence(family,file){
  const {weights,graph}=await recipe(family)
  if(!Object.values(weights).some(v=>v.family===family&&v.size===file.size))
    throw Error(family==='glow-fm'?'Označ současně GLOW-FM-S (.ckpt) a TAESD3 (.safetensors).':'Vyber původní váhy pro zvolenou rodinu. Vlastní ONNX vyžaduje profil JSON.')
  const source=await file.arrayBuffer()
  const record=weights[await sha(source)]
  if(!record||record.family!==family)throw Error('SHA-256 vah nesouhlasí s vybraným modelem.')
  const compressed=Uint8Array.from(atob(graph),c=>c.charCodeAt(0))
  const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))
  const template=new Uint8Array(await new Response(stream).arrayBuffer())
  const bytes=new Uint8Array(record.length)
  let pos=0,cursor=0
  for(let i=0;i<record.slots.length;i+=3){
    const dst=record.slots[i],src=record.slots[i+1],size=record.slots[i+2]
    bytes.set(template.subarray(cursor,cursor+dst-pos),pos)
    cursor+=dst-pos
    bytes.set(new Uint8Array(source,src,size),dst)
    pos=dst+size
  }
  bytes.set(template.subarray(cursor),pos)
  if(await sha(bytes)!==record.digest)throw Error('Graf neodpovídá kontrolnímu otisku.')
  return {bytes,name:record.name}
}

// An evenly spaced grid avoids a tiny final strip. Border pixels repeat
// inside a partial tile. The same coordinates apply to every frame.
export function starts(length,edge=128){
  const span=Math.max(0,length-edge),steps=Math.ceil(span/(edge-32))
  return Array.from({length:steps+1},(_,i)=>steps?Math.round(i*span/steps):0)
}

export async function blendFrames({data,shape,sensors,images},predict,report,{edge=128,scale=1,ratio=1,lrid=false,writeRows,scratch={}}={}){
  const [,count,h,w,c]=shape
  const xs=starts(w,edge),ys=starts(h,edge)
  // Only video consumes completed rows immediately. Still images retain
  // their full float output for the caller's raw download.
  const side=edge*scale,W=w*scale,H=h*scale
  const rows=writeRows?Math.min(side,H):H
  function buffer(key,length){
    if(scratch[key]?.length!==length)scratch[key]=new Float32Array(length)
    else if(key!=='tile')scratch[key].fill(0)
    return scratch[key]
  }
  const sums=buffer('sums',rows*W*c),weights=buffer('weights',rows*W)
  const tile=buffer('tile',count*edge*edge*c)
  const ramp=Array.from({length:side},(_,i)=>Math.min(i+1,side-i,32*scale)/(32*scale))
  let done=0
  async function addTile(x,y){
    let dst=0
    for(let t=0;t<count;t++){
      // BRVE pads a single photo and clip boundaries with identical sensor objects.
      if(t&&sensors?.[t]&&sensors[t]===sensors[t-1]){
        const plane=edge*edge*c
        tile.copyWithin(dst,dst-plane,dst)
        dst+=plane
        continue
      }
      for(let row=0;row<edge;row++){
        const start=((t*h+Math.min(y+row,h-1))*w+x)*c
        const n=Math.min(edge,w-x)*c
        if(sensors?.length){
          const raw=sensors[t],v=2*Math.min(y+row,h-1)
          for(let j=0;j<n;j++){
            const k=j%4,u=2*(x+(j>>2))
            const black=raw.blackAt?raw.blackAt(u+(k&1),v+(k>>1)):Array.isArray(raw.black)?raw.black[k]:raw.black
            const sample=raw.at(u+(k&1),v+(k>>1))
            const value=(sample-black)/(raw.white-(raw.maxBlack??black))*ratio
            tile[dst+j]=lrid?value:Math.min(1,Math.max(0,value))
          }
        }else{
          const pixels=images?images[t]:data
          const base=images?start-t*h*w*c:start
          for(let j=0;j<n;j++)tile[dst+j]=pixels[base+j]/255
        }
        for(let j=n;j<edge*c;j++)tile[dst+j]=tile[dst+j-c]
        dst+=edge*c
      }
    }
    const result=await predict(tile,[1,count,edge,edge,c])
    if(!(result instanceof Float32Array)||result.length!==side*side*c||!result.every(Number.isFinite))
      throw Error('Chybná dlaždice modelu.')
    x*=scale;y*=scale
    for(let j=0;j<side&&y+j<H;j++)for(let i=0;i<side&&x+i<W;i++){
      const p=((writeRows?0:y)+j)*W+x+i,weight=ramp[j]*ramp[i]
      weights[p]+=weight
      for(let k=0;k<c;k++)sums[p*c+k]+=result[(j*side+i)*c+k]*weight
    }
    report(++done+' / '+xs.length*ys.length,done/(xs.length*ys.length))
  }
  function normalize(pixels){
    const values=sums.subarray(0,pixels*c)
    for(let p=0;p<pixels;p++)for(let k=0;k<c;k++)values[p*c+k]/=weights[p]
    if(!values.every(Number.isFinite))throw Error('Neplatné sloučení dlaždic.')
    return values
  }
  for(const [index,y] of ys.entries()){
    if(sensors)for(const sensor of new Set(sensors)){
      if(sensor.load)await sensor.load(2*y,2*Math.min(edge,h-y))
    }
    for(const x of xs)await addTile(x,y)
    if(!writeRows)continue
    // Nothing below the next origin can contribute to these rows.
    const pixels=((ys[index+1]??h)-y)*scale*W
    await writeRows(normalize(pixels),y*scale)
    for(const [array,n] of [[sums,pixels*c],[weights,pixels]]){
      array.copyWithin(0,n)
      array.fill(0,array.length-n)
    }
  }
  if(!writeRows)return normalize(H*W)
}

export function previewRaw(raw,rgb=new Float32Array(raw.length/4*3)){
  const gamma=v=>Math.pow(Math.max(0,Math.min(1,v)),1/2.2)
  for(let i=0,j=0;i<raw.length;i+=4){
    rgb[j++]=gamma(raw[i])
    rgb[j++]=gamma((raw[i+1]+raw[i+2])/2)
    rgb[j++]=gamma(raw[i+3])
  }
  return rgb
}

// Reuse spans from the verified full model. Neither split contains
// independent model weights or accepts a user-supplied graph.
export async function assembleBrve(bytes,{parts,digest}){
  // Spans are views into the verified model. Copy straight to the
  // destination so the browser need not snapshot a second model in a Blob.
  const spans=parts.map(p=>typeof p==='string'?
    Uint8Array.from(atob(p),c=>c.charCodeAt(0)):bytes.subarray(...p))
  const result=new Uint8Array(spans.reduce((size,part)=>size+part.byteLength,0))
  let pos=0
  for(const part of spans){
    result.set(part,pos)
    pos+=part.byteLength
  }
  if(await sha(result)!==digest)throw Error('Nesouhlasí otisk části BRVE.')
  return result
}

export async function splitBrve(bytes,decoder=false){
  const {default:recipes}=await import('./brve-split.js?v=fusion124')
  const last=decoder===true||decoder==='last-checked'
  const verifyEvery=decoder==='deep'||decoder==='base-checked'||decoder==='last-checked'
  const recipe=decoder==='fusion'?recipes.fusion:decoder==='deep'?recipes.deep:last?recipes.decoder:recipes.base
  return {verifyEvery,channels:decoder==='deep'?64:last?52:28,trunk:await assembleBrve(bytes,verifyEvery?recipe.checked:recipe.trunk),head:await assembleBrve(bytes,recipe.head)}
}

// Compare the actual export split against the unmodified model. The two
// executions share no intermediate outputs. Only the diagnostic uses both.
export async function probeFusion(bytes,split,report=()=>{},create){
  create??=(await import('./checked-graph.js?v=p142')).checkedGraph
  const dims=[1,3,128,128,4],out=[1,128,128,4]
  let seed=3
  const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const samples=[i=>(i%199)/1000,()=>noise()*.02,()=>.01,noise,i=>i%2]
  const refs=[]
  const cpu=await create(bytes,false)
  try{
    for(const fn of samples){
      report('CPU · '+(refs.length+1)+' / '+samples.length)
      const input=Float32Array.from({length:196608},(_,i)=>fn(i))
      const raw=await cpu.run('frames','result',input.slice(),dims,out)
      refs.push({input,raw})
    }
  }finally{await cpu.close()}
  const gpu=await create(bytes,true,false,undefined,split,false,false)
  const quality={checked:0,replaced:0,maxError:0}
  try{
    for(const {input,raw} of refs){
      report('WebGPU · '+(quality.checked+1)+' / '+samples.length)
      const result=await gpu.run('frames','result',input,dims,out)
      if(result.length!==65536||raw.length!==65536)throw Error('Chybná velikost RAW.')
      let delta=0
      for(let i=0;i<raw.length;i++)delta=Math.max(delta,Math.abs(raw[i]-result[i]))
      if(!Number.isFinite(delta))throw Error('Neplatné hodnoty RAW.')
      quality.checked++
      quality.maxError=Math.max(quality.maxError,delta)
      if(delta>1/255)throw Error('BRVE · vzorek '+quality.checked+' překročil 1/255 ('+delta.toPrecision(4)+'). Použij CPU.')
    }
    return quality
  }finally{await gpu.close()}
}

export async function probeTemporal(family,file,count,decoder,report){
  const {bytes}=await materializeSequence(family,file)
  const {checkedGraph}=await import('./checked-graph.js?v=p142')
  const vsr=family==='realbasicvsr',glow=family==='glow-fm',edge=vsr?64:glow?256:128
  if(vsr)count=3
  const c=family==='brve'||family==='two-shots'?4:3
  if(family==='brve'&&decoder==='sparse'){
    const {sparseProbe}=await import('./brve-sparse.js?v=compact133')
    return sparseProbe(bytes,report)
  }
  if(family==='brve'&&decoder==='independent'){
    const {independentBrve}=await import('./brve-pipeline.js?v=brve124')
    return independentBrve(bytes,report)
  }
  const full=family==='brve'&&['full','local'].includes(decoder)
  const split=!full&&family==='brve'?await splitBrve(bytes,decoder):null
  if(split&&decoder==='fusion')return probeFusion(bytes,split,report,checkedGraph)
  const graph=full?(await import('./brve-pipeline.js?v=local129')).stagedBrve(bytes,undefined,undefined,decoder==='local'):
    await checkedGraph(bytes,true,glow,undefined,split,family==='fastllve')
  try{
    const data=Float32Array.from({length:count*edge*edge*c},(_,i)=>(i%199)/1000)
    await graph.run('frames','result',data,vsr?[3,64,64,3]:[1,count,edge,edge,c],vsr?[1,256,256,3]:[1,edge,edge,c],report)
    return graph.quality
  }finally{await graph.close()}
}

export async function openTemporal(family,file,ratio=1,gpu=false,decoder=false,threads=1){
  const shots=family==='two-shots',glow=family==='glow-fm'
  const raw=family==='brve'||shots
  const vsr=family==='realbasicvsr',edge=vsr?64:glow?256:128
  const {bytes,name}=await materializeSequence(family,file)
  const lrid=name==='lrid_net_final'
  const max=lrid?16:300
  if(shots&&(!Number.isFinite(ratio)||ratio<1||ratio>max))throw Error('Pro tento model nastav poměr expozic od 1 do '+max+'.')
  if(typeof decoder!=='boolean'&&!(gpu&&family==='brve'&&decoder==='fusion'))throw Error('Kontrolní graf patří do diagnostiky.')
  const {exportGraph}=await import('./checked-graph.js?v=p142')
  // ORT fusion can remove a required Cast in the GLOW mapping block.
  const split=gpu&&family==='brve'?await splitBrve(bytes,decoder):null
  const graph=await exportGraph(bytes,gpu,glow,undefined,split,family==='fastllve',threads)
  const scratch={}
  async function render(packed,report,writeRows){
    const [,,h,w,c]=packed.shape
    const values=await blendFrames(packed,(tile,dims)=>
      graph.runTile('frames','result',tile,vsr?[3,64,64,3]:dims,vsr?[1,256,256,3]:[1,edge,edge,c]),report,{edge,scale:vsr?4:1,ratio:shots?ratio:1,lrid,writeRows,scratch:writeRows?scratch:undefined})
    return {quality:graph.quality,name:vsr?name:shots?(lrid?'two-shots-lrid-rggb':'two-shots-sid-eld-rggb'):glow?'glow-fm-s-generative':raw?'brve-llrvd-rggb':'fastllve-'+name,shape:vsr?[1,h*4,w*4,c]:[1,h,w,c],values,raw}
  }
  return {render,quality:graph.quality,close:graph.close}
}

export async function runTemporal(family,file,packed,report,ratio=1,gpu=false,decoder=false){
  const graph=await openTemporal(family,file,ratio,gpu,decoder)
  try{return await graph.render(packed,report)}
  finally{await graph.close()}
}
