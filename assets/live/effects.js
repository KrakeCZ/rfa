// Display-referred BT.601 luma, full range. The canvas supplies RGBA pixels.
// YUV mode retains the source colour differences R-Y, G-Y and B-Y.
export const luma=(pixels,i)=>Math.round((299*pixels[i]+587*pixels[i+1]+114*pixels[i+2])/1000)
export function beforeModel(pixels,{color}) {
  if(color==='rgb')return null
  const source=color==='yuv'?pixels.slice():null
  for(let i=0;i<pixels.length;i+=4)pixels[i]=pixels[i+1]=pixels[i+2]=luma(pixels,i)
  return source
}
function levels(pixels) {
  const bins=new Uint32Array(256)
  for(let i=0;i<pixels.length;i+=4)bins[luma(pixels,i)]++
  return histogramLevels(bins,pixels.length/4)
}
function histogramLevels(bins,count){
  const trim=Math.floor(count/100)
  let lo=0,hi=255,left=0,right=0
  while(lo<255&&left+bins[lo]<=trim)left+=bins[lo++]
  while(hi>0&&right+bins[hi]<=trim)right+=bins[hi--]
  // Skip almost uniform scenes. Cap gain to avoid amplifying dark noise.
  if(hi-lo<12)return [1,0]
  return [Math.min(3,255/(hi-lo)),lo]
}
// Display RGB only. A 256-entry LUT avoids exponentiation per channel.
// All tiles use the same transform. No per-tile histogram or sensor changes.
export function applyTone(pixels,tone){
  if(!tone)return
  const {brightness=0,ev=0,gain=100,gamma=1}=tone
  if(brightness===0&&ev===0&&gain===100&&gamma===1)return
  const lut=new Uint8ClampedArray(256)
  for(let i=0;i<256;i++){
    const x=(i/255*2**ev-.5)*gain/100+.5+brightness/100
    lut[i]=255*Math.max(0,Math.min(1,x))**(1/gamma)
  }
  for(let i=0;i<pixels.length;i+=4){
    pixels[i]=lut[pixels[i]]
    pixels[i+1]=lut[pixels[i+1]]
    pixels[i+2]=lut[pixels[i+2]]
  }
}
export function afterModel(pixels,source,{color,contrast,tone},globalLevels){
  if(color==='rgb'&&!contrast)return applyTone(pixels,tone)
  const [gain,lo]=contrast?(globalLevels??levels(pixels)):[1,0]
  for(let i=0;i<pixels.length;i+=4) {
    const y=luma(pixels,i)
    const target=Math.max(0,Math.min(255,(y-lo)*gain))
    if(color==='gray')pixels[i]=pixels[i+1]=pixels[i+2]=target
    else {
      const base=source||pixels
      const delta=target-(source?luma(source,i):y)
      for(let j=i;j<i+3;j++)pixels[j]=base[j]+delta
    }
  }
  applyTone(pixels,tone)
}

// Bound the RGBA readback to 8 MiB while keeping one histogram for all tiles.
export function canvasContrast(ctx,w,h,tone){
  const rows=Math.max(1,Math.floor(2097152/w))
  const tuning={color:'rgb',contrast:true,tone}
  if(h<=rows){
    const patch=ctx.getImageData(0,0,w,h)
    afterModel(patch.data,null,tuning)
    ctx.putImageData(patch,0,0)
    return
  }
  const bins=new Uint32Array(256)
  for(let y=0;y<h;y+=rows){
    const {data}=ctx.getImageData(0,y,w,Math.min(rows,h-y))
    for(let i=0;i<data.length;i+=4)bins[luma(data,i)]++
  }
  const limits=histogramLevels(bins,w*h)
  for(let y=0;y<h;y+=rows){
    const patch=ctx.getImageData(0,y,w,Math.min(rows,h-y))
    afterModel(patch.data,null,tuning,limits)
    ctx.putImageData(patch,0,y)
  }
}
