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
export async function packSequence(family,files,simd){
  if(!files.length||files.length>15||new Set(files.map(f=>f.name)).size!==files.length||
      files.reduce((s,f)=>s+f.size,0)>128*1048576)throw Error('Vyber různé snímky do 128 MiB celkem.')
  const ordered=[...files].sort((a,b)=>a.name<b.name?-1:1)
  let shapes,data,identity,exposure,offset=0
  for(const file of ordered){
    let frame,w,h,bitmap
    try{
      if(family==='brve'){
        const {readCFA}=await import('../lab/cfa.js?v=tiles')
        const {packSid}=await import('../lab/sid.js')
        const raw=readCFA(await file.arrayBuffer(),'BRVE')
        if(identity&&(raw.identity!==identity||raw.exposure!==exposure))
          throw Error('BRVE vyžaduje stejný snímač, ISO, expozici a kalibraci.')
        identity=raw.identity
        exposure=raw.exposure
        w=raw.w;h=raw.h
        sequenceShape(family,files.length,w,h)
        frame=packSid(raw,1,simd).data
      }else{
        if(!/\.(png|jpe?g)$/i.test(file.name))throw Error('Vyber PNG nebo JPEG.')
        bitmap=await createImageBitmap(file)
        w=bitmap.width;h=bitmap.height
      }
      const next=sequenceShape(family,files.length,w,h)
      if(!data){
        shapes=next
        data=new Float32Array(next.input.reduce((a,b)=>a*b))
      }
      if(next.input.join()!==shapes.input.join())throw Error('Rozměry snímků se liší.')
      if(frame){
        data.set(frame,offset)
        offset+=frame.length
      }else{
        const ctx=new OffscreenCanvas(w,h).getContext('2d')
        ctx.drawImage(bitmap,0,0)
        const pixels=ctx.getImageData(0,0,w,h).data
        for(let i=0;i<pixels.length;i+=4){
          if(pixels[i+3]!==255)throw Error('Použij neprůhledné RGB snímky.')
          for(let c=0;c<3;c++)data[offset++]=pixels[i+c]/255
        }
      }
    }finally{bitmap?.close()}
  }
  return {data,shape:shapes.input,output:shapes.output}
}
