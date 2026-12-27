// FITS primary image only. Keep the arithmetic separate from the display stretch.
export function readFits(buffer) {
  const view=new DataView(buffer),fields=new Map(),ascii=new TextDecoder('ascii')
  let start=0
  for(let i=0;i+80<=Math.min(buffer.byteLength,288000);i+=80) {
    const card=ascii.decode(new Uint8Array(buffer,i,80)),key=card.slice(0,8).trim()
    if(key==='END'){start=Math.ceil((i+80)/2880)*2880;break}
    if(card.slice(8,10)==='= ')fields.set(key,card.slice(10).split('/')[0].trim())
  }
  const n=k=>Number(fields.get(k)?.replace('D','E'))
  const w=n('NAXIS1'),h=n('NAXIS2'),type=n('BITPIX')
  const method=({8:'getUint8',16:'getInt16',32:'getInt32','-32':'getFloat32','-64':'getFloat64'})[type]
  const step=Math.abs(type)/8
  if(!start||fields.get('SIMPLE')!=='T'||n('NAXIS')!==2||!method||fields.get('GROUPS')==='T')
    throw Error('Potřebuji nekomprimovaný 2D FITS s obrazem v primární části.')
  if(![w,h].every(x=>Number.isInteger(x)&&x>0&&x<=8192)||w*h>8000000||start+step*w*h>buffer.byteLength)
    throw Error('FITS je neúplný nebo větší než 8 Mpx.')
  const scale=fields.has('BSCALE')?n('BSCALE'):1,zero=fields.has('BZERO')?n('BZERO'):0
  const blank=type>0?n('BLANK'):NaN
  if(!Number.isFinite(scale)||!Number.isFinite(zero))throw Error('Chybné měřítko FITS.')
  return {w,h,at(i) {
    const v=view[method](start+i*step)
    return v===blank?NaN:v*scale+zero
  }}
}
// A sparse display stretch only. The scientific accumulator stays in Float64.
function thumbnail(mean,count,w,h){
  const step=Math.ceil(Math.max(w,h)/384)
  const width=Math.ceil(w/step),height=Math.ceil(h/step)
  const values=new Float64Array(width*height),samples=[]
  for(let y=0,k=0;y<h;y+=step)for(let x=0;x<w;x+=step,k++){
    const i=y*w+x
    if(count[i]){
      values[k]=mean[i]
      samples.push(mean[i])
    }else values[k]=NaN
  }
  if(!samples.length)return
  samples.sort((a,b)=>a-b)
  const lo=samples[Math.floor(samples.length*.005)]
  const range=samples[Math.floor(samples.length*.999)]-lo||samples.at(-1)-samples[0]||1
  const pixels=new Uint8ClampedArray(width*height*4).fill(255)
  for(let i=0;i<values.length;i++){
    const k=4*((height-1-Math.floor(i/width))*width+i%width)
    pixels[k]=pixels[k+1]=pixels[k+2]=255*Math.asinh(15*(values[i]-lo)/range)/Math.asinh(15)
  }
  return {pixels,width,height}
}
export async function combine(files,progress,preview=false,trim=false) {
  let nextPreview=0
  if(!files.length||files.length>64)throw Error('Vyber 1 až 64 souborů FITS.')
  if(trim&&files.length<3)throw Error('Pro vynechání krajních hodnot vyber nejméně tři expozice.')
  let w,h,mean,count,min,max
  for(let j=0;j<files.length;j++){
    if(files[j].size>72*1024*1024)throw Error('Jeden soubor FITS smí mít nejvýše 72 MiB.')
    const img=readFits(await files[j].arrayBuffer())
    if(!mean) {
      w=img.w;h=img.h
      mean=new Float64Array(w*h)
      count=new Uint8Array(w*h)
      if(trim){
        if(w*h>4000000)throw Error('Ořezaný průměr je do 4 Mpx. Pro větší obraz vypni vynechání krajních hodnot.')
        min=new Float64Array(w*h).fill(Infinity)
        max=new Float64Array(w*h).fill(-Infinity)
      }
    }
    if(img.w!==w||img.h!==h)throw Error('Expozice mají různé rozměry.')
    for(let i=0;i<mean.length;i++){
      const v=img.at(i)
      if(!Number.isFinite(v))continue
      if(trim){min[i]=Math.min(min[i],v);max[i]=Math.max(max[i],v)}
      mean[i]+=(v-mean[i])/++count[i]
    }
    let draft
    if(preview&&(j===files.length-1||performance.now()>=nextPreview)){
      draft=thumbnail(mean,count,w,h)
      nextPreview=performance.now()+200
    }
    progress(j+1,files.length,draft)
  }
  const samples=[]
  let valid=0
  const step=Math.max(1,Math.floor(w*h/150000))
  for(let i=0;i<mean.length;i++){
    if(!count[i])mean[i]=NaN
    else {
      if(trim&&count[i]>=3)mean[i]+=((mean[i]-min[i])+(mean[i]-max[i]))/(count[i]-2)
      if(valid++%step===0)samples.push(mean[i])
    }
  }
  if(!valid)throw Error('V datech nejsou platné pixely.')
  samples.sort((a,b)=>a-b)
  const black=samples[Math.floor(samples.length*.005)]
  const white=samples[Math.floor(samples.length*.999)]
  const span=white-black||samples.at(-1)-samples[0]||1
  const rgba=new Uint8ClampedArray(w*h*4).fill(255)
  for(let i=0;i<mean.length;i++){
    const j=((h-1-Math.floor(i/w))*w+i%w)*4
    rgba[j]=rgba[j+1]=rgba[j+2]=255*Math.asinh(15*(mean[i]-black)/span)/Math.asinh(15)
  }
  // New minimal FITS file. Do not copy stale calibration, pointing or personal metadata.
  const cards={SIMPLE:'T',BITPIX:-64,NAXIS:2,NAXIS1:w,NAXIS2:h,NCOMBINE:files.length}
  if(trim)cards.COMBINE="'TRIMMEAN'"
  const header=Object.entries(cards).map(([k,v])=>(k.padEnd(8)+'= '+String(v).padStart(20)).padEnd(80)).join('')+'END'
  const fits=new ArrayBuffer(2880+Math.ceil(mean.byteLength/2880)*2880)
  new Uint8Array(fits).set(new TextEncoder().encode(header.padEnd(2880)))
  const data=new DataView(fits,2880)
  for(let i=0;i<mean.length;i++)data.setFloat64(i*8,mean[i])
  return {rgba,w,h,fits,trim}
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope)self.onmessage=async({data})=>{
  try {
    const result=await combine(data.files,(done,total,draft)=>
      postMessage({done,total,draft},draft?[draft.pixels.buffer]:[]),data.preview,data.trim)
    postMessage(result,[result.rgba.buffer,result.fits])
  }catch(e){postMessage({error:e.message})}
}
