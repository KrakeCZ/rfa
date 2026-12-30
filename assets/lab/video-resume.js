// One private checkpoint at a time. Never reuse results under a different
// source, model, UI build, output geometry, timestamp or processing policy.
const name='vision-video-resume'
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  b=>b.toString(16).padStart(2,'0')).join('')

async function fingerprint(file,signal){
  if(!file)return null
  const chunks=[file.size]
  const step=8*1048576
  for(let i=0;i<file.size;i+=step){
    signal.throwIfAborted()
    chunks.push(await digest(await file.slice(i,i+step).arrayBuffer()))
  }
  return chunks
}
async function exclusive(action){
  return navigator.locks.request(name,{ifAvailable:true},async lock=>{
    if(!lock)throw Error('Obnovu videa používá jiná karta.')
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open(name,1)
      r.onupgradeneeded=()=>r.result.createObjectStore('frames')
      r.onsuccess=()=>resolve(r.result)
      r.onerror=()=>reject(r.error)
    })
    const tx=(action,mode='readonly')=>new Promise((resolve,reject)=>{
      const t=db.transaction('frames',mode)
      const request=action(t.objectStore('frames'))
      t.oncomplete=()=>resolve(request.result)
      t.onabort=()=>reject(t.error||Error('Zápis snímku selhal.'))
    })
    try{return await action(tx)}finally{db.close()}
  })
}
export const discardVideo=()=>exclusive(tx=>tx(s=>s.clear(),'readwrite'))

export async function resumeVideo(file,c,signal,convert){
  return exclusive(async tx=>{
    const source=await fingerprint(file,signal),model=await fingerprint(c.file,signal)
    const {kind,hash,w,h,scale,tuning,frameTuning,accelerator,policy,size,bounds,customWidth,customHeight,lock,motion,build}=c
    const key=await digest(new TextEncoder().encode(JSON.stringify([1,source,model,kind,hash,w,h,scale,
      tuning,frameTuning,accelerator,policy,size,bounds,customWidth,customHeight,lock,motion,build])))
    const previous=await tx(s=>s.get('key'))
    if(previous&&previous!==key)throw Error('Uložené video má jiný obsah, model, sestavení nebo nastavení. Obnov původní volby nebo smaž uložené snímky.')
    if(!previous)await tx(s=>s.put(key,'key'),'readwrite')
    let hits=0,full=false,bytes=await tx(s=>s.get('bytes'))||0
    let limit=2**31
    let pending
    const cache={
      limitGrowth(room){limit=Math.min(limit,bytes+room)},
      async load(index,time,width,height){
        const row=await tx(s=>s.get(index))
        if(!row||row.time!==time||row.width!==width||row.height!==height)return null
        try{
          if(await digest(await row.png.arrayBuffer())!==row.sum)return null
          const bitmap=await createImageBitmap(row.png)
          try{
            if(bitmap.width!==width||bitmap.height!==height)return null
            const canvas=Object.assign(document.createElement('canvas'),{width,height})
            canvas.getContext('2d').drawImage(bitmap,0,0)
            hits++
            return canvas
          }finally{bitmap.close()}
        }catch{return null}
      },
      async save(index,time,canvas){
        // toBlob snapshots the current canvas synchronously. Bound the queue
        // to one snapshot and drain before clearing or closing the database.
        await pending
        signal.throwIfAborted()
        pending=storeFrame(index,time,canvas)
        pending.catch(()=>{})
      },
      get full(){return full}
    }
    async function storeFrame(index,time,canvas){
      if(full||bytes>=limit){full=true;return}
      try{
        const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
        if(!png||bytes+png.size>limit){full=true;return}
        const sum=await digest(await png.arrayBuffer())
        signal.throwIfAborted()
        bytes+=png.size
        await tx(s=>{
          s.put(bytes,'bytes')
          return s.put({time,png,sum,width:canvas.width,height:canvas.height},index)
        },'readwrite')
      }catch{signal.throwIfAborted();full=true}
    }
    let result
    try{
      try{result=await convert(cache)}finally{await pending}
      signal.throwIfAborted()
    }catch(error){
      await result?.dispose?.()
      throw error
    }
    result.info+=' · obnoveno '+hits
    try{await tx(s=>s.clear(),'readwrite')}
    catch{result.info+=' · uložené snímky smaž ručně'}
    return result
  })
}
