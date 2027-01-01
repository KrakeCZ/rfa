// Some phone pickers supply an empty MIME or rename transcoded images.
export async function photoKind(file){
  const b=new Uint8Array(await file.slice(0,128).arrayBuffer())
  const s=String.fromCharCode(...b)
  if(s.startsWith('SIMPLE  ='))return 'fits'
  if(b[0]===255&&b[1]===216&&b[2]===255)return 'jpeg'
  if(b.slice(0,8).join()==='137,80,78,71,13,10,26,10')return 'png'
  if(s.startsWith('RIFF')&&s.slice(8,12)==='WEBP')return 'webp'
  if(s.slice(4,8)==='ftyp'){
    const end=Math.min(b.length,new DataView(b.buffer).getUint32(0))
    const brands=[s.slice(8,12)]
    for(let i=16;i+4<=end;i+=4)brands.push(s.slice(i,i+4))
    if(brands.includes('crx '))return 'cr3'
    if(brands.some(x=>/^(avif|avis)$/.test(x)))return 'avif'
    if(brands.some(x=>/^(hei[cxsm]|hev[cxsm]|mif1|msf1)$/.test(x)))return 'heif'
  }
  if(s.startsWith('#?RADIANCE')||s.startsWith('#?RGBE'))return 'hdr'
  const ext=file.name?.split('.').pop().toLowerCase()
  if(ext==='tif'||ext==='tiff')return 'tiff'
  if(/^(raw|dng|cr2|cr3|nef|arw|raf|rw2|orf|pef|hdr)$/.test(ext))return ext
  if(ext==='jpg'||ext==='jpeg')throw Error('Neplatná hlavička JPEG.')
  throw Error('Neznámý formát fotografie.')
}
export const isRaster=kind=>['jpeg','png','webp','avif','heif'].includes(kind)

export async function bitmapFor(file,kind,decode=globalThis.createImageBitmap?.bind(globalThis),signal){
  if(!isRaster(kind))throw Error('Vyber JPEG, HEIF, PNG, WebP nebo AVIF.')
  const blob=file.slice(0,file.size,'image/'+kind)
  if(decode){
    try{return await decode(blob)}catch{}
  }
  if(kind!=='heif')throw Error('Fotografii nelze dekódovat.')
  signal?.throwIfAborted()
  const {pixels,w,h}=await new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./heif-worker.js',import.meta.url),{type:'module'})
    const stop=()=>finish(null,signal.reason)
    const timer=setTimeout(()=>finish(null,Error('Vypršel čas pro HEIF.')),90000)
    function finish(data,error){
      clearTimeout(timer)
      signal?.removeEventListener('abort',stop)
      worker.terminate()
      if(error)reject(error)
      else resolve(data)
    }
    signal?.addEventListener('abort',stop,{once:true})
    worker.onerror=()=>finish(null,Error('Nelze spustit dekodér HEIF.'))
    worker.onmessage=({data})=>finish(data,data.error&&Error(data.error))
    worker.postMessage(file)
  })
  return createImageBitmap(new ImageData(pixels,w,h))
}
