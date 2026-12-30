import {nightFilter} from '../live/night.js?v=1'
import {videoSize} from './video-size.js?v=sr103'
import {canvas,ctx,tiled} from './tiles.js?v=run115'

export async function video(file,config,process,signal,status) {
  if(!file||!Number.isSafeInteger(file.size)||file.size<=0)throw Error('Vyber neprázdné video.')
  if(!config.disk&&file.size>512*1048576)throw Error('Pro video nad 512 MiB zapni průběžný zápis na disk.')
  if(config.resume){
    const {resumeVideo}=await import('./video-resume.js?v=run115')
    return resumeVideo(file,config,signal,cache=>convert(file,config,process,signal,status,cache))
  }
  return convert(file,config,process,signal,status)
}

async function convert(file,config,process,signal,status,cache){
  const disk=config.disk
  if(!globalThis.VideoDecoder||!globalThis.VideoEncoder)throw Error('Chybí dekodér nebo enkodér WebCodecs. Zkus aktuální Chrome nebo Edge.')
  const m=await import('../media/mediabunny.min.mjs')
  const input=new m.Input({formats:m.ALL_FORMATS,source:new m.BlobSource(file)})
  let job,frames=0,temp,retained=false
  const stop=()=>job?.cancel().catch(()=>{})
  try {
    const track=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack()
    if(!track||!await track.canDecode())throw Error('Tento videokodek nelze v prohlížeči přečíst.')
    const duration=await input.computeDuration()
    if(!Number.isFinite(duration)||duration<=0||(!disk&&duration>900))throw Error(disk?'Vyber klip se známou délkou.':'Pro video nad 15 minut zapni průběžný zápis na disk.')
    const iw=await track.getDisplayWidth(),ih=await track.getDisplayHeight()
    const {w:width,h:height,tiles,bitrate,estimate}=videoSize(iw,ih,config,duration)
    if(disk)temp=await (await import('./video-store.js?v=long102')).temporaryVideo(estimate)
    if(cache&&temp)cache.limitGrowth(temp.cacheBudget)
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
      const format=codec==='avc'?new m.Mp4OutputFormat(disk?{fastStart:false}:{}):new m.WebMOutputFormat()
      target=disk?new m.StreamTarget(temp.writable,{chunked:true,chunkSize:2**20}):new m.BufferTarget()
      const output=new m.Output({format,target})
      job=await m.Conversion.init({input,output,tracks:'primary',tags:{},showWarnings:false,
        video:{width,height,fit:'fill',allowTransformationMetadata:false,codec,bitrate,
          forceTranscode:true,process:async sample=>{
            signal.throwIfAborted()
            const saved=await cache?.load(frames,sample.timestamp,width,height)
            if(saved&&!filter){
              status(++frames,Math.min(1,Math.max(0,sample.timestamp/duration)),cache.full)
              return saved
            }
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
            // Replay temporal filters even on hits to reconstruct their history.
            const finish=async canvas=>{
              if(cache&&!saved)await cache.save(frames,sample.timestamp,canvas)
              signal.throwIfAborted()
              status(++frames,Math.min(1,Math.max(0,sample.timestamp/duration)),cache?.full)
              return canvas
            }
            if(saved)return finish(saved)
            if(tiles){
              const rendered=await tiled(original.canvas,config,process,(done,total)=>{
                signal.throwIfAborted()
                if(config.kind==='sr'&&done<total)
                  status(frames+1,Math.min(1,Math.max(0,sample.timestamp/duration)),cache?.full,done+' / '+total)
              })
              return finish(rendered)
            }
            const frame=await process(pixels,w,h)
            out.putImageData(new ImageData(frame.pixels,w,h),0,0)
            out.globalAlpha=1-config.tuning.strength/100
            out.drawImage(original.canvas,0,0)
            out.globalAlpha=1
            return finish(out.canvas)
          }}})
      if(job.isValid&&!job.discardedTracks.length)break
      job=null
    }
    if(!job)throw Error('Není dostupný export se všemi hlavními stopami. Zkus jiný prohlížeč nebo kodek.')
    signal.throwIfAborted()
    if(temp)await temp.start(ext)
    signal.throwIfAborted()
    signal.addEventListener('abort',stop,{once:true})
    const started=performance.now()
    await job.execute()
    const elapsed=(performance.now()-started)/1000
    signal.throwIfAborted()
    const fileOut=temp?await temp.file():null
    if(!frames||!(fileOut?.size||target.buffer?.byteLength))throw Error('Chybí obraz ve výstupu.')
    if(!temp&&target.buffer.byteLength>512*1048576)throw Error('Výstup překročil 512 MiB.')
    const check=new m.Input({formats:m.ALL_FORMATS,source:temp?new m.BlobSource(fileOut):new m.BufferSource(target.buffer)})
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
    signal.throwIfAborted()
    retained=true
    return {dispose:temp?.dispose,blob:fileOut||new Blob([target.buffer],{type:'video/'+ext}),ext,
      info:frames+' snímků · '+width+' × '+height+' · '+(bitrate/1e6).toFixed(1)+' Mb/s cíl · '+(frames/duration).toFixed(2)+' sn./s média · '+(frames/elapsed).toFixed(2)+' sn./s výpočtu · '+(audio?'se zvukem · změna odstupu stop '+Math.round(skew*1000)+' ms':'zdroj bez zvuku')}
  } catch(error) {
    if(error?.name==='QuotaExceededError')throw Error('Prohlížeči došlo místo. Uvolni úložiště nebo sniž datový tok.')
    throw error
  } finally {
    signal.removeEventListener('abort',stop)
    if(temp&&!retained)await temp.dispose()
    input.dispose()
  }
}
