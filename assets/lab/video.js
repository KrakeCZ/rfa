import {canvas,ctx} from './tiles.js?v=2'

export async function video(file,config,process,signal,status) {
  if(!file||file.size>256*1024*1024)throw Error('Vyber video do 256 MiB.')
  if(!globalThis.VideoDecoder||!globalThis.VideoEncoder)throw Error('Chybí dekodér nebo enkodér WebCodecs. Zkus aktuální Chrome nebo Edge.')
  const m=await import('../media/mediabunny.min.mjs')
  const input=new m.Input({formats:m.ALL_FORMATS,source:new m.BlobSource(file)})
  let job,frames=0
  const stop=()=>job?.cancel().catch(()=>{})
  try {
    const track=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack()
    if(!track||!await track.canDecode())throw Error('Tento videokodek nelze v prohlížeči přečíst.')
    const duration=await input.computeDuration()
    if(!Number.isFinite(duration)||duration<=0||duration>300)throw Error('Vyber klip do 5 minut se známou délkou.')
    const iw=await track.getDisplayWidth(),ih=await track.getDisplayHeight()
    const factor=Math.min(1,config.w/iw,config.h/ih)
    const w=2*Math.floor(iw*factor/2),h=2*Math.floor(ih*factor/2)
    if(w<2||h<2)throw Error('Nevhodný poměr stran.')
    const original=ctx(canvas(w,h)),out=ctx(canvas(w,h))
    const ac=await audio?.getCodec()
    const choices=ac==='opus'||ac==='vorbis'?['vp9','vp8','avc']:['avc','vp9','vp8']
    const bitrate=Math.min(3200000,Math.max(500000,w*h*10))
    let target,ext
    for(const codec of choices) {
      signal.throwIfAborted()
      if(!await m.canEncodeVideo(codec,{width:w,height:h,bitrate}))continue
      ext=codec==='avc'?'mp4':'webm'
      const format=codec==='avc'?new m.Mp4OutputFormat():new m.WebMOutputFormat()
      target=new m.BufferTarget()
      const output=new m.Output({format,target})
      job=await m.Conversion.init({input,output,tracks:'primary',tags:{},showWarnings:false,
        video:{width:w,height:h,fit:'fill',allowTransformationMetadata:false,codec,bitrate,
          forceTranscode:true,process:async sample=>{
            signal.throwIfAborted()
            sample.draw(original,0,0,w,h)
            const frame=await process(original.getImageData(0,0,w,h).data,w,h)
            out.putImageData(new ImageData(frame.pixels,w,h),0,0)
            out.globalAlpha=1-config.tuning.strength/100
            out.drawImage(original.canvas,0,0)
            out.globalAlpha=1
            status(++frames,Math.min(1,Math.max(0,sample.timestamp/duration)))
            return out.canvas
          }}})
      if(job.isValid&&!job.discardedTracks.length)break
      job=null
    }
    if(!job)throw Error('Není dostupný export se všemi hlavními stopami. Zkus jiný prohlížeč nebo kodek.')
    signal.throwIfAborted()
    signal.addEventListener('abort',stop,{once:true})
    await job.execute()
    signal.throwIfAborted()
    if(!frames||!target.buffer?.byteLength)throw Error('Chybí obraz ve výstupu.')
    const check=new m.Input({formats:m.ALL_FORMATS,source:new m.BufferSource(target.buffer)})
    try {
      const sound=await check.getPrimaryAudioTrack()
      if(!await check.getPrimaryVideoTrack()||audio&&(!sound||!await sound.computeDuration()||
        Math.abs(await sound.computeDuration()-await audio.computeDuration())>.25))
        throw Error('Kontrola stop po exportu selhala. Zkus jiný formát.')
    } finally {check.dispose()}
    return {blob:new Blob([target.buffer],{type:'video/'+ext}),ext,
      info:frames+' snímků · '+w+' × '+h+' · '+(audio?'se zvukem':'zdroj bez zvuku')}
  } finally {
    signal.removeEventListener('abort',stop)
    input.dispose()
  }
}
