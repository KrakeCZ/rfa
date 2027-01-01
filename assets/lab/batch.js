import {photoKind,isRaster,bitmapFor} from './photo-format.js'
import {layout,render} from './large.js?v=run115'
import {canvas,ctx,tiled,checkSize} from './tiles.js?v=run115'

export function develop(file,ev,signal,roll=false,linear=false,extended=false){
  signal.throwIfAborted()
  if(!file?.size||file.size>(extended?256:128)*1048576)throw Error('Vyber neprázdný soubor do '+(extended?256:128)+' MiB.')
  return new Promise((resolve,reject)=>{
    const worker=new Worker('./assets/lab/develop.js?v=photo145',{type:'module'})
    const stop=()=>finish(signal.reason)
    const timer=setTimeout(()=>finish(Error('Vypršel čas pro vyvolání snímku.')),90000)
    function finish(error,img){
      clearTimeout(timer)
      signal.removeEventListener('abort',stop)
      worker.terminate()
      if(error)reject(error)
      else resolve(img)
    }
    signal.addEventListener('abort',stop,{once:true})
    worker.onerror=()=>finish(Error('Dekodér nelze spustit. Aktualizuj offline balíček.'))
    worker.onmessage=({data:{w,h,rgba,error,tiff}})=>{
      if(error)return finish(Error(error))
      if(tiff)return finish(null,{tiff,w,h})
      try{
        const img=canvas(w,h)
        ctx(img).putImageData(new ImageData(rgba,w,h),0,0)
        finish(null,img)
      }catch(e){finish(e)}
    }
    worker.postMessage({file,ev,roll,linear,extended})
  })
}

// Stored ZIP entries. PNGs are already compressed. Keep the payloads as
// Blobs, reading just one stream chunk at a time for the CRC.
const crcTable=Uint32Array.from({length:256},(_,c)=>{
  for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)
  return c
})
async function checksum(blob,signal){
  const reader=blob.stream().getReader()
  let c=-1
  try{
    while(true){
      signal.throwIfAborted()
      const {done,value}=await reader.read()
      if(done)return ~c
      for(const b of value)c=(c>>>8)^crcTable[(c^b)&255]
    }
  }finally{reader.releaseLock()}
}
function header(signature,size){
  const view=new DataView(new ArrayBuffer(size))
  view.setUint32(0,signature,true)
  return {bytes:view.buffer,u16:(i,v)=>view.setUint16(i,v,true),u32:(i,v)=>view.setUint32(i,v,true)}
}
export function splitZip(limit=512*1048576){
  const parts=[]
  let current=zip()
  return {
    async add(name,blob,signal){
      const size=blob.size+76+2*new TextEncoder().encode(name).length
      if(size+22>limit)throw Error('Jediný výsledek překračuje velikost ZIPu.')
      if(current.size+size>limit){
        parts.push(current.finish())
        current=zip()
      }
      await current.add(name,blob,signal)
    },
    finish(){return current.size>22?[...parts,current.finish()]:parts}
  }
}
function zip(){
  const local=[],central=[]
  let offset=0,length=0,n=0
  return {
    get size(){return offset+length+22},
    async add(name,blob,signal){
      const id=new TextEncoder().encode(name)
      const crc=await checksum(blob,signal)
      const a=header(0x04034b50,30),b=header(0x02014b50,46)
      a.u16(4,20)
      a.u16(6,0x800)
      a.u16(12,33)
      a.u32(14,crc)
      a.u32(18,blob.size)
      a.u32(22,blob.size)
      a.u16(26,id.length)
      b.u16(4,20)
      new Uint8Array(b.bytes).set(new Uint8Array(a.bytes,4),6)
      b.u32(42,offset)
      local.push(a.bytes,id,blob)
      central.push(b.bytes,id)
      offset+=30+id.length+blob.size
      length+=46+id.length
      n++
    },
    finish(){
      const end=header(0x06054b50,22)
      end.u16(8,n)
      end.u16(10,n)
      end.u32(12,length)
      end.u32(16,offset)
      return new Blob([...local,...central,end.bytes],{type:'application/zip'})
    }
  }
}
export async function batch(files,ev,c,engine,signal,status,list,roll=false,control){
  const archive=splitZip()
  let ok=0
  list.replaceChildren()
  for(const [i,file] of files.entries()){
    signal.throwIfAborted()
    await control.wait()
    signal.throwIfAborted()
    let img,out
    const row=document.createElement('li')
    row.textContent=file.name+' · zpracovávám…'
    list.append(row)
    const prefix=(i+1)+' / '+files.length+' · '+file.name
    const saved=await control.checkpoint?.load(i)
    signal.throwIfAborted()
    if(saved){
      await archive.add(saved.name,saved.png,signal)
      ok++
      row.textContent=saved.name+' · obnoveno'
      status(prefix+' · obnoveno',(i+1)/files.length)
      continue
    }
    let entry
    try{
      status(prefix+' · načítám…',i/files.length)
      if(!file.size||file.size>128*1024*1024)throw Error('Soubor je prázdný nebo přesahuje 128 MiB.')
      const kind=await photoKind(file)
      img=isRaster(kind)?await bitmapFor(file,kind,undefined,signal):await develop(file,ev,signal,roll)
      signal.throwIfAborted()
      const process=async(...args)=>{await control.wait();signal.throwIfAborted();return engine.process(...args)}
      const progress=(a,b)=>status(prefix+' · '+a+' / '+b+' · '+engine.backend,(i+a/b)/files.length)
      if(control.directory){
        const l=layout(img.width,img.height,{...c,scale:1},true)
        const name=String(i+1).padStart(3,'0')+'-'+file.name.replace(/[^\p{L}\p{N} _-]/gu,'_').slice(0,60)+'.tif'
        const handle=await control.directory.getFileHandle(name,{create:true})
        let stream
        try{
          stream=await handle.createWritable()
          await render(img,{...c,scale:1},process,progress,signal,l,stream)
          signal.throwIfAborted()
          await stream.close()
        }catch(e){
          try{await stream?.abort()}catch{}
          try{await control.directory.removeEntry(name)}catch{}
          throw e
        }
        ok++
        row.textContent=name+' · '+l.width+' × '+l.height+' · BigTIFF'
        continue
      }
      checkSize(img.width,img.height)
      out=await tiled(img,c,process,progress)
      signal.throwIfAborted()
      const png=await new Promise(resolve=>out.toBlob(resolve,'image/png'))
      if(!png)throw Error('Nelze vytvořit PNG.')
      const base=file.name.replace(/\.[^.]*$/,'').replace(/[^\p{L}\p{N} _-]/gu,'_').slice(0,80)
      const name=String(i+1).padStart(3,'0')+'-'+(base||'foto')+'.png'
      await archive.add(name,png,signal)
      entry={name,png}
      ok++
      row.textContent=name+' · '+out.width+' × '+out.height+' · '+engine.backend
    }catch(e){
      signal.throwIfAborted()
      row.textContent=file.name+' · přeskočeno · '+e.message+' '
      const retry=document.createElement('button')
      retry.textContent='Opakovat tento soubor'
      retry.onclick=()=>control.retry(file)
      row.append(retry)
    }finally{
      if(img?.close)img.close()
      else if(img)img.width=0
      if(out)out.width=0
    }
    // A storage failure must stop the run, not mark a valid image as bad.
    if(entry)await control.checkpoint?.save(i,entry)
  }
  if(!ok)throw Error('Dávka nemá žádný platný výsledek. Zkontroluj seznam.')
  return {parts:archive.finish(),ok}
}
