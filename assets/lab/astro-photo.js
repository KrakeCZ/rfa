import {bitmapFor} from './photo-format.js'
// Display formats use inverse sRGB. RAW enters here after LibRaw, before EV or tone mapping.
export function plane(width,height,limit=8000000,color=false){
  if(![width,height].every(x=>Number.isSafeInteger(x)&&x>0&&x<=16384)||width*height>52000000)
    throw Error('Fotografie pro Astro musí mít nejvýše 52 Mpx a 16 384 px na straně.')
  const bin=Math.max(Math.ceil(Math.sqrt(width*height/limit)),Math.ceil(Math.max(width,height)/8192))
  const w=Math.floor(width/bin),h=Math.floor(height/bin)
  if(!w||!h)throw Error('Nevhodný poměr stran.')
  const values=new Float32Array(w*h)
  const channels=color?Array.from({length:3},()=>new Float32Array(w*h)):null
  return {image:{values,channels,w,h,width,height,bin},pixel(i,r,g,b){
    const p=i/4,x=Math.floor(p%width/bin),y=Math.floor(p/width/bin)
    if(x>=w||y>=h)return
    const j=(h-1-y)*w+x,n=bin*bin
    values[j]+=(.2126*r+.7152*g+.0722*b)/n
    if(channels){
      channels[0][j]+=r/n
      channels[1][j]+=g/n
      channels[2][j]+=b/n
    }
  }}
}
export function fromRGB(rgb,w,h,limit,color=false,strip){
  const dst=strip?strip(w,h,color):plane(w,h,limit,color)
  for(let i=0,j=0;i<rgb.length;i+=3,j+=4)dst.pixel(j,rgb[i]/65535,rgb[i+1]/65535,rgb[i+2]/65535)
  return strip?dst.finish():dst.image
}
export function studioTiff(bytes){
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const bad=()=>{throw Error('Podporován je jen lineární TIFF RGB16 exportovaný z Vision Studia.')}
  if(bytes.length<160||d.getUint32(0,true)!==0x002a4949||d.getUint32(4,true)!==8||d.getUint16(8,true)!==10)bad()
  const w=d.getUint32(18,true),h=d.getUint32(30,true)
  if(bytes.length!==160+w*h*6)bad()
  const tags=[[256,4,w],[257,4,h],[258,3,150,3],[259,3,1],[262,3,2],[273,4,160],
    [277,3,3],[278,4,h],[279,4,6*w*h],[284,3,1]]
  tags.forEach(([tag,type,v,n=1],i)=>{
    const k=10+i*12
    if(d.getUint16(k,true)!==tag||d.getUint16(k+2,true)!==type||d.getUint32(k+4,true)!==n||d.getUint32(k+8,true)!==v)bad()
  })
  for(let i=150;i<156;i+=2)if(d.getUint16(i,true)!==16)bad()
  return {rgb:new Uint16Array(bytes.buffer,bytes.byteOffset+160,w*h*3),w,h}
}
export async function raster(file,color=false,kind,strip){
  const bitmap=await bitmapFor(file,kind)
  try{
    const w=bitmap.width,h=bitmap.height
    const dst=strip?strip(w,h,color):plane(w,h,color?4000000:8000000,color)
    const c=new OffscreenCanvas(w,Math.min(256,h)).getContext('2d',{willReadFrequently:true,colorSpace:'srgb'})
    const lut=Float32Array.from({length:256},(_,i)=>i/255<=.04045?i/3294.6:((i/255+.055)/1.055)**2.4)
    for(let y=0;y<h;y+=256){
      const rows=Math.min(256,h-y)
      c.clearRect(0,0,w,rows)
      c.drawImage(bitmap,0,y,w,rows,0,0,w,rows)
      const a=c.getImageData(0,0,w,rows).data
      for(let i=0;i<a.length;i+=4){
        if(a[i+3]!==255)throw Error('Před skládáním odstraň průhlednost fotografie.')
        dst.pixel(y*w*4+i,lut[a[i]],lut[a[i+1]],lut[a[i+2]])
      }
    }
    return strip?dst.finish():dst.image
  }finally{bitmap.close()}
}
