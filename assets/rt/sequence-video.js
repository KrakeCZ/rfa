import {asRGGB,restoreBand} from './bayer.js'
import {openTemporal,previewRaw} from './temporal.js?v=p142'
import {nativeShape} from './sequences.js?v=color153'
import {readBayer} from '../lab/cfa.js?v=color153'
import {videoSize} from '../lab/video-size.js?v=sr103'
import {temporaryVideo} from '../lab/video-store.js?v=seq104'

// Each real frame becomes the centre exactly once, even for clips shorter than the window.
export async function* windows(source,count){
  if(![3,5,7].includes(count))throw Error('Neplatná délka okna.')
  const half=count>>1,queue=[]
  for await(const frame of source){
    if(!queue.length)queue.push(...Array(half).fill(frame))
    queue.push(frame)
    if(queue.length===count){yield queue.slice();queue.shift()}
  }
  for(let i=0;queue.length&&i<half;i++){
    queue.push(queue.at(-1))
    if(queue.length===count){yield queue.slice();queue.shift()}
  }
}

export const isJpegSeries=files=>files.some(f=>/\.(?:jpe?g|heic|heif)$/i.test(f.name))
export async function* negatives(files,fps,disk=false){
  const jpeg=isJpegSeries(files)
  if(jpeg&&(files.length<2||files.some(f=>!/^.+\.(?:jpe?g|heic|heif)$/i.test(f.name))))
    throw Error('BRVE · vyber alespoň dvě fotky JPG/JPEG nebo HEIF. Nemíchej je s DNG.')
  if(!(fps>=1&&fps<=60)||!files.length||(!disk&&files.length>900*fps)||
    new Set(files.map(f=>f.name)).size!==files.length||
    files.some(f=>(!jpeg&&!f.name.toLowerCase().endsWith('.dng'))||f.size>(jpeg?42:128)*1048576))
    throw Error('Vyber různě pojmenované DNG do 128 MiB nebo JPEG/HEIF do 42 MiB každý, 1–60 FPS a nad 15 minut zapni zápis na disk.')
  let identity,exposure,i=0
  if(jpeg){
    const {jpegFrames}=await import('./brve-jpeg.js?v=photo145')
    for await(const raw of jpegFrames(files))yield {raw,timestamp:i++/fps,duration:1/fps}
    return
  }
  for(const file of [...files].sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}))){
    const {decodeLossless:decode}=await import('../lab/lossless.js?v=astro144')
    const raw=await readBayer(await file.arrayBuffer(),file.name,{decode,color:i===0})
    nativeShape('brve',3,raw.w,raw.h)
    if(raw.w%4||raw.h%4)
      throw Error('BRVE video vyžaduje rozměry dělitelné čtyřmi.')
    if(i&&(raw.identity!==identity||raw.exposure!==exposure))
      throw Error(file.name+' · Liší se snímač, rozměry, ISO, expozice nebo kalibrace.')
    identity=raw.identity
    exposure=raw.exposure
    yield {raw:asRGGB(raw),timestamp:i++/fps,duration:1/fps}
  }
}

async function* decode(m,track,w,h,origin){
  const ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true})
  for await(const sample of new m.VideoSampleSink(track).samples()){
    const {timestamp,duration}=sample
    const rgb=new Uint8Array(w*h*3)
    try{
      sample.draw(ctx,0,0,w,h)
      const pixels=ctx.getImageData(0,0,w,h).data
      for(let i=0,j=0;i<pixels.length;i+=4){
        rgb[j++]=pixels[i];rgb[j++]=pixels[i+1];rgb[j++]=pixels[i+2]
      }
    }finally{sample.close()}
    yield {rgb,timestamp:timestamp-origin,duration}
  }
}

async function encoder(m,width,height,bitrate,ac){
  for(const codec of ['avc','vp9','vp8']){
    if(!await m.canEncodeVideo(codec,{width,height,bitrate}))continue
    for(const format of [new m.WebMOutputFormat(),new m.Mp4OutputFormat()]){
      if(!format.getSupportedVideoCodecs().includes(codec)||ac&&!format.getSupportedAudioCodecs().includes(ac))continue
      return {codec,format,ext:format instanceof m.WebMOutputFormat?'webm':'mp4'}
    }
  }
  throw Error('Chybí kompatibilní enkodér pro obraz a původní zvuk. Zkus jiné rozlišení nebo kodek.')
}

async function verify(m,blob,frames,audio,track,end,progress){
  const check=new m.Input({formats:m.ALL_FORMATS,source:new m.BlobSource(blob)})
  try{
    const video=await check.getPrimaryVideoTrack()
    let count=0
    for await(const packet of new m.EncodedPacketSink(video).packets()){
      if(++count%512===0)progress('Kontroluji export · '+count+' / '+frames,.99)
    }
    if(count!==frames||Math.abs(await video.computeDuration()-end)>.06)
      throw Error('Nesouhlasí počet nebo délka výstupních snímků.')
    if(audio){
      const sound=await check.getPrimaryAudioTrack()
      if(!sound)throw Error('Chybí zvuková stopa.')
      for(const method of ['getFirstTimestamp','computeDuration']){
        const delta=async(a,v)=>await a[method]()-await v[method]()
        if(Math.abs(await delta(sound,video)-await delta(audio,track))>.06)
          throw Error('Nesouhlasí synchronizace zvuku.')
      }
    }
  }finally{check.dispose()}
}

export async function sequenceVideo(family,file,inputs,{fps,count,limit,gpu,color,decoder,threads=1,disk=false,handle},progress){
  const raw=family==='brve',vsr=family==='realbasicvsr'
  if(!globalThis.VideoEncoder||(!raw&&!globalThis.VideoDecoder))throw Error('Pro video potřebuješ WebCodecs.')
  const m=await import('../media/mediabunny.min.mjs')
  const jpeg=raw&&isJpegSeries(inputs)
  const colors=raw&&!jpeg&&color&&await import('./dng-color.js?v=color153')
  if(disk&&!handle)throw Error('Chybí cílový soubor.')
  let matrix,temp,orientation
  let input,track,audio,source,size,graph,output,origin=0,duration
  try{
    if(raw){
      count=3
      const iterator=negatives(inputs,fps,disk)
      const first=await iterator.next()
      const {w,h,flipX,flipY}=first.value.raw
      orientation={flipX,flipY}
      // Lock the first white balance for the whole clip to prevent flicker.
      if(colors)matrix=colors.displayMatrix(first.value.raw.colorProfile())
      duration=inputs.length/fps
      if(Math.max(w,h)>7680||Math.min(w,h)>4320)throw Error('Výstup BRVE může mít nejvýše 3840 × 2160 px nebo na výšku.')
      size=videoSize(w/2,h/2,{size:'native',disk},duration)
      source=(async function*(){
        yield first.value
        first.value=null
        yield* iterator
      })()
    }else{
      if(inputs.length!==1||(!disk&&inputs[0].size>512*1048576)||![256,512,960,1920].includes(limit))
        throw Error('Vyber jedno video a velikost náhledu. Nad 512 MiB zapni zápis na disk.')
      input=new m.Input({formats:m.ALL_FORMATS,source:new m.BlobSource(inputs[0])})
      track=await input.getPrimaryVideoTrack()
      audio=await input.getPrimaryAudioTrack()
      if(!track||!await track.canDecode())throw Error('Nelze přečíst videostopu.')
      const tracks=audio?[track,audio]:[track]
      origin=await input.getFirstTimestamp(tracks)
      duration=await input.computeDuration(tracks)-origin
      if(!disk&&duration>900)throw Error('Nad 15 minut zapni zápis na disk.')
      size=videoSize(await track.getDisplayWidth(),await track.getDisplayHeight(),
        limit===1920?{size:'1080',disk}:{disk,bounds:{w:limit,h:limit}},duration)
      source=decode(m,track,size.w,size.h,origin)
      if(vsr){
        count=3
        size=videoSize(size.w,size.h,{disk,size:'sr'},duration)
      }
    }
    const {w,h,bitrate}=size
    const shape=vsr?[1,3,h/4,w/4,3]:nativeShape(family,count,raw?w*2:w,raw?h*2:h).input
    const ac=await audio?.getCodec()
    if(audio&&!ac)throw Error('Neznámý zvukový kodek.')
    const {format,codec,ext}=await encoder(m,w,h,bitrate,ac)
    if(disk)temp=await temporaryVideo(size.estimate,handle)
    progress('Ověřuji váhy a načítám model…',0)
    graph=await openTemporal(family,file,1,gpu,decoder,vsr?threads:1)
    if(temp)await temp.start(ext)
    const target=temp?new m.StreamTarget(temp.writable,{chunked:true,chunkSize:2**20}):new m.BufferTarget()
    output=new m.Output({format,target})
    const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d')
    const image=ctx.createImageData(w,Math.min(h,vsr?256:128))
    const video=new m.CanvasSource(canvas,{codec,bitrate})
    output.addVideoTrack(video)
    const sound=audio&&new m.EncodedAudioPacketSource(ac)
    if(sound)output.addAudioTrack(sound)
    await output.start()
    let frames=0,end=0,last=-Infinity
    const rgb=raw?new Float32Array(w*Math.min(h,128)*3):null
    let nextRow=0
    function writeRows(values,y){
      const rows=values.length/(w*(raw?4:3))
      if(y!==nextRow||!Number.isInteger(rows)||rows<1||rows>(vsr?256:128)||y+rows>h)
        throw Error('Neplatné pořadí nebo velikost pásů obrazu.')
      nextRow+=rows
      const outY=raw?restoreBand(values,w,h,4,y,orientation):y
      const band=rgb?.subarray(0,values.length/4*3)
      const pixels=matrix?colors.colorPreview(values,matrix,band):raw?previewRaw(values,band):values
      for(let i=0,j=0;i<pixels.length;){
        image.data[j++]=255*pixels[i++];image.data[j++]=255*pixels[i++]
        image.data[j++]=255*pixels[i++];image.data[j++]=255
      }
      ctx.putImageData(image,0,outY,0,0,w,rows)
    }
    async function pictures(){
      for await(const group of windows(source,count)){
        const {timestamp,duration:dt}=group[count>>1]
        if(!(timestamp>last&&dt>0))throw Error('Neplatné časování videa.')
        last=timestamp
        if(vsr&&!frames)progress('RealBasicVSR · první snímek včetně spuštění ONNX může trvat několik minut.',0)
        const packed=raw?{shape,sensors:group.map(f=>f.raw)}:{shape,images:group.map(f=>f.rgb)}
        nextRow=0
        await graph.render(packed,(tile,fraction)=>progress('Snímek '+(frames+1)+' · dlaždice '+tile,Math.min(.99,(timestamp+dt*fraction)/duration)),writeRows)
        if(nextRow!==h)throw Error('Model nedodal celý snímek. Aktualizuj uloženou aplikaci.')
        await video.add(timestamp,dt)
        end=timestamp+dt
        frames++
      }
      video.close()
      if(!frames||Math.abs(end-(raw?duration:await track.computeDuration()-origin))>.06)
        throw Error('Nelze přečíst celé video.')
    }
    async function music(){
      if(!sound)return
      const decoderConfig=await audio.getDecoderConfig()
      for await(const packet of new m.EncodedPacketSink(audio).packets()){
        await sound.add(packet.clone({timestamp:packet.timestamp-origin}),{decoderConfig})
      }
      sound.close()
    }
    await Promise.all([pictures(),music()])
    progress('Kontroluji export…',.99)
    await output.finalize()
    const type='video/'+ext
    const stored=await temp?.file()
    const blob=stored?stored.slice(0,stored.size,type):new Blob([target.buffer],{type})
    await verify(m,blob,frames,audio,track,end,progress)
    const info=family.toUpperCase()+(jpeg?' · RGB experiment':'')+' · '+frames+' snímků · '+w+' × '+h+' · '+codec+' · '+(ac||'bez zvuku')+(matrix?' · profil DNG':'')
    return {blob,ext,quality:graph.quality,info:info+(disk?' · zápis na disk':'')}
  }finally{
    if(output?.state==='started')await output.cancel().catch(()=>{})
    try{await temp?.dispose()}
    finally{
      try{input?.dispose()}finally{await graph?.close()}
    }
  }
}
