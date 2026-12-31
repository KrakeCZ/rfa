// Run on a separate page so the editor has already released its resources.
const root=new URL('../',import.meta.url)
const prefix='rfa-v1:'+root.href
const status=document.querySelector('[role=status]')
const box=document.querySelector('fieldset')
const erase=document.querySelector('#erase')
const checks=[...box.querySelectorAll('input')]
function database(name){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.deleteDatabase(name)
    req.onblocked=()=>{status.textContent='Čekám na zavření ostatních karet studia…'}
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>resolve()
  })
}
async function directory(name){
  if(!navigator.storage?.getDirectory)return
  const dir=await navigator.storage.getDirectory()
  try{await dir.removeEntry(name,{recursive:true})}
  catch(e){if(e.name!=='NotFoundError')throw e}
}
const actions={
  settings(){
    const keys=['rfa-theme','rfa:measurements:1','rfa:sr:1','vision:stability:minutes']
    const starts=['rfa:choice:1:','rfa:backend:1:','rfa:adjust:1:','rfa:mir:side:','rfa:input:v1:','vision-v1.3:']
    for(const k of Object.keys(localStorage)){
      if(keys.includes(k)||starts.some(p=>k.startsWith(p)))localStorage.removeItem(k)
    }
  },
  profiles:()=>database('vision-profiles:'+root.pathname),
  models:()=>database('rfa-vision-v1:'+root.pathname),
  async jobs(){
    await database('vision-batch:'+root.pathname)
    await database('vision-video-resume')
    await directory('vision-video-temp')
    await directory('rfa-bigtiff')
  },
  async offline(){
    const reg=await navigator.serviceWorker?.getRegistration(root.href)
    if(reg?.scope===root.href&&[reg.active,reg.waiting,reg.installing].some(w=>w?.scriptURL===root.href+'offline-worker.js')){
      if(!await reg.unregister())throw Error()
    }
    if('caches' in window)for(const k of await caches.keys()){
      if(k===prefix||k.startsWith(prefix+':'))await caches.delete(k)
    }
  }
}
function update(){erase.disabled=!checks.some(x=>x.checked)}
box.onchange=update
document.querySelector('#all').onclick=()=>{checks.forEach(x=>x.checked=true);update()}
async function clean(){
  const failed=[]
  for(const x of checks.filter(x=>x.checked)){
    try{await actions[x.id]();x.checked=false}
    catch{failed.push(x.parentElement.textContent.trim())}
  }
  status.textContent=failed.length?'Neúplný úklid. Zkontroluj a opakuj · '+failed.join(', '):'Vybraná data byla odstraněna. Tuto kartu můžeš zavřít.'
}
erase.onclick=async()=>{
  if(!checks.some(x=>x.checked)||!confirm('Nevratně smazat vybraná data Vision Studia z tohoto prohlížeče?'))return
  box.disabled=true
  status.textContent='Čistím místní úložiště…'
  try{
    if(navigator.locks)await navigator.locks.request('vision-studio-active',{ifAvailable:true},lock=>{
      if(!lock)throw Error()
      return clean()
    })
    else await clean()
  }catch{status.textContent='Úklid se nespustil. Zavři ostatní karty studia a zkus to znovu.'}
  finally{box.disabled=false;update()}
}
