import {photoKind,isRaster} from './photo-format.js'
import {clipRGB} from './rgb-clip.js'
// FITS primary image only. Keep the arithmetic separate from the display stretch.
export function readFits(buffer,file) {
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
  const color=n('NAXIS')===3&&n('NAXIS3')===3&&/^'RGB *'$/.test(fields.get('CTYPE3'))
  if(!start||fields.get('SIMPLE')!=='T'||(!color&&n('NAXIS')!==2)||!method||fields.get('GROUPS')==='T')
    throw Error('Potřebuji nekomprimovaný 2D FITS nebo RGB FITS s obrazem v primární části.')
  const limit=file?52000000:color?4000000:8000000
  if(![w,h].every(x=>Number.isInteger(x)&&x>0&&x<=(file?16384:8192))||w*h>limit||start+step*w*h*(color?3:1)>(file?.size??buffer.byteLength))
    throw Error(file?'FITS je neúplný nebo přesahuje 52 Mpx či 16 384 px na straně.':'FITS je neúplný nebo větší než 8 Mpx (RGB 4 Mpx).')
  const scale=fields.has('BSCALE')?n('BSCALE'):1,zero=fields.has('BZERO')?n('BZERO'):0
  const blank=type>0?n('BLANK'):NaN
  if(!Number.isFinite(scale)||!Number.isFinite(zero))throw Error('Chybné měřítko FITS.')
  if(file){
    if(n('PCOUNT')>0||n('GCOUNT')>1)throw Error('Skupiny FITS nejsou podporovány.')
    return {w,h,color,step,bitpix:type,method,scale,zero,blank,exposure:n('EXPTIME'),
      sensor:fields.get('INSTRUME'),bayer:fields.get('BAYERPAT'),body:file.slice(start,start+step*w*h*(color?3:1))}
  }
  function sample(i){
    const v=view[method](start+i*step)
    return v===blank?NaN:v*scale+zero
  }
  const channels=color?Array.from({length:3},(_,c)=>{
    const plane=new Float64Array(w*h)
    for(let i=0;i<plane.length;i++)plane[i]=sample(i+c*w*h)
    return plane
  }):null
  return {w,h,bitpix:type,exposure:n('EXPTIME'),sensor:fields.get('INSTRUME'),bayer:fields.get('BAYERPAT'),
    channels,at:color?i=>.2126*channels[0][i]+.7152*channels[1][i]+.0722*channels[2][i]:sample}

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
async function decode(file,opt,role){
  const kind=await photoKind(file),fits=kind==='fits'
  if(opt.full&&fits)throw Error('Pro původní FITS použij Načíst a zprůměrovat.')
  const cap=fits?96:kind==='tiff'?320:256
  if(!file.size||file.size>cap*1048576)throw Error(role+' · Limit '+cap+' MiB.')
  if(fits){
    const image=readFits(await file.arrayBuffer())
    if(image.channels&&(opt.hdr||opt.dark||opt.bias||opt.flat))
      throw Error('RGB FITS vyžaduje vypnuté HDR a kalibrační snímky.')
    if(!image.channels&&opt.rgb)throw Error('Pro 2D FITS vypni RGB. Nemíchej jasové a RGB snímky.')
    return {...image,format:'fits'}
  }
  if(opt.hdr||opt.dark||opt.bias||opt.flat)throw Error('Kalibrace a expoziční HDR vyžadují původní FITS. Fotografie nemají ověřené údaje o snímači a EXPTIME.')
  const img=await new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./develop.js?v=full148',import.meta.url),{type:'module'})
    const timer=setTimeout(()=>end(null,'Vyvolání trvá příliš dlouho.'),120000)
    function end(data,error){
      clearTimeout(timer)
      worker.terminate()
      if(error)reject(Error(role+' · '+error))
      else resolve(data)
    }
    worker.onerror=()=>end(null,'Dekodér fotografie nelze spustit.')
    worker.onmessage=({data})=>end(data,data.error)
    worker.postMessage({file,kind,full:opt.full,stack:opt.rgb?'rgb':true,ev:0})
  })
  return {...img,format:kind,exposure:NaN,at:i=>img.values[i]}
}
export async function fullExport(files,opt,trim,notify=postMessage){
  if(!files.length||files.length>64)throw Error('Vyber 1 až 64 fotografií.')
  if(opt.cfa){
    const {mosaic}=await import('./bayer-file.js?v=report157')
    try{return await mosaic(files,opt,trim,notify)}
    catch(error){
      // Browsers can report a larger quota than a private session allows.
      if(!opt.handle||error.name!=='QuotaExceededError')throw error
      notify({stage:'Dočasné úložiště je plné, sestavuji FITS z bloků',fraction:0})
      return mosaic(files,{...opt,handle:null},trim,notify)
    }
  }
  if(opt.hdr||opt.reject||opt.sigma||trim)
    throw Error('Pro plný export vypni expoziční HDR a vyřazování snímků či pixelů.')
  if(opt.align||opt.bias||opt.dark||opt.flat||await photoKind(files[0])==='fits'){
    const {processFull}=await import('./registered-fits.js')
    return processFull(files,opt,notify,readFits,decode)
  }
  const {assemble}=await import('./full-fits.js')
  const frames=[],formats=new Set()
  let w,h,format
  for(const [i,file] of files.entries()){
    const role='Snímek '+(i+1)
    const img=await decode(file,opt,role)
    if(!i){
      w=img.w;h=img.h;format=img.format
      if(img.body.size*files.length>768*1048576)
        throw Error('Série přesahuje 768 MiB dekódovaných dat. Vyber méně snímků nebo jasový výstup.')
    }
    if(img.w!==w||img.h!==h)throw Error(role+' · '+img.w+' × '+img.h+' px, první má '+w+' × '+h+' px.')
    if(img.format!==format&&!(isRaster(format)&&isRaster(img.format)))
      throw Error(role+' · Kombinovat lze jen běžné fotografie JPEG, HEIF, PNG, WebP a AVIF.')
    frames.push(img.body)
    formats.add(img.format)
    notify({stage:role+' / '+files.length,fraction:(i+1)/files.length*.65})
  }
  const blob=await assemble(frames,w,h,opt.rgb,formats.size>1?'mixed':format,
    p=>notify({stage:'Počítám průměr',fraction:.65+.35*p}))
  return {blob,w,h,rgb:opt.rgb,used:frames.length}
}
export async function combine(files,progress,preview=false,trim=false,opt={}) {
  opt={...opt}
  const {stars,align,warp,clipped}=await import('./registration.js?v=200')
  const logs=[],frames=[],formats=new Set()
  if(opt.rgb&&trim)throw Error('Pro RGB vypni ořezaný průměr.')
  let rgb,loadSensor
  if(opt.cfa){
    if(opt.hdr)throw Error('Pro kalibraci DNG vypni expoziční HDR.')
    const {openBayer,calibrateFile}=await import('./bayer-file.js?v=report157')
    const bin=opt.bin??2
    const read=(file,role)=>openBayer(file,role,{bin,color:opt.rgb})
    const masters={}
    for(const key of ['bias','dark','flat'])if(opt[key])masters[key]=await read(opt[key],key)
    loadSensor=async(file,role)=>calibrateFile(await read(file,role),masters,opt.rgb,bin)
    logs.push('Bayer DNG · blok '+bin+' × '+bin+' · původní hodnoty snímače bez vyvážení bílé · '+(Object.keys(masters).join(', ')||'černá úroveň'))
  }
  let ref,reference,flat,dark,bias,flatMean=1,used=0
  if(opt.sigma&&(trim||files.length<5))throw Error('Pro sigma-clipping vypni ořez a vyber alespoň 5 snímků.')
  if(opt.hdr&&(!(opt.white>0)||!Number.isFinite(opt.white)))throw Error('Pro HDR nastav mez saturace.')
  function compatible(img,role){
    if(!!img.channels!==reference.color||
       (img.format!==reference.format&&!(isRaster(img.format)&&isRaster(reference.format))))
      throw Error(role+' · Nekombinuj běžné fotografie s FITS, RAW ani HDR. Zkontroluj také počet kanálů.')
    const size=x=>(x.width??x.w)+' × '+(x.height??x.h)+' px'
    if(size(img)!==size(reference))
      throw Error(role+' · '+size(img)+', první snímek má '+size(reference)+'. Vyber stejnou velikost a orientaci nebo převeď fotky jednotlivě.')
    if(img.format==='fits'&&img.bitpix!==reference.bitpix)throw Error(role+' · Odlišný BITPIX ve FITS.')
    if(img.w!==w||img.h!==h||img.sensor!==reference.sensor||img.bayer!==reference.bayer)
      throw Error(role+' · Nesouhlasí rozměry, snímač nebo Bayerova maska.')
    if(img.bayer&&opt.align)throw Error('Před zarovnáním převeď Bayer na jasový obraz.')
  }
  async function calibration(file,role){
    if(!file)return
    const data=await decode(file,opt,role)
    compatible(data,role)
    if(!(data.exposure>=0&&Number.isFinite(data.exposure)))logs.push(role+' · Chybí platný EXPTIME.')
    return data
  }
  let nextPreview=0
  if(!files.length||files.length>64)throw Error('Vyber 1 až 64 souborů.')
  if(trim&&files.length<3)throw Error('Pro vynechání krajních hodnot vyber nejméně tři expozice.')
  let w,h,mean,count,min,max
  for(let j=0;j<files.length;j++){
    const img=loadSensor?await loadSensor(files[j],'Snímek '+(j+1)):await decode(files[j],opt,'Snímek '+(j+1))
    if(!j&&img.format==='fits'&&img.channels){
      if(trim)throw Error('Pro RGB FITS vypni ořezaný průměr.')
      opt.rgb=true
      logs.push('RGB FITS · tři barevné roviny')
    }
    if(!j&&loadSensor)logs.push('EXPTIME '+img.exposure+' s · '+img.w+' × '+img.h)
    if(!j&&!loadSensor&&img.format!=='fits'){
      logs.push(img.format.toUpperCase()+(opt.rgb?' · RGB FITS':' · jasový FITS')+' · bez EXPTIME · '+img.width+' × '+img.height+' → '+img.w+' × '+img.h+' · blok '+img.bin+' × '+img.bin)
      if(isRaster(img.format))logs.push('8bitový převod sRGB, pouze orientační jas.')
    }
    if(img.format==='fits'&&!(Number.isFinite(img.exposure)&&img.exposure>0))logs.push((j+1)+' · Chybí platný EXPTIME.')
    if(!mean) {
      w=img.w;h=img.h
      reference={w,h,color:!!img.channels,width:img.width,height:img.height,bin:img.bin,format:img.format,
        sensor:img.sensor,bayer:img.bayer,bitpix:img.bitpix,exposure:img.exposure}
      if(opt.sigma&&w*h*files.length>16000000)throw Error('Sigma-clipping podporuje součet do 16 Mpx.')
      if(!loadSensor){
        bias=await calibration(opt.bias,'Bias')
        dark=await calibration(opt.dark,'Dark')
        flat=await calibration(opt.flat,'Flat')
      }
      if(flat){
        let sum=0,n=0
        for(let i=0;i<w*h;i++){
          const v=flat.at(i)-(bias?.at(i)??0)
          if(v>0&&Number.isFinite(v)){sum+=v;n++}
        }
        if(!n)throw Error('Neplatný flat.')
        flatMean=sum/n
      }
      if(opt.rgb)rgb=Array.from({length:3},()=>new Float64Array(w*h))
      mean=new Float64Array(w*h)
      count=new Uint8Array(w*h)
      if(trim){
        if(w*h>4000000)throw Error('Ořezaný průměr je do 4 Mpx. Pro větší obraz vypni vynechání krajních hodnot.')
        min=new Float64Array(w*h).fill(Infinity)
        max=new Float64Array(w*h).fill(-Infinity)
      }
    }
    compatible(img,'Snímek '+(j+1))
    formats.add(img.format)
    if(opt.hdr&&!(img.exposure>0&&Number.isFinite(img.exposure)))throw Error('Pro HDR musí mít všechny snímky EXPTIME.')
    if(dark&&(!Number.isFinite(dark.exposure)||!(dark.exposure>0)||dark.exposure!==img.exposure))throw Error('Dark vyžaduje stejný EXPTIME jako snímek.')
    if(!opt.hdr&&(Number.isFinite(reference.exposure)||Number.isFinite(img.exposure))&&img.exposure!==reference.exposure)
      throw Error('Pro různé expoziční časy použij HDR.')
    const calibrated=i=>{
      const value=img.at(i)
      if(opt.hdr&&value>=opt.white)return NaN
      const base=bias?.at(i)??0
      const gain=flat?(flat.at(i)-base)/flatMean:1
      return gain>0?(value-(dark?.at(i)??base))/gain/(opt.hdr?img.exposure:1):NaN
    }
    let pixels,channels=img.channels
    if(opt.align||opt.sigma||opt.reject)pixels=Float32Array.from({length:w*h},(_,i)=>calibrated(i))
    if(opt.align||opt.reject){
      const points=stars(pixels,w,h)
      const sharp=points.reduce((s,p)=>s+p.sharp,0)/points.length
      if(!ref){
        if(points.length<3)throw Error('První snímek potřebuje alespoň tři výrazné hvězdy.')
        ref={points,sharp}
      }
      const fit=opt.align&&j?align(ref.points,points):null
      if(opt.reject&&!(sharp>=ref.sharp*.65)||opt.align&&j&&!fit){
        logs.push((j+1)+' · vynecháno · '+(fit||!opt.align?'ostrost':'shoda hvězd'))
        progress(j+1,files.length)
        continue
      }
      if(fit){
        pixels=warp(pixels,w,h,fit)
        if(rgb)channels=channels.map(channel=>warp(channel,w,h,fit))
      }
      logs.push((j+1)+' · '+points.length+' hvězd'+(fit?' · posun '+fit.dx.toFixed(2)+' / '+fit.dy.toFixed(2)+' px · '+(Math.atan2(fit.s,fit.c)*180/Math.PI).toFixed(2)+'°':''))
    }
    used++
    if(opt.sigma)frames.push(rgb?channels:pixels)
    for(let i=0;i<mean.length;i++){
      const v=pixels?pixels[i]:calibrated(i)
      if(!Number.isFinite(v))continue
      if(rgb){
        if(!Number.isFinite(channels[0][i]+channels[1][i]+channels[2][i]))continue
        for(let c=0;c<3;c++)rgb[c][i]+=(channels[c][i]-rgb[c][i])/(count[i]+1)
      }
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
  if(used<(opt.sigma?5:trim?3:1))throw Error('Po vyřazení nezůstalo dost snímků.')
  if(opt.sigma&&rgb){
    logs.push('RGB sigma · '+clipRGB(frames,rgb,count,opt.simd))
    for(let i=0;i<w*h;i++)mean[i]=.2126*rgb[0][i]+.7152*rgb[1][i]+.0722*rgb[2][i]
  }else if(opt.sigma)for(let i=0;i<w*h;i++){
    const values=frames.map(f=>f[i]).filter(Number.isFinite)
    clipped(values)
    count[i]=values.length
    mean[i]=values.reduce((a,b)=>a+b,0)/values.length
  }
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
  let black=samples[Math.floor(samples.length*.005)]
  let white=samples[Math.floor(samples.length*.999)]
  if(white===black){
    for(const value of mean)if(Number.isFinite(value)){
      black=Math.min(black,value)
      white=Math.max(white,value)
    }
  }
  const span=white-black||1
  const rgba=new Uint8ClampedArray(w*h*4).fill(255)
  for(let i=0;i<mean.length;i++){
    const j=((h-1-Math.floor(i/w))*w+i%w)*4
    if(rgb){
      const gain=mean[i]>0?255*Math.asinh(15*Math.max(0,mean[i]-black)/(white>black?span:1))/Math.asinh(15)/mean[i]:0
      for(let c=0;c<3;c++)rgba[j+c]=white>black?rgb[c][i]*gain:255*rgb[c][i]
    }else rgba[j]=rgba[j+1]=rgba[j+2]=255*Math.asinh(15*(mean[i]-black)/span)/Math.asinh(15)
  }
  // New minimal FITS file. Do not copy stale calibration, pointing or personal metadata.
  const cards={SIMPLE:'T',BITPIX:-64,NAXIS:2,NAXIS1:w,NAXIS2:h,NCOMBINE:used}
  if(rgb)Object.assign(cards,{NAXIS:3,NAXIS3:3,CTYPE3:"'RGB'"})
  if(reference.format!=='fits'){
    if(formats.size>1)logs[0]=[...formats].join(' + ').toUpperCase()+logs[0].slice(reference.format.length)
    cards.SRCFMT="'"+(formats.size>1?'MIXED':reference.format.toUpperCase())+"'"
    cards.BINNING=reference.bin
  }
  if(!opt.hdr&&Number.isFinite(reference.exposure))cards.EXPTIME=reference.exposure
  if(opt.hdr)cards.BUNIT="'ADU/s'"
  if(opt.sigma)cards.COMBINE="'SIGMA'"
  if(trim)cards.COMBINE="'TRIMMEAN'"
  const header=Object.entries(cards).map(([k,v])=>(k.padEnd(8)+'= '+String(v).padStart(20)).padEnd(80)).join('')+'END'
  const fits=new ArrayBuffer(2880+Math.ceil(mean.byteLength*(rgb?3:1)/2880)*2880)
  new Uint8Array(fits).set(new TextEncoder().encode(header.padEnd(2880)))
  const data=new DataView(fits,2880)
  let offset=0
  for(const channel of rgb||[mean]){
    for(let i=0;i<channel.length;i++,offset+=8)data.setFloat64(offset,count[i]?channel[i]:NaN)
  }
  return {rgba,w,h,fits,trim,used,logs,coverage:count,rgb:!!rgb}
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope)self.onmessage=async({data})=>{
  try {
    if(data.opt.full)return postMessage(await fullExport(data.files,data.opt,data.trim))
    const result=await combine(data.files,(done,total,draft)=>
      postMessage({done,total,draft},draft?[draft.pixels.buffer]:[]),data.preview,data.trim,data.opt)
    postMessage(result,[result.rgba.buffer,result.fits,result.coverage.buffer])
  }catch(e){postMessage({error:e.message})}
}
