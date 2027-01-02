import {asRGGB} from './bayer.js'
import {photoKind,bitmapFor} from '../lab/photo-format.js'
// Explicit interfaces for user-exported, end-to-end ONNX wrappers.
// The wrapper owns model-specific normalization, LUTs, padding and sampling.
export function sequenceShape(family,count,w,h){
  const valid=family==='two-shots'?count===2:family==='glow-fm'?count===1:
    ['brve','fastllve'].includes(family)&&count>=3&&count<=15&&count%2===1
  if(!valid)throw Error('Zkontroluj rodinu a počet snímků.')
  const raw=family==='brve'
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>8192||h>8192||
      (raw&&(w%32||h%32))||w*h*(count*(raw?1:3)+3)>16777216)
    throw Error('Nesprávné rozměry nebo překročen limit 64 MiB pro tenzory.')
  const frame=raw?[h/2,w/2,4]:[h,w,3]
  return {input:count===1?[1,...frame]:[1,count,...frame],output:[1,h,w,3]}
}
// The built-in tiled path stores input samples at their native bit depth.
// The generic float32 export retains its original tensor limit and order.
export function nativeShape(family,count,w,h){
  const raw=family==='brve'||family==='two-shots'
  if(family==='two-shots'||family==='glow-fm'){
    if(count!==1)throw Error(family==='two-shots'?'Pro původní 2-Shots vyber jeden DNG.':'GLOW-FM-S používá jeden PNG nebo JPEG.')
  }else if(raw?count!==3:family!=='fastllve'||![3,5,7].includes(count))
    throw Error(raw?'BRVE LLRVD používá přesně tři DNG.':'FastLLVE používá 3, 5 nebo 7 obrázků.')
  const limit=family==='brve'?210000000:16000000
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>16384||h>16384||
     (raw?(w%2||h%2||w*h>limit):w*h>2073600))
    throw Error(raw?'Vyber sudé rozměry do '+limit/1000000+' Mpx.':'Vyber RGB do 2 073 600 pixelů na snímek.')
  return {input:raw?[1,count,h/2,w/2,4]:[1,count,h,w,3]}
}
export async function packSequence(family,files,simd,native=false,color=false){
  const extended=native&&family==='brve'
  const dimensions=native?nativeShape:sequenceShape
  const sensors=[]
  if(!files.length||files.length>15||new Set(files.map(f=>f.name)).size!==files.length||
      (extended?files.length!==3||files.some(f=>f.size>512*1048576):files.reduce((s,f)=>s+f.size,0)>128*1048576))
    throw Error(extended?'Vyber tři různě pojmenované DNG do 512 MiB každý.':'Vyber různé snímky do 128 MiB celkem.')
  const ordered=[...files].sort((a,b)=>a.name<b.name?-1:1)
  let shapes,data,identity,exposure,offset=0
  for(const file of ordered){
    let frame,w,h,bitmap
    try{
      if(family==='brve'||(native&&family==='two-shots')){
        const {readBayer}=await import('../lab/cfa.js?v=color153')
        const {packSid}=await import('../lab/sid.js?v=raw107')
        const raw=extended
          ?await (await import('../lab/bayer-file.js?v=tiles155')).openBayer(file,'BRVE',{color:color&&sensors.length===1})
          :await readBayer(await file.arrayBuffer(),family==='brve'?'BRVE':'2-Shots')
        if(identity&&(raw.identity!==identity||raw.exposure!==exposure))
          throw Error('BRVE vyžaduje stejný snímač, ISO, expozici a kalibraci.')
        identity=raw.identity
        exposure=raw.exposure
        w=raw.w;h=raw.h
        dimensions(family,files.length,w,h)
        if(native){
          if(!extended&&raw.order.join()!=='0,1,1,2')throw Error('Původní model vyžaduje DNG RGGB.')
          sensors.push(extended?asRGGB(raw):raw)
        }else frame=packSid(raw,1,simd).data
      }else{
        bitmap=await bitmapFor(file,await photoKind(file))
        w=bitmap.width;h=bitmap.height
      }
      const next=dimensions(family,files.length,w,h)
      if(!shapes){
        shapes=next
        if(!sensors.length){
          const ArrayType=native?Uint8Array:Float32Array
          data=new ArrayType(next.input.reduce((a,b)=>a*b))
        }
      }
      if(next.input.join()!==shapes.input.join())throw Error('Rozměry snímků se liší.')
      if(sensors.length)continue
      if(frame){
        data.set(frame,offset)
        offset+=frame.length
      }else{
        const ctx=new OffscreenCanvas(w,h).getContext('2d')
        ctx.drawImage(bitmap,0,0)
        const pixels=ctx.getImageData(0,0,w,h).data
        for(let i=0;i<pixels.length;i+=4){
          if(pixels[i+3]!==255)throw Error('Použij neprůhledné RGB snímky.')
          for(let c=0;c<3;c++)data[offset++]=native?pixels[i+c]:pixels[i+c]/255
        }
      }
    }finally{bitmap?.close()}
  }
  return {data,sensors,shape:shapes.input,output:shapes.output}
}
