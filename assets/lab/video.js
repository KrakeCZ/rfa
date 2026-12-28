import {nightFilter} from '../live/night.js?v=1'
import {videoSize} from './video-size.js?v=scale'
import {canvas,ctx,tiled} from './tiles.js?v=5'

export async function video(file,config,process,signal,status) {
  if(!file||file.size>512*1024*1024)throw Error('Vyber video do 512 MiB.')
  if(!globalThis.VideoDecoder||!globalThis.VideoEncoder)throw Error('Chybí dekodér nebo enkodér WebCodecs. Zkus aktuální Chrome nebo Edge.')
  const m=await import('../media/mediabunny.min.mjs')
  const input=new m.Input({formats:m.ALL_FORMATS,source:new m.BlobSource(file)})
  let job,frames=0
  const stop=()=>job?.cancel().catch(()=>{})
  try {
    const track=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack()
    if(!track||!await track.canDecode())throw Error('Tento videokodek nelze v prohlížeči přečíst.')
    const duration=await input.computeDuration()
    if(!Number.isFinite(duration)||duration<=0||duration>900)throw Error('Vyber klip do 15 minut se známou délkou.')
    const iw=await track.getDisplayWidth(),ih=await track.getDisplayHeight()
    const {w:width,h:height,tiles,bitrate}=videoSize(iw,ih,config,duration)
    const w=width/config.scale,h=height/config.scale
    const original=ctx(canvas(w,h)),out=ctx(canvas(w,h))
    const noise=['noise','both'].includes(config.motion)?65:0
    const steady=['steady','both'].includes(config.motion)?75:0
    // State belongs to this conversion. Use media timestamps, not inference time.
    const filter=noise||steady?nightFilter():null
    const ac=await audio?.getCodec()
    const choices=ac==='opus'||ac==='vorbis'?['vp9','vp8','avc']:['avc','vp9','vp8']

    let target,ext,skew
    for(const codec of choices) {
      signal.throwIfAborted()
      if(!await m.canEncodeVideo(codec,{width,height,bitrate}))continue
      ext=codec==='avc'?'mp4':'webm'
      const format=codec==='avc'?new m.Mp4OutputFormat():new m.WebMOutputFormat()
      target=new m.BufferTarget()
      const output=new m.Output({format,target})
      job=await m.Conversion.init({input,output,tracks:'primary',tags:{},showWarnings:false,
        video:{width,height,fit:'fill',allowTransformationMetadata:false,codec,bitrate,
          forceTranscode:true,process:async sample=>{
            signal.throwIfAborted()
            sample.draw(original,0,0,w,h)
            let pixels=filter||!tiles?original.getImageData(0,0,w,h).data:null
            if(filter){
              const {crop}=filter(pixels,w,h,{noise,steady,time:sample.timestamp*1000,flicker:0})
              if(crop){
                const m=Math.max(crop.borderX,crop.borderY)
                out.putImageData(new ImageData(pixels,w,h),0,0)
                // Apply the same transform to the blend source and the model input.
                original.drawImage(out.canvas,(m+crop.x)*w,(m+crop.y)*h,w*(1-2*m),h*(1-2*m),0,0,w,h)
                pixels=original.getImageData(0,0,w,h).data
              }else original.putImageData(new ImageData(pixels,w,h),0,0)
            }
            if(tiles){
              const rendered=await tiled(original.canvas,config,process,()=>signal.throwIfAborted())
              status(++frames,Math.min(1,Math.max(0,sample.timestamp/duration)))
              return rendered
            }
            const frame=await process(pixels,w,h)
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
    if(target.buffer.byteLength>512*1048576)throw Error('Výstup překročil 512 MiB.')
    const check=new m.Input({formats:m.ALL_FORMATS,source:new m.BufferSource(target.buffer)})
    try {
      const sound=await check.getPrimaryAudioTrack()
      const picture=await check.getPrimaryVideoTrack()
      if(audio&&sound&&picture){
        const offset=async(a,v)=>await a.getFirstTimestamp()-await v.getFirstTimestamp()
        const end=async(a,v)=>await a.computeDuration()-await v.computeDuration()
        skew=Math.max(Math.abs(await offset(audio,track)-await offset(sound,picture)),
          Math.abs(await end(audio,track)-await end(sound,picture)))
        if(!Number.isFinite(skew)||skew>.25)throw Error('Změna synchronizace zvuku přesáhla 250 ms.')
      }
      if(!picture||await picture.getDisplayWidth()!==width||await picture.getDisplayHeight()!==height||
        Math.abs(await picture.computeDuration()-await track.computeDuration())>.25||audio&&(!sound||!await sound.computeDuration()||
        Math.abs(await sound.computeDuration()-await audio.computeDuration())>.25))
        throw Error('Kontrola stop po exportu selhala. Zkus jiný formát.')
    } finally {check.dispose()}
    return {blob:new Blob([target.buffer],{type:'video/'+ext}),ext,
      info:frames+' snímků · '+width+' × '+height+' · '+(audio?'se zvukem · změna odstupu stop '+Math.round(skew*1000)+' ms':'zdroj bez zvuku')}
  } finally {
    signal.removeEventListener('abort',stop)
    input.dispose()
  }
}
