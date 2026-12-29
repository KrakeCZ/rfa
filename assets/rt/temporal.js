// Fixed local checkpoints only. Never unpack a Python archive or interpret its code.
const edge=128
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
  b=>b.toString(16).padStart(2,'0')).join('')

export async function materializeSequence(family,file){
  const {weights,graph}=family==='brve'?await import('./brve-recipe.js'):await import('./fastllve-recipe.js')
  if(!Object.values(weights).some(v=>v.family===family&&v.size===file.size))
    throw Error('Vyber původní váhy .pth pro zvolenou rodinu. Vlastní ONNX vyžaduje profil JSON.')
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
export function starts(length){
  const span=Math.max(0,length-edge),steps=Math.ceil(span/96)
  return Array.from({length:steps+1},(_,i)=>steps?Math.round(i*span/steps):0)
}

export async function blendFrames({data,shape,sensors},predict,report){
  const [,count,h,w,c]=shape
  const xs=starts(w),ys=starts(h)
  const sums=new Float32Array(h*w*c),weights=new Float32Array(w*h)
  const tile=new Float32Array(count*edge*edge*c)
  const ramp=Array.from({length:edge},(_,i)=>Math.min(i+1,edge-i,32)/32)
  let done=0
  for(const y of ys)for(const x of xs){
    let dst=0
    for(let t=0;t<count;t++)for(let row=0;row<edge;row++){
      const start=((t*h+Math.min(y+row,h-1))*w+x)*c
      const n=Math.min(edge,w-x)*c
      if(sensors?.length){
        const raw=sensors[t],v=2*Math.min(y+row,h-1)
        for(let j=0;j<n;j++){
          const k=j%4,u=2*(x+(j>>2))
          const black=Array.isArray(raw.black)?raw.black[k]:raw.black
          const sample=raw.at(u+(k&1),v+(k>>1))
          tile[dst+j]=Math.min(1,Math.max(0,(sample-black)/(raw.white-black)))
        }
      }else for(let j=0;j<n;j++)tile[dst+j]=data[start+j]/255
      for(let j=n;j<edge*c;j++)tile[dst+j]=tile[dst+j-c]
      dst+=edge*c
    }
    const result=await predict(tile,[1,count,edge,edge,c])
    if(!(result instanceof Float32Array)||result.length!==edge*edge*c||!result.every(Number.isFinite))
      throw Error('Chybná dlaždice modelu.')
    for(let j=0;j<edge&&y+j<h;j++)for(let i=0;i<edge&&x+i<w;i++){
      const p=(y+j)*w+x+i,weight=ramp[j]*ramp[i]
      weights[p]+=weight
      for(let k=0;k<c;k++)sums[p*c+k]+=result[(j*edge+i)*c+k]*weight
    }
    report(++done+' / '+xs.length*ys.length)
  }
  for(let p=0;p<weights.length;p++)for(let k=0;k<c;k++)sums[p*c+k]/=weights[p]
  if(!sums.every(Number.isFinite))throw Error('Neplatné sloučení dlaždic.')
  return sums
}

export function previewRaw(raw){
  const rgb=new Float32Array(raw.length/4*3)
  const gamma=v=>Math.pow(Math.max(0,Math.min(1,v)),1/2.2)
  for(let i=0,j=0;i<raw.length;i+=4){
    rgb[j++]=gamma(raw[i])
    rgb[j++]=gamma((raw[i+1]+raw[i+2])/2)
    rgb[j++]=gamma(raw[i+3])
  }
  return rgb
}

export async function runTemporal(family,file,packed,report){
  const raw=family==='brve'
  const [,,h,w,c]=packed.shape
  const {bytes,name}=await materializeSequence(family,file)
  const {openGraph}=await import('./onnx.js?v=200')
  const {session,ort}=await openGraph(bytes,'wasm',1)
  try{
    const values=await blendFrames(packed,async (tile,dims)=>{
      const frames=new ort.Tensor('float32',tile,dims)
      let result
      try{
        ;({result}=await session.run({frames}))
        if(result.type!=='float32'||result.dims.join()!==[1,edge,edge,c].join())throw Error('Chybný tvar výstupu.')
        return result.data.slice()
      }finally{result?.dispose();frames.dispose()}
    },report)
    return {name:raw?'brve-llrvd-rggb':'fastllve-'+name,shape:[1,h,w,c],values,raw}
  }finally{await session.release()}
}
