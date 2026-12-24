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
  const trim=Math.floor(pixels.length/400)
  let lo=0,hi=255,left=0,right=0
  while(lo<255&&left+bins[lo]<=trim)left+=bins[lo++]
  while(hi>0&&right+bins[hi]<=trim)right+=bins[hi--]
  // Skip almost uniform scenes. Cap gain to avoid amplifying dark noise.
  if(hi-lo<12)return [1,0]
  return [Math.min(3,255/(hi-lo)),lo]
}
export function afterModel(pixels,source,{color,contrast}) {
  if(color==='rgb'&&!contrast)return
  const [gain,lo]=contrast?levels(pixels):[1,0]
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
}
