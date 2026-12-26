import {afterModel} from '../live/effects.js?v=studio1'
export const canvas=(width,height)=>Object.assign(document.createElement('canvas'),{width,height})
export const ctx=c=>c.getContext('2d',{willReadFrequently:true})
export function plan(length,tile) {
  const step=tile-Math.max(1,Math.floor(tile/4))
  const count=1+Math.ceil(Math.max(0,length-tile)/step)
  return Array.from({length:count},(_,i)=>i*step)
}
export function checkSize(w,h) {
  if(!Number.isInteger(w)||!Number.isInteger(h)||Math.min(w,h)<1||Math.max(w,h)>8192||w*h>16000000)
    throw Error('Výstup překračuje 16 Mpx nebo 8192 px na straně. Použij menší snímek.')
}
// Fade the incoming strip against the previous strip. The first row/column
// is fully opaque. Two passes keep four-way overlaps normalized.
function fade(c,dx,dy) {
  const g=c.createLinearGradient(0,0,dx,dy)
  g.addColorStop(0,'transparent')
  g.addColorStop(1,'black')
  c.globalCompositeOperation='destination-in'
  c.fillStyle=g
  c.fillRect(0,0,c.canvas.width,c.canvas.height)
  c.globalCompositeOperation='source-over'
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
  const xs=plan(iw,w),ys=plan(ih,h)
  const total=xs.length*ys.length
  if(total>12000)throw Error('Příliš mnoho dlaždic. Vyber větší vstup modelu nebo menší obraz.')
  const tile=ctx(canvas(w,h)),patch=ctx(canvas(w*scale,h*scale))
  const row=ctx(canvas(W,h*scale)),out=ctx(canvas(W,H))
  let done=0
  for(const y of ys){
    row.clearRect(0,0,W,h*scale)
    for(const x of xs) {
      pad(tile,img,x,y,w,h,iw,ih)
      const result=await process(tile.getImageData(0,0,w,h).data,w,h)
      if(result.w!==w*scale||result.h!==h*scale)throw Error('Chybná velikost výsledku.')
      patch.putImageData(new ImageData(result.pixels,result.w,result.h),0,0)
      if(x)fade(patch,(w-xs[1])*scale,0)
      row.drawImage(patch.canvas,x*scale,0)
      progress(++done,total)
    }
    if(y)fade(row,0,(h-ys[1])*scale)
    out.drawImage(row.canvas,0,y*scale)
  }
  // Global contrast avoids a different histogram per tile.
  if(tuning.contrast){
    const data=out.getImageData(0,0,W,H)
    afterModel(data.data,null,{color:'rgb',contrast:true})
    out.putImageData(data,0,0)
  }
  out.globalAlpha=1-tuning.strength/100
  out.drawImage(img,0,0,W,H)
  out.globalAlpha=1
  return out.canvas
}
