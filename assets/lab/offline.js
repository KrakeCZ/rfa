// Updates are explicit so opening the lab on mobile never starts a large
// background transfer. Publish a new cache only after checking every file.
const root=new URL('./',location.href).href
const pointer=new URL('offline.json',root).href
const prefix='rfa-v1:'+root
const el=id=>document.getElementById(id)
const install=el('prepareOffline'),remove=el('removeOffline')
const note=text=>{el('offlineState').textContent=text}
const available='serviceWorker' in navigator&&'caches' in window&&!!crypto.subtle
const portable=el('portable')
const build=el('videoBuild').dataset.build
portable.href=new URL('AiChat-Vision-Lab-V1.zip?build='+build,root).href
const worker=new URL('offline-worker.js',root).href
async function current(){
  const entry=await (await caches.open(prefix)).match(pointer)
  return entry&&entry.json()
}
async function status(){
  if(!available){
    install.disabled=true
    return note('Offline režim vyžaduje HTTPS a podporu úložiště v prohlížeči.')
  }
  try{
    const info=await current()
    remove.hidden=!info
    if(info)note('Uložená verze '+(info.ui||info.version)+' · '+Math.ceil((info.storedBytes||info.bytes)/1e6)+' MB dat · '+
      (info.ui===build?'shodná s otevřenou stránkou.':'liší se od otevřené stránky. Po připojení aktualizuj balíček.'))
  }catch{note('Úložiště prohlížeče není dostupné.')}
}
// An older active worker must never serve gzip bytes as JS or WASM.
async function supportsPacking(){
  const registration=await navigator.serviceWorker.register(worker,{scope:root,updateViaCache:'none'})
  let timeout
  try{
    await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>{
      timeout=setTimeout(()=>reject(Error('Spuštění offline režimu vypršelo.')),30000)
    })])
  }finally{clearTimeout(timeout)}
  if(typeof CompressionStream!=='function'||typeof DecompressionStream!=='function')return false
  const channel=new MessageChannel()
  try{
    return await new Promise(resolve=>{
      timeout=setTimeout(()=>resolve(false),3000)
      channel.port1.onmessage=e=>resolve(e.data?.gzip===true)
      registration.active?.postMessage('vision-formats',[channel.port2])
    })
  }finally{clearTimeout(timeout);channel.port1.close()}
}
async function download(){
  const response=await fetch(pointer,{cache:'no-store'})
  if(!response.ok)throw Error('Chybí seznam souborů.')
  const {version,ui,files,bytes}=await response.json()
  const name=prefix+':'+version+':'+crypto.randomUUID()
  const previous=await current()
  if(!Array.isArray(files)||!files.length||!files.some(([path])=>path==='index.html'))throw Error('Chybí obsah balíčku.')
  if(ui!==build)throw Error('Sestavení se změnilo. Obnov stránku a zkus to znovu.')
  const pack=await supportsPacking()
  const cache=await caches.open(name)
  try{
    let n=0,storedBytes=0
    for(const [path,digest] of files){
      const url=new URL(path,root)
      if(!url.href.startsWith(root)||url.search||url.hash)throw Error('Neplatná cesta.')
      note('Ukládám soubor '+(++n)+' / '+files.length+' · '+Math.ceil(bytes/1e6)+' MB')
      const r=await fetch(url,{cache:'reload',redirect:'error'})
      if(!r.ok)throw Error('Soubor není dostupný.')
      const data=await r.arrayBuffer()
      const hash=await crypto.subtle.digest('SHA-256',data)
      if(Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')!==digest)
        throw Error('Verze souborů se liší. Zkus to znovu po dokončení aktualizace.')
      const headers=new Headers({'Content-Type':r.headers.get('Content-Type')||'application/octet-stream'})
      let body=data
      if(pack&&data.byteLength>=65536){
        const stream=new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))
        const compressed=await new Response(stream).blob()
        if(compressed.size<data.byteLength){
          headers.set('X-Vision-Pack','gzip')
          body=compressed
        }
      }
      storedBytes+=body.size??body.byteLength
      await cache.put(url,new Response(body,{headers}))
    }
    const index=await caches.open(prefix)
    await index.put(pointer,Response.json({version,ui,cache:name,bytes,storedBytes}))
  }catch(e){
    await caches.delete(name)
    throw e
  }
  if(previous?.cache?.startsWith(prefix+':'))await caches.delete(previous.cache).catch(()=>{})
  await status()
  if(el('alsoZip').checked)portable.click()
}
async function erase(){
  const reg=await navigator.serviceWorker.getRegistration(root)
  if(reg?.scope===root&&reg.active?.scriptURL===worker)await reg.unregister()
  for(const name of await caches.keys())if(name===prefix||name.startsWith(prefix+':'))await caches.delete(name)
  remove.hidden=true
  note('Offline balíček byl odstraněn. Modely zůstávají v místní knihovně.')
}
async function run(action){
  install.disabled=remove.disabled=true
  try{
    if(navigator.locks)await navigator.locks.request(prefix,action)
    else await action()
  }catch(e){
    note(e.name==='QuotaExceededError'?'Nedostatek místa v úložišti prohlížeče. Zkus stáhnout ZIP. Předchozí balíček se nepřepsal.':
      'Akce se nezdařila. '+e.message)
  }finally{install.disabled=remove.disabled=false}
}
install.onclick=()=>run(download)
remove.onclick=()=>run(erase)
el('offline').ontoggle=()=>{if(el('offline').open)status()}
