import {LOCAL_FP32} from './models.js?v=prep1'
import {benchmark,profile,remember,saved} from '../lab/performance.js?v=stable143'
import {labels,fallbackReason} from '../lab/session.js?v=lite109'
import {recordRun} from '../lab/manager.js?v=1'

export const automatic=id=>['auto','maximum','balanced','eco'].includes(id)
export function keyFor(c){
  return 'camera:'+profile(c)+JSON.stringify([c.edge,c.preview,c.adaptive,c.tuning])
}
export function recommend(rows,strategy){
  const valid=rows.filter(r=>!r.error&&Number.isFinite(r.ms))
  if(strategy==='balanced')return valid.sort((a,b)=>a.samples.at(-1)-b.samples.at(-1)||a.ms-b.ms)[0]?.accelerator
  const best=valid.sort((a,b)=>a.ms-b.ms)[0]
  const cpu=valid.find(r=>r.accelerator==='wasm')
  if(strategy!=='maximum'&&cpu&&cpu.ms<=best.ms*1.05)return 'wasm'
  return best?.accelerator
}
export function cameraResult(row){
  const suffix=row.retried?' (opakováno)':''
  if(!row.error)return row.backend+' '+row.ms.toFixed(2)+' ms'+suffix
  const reason=['Kolísání času','Odchylka od CPU','Nelze ověřit akceleraci','Neplatné rozměry','Chybí srovnání CPU'].includes(row.error)
    ?row.error:fallbackReason(String(row.error))
  return labels[row.accelerator]+' · '+reason+suffix
}
export function controller(config,blocked,apply){
  const el=id=>document.getElementById(id)
  const button=el('compareLive'),status=el('compareNote'),pick=el('accelerator')
  let pending
  const stop=()=>pending?.abort()
  const slot=(c,strategy)=>keyFor(c)+(strategy==='balanced'?':stable':strategy==='maximum'?':max':'')
  const resolve=(c,strategy)=>automatic(strategy)?saved(slot(c,strategy))||'wasm':strategy
  const invalidate=(c,strategy,id)=>{
    if(!automatic(strategy))return
    for(const mode of ['auto','maximum','balanced']){
      const key=slot(c,mode)
      if(saved(key)===id)remember(key,null)
    }
  }
  function refresh(){
    if(pending)return
    const c=config()
    button.disabled=blocked()||!c
    el('forgetLive').disabled=button.disabled
    const value=c&&saved(slot(c,pick.value))
    status.textContent=!c?'Nejdřív vyber model.':value?'Uloženo pro tento vstup · '+labels[value]:'Bez měření používá automatika CPU.'
  }
  el('forgetLive').onclick=()=>{
    const c=config()
    if(!c||blocked()||pending)return
    const key=keyFor(c)
    remember(key,null)
    remember(key+':stable',null)
    remember(key+':max',null)
    refresh()
  }
  button.onclick=async()=>{
    if(pending)return stop()
    const c=config()
    if(!c||blocked())return
    let key=keyFor(c)
    const strategy=pick.value
    pending=new AbortController()
    const {signal}=pending
    button.textContent='Zastavit porovnání'
    el('forgetLive').disabled=true
    try{
      const result=await benchmark(c,signal,msg=>status.textContent=msg,undefined,undefined,null,true)
      signal.throwIfAborted()
      const now=config()
      if(!now||blocked()||keyFor(now)!==key||pick.value!==strategy)throw Error()
      if(c.kind==='zero'&&c.file?.size===336156){
        c.hash=LOCAL_FP32
        key=keyFor(c)
      }
      recordRun('Kamera',c,result)
      const best=recommend(result.rows,strategy)
      const details=result.rows.map(cameraResult).join(' / ')
      if(!best){status.textContent='Bez spolehlivého výsledku. Volba zůstává stejná. '+details;return}
      const stored=remember(key,recommend(result.rows,'auto'))&&remember(key+':max',result.winner)&&remember(key+':stable',recommend(result.rows,'balanced'))
      pick.value=stored?(automatic(strategy)?strategy:'auto'):best
      apply(c)
      status.textContent='Vybráno · '+labels[best]+' · '+details
    }catch{status.textContent='Porovnání přerušeno. Nastavení se nezměnilo.'}
    finally{
      pending=null
      button.textContent='Porovnat a vybrat pro kameru'
      button.disabled=el('forgetLive').disabled=blocked()||!config()
    }
  }
  window.addEventListener('pagehide',stop)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  return {resolve,invalidate,refresh,stop,get busy(){return !!pending}}
}
