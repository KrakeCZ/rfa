// One opt-in snapshot per installation. Store inputs and PNGs separately so
// checkpointing one image never serializes the whole batch a second time.
const scope='vision-batch:'+new URL('.',location.href).pathname
function open(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(scope,1)
    request.onupgradeneeded=()=>request.result.createObjectStore('queue')
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
}
async function transaction(mode,action){
  const db=await open()
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('queue',mode)
      let result
      tx.oncomplete=()=>resolve(result?.result)
      tx.onabort=()=>reject(tx.error||Error('Zápis fronty přerušen.'))
      try{result=action(tx.objectStore('queue'))}
      catch(e){tx.abort();reject(e)}
    })
  }finally{db.close()}
}
const read=key=>transaction('readonly',store=>store.get(key))
function exclusive(action){
  return navigator.locks.request(scope,{ifAvailable:true},lock=>{
    if(!lock)throw Error('Uloženou dávku právě používá jiná karta.')
    return action()
  })
}
export function queueStore(el){
  const save=el('saveQueue'),resume=el('resumeQueue'),remove=el('forgetQueue'),note=el('savedQueue')
  const supported=!!(globalThis.indexedDB&&navigator.locks)
  save.disabled=!supported
  let revision=0
  async function refresh(){
    if(!supported){note.textContent='Pro obnovu je potřeba IndexedDB a Web Locks.';return}
    const id=++revision
    try{
      const meta=await read('meta')
      if(revision!==id)return
      resume.hidden=remove.hidden=!meta
      note.textContent=meta?'Uloženo · '+meta.config.title+' · '+meta.done+' / '+meta.count+' PNG · '+new Date(meta.created).toLocaleString('cs-CZ'):''
    }catch{note.textContent='Místní úložiště není dostupné. Běžná dávka funguje bez ukládání.'}
  }
  remove.onclick=async()=>{
    if(!confirm('Smazat uložené kopie vstupů a výsledků dávky z tohoto prohlížeče?'))return
    try{
      await exclusive(()=>transaction('readwrite',store=>store.clear()))
      await refresh()
    }catch(e){note.textContent=e.message}
  }
  refresh()
  window.addEventListener('focus',refresh)
  return async function runSaved(restore,files,c,ev,roll,signal,execute){
    try{
      return await exclusive(async()=>{
        let meta=await read('meta')
        signal.throwIfAborted()
        if(restore){
          if(!meta||meta.format!==1)throw Error('Chybí kompatibilní uložená dávka.')
          if(c.kind!==meta.config.kind||c.hash!==meta.config.hash)
            throw Error('Pro obnovení vyber původní model · '+meta.config.title)
          files=await read('files')
          if(files?.length!==meta.count)throw Error('Uložená dávka je neúplná.')
        }else{
          if(meta)throw Error('Nejdřív obnov nebo smaž uloženou dávku. Bez ukládání lze spustit jinou.')
          const {kind,hash,w,h,edge,scale,title,tuning,frameTuning}=c
          meta={format:1,config:{kind,hash,w,h,edge,scale,title,tuning,frameTuning},
            ev,roll,created:Date.now(),count:files.length,done:0}
          await transaction('readwrite',store=>{
            store.add(meta,'meta')
            store.add(files,'files')
          })
        }
        signal.throwIfAborted()
        const checkpoint={
          load:i=>read(i),
          async save(i,entry){
            signal.throwIfAborted()
            const next={...meta,done:meta.done+1}
            await transaction('readwrite',store=>{
              store.add(entry,i)
              store.put(next,'meta')
            })
            meta=next
            note.textContent='Uloženo · '+meta.done+' / '+meta.count+' PNG'
          }
        }
        return execute(files,{...c,...meta.config},meta.ev,meta.roll,checkpoint)
      })
    }finally{await refresh()}
  }
}
