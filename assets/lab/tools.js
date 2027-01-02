import {srModels} from '../rt/known.js?v=bulk117'
import {supported,removeUnused,diskBudget,reserveVideo} from './video-store.js?v=seq104'
import {videoSize,videoScale} from './video-size.js?v=sr116'
import {queueStore} from './queue-store.js?v=1'
import {ports,showPorts} from './ports.js?v=report157'
import {nnStatus} from '../live/nn-support.js?v=auto1'
import {cancelHardware} from './hardware.js?v=start97'
import {checkpoint,discard,exclusive} from './checkpoint.js?v=140'
import {threadLimit,policy} from './policy.js?v=auto1'
import {library} from '../live/library.js?v=chunks121'
import {setupSR} from '../live/controls.js?v=looks1'
import {benchmark,profile,remember,saved,eta,keepAwake} from './performance.js?v=bulk117'
import {layout,render} from './large.js?v=sr116'
import {canvas,ctx,tiled,tileCount} from './tiles.js?v=sr116'
import {session,labels} from './session.js?v=sr119'

import {preference} from '../live/preferences.js?v=1'
const el=id=>document.getElementById(id)
const dims=img=>[img.naturalWidth||img.width,img.naturalHeight||img.height]
function clearDraft(){
  el('fitsProgress').hidden=true
  el('fitsDraft').width=1
}
function fits(files,signal,status,full,handle) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker('./assets/lab/fits.js?v=report157',{type:'module'})
    function end(data,error) {
      if(error)clearDraft()
      worker.terminate()
      signal.removeEventListener('abort',abort)
      if(error)reject(error)
      else resolve(data)
    }
    const abort=()=>end(null,signal.reason)
    signal.addEventListener('abort',abort,{once:true})
    worker.onerror=()=>end(null,Error('Zpracování FITS selhalo.'))
    worker.onmessage=({data})=>{
      if(signal.aborted)return
      if(data.stage)return status(data.stage,data.fraction)
      if(data.draft){
        const {width,height,pixels}=data.draft
        const thumb=el('fitsDraft')
        thumb.width=width
        thumb.height=height
        thumb.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0)
        el('fitsCount').textContent='Rychlý náhled · '+data.done+' / '+data.total+' · automatický kontrast'
        el('fitsProgress').hidden=false
      }
      if(data.error)end(null,Error(data.error))
      else if(data.done)status('Expozice '+data.done+' / '+data.total,data.done/data.total)
      else end(data)
    }
    worker.postMessage({files,preview:el('quickFits').checked,trim:el('trimFits').checked,opt:{
      full,handle,fixed:el('fixedBayer').checked,cfa:el('cfaFits').checked,bin:Number(el('cfaBin').value),rgb:el('rgbFits').checked,align:el('alignFits').checked,simd:el('simdFits').checked,sigma:el('sigmaFits').checked,reject:el('rejectFits').checked,
      hdr:el('hdrFits').checked,white:el('whiteFits').valueAsNumber,
      dark:el('darkFits').files[0],bias:el('biasFits').files[0],flat:el('flatFits').files[0]}})
  })
}

import {exportReport,reportLabel} from './export-report.js'
import {recordRun} from './manager.js?v=1'
export function tools({select,use,onPhoto,onDiscard,onZero,preview,saveBackend}) {
  let original,sample,input,result,url,controller,step=0
  let inspection,lastExport
  function showExport(format,files,output,started){
    lastExport=exportReport(format,files,output,performance.now()-started)
    el('exportMetrics').textContent=reportLabel(lastExport)
    el('exportSummary').hidden=false
  }
  el('saveExportReport').onclick=()=>{
    if(!lastExport)return
    const href=URL.createObjectURL(new Blob([JSON.stringify(lastExport,null,2)],{type:'application/json'}))
    Object.assign(document.createElement('a'),{href,download:'Vision-Studio-export.json'}).click()
    setTimeout(()=>URL.revokeObjectURL(href),60000)
  }
  function dngPanel(name,id,controls){
    const button=el(name+'Check'),report=el(name+'Report')
    function reset(){
      if(inspection?.name===name)inspection.abort()
      report.replaceChildren()
      const files=el(id).files
      el(name+'Dng').hidden=!files.length||!Array.prototype.some.call(files,f=>/\.dng$/i.test(f.name))
        ||(name==='astro'&&!el('cfaFits').checked)
    }
    for(const key of [id,...controls])el(key).addEventListener('change',reset)
    button.onclick=async()=>{
      if(inspection?.name===name){inspection.abort();return}
      if(controller||inspection){report.textContent='Počkej na dokončení probíhající úlohy.';return}
      const task=new AbortController()
      task.name=name
      inspection=task
      button.textContent='Zastavit kontrolu'
      const files=Array.from(el(id).files)
      const masters=name==='astro'?['bias','dark','flat'].map(k=>[k,el(k+'Fits').files[0]]):[]
      try{
        report.textContent='Načítám metadata…'
        const {inspectDng}=await import('./dng-check.js?v=report157')
        const opt=name==='astro'?{bin:Number(el('cfaBin').value),color:el('rgbFits').checked}:undefined
        const lines=await inspectDng(files,masters,task.signal,msg=>report.textContent=msg,opt)
        task.signal.throwIfAborted()
        report.replaceChildren(...lines.map(text=>Object.assign(document.createElement('small'),{textContent:text})))
      }catch(e){if(!task.signal.aborted)report.textContent=e.message}
      finally{
        if(task.signal.aborted)report.replaceChildren()
        button.textContent='Ověřit kompatibilitu DNG'
        inspection=null
      }
    }
    reset()
    return reset
  }
  const resetDng=dngPanel('ports','portFiles',[])
  dngPanel('astro','fits',['cfaFits','cfaBin','rgbFits','biasFits','darkFits','flatFits'])
  function report(text,progress,error=false){
    el('labStatus').textContent=text
    el('labStatus').toggleAttribute('data-error',error)
    if(progress===undefined)el('labMeter').removeAttribute('value')
    else el('labMeter').value=progress
  }
  const canWrite=typeof window.showSaveFilePicker==='function'
  el('toDisk').disabled=!canWrite
  el('diskHint').hidden=canWrite
  el('resumeBox').hidden=!(canWrite&&navigator.storage?.getDirectory&&navigator.storage.estimate&&navigator.locks&&globalThis.crypto?.subtle)
  el('discardDisk').onclick=async()=>{
    try{
      await exclusive(discard)
      el('diskStatus').textContent='Pracovní data odstraněna.'
    }catch(e){el('diskStatus').textContent=e.message}
  }
  const device={webgpu:!!navigator.gpu,webnn:nnStatus()==='available',video:!!(window.VideoEncoder&&window.VideoDecoder),
    wake:!!navigator.wakeLock,disk:canWrite,threads:navigator.hardwareConcurrency}
  el('deviceInfo').textContent='Dostupná rozhraní · '+['WebGPU','WebNN','WebCodecs','Wake Lock','zápis na disk']
    .filter((_,i)=>Object.values(device)[i]).join(' · ')+' · logická jádra '+(device.threads||'?')+
    '. Dostupnost v prohlížeči nezaručuje podporu modelu. PNG do 64 Mpx, větší výstup do BigTIFF. Skutečný limit závisí na paměti.'
  el('awake').checked=device.wake
  el('awake').disabled=!device.wake
  const saveSR=preference(el('srBackend'),'lab:srBackend')
  for(const id of ['awake','videoSize','videoWidth','videoLock','videoHeight','videoMotion','rawRoll','trimFits','srScale','srMP'])preference(el(id),'lab:'+id)
  let benchUrl
  function results(c,record){
    el('benchTitle').textContent=c.title+' · '+c.w+' × '+c.h+' px'
    const body=el('benchRows')
    body.replaceChildren()
    for(const row of record.rows){
      const tr=body.insertRow()
      tr.insertCell().textContent=row.threads?'CPU × '+row.threads:row.backend||labels[row.accelerator]
      if(row.error){
        const td=tr.insertCell()
        td.colSpan=2
        td.textContent=row.error
      }else{
        tr.insertCell().textContent=row.ms.toFixed(2)+' ms'
        tr.insertCell().textContent=(1000/row.ms).toFixed(1)
      }
    }
    const data={version:'V1',release:'V1.0',date:new Date().toISOString(),model:c.kind,hash:c.hash,
      width:c.w,height:c.h,scale:c.kind==='sr'?c.nativeScale:c.scale,tuning:c.frameTuning,hardwarePolicy:c.policy,device,...record}
    if(benchUrl)URL.revokeObjectURL(benchUrl)
    benchUrl=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    Object.assign(el('exportBench'),{href:benchUrl,download:'vision-v1.json'})
    el('benchReport').hidden=false
    el('performanceBox').open=true
  }
  const srTuning=setupSR()
  let srFile,spec=srModels[0]
  function selectSR(file){
    // Size is a UI hint only. The worker and library authenticate the bytes.
    spec=srModels.find(m=>m.size===file?.size)
    srFile=spec?file:null
    if(!spec)spec=srModels[0]
    else el('srScale').value=String(spec.scale)
    el('srName').textContent=srFile?spec.title+' · '+file.name:'Vyber původní ONNX nebo ZIP z katalogu.'
    el('srBest').disabled=!srFile
    refreshSR()
    clear()
    describe()
  }
  const refreshSR=library(el('srLibrary'),()=>({kind:'sr',file:srFile}),selectSR)
  refreshSR()
  el('srFile').onchange=e=>{
    const file=e.target.files[0]
    e.target.value=''
    if(file)selectSR(file)
  }
  el('upscale').onclick=()=>run('sr')
  el('srTone').addEventListener('adjust',()=>describe())
  el('labBackend').onchange=describe
  function syncVideoFields(){
    const size=el('videoSize').value
    el('videoWidth').max=el('videoHeight').max=el('videoDisk').checked?'7680':'3840'
    el('videoCustom').hidden=size!=='custom'
    el('videoHeight').disabled=el('videoLock').checked
    return size
  }
  syncVideoFields()
  el('videoLock').onchange=describe
  el('videoSize').onchange=el('srBackend').onchange=describe
  function videoBounds(c){
    const limit=Number(el('videoSize').value)||Infinity
    return {w:Math.min(c.w,limit),h:Math.min(c.h,limit)}
  }
  function videoConfig(c){
    return {videoMbps:Number(el('videoMbps').value),resume:el('resumeVideo').checked,build:el('videoBuild').dataset.build,disk:el('videoDisk').checked,bounds:videoBounds(c),size:el('videoSize').value,customWidth:el('videoWidth').valueAsNumber,
          customHeight:el('videoHeight').valueAsNumber,lock:el('videoLock').checked,motion:el('videoMotion').value}
  }
  let clipMeta
  function showClipPlan(c){
    const note=el('clipPlan')
    if(!clipMeta||clipMeta.file!==el('clip').files[0])return
    const {file,w,h,duration,space}=clipMeta
    const config=videoConfig(c)
    const source=w+' × '+h+' px · '+Math.round(duration*10)/10+' s · '+Math.ceil(file.size/1048576)+' MiB'
    try{
      if(!config.disk&&(duration>900||file.size>512*1048576))throw Error('Pro tento klip zapni průběžný zápis na disk.')
      const plan=videoSize(w,h,config,duration)
      if(config.disk&&space)diskBudget(plan.estimate,space)
      note.textContent=source+' → '+plan.w+' × '+plan.h+' px · odhad '+Math.ceil(plan.estimate/1048576)+' MiB'+
        (config.disk?' na disku':' v paměti')
    }catch(error){note.textContent=source+' · '+error.message}
  }
  async function inspectClip(file){
    clipMeta=null
    const note=el('clipPlan')
    note.textContent=file?'Načítám údaje videa…':''
    if(!file)return
    let reader
    try{
      const m=await import('../media/mediabunny.min.mjs')
      reader=new m.Input({formats:m.ALL_FORMATS,source:new m.BlobSource(file)})
      const track=await reader.getPrimaryVideoTrack()
      const w=await track.getDisplayWidth(),h=await track.getDisplayHeight()
      const duration=await reader.computeDuration()
      const space=supported()?await navigator.storage.estimate().catch(()=>null):null
      if(file!==el('clip').files[0])return
      clipMeta={file,w,h,duration,space}
      showClipPlan(settings(false,true))
    }catch{
      if(file===el('clip').files[0])note.textContent='Velikost výstupu se nepodařilo odhadnout.'
    }finally{reader?.dispose()}
  }
  function settings(sr=false,exporting=false){
    const c=select()
    const choice=(sr&&el('srBackend').value)||((exporting||sr)&&el('labBackend').value)||el('accelerator').value
    if(sr){
      const value=el('srScale').value
      const target=value==='fit'?'fit':value==='mp'?el('srMP').valueAsNumber:undefined
      const scale=target===undefined?Number(value):4
      Object.assign(c,{kind:'sr',hash:spec.hash,nativeScale:spec.scale,w:spec.edge??128,h:spec.edge??128,edge:spec.edge??128,scale,
        target,file:srFile,title:spec.title+(target!==undefined?' → PNG dle rozměrů':scale===spec.scale?'':' → ×'+scale),
        tuning:srTuning()})
    }
    if(c.kind==='zero')c.onVerified=onZero
    c.policy=policy()
    const key=profile(c)
    c.measured=saved(key)
    c.accelerator=choice==='auto'?(c.measured||'wasm'):choice
    if(choice==='auto'&&c.accelerator!=='wasm')c.onFallback=()=>{
      if(saved(key)===c.accelerator)remember(key,null)
      describe()
    }
    return c
  }
  function plan(c){
    const l=layout(...dims(input),c,canWrite&&el('toDisk').checked)
    if(!l.disk&&(c.kind!=='sr'||(c.scale===c.nativeScale&&!l.custom)))l.count=tileCount(...dims(input),c.w,c.h)
    return l
  }
  function estimate(c){
    try{
      const l=plan(c)
      const size=l.width+' × '+l.height+' px · '+(l.width*l.height/1e6).toLocaleString('cs-CZ')+' Mpx'
      if(!l.disk)return size+' · PNG · počet dlaždic '+l.count+(l.width*l.height>16e6?' · vysoká spotřeba paměti':'')
      return size+' · BigTIFF '+(l.bytes/1e9).toFixed(3)+' GB · '+l.count+' dlaždic. '+
        (canWrite?'Ověř volné místo. Bez náhledu a řetězení.':'Chybí přímý zápis. Zkus Chrome nebo Edge na počítači, případně menší výstup.')
    }catch(e){return e.message}
  }
  el('srScale').onchange=()=>{
    if(['fit','mp'].includes(el('srScale').value))el('toDisk').checked=false
    describe()
  }
  el('srMP').oninput=describe
  el('fitPng').onclick=()=>{el('srScale').value='fit';el('srScale').dispatchEvent(new Event('change'))}
  el('toDisk').onchange=describe
  function describe(){
    const size=syncVideoFields()
    if(!input)return
    if(!el('delivery').hidden&&el('fileInfo').hidden){
      el('fileInfo').hidden=false
      report('')
    }
    const config=settings(false,true)
    el('threadBench').disabled=!config.threadModel
    el('sourceSize').textContent=(step?'Krok '+step+' · ':'')+dims(input).join(' × ')+' px'
    const best=config.measured
    const preview=settings()
    const target=labels[config.accelerator]
    const full=el('nativeSize').getAttribute('aria-pressed')==='true'
    const selection=el('accelerator').value==='auto'?
      (best?'Podle měření · '+labels[preview.accelerator]:'Bez měření · CPU'):labels[preview.accelerator]
    el('method').textContent=full?estimate(config):'PNG · rychlý náhled do 512 px'
    showClipPlan(config)
    const video=videoBounds(config)
    const factor=videoScale(size),disk=el('videoDisk').checked
    const max=disk?7680:3840
    el('videoBackend').textContent=factor?(srFile?spec.title+' → ×'+factor+' · '+srFile.name:'Vyber model v sekci Zvětšení.')+
      ' · Vstup do '+max/factor+' × '+max*9/16/factor+' px nebo na výšku.'+
      (disk?' Délka podle dostupného místa.':' Nejvýše 60 sekund. Pro delší video zapni zápis na disk.'):
      config.title+' · '+target+(Number(size)<=512?' · nejvýše ':' · dlaždice ')+video.w+' × '+video.h+' px.'
    const sr=settings(true)
    const requested=[preview,config,sr].map(c=>c.accelerator)
    el('backendInfo').textContent=(preview.accelerator===config.accelerator&&config.accelerator===sr.accelerator&&
      !el('labBackend').value&&!el('srBackend').value?
        'Plán pro náhled, fotku, video i zvětšení · '+selection+'.':
        'Náhled · '+selection+' · Celá fotka a video · '+target+' · Zvětšení · '+labels[sr.accelerator]+'.')+
      (requested.includes('webnn')?' WebNN nezaručuje použití NPU.':'')+
      (requested.includes('webnn')&&policy().gpu?' Při chybě WebNN zkusím WebGPU a potom CPU.':requested.some(id=>id!=='wasm')?' Pokud akcelerace selže, zkusím CPU.':'')
    el('bestInfo').textContent=config.title+' · '+(best?'uloženo '+labels[best]:'bez uloženého měření')
    el('forgetSR').hidden=!sr.measured
    el('srEstimate').textContent=labels[sr.accelerator]+' · '+estimate(sr)
    el('mpBox').hidden=el('srScale').value!=='mp'
    el('upscale').textContent=sr.target===undefined?'Zvětšit '+sr.scale+'×':'Zvětšit do PNG'
    try{el('upscale').disabled=!sr.file||(plan(sr).disk&&!canWrite)}
    catch{el('upscale').disabled=true}
    el('undoInput').hidden=!step
  }
  let disposeVideo
  const partUrls=[]
  function clear(){
    lastExport=null
    el('exportSummary').hidden=true
    disposeVideo?.()
    disposeVideo=null
    for(const link of partUrls.splice(0))URL.revokeObjectURL(link)
    el('extraZips').replaceChildren()
    clearDraft()
    el('fitsResult').hidden=el('coverageInfo').hidden=true
    el('coverageInfo').open=false
    el('fitsView').replaceChildren()
    el('astroLog').textContent=''
    onDiscard()
    el('fileInfo').hidden=true
    if(url)URL.revokeObjectURL(url)
    url=result=null
    el('labDownload').removeAttribute('href')
    el('processed').removeAttribute('src')
    el('processed').hidden=el('delivery').hidden=true
    report('')
  }
  function deliver(blob,ext,img=null,caption=''){
    if(!blob)throw Error('Export se nezdařil. Zkus menší soubor.')
    result=img
    url=URL.createObjectURL(blob)
    const size=img?' · '+dims(img).join(' × ')+' px':''
    Object.assign(el('labDownload'),{href:url,download:'AiChat-'+Date.now()+'.'+ext,textContent:'Uložit '+ext.toUpperCase()+size})
    el('fileInfo').textContent='Poslední soubor · '+caption
    el('fileInfo').hidden=true
    el('delivery').hidden=false
    el('continue').hidden=el('processed').hidden=!img
    if(img)el('processed').src=url
  }
  function change(img,restore=false){
    clear()
    step=restore?0:step+1
    input=img
    use(input,restore&&sample)
    describe()
    el('foto').scrollIntoView({block:'start'})
  }
  function busy(on){
    if(on)cancelHardware()
    for(const node of document.querySelectorAll('#labActions,#model,.selector,.intro,#delivery,#photoControls'))node.inert=on
    el('labJob').hidden=!on
  }
  function cancel(){
    clearDraft()
    controller?.abort()
    controller=null
    busy(false)
  }
  async function run(task,retryFile,restore=false){
    inspection?.abort()
    if(controller||!input)return
    if(!el('cancel').hidden)el('cancel').click()
    const compare=task==='threads'||task==='srThreads'
    const measuring=task==='clipProbe'||compare||task==='bench'||task==='srBench'
    if(!measuring&&task!=='probe')clear()
    else {
      el('benchReport').hidden=true
      if(!el('delivery').hidden)el('fileInfo').hidden=false
    }
    controller=new AbortController()
    const {signal}=controller
    busy(true)
    report('Připravuji výpočet…')
    el('labJob').scrollIntoView({block:'center'})
    const release=el('awake').checked?keepAwake(signal,t=>el('wakeState').textContent=t):()=>{}
    let start,base
    const status=(text,p)=>{
      if(signal.aborted)return
      if(p!=null){
        if(start===undefined){start=performance.now();base=p}
        if(base<1)text+=eta((performance.now()-start)/1000,(p-base)/(1-base))
      }
      report(text,p)
    }
    let engine,stream
    try {
      const ev=Number(el('rawEV').value),roll=el('rawRoll').checked
      if(task==='clipProbe'){
        const [test]=await ports(signal,status,'clip')
        status(test.compute,1)
        return
      }
      if(task==='ports'||task==='probe'){
        if(task==='probe'){
          const [test]=await ports(signal,status,true)
          status(test.compute,1)
          return
        }
        showPorts()
        const started=performance.now()
        const inputs=Array.from(el('portFiles').files)
        const kind=portKind()
        const outputs=await ports(signal,status)
        if(signal.aborted)await outputs[0]?.dispose?.()
        else if(!outputs[0]?.disk)disposeVideo=outputs[0]?.dispose
        signal.throwIfAborted()
        if(outputs[0]?.ext){
          const {blob,ext,info}=outputs[0]
          deliver(blob,ext,null,info+' · '+outputs[0].compute)
          status('Hotovo · '+info+' · '+outputs[0].compute,1)
          return
        }
        showPorts(outputs)
        if(kind==='sid'||(kind==='brve'&&outputs[0].raw)){
          const format=kind==='brve'?'BRVE RAW':outputs[0].backend?'sid.f32':'SID RGB'
          showExport(format,inputs,outputs[0],started)
        }
        status(outputs[0]?.backend?'Hotovo · vstup '+outputs[0].name.toUpperCase()+' · '+outputs[0].backend:'Hotovo · '+outputs[0].compute+' · výstupy '+outputs.length,1)
        return
      }
      if(task==='linear'){
        const {develop}=await import('./batch.js?v=photo145')
        const {tiff,w,h}=await develop(el('negative').files[0],0,signal,false,true,el('largeRaw').checked)
        signal.throwIfAborted()
        deliver(tiff,'tiff',null,'RGB16')
        status('Hotovo · lineární TIFF RGB16 · '+w+' × '+h,1)
        return
      }
      if(task==='develop'){
        const {develop}=await import('./batch.js?v=photo145')
        const img=await develop(el('negative').files[0],ev,signal,roll,false,el('largeRaw').checked)
        signal.throwIfAborted()
        original?.close?.()
        original=input=img
        sample=false
        step=0
        use(img,false)
        status('Vyvoláno · '+img.width+' × '+img.height+' px · 8bitový vstup pro model. Nahoře zvol Zpracovat fotku.')
        el('foto').scrollIntoView({block:'start'})
        return
      }
      if(task==='fits'||task==='fullFits'){
        const started=performance.now()
        const files=[...el('fits').files]
        el('astroLog').textContent=''
        el('coverage').hidden=true
        let data,lease
        const full=task==='fullFits'
        try{
          if(full&&el('cfaFits').checked&&files.length<=8&&supported())
            lease=await reserveVideo().catch(()=>null)
          signal.throwIfAborted()
          data=await fits(files,signal,status,full,lease?.handle)
          signal.throwIfAborted()
          if(lease){disposeVideo=lease.dispose;lease=null}
        }finally{if(lease)await lease.dispose()}
        signal.throwIfAborted()
        if(data.blob){
          const label='Plné rozlišení · '+data.w+' × '+data.h+' px · '+(data.bayer?'Bayer '+data.bayer:data.rgb?'RGB':'jas')+' · '+data.used+' sn. · '+(data.blob.size/1048576).toFixed(1)+' MiB'
          el('astroLog').textContent=(data.logs||[]).join('\n')
          deliver(data.blob,'fits',null,label)
          showExport(data.bayer?'Bayer FITS':'FITS',files,data,started)
          status(label+' · Připraveno k uložení bez náhledu.',1)
          return
        }
        const img=canvas(data.w,data.h)
        ctx(img).putImageData(new ImageData(data.rgba,data.w,data.h),0,0)
        original?.close?.()
        original=input=img
        sample=false
        step=0
        use(img,false)
        el('astroLog').textContent=data.logs.join('\n')
        const map=el('coverage'),stride=Math.ceil(Math.max(data.w,data.h)/320)
        map.width=Math.ceil(data.w/stride);map.height=Math.ceil(data.h/stride)
        const g=map.getContext('2d'),im=g.createImageData(map.width,map.height)
        for(let y=0;y<map.height;y++)for(let x=0;x<map.width;x++){
          const v=data.coverage[(data.h-1-y*stride)*data.w+x*stride]/data.used
          im.data.set([0,240*v,200*v,255],4*(y*map.width+x))
        }
        g.putImageData(im,0,0)
        clearDraft()
        el('fitsView').replaceChildren(img)
        el('fitsCaption').textContent='Výsledek · '+data.w+' × '+data.h+' px · '+data.used+' / '+files.length+' · automatický kontrast'
        el('fitsResult').hidden=el('coverageInfo').hidden=map.hidden=false
        const blob=new Blob([data.fits],{type:'application/fits'})
        deliver(blob,'fits',null,'FITS · '+data.used+' expozic')
        showExport('FITS',files,{w:data.w,h:data.h,used:data.used,rgb:data.rgb,blob},started)
        status('Hotovo · '+(data.trim?'ořezaný průměr · ':'')+'počet expozic '+data.used+' / '+files.length+'. Obraz je připravený pro další model. FITS ukládá data bez úpravy kontrastu.')
        return
      }
      const srVideo=task==='video'&&videoScale(el('videoSize').value)
      const c=settings(srVideo||task==='sr'||task==='srBench'||task==='srThreads',true)
      if(srVideo){c.scale=srVideo;c.target=undefined;c.title=spec.title+' → ×'+srVideo}
      if(!['zero','fast'].includes(c.kind)&&!c.file)throw Error('Nejdřív vyber soubor pro '+c.title+'.')
      const tiledVideo=!!srVideo||task==='video'&&['fill1080','fill2160','native','1080','2160','custom'].includes(el('videoSize').value)
      c.frameTuning={...c.tuning,contrast:task==='video'&&!tiledVideo&&c.tuning.contrast}
      // A full photo uses one global contrast pass after blending tiles.
      if((task==='photo'||task==='batch'||tiledVideo)&&c.tuning.contrast)delete c.frameTuning.tone
      if(measuring){
        if(compare){
          const limit=threadLimit()
          if(limit<2)throw Error('Zapni izolaci stránky v nastavení hardwaru. Potřebuješ sdílenou paměť a alespoň dvě jádra.')
          const record=await benchmark(c,signal,status,session,()=>performance.now(),[1,2,4].filter(n=>n<=limit))
          signal.throwIfAborted()
          results(c,record)
          status(record.bestThreads?'Nejrychlejší limit vláken v tomto testu · '+record.bestThreads+' · nastavení beze změny.':'Bez spolehlivého výsledku. Vyber model ONNX a zkus měření znovu.',1)
          return
        }
        const record=await benchmark(c,signal,status)
        signal.throwIfAborted()
        recordRun('Laboratoř',c,record)
        results(c,record)
        if(!record.winner){
          remember(profile(c),null)
          describe()
          throw Error('Chybí spolehlivý výsledek. Zkontroluj měření.')
        }
        const stored=remember(profile(c),record.winner)
        if(task==='srBench'){
          el('srBackend').value=stored?'auto':record.winner
          saveSR()
        }else{
          el('accelerator').value=stored?'auto':record.winner
          saveBackend()
        }
        describe()
        const best=record.rows.find(row=>row.accelerator===record.winner)
        const label=record.winner==='webnn'?best.backend:labels[record.winner]
        status('Vybráno · '+label+(stored?' · automaticky pro tento model':' · pouze pro tuto relaci'),1)
        return
      }
      if(task==='batch'){
        const files=retryFile?[retryFile]:queued.slice()
        if(!restore&&(!files.length||files.length>50))throw Error('Vyber 1 až 50 fotografií.')
        let directory
        if(!restore&&el('batchDisk').checked){
          if(el('saveQueue').checked)throw Error('Pro BigTIFF vypni ukládání dávky do prohlížeče.')
          if(c.tuning.contrast)throw Error('Pro BigTIFF vypni automatický kontrast.')
          const root=await window.showDirectoryPicker({mode:'readwrite'})
          directory=await root.getDirectoryHandle('Vision-'+crypto.randomUUID(),{create:true})
        }
        const {batch}=await import('./batch.js?v=photo145')
        const execute=async(files,c,ev,roll,checkpoint)=>{
          signal.throwIfAborted()
          engine=session({...c,transferFrames:true},signal,status)
          signal.throwIfAborted()
          const pause=el('pauseBatch')
          let gate,resume
          const reset=()=>{
            resume?.()
            gate=resume=null
            pause.textContent='Pozastavit'
          }
          reset()
          pause.hidden=false
          pause.onclick=()=>{
            if(gate)return reset()
            gate=new Promise(resolve=>{resume=resolve})
            pause.textContent='Pokračovat'
            status('Pozastavuji po dokončení aktuální dlaždice…')
          }
          const close=()=>{reset();pause.hidden=true;pause.onclick=null}
          signal.addEventListener('abort',close,{once:true})
          const {parts,ok}=await batch(files,ev,c,engine,signal,status,el('batchList'),roll,{
            checkpoint,directory,wait:()=>gate,retry:file=>run('batch',file)
          }).finally(()=>{signal.removeEventListener('abort',close);if(!signal.aborted)close()})
          signal.throwIfAborted()
          if(directory){
            status('Hotovo · '+ok+' / '+files.length+' · BigTIFF · '+directory.name,1)
            return
          }
          deliver(parts[0],'zip',null,c.title+' · '+ok+' PNG')
          if(parts.length>1){
            const prefix='Vision-'+Date.now()
            parts.forEach((part,i)=>{
              const link=i?document.createElement('a'):el('labDownload')
              if(i){
                link.href=URL.createObjectURL(part)
                partUrls.push(link.href)
                el('extraZips').append(link)
              }
              link.download=prefix+'-'+String(i+1).padStart(2,'0')+'.zip'
              link.textContent='Uložit ZIP '+(i+1)+' / '+parts.length
            })
          }
          status('Hotovo · '+ok+' / '+files.length+' · '+parts.length+' ZIP · '+c.title+' · '+engine.backend,1)
        }
        if(restore||(!retryFile&&el('saveQueue').checked))
          await savedBatch(restore,files,c,ev,roll,signal,execute)
        else await execute(files,c,ev,roll)
        return
      }
      engine=session({...c,transferFrames:true},signal,status)
      if(task==='video'){
        const {video}=await import('./video.js?v=sr116')
        signal.throwIfAborted()
        Object.assign(c,videoConfig(c))
        const data=await video(el('clip').files[0],c,engine.process,signal,(n,p,full,tiles)=>
          status((full?'Další snímky se už neukládají · ':'')+c.title+' · snímek '+n+(tiles?' · dlaždice '+tiles:'')+' · '+Math.floor(100*p)+' % · '+engine.backend,p))
        if(signal.aborted){await data.dispose?.();return}
        disposeVideo=data.dispose
        deliver(data.blob,data.ext,null,c.title+' · '+engine.backend)
        status('Hotovo · '+data.info+' · '+c.title+' · '+engine.backend)
      } else {
        const l=plan(c)
        const progress=(n,t)=>status(c.title+' · dlaždice '+n+' / '+t+' · '+engine.backend,n/t)
        if(l.disk){
          if(!canWrite)throw Error(estimate(c))
          if(c.tuning.contrast)throw Error('Pro BigTIFF vypni automatický kontrast v nastavení obrazu.')
          const handle=await window.showSaveFilePicker({suggestedName:'AiChat-'+Date.now()+'.tif'})
          signal.throwIfAborted()
          const exportFile=async cache=>{
            signal.throwIfAborted()
            stream=await handle.createWritable()
            await render(input,c,engine.process,progress,signal,l,stream,cache)
            signal.throwIfAborted()
            await stream.close()
            stream=null
            let detail=engine.backend
            if(cache){
              detail+=' · obnoveno '+cache.hits+' / '+l.count
              try{await discard()}catch{detail+=' · pracovní data smaž ručně'}
            }
            status('Hotovo · BigTIFF uložen · '+l.width+' × '+l.height+' px · '+c.title+' · '+detail,1)
          }
          if(!el('resumeBox').hidden&&el('resumeDisk').checked){
            el('diskStatus').textContent=''
            if(c.kind==='zero'&&!c.file){
              const {downloadZero}=await import('../live/models.js?v=prep1')
              c.file=await downloadZero()
              signal.throwIfAborted()
              engine.close()
              engine=session({...c,transferFrames:true},signal,status)
            }
            await exclusive(async()=>exportFile(await checkpoint(input,c,l,signal,status)))
          }else await exportFile()
          return
        }
        const img=c.kind==='sr'&&(c.scale!==c.nativeScale||l.custom)
          ?await render(input,c,engine.process,progress,signal,l)
          :await tiled(input,c,engine.process,progress)
        signal.throwIfAborted()
        status('Ukládám PNG…')
        const blob=await new Promise(resolve=>img.toBlob(resolve,'image/png'))
        signal.throwIfAborted()
        deliver(blob,'png',img,c.title+' · '+engine.backend)
        const summary='Hotovo · '+dims(img).join(' × ')+' px · '+c.title+' · '+engine.backend
        status(summary,1)
        if(task==='photo')onPhoto(img,summary)
      }
    }catch(e){
      if(!signal.aborted&&e.name==='AbortError')report('Ukládání zrušeno.')
      else if(!signal.aborted)report(e.name==='QuotaExceededError'?'Nedostatek místa. Uvolni místo a obnov výpočet.':e.message||'Výpočet selhal.',undefined,true)
    }finally{
      release()
      engine?.close()
      if(stream)await stream.abort().catch(()=>{})
      if(!signal.aborted){
        controller=null
        busy(false)
        if(!measuring&&!el('delivery').hidden)el(task==='fits'?'fitsResult':'delivery').scrollIntoView({block:'nearest'})
      }
    }
  }
  el('fitsPng').onclick=()=>{
    const img=el('fitsView').firstElementChild
    if(!img)return
    img.toBlob(blob=>{
      if(img!==el('fitsView').firstElementChild)return
      if(!blob)return report('PNG nelze uložit.',undefined,true)
      const href=URL.createObjectURL(blob)
      Object.assign(document.createElement('a'),{href,download:'Astro-'+Date.now()+'.png'}).click()
      setTimeout(()=>URL.revokeObjectURL(href),60000)
    },'image/png')
  }
  el('threadBench').onclick=()=>run('threads')
  el('srThreads').onclick=()=>run('srThreads')
  el('findBest').onclick=()=>run('bench')
  el('srBest').onclick=()=>run('srBench')
  el('forgetBest').onclick=()=>forget(false)
  el('forgetSR').onclick=()=>forget(true)
  function forget(sr){
    remember(profile(settings(sr)),null)
    el('benchReport').hidden=true
    describe()
  }
  el('whole').onclick=()=>run('photo')
  el('chain').onclick=()=>{
    const img=canvas(preview.width,preview.height)
    ctx(img).drawImage(preview,0,0)
    change(img)
  }
  el('continue').onclick=()=>{if(result)change(result)}
  el('undoInput').onclick=()=>change(original,true)
  el('discard').onclick=clear
  el('fullFits').onclick=()=>run('fullFits')
  const astroFormats=el('fits').accept
  el('cfaFits').onchange=()=>{
    const sensor=el('cfaFits').checked
    el('cfaBlock').hidden=!sensor
    el('fullFits').textContent=sensor?'Uložit plnou Bayerovu mozaiku FITS':'Připravit FITS v plném rozlišení'
    for(const id of ['biasFits','darkFits','flatFits']){
      el(id).accept=sensor?'.dng':'.fits,.fit,.fts'
      el(id).value=''
    }
    el('fitsPick').textContent=sensor?'Vybrat Bayer DNG':'Vybrat FITS nebo fotografie'
    el('fits').accept=sensor?'.dng':astroFormats
    el('fits').value=''
    el('fits').onchange()
  }
  preference(el('quickFits'),'fits:preview')
  el('quickFits').onchange=()=>{if(!el('quickFits').checked)clearDraft()}
  const sequence=el('sequenceMode'),sid=el('sidMode'),model=el('portModel'),manifest=el('portManifest')
  function portKind(){
    if(manifest.files.length)return ''
    if(sid.checked)return 'sid'
    return ['fastllve','brve','two-shots','glow-fm','realbasicvsr'].includes(sequence.value)?sequence.value:''
  }
  async function validateWeight(kind,hash){
    if(kind==='sid'){
      if((await import('../rt/sony-recipe.js')).default.source===hash)return
    }else{
      const {recipe}=await import('../rt/temporal.js?v=bulk117')
      const {weights}=await recipe(kind)
      if(weights[hash]?.family===kind)return
    }
    throw Error('SHA-256 nesouhlasí. Vyber původní váhy pro tento adaptér.')
  }
  function glowFile(files){
    if(files.length<2)return files[0]
    if(files.length!==2||files[0].size+files[1].size!==36425145){
      report('Vyber pouze GLOW-FM-S a TAESD3.')
      return
    }
    // One library entry. The combined bytes must match the pinned SHA-256.
    return new File([...files].sort((a,b)=>b.size-a.size),'GLOW-FM-S + TAESD3')
  }
  function loadWeight(file){
    if(controller)return
    const transfer=new DataTransfer()
    transfer.items.add(file)
    model.files=transfer.files
    model.dispatchEvent(new Event('change'))
  }
  function adapterOptions(){
    const kind=portKind()
    el('gpuRow').hidden=el('gpuNote').hidden=!kind
    el('probePorts').hidden=!kind||!el('portGPU').checked
    el('decoderRow').hidden=kind!=='brve'||!el('portGPU').checked
    el('verifyRow').hidden=el('decoderRow').hidden||['deep','full','local','sparse','independent','fusion'].includes(el('portDecoder').value)
    const jpeg=kind==='brve'&&[...el('portFiles').files].some(f=>/\.(?:jpe?g|heic|heif)$/i.test(f.name))
    el('floatDisk').parentElement.hidden=!supported()||el('sequenceOutput').value==='video'||
      !(kind==='sid'||kind==='brve'&&!jpeg&&model.files.length)
    el('colorRow').hidden=kind!=='brve'||jpeg
    el('jpegHelp').hidden=kind!=='brve'||el('sequenceOutput').value==='video'
    el('brveHelp').hidden=kind!=='brve'||jpeg||el('sequenceOutput').value==='video'
  }
  adapterOptions()
  const refreshWeights=library(el('portLibrary'),()=>({kind:portKind(),file:model.files[0]}),loadWeight,validateWeight)
  function selectAdapter(kind){
    if(controller)return false
    if((sid.checked?'sid':sequence.value)===kind&&!manifest.files.length)return true
    if((model.files.length||manifest.files.length||el('portResults').children.length)&&
      !confirm('Přepnout adaptér a zrušit výběr modelu, profilu a výsledku? Uložené kopie zůstanou.')){
      return false
    }
    model.value=manifest.value=''
    sequence.value=kind==='sid'?'':kind
    sid.checked=kind==='sid'
    sequence.dispatchEvent(new Event('change'))
    return true
  }
  for(const link of document.querySelectorAll('[data-adapter]'))link.onclick=event=>{
    if(!selectAdapter(link.dataset.adapter))event.preventDefault()
  }
  function openWeight(kind,file){
    if(!selectAdapter(kind))return false
    loadWeight(file)
    el('ports').open=true
    el('ports').scrollIntoView({block:'start'})
    return true
  }
  refreshWeights()
  const output=el('sequenceOutput'),files=el('portFiles'),defaultAccept=files.accept
  function videoOptions(clear=true){
    const raw=sequence.value==='brve',movie=output.value==='video'
    output.parentElement.hidden=!raw&&sequence.value!=='fastllve'
    el('sequenceDisk').parentElement.hidden=!movie
    el('sequenceRGB').hidden=!movie||raw
    el('sequenceRaw').hidden=!movie||!raw
    el('fastHelp').hidden=movie||sequence.value!=='fastllve'
    const accept=movie?(raw?'.dng,.jpg,.jpeg,.heic,.heif':'video/*'):defaultAccept
    if(files.accept!==accept){files.value='';resetDng()}
    files.accept=accept
    files.multiple=!movie||raw
    adapterOptions()
    el('portLabel').textContent=movie?(raw?'Série Bayer DNG nebo JPG/JPEG nebo HEIF · experiment':'Videoklip'):raw&&!manifest.files.length?'3 DNG nebo 1 či 3 JPG/JPEG nebo HEIF · experiment':'Tenzory, DNG nebo obrázky PNG, JPEG a HEIF'
    el('runPorts').textContent=movie?'Vytvořit video':'Spustit adaptér'
    if(clear)showPorts()
  }
  output.onchange=()=>videoOptions()
  function syncFamily(reset){
    const vsr=sequence.value==='realbasicvsr'
    if(reset||vsr||!['brve','fastllve'].includes(sequence.value))output.value=vsr?'video':'frame'
    el('windowFrames').parentElement.hidden=vsr
    el('vsrHelp').hidden=!vsr
    el('fastVideoHelp').hidden=vsr
    const family=el('sequenceMode').value
    model.multiple=family==='glow-fm'
    el('shotsHelp').hidden=family!=='two-shots'
    el('glowHelp').hidden=family!=='glow-fm'
    const active=!!family
    if(active)el('sidMode').checked=false
    el('sidMode').disabled=active
    el('sidRatio').disabled=active&&family!=='two-shots'
    videoOptions(reset)
  }
  sequence.addEventListener('change',()=>syncFamily(true))
  window.addEventListener('pageshow',()=>{if(!controller){syncFamily(false);refreshWeights()}})
  manifest.addEventListener('change',()=>videoOptions())
  model.addEventListener('change',()=>{
    if(sequence.value==='glow-fm'&&model.files.length>1){
      const combined=glowFile(model.files)
      if(combined)loadWeight(combined)
      else model.value=''
    }
  })
  el('probeClip').onclick=()=>run('clipProbe')
  el('probePorts').onclick=()=>run('probe')
  el('runPorts').onclick=()=>run('ports')
  for(const id of ['portModel','portManifest','portFiles','sequenceMode','sidMode','sidRatio','sidSIMD','portGPU','portDecoder','portVerify','portColor'])el(id).onchange=()=>{showPorts();adapterOptions();refreshWeights()}
  el('linearRaw').onclick=()=>run('linear')
  el('halt').onclick=()=>{cancel();report('Zpracování zastaveno.')}
  let queued=[]
  const folder=el('folderInput'),queue=el('fileQueue'),list=el('queuedFiles')
  el('batchDisk').disabled=typeof window.showDirectoryPicker!=='function'
  el('batchFolder').hidden=!('webkitdirectory' in folder)
  el('openQueue').onclick=()=>queue.showModal()
  el('closeQueue').onclick=()=>queue.close()
  const savedBatch=queueStore(el)
  el('resumeQueue').onclick=()=>run('batch',null,true)
  el('runBatch').onclick=()=>run('batch')
  folder.onchange=el('photos').onchange=event=>{
    const extensions=el('photos').accept.split(',')
    const files=Array.from(event.target.files).filter(f=>event.target!==folder||extensions.some(ext=>f.name.toLowerCase().endsWith(ext)))
    event.target.value=''
    const checks=files.map((file,i)=>{
      const box=Object.assign(document.createElement('input'),{type:'checkbox',checked:i<50})
      const label=document.createElement('label')
      label.append(box,file.webkitRelativePath||file.name)
      const li=document.createElement('li')
      li.append(label)
      return {box,li}
    })
    function update(){
      queued=files.filter((f,i)=>checks[i].box.checked)
      el('queueCount').textContent=el('batchName').textContent=files.length?'Vybráno '+queued.length+' z '+files.length+' · limit 50 fotografií':'Žádné podporované fotografie.'
      const total=queued.reduce((n,f)=>n+f.size,0)
      el('queueBudget').textContent=queued.length?'Vstupy '+(total/1048576).toFixed(1)+' MiB · postupně po jedné fotce. Dvě RGBA plochy při 12 Mpx potřebují asi 92 MiB plus model, dekodér a archiv. Před opakováním chyby ulož hotový ZIP.':''
      el('runBatch').disabled=!queued.length||queued.length>50
      el('batchList').replaceChildren()
      clear()
    }
    list.replaceChildren(...checks.map(x=>x.li))
    list.onchange=update
    el('openQueue').disabled=!files.length
    el('queueAll').onclick=()=>{checks.forEach(({box},i)=>box.checked=i<50);update()}
    el('queueNone').onclick=()=>{checks.forEach(({box})=>box.checked=false);update()}
    update()
    if(files.length>50)queue.showModal()
  }
  for(const [id,label,button,task] of [['negative','rawName','developOne','develop'],['clip','clipName','convert','video'],['fits','fitsName','stack','fits']]){
    el(id).onchange=()=>{
      const files=el(id).files
      el(label).textContent=files.length>1?files.length+' souborů':files[0]?.name||''
      if(id==='fits'){
        el('fullFits').disabled=!files.length
        el('fixedBayer').checked=false
        el('fixedBayer').parentElement.hidden=!el('cfaFits').checked||files.length<2
      }
      if(id==='clip')inspectClip(files[0])
      el(button).disabled=!files.length
      clear()
    }
    el(button).onclick=()=>run(task)
  }
  el('resumeVideo').disabled=el('forgetVideo').disabled=!(window.indexedDB&&navigator.locks&&crypto.subtle)
  el('forgetVideo').onclick=async()=>{
    try{
      const {discardVideo}=await import('./video-resume.js')
      await discardVideo()
      report('Uložené snímky videa byly smazány.')
    }catch(e){report(e.message)}
  }
  el('sequenceDisk').disabled=el('videoDisk').disabled=!supported()
  el('videoDisk').onchange=el('videoMbps').onchange=describe
  for(const id of ['videoWidth','videoHeight'])el(id).oninput=()=>{if(clipMeta)showClipPlan(settings(false,true))}
  el('clearVideoTemp').disabled=!supported()
  el('clearVideoTemp').onclick=async()=>{
    try{report('Odstraněné nepoužívané soubory videa · '+await removeUnused())}
    catch{report('Dočasné soubory nelze odstranit.')}
  }
  window.addEventListener('pagehide',event=>{
    cancel()
    if(!event.persisted){disposeVideo?.();showPorts()}
  })
  return {describe,settings,validateWeight,glowFile,openWeight,weightFile:kind=>portKind()===kind?model.files[0]:undefined,get busy(){return !!controller},reset(img,demo){
    cancel()
    clear()
    original?.close?.()
    original=input=img
    sample=demo
    step=0
    describe()
  }}
}
