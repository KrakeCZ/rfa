import {afterModel} from '../live/effects.js?v=studio2'
export const canvas=(width,height)=>Object.assign(document.createElement('canvas'),{width,height})
export const ctx=c=>c.getContext('2d',{willReadFrequently:true})
function count(length,tile) {
  return 1+Math.ceil(Math.max(0,length-tile)/(tile-Math.max(1,Math.floor(tile/4))))
}
export function tileCount(iw,ih,w,h){
  const total=count(iw,w)*count(ih,h)
  if(!Number.isSafeInteger(total)||total>12000)
    throw Error('Příliš mnoho dlaždic. Vyber větší vstup modelu nebo menší obraz.')
  return total
}
export function plan(length,tile) {
  const step=tile-Math.max(1,Math.floor(tile/4))
  return Array.from({length:count(length,tile)},(_,i)=>i*step)
}
export function checkSize(w,h) {
  if(!Number.isInteger(w)||!Number.isInteger(h)||Math.min(w,h)<1||Math.max(w,h)>16384||w*h>64000000)
    throw Error('Výstup překračuje 64 Mpx nebo 16 384 px na straně. Použij menší snímek.')
}
// Mix byte values directly. Canvas alpha compositing rounds twice and can
// leave faint grid lines even when both source pixels have identical RGB.
function mix(target,previous,stride,vertical) {
  const {width:w,height:h,data}=previous
  const size=vertical?h:w
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const a=4*(y*w+x),b=4*(y*stride+x)
    const t=((vertical?y:x)+.5)/size
    for(let k=0;k<3;k++)target[b+k]=data[a+k]+t*(target[b+k]-data[a+k])
  }
}
function pad(c,img,x,y,w,h,iw,ih) {
  const a=Math.min(iw-x,w),b=Math.min(ih-y,h)
  c.fillStyle='black'
  c.fillRect(0,0,w,h)
  c.drawImage(img,x,y,a,b,0,0,a,b)
  if(a<w)c.drawImage(c.canvas,a-1,0,1,b,a,0,w-a,b)
  if(b<h)c.drawImage(c.canvas,0,b-1,w,1,0,b,w,h-b)
}
export async function tiled(img,config,process,progress) {
  const {w,h,scale,tuning}=config
  const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height
  const W=iw*scale,H=ih*scale
  checkSize(W,H)
  const total=tileCount(iw,ih,w,h)
  const xs=plan(iw,w),ys=plan(ih,h)
  const tile=ctx(canvas(w,h))
  tile.imageSmoothingEnabled=false
  // Resample each tile before blending, without a full intermediate frame.
  const native=config.kind==='sr'?(config.nativeScale??4):scale
  const resample=scale!==native
  const full=resample&&ctx(canvas(w*native,h*native)),scaled=resample&&ctx(canvas(w*scale,h*scale))
  if(resample)scaled.imageSmoothingQuality='high'
  const row=ctx(canvas(W,h*scale)),out=ctx(canvas(W,H))
  let done=0
  for(const y of ys){
    row.clearRect(0,0,W,h*scale)
    // Prepare at most one independent input while the worker is busy.
    // Keep inference and blending ordered, including after a backend switch.
    const prepare=x=>{
      pad(tile,img,x,y,w,h,iw,ih)
      return tile.getImageData(0,0,w,h).data
    }
    let pixels=prepare(xs[0])
    for(const [index,x] of xs.entries()) {
      const current=process(pixels,w,h)
      try{pixels=index+1<xs.length?prepare(xs[index+1]):null}
      catch(error){await Promise.resolve(current).catch(()=>{});throw error}
      const result=await current
      const factor=native
      if(result.w!==w*factor||result.h!==h*factor)throw Error('Chybná velikost výsledku.')
      let patch=new ImageData(result.pixels,result.w,result.h)
      if(resample){
        full.putImageData(patch,0,0)
        scaled.drawImage(full.canvas,0,0,w*scale,h*scale)
        patch=scaled.getImageData(0,0,w*scale,h*scale)
      }
      if(x)mix(patch.data,row.getImageData(x*scale,0,(w-xs[1])*scale,h*scale),patch.width,false)
      row.putImageData(patch,x*scale,0)
      progress(++done,total)
    }
    if(y){
      const overlap=(h-ys[1])*scale
      const strip=row.getImageData(0,0,W,overlap)
      mix(strip.data,out.getImageData(0,y*scale,W,overlap),W,true)
      row.putImageData(strip,0,0)
    }
    out.drawImage(row.canvas,0,y*scale)
  }
  // Global contrast avoids a different histogram per tile.
  if(tuning.contrast){
    const data=out.getImageData(0,0,W,H)
    afterModel(data.data,null,{color:'rgb',contrast:true,tone:tuning.tone})
    out.putImageData(data,0,0)
  }
  out.globalAlpha=1-tuning.strength/100
  out.drawImage(img,0,0,W,H)
  out.globalAlpha=1
  return out.canvas
}
