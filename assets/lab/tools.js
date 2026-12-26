import {benchmark,profile,labels,remember,saved,eta,keepAwake} from './performance.js?v=1'
import {layout,render} from './large.js?v=1'
import {canvas,ctx,tiled} from './tiles.js?v=3'
import {session} from './session.js?v=2'

const el=id=>document.getElementById(id)
const dims=img=>[img.naturalWidth||img.width,img.naturalHeight||img.height]
function fits(files,signal,status) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker('./assets/lab/fits.js?v=1',{type:'module'})
    function end(data,error) {
      worker.terminate()
      signal.removeEventListener('abort',abort)
      if(error)reject(error)
      else resolve(data)
    }
    const abort=()=>end(null,signal.reason)
    signal.addEventListener('abort',abort,{once:true})
    worker.onerror=()=>end(null,Error('Zpracování FITS selhalo.'))
    worker.onmessage=({data})=>{
      if(data.error)end(null,Error(data.error))
      else if(data.done)status('Expozice '+data.done+' / '+data.total,data.done/data.total)
      else end(data)
    }
    worker.postMessage({files})
  })
}

export function tools({select,use,preview}) {
  let original,sample,input,result,url,controller,step=0
  function report(text,progress,error=false){
    el('labStatus').textContent=text
    el('labStatus').toggleAttribute('data-error',error)
    if(progress===undefined)el('labMeter').removeAttribute('value')
    else el('labMeter').value=progress
  }
  const canWrite=typeof window.showSaveFilePicker==='function'
  el('diskOption').hidden=!canWrite
  const device={webgpu:!!navigator.gpu,webnn:!!navigator.ml,video:!!(window.VideoEncoder&&window.VideoDecoder),
    wake:!!navigator.wakeLock,disk:canWrite,threads:navigator.hardwareConcurrency}
  el('deviceInfo').textContent='Dostupná rozhraní · '+['WebGPU','WebNN','WebCodecs','Wake Lock','zápis na disk']
    .filter((_,i)=>Object.values(device)[i]).join(' · ')+' · logická jádra '+(device.threads||'?')+
    '. PNG do 64 Mpx, větší výstup do BigTIFF. Skutečný limit závisí na paměti.'
  el('awake').checked=device.wake
  el('awake').disabled=!device.wake
  let benchUrl
  function results(c,record){
    el('benchTitle').textContent=c.title+' · '+c.w+' × '+c.h+' px'
    const body=el('benchRows')
    body.replaceChildren()
    for(const row of record.rows){
      const tr=body.insertRow()
      tr.insertCell().textContent=row.backend||labels[row.accelerator]
      if(row.error){
        const td=tr.insertCell()
        td.colSpan=2
        td.textContent=row.error
      }else{
        tr.insertCell().textContent=row.ms.toFixed(2)+' ms'
        tr.insertCell().textContent=(1000/row.ms).toFixed(1)
      }
    }
    const data={version:'V1',date:new Date().toISOString(),model:c.kind,hash:c.hash,
      width:c.w,height:c.h,scale:c.scale,tuning:c.frameTuning,device,...record}
    if(benchUrl)URL.revokeObjectURL(benchUrl)
    benchUrl=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    Object.assign(el('exportBench'),{href:benchUrl,download:'vision-v1.json'})
    el('benchReport').hidden=false
    el('performanceBox').open=true
  }
  function settings(sr=false){
    const c=select()
    const choice=el('labBackend').value
    if(sr){
      const scale=Number(el('srScale').value)
      Object.assign(c,{kind:'sr',hash:undefined,w:128,h:128,edge:128,scale,
        file:el('srFile').files[0],title:'Real-ESRGAN ×4'+(scale===4?'':' → ×'+scale),
        tuning:{color:'rgb',strength:c.tuning.strength}})
    }
    c.accelerator=(choice==='auto'?saved(profile(c)):choice)||c.accelerator
    return c
  }
  function plan(c){
    return layout(...dims(input),c,canWrite&&el('toDisk').checked)
  }
  function estimate(c){
    try{
      const l=plan(c)
      const size=l.width+' × '+l.height+' px · '+(l.width*l.height/1e6).toLocaleString('cs-CZ')+' Mpx'
      if(!l.disk)return size+' · PNG'+(l.width*l.height>16e6?' · vysoká spotřeba paměti':'')
      return size+' · BigTIFF '+(l.bytes/1e9).toFixed(3)+' GB · '+l.count+' dlaždic. '+
        (canWrite?'Ověř volné místo. Bez náhledu a řetězení.':'Chybí přímý zápis. Zkus Chrome nebo Edge na počítači, případně menší výstup.')
    }catch(e){return e.message}
  }
  for(const id of ['labBackend','srScale','toDisk'])el(id).onchange=describe
  function describe(){
    if(!input)return
    const config=settings()
    el('sourceSize').textContent=(step?'Krok '+step+' · ':'')+dims(input).join(' × ')+' px'
    el('method').textContent=config.title+' · '+({wasm:'CPU',webgpu:'WebGPU',webnn:'WebNN'})[config.accelerator]+
      ' · překrývající se dlaždice · '+estimate(config)
    const sr=settings(true)
    const best=saved(profile(config))
    el('bestInfo').textContent=config.title+' · '+(best?'uloženo '+labels[best]:'bez uloženého měření')
    el('forgetSR').hidden=!saved(profile(sr))
    el('srEstimate').textContent=labels[sr.accelerator]+' · '+estimate(sr)
    el('upscale').textContent='Zvětšit '+el('srScale').value+'×'
    el('undoInput').hidden=!step
  }
  function clear(){
    if(url)URL.revokeObjectURL(url)
    url=result=null
    el('labDownload').removeAttribute('href')
    el('processed').removeAttribute('src')
    el('processed').hidden=el('delivery').hidden=true
    report('')
  }
  function deliver(blob,ext,img=null){
    if(!blob)throw Error('Export se nezdařil. Zkus menší soubor.')
    result=img
    url=URL.createObjectURL(blob)
    Object.assign(el('labDownload'),{href:url,download:'AiChat-'+Date.now()+'.'+ext,textContent:'Uložit '+ext.toUpperCase()})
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
    for(const node of document.querySelectorAll('#labActions,#model,.selector,.intro,#delivery'))node.inert=on
    el('labJob').hidden=!on
  }
  function cancel(){
    controller?.abort()
    controller=null
    busy(false)
  }
  async function run(task){
    if(controller||!input)return
    if(!el('cancel').hidden)el('cancel').click()
    const measuring=task==='bench'||task==='srBench'
    if(!measuring)clear()
    else el('benchReport').hidden=true
    controller=new AbortController()
    const {signal}=controller
    busy(true)
    report('Připravuji výpočet…')
    el('labJob').scrollIntoView({block:'nearest'})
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
      if(task==='fits'){
        const files=[...el('fits').files]
        const data=await fits(files,signal,status)
        signal.throwIfAborted()
        const img=canvas(data.w,data.h)
        ctx(img).putImageData(new ImageData(data.rgba,data.w,data.h),0,0)
        original?.close?.()
        original=input=img
        sample=false
        step=0
        use(img,false)
        deliver(new Blob([data.fits],{type:'application/fits'}),'fits')
        status('Hotovo · počet expozic '+files.length+'. Náhled je nahoře připravený pro další model.')
        return
      }
      const c=settings(task==='sr'||task==='srBench')
      if(c.kind==='sr'&&c.file?.size>20*1024*1024)throw Error('Vyber ONNX do 20 MiB.')
      if(!['zero','fast'].includes(c.kind)&&!c.file)throw Error('Nejdřív vyber soubor pro '+c.title+'.')
      c.frameTuning={...c.tuning,contrast:task==='video'&&c.tuning.contrast}
      if(measuring){
        const record=await benchmark(c,signal,status)
        signal.throwIfAborted()
        results(c,record)
        if(!record.winner){
          remember(profile(c),null)
          describe()
          throw Error('Chybí spolehlivý výsledek. Zkontroluj měření.')
        }
        const stored=remember(profile(c),record.winner)
        el('labBackend').value=stored?'auto':record.winner
        describe()
        status('Vybráno · '+labels[record.winner]+(stored?' · automaticky pro tento model':' · pouze pro tuto relaci'),1)
        return
      }
      engine=session(c,signal,status)
      if(task==='video'){
        const {video}=await import('./video.js?v=2')
        signal.throwIfAborted()
        c.w=Math.min(c.w,512)
        c.h=Math.min(c.h,512)
        const data=await video(el('clip').files[0],c,engine.process,signal,(n,p)=>
          status(c.title+' · snímek '+n+' · '+Math.floor(100*p)+' % · '+engine.backend,p))
        signal.throwIfAborted()
        deliver(data.blob,data.ext)
        status('Hotovo · '+data.info+' · '+c.title+' · '+engine.backend)
      } else {
        const l=plan(c)
        const progress=(n,t)=>status(c.title+' · dlaždice '+n+' / '+t+' · '+engine.backend,n/t)
        if(l.disk){
          if(!canWrite)throw Error(estimate(c))
          if(c.tuning.contrast)throw Error('Pro BigTIFF vypni automatický kontrast v nastavení obrazu.')
          const handle=await window.showSaveFilePicker({suggestedName:'AiChat-'+Date.now()+'.tif'})
          signal.throwIfAborted()
          stream=await handle.createWritable()
          await render(input,c,engine.process,progress,signal,l,stream)
          signal.throwIfAborted()
          await stream.close()
          stream=null
          status('Hotovo · BigTIFF uložen · '+l.width+' × '+l.height+' px · '+c.title+' · '+engine.backend,1)
          return
        }
        const img=c.kind==='sr'&&c.scale!==4
          ?await render(input,c,engine.process,progress,signal,l)
          :await tiled(input,c,engine.process,progress)
        signal.throwIfAborted()
        status('Ukládám PNG…')
        const blob=await new Promise(resolve=>img.toBlob(resolve,'image/png'))
        signal.throwIfAborted()
        deliver(blob,'png',img)
        status('Hotovo · '+dims(img).join(' × ')+' px · '+c.title+' · '+engine.backend)
      }
    }catch(e){
      if(!signal.aborted&&e.name==='AbortError')report('Ukládání zrušeno.')
      else if(!signal.aborted)report(e.message||'Výpočet selhal.',undefined,true)
    }finally{
      release()
      engine?.close()
      if(stream)await stream.abort().catch(()=>{})
      if(!signal.aborted){controller=null;busy(false)}
    }
  }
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
  el('halt').onclick=()=>{cancel();report('Zpracování zastaveno.')}
  for(const [id,label,button,task] of [['srFile','srName','upscale','sr'],['clip','clipName','convert','video'],['fits','fitsName','stack','fits']]){
    el(id).onchange=()=>{
      const files=el(id).files
      el(label).textContent=files.length>1?files.length+' souborů':files[0]?.name||''
      el(button).disabled=!files.length
      if(task==='sr')el('srBest').disabled=!files.length
      clear()
    }
    el(button).onclick=()=>run(task)
  }
  window.addEventListener('pagehide',cancel)
  return {describe,reset(img,demo){
    cancel()
    clear()
    original?.close?.()
    original=input=img
    sample=demo
    step=0
    describe()
  }}
}
