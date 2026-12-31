import {restoreInput,changeInput,showInput} from './live/input-size.js?v=lite109'
import {computeWorker} from './live/nn-window.js?v=auto1'
import {nnReasons} from './live/nn-support.js?v=auto1'
import {policy,nextBackend,transition} from './lab/policy.js?v=auto1'
import {mountHardware,cancelHardware} from './lab/hardware.js?v=start97'
import {catalog,selectWeight} from './live/catalog.js?v=pick123'
const selectedAdapter=catalog(document.querySelector('#families'),file=>{
  if(mode!=='custom')throw Error('Nejdřív zvol Vlastní model.')
  return openModel(file)
})
import './lab/offline.js?v=compact'
import {backendLabel,fallbackReason,matches,labels} from './lab/session.js?v=run115'
import {setupTuning,tuning,tone} from './live/controls.js?v=looks1'
import {beforeModel,afterModel,applyTone} from './live/effects.js?v=studio2'
import {readCustom} from './live/custom.js?v=lite109'
import {modelBackends} from './live/preferences.js?v=1'
import {resolution} from './live/resolution.js?v=2'
import {prepareWeights,MIR} from './live/models.js?v=prep1'
const $=q=>document.querySelector(q)
const $$=q=>[...document.querySelectorAll(q)]
const normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
const gh='https://github.com/KrakeCZ/rfa/blob/main/'
const photo=$('#photo'),photoState=$('#photoState')
const source=$('#before'),result=$('#after'),divider=$('#split'),statusLine=$('#status')
const context=canvas=>canvas.getContext('2d',{willReadFrequently:true})
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
const modes={zero:'Zero-DCE',mir:'MIRNet',fast:'Fast Retinex',custom:'TFLite',astro:'Astro ONNX'}
function modeTitle(){
  return mode==='custom'?spec?.profile?.name||'TFLite':modes[mode]
}
const buttons={zero:'zero',mir:'mirnet',fast:'fast',custom:'custom',astro:'astro'}
const files={},astroHashes=new WeakMap()
let demo=true,mirReady=false,pending=null,mode='zero',seq=0,notice,timer,spec,output,token=0
let fullSize=false
import {library} from './live/library.js?v=pick123'
const profiles=setupTuning()
resolution($('#quality'),'photo',128)
$('#useMir').onclick=()=>{
  if(spec?.hash!==MIR||lab.busy)return
  files.mir=files.custom
  show('mir')
  $('#quality').focus()
}
const weightKinds=['sid','realbasicvsr','fastllve','brve','two-shots','glow-fm']
function weightKind(){
  const kind=mode==='custom'&&selectedAdapter()
  return weightKinds.includes(kind)?kind:null
}
function updatePicker(){
  const local=$('#localModel')
  local.multiple=mode==='custom'
  // Android may report Sony's .data-00000-of-00001 as an unknown type.
  const formats={zero:'.pth,.tflite',mir:'.zip,.tflite',astro:'.onnx'}
  local.accept=mode==='custom'?'':formats[mode]+',application/octet-stream'
}
$('#families select').addEventListener('change',updatePicker)
const refresh=library($('#library'),()=>{
  const kind=weightKind()
  if(!kind)return {kind:mode,file:files[mode]}
  const variant=$('#families select').selectedOptions[0]?.dataset.variant
  const filter=variant?async items=>{
    const {recipe}=await import('./rt/temporal.js?v=bulk117')
    const {weights}=await recipe(kind)
    return items.filter(item=>weights[item.hash]?.name===variant)
  }:null
  return {kind,file:lab.weightFile(kind),filter}
},file=>weightKind()?lab.openWeight(weightKind(),file):openModel(file),
  (kind,hash)=>weightKinds.includes(kind)?lab.validateWeight(kind,hash):undefined)
for(const selector of ['#families select','#portModel','#portManifest','#sequenceMode','#sidMode']){
  $(selector).addEventListener('change',()=>queueMicrotask(refresh))
}
import {tools} from './lab/tools.js?v=compact133'
const backends=modelBackends('lab',$('#accelerator'),$('#labBackend'))
const lab=tools({
  saveBackend:backends.save,
  select(){
    const settings=tuning(mode)
    if(mode==='custom')settings.ranges={inRange:$('#inRange').value,outRange:$('#outRange').value,order:$('#order').value}
    const edge=mode==='mir'?Number($('#quality').value):mode==='astro'?256:512
    const size=mode==='custom'&&spec?spec.input:{w:edge,h:edge}
    return {kind:mode,threadModel:mode==='astro'||(mode==='custom'&&!!spec?.profile?.edge),file:files[mode],hash:mode==="custom"?spec?.hash:astroHashes.get(files[mode]),w:size.w,h:size.h,edge,scale:1,
      tuning:settings,title:modeTitle()}
  },
  use(img,sample){seq++;photoState.textContent='';drawInput(img,sample,true)},
  onPhoto(img,text){
    // Downsample only for the comparison. The download keeps every pixel.
    const c=context(result)
    c.imageSmoothingQuality='high'
    c.drawImage(img,0,0,result.width,result.height)
    $('#right').textContent=modeTitle()
    statusLine.textContent=text
    $('#saveFull').hidden=false
    $('#pin').disabled=false
  },
  onDiscard(){ $('#saveFull').hidden=true;$('#pin').disabled=!output },
  onZero:rememberZero,
  preview:result
})
function rememberZero(file){
  if(files.zero)return
  files.zero=file instanceof File?file:new File([file],file.size===320017?'Epoch99.pth':'zerodce_512.tflite')
  if(mode==='zero'){
    $('#chosen').textContent=files.zero.name
    $('#modelFile').hidden=false
    $('#zeroInfo').hidden=true
    $('#whole').textContent='Zpracovat fotku'
    $('#run').textContent='Vytvořit náhled'
    $('#pickName').textContent='Změnit model'
    refresh()
  }
}
function notify(message) {
  $('#toast').textContent=message
  $('#toast').hidden=false
  clearTimeout(notice)
  notice=setTimeout(()=>$('#toast').hidden=true,3200)
}
// A reference is display-only, never an input for inference, export or chaining.
const reference=$('#reference')
function unpin(){
  reference.hidden=$('#unpin').hidden=true
  reference.width=reference.height=1
  $('.tag.left').textContent='Vstup'
  $('#pinInfo').textContent=''
  split()
}
$('#unpin').onclick=unpin
$('#pin').onclick=()=>{
  if(lab.busy||(!output&&$('#saveFull').hidden))return
  reference.width=result.width
  reference.height=result.height
  context(reference).drawImage(result,0,0)
  reference.hidden=$('#unpin').hidden=false
  $('.tag.left').textContent='A · '+modeTitle()
  $('#pinInfo').textContent='Vlevo je uložený náhled '+modeTitle()+' · '+result.width+' × '+result.height+' px. Vpravo vyzkoušej další úpravu stejného vstupu.'
  split()
}
function split() {
  divider.setAttribute('aria-label',reference.hidden?'Podíl původního obrázku':'Podíl připnutého náhledu')
  $('#comparison').style.setProperty('--pos',divider.value+'%')
  divider.setAttribute('aria-valuetext',divider.value+' % '+$('.tag.left').textContent)
  $('.tag.left').hidden=divider.value<21
  $('#right').hidden=divider.value>69
}
divider.addEventListener('input',split)
function working(busy) {
  if(busy)cancelHardware()
  const ready=mode==='fast'||mode==='zero'||!!files[mode]
  $('#whole').hidden=!fullSize||busy||!ready
  $('#run').hidden=fullSize||busy||(mode==='fast'?!!output:mode!=='zero'&&!files[mode])
  $('#cancel').hidden=!busy
  $('#manual').hidden=busy||mode==='fast'
  $('#progress').hidden=!busy
  $('#progress').removeAttribute('value')
  $('#savePhoto').hidden=busy||!output
  $('#chain').hidden=busy||!output
  $('#forget').disabled=busy
}
function stop() {
  token++
  clearTimeout(timer)
  pending?.terminate()
  pending=null
  working(false)
}
function blend() {
  const c=context(result)
  c.drawImage(source,0,0)
  if(!output)return
  // The thumbnail can be re-toned instantly, without repeating inference.
  const layer=canvas(result.width,result.height),g=context(layer)
  g.drawImage(output,0,0,layer.width,layer.height)
  const data=g.getImageData(0,0,layer.width,layer.height)
  applyTone(data.data,tone())
  g.putImageData(data,0,0)
  c.globalAlpha=Number($('#strength').value)/100
  c.drawImage(layer,0,0)
  c.globalAlpha=1
}
function clear() {
  $('#saveFull').hidden=true
  output=null
  $('#pin').disabled=true
  stop()
  $('#right').textContent='Bez úpravy'
  $('#savePhoto').hidden=true
  blend()
}
function finish(img,text,label=modeTitle()) {
  output=img
  $('#pin').disabled=false
  stop()
  $('#right').textContent=label
  statusLine.textContent=text
  blend()
}
function fast(requested='wasm',reason) {
  const data=context(source).getImageData(0,0,source.width,source.height)
  const p=data.data,settings=tuning(mode)
  delete settings.tone
  const original=beforeModel(p,settings)
  for(let i=0;i<p.length;i+=4) {
    const y=.213*p[i]+.715*p[i+1]+.072*p[i+2]
    for(let k=i;k<i+3;k++)p[k]=1.5*(y+1.3*(p[k]-y))-23.75
  }
  afterModel(p,original,settings)
  const img=canvas(data.width,data.height)
  context(img).putImageData(data,0,0)
  finish(img,backendLabel(requested,'CPU',reason)+' · Barevná matice z AiChatu. Nejtmavší odstíny mohou zmizet.')
}
function setQuality(full){
  fullSize=full
  $('#nativeSize').setAttribute('aria-pressed',String(full))
  $('#quickSize').setAttribute('aria-pressed',String(!full))
}
for(const [id,full] of [['nativeSize',true],['quickSize',false]]){
  $('#'+id).onclick=()=>{
    if(fullSize===full)return
    setQuality(full)
    show(mode,true)
  }
}
$('#accelerator').onchange=()=>show(mode)
function show(next,sample=false) {
  mode=next
  const modelHash=mode==='custom'?spec?.hash:astroHashes.get(files[mode])
  backends.select(mode,modelHash)
  profiles.select(mode,modelHash,mode==='custom'?spec:null)
  refresh()
  lab.describe()
  clear()
  for(const [key,id] of Object.entries(buttons))$('#'+id).setAttribute('aria-pressed',mode===key)
  const lite=mode==='mir'||mode==='custom'
  $('#manualBox').hidden=!lite
  $('#families').hidden=$('#customRanges').hidden=$('#customHint').hidden=mode!=='custom'
  $('#mirSize').hidden=$('#mirHint').hidden=mode!=='mir'
  $('#astroHint').hidden=mode!=='astro'
  $('#useMir').hidden=mode!=='custom'||spec?.hash!==MIR
  showInput($('#customSize'),mode==='custom',spec)
  $('#modelShape').textContent=mode==='mir'?'':mode==='custom'?
    (spec?(spec.profile?.name||'TFLite')+' · '+spec.input.w+' × '+spec.input.h+' px':'Rozměry vstupu zjistíme po načtení souboru.'):
    mode==='astro'?'Pevný vstup Astro ONNX · 256 × 256 px':
    mode==='zero'?'Zero-DCE · vstup 512 × 512 px':'Fast Retinex · bez pevného vstupu modelu'
  $('#zeroInfo').hidden=mode!=='zero'||!!files.zero
  $('#modelFile').hidden=!files[mode]
  $('#chosen').textContent=files[mode]?.name||''
  if(mode==='custom'&&spec)$('#chosen').textContent+=' · '+spec.input.w+' × '+spec.input.h+' · '+spec.input.dtype+' · '+spec.input.layout
  $('#pickName').textContent=files[mode]?'Změnit model':mode==='astro'?'Vybrat .onnx':mode==='mir'?'Vybrat MIRNet':'Vybrat model'
  updatePicker()

  const load=mode==='zero'&&!files.zero
  $('#run').textContent=load?'Načíst model a vytvořit náhled':'Vytvořit náhled'
  $('#whole').textContent=load?'Načíst model a zpracovat fotku':'Zpracovat fotku'
  if(fullSize){
    statusLine.textContent=files[mode]||mode==='zero'||mode==='fast'?'':'Vyber model z úložiště.'
    return
  }
  const t=tuning(mode)
  if(mode==='fast')return lab.settings().accelerator!=='wasm'?run():fast()
  if(sample&&demo&&!files[mode]&&!t.manual&&t.color==='rgb'&&!t.contrast) {
    if(mode==='mir'&&mirReady)return finish($('#mirResult'),'Předpočítaná ukázka MIRNetu při 400 × 400 px. Vlastní výpočet spustíš po výběru souboru.')
    if(mode==='zero'&&$('#enhanced').complete&&$('#enhanced').naturalWidth)return finish($('#enhanced'),'Předpočítaná ukázka na testovací kresbě. Posuň dělicí čáru.')
  }
  statusLine.textContent=files[mode]||mode==='zero'?'Náhled spustíš tlačítkem níže.':'Vyber model z úložiště a spusť výpočet.'
}
function drawInput(img,sample,chain=false) {
  if(!chain)lab.reset(img,sample)
  if (!$('#cancel').hidden) stop()
  const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height
  const factor=Math.min(1,512/Math.max(w,h))
  result.width=source.width=Math.max(1,Math.round(w*factor))
  result.height=source.height=Math.max(1,Math.round(h*factor))
  $('#comparison').style.aspectRatio=source.width+' / '+source.height
  $('#comparison').style.maxWidth='min(100%, '+(source.width/source.height*67)+'svh, '+(source.width/source.height*600)+'px)'
  const t=context(source)
  t.fillStyle='#000'
  t.fillRect(0,0,source.width,source.height)
  t.drawImage(img,0,0,source.width,source.height)
  source.dataset.ready="1"
  demo=sample
  $('#reset').hidden=demo
  $('#picture').textContent=demo?'Testovací obraz': 'Vlastní fotografie'
  $('#dims').textContent=$('#nativeDims').textContent=w+' × '+h+' px'
  $('#quickDims').textContent=source.width+' × '+source.height+' px'
  setQuality(!sample)
  divider.value='47'
  unpin()
  $('#photoLimit').hidden=demo
  show(mode,true)
}
async function decodeDemo(img,ms){
  let timer
  try{
    if(img.complete&&!img.naturalWidth)img.src=img.src
    await Promise.race([img.decode(),new Promise((_,reject)=>{timer=setTimeout(reject,ms)})])
    return true
  }catch{return false}
  finally{clearTimeout(timer)}
}
async function startDemo() {
  const ticket=++seq
  const initial=!source.dataset.ready
  const [raw,,mir]=await Promise.all([decodeDemo($('#raw'),10000),
    decodeDemo($('#enhanced'),2500),decodeDemo($('#mirResult'),2500)])
  if(ticket!==seq)return
  if(!raw){
    $('#reset').hidden=false
    statusLine.textContent='Ukázka se nenačetla. Zkus vrátit testovací obrázek nebo vyber vlastní fotku.'
    return
  }
  mirReady=mir
  if(initial)mode=hashMode()||mode
  drawInput($('#raw'),true)
  if(hashMode())$('#comparison').scrollIntoView({block:'center'})
}
async function importPhoto(){
  const f=photo.files[0]
  if(!f)return
  // Capture before clearing so even an identical second selection fires change.
  photo.value=''
  const ticket=++seq
  const fail=text=>{
    if(ticket!==seq)return
    photoState.textContent=text
    if(!source.dataset.ready)startDemo()
  }
  if(!f.size||f.size>256*1024*1024)return fail('Vyber neprázdnou fotku do 256 MiB.')
  // Some phone file providers send no MIME type. Derive a supported
  // type from the extension and still require an actual browser decode.
  const suffix=/\.(jpe?g|png|webp|avif)$/i.exec(f.name)?.[1].toLowerCase()
  let file=f
  if(!/^image\/(jpeg|png|webp|avif)$/i.test(f.type)){
    if(!suffix||!['','application/octet-stream','image/jpg','image/x-png'].includes(f.type))
      return fail('Vyber JPEG, PNG, WebP nebo AVIF. Pro RAW a HDR použij laboratoř.')
    file=f.slice(0,f.size,'image/'+(suffix==='jpg'?'jpeg':suffix))
  }
  photoState.textContent='Načítám fotografii…'
  let img,url
  try {
    if(window.createImageBitmap){
      try{img=await createImageBitmap(file)}catch{}
    }
    if(ticket!==seq)return
    if(!img){
      img=new Image()
      img.src=url=URL.createObjectURL(file)
      await img.decode()
    }
    if(ticket!==seq)return
    if(Math.max(img.width,img.height)>8*Math.min(img.width,img.height))return fail('Vyber méně protáhlý obrázek.')
    drawInput(img,false)
    photoState.textContent='Načteno · '+img.width+' × '+img.height+' px'
    img=null // Ownership passed to the lab until a different input replaces it.
  }catch{fail('Fotku nelze přečíst. Vyber ji znovu nebo zkus menší JPEG.')}
  finally{img?.close?.();if(url)URL.revokeObjectURL(url)}
}
photo.onchange=importPhoto
$('#reset').onclick=()=>{photoState.textContent='';startDemo()}
function hashMode(){return Object.keys(buttons).find(k=>buttons[k]===location.hash.slice(1))}
for(const [key,id] of Object.entries(buttons))$('#'+id).onclick=()=>{if(mode!==key)show(key,true)}
$('#cancel').onclick=()=>{clear();statusLine.textContent='Výpočet zastaven.'}
function run(chain) {
  if(fullSize||lab.busy)return
  clear()
  working(true)
  const ticket=token
  const settings=tuning(mode)
  delete settings.tone
  const plan=lab.settings()
  const {requested,accelerator,reason,settings:hw}=chain||{
    requested:plan.accelerator,accelerator:plan.accelerator,settings:policy()}
  let gpu=accelerator!=='wasm'
  const isZero=mode==='zero'&&accelerator!=='webnn'
  const astro=mode==='astro'
  const edge=mode==='mir'?Number($('#quality').value):astro?256:512
  const frame=canvas(512,512)
  const x=(512-source.width)>>1,y=(512-source.height)>>1
  const c=context(frame)
  let rgba,original
  function fail(text,retry=false) {
    if(ticket!==token)return
    if(retry&&accelerator==='webnn'&&text===nnReasons.lost&&backend&&!hw.gpu&&!chain?.reopened)
      return run({requested,accelerator,reason,settings:hw,reopened:true})
    if(retry&&gpu){
      plan.onFallback?.()
      const why=transition(reason,accelerator,fallbackReason(text,!!backend))
      const next=nextBackend(accelerator,hw)
      return mode==='fast'&&next==='wasm'?fast(requested,why):
        run({requested,accelerator:next,reason:why,settings:hw})
    }
    stop()
    statusLine.textContent=text
  }
  statusLine.textContent=chain?reason+' Zkouším '+labels[accelerator]+'…':'Načítám a ověřuji model…'
  timer=setTimeout(()=>fail('Výpočet trvá příliš dlouho. Zkus menší model nebo rozlišení.',true),gpu?90000:180000)
  let backend='',title=modeTitle()
  const done=(img,ms)=>finish(img,'Hotovo za '+(ms/1000).toLocaleString('cs-CZ',{maximumFractionDigits:3})+' s · '+
    backendLabel(requested,backend,reason)+' · '+img.width+' × '+img.height+' px před přizpůsobením.',title)
  try {
    pending=computeWorker(isZero?'./assets/zero-worker.js?v=lab6':astro?'./assets/rt/astro-worker.js?v=sr116':'./assets/rt/camera-worker.js?v=lite109',accelerator,mode)
    pending.onmessageerror=pending.onerror=()=>fail('Výpočet se nespustil. Zkus jiný model nebo aktuální prohlížeč.',true)
    pending.onmessage=({data})=>{
      if(ticket!==token)return
      try {
        if(data.type==='verified'){if(mode==='zero')rememberZero(data.file);return}
        if(data.error)return fail(data.error,data.retry!==false)
        if(data.progress) {
          $('#progress').value=data.progress
          statusLine.textContent='Počítám Zero-DCE · '+backendLabel(requested,'CPU',reason)
        } else if(data.result) {
          backend=data.backend||'WASM SIMD'
          c.putImageData(new ImageData(data.result,512,512),0,0)
          const out=canvas(source.width,source.height)
          const crop=c.getImageData(x,y,out.width,out.height)
          afterModel(crop.data,original,settings)
          context(out).putImageData(crop,0,0)
          done(out,data.ms)
        } else if(data.type==='note')statusLine.textContent=data.message
        else if(data.type==='ready') {
          backend=data.backend
          if(!matches(accelerator,backend)){
            if(accelerator==='webnn'&&hw.gpu)return fail('Modul nepotvrdil akceleraci.',true)
            gpu=false
            plan.onFallback?.()
          }
          title=data.title||title
          statusLine.textContent='Počítám · '+title+' · '+backendLabel(requested,backend,reason)
          const {w,h}=mode==='custom'?spec.input:{w:edge,h:edge}
          const scale=Math.min(1,w/source.width,h/source.height)
          const img=canvas(Math.max(1,Math.round(source.width*scale)),Math.max(1,Math.round(source.height*scale)))
          const ctx=context(img)
          ctx.imageSmoothingQuality='high'
          ctx.drawImage(source,0,0,img.width,img.height)
          rgba=ctx.getImageData(0,0,img.width,img.height).data
          if(mode==='custom')settings.ranges={inRange:$('#inRange').value,outRange:$('#outRange').value,order:$('#order').value}
          pending.postMessage({type:'frame',rgba,w:img.width,h:img.height,number:1,edge,tuning:settings},[rgba.buffer])
        } else if(data.type==='frame') {
          if(data.devices&&accelerator==='webnn')backend=data.backend
          const img=canvas(data.w,data.h)
          context(img).putImageData(new ImageData(data.pixels,data.w,data.h),0,0)
          done(img,data.ms)
        }
      } catch {fail('Výstup se nepodařilo zobrazit. Zkus menší model.',true)}
    }
    if(isZero) {
      const input=context(source).getImageData(0,0,source.width,source.height)
      original=beforeModel(input.data,settings)
      c.fillStyle='#000'
      c.fillRect(0,0,512,512)
      c.putImageData(input,x,y)
      rgba=c.getImageData(0,0,512,512).data
      pending.postMessage({rgba,weights:files.zero,gpu},[rgba.buffer])
    } else {
      pending.postMessage({type:'init',kind:mode,edge,file:files[mode],options:{accelerator,side:spec?.input.w,hash:spec?.hash,power:hw.power,target:hw.target,threads:hw.threads}})
    }
  } catch {fail('Výpočet se nepodařilo spustit. Zkus jiný model.',true)}
}
$('#run').onclick=()=>mode==='fast'&&lab.settings().accelerator==='wasm'?fast():run()
$('#localModel').onchange=async e=>{
  const selected=Array.from(e.target.files)
  e.target.value=''
  if(!selected.length||lab.busy)return
  if(mode!=='custom')return openModel(selected[0])
  stop()
  const ticket=token
  working(true)
  statusLine.textContent='Rozpoznávám model…'
  try{
    const match=await adapterFile(selected)
    if(ticket!==token)return
    if(!match)return openModel(selected[0])
    working(false)
    if(!lab.openWeight(match.kind,match.file)){
      statusLine.textContent='Výběr adaptéru zrušen.'
      return
    }
    delete files.custom
    spec=null
    selectWeight($('#families'),match.kind,match.title)
    show(mode)
    statusLine.textContent='Ověřeno · '+match.file.name+' · pokračuj v otevřeném adaptéru.'
  }catch(error){
    if(ticket!==token)return
    working(false)
    statusLine.textContent=error.message
  }
}
async function openModel(file){
  if(!file||lab.busy)return
  delete files[mode]
  if(mode==='custom')spec=null
  show(mode)
  const ticket=token
  working(true)
  statusLine.textContent='Čtu soubor…'
  try {
    let details
    if(mode==='custom')details=(await readCustom(file)).spec
    else if(mode==='astro') {
      if(file.size>20*1024*1024)throw Error('Vyber model z tabulky do 20 MiB.')
      const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer())
      astroHashes.set(file,Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join(""))
    } else {
      const prepared=await prepareWeights(file,text=>{if(ticket===token)statusLine.textContent=text})
      if(prepared.name!==mode)throw Error('Soubor patří do jiné předvolby. Zkontroluj tabulku modelů.')
      file=prepared.file
    }
    if(ticket!==token)return
    if(details) {
      if(weightKind())selectWeight($('#families'),null)
      spec=restoreInput('photo',details)
      $('#inRange').value=spec.input.range
      $('#outRange').value=spec.output.range
      $('#order').value='rgb'
    }
    files[mode]=file
    show(mode)
    if(mode==='zero'&&!fullSize)run()
  } catch(err) {
    if(ticket!==token)return
    show(mode)
    statusLine.textContent=err.message+(mode==='zero'?' Jiné převody otevři přes Vlastní model.':'')
  }
}
$('#forget').onclick=()=>{
  delete files[mode]
  if(mode==='custom')spec=null
  show(mode)
}
$('#studio').addEventListener('adjust',e=>{
  if(['strengthSlot','toneSlot'].includes(e.target.id)){
    if(fullSize)show(mode)
    else blend()
  }
  else if($('#manualNorm').checked)show(mode)
})
$('#studio').addEventListener('change',e=>{
  if(e.target.type!=='range')show(mode)
})
$('#customSize').onchange=()=>{
  if(mode!=='custom'||!spec||lab.busy)return
  spec=changeInput('photo',spec,Number($('#customSize').value))
  show(mode)
}
$('#quality').onchange=()=>show(mode)
$('#resetNorm').addEventListener('click',()=>show(mode))
$('#restore').onclick=()=>{profiles.reset();show(mode)}
$('#saveFull').onclick=()=>$('#labDownload').click()
$('#savePhoto').onclick=()=>{
  if(!output)return
  const name='AiChat-nahled-'+mode+'-'+result.width+'x'+result.height+'-'+Date.now()+'.png'
  result.toBlob(blob=>{
    if(!blob)return notify('Uložení se nezdařilo.')
    const link=document.createElement('a')
    link.href=URL.createObjectURL(blob)
    link.download=name
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  },'image/png')
}
// The picker is interactive before this module and its imports finish loading.
if(photo.files.length)importPhoto()
else startDemo()
const entries=$$('.entry')
function filter() {
  const str=normal($('#search').value)
  const category=$('#category').value
  let count=0
  for (const row of entries) {
    row.hidden=!(normal(row.dataset.key).includes(str)&&(!category||row.dataset.group===category))
    if(!row.hidden) count++
  }
  $('#count').textContent=count+' / '+entries.length
  $('#none').hidden=count>0
}
function clearFilters() {$('#search').value='';$('#category').value='';filter()}
$('#search').oninput=filter
$('#category').onchange=filter
$('#clear').onclick=clearFilters
let latest
async function viewer(row,all=false) {
  const area=row.querySelector('code')
  const [a,b]=row.dataset.lines.split('-').map(Number)
  const action=row.querySelector('.expand')
  let text=latest?.path===row.dataset.path?latest.text:null
  if(text==null) {
    try {
      const response=await fetch('./'+row.dataset.path)
      if(!response.ok) throw Error()
      text=await response.text()
      latest={text,path:row.dataset.path}
    } catch {area.textContent='Soubor se nenačetl. Otevři jej na GitHubu.';return}
  }
  const lines=text.split(/\r?\n/)
  if(lines.at(-1)==='')lines.pop()
  const lo=all?1:a,hi=all?lines.length:b
  area.textContent=lines.slice(lo-1,hi).map((s,i)=>String(i+lo).padStart(4)+'  '+s).join('\n')
  area.parentElement.scrollTop=0
  action.dataset.all=String(all)
  action.textContent=all?'Zpět na výřez':'Celý soubor'
  action.hidden=lines.length<=b-a+1
}
for(const row of entries) {
  row.ontoggle=()=>{if(row.open)viewer(row)}
  row.querySelector('.expand').onclick=e=>viewer(row,e.currentTarget.dataset.all!=='true')
}
function jump() {
  if(!location.hash)return
  const el=document.getElementById(location.hash==='#researchModels'?'modely':location.hash.slice(1))
  if (!el) return
  if (hashMode()&&!lab.busy) {
    if (!$('#cancel').hidden) stop()
    show(hashMode(),true)
    $('#comparison').scrollIntoView({block:'center'})
  }
  if(el.tagName==='DETAILS') {
    if (el.classList.contains('entry')) clearFilters()
    el.open=true
    el.scrollIntoView({block:'start'})
  }
}
window.addEventListener('hashchange',jump)
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]')
  if(a && a.hash===location.hash) jump()
})
jump()
async function copy(text) {
  try {await navigator.clipboard.writeText(text);notify('Zkopírováno do schránky.')}
  catch {
    const field=$('#manualText')
    field.value=text
    $('#copyDialog').showModal()
    field.focus()
    field.select()
  }
}
document.addEventListener('click',e=>{
  const btn=e.target.closest('button[data-copy]')
  if (!btn) return
  const row=btn.closest('details')
  if (btn.dataset.copy==='prompt') return copy(row.querySelector('pre').textContent)
  if (btn.dataset.copy==='link') return copy(location.href.split('#')[0]+'#'+row.id)
  copy('Jsi můj průvodce kódem pro Android. Přečti '+gh+row.dataset.path+'#L'+row.dataset.lines.replace('-','-L')+
    ' a související soubory v https://github.com/KrakeCZ/rfa/blob/main/docs/SOUBORY.md . Vysvětli mi česky po krocích, co vstupuje dovnitř, co jde ven a co se stane při chybě. Uveď skutečná jména funkcí a řádky. Odděl pozorované chování od návrhů. Nakonec navrhni nejmenší test v izolaci. Pokud zdroje nemůžeš načíst, vyžádej si jejich obsah. Nic neměň.')
})
window.addEventListener('pagehide',()=>{if(!$('#cancel').hidden){clear();statusLine.textContent='Výpočet zastaven.'}})

mountHardware(()=>lab.describe(),()=>!!pending||lab.busy)

import {setupImport,adapterFile} from './live/import-models.js?v=pick123'
setupImport()
$('.cleanupLink').addEventListener('click',event=>{
  if(pending||lab.busy||!$('#cancel').hidden){
    event.preventDefault()
    alert('Před úklidem dokonči nebo zastav zpracování.')
  }else if(!confirm('Odejít ze studia k výběru dat? Neuložené výsledky se ztratí.'))event.preventDefault()
})
