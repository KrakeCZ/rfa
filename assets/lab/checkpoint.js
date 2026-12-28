import {canvas,ctx} from './tiles.js?v=5'

const name='rfa-bigtiff'
const encode=value=>new TextEncoder().encode(JSON.stringify(value))
async function digest(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
}
export function exclusive(action){
  return navigator.locks.request(name,{ifAvailable:true},lock=>{
    if(!lock)throw Error('S obnovou BigTIFF už pracuje jiná karta.')
    return action()
  })
}
export async function discard(){
  const root=await navigator.storage.getDirectory()
  try{await root.removeEntry(name,{recursive:true})}
  catch(e){if(e.name!=='NotFoundError')throw e}
}
async function write(dir,key,data){
  const file=await dir.getFileHandle(key,{create:true})
  const out=await file.createWritable()
  try{await out.write(data);await out.close()}
  catch(e){await out.abort().catch(()=>{});throw e}
}
async function read(dir,key){
  try{return await (await dir.getFileHandle(key)).getFile()}
  catch(e){if(e.name!=='NotFoundError')throw e}
}
// Bound the canvas and Web Crypto copies even for panoramas.
async function fingerprint(img,width,height,signal){
  const side=1024,part=ctx(canvas(side,side)),hashes=[]
  for(let y=0;y<height;y+=side)for(let x=0;x<width;x+=side){
    signal.throwIfAborted()
    const w=Math.min(side,width-x),h=Math.min(side,height-y)
    part.clearRect(0,0,w,h)
    part.drawImage(img,x,y,w,h,0,0,w,h)
    hashes.push(await digest(part.getImageData(0,0,w,h).data))
  }
  return digest(encode([width,height,hashes]))
}
export async function checkpoint(img,c,l,signal,status){
  if(c.accelerator!=='wasm')throw Error('Pro obnovu BigTIFF vyber pro export CPU.')
  status('Ověřuji zdroj a nastavení obnovy…')
  const source=await fingerprint(img,l.width/l.scale,l.height/l.scale,signal)
  const model=c.file?await digest(await c.file.arrayBuffer()):c.kind
  const id=await digest(encode(['1.4.0',source,model,c.kind,c.w,c.h,c.edge,l,c.frameTuning,c.policy]))
  signal.throwIfAborted()
  const root=await navigator.storage.getDirectory()
  const dir=await root.getDirectoryHandle(name,{create:true})
  const old=await read(dir,'job')
  const space=await navigator.storage.estimate()
  if(old&&old.size&& (old.size!==64||await old.text()!==id))
    throw Error('Rozpracovaný BigTIFF má jiný zdroj, model, verzi nebo nastavení. Obnov původní volby nebo smaž pracovní data.')
  if(!old?.size){
    if(space.quota-space.usage<l.bytes+4096*l.count)throw Error('Málo místa pro obnovu. Zkus přímý zápis bez obnovy.')
    await write(dir,'job',id)
  }
  return {
    hits:0,
    async load(n){
      const file=await read(dir,String(n))
      if(file?.size!==l.block+64)return
      const bytes=new Uint8Array(await file.arrayBuffer()),rgb=bytes.subarray(64)
      const hash=await digest(rgb)
      if(await digest(encode([id,n,hash]))!==new TextDecoder().decode(bytes.subarray(0,64)))return
      this.hits++
      return rgb
    },
    async save(n,rgb){
      const tag=await digest(encode([id,n,await digest(rgb)]))
      await write(dir,String(n),new Blob([tag,rgb]))
    }
  }
}
