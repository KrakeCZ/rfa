import {canvas,ctx,tiled,checkSize} from './tiles.js?v=2'
import {session} from './session.js?v=1'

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
  function describe(){
    if(!input)return
    const config=select()
    el('sourceSize').textContent=(step?'Krok '+step+' · ':'')+dims(input).join(' × ')+' px'
    el('method').textContent=config.title+' · '+({wasm:'CPU',webgpu:'WebGPU',webnn:'WebNN'})[config.accelerator]+
      ' · dlaždice s překryvem 25 %. Celá fotka zachová rozměry do 16 Mpx a 8192 px na straně.'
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
    for(const node of document.querySelectorAll('#labActions,#model,.selector,.intro'))node.inert=on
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
    clear()
    controller=new AbortController()
    const {signal}=controller
    busy(true)
    report('Připravuji výpočet…')
    el('labJob').scrollIntoView({block:'nearest'})
    const status=(...args)=>{if(!signal.aborted)report(...args)}
    let engine
    try {
      if(task==='fits'){
        const files=[...el('fits').files]
        const data=await fits(files,signal,status)
        signal.throwIfAborted()
        const img=canvas(data.w,data.h)
        ctx(img).putImageData(new ImageData(data.rgba,data.w,data.h),0,0)
        original=input=img
        sample=false
        step=0
        use(img,false)
        deliver(new Blob([data.fits],{type:'application/fits'}),'fits')
        status('Hotovo · počet expozic '+files.length+'. Náhled je nahoře připravený pro další model.')
        return
      }
      const c=select()
      if(task==='sr')Object.assign(c,{kind:'sr',w:128,h:128,edge:128,scale:4,
        file:el('srFile').files[0],title:'Real-ESRGAN ×4',tuning:{color:'rgb',strength:c.tuning.strength}})
      if(!['zero','fast'].includes(c.kind)&&!c.file)throw Error('Nejdřív vyber soubor pro '+c.title+'.')
      c.frameTuning={...c.tuning,contrast:task==='video'&&c.tuning.contrast}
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
        const [w,h]=dims(input)
        checkSize(w*c.scale,h*c.scale)
        const img=await tiled(input,c,engine.process,(n,t)=>
          status(c.title+' · dlaždice '+n+' / '+t+' · '+engine.backend,n/t))
        signal.throwIfAborted()
        status('Ukládám PNG…')
        const blob=await new Promise(resolve=>img.toBlob(resolve,'image/png'))
        signal.throwIfAborted()
        deliver(blob,'png',img)
        status('Hotovo · '+dims(img).join(' × ')+' px · '+c.title+' · '+engine.backend)
      }
    }catch(e){
      if(!signal.aborted)report(e.message||'Výpočet selhal.',undefined,true)
    }finally{
      engine?.close()
      if(!signal.aborted){controller=null;busy(false)}
    }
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
      clear()
    }
    el(button).onclick=()=>run(task)
  }
  window.addEventListener('pagehide',cancel)
  return {describe,reset(img,demo){
    cancel()
    clear()
    original=input=img
    sample=demo
    step=0
    describe()
  }}
}
