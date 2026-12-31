// Display RGB is only a proxy for sensor samples. Keep it separate from DNG calibration.
const linear=Float32Array.from({length:256},(_,i)=>{
  const v=i/255
  return v<=.04045?v/12.92:((v+.055)/1.055)**2.4
})
export function mosaic(rgba,w,h){
  const width=w+w%2,height=h+h%2
  if(width*height>16000000||width>16384||height>16384||w<1||h<1)
    throw Error('BRVE JPEG vyžaduje nejvýše 16 Mpx včetně doplnění na sudé rozměry.')
  const pixels=new Uint8Array(width*height)
  for(let y=0;y<height;y++){
    const row=Math.min(y,h-1)*w
    for(let x=0;x<width;x++)
      pixels[y*width+x]=rgba[4*(row+Math.min(x,w-1))+(x&1)+(y&1)]
  }
  return {black:0,white:1,at:(x,y)=>linear[pixels[y*width+x]]}
}
export async function packJpeg(files){
  if(![1,3].includes(files.length)||new Set(files.map(f=>f.name)).size!==files.length||
    files.some(f=>!/^.+\.jpe?g$/i.test(f.name)||f.size>42*1048576))
    throw Error('BRVE · vyber jeden nebo tři různě pojmenované JPG/JPEG do 42 MiB každý. Nemíchej je s DNG.')
  const sensors=[]
  let w,h
  for(const file of [...files].sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}))){
    const sig=new Uint8Array(await file.slice(0,3).arrayBuffer())
    if(sig[0]!==255||sig[1]!==216||sig[2]!==255)throw Error('BRVE · soubor není JPEG.')
    const bitmap=await createImageBitmap(file).catch(()=>{throw Error('BRVE · JPEG nelze dekódovat.')})
    try{
      if(w&&(w!==bitmap.width||h!==bitmap.height))throw Error('BRVE · rozměry fotek se liší.')
      w=bitmap.width
      h=bitmap.height
      if((w+w%2)*(h+h%2)>16000000||w>16384||h>16384)throw Error('BRVE · zmenši JPEG na nejvýše 16 Mpx a 16 384 px na stranu.')
      const ctx=new OffscreenCanvas(w,h).getContext('2d')
      try{
        ctx.drawImage(bitmap,0,0)
        sensors.push(mosaic(ctx.getImageData(0,0,w,h).data,w,h))
      }finally{ctx.canvas.width=0}
    }finally{bitmap.close()}
  }
  if(sensors.length===1)sensors.push(sensors[0],sensors[0])
  return {sensors,shape:[1,3,Math.ceil(h/2),Math.ceil(w/2),4]}
}
