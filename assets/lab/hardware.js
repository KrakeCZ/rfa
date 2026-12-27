import {nnReasons,nnStatus} from '../live/nn-support.js?v=1'
import {preference} from '../live/preferences.js?v=1'
import {policy,threadLimit} from './policy.js?v=1'
import {benchmark} from './performance.js?v=nn2'
import {labels,fallbackReason} from './session.js?v=nn2'

const el=id=>document.getElementById(id)
let current
export function cancelHardware(){current?.abort()}
function probe(signal){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('../rt/probe.js?v=nn2',import.meta.url))
    const timer=setTimeout(()=>end(null),10000)
    const abort=()=>end(null)
    function end(data){
      worker.terminate()
      clearTimeout(timer)
      signal.removeEventListener('abort',abort)
      if(signal.aborted)reject(signal.reason)
      else resolve(data)
    }
    signal.addEventListener('abort',abort,{once:true})
    worker.onmessage=e=>end({...e.data,nnWindow:nnStatus()})
    worker.onerror=worker.onmessageerror=()=>end(null)
    worker.postMessage({})
  })
}
function add(id,name,value){
  const k=document.createElement('dt'),v=document.createElement('dd')
  k.textContent=name
  v.textContent=value
  el(id).append(k,v)
}
function capabilities(f){
  const yes=x=>x==null?'nezjištěno':x?'ano':'ne'
  const flag=(k,x)=>add('hwFeatures',k,yes(x))
  add('hwFeatures','Logické procesory',f.logical||'nezjištěno')
  flag('WASM SIMD · Zero-DCE',f.simd)
  flag('Relaxed SIMD',f.relaxed)
  flag('JSPI',f.jspi)
  flag('Izolace stránky',f.isolated)
  flag('Sdílená paměť',f.shared)
  flag('WebGPU ve vlákně',f.webgpu)
  add('hwFeatures','Adaptér WebGPU',f.software?'záložní':yes(f.adapter))
  flag('GPU · shader-f16',f.fp16)
  flag('GPU · podskupiny',f.subgroups)
  flag('WebNN na stránce',f.nnWindow==='available')
  flag('WebNN ve vlákně',f.webnn)
  const n=f.nnWorker
  if(n){
    const route=n.status==='available'?'vytvořen':n.status==='timeout'?'vypršel čas':
      n.status==='absent'?'API chybí':n.reason||nnReasons[n.status]||'nezjištěno'
    add('hwFeatures','Kontext ve vlákně',route)
    if(n.layout)add('hwFeatures','Rozložení WebNN',n.layout.toUpperCase())
    if(n.maxBytes)add('hwFeatures','Limit jednoho tenzoru',Math.floor(n.maxBytes/1048576)+' MiB')
    if(n.lossEvent!=null)flag('Hlášení ztráty kontextu',n.lossEvent)
  }
}
function safeError(message){
  if(['Kolísání času','Odchylka od CPU','Neplatné rozměry','Nelze ověřit akceleraci','Pouze CPU nebo jiný backend'].includes(message))return message
  return fallbackReason(message)
}
export function mountHardware(change,busy){
  const threads=el('cpuThreads'),fallback=el('nnFallback'),limit=threadLimit()
  const button=el('hardwareTest'),status=el('hwStatus'),save=el('hwSave')
  for(const o of threads.options)o.disabled=Number(o.value)>limit
  threads.disabled=limit<2
  el('threadInfo').textContent=threads.disabled?
    'Více vláken vyžaduje izolovanou stránku se sdílenou pamětí a alespoň dva logické procesory.':
    'Vyšší počet vláken nemusí být rychlejší. Zkus měření se stejným modelem.'
  for(const input of [fallback,threads]){
    preference(input,'hw:'+input.id)
    if(input.selectedOptions[0]?.disabled)input.value='1'
    input.addEventListener('change',change)
    window.addEventListener('storage',e=>{
      if(e.key==='rfa:choice:1:hw:'+input.id&&[...input.options].some(o=>!o.disabled&&o.value===e.newValue)){
        input.value=e.newValue
        change()
      }
    })
  }
  window.addEventListener('pagehide',cancelHardware)
  change()
  button.onclick=async()=>{
    if(current)return cancelHardware()
    if(busy()){status.textContent='Nejdřív ukonči kameru nebo probíhající výpočet.';return}
    current=new AbortController()
    const {signal}=current,settings=policy()
    button.textContent='Zastavit test'
    if(save.href)URL.revokeObjectURL(save.href)
    save.hidden=true
    el('hwFeatures').replaceChildren()
    el('hwResults').replaceChildren()
    try{
      status.textContent='Ověřuji podporu ve výpočetním vlákně…'
      const features=await probe(signal)
      signal.throwIfAborted()
      if(features)capabilities(features)
      const config={kind:'fast',edge:256,w:256,h:192,policy:settings,frameTuning:{color:'rgb'}}
      const {rows}=await benchmark(config,signal,t=>status.textContent=t)
      signal.throwIfAborted()
      for(const row of rows){
        if(row.error)row.error=safeError(row.error)
        const timing=row.ms?(row.backend?.includes('přes stránku')?'přes stránku · ':'')+row.ms.toFixed(2).replace('.',',')+' ms · odchylka '+row.mae.toFixed(2).replace('.',',')+' / 255':''
        add('hwResults',labels[row.accelerator],[timing,row.error].filter(Boolean).join(' · '))
      }
      const result={version:1,test:'Fast Retinex 256x192',settings,features,rows}
      save.href=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}))
      save.hidden=false
      status.textContent=(features?'':'Přehled funkcí se nepodařilo načíst. ')+
        (rows.length<3?'Chybí referenční výsledek CPU.':'Test dokončen. Nastavení se nezměnilo.')
    }catch{status.textContent=signal.aborted?'Test zastaven.':'Test se nepodařilo spustit.'}
    finally{current=null;button.textContent='Otestovat hardware'}
  }
}
