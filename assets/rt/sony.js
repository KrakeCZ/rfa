import {asRGGB,restoreBand} from './bayer.js'
// Treat the official checkpoint as bytes only. No TensorFlow or MetaGraph loader.
import recipe from './sony-recipe.js'

async function digest(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
}

export async function sonyGraph(file){
  if(file?.size!==87552664)
    throw Error('Pro SID bez JSON vyber původní datový soubor Sony (87 552 664 bajtů). Vlastní ONNX vyžaduje profil JSON.')
  const source=await file.arrayBuffer()
  if(await digest(source)!==recipe.source)throw Error('SHA-256 vah SID Sony nesouhlasí.')
  const graph=new Uint8Array(recipe.size)
  let pos=0
  for(const [text,start,length] of recipe.parts){
    const literal=Uint8Array.from(atob(text),c=>c.charCodeAt(0))
    graph.set(literal,pos)
    pos+=literal.length
    graph.set(new Uint8Array(source,start,length),pos)
    pos+=length
  }
  if(pos!==graph.length||await digest(graph)!==recipe.digest)
    throw Error('Sestavení grafu SID Sony selhalo. Aktualizuj offline aplikaci.')
  return graph
}

// Keep all four pooling levels aligned. A 224-pixel raw halo covers the
// receptive field on either side. Replicate complete RGGB cells at odd edges.
export function sonyCore(memory){
  return memory>0&&memory<=4?256:512
}
export function* regions(w,h,core=512){
  if(![256,512].includes(core))throw Error('Neplatná velikost dlaždice SID.')
  const halo=224
  const W=Math.ceil(w/32)*32,H=Math.ceil(h/32)*32
  for(let y=0;y<h;y+=core)for(let x=0;x<w;x+=core){
    const left=Math.max(0,x-halo),top=Math.max(0,y-halo)
    yield {x,y,left,top,cw:Math.min(core,w-x),ch:Math.min(core,h-y),
      width:Math.min(W,x+core+halo)-left,height:Math.min(H,y+core+halo)-top}
  }
}

export async function runSony(file,raw,ratio,simd,report,gpu=false,save){
  const {w,h}=raw
  raw=asRGGB(raw)
  const bytes=await sonyGraph(file)
  const {packSid}=await import('../lab/sid.js?v=raw107')
  const {exportGraph}=await import('./checked-graph.js?v=tiles122')
  const graph=await exportGraph(bytes,gpu)
  const chunks=[]
  let ctx,band,done=0,clipped=0
  const core=sonyCore(globalThis.navigator?.deviceMemory)
  const total=Math.ceil(w/core)*Math.ceil(h/core)
  try{
    if(w*h<=52000000)try{ctx=new OffscreenCanvas(w,h).getContext('2d')}catch{}
    for(const {x,y,left,top,cw,ch,width,height} of regions(w,h,core)){
      if(!x&&raw.load)await raw.load(top,Math.min(height,h-top))
      const sample=fn=>(i,j)=>{
        const u=i+left,v=j+top
        return fn(u<w?u:w-2+(u%2),v<h?v:h-2+(v%2))
      }
      const tile={...raw,w:width,h:height,at:sample(raw.at),blackAt:raw.blackAt&&sample(raw.blackAt)}
      const {data,shape}=packSid(tile,ratio,simd)
      const rgb=await graph.runTile('raw','rgb',data,shape,[1,height,width,3])
      if(!x)band=new Float32Array(w*ch*3)
      for(let row=0;row<ch;row++){
        const start=((y-top+row)*width+x-left)*3
        band.set(rgb.subarray(start,start+cw*3),(row*w+x)*3)
      }
      if(x+cw===w){
        const outY=restoreBand(band,w,h,3,y,raw)
        if(save)await save(band,outY*w*12)
        else chunks.push(new Blob([band]))
        if(ctx)try{
          const pixels=ctx.createImageData(w,ch)
          for(let i=0,j=0;i<band.length;j+=4){
            for(let c=0;c<3;c++){
              const v=band[i++]
              if(v<0||v>1)clipped++
              pixels.data[j+c]=Math.round(255*Math.max(0,Math.min(1,v)))
            }
            pixels.data[j+3]=255
          }
          ctx.putImageData(pixels,0,outY)
        }catch{ctx=null}
        band=null
      }
      report(++done+' / '+total)
    }
  }finally{await graph.close()}
  const output={quality:graph.quality,name:'sid-sony-rgb',shape:[1,h,w,3],blob:save?undefined:new Blob(raw.flipY?chunks.reverse():chunks),clipped}
  try{output.png=await ctx.canvas.convertToBlob({type:'image/png'})}
  catch{output.previewFailed=true}
  return output
}
