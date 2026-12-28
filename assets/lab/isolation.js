// The same scoped worker serves offline installations and isolated tabs.
export function isolation(busy){
  const button=document.getElementById('isolate'),note=document.getElementById('isolateNote')
  const root=new URL('../../',import.meta.url).href
  const script=new URL('offline-worker.js',root).href
  const flag=new URL('.isolate',root).href
  if(globalThis.crossOriginIsolated)note.textContent='Izolace stránky je aktivní.'
  try{
    if(!navigator.serviceWorker||!window.caches)throw Error()
  }catch{
    if(!globalThis.crossOriginIsolated)note.textContent='Prohlížeč nezpřístupnil service worker nebo úložiště. Otevři odkaz přímo v prohlížeči přes HTTPS.'
    return
  }
  const cache=()=>caches.open('rfa-v1:'+root)
  async function setup(){
    const enabled=!!(await (await cache()).match(flag))
    if(!enabled&&globalThis.crossOriginIsolated)return
    button.hidden=false
    button.textContent=enabled?'Vypnout izolaci a obnovit':'Zapnout izolaci a obnovit'
    note.textContent=enabled&&!globalThis.crossOriginIsolated?'Prohlížeč izolaci nepotvrdil. Vypni ji nebo zkus místní ZIP.':
      (enabled?'Izolace stránky je aktivní. ':'')+'Volba platí pro kameru i laboratoř. Obnovením přijdeš o neuloženou práci v této kartě.'
    button.onclick=async()=>{
      if(busy()||document.getElementById('prepareOffline')?.disabled&&document.getElementById('removeOffline')?.disabled){
        note.textContent='Nejdřív ukonči probíhající práci.'
        return
      }
      if(!confirm('Obnovit stránku? Neuloženou práci bude třeba otevřít znovu.'))return
      button.disabled=true
      note.textContent='Připravuji změnu izolace…'
      try{
        const db=await cache()
        if(enabled)await db.delete(flag)
        else {
          const reg=await navigator.serviceWorker.getRegistration(root)
          if(reg?.scope===root&&reg.active&&reg.active.scriptURL!==script)throw Error()
          const registration=reg?.active&&reg.scope===root&&!navigator.onLine?reg:
            await navigator.serviceWorker.register(script,{scope:root,updateViaCache:'none'})
          const next=registration.installing||registration.waiting
          const timeout=new Promise((_,reject)=>setTimeout(reject,15000))
          if(next)await Promise.race([timeout,new Promise((resolve,reject)=>{
            const check=()=>{
              if(next.state==='activated')resolve()
              if(next.state==='redundant')reject()
            }
            next.addEventListener('statechange',check)
            check()
          })])
          const active=await Promise.race([navigator.serviceWorker.ready,timeout])
          if(active.scope!==root||active.active?.scriptURL!==script)throw Error()
          if(busy())throw Error()
          await db.put(flag,new Response('1'))
        }
        location.reload()
      }catch{
        note.textContent='Izolaci nelze změnit. Zkus online připojení nebo místní server ze ZIPu.'
        button.disabled=false
      }
    }
  }
  setup().catch(()=>{note.textContent='Prohlížeč nepovolil místní úložiště.'})
}
