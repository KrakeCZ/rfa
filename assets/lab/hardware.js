import {manager} from './manager.js?v=1'
import {isolation} from './isolation.js?v=prep1'
import {nnReasons,nnStatus,inspectNN} from '../live/nn-support.js?v=auto1'
import {preference} from '../live/preferences.js?v=1'
import {policy,threadLimit} from './policy.js?v=auto1'
import {benchmark} from './performance.js?v=140'
import {labels,fallbackReason} from './session.js?v=shape106'

const el=id=>document.getElementById(id)
let current
export function cancelHardware(){current?.abort()}
function probe(signal){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('../rt/probe.js?v=auto1',import.meta.url))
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
function bufferProbe(mode,signal){
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    const worker=new Worker(new URL('../rt/buffer-probe.js?v=warm',import.meta.url))
    const stop=()=>finish({ok:false,reason:'cancelled'})
    const timer=setTimeout(()=>finish({ok:false,reason:'timeout'}),45000)
    function finish(result){
      clearTimeout(timer)
      worker.terminate()
      signal.removeEventListener('abort',stop)
      if(signal.aborted)reject(signal.reason)
      else resolve(result)
    }
    signal.addEventListener('abort',stop,{once:true})
    worker.onmessage=e=>finish(e.data)
    worker.onerror=worker.onmessageerror=()=>finish({ok:false,reason:'worker'})
    worker.postMessage(mode)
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
  flag('Izolace stránky',f.pageIsolated)
  flag('Sdílená paměť stránky',f.pageShared)
  flag('Izolace ve vlákně',f.isolated)
  flag('Sdílená paměť ve vlákně',f.shared)
  add('hwFeatures','Limit vláken ONNX na stránce',f.threadLimit)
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
    const probe=f.nnPageTest||n
    if(f.nnPageTest)add('hwFeatures','Test přes stránku',probe.status==='available'?'proveden':probe.reason||'nedokončen')
    for(const check of probe.checks||[]){
      const value=check.error||('výpočet OK · '+(check.devices.map(d=>d.toUpperCase()).join(' + ')||'zařízení nezjištěno'))
      add('hwFeatures','WebNN žádá '+check.route.toUpperCase(),value)
    }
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
    !globalThis.crossOriginIsolated?'Vlákna jsou zamčená. Pro více vláken ONNX na CPU zapni izolaci stránky.':
    (navigator.hardwareConcurrency||1)<2?'Prohlížeč hlásí méně než dva logické procesory.':
    'Izolace je aktivní, ale sdílená paměť WebAssembly není dostupná.':
    'Vyšší počet vláken nemusí být rychlejší. Zkus měření se stejným modelem.'
  const test=document.getElementById('precisionTest'),note=document.getElementById('precisionNote')
  let measuringPrecision=false
  test.onclick=async()=>{
    if(measuringPrecision)return cancelHardware()
    if(current||busy()){note.textContent='Nejdřív ukonči probíhající výpočet.';return}
    const controller=current=new AbortController()
    const {signal}=controller,original=test.textContent
    measuringPrecision=true
    button.disabled=buffers.disabled=pair.disabled=true
    test.textContent='Zastavit měření FP16'
    note.textContent='Měřím…'
    const timer=setTimeout(()=>controller.abort(new DOMException('GPU timeout','TimeoutError')),30000)
    try{
      const result=import('./precision.js?v=start97').then(module=>module.precision(signal))
      const cancelled=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
      note.textContent=await Promise.race([result,cancelled])
    }catch{
      note.textContent=signal.reason?.name==='TimeoutError'?'GPU neodpovědělo do 30 sekund. Zkus měření znovu.':
        signal.aborted?'Měření zastaveno.':'Porovnání selhalo nebo výsledek neprošel kontrolou.'
    }finally{
      clearTimeout(timer)
      measuringPrecision=false
      current=null
      test.textContent=original
      button.disabled=buffers.disabled=pair.disabled=false
    }
  }
  const buffers=el('bufferTest'),progress=el('bufferNote'),download=el('bufferDownload')
  buffers.onclick=async()=>{
    if(current)return cancelHardware()
    if(busy()||test.disabled){progress.textContent='Nejdřív ukonči probíhající výpočet.';return}
    if(download.href)URL.revokeObjectURL(download.href)
    download.hidden=true
    if(!navigator.gpu){progress.textContent='WebGPU není dostupné.';return}
    current=new AbortController()
    const {signal}=current,original=buffers.textContent
    buffers.textContent='Zastavit test GPU'
    button.disabled=true
    const results={},lines=[]
    try{
      for(const [key,name] of [['onnx','ONNX I/O'],['capture','ONNX s požadavkem Graph Capture'],['warm','Graph Capture po zahřátí'],['lite','LiteRT']]){
        progress.textContent=[...lines,name+' · měřím…'].join(' / ')
        const result=await bufferProbe(key,signal)
        signal.throwIfAborted()
        results[key]=result
        lines.push(name+' · '+(result.ok?'ověřeno':result.reason==='timeout'?'čas vypršel':
          result.reason==='mismatch'?'chyba v průchodu '+result.pass+(result.matchesPrevious?' · odpovídá předchozímu vstupu':''):'neověřeno'))
      }
      progress.textContent=lines.join(' / ')
      const data={test:'SQRT',shape:[1,64,96,3],readback:true,results}
      download.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
      download.hidden=false
    }catch{progress.textContent=signal.aborted?'Test GPU zastaven.':'Test GPU se nepodařilo spustit.'}
    finally{current=null;buffers.textContent=original;button.disabled=false}
  }
  const pair=el('pairStart'),pairSave=el('pairDownload')
  pair.onclick=async()=>{
    if(current)return cancelHardware()
    const tell=text=>el('pairNote').textContent=text
    if(busy()||test.disabled)return tell('Nejdřív ukonči probíhající výpočet.')
    current=new AbortController()
    const {signal}=current,original=pair.textContent
    if(pairSave.href)URL.revokeObjectURL(pairSave.href)
    pairSave.hidden=true
    pair.textContent='Zastavit měření'
    button.disabled=buffers.disabled=true
    try{
      const {comparePair}=await import('./model-precision.js')
      const data=await comparePair([...el('pairModels').files],signal,tell)
      signal.throwIfAborted()
      tell('Medián FP32 '+data.fp32.medianMs.toFixed(1)+' ms · FP16 '+data.fp16.medianMs.toFixed(1)+
        ' ms · průměrná odchylka '+data.mae.toFixed(4)+' / 255 · maximum '+data.max)
      pairSave.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
      pairSave.hidden=false
    }catch(e){tell(signal.aborted?'Měření zastaveno.':e.message)}
    finally{current=null;pair.textContent=original;button.disabled=buffers.disabled=false}
  }
  manager(()=>!!current||busy())
  isolation(()=>!!current||busy())
  for(const input of [fallback,threads,el('nnTarget'),el('nnPower')]){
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
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelHardware()})
  change()
  button.onclick=async()=>{
    if(current)return cancelHardware()
    if(busy()){status.textContent='Nejdřív ukonči kameru nebo probíhající výpočet.';return}
    current=new AbortController()
    const {signal}=current,settings=policy()
    button.textContent='Zastavit test'
    if(save.href)URL.revokeObjectURL(save.href)
    save.hidden=true
    const advice=el('nnAdvice')
    advice.hidden=true
    el('hwFeatures').replaceChildren()
    el('hwResults').replaceChildren()
    try{
      status.textContent='Ověřuji podporu ve výpočetním vlákně…'
      const features=await probe(signal)
      signal.throwIfAborted()
      if(features){
        Object.assign(features,{pageIsolated:!!globalThis.crossOriginIsolated,
          pageShared:typeof SharedArrayBuffer==='function',threadLimit:limit,
          controlled:!!navigator.serviceWorker?.controller})
        if(features.nnWindow==='available'&&(['absent','partial'].includes(features.nnWorker?.status)||features.nnWorker?.reason===nnReasons.context)){
          const controller=new AbortController()
          const abort=()=>controller.abort()
          signal.addEventListener('abort',abort,{once:true})
          let timer
          try{
            features.nnPageTest=await Promise.race([inspectNN(controller.signal),new Promise(resolve=>{
              timer=setTimeout(()=>{resolve({status:'timeout'});abort()},6000)
            })])
          }finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
          signal.throwIfAborted()
        }
        capabilities(features)
      }
      const config={kind:'fast',edge:256,w:256,h:192,policy:settings,frameTuning:{color:'rgb'}}
      const {rows}=await benchmark(config,signal,t=>status.textContent=t)
      signal.throwIfAborted()
      for(const row of rows){
        if(row.error)row.error=safeError(row.error)
        const timing=row.ms?(row.backend?.includes('přes stránku')?'přes stránku · ':'')+row.ms.toFixed(2).replace('.',',')+' ms · odchylka '+row.mae.toFixed(2).replace('.',',')+' / 255':''
        add('hwResults',labels[row.accelerator],[timing,row.devices?.map(d=>d.toUpperCase()).join(' + '),row.error].filter(Boolean).join(' · '))
      }
      const nn=rows.find(row=>row.accelerator==='webnn')
      if(nn?.error===nnReasons.absent){
        advice.textContent='Prohlížeč neposkytl WebNN. Změna preference NPU ani počtu vláken ho nezapne. '+
          (rows.some(row=>row.accelerator==='webgpu'&&row.ms&&!row.error)?'Pro daný model porovnej WebGPU a CPU.':'Tady můžeš použít CPU.')
      }else if(nn?.devices?.join()==='cpu'){
        advice.textContent='WebNN funguje, ale graf pro Fast Retinex hlásí pouze CPU. Pro konkrétní model spusť vlastní měření.'
      }else advice.textContent=''
      advice.hidden=!advice.textContent
      const result={version:1,release:'V1.0',test:'Fast Retinex 256x192',settings,features,rows}
      save.href=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}))
      save.hidden=false
      status.textContent=(features?'':'Přehled funkcí se nepodařilo načíst. ')+
        (rows.length<3?'Chybí referenční výsledek CPU.':'Test dokončen. Nastavení se nezměnilo.')
    }catch{status.textContent=signal.aborted?'Test zastaven.':'Test se nepodařilo spustit.'}
    finally{current=null;button.textContent='Otestovat hardware'}
  }
}
