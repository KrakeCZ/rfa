export function videoSize(iw,ih,c,duration){
  if(![iw,ih].every(n=>Number.isSafeInteger(n)&&n>0)||!Number.isFinite(duration)||duration<=0)
    throw Error('Neplatné rozměry nebo délka videa.')
  const even=x=>2*Math.floor(x/2)
  const long=Math.max(iw,ih),short=Math.min(iw,ih)
  const sr=c.size==='sr'
  const tiles=['fill1080','fill2160','1080','2160','native','custom','sr'].includes(c.size)
  let w,h
  if(sr){
    if(long>960||short>540||duration>60)throw Error('Real-ESRGAN vyžaduje klip do 60 s a 960 × 540 px nebo na výšku.')
    w=iw*4;h=ih*4
  }else if(c.size==='custom'){
    w=c.customWidth
    h=c.lock?2*Math.round(w*ih/iw/2):c.customHeight
  }else{
    const bound=['1080','fill1080'].includes(c.size)?1080:2160
    const scale=c.size==='native'?1:tiles?Math.min(c.size.startsWith('fill')?Infinity:1,bound/short,bound*16/9/long):
      Math.min(1,c.bounds.w/iw,c.bounds.h/ih)
    w=even(iw*scale);h=even(ih*scale)
  }
  const large=c.disk&&['native','custom'].includes(c.size)
  const max=large?7680:3840
  if(![w,h].every(n=>Number.isSafeInteger(n)&&n>=2&&n%2===0)||Math.max(w,h)>max||Math.min(w,h)>max*9/16)
    throw Error(large?'Zadej sudé rozměry do 7680 × 4320 px nebo na výšku.':'Zadej sudé rozměry do 3840 × 2160 px nebo na výšku. Pro větší obraz zapni zápis na disk.')
  // The chosen ceiling can lower bitrate without changing geometry or frame cadence.
  const ceiling=c.videoMbps??32
  if(![8,12,16,24,32].includes(ceiling))throw Error('Neplatný datový tok videa.')
  const bitrate=Math.min(ceiling*1000000,Math.max(500000,w*h*6))
  const estimate=(bitrate+256000)*duration/8
  if(!Number.isSafeInteger(Math.ceil(estimate)))throw Error('Neplatný odhad velikosti videa.')
  if(!c.disk&&estimate>512*1048576)throw Error('Odhad výstupu přesahuje 512 MiB. Zapni průběžný zápis na disk nebo sniž rozlišení.')
  return {w,h,tiles,bitrate,estimate}
}
