import {liveMap} from './correction.js?v=rgb'
import {pace,stability,previewBudget,tensorBudget,zeroBudget} from './sustained.js?v=map'
import {pipeline,describe} from './pipeline.js?v=rgb'
import {restoreInput,changeInput,showInput,sides,sized} from './input-size.js?v=lite109'
import {computeWorker} from './nn-window.js?v=rgb'
import {nnReasons,nnStatus} from './nn-support.js?v=auto1'
import {policy,nextBackend,transition} from '../lab/policy.js?v=auto1'
import {mountHardware,cancelHardware} from '../lab/hardware.js?v=start97'
import {catalog} from './catalog.js?v=lite109'
catalog(document.querySelector('#families'),file=>{
  if(mode!=='custom')throw Error('Nejdřív zvol Vlastní model.')
  return openModel(file)
})
import {freshness,levels,STOP_LIMIT,SOURCE_LIMIT,RESULT_LIMIT} from './freshness.js?v=1'
import {connect,cameras,direction} from './devices.js?v=lens118'
import {attachCamera,setupTuning,tuning} from './controls.js?v=looks1'
import {prepareWeights, ZERO_URL, MIR_URL, ZERO, LOCAL_FP32, MIR} from './models.js?v=prep1'

const $=q=>document.querySelector(q)
const video=$('#video'), view=$('#view'), src=$('#original'), dst=$('#processed')
const state=$('#state'), message=$('#message'), select=$('#quality')
const controls=[...document.querySelectorAll('[data-mode]')]
import {library} from './library.js?v=chunks121'
import {nightPanel} from './night-panel.js?v=1'
const night=nightPanel(download)
const trace=stability(download)
$('#startStability').onclick=()=>trace.start(session)
const profiles=setupTuning(()=>session?.camera)
const files={zero:null,mir:null,custom:null}
let customSpec=null
let measurement=null
const summary=t=>t.w+'×'+t.h+'×'+t.c+' · '+t.dtype+' · '+t.layout
function fileSize(n) {
  const [factor,unit]=n<1024?[1,' B']:n<1048576?[1024,' KiB']:[1048576,' MiB']
  return (n/factor).toLocaleString('cs-CZ',{maximumFractionDigits:2})+unit
}
function presentSpec(spec,keepRanges=false) {
  customSpec=spec
  $('#inputSpec').textContent=spec?summary(spec.input):''
  $('#outputSpec').textContent=spec?summary(spec.output):''
  $('#fingerprint').textContent=spec?'SHA-256 · '+spec.hash:''
  $('#quant').textContent=spec?[spec.input,spec.output].map((t,i)=>t.dtype==='float32'?'':(i?'Výstup':'Vstup')+' · škála '+Number(t.scale.toPrecision(6))+' · nulový bod '+t.zero).filter(Boolean).join(' / '):''
  $('#heavy').hidden=!spec||spec.input.w*spec.input.h<128000
  if(keepRanges)return
  $('#inRange').value=spec?.input.range||'unit'
  $('#outRange').value=spec?.output.range||'unit'
  $('#order').value='rgb'
  $('#orderLabel').hidden=spec?.input.c===1&&spec?.output.c===1
}
function customOptions() {
  return {hash:customSpec.hash,inRange:$('#inRange').value,outRange:$('#outRange').value,order:$('#order').value}
}
function measure(s) {
  const {ms,fps}=s
  const {input,output}=mode==='custom'?customSpec:{}
  const sorted=s.durations.slice().sort((a,b)=>a-b)
  const n=sorted.length
  const mid=(sorted[(n-1)>>1]+sorted[n>>1])/2
  const round=x=>Number(x.toFixed(2))
  const p95=sorted[Math.ceil(.95*n)-1]
  const dimensions=s.cameraSettings
  measurement={
    hardwarePolicy:s.policy,webnnPage:s.nnPage,workerSupport:s.support,acceleratorRetries:s.retries,retryReason:s.retryReason,
    mirTimings:s.mirTimings,
    p95Ms:round(p95),setupMs:round(s.setupMs),firstInferenceMs:round(s.firstMs),benchmark:s.benchmark,
    source:s.test?'pred.png':'camera',engine:s.backend,
    model:s.model,inputShape:s.model.shape??input?.shape,inputType:input?.dtype,
    outputShape:customSpec?.profile?.sizes&&mode==="custom"?s.model.shape:output?.shape,outputType:output?.dtype,
    settings:s.tuning,night:s.night,tracking:s.tracking,requestedBackend:s.requested,fallbackReason:s.reason,
    camera:dimensions?{...dimensions,facing:dimensions.facingMode}:null,
    preview:s.preview,frames:s.count,
    ...(s.test?{}:{correction:s.flow?.report(),adaptivePreview:s.previewBudget,adaptiveIntervalMs:s.adaptiveIntervalMs,framePath:s.path,videoFallback:s.videoError,pipeline:s.pipeline.report(),requestedCameraFps:s.requestedCameraFps,browserFrameMs:round(s.frameMs),inputLevels:s.levels,
      sourceCallbacks:s.callbacks,skippedBusy:s.skippedBusy,skippedRate:s.skippedRate,
      discardedResults:s.discarded,
      previewState:session?.phase||'frozen',sourceGaps:s.gaps,sourceRetries:s.sourceRetries,sourceRecoveries:s.sourceRecoveries,slowFrames:s.slowFrames}),
    previewFps:Number.isFinite(fps)&&!['late','missing','waiting'].includes(session?.phase)?round(fps):null,
    lastMs:round(ms),medianMs:round(mid),samplesMs:s.durations.map(round)
  }
  $('#report').disabled=false
  $('#metrics').hidden=false
  const fmt=x=>round(x).toLocaleString('cs-CZ')+' ms'
  $('#timing').hidden=!s.benchmark
  if(s.benchmark)$('#timing').textContent=s.backend+' · příprava '+fmt(s.setupMs)+' · první výpočet '+fmt(s.firstMs)
  if(s.benchmark&&s.mirTimings?.length===5){
    const median=key=>s.mirTimings.map(t=>t[key]).sort((a,b)=>a-b)[2]
    $('#timing').textContent+=' · LiteRT včetně čtení '+fmt(median('runtimeMs'))+' · ostatní práce ve vlákně '+fmt(median('otherMs'))
  }
  $('#median').textContent=s.benchmark?'Medián '+n+' běhů · '+fmt(mid):s.test?'Kresba · '+round(ms).toLocaleString('cs-CZ')+' ms':
    'Medián '+fmt(mid)+' · P95 '+fmt(p95)+' · posledních '+n+' měření'
  $('#pipelineStats').hidden=s.test
  if(!s.test)$('#pipelineText').textContent=(s.path==='videoFrame'?'VideoFrame · ':'RGBA · ')+describe(measurement.pipeline)
  $('#flow').hidden=s.test
  if(!s.test)$('#flow').textContent='Přijato '+s.callbacks+' · přeskočeno při výpočtu '+s.skippedBusy+
    ' · kvůli limitu '+s.skippedRate+' · výpadky kamery '+s.gaps
}
$('#report').onclick=()=>{
  if(session?.lastResult)measure({...session.lastResult,gaps:session.gaps})
  if(!measurement)return
  const blob=new Blob([JSON.stringify(measurement,null,2)+'\n'],{type:'application/json'})
  download(blob,'AiChat-'+(measurement.model.hash||measurement.model.kind).slice(0,8)+'-'+Date.now()+'.json')
}
import {backendLabel,fallbackReason,matches,labels as engines} from '../lab/session.js?v=lite109'
import {preference,modelBackends} from './preferences.js?v=1'
import {resolution,mirSizes} from './resolution.js?v=2'
const mirResolution=resolution(select,'camera',64,()=>mode==='mir')
const config={
  zero:{name:'Zero-DCE',url:ZERO_URL,model:'Zero-DCE · Epoch99.pth · 320 kB',
    desc:'Síť odhadne úpravu jasu na menším obrazu. Vypočtené křivky použije na stejný snímek ve vyšším rozlišení.',
    info:'Bez uložené kopie se váhy načtou přímo z GitHubu autorů. Z úložiště můžeš vybrat originál .pth i ověřený převod .tflite.',
    sizes:[[0,'Automaticky · 64 až 192 px'],[64,'64 px · rychle'],[128,'128 px · vyváženě'],[192,'192 px · detail'],[256,'256 px · náročné'],[512,'512 px · pomalé']]},
  mir:{name:'MIRNet',url:MIR_URL,model:'MIRNet DR · 37,2 MB',
    desc:'Experimentální živý náhled. MIRNet zpracuje celý zmenšený snímek. I na výkonném telefonu může být pomalý.',
    info:'Stáhni fixed_shape.zip (139 MB) a vyber celý archiv nebo rozbalený mirnet_dr.tflite. Při prvním spuštění se načte i LiteRT (asi 11 MB).',
    sizes:mirSizes},
  custom:{name:'Vlastní model',sizes:[],model:'1 vstup a 1 výstup stejné velikosti · do 128 MiB',
    desc:'Vyber svůj model pro úpravu obrazu. Nejdřív ho můžeš zkusit na kresbě bez přístupu ke kameře.',
    info:'Používej jen vlastní nebo důvěryhodné soubory. Původ vlastního modelu web neověřuje.'},
  fast:{name:'Fast Retinex',sizes:[],desc:'Používá barevnou matici z AiChatu. Nevyžaduje žádný model. Zvýší kontrast a sytost, nejtmavší odstíny ale můžou zmizet.'}
}
const choices={zero:0,mir:mirResolution,fast:640}
const backends=modelBackends('camera',$('#accelerator'))
const savePreview=preference($('#previewSize'),'camera:preview')
for(const id of ['captureRate','adaptiveRate','adaptivePreview','stabilityDuration'])preference($('#'+id),'camera:'+id)
const zeroKey='rfa:choice:1:camera:zero'
try{
  const side=Number(localStorage.getItem(zeroKey))
  if(config.zero.sizes.some(([n])=>n===side))choices.zero=side
}catch{}
const buffer=document.createElement('canvas'), small=document.createElement('canvas')
const context=canvas=>canvas.getContext('2d',{alpha:false,willReadFrequently:canvas!==src&&canvas!==dst})
const safeStop=s=>s?.getTracks().forEach(t=>t.stop())
const labels={user:'Přední',environment:'Zadní'}
const initial=new URLSearchParams(location.search).get('mode')
let mode=Object.hasOwn(config,initial)?initial:'zero',facing='environment',session=null,frozen=false,verification=0,expanded=false
let sample=0
const deviceList=$('#cameraId')
let deviceId='',retryLive=null
function listCameras(list,current) {
  deviceList.replaceChildren(new Option('Automaticky',''),...list.map((d,i)=>new Option(d.label||'Kamera '+(i+1),d.deviceId)))
  deviceList.value=list.some(d=>d.deviceId===current)?current:''
  $('#devices').hidden=false
  $('#cameraListInfo').textContent=list.length<2?'Prohlížeč nabízí méně než dvě kamery. Po udělení oprávnění zkus obnovit seznam.':''
}
async function refreshList() {
  const s=session
  if(!s?.stream)return
  const list=await cameras(navigator.mediaDevices,s.capture.signal)
  if(session===s)listCameras(list,s.selected)
}
$('#refreshDevices').onclick=refreshList
navigator.mediaDevices?.addEventListener?.('devicechange',refreshList)
function split() {
  const pos=$('#divider').value
  view.style.setProperty('--pos',pos+'%')
  $('#divider').setAttribute('aria-valuetext',pos+' % původní snímek')
  $('#left').hidden=pos<23
  $('#right').hidden=pos>73
}
$('#divider').oninput=split
split()
function displayState(value,label,text) {
  $('#retryLive').hidden=value!=='error'||!retryLive
  state.dataset.state=value
  state.textContent=label
  message.textContent=text
  message.classList.toggle('error',value==='error')
  $('#overlay').hidden=value!=='loading'
  $('#overlayText').textContent=value==='loading'?text:''
}
function labelCamera() {
  const next=facing==='user'?'zadní':'přední'
  $('#turn span').textContent=labels[facing]
  $('#turn').setAttribute('aria-label','Přepnout na '+next+' kameru')
}
// Compare the model without overwriting the user's tone or shared Night settings.
const zeroLook=$('#zeroLook')
function comparison(){
  return mode==='zero'&&zeroLook.value!=='saved'?zeroLook.value:null
}
function imageSettings(){
  const look=comparison()
  if(!look)return tuning(mode)
  return {color:look==='luma'?'yuv':'rgb',strength:100,contrast:false,manual:null,
    tone:{brightness:0,ev:0,gain:100,gamma:look==='clean'?1:1.55}}
}
function adjustments(){
  const {color,strength,contrast,tone}=tuning(mode)
  const n=night.options()
  return [
    color==='gray'?'černobíle':color==='yuv'?'jen jas':null,
    strength!==100&&'síla '+strength+' %',contrast&&'automatický kontrast',
    tone.brightness&&'jas '+tone.brightness+' %',tone.ev&&tone.ev+' EV',
    tone.gain!==100&&'kontrast '+tone.gain+' %',tone.gamma!==1&&'gama '+tone.gamma,
    n?.autoLight&&'digitální zisk',n?.noise&&'odšumování',n?.steady&&'stabilizace',
    n?.flicker&&'tlumení blikání',night.rate&&'limit '+night.rate+' sn./s'
  ].filter(Boolean)
}
function showComparison(){
  const box=$('#zeroCompare')
  box.hidden=mode!=='zero'
  if(mode!=='zero')return
  // Keep the selected override visible before startup and beside the live camera.
  const host=session&&!session.test?$('#cameraTools'):$('#liveCompute')
  if(box.parentNode!==host)host.prepend(box)
  zeroLook.disabled=!!session?.test||frozen
  const look=comparison(), active=adjustments()
  $('#zeroInfo').textContent=look?
    (look==='luma'?'Zesvětlí jen jas a přidá původní barevné rozdíly. Gama 1,55 může zvýraznit šum. ':
      look==='shadows'?'Gama 1,55 zesvětlí stíny i šum. Černá zůstane černá. ':'RGB 100 %. ')+
    'Další úpravy obrazu a Noční studio jsou pozastavené. Změnou ovladačů se vrátíš ke svému nastavení.':
    active.length?'Zapnuto · '+active.join(' · '):'RGB 100 % · bez dalších úprav'
}
function useSaved(){
  if(comparison()){
    zeroLook.value='saved'
    night.reset()
  }
  showPreset()
}
zeroLook.onchange=()=>{
  night.reset()
  if(session?.direct)$('#direct').click()
  showPreset()
}
// A preset only sets up the next capture. Show its actual settings, including
// on a deep link, without presenting the selected preset as another Start.
function showPreset() {
  showComparison()
  const ready=mode==='zero'&&choices.zero===64&&$('#previewSize').value==='360'&&
    (comparison()==='clean'||(!comparison()&&!adjustments().length))
  const fixed=mode==='zero'&&choices.zero===64
  $('#quick').hidden=!!session||frozen||ready
  $('#quickReady').hidden=!!session?.test||frozen||!fixed
  $('#quickReady b').textContent=ready?'✓ Šero nastaveno':'Pevné rozlišení 64 px'
  $('#quickOff').textContent=ready?'Vypnout šero':'Vypnout 64 px'
  $('#quickInfo').textContent=ready?'Zero-DCE 64 px · náhled 360 px':'Zero-DCE · vlastní nastavení'
}
$('#imagePanel').addEventListener('change',useSaved)
$('#imagePanel').addEventListener('adjust',useSaved)
$('#nightTools').addEventListener('input',useSaved)
$('#nightTools').addEventListener('change',useSaved)
$('#resetNight').addEventListener('click',useSaved)
import {controller} from './automatic.js?v=stable143'
function liveConfig(){
  if(mode==='custom'&&!customSpec||(mode==='mir'||mode==='custom')&&!files[mode])return null
  const tuning=imageSettings(),preview=Number($('#previewSize').value)||
    (mode==='custom'?Math.max(640,customSpec.input.w,customSpec.input.h):640)
  const edge=mode==='custom'?customSpec.input.w:choices[mode]||128
  const size=mode==='mir'?edge:preview
  const {w,h}=mode==='custom'?customSpec.input:{w:size,h:mode==='mir'?size:Math.round(size*.75)}
  if(mode==='custom')tuning.ranges=customOptions()
  const hash=mode==='custom'?customSpec.hash:mode==='mir'?MIR:mode==='zero'?(files.zero?.size===336156?LOCAL_FP32:ZERO):null
  return {kind:mode,hash,file:files[mode],edge,w,h,preview,adaptive:mode==='zero'&&!choices.zero,
    title:mode==='custom'?customSpec.profile?.name||'TFLite':config[mode].name,
    policy:policy(),tuning,frameTuning:tuning}
}
$('#compareLive').addEventListener('click',cancelHardware)
const auto=controller(liveConfig,()=>!!session,c=>{
  if(c.kind==='zero'&&c.file)files.zero=c.file
  backends.save()
  stop('Volba výpočtu je připravená. Spusť kameru.')
})
function rate(){
  const cap=comparison()&&!(flowToggle.checked&&mapCompatible())?0:night.rate
  return $('#accelerator').value==='eco'?Math.min(cap||10,10):cap
}
const refresh=library($('#library'),()=>({kind:mode,file:files[mode]}),openModel)
function profile(){
  backends.select(mode,mode==='custom'?customSpec?.hash:null)
  const preset=mode==='zero'&&choices.zero===64&&$('#previewSize').value==='360'
  profiles.select(mode,mode==='custom'?customSpec?.hash:preset?'lowlight':null,mode==='custom'?customSpec:null)
}
const flowToggle=$('#liveMap'),flowStats=$('#mapStats')
function resetFlow(s){
  if(s){s.flow=null;s.mapUpdate=s.mapPaintAt=null;if(s.lastResult)s.lastResult.flow=null}
  flowStats.hidden=true
  flowStats.textContent=''
}
flowToggle.onchange=()=>resetFlow(session)
$('#halfGpu').onchange=()=>{if(session)stop('Pro FP16 spusť přípravu WebGPU.')}
$('#graphCapture').onchange=()=>{
  if(session)stop('Pro Graph Capture spusť přípravu WebGPU.')
}
function prepareOptions(){
  const show=$('#accelerator').value==='webgpu'&&
    ((mode==='zero'&&$('#halfGpu').checked)||(mode==='custom'&&$('#graphCapture').checked&&$('#videoGpu').checked))
  $('#prepareNote').hidden=$('#prepareGpu').hidden=!show||!!session
}
document.addEventListener('change',prepareOptions)
function settings() {
  prepareOptions()
  $('#mapOptions').hidden=!mapCompatible()
  profile()
  auto.refresh()
  refresh()
  showPreset()
  for(const button of controls) button.setAttribute('aria-pressed',mode===button.dataset.mode)
  const cfg=config[mode]
  $('#description').textContent=cfg.desc
  const custom=mode==='custom'
  showInput($('#customSize'),custom,customSpec)
  $('#qualityBox').hidden=!cfg.sizes.length
  $('#shapeInfo').textContent=custom?(customSpec?
    (customSpec.profile?.name||'Pevný vstup')+' · '+customSpec.input.w+' × '+customSpec.input.h+' px. Velikost náhledu lze měnit.':
    'Vyber vlastní TFLite nebo přesný soubor z nabídky modelů.'):mode==='fast'?'Fast Retinex počítá přímo v rozlišení náhledu.':''
  const lite=custom||mode==='mir'
  $('#halfBox').hidden=mode!=='zero'
  $('#videoGpuBox').hidden=mode==='zero'
  $('#normalization').hidden=mode==='fast'
  $('#manualBox').hidden=!lite
  $('#locked').hidden=lite
  $('#downloadModel span').textContent=mode==='zero'?'Originál .pth':'Stáhnout ZIP'
  $('#fileBox').hidden=mode==='fast'
  $('#customBox').hidden=!custom
  $('#spec').hidden=!customSpec
  const missing=lite&&!files[mode]
  $('#benchStart').disabled=missing||!!session
  $('#benchHint').textContent=missing?'Nejdřív vyber soubor s modelem.':session?'Před novým měřením vypni aktuální náhled.':
    mode==='zero'?(!files.zero?'Bez uložené kopie se stáhne Epoch99.pth od autorů. ':'')+
      'Delší strana vstupu bude '+(choices.zero||128)+' px.':'Nastavení bude při všech šesti výpočtech stejné.'
  $('#testImage').disabled=!!session?.test
  $('#tryDrawing').hidden=!custom||!customSpec||!!session||frozen
  $('#pickerLabel').textContent=custom?'Vybrat model':'Vybrat soubor'
  $('#downloadModel').hidden=custom
  $('#modelState').classList.remove('issue')
  $('#report').disabled=!measurement
  if(custom)$('#file').accept='.tflite,.pt,.pth,.onnx,application/octet-stream'
  else $('#file').removeAttribute('accept')
  select.replaceChildren(...cfg.sizes.map(([n,s])=>new Option(s,String(n))))
  select.value=String(choices[mode])
  $('#mirHelp').hidden=mode!=='mir'
  $('#useMir').hidden=!custom||customSpec?.hash!==MIR
  if(mode!=='fast') {
    if(!custom)$('#downloadModel').href=cfg.url
    const label=mode==='zero'&&files.zero?.size===336156?'Zero-DCE · místní FP32 · 336 kB':cfg.model
    $('#modelState').textContent=custom&&customSpec?files.custom.name+' · '+fileSize(files.custom.size):label+(files[mode]?' · ověřený':'')
    $('#zeroSource').hidden=mode!=='zero'
    $('#mirSource').hidden=mode!=='mir'
    $('#modelState').classList.toggle('valid',!!files[mode])
    $('#modelInfo').textContent=custom&&customSpec?'Rozměry načteny. Spusť zkoušku na kresbě nebo kameru.':files[mode]?'Model je připravený v paměti této stránky.':cfg.info
    $('#remove').hidden=!files[mode]
  }
  const pick=(custom||mode==='mir')&&!files[mode]
  $('#start use').setAttribute('href',pick?'#open':'#camera')
  $('#start span').textContent=pick?(custom?'Vybrat model':'Vybrat MIRNet'):frozen?'Spustit znovu':'Spustit kameru'
  labelCamera()
}
function ui(active) {
  $('#captureRate').disabled=active
  if(!active)$('#previewBudget').textContent=''
  $('#lab').classList.toggle('livePreview',active&&!session?.test)
  $('#start').hidden=active
  $('#stopCam').hidden=!active
  $('#hold').hidden=!active||!!session?.test
  $('#turn').disabled=!!session?.test||!!(session&&!session.track&&!session.preparing)
  $('#hold').disabled=true
  $('#frozen').hidden=!frozen
  $('#start').disabled=false
  settings()
}
function sizeCanvas(c,w,h) {
  if(c.width!==w)c.width=w
  if(c.height!==h)c.height=h
}
function layout(w,h) {
  sizeCanvas(src,w,h)
  sizeCanvas(dst,w,h)
  view.style.setProperty('--ratio',w/h)
}
function clearMetrics() {
  $('#retryBackend').hidden=true
  $('#report').disabled=true
  measurement=null
  $('#backendStatus').textContent=''
  $('#metrics').hidden=true
  $('#median').textContent=''
  $('#timing').hidden=true
  $('#durationLabel').textContent='výpočet'
  $('#rate').textContent=$('#duration').textContent=$('#size').textContent='—'
}
function wipe() {
  clearMetrics()
  view.classList.toggle('single',mode==='custom')
  for(const c of [buffer,small,src,dst]) {c.width=1;c.height=1}
  $('#device').textContent='Kamera vypnutá'
  $('#left').textContent='Originál'
  $('#right').textContent='Úprava'
}
const demos={}
async function decodeSample(img){
  let timer
  try{
    await Promise.race([img.decode(),new Promise((_,reject)=>{timer=setTimeout(reject,10000)})])
    return img
  }finally{clearTimeout(timer)}
}
async function demo() {
  const ticket=++sample
  const get=async name=>{
    if(!demos[name]) {
      const img=new Image()
      img.src='../assets/'+name+'.png'
      const attempt=decodeSample(img)
      demos[name]=attempt
      attempt.catch(()=>{if(demos[name]===attempt)delete demos[name]})
    }
    return demos[name]
  }
  try {
    const [a,b]=await Promise.all([get('pred'),mode==='custom'?null:get(mode==='mir'?'mirnet':'po')])
    if(ticket!==sample||session||frozen) return
    layout(512,384)
    context(src).drawImage(a,0,0)
    if(mode==='custom')return
    if(mode==='fast') {
      const raw=context(src).getImageData(0,0,512,384), p=raw.data
      for(let i=0;i<p.length;i+=4) {
        const y=.213*p[i]+.715*p[i+1]+.072*p[i+2]
        for(let k=i;k<i+3;k++)p[k]=1.5*(y+1.3*(p[k]-y))-23.75
      }
      context(dst).putImageData(raw,0,0)
    } else context(dst).drawImage(b,0,0,512,384)
    $('#right').textContent=config[mode].name
  } catch { /* The camera can operate without the optional sample. */ }
}
function release() {
  trace.stop('Kamera ukončena')
  videoStatus('')
  night.close()
  $('#retryBackend').hidden=true
  const old=session
  session=null
  $('#monitor').hidden=$('#frameFlag').hidden=true
  $('#divider').disabled=false
  $('#frameFlag').textContent=''
  view.classList.remove('direct','missing')
  $('#direct').setAttribute('aria-pressed','false')
  $('#direct').textContent='Přímý obraz'
  video.style.transform=''
  $('#devices').hidden=true
  deviceList.replaceChildren()
  sample++
  if(old) {
    old.capture.abort()
    clearTimeout(old.openTimer)
    clearTimeout(old.startTimer)
    resetFlow(old)
    clearInterval(old.pulse)
    // play() can still be pending before old.track is ready for frame delivery.
    for(const track of old.stream?.getVideoTracks()||[]){
      track.onended=track.onmute=track.onunmute=null
    }
    old.camera?.dispose()
    clearTimeout(old.playTimer)
    clearTimeout(old.timeout)
    clearTimeout(old.watch)
    cancelFrame(old)
    old.worker?.terminate()
    safeStop(old.stream)
  }
  video.pause()
  video.srcObject=null
}
function stop(text='Kamera je vypnutá. Na obrázku je testovací kresba.',error=false) {
  retryLive=error&&session?{test:session.test,benchmark:session.benchmark}:null
  $('#retryLive').textContent=retryLive?.test?'Zopakovat test na CPU':'Spustit znovu · CPU a náhled 360 px'
  verification++
  release()
  frozen=false
  wipe()
  ui(false)
  displayState(error?'error':'idle',error?'Chyba':'Ukázka',text)
  if(error&&mode==='custom') {
    $('#modelState').classList.add('issue')
    $('#modelState').textContent=text
    $('#modelInfo').textContent=files.custom?'Vybraný soubor · '+files.custom.name:config.custom.info
  }
  if(!error)demo()
  else {
    view.classList.add('single')
    $('#frameFlag').hidden=false
    $('#frameFlag').textContent='Náhled zastaven'
  }
}
function freeze() {
  if(session?.resultAt==null||session.direct)return
  measure(session.lastResult)
  release()
  frozen=true
  buffer.width=small.width=1
  ui(false)
  $('#device').textContent='Kamera vypnutá'
  $('#frameFlag').hidden=false
  $('#frameFlag').textContent='Zmrazený snímek'
  $('#rate').textContent='—'
  displayState('frozen','Zmrazeno','Poslední dvojice zůstala na obrazovce. Kameru jsme vypnuli.')
}
function download(blob,name) {
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function save() {
  if(!frozen)return
  const canvas=document.createElement('canvas'),w=src.width,h=src.height
  const stack=w>h
  canvas.width=stack?w:2*w
  canvas.height=stack?2*(h+40):h+40
  const c=context(canvas)
  c.fillStyle='#101c30'
  c.fillRect(0,0,canvas.width,canvas.height)
  c.fillStyle='white'
  c.font='bold 17px sans-serif'
  const otherX=stack?0:w,otherY=stack?h+40:0
  c.fillText($('#left').textContent,12,26)
  const title=mode==='custom'?(customSpec.profile?.name||'TFLite')+' '+customSpec.hash.slice(0,8):$('#right').textContent
  c.fillText(title+'  ·  '+$('#size').textContent,otherX+12,otherY+26,w-24)
  c.drawImage(src,0,40)
  c.drawImage(dst,otherX,otherY+40)
  canvas.toBlob(blob=>{
    if(!blob) {message.textContent='Uložení se nezdařilo.';return}
    download(blob,'AiChat-'+mode+'-'+Date.now()+'.png')
  },'image/png')
}
function camError(e) {
  return ({
    NotAllowedError:'Přístup ke kameře je zamítnutý. Povol ho v nastavení webu a zkus to znovu.',
    NotFoundError:'Kamera není k dispozici. Zkus jiné zařízení nebo prohlížeč.',
    NotReadableError:'Kameru může používat jiná aplikace. Zavři ji a zkus to znovu.',
    OverconstrainedError:'Zvolená kamera není dostupná. Zkus opačnou kameru.',
    AbortError:'Spuštění kamery bylo přerušeno. Zkus to znovu.'
  })[e.name]||'Kameru se nepodařilo spustit. Zkus odkaz otevřít přímo v Chrome nebo Safari.'
}
// Keep observing delivery even while inference is in progress. Never queue
// pixels or resubmit an old frame just because the worker became available.
function cancelFrame(s){
  // Cancellation cannot retract a callback already queued for dispatch.
  s.frameGeneration=(s.frameGeneration??0)+1
  if(s.vfc!=null)video.cancelVideoFrameCallback?.(s.vfc)
  if(s.raf!=null)cancelAnimationFrame(s.raf)
  s.vfc=s.raf=null
}
function recoverFrames(s,age){
  if(age<SOURCE_LIMIT||document.hidden||s.track.readyState!=='live'||
    s.track.muted||s.muted||video.srcObject!==s.stream)return
  const attempts=s.gapRetries||0
  if(attempts>=2||attempts&&age<3000)return
  s.gapRetries=attempts+1
  s.sourceRetries++
  cancelFrame(s)
  waitFrame(s)
  // Reuse the granted stream. Only a delivered frame ends the gap.
  if(video.paused)video.play().catch(()=>{})
}
function waitFrame(s) {
  if(session!==s)return
  const generation=s.frameGeneration
  const capture=()=>{
    if(session!==s||generation!==s.frameGeneration)return
    waitFrame(s)
    if(!video.videoWidth||!video.videoHeight||video.readyState<2||s.track.muted||s.muted)return
    if(!video.requestVideoFrameCallback) {
      // currentTime may keep ticking when the decoder stalls.
      const delivered=video.getVideoPlaybackQuality?.().totalVideoFrames
      if(delivered>0&&delivered===s.delivered||s.time===video.currentTime)return
      s.delivered=delivered
    }
    if(s.gapRetries){s.sourceRecoveries++;s.gapRetries=0}
    s.time=video.currentTime
    s.sourceAt=performance.now()
    if(s.phase==='missing')monitor(s)
    if(!s.backend)return
    s.callbacks++
    previewFrame(s)
    if(s.count!==s.sent){
      if(s.fresh)s.skippedBusy++
      s.fresh=true
      return
    }
    submitLatest(s)
  }
  if(video.requestVideoFrameCallback)s.vfc=video.requestVideoFrameCallback(capture)
  else s.raf=requestAnimationFrame(capture)
}
function submitLatest(s) {
  try {
    s.fresh=false
    const cap=rate()
    const spacing=Math.max(cap?1000/cap:0,$('#adaptiveRate').checked?s.pace.interval:0)
    if(spacing&&s.frameAt!=null&&s.sourceAt-s.frameAt<spacing-1){s.skippedRate++;return}
    s.prepareAt=performance.now()
    s.frameAt=s.sourceAt
    submit(s)
  } catch {stop('Čtení obrazu se nezdařilo. Zkus kameru znovu.',true)}
}
function monitor(s,force=false) {
  if(session!==s||s.test)return
  const now=performance.now()
  if(now-s.sourceAt>=STOP_LIMIT)return stop('Kamera 5 sekund nedodala nový obraz. Zkus ji spustit znovu.',true)
  const phase=freshness(now,s.sourceAt,s.resultAt,s.track.muted||s.muted)
  const missing=phase==='missing'
  if(missing)recoverFrames(s,now-s.sourceAt)
  // A displayed pair can survive a temporary source gap without becoming
  // a valid result again. Never carry it into a new session or camera.
  const held=s.displayedAt!=null && !s.direct && (!s.switching||mode==='mir')
  const changed=phase!==s.phase
  if(changed&&missing){
    night.reset()
    resetFlow(s)
    s.gaps++
    s.scopeAt=null
    s.pipeline.reset()
    s.resultAt=null
    s.fresh=false
    s.times.length=0
    s.lastStats=-Infinity
  }
  // Following an outage the previous result is invalid until a new
  // post-outage input has actually finished processing.
  if(missing)s.invalidThrough=s.sent
  s.phase=phase
  if((s.resultAt!=null||held)&&(force||changed||now-(s.updatedAt??-Infinity)>=120)) {
    s.updatedAt=now
    const age=now-s.displayedAt
    const ageText=age<1000?Math.round(age)+' ms':(age/1000).toFixed(1)+' s'
    $('#age').textContent=(s.flow?'Stáří náhledu · ':'Stáří úpravy · ')+ageText
    const {darkPct,brightPct}=s.displayedLevels
    $('#light').textContent=darkPct>=90?'Tmavé '+darkPct+' % · pozor na šum':
      brightPct>=90?'Světlé '+brightPct+' % · pozor na přepal':
      'Tmavé '+darkPct+' % · světlé '+brightPct+' %'
    $('#light').classList.toggle('dim',darkPct>=90||brightPct>=90)
  } else if(s.resultAt==null&&changed) {
    $('#age').textContent=missing?'Bez nových dat':'Čekám na úpravu'
    $('#light').textContent=''
  }
  if(!changed&&!force)return
  const direct=s.direct||(s.switching&&!held)
  night.availability(!direct&&!missing&&s.resultAt!=null,direct?'direct':phase)
  if(phase!=='on')$('#rate').textContent='—'
  $('#hold').disabled=direct||missing||s.resultAt==null
  $('#direct').disabled=missing||s.switching
  $('#divider').disabled=direct||missing||phase==='waiting'
  view.classList.toggle('missing',missing)
  view.classList.toggle('direct',direct||(phase==='waiting'&&!held))
  const flag=$('#frameFlag')
  flag.hidden=!missing&&!direct&&phase==='on'
  flag.textContent=missing?'Bez nových snímků':direct?'Přímý obraz · bez úpravy':
    phase==='late'||held?'Starší snímek · počítám další…':'Přímý obraz · počítám první úpravu…'
  if(missing) {
    displayState('missing','Výpadek','Kamera nedodává nový obraz. Čekám na obnovení.')
  } else if(s.switching&&held) {
    displayState('late','Přepínám','Poslední dvojice z předchozího nastavení. Připravuji nový výpočet.')
  } else if(s.switching) {
    displayState('direct','Přepínám','Přímý obraz během přípravy výpočtu. Kamera zůstává zapnutá.')
  } else if(direct) {
    displayState('direct','Kamera',s.warning+'Přímý obraz bez digitálního výřezu. Úprava dál běží na pozadí.')
  } else if(phase==='waiting') {
    displayState('waiting','Počítám',held?'Zobrazuji poslední dvojici do dokončení nové úpravy.':'Do první úpravy vidíš přímý obraz kamery.')
  } else if(phase==='late') {
    displayState('late','Zpoždění',s.warning+'Obě poloviny zobrazují starší snímek. Pro aktuálnější pohled zvol Přímý obraz.')
  } else {
    displayState('on','Živě',s.warning+'Přetažením čáry porovnáš vstup a úpravu. Odšumování využívá i starší snímky.')
  }
}
$('#direct').onclick=()=>{
  const s=session
  if(!s?.track||s.switching||s.phase==='missing')return
  resetFlow(s)
  s.direct=!s.direct
  $('#direct').setAttribute('aria-pressed',String(s.direct))
  $('#direct').textContent=s.direct?'Porovnat':'Přímý obraz'
  monitor(s,true)
}
function submit(s) {
  const vw=video.videoWidth,vh=video.videoHeight
  const selected=Number($('#previewSize').value)
  const modelSide=mode==='mir'?s.edge:mode==='custom'?Math.max(s.tensorW,s.tensorH):0
  const ceiling=Math.min(Math.max(vw,vh),selected||Math.max(640,modelSide))
  const fps=Math.min(rate()||30,s.requestedCameraFps||30)
  const enabled=$('#adaptivePreview').checked||mode==='fast'&&$('#adaptiveTensor').checked
  const budgetKey=[enabled,ceiling,modelSide,fps].join('/')
  if(s.budgetKey!==budgetKey){
    s.budgetKey=budgetKey
    s.budget=enabled?previewBudget(ceiling,modelSide,fps):null
  }
  const limit=s.budget?.limit??ceiling
  s.previewBudget=enabled?{limit,ceiling,targetFps:fps}:undefined
  const label=enabled?'Náhled · '+limit+' / '+ceiling+' px · cíl '+fps+' úprav/s':''
  if($('#previewBudget').textContent!==label)$('#previewBudget').textContent=label
  const factor=Math.min(1,limit/Math.max(vw,vh))
  const width=Math.max(1,Math.round(vw*factor)),height=Math.max(1,Math.round(vh*factor))
  sizeCanvas(buffer,width,height)
  if(mode!=='zero'&&$('#videoGpu').checked){
    const t=imageSettings(),tone=t.tone
    const reason=s.videoError||(
      $('#accelerator').value!=='webgpu'?'Vyber ručně WebGPU.':
      !s.backend.includes('WebGPU')?'WebGPU není aktivní.':
      !s.support?.directVideo?'Model nemá kompatibilní přímou cestu.':
      t.manual||mode==='custom'&&($('#inRange').value!=='unit'||$('#outRange').value!=='unit'||$('#order').value!=='rgb')?
        'Přímá cesta vyžaduje RGB, rozsah 0 až 1 a výchozí normalizaci.':
      typeof VideoFrame!=='function'?'VideoFrame není dostupný.':
      night.options()||t.color!=='rgb'||t.contrast||t.strength!==100||tone.brightness||tone.ev||tone.gain!==100||tone.gamma!==1?
        'Aktivní úpravy vyžadují běžnou cestu.':'')
    if(!reason){
      let frame
      try{frame=new VideoFrame(video)}catch{s.videoError='Kamera neposkytla VideoFrame.'}
      if(frame){
        try{return sendFrame(s,frame)}finally{frame.close()}
      }
    }
    videoStatus('Běžná cesta · '+(reason||s.videoError))
  }else videoStatus('')
  drawCamera(context(buffer),s,width,height)
  sendFrame(s)
}
function drawCamera(b,s,width,height){
  const vw=video.videoWidth,vh=video.videoHeight
  b.setTransform(s.front?-1:1,0,0,1,s.front?width:0,0)
  const crop=s.camera?.crop||1
  const cw=vw/crop,ch=vh/crop
  b.drawImage(video,(vw-cw)/2,(vh-ch)/2,cw,ch,0,0,width,height)
  b.resetTransform()
}
function mapCompatible(){
  if(mode!=='custom')return true
  const {input,output}=customSpec||{}
  return input?.c===3&&output?.c===3&&input.w===output.w&&input.h===output.h
}
function flowAllowed(s){
  return mapCompatible()&&flowToggle.checked&&!s.test&&!s.direct&&!night.active&&
    (comparison()||!night.options())&&!s.mapError
}
function flowKey(s){
  return JSON.stringify([buffer.width,buffer.height,video.videoWidth,video.videoHeight,
    s.front,s.camera?.crop,s.camera?.snapshot()?.zoom,comparison(),imageSettings(),mode==='custom'?customOptions():null])
}
function flowFailure(s){
  resetFlow(s)
  s.mapError=true
  flowStats.hidden=false
  flowStats.textContent='Mapa není dostupná · běžné zpracování'
}
function previewFrame(s){
  if(!s.flow)return
  if(!flowAllowed(s)){resetFlow(s);return}
  try{
    const w=buffer.width,h=buffer.height
    if(src.width!==w||src.height!==h)layout(w,h)
    if(!s.flow.render(w,h,flowKey(s),ctx=>drawCamera(ctx,s,w,h),context(src),context(dst),s.sourceAt)){
      resetFlow(s)
      return
    }
    s.mapPaintAt=s.sourceAt
    // Keep the first frame in direct mode until the initial inference
    // publishes its input levels, model metadata and freeze/export state.
    if(!s.lastResult||s.resultAt==null)return
    s.resultAt=s.displayedAt=s.sourceAt
    if(!s.mapUpdate||s.sourceAt-s.mapUpdate>=250){
      const r=s.flow.report()
      flowStats.hidden=false
      flowStats.textContent='Náhled '+(r.canvasFps??'—')+' sn./s · '+(r.mapAgeMs==null?'originál':'stáří mapy '+r.mapAgeMs+' ms')
      s.mapUpdate=s.sourceAt
    }
  }catch{flowFailure(s)}
}
function videoStatus(text){
  const node=$('#videoGpuStatus')
  if(node.textContent!==text)node.textContent=text
}
function sendFrame(s,videoFrame) {
  const {width,height}=buffer
  let input=buffer
  if(!videoFrame&&(mode==='mir'||mode==='custom')) {
    const k=mode==='mir'?s.edge/Math.max(width,height):Math.min(s.tensorW/width,s.tensorH/height)
    if(k!==1){
      sizeCanvas(small,Math.max(1,Math.round(width*k)),Math.max(1,Math.round(height*k)))
      const c=context(small)
      c.imageSmoothingQuality='high'
      c.drawImage(buffer,0,0,small.width,small.height)
      input=small
    }
  }
  const w=input.width,h=input.height
  const rgba=videoFrame?null:context(input).getImageData(0,0,w,h).data
  if(!s.test){
    if(rgba){s.levels=levels(rgba);night.histogram(rgba,s.frameAt)}
    s.night=comparison()?null:night.options()
  }
  s.nightRate=rate()
  s.tuning=imageSettings()
  if(mode==='custom')s.tuning.ranges=customOptions()
  s.model={kind:mode}
  if(mode==='zero'){
    s.model.look=comparison()||'saved'
    if(s.adjust)s.model.adaptiveCeiling=s.ceiling
  }
  if(mode==='custom')Object.assign(s.model,s.tuning.ranges,{shape:s.edge===s.ceiling?customSpec.input.shape:sized(customSpec,s.edge).input.shape,profile:customSpec.profile?.name})
  if(mode==='mir'||mode==='zero'){
    s.model.hash=mode==='mir'?MIR:files.zero.size===336156?LOCAL_FP32:ZERO
    s.model.edge=s.edge
  }
  s.cameraSettings=s.camera?.snapshot()
  s.path=videoFrame?'videoFrame':'rgba'
  const key=JSON.stringify([s.budgetKey,$('#adaptiveRate').checked,s.path,s.nightRate,s.tuning,s.model,width,height,s.cameraSettings?.crop,s.cameraSettings?.zoom,s.cameraSettings?.exposureMode,s.night,night.epoch])
  if(key!==s.key) {
    s.key=key
    trace.changed(s)
    resetFlow(s)
    s.pace=pace()
    s.scopeAt=null
    s.pipeline.reset()
    s.durations.length=s.times.length=0
    s.lastStats=-Infinity
  }
  const options=s.night?{...s.night,time:s.frameAt,epoch:s.gaps+'|'+s.key}:null
  // Only an outstanding inference can time out. Capture gaps are handled by monitor().
  if(!s.test)s.watch=setTimeout(s.fail,s.frameLimit,'Výpočet trvá příliš dlouho.',true)
  s.postAt=performance.now()
  s.frameCallbacks=s.callbacks
  if(videoFrame){
    if(s.flow)resetFlow(s)
    try{
      s.worker.postMessage({type:'frame',videoFrame,w,h,mirror:s.front,crop:s.cameraSettings?.crop||1,number:++s.sent},[videoFrame])
    }catch{fallbackVideo(s)}
    return
  }
  if(flowAllowed(s)&&!options){
    try{
      s.flow??=liveMap()
      s.flow.begin(rgba,flowKey(s),s.frameAt,s.tuning.strength,w,h,width,height)
    }catch{flowFailure(s)}
  }else if(s.flow)resetFlow(s)
  s.worker.postMessage({type:'frame',rgba,w,h,night:options,benchmark:s.benchmark,number:++s.sent,edge:s.edge,tuning:s.tuning},[rgba.buffer])
}
function fallbackVideo(s){
  s.videoError='Přímý přenos selhal.'
  videoStatus('Běžná cesta · '+s.videoError)
  boot(s,'webgpu',s.reason)
}
function draw(s,data) {
  if(data.number!==s.sent || data.number<=s.count)return
  clearTimeout(s.watch)
  const now=performance.now()
  if(!s.test&&(data.number<=s.invalidThrough||s.track.muted||s.muted||now-s.sourceAt>=SOURCE_LIMIT)) {
    s.count++
    s.discarded++
    monitor(s)
    if(s.fresh&&s.phase!=='missing')submitLatest(s)
    return
  }
  const w=buffer.width,h=buffer.height
  layout(w,h)
  view.classList.remove('single')
  const crop=data.tracking?.crop
  const render=(ctx,input)=>{
    if(!crop){ctx.drawImage(input,0,0,w,h);return}
    const {width:iw,height:ih}=input
    const margin=Math.max(crop.borderX,crop.borderY)
    ctx.drawImage(input,(margin+crop.x)*iw,(margin+crop.y)*ih,iw*(1-2*margin),ih*(1-2*margin),0,0,w,h)
  }
  if(s.flow&&!flowAllowed(s))resetFlow(s)
  if(s.flow){
    try{s.flow.finish(data.pixels,data.w,data.h)}catch{flowFailure(s)}
    $('#left').textContent='Originál'}
  // Never paint a late model result over a more recent camera frame.
  const newer=s.flow&&s.mapPaintAt>s.frameAt
  if(data.bitmap){
    context(src).drawImage(data.bitmap,0,0,w,h,0,0,w,h)
    context(dst).drawImage(data.bitmap,w,0,w,h,0,0,w,h)
    if(s.scopeAt==null||s.frameAt-s.scopeAt>=200){
      sizeCanvas(small,Math.max(1,Math.round(w/8)),Math.max(1,Math.round(h/8)))
      const c=context(small)
      c.drawImage(src,0,0,small.width,small.height)
      const sample=c.getImageData(0,0,small.width,small.height).data
      s.levels=levels(sample)
      night.histogram(sample,s.frameAt)
      s.scopeAt=s.frameAt
    }
    $('#left').textContent='Originál'
    if(s.support)s.support.graphCapture=data.capture||'off'
    videoStatus('Aktivní · VideoFrame → '+s.backend+' → plátno'+
      (data.capture==='verified'?' · Graph Capture ověřený výstup':data.capture==='fallback'?' · Graph Capture vypnut po kontrole':''))
  }else if(!newer){
    render(context(src),buffer)
    $('#left').textContent=crop?'Výřez':'Originál'
    const image=new ImageData(data.pixels,data.w,data.h)
    if(!crop&&data.w===w&&data.h===h&&s.tuning.strength===100) context(dst).putImageData(image,0,0)
    else {
      sizeCanvas(small,data.w,data.h)
      context(small).putImageData(image,0,0)
      const out=context(dst)
      if(s.tuning.strength<100)out.drawImage(src,0,0)
      out.globalAlpha=s.tuning.strength/100
      render(out,small)
      out.globalAlpha=1
    }
  }
  if(!s.test)s.pipeline.record(s,now,performance.now(),data.ms,data.nnTiming)
  s.count++
  s.switching=false
  if(mode==='zero'){
    const title=s.model.look==='luma'?'Jas · γ':s.model.look==='shadows'?'Zero-DCE · γ':s.model.look==='clean'?'Jen Zero-DCE':
      s.tuning.color==='gray'?'Zero-DCE · Y':s.tuning.color==='yuv'?'Zero-DCE · YUV':'Zero-DCE'
    if($('#right').textContent!==title)$('#right').textContent=title
  }else if(!s.lastResult)$('#right').textContent=mode==='custom'?customSpec.profile?.name||'TFLite':config[mode].name
  if(!s.lastResult&&!s.test) {
    $('#device').textContent=s.cameraName+' · '+s.backend+(s.reason?' (záloha)':'')
    $('#retryBackend').hidden=!s.reason
    $('#retryBackend').textContent='Zkusit znovu '+engines[s.requested]
    if(mode==='custom')$('#modelInfo').textContent='Model právě zpracovává obraz z kamery.'
  }
  if(!s.test){
    s.displayedAt=s.resultAt=newer?s.mapPaintAt:s.frameAt
    s.displayedLevels=s.levels
    if(now-s.frameAt>=RESULT_LIMIT)s.slowFrames++
  }
  s.times.push(now)
  if(s.times.length>12)s.times.shift()
  if(!s.lastResult)s.firstMs=data.firstMs??data.ms
  if(s.benchmark)s.durations=data.samples
  else s.durations.push(data.ms)
  if(s.durations.length>30)s.durations.shift()
  const fps=(s.times.length-1)*1000/(now-s.times[0])
  s.lastResult={flow:s.flow,videoError:s.videoError,previewBudget:s.previewBudget,adaptiveIntervalMs:$('#adaptiveRate').checked?s.pace?.interval:undefined,path:s.path,pipeline:s.pipeline,requestedCameraFps:s.requestedCameraFps,mirTimings:data.mirTimings,night:{...s.night,rate:s.nightRate},tracking:data.tracking,model:s.model,tuning:s.tuning,cameraSettings:s.cameraSettings,count:s.count-s.discarded,ms:data.ms,fps,
    callbacks:s.callbacks,skippedBusy:s.skippedBusy,skippedRate:s.skippedRate,discarded:s.discarded,
    policy:s.policy,nnPage:s.nnPage,retries:s.retries,retryReason:s.retryReason,support:s.support,
    frameMs:now-s.frameAt,levels:s.levels,gaps:s.gaps,sourceRetries:s.sourceRetries,sourceRecoveries:s.sourceRecoveries,slowFrames:s.slowFrames,
    setupMs:s.setupMs,firstMs:s.firstMs,benchmark:s.benchmark,
    backend:s.backend,requested:s.requested,reason:s.reason,test:s.test,durations:s.durations.slice(),preview:[w,h]}
  if(!s.test)monitor(s)
  if(session!==s)return
  if(s.times.length<3||now-s.lastStats>350) {
    measure(s.lastResult)
    $('#rate').textContent=Number.isFinite(fps)&&s.phase==='on'?fps.toLocaleString('cs-CZ',{maximumFractionDigits:2}):'—'
    $('#duration').textContent=data.ms>1000?(data.ms/1000).toLocaleString('cs-CZ',{maximumFractionDigits:1})+' s':Math.max(1,Math.round(data.ms))+' ms'
    const k=s.model.edge/Math.max(w,h)
    $('#size').textContent=mode==='custom'?s.tensorW+'×'+s.tensorH:mode==='mir'?s.model.edge+'×'+s.model.edge:mode==='zero'?Math.round(w*k)+'×'+Math.round(h*k):w+'×'+h
    s.lastStats=now
  }
  if(s.test) {
    release()
    frozen=true
    ui(false)
    $('#device').textContent=s.backend
    $('#start span').textContent='Spustit kameru'
    if(mode==='custom')$('#modelInfo').textContent='Výpočet na kresbě dokončen. Pro živý náhled spusť kameru.'
    if(s.benchmark) {
      $('#duration').textContent=measurement.medianMs.toLocaleString('cs-CZ')+' ms'
      $('#durationLabel').textContent='medián'
      displayState('frozen','Test výkonu',$('#median').textContent+' · první výpočet '+measurement.firstInferenceMs.toLocaleString('cs-CZ')+' ms. Kamera zůstala vypnutá.')
    } else displayState('frozen','Test kresby','Vpravo je výsledek tvého modelu. Kamera zůstala vypnutá.')
    return
  }
  s.rollback=null
  const elapsed=performance.now()-s.prepareAt
  if(s.adjust&&!night.active&&!trace.active&&(mode!=='zero'||s.model.edge===s.edge)){
    const next=s.adjust(s.edge,mode==='zero'?elapsed:data.ms,Math.min(rate()||30,s.requestedCameraFps||30),performance.now())
    if(next){
      s.rollback=s.edge
      s.edge=next
      $('#tensorStatus').textContent=(mode==='zero'?'Zero-DCE · delší strana '+next:'Vstup '+next+' × '+(mode==='custom'?sized(customSpec,next).input.h:next))+' px · strop '+s.ceiling+' px'
      if(mode!=='zero')return boot(s,s.activeBackend,s.reason)
    }
  }
  if($('#adaptiveRate').checked)s.pace.record(elapsed)
  if(!night.active&&!trace.active)s.budget?.record(elapsed)
  night.frame(s,dst,config[mode].name,data.tracking)
  if(s.fresh&&s.phase!=='missing')submitLatest(s)
}
async function camera(s) {
  if(session!==s)return
  displayState('loading','Připojuji','Čekám na povolení kamery…')
  try {
    const wanted=facing
    s.requestedCameraFps=Number($('#captureRate').value)
    s.openTimer=setTimeout(()=>{
      if(session===s)stop('Kamera 30 sekund neodpověděla. Zkontroluj oprávnění a zkus ji spustit znovu.',true)
    },30000)
    const opened=await connect(navigator.mediaDevices,wanted,deviceId,()=>session===s&&!document.hidden,listCameras,s.requestedCameraFps,s.capture.signal,s.preferredLens)
    clearTimeout(s.openTimer)
    if(!opened)return
    const {stream,track,actual,selected}=opened
    if(session!==s||document.hidden){safeStop(stream);return}
    s.stream=stream
    s.selected=selected
    s.warning=!deviceId&&actual&&actual!==wanted?'Požadovaná kamera není dostupná. Zkus vybrat objektiv ze seznamu. ':
      !actual?'Směr kamery se nepodařilo ověřit. ':''
    if(actual)facing=actual
    labelCamera()
    s.cameraName=labels[actual]||'Kamera'
    s.front=actual==='user'||(!deviceId&&!actual&&facing==='user')
    track.onended=()=>{if(session===s)stop('Spojení s kamerou se přerušilo. Zkus ji znovu zapnout.',true)}
    displayState('loading','Připojuji','Čekám na obraz z kamery…')
    video.muted=true
    video.srcObject=stream
    s.playTimer=setTimeout(()=>{if(session===s)stop('Kamera neposlala obraz. Zkus jinou kameru nebo samostatný prohlížeč.',true)},15000)
    await video.play()
    clearTimeout(s.playTimer)
    if(session!==s)return
    // Several drivers expose exposure controls only once video is flowing.
    s.camera=attachCamera(track)
    s.track=track
    $('#turn').disabled=false
    s.sourceAt=performance.now()
    video.style.transform=s.front?'scaleX(-1)':''
    $('#monitor').hidden=false
    $('#light').textContent=''
    $('#direct').disabled=false
    track.onmute=()=>{s.muted=true;monitor(s)}
    track.onunmute=()=>{s.muted=false}
    s.pulse=setInterval(()=>monitor(s),125)
    $('#device').textContent=s.cameraName+' · '+(s.backend||'Příprava')
    monitor(s)
    waitFrame(s)
  } catch(e) {
    if(session!==s)return
    if(deviceId) {
      deviceId=''
      return stop(camError(e)+' Příště zkusím automatický výběr.',true)
    }
    stop(camError(e),true)
  }
}
async function testDrawing(s,worker) {
  try {
    displayState('loading','Zpracování','Počítám testovací kresbu…')
    const img=new Image()
    img.src='../assets/pred.png'
    await decodeSample(img)
    if(s!==session||worker!==s.worker)return
    sizeCanvas(buffer,img.naturalWidth,img.naturalHeight)
    context(buffer).drawImage(img,0,0)
    sendFrame(s)
  } catch {if(s===session&&worker===s.worker)stop('Testovací kresbu se nepodařilo načíst.',true)}
}
function start(test=false,benchmark=false,preparing=false,preferredLens) {
  auto.stop()
  if((mode==='mir'||mode==='custom')&&!files[mode]) {$('#file').click();return}
  if(!isSecureContext || (!test&&!navigator.mediaDevices?.getUserMedia))
    return stop('Kamera vyžaduje HTTPS a samostatný prohlížeč. Otevři odkaz v Chrome nebo Safari.',true)
  if(document.hidden)return
  verification++
  release()
  frozen=false
  wipe()
  const s={test,benchmark,preparing,preferredLens,capture:new AbortController(),gaps:0,sourceRetries:0,sourceRecoveries:0,direct:false,frameLimit:mode==='mir'||mode==='custom'?120000:30000}
  cancelHardware()
  session=s
  ui(true)
  // Mobile WebKit can defer playback of offscreen media. A lens change or
  // a keyboard can leave the whole preview above the current viewport.
  if(!preparing&&!test&&!expanded)view.scrollIntoView({block:'nearest',behavior:'instant'})
  if(mode==='custom')$('#modelInfo').textContent='Připravuji vlastní model…'
  displayState('loading','Příprava','Spouštím '+config[mode].name+'…')
  selectBackend(s)
}
function fastTensorStatus(){
  return $('#adaptiveTensor').checked?'Fast Retinex · vstup se mění s náhledem.':''
}
function configureZero(s){
  const policy=zeroBudget(choices.zero,$('#adaptiveTensor').checked)
  Object.assign(s,policy,{rollback:null})
  $('#tensorStatus').textContent=policy.adjust?
    'Zero-DCE · vstup '+policy.edge+' px · strop '+policy.ceiling+' px':
    'Zero-DCE · pevný vstup '+policy.edge+' px'
}
function selectBackend(s) {
  const config=liveConfig(),strategy=$('#accelerator').value
  s.requested=auto.resolve(config,strategy)
  s.invalidate=()=>auto.invalidate(config,strategy,s.requested)
  s.policy=policy()
  s.nnPage=nnStatus()
  s.retries=0
  s.retryReason=undefined
  s.edge=mode==='custom'?customSpec.input.w:choices[mode]||128
  const levels=mode==='mir'?mirSizes.map(([n])=>n):mode==='custom'?sides(customSpec.profile):[]
  s.ceiling=s.edge
  s.rollback=null
  s.adjust=!s.test&&$('#adaptiveTensor').checked?tensorBudget(levels,s.edge):null
  $('#tensorStatus').textContent=s.adjust?'Strop '+s.edge+' px':$('#adaptiveTensor').checked&&!s.test?'Pevný vstup · pro řízení zátěže zapni Adaptivní tempo úprav.':''
  if(!s.test&&mode==='fast')$('#tensorStatus').textContent=fastTensorStatus()
  if(!s.test&&mode==='zero')configureZero(s)
  boot(s,s.requested)
}
// Replace only the compute worker. Keep the stream, camera constraints and
// single capture loop alive. Never publish frames from a retired worker.
function boot(s,accelerator,reason) {
  if(s.preparing){s.prepared=false;$('#start').hidden=true}
  resetFlow(s)
  trace.stop(s.videoError||reason||'Změna výpočtu')
  if(mode==='custom'){
    s.tensorW=s.edge
    s.tensorH=s.edge===s.ceiling?customSpec.input.h:sized(customSpec,s.edge).input.h
  }
  s.budgetKey=null
  s.pace=pace()
  clearTimeout(s.timeout)
  clearTimeout(s.startTimer)
  clearTimeout(s.watch)
  s.worker?.terminate()
  clearMetrics()
  Object.assign(s,{pipeline:pipeline(),path:null,initStart:performance.now(),reason,backend:null,frameAt:null,resultAt:null,
    lastResult:null,fresh:false,switching:!!s.track,lastStats:-Infinity,
    discarded:0,slowFrames:0,invalidThrough:0,times:[],durations:[],count:0,sent:0,
    callbacks:0,skippedBusy:0,skippedRate:0})
  if(s.track){
    night.reset()
    $('#device').textContent=s.cameraName+' · '+engines[accelerator]+'…'
    $('#age').textContent='Čekám na úpravu'
    $('#light').textContent=''
    monitor(s,true)
    if(session!==s)return
  }
  $('#backendStatus').textContent='Příprava · '+engines[accelerator]
  try {
    const worker=s.worker=computeWorker('../assets/rt/camera-worker.js?v=run115',accelerator,mode)
    const current=()=>session===s&&s.worker===worker
    const fail=s.fail=(text,timedOut=false,lost=false)=>{
      if(!current())return
      if(s.rollback){
        s.edge=s.rollback
        s.rollback=s.adjust=null
        $('#tensorStatus').textContent='Obnoven původní funkční vstup '+s.edge+' px po chybě změny.'
        return boot(s,accelerator,reason)
      }
      if(accelerator==='wasm')return stop(text,true)
      if(s.path==='videoFrame'&&!s.videoError)return fallbackVideo(s)
      const why=lost?(accelerator==='webnn'?nnReasons.lost:'Prohlížeč oznámil ztrátu zařízení WebGPU.'):fallbackReason(text,!!s.backend)
      // Retry only a primary device that already supplied live results.
      // No FPS threshold, retry loop, or second wait after a timeout.
      if(accelerator===s.requested&&s.track&&s.lastResult&&!s.retries&&!timedOut&&!(accelerator==='webnn'&&s.policy.gpu)){
        s.retries++
        s.retryReason=why
        return boot(s,accelerator,reason)
      }
      if(accelerator===s.requested)s.invalidate()
      boot(s,nextBackend(accelerator,s.policy),transition(reason,accelerator,why))
    }
    s.timeout=setTimeout(fail,90000,'Načítání trvá příliš dlouho. Zkontroluj připojení nebo vyzkoušej Fast Retinex.',true)
    // Distinguish a worker that never started from slow model compilation.
    // Retry once, before the worker can acquire a camera or submit a frame.
    let silent=true
    const startupFailure=()=>{
      if(!current())return
      if(silent&&!s.startRetried){
        s.startRetried=true
        if(!s.track)displayState('loading','Nový pokus','Spouštím výpočetní vlákno znovu…')
        return boot(s,accelerator,reason)
      }
      fail('Výpočetní vlákno neodpovědělo. Zkus spustit výpočet znovu.',true)
    }
    s.startTimer=setTimeout(startupFailure,12000)
    worker.onmessage=({data})=>{
      if(!current()){data.bitmap?.close();return}
      silent=false
      clearTimeout(s.startTimer)
      if(data.type==='started')return
      if(data.type==='videoFallback')return fallbackVideo(s)
      if(data.type==='lost')return fail('Spojení s akcelerátorem se přerušilo.',false,true)
      if(data.type==='error')return fail(data.error,false,data.error===nnReasons.lost)
      if(data.type==='progress'&&s.benchmark) {
        clearTimeout(s.watch)
        s.watch=setTimeout(()=>s.fail('Jeden výpočet trvá příliš dlouho. Zkus menší model.'),s.frameLimit)
        return displayState('loading','Měření','Počítám kresbu · '+data.sample+' z 5')
      }
      if(data.type==='note'&&!s.track)return displayState('loading','Příprava',data.message)
      if(data.type==='verified'){files[mode]=data.file;settings();return}
      if(data.type==='ready') {
        clearTimeout(s.timeout)
        s.setupMs=performance.now()-s.initStart
        s.activeBackend=accelerator
        s.backend=data.backend
        s.support=data.support
        if(s.support)$('#workerSupport').textContent='Výpočetní vlákno · WebGPU '+(s.support.webgpu?'ano':'ne')+
          ' · WebNN '+(s.support.webnn?'ano':'ne')+(s.support.pageContext?' · výpočet přes stránku':'')
        if(!matches(accelerator,s.backend)){
          if(accelerator==='webnn'&&s.policy.gpu)return fail('Modul nepotvrdil akceleraci.')
          s.reason=transition(reason,accelerator,'Modul zvolil CPU.')
          s.activeBackend=accelerator='wasm'
        }
        $('#backendStatus').textContent=backendLabel(s.requested,s.backend,s.reason)+
          (s.retries&&!s.reason?' · nový pokus po přerušení':'')
        if(s.preparing){
          s.prepared=true
          $('#start').hidden=false
          const ok=s.support?.graphCapture==='verified'||s.support?.precision?.mode==='mixed'
          return displayState('ready','Příprava dokončena',ok?'WebGPU ověřeno. Spusť kameru.':'Připraven běžný výpočet. Spusť kameru.')
        }
        if(s.test) {
          s.watch=setTimeout(()=>{s.fail('Výpočet na kresbě trvá příliš dlouho. Zkus menší model.')},s.frameLimit)
          testDrawing(s,worker)
        } else if(!s.cameraStarted) {
          s.cameraStarted=true
          camera(s)
        }
        return
      }
      if(data.type==='frame') {
        if(data.devices&&accelerator==='webnn'&&s.backend!==data.backend){
          s.backend=data.backend
          s.support={...s.support,devices:data.devices,request:data.route}
          $('#backendStatus').textContent=s.backend+(s.retries?' · nový pokus po přerušení':'')
          if(!s.test)$('#device').textContent=s.cameraName+' · '+s.backend
        }
        try {draw(s,data)}catch{
          if(data.bitmap)fallbackVideo(s)
          else stop('Zobrazení selhalo. Zkus jinou velikost náhledu.',true)
        }finally{data.bitmap?.close()}
      }
    }
    worker.onerror=worker.onmessageerror=()=>{if(silent)return startupFailure();fail('Výpočet se přerušil. Zkus jej spustit znovu s menším náhledem.')}
    worker.postMessage({type:'init',ack:true,kind:mode,edge:s.edge,file:files[mode],options:{half:!!s.preparing&&mode==='zero'&&$('#halfGpu').checked,capture:!!s.preparing&&$('#graphCapture').checked&&$('#videoGpu').checked,side:s.edge,accelerator,power:s.policy.power,target:s.policy.target,threads:s.policy.threads,live:!s.test,hash:customSpec?.hash}})
  } catch {
    if(accelerator==='wasm')return stop('Prohlížeč nespustil výpočet. Zkus aktuální Chrome nebo Safari.',true)
    boot(s,nextBackend(accelerator,s.policy),transition(reason,accelerator,fallbackReason()))
  }
}
function change(next) {
  const active=!!session&&!session.test&&!session.preparing
  if(mode!==next)zeroLook.value='saved'
  mode=next
  profile()
  if(mode==='custom')return stop(files.custom?'Klepni na zkoušku kresby nebo spusť kameru.':'Kresba bez úprav. Vyber vlastní TFLite nebo soubor z nabídky.')
  if(active && (mode!=='mir'||files.mir))start()
  else stop(mode==='mir'&&!files.mir?'Ukázková kresba. Pro kameru vyber MIRNet ze svého zařízení.':undefined)
}
for(const button of controls)button.onclick=()=>{if(mode!==button.dataset.mode)change(button.dataset.mode)}
$('#previewSize').addEventListener('change',()=>{profile();showPreset()})
$('#adaptiveTensor').onchange=()=>{
  if(!session||session.test)return
  if(mode==='fast')$('#tensorStatus').textContent=fastTensorStatus()
  else if(mode==='zero')configureZero(session)
  else if(['mir','custom'].includes(mode))selectBackend(session)
}
$('#customSize').onchange=()=>{
  if(mode!=='custom'||!customSpec)return
  presentSpec(changeInput('live',customSpec,Number($('#customSize').value)),true)
  measurement=null
  if(session?.test||frozen)return stop('Rozlišení se změnilo. Spusť zkoušku znovu.')
  settings()
  if(session)selectBackend(session)
}
select.onchange=()=>{
  choices[mode]=Number(select.value)
  if(mode==='zero'){
    try{localStorage.setItem(zeroKey,select.value)}catch{}
  }
  profile()
  if(session?.test)return stop('Rozlišení se změnilo. Spusť zkoušku znovu.')
  if(session&&mode==='zero'){
    showPreset()
    configureZero(session)
  }else if(session)selectBackend(session)
  else if(frozen)stop()
  else settings()
}
$('#file').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  return openModel(file)
}
async function openModel(file){
  if(!file)return
  const custom=mode==='custom'
  if(custom) {files.custom=null;presentSpec(null)}
  stop('Čtu soubor…')
  const ticket=++verification
  $('#start').disabled=true
  $('#benchStart').disabled=true
  $('#modelState').textContent='Čtu soubor…'
  try {
    if(custom) {
      const {readCustom}=await import('./custom.js?v=lite109')
      const {spec}=await readCustom(file)
      if(ticket!==verification)return
      files.custom=file
      presentSpec(restoreInput('live',spec))
      stop('Rozměry načteny. Vyzkoušej kresbu nebo spusť kameru.')
      return
    }
    const {name,file:prepared}=await prepareWeights(file,text=>{
      if(ticket===verification)$('#modelState').textContent=text
    })
    if(ticket!==verification)return
    files[name]=prepared
    mode=name
    stop('Model ověřen. Klepni na Spustit kameru.')
  } catch(err) {
    const hint=!custom&&/\.tflite$/i.test(file.name)?' Pro jiný export zvol Vlastní model.':''
    if(ticket===verification)stop(err.message+hint,true)
  }
}
$('#useMir').onclick=()=>{
  if(customSpec?.hash!==MIR)return
  files.mir=files.custom
  change('mir')
  select.focus()
}
$('#remove').onclick=()=>{
  files[mode]=null
  if(mode==='custom')presentSpec(null)
  stop('Model byl uvolněn z paměti stránky.')
}
$('#testImage').onclick=$('#tryDrawing').onclick=()=>{
  start(true)
  if(!expanded)$('#lab').scrollIntoView({block:'nearest'})
}
$('#benchStart').onclick=()=>{
  start(true,true)
  if(!expanded)$('#lab').scrollIntoView({block:'nearest'})
}
$('#prepareGpu').onclick=()=>start(false,false,true)
$('#start').onclick=()=>{
  const s=session
  if(!s?.prepared)return start()
  s.prepared=s.preparing=false
  s.cameraStarted=true
  ui(true)
  camera(s)
}
document.addEventListener('change',()=>{
  if(session?.preparing)stop('Nastavení se změnilo. Zopakuj přípravu.')
},true)
$('#retryLive').onclick=()=>{
  if(!retryLive||session)return
  $('#accelerator').value='wasm'
  if(retryLive.test)return start(true,retryLive.benchmark)
  $('#previewSize').value='360'
  if(mode==='mir')choices.mir=32
  if(mode==='zero')choices.zero=64
  start()
}
$('#retryBackend').onclick=()=>{
  if(session?.track&&session.reason)selectBackend(session)
}
$('#accelerator').onchange=()=>{
  auto.refresh()
  if(session?.benchmark)stop('Výpočet se změnil. Spusť zkoušku znovu.')
  else if(session)selectBackend(session)
  else if(frozen)stop('Výpočet se změnil. Spusť zkoušku znovu.')
}
for(const id of ['#order','#inRange','#outRange'])$(id).onchange=()=>{
  if(session?.benchmark)stop('Nastavení se změnilo. Spusť zkoušku znovu.')
  else if(session?.test)start(true)
  else if(frozen)stop('Nastavení se změnilo. Spusť zkoušku znovu.')
}
// Compare one configuration at a time, never silently mix settings.
$('#studio').addEventListener('input',event=>{
  if(session?.benchmark&&event.target.id!=='accelerator')stop('Nastavení se změnilo. Spusť zkoušku znovu.')
})
$('.support').onclick=()=>{$('#vlastni').open=true}
$('#restore').onclick=()=>{
  night.reset()
  profiles.reset()
  useSaved()
  if(session?.benchmark||frozen)stop('Nastavení obnoveno. Spusť zkoušku znovu.')
}
$('#studio').addEventListener('adjust',()=>{
  if(session?.benchmark)stop('Nastavení se změnilo. Spusť zkoušku znovu.')
})
$('#stopCam').onclick=()=>stop()
deviceList.onchange=()=>{
  deviceId=deviceList.value
  if(session&&!session.test)start()
}
$('#turn').onclick=()=>{
  deviceId=''
  facing=facing==='user'?'environment':'user'
  labelCamera()
  if(session&&!session.preparing){
    const choices=Array.from(deviceList.options).filter(o=>
      o.value&&o.value!==session.selected&&direction(o.text)===facing)
    start(false,false,false,choices.length===1?choices[0].value:undefined)
  }
}
$('#hold').onclick=freeze
$('#clear').onclick=()=>stop()
$('#save').onclick=save
function enlarge() {
  expanded=!expanded
  $('#lab').classList.toggle('expanded',expanded)
  $('body').classList.toggle('fixed',expanded)
  $('#enlarge use').setAttribute('href',expanded?'#close':'#expand')
  const text=expanded?'Zavřít zvětšený náhled':'Zvětšit náhled'
  $('#enlarge').setAttribute('aria-label',text)
  $('#enlarge').title=text
  for(const el of document.querySelectorAll('header,.intro,#settings,#night,.help,footer'))el.inert=expanded
}
$('#enlarge').onclick=enlarge
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded)enlarge()})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&session)stop('Po skrytí stránky se kamera vypnula. Spusť ji ručně.')
})
window.addEventListener('pagehide',()=>{
  deviceId=''
  files.zero=files.mir=files.custom=null
  presentSpec(null)
  stop()
})
function quick() {
  if(session)return
  choices.zero=64
  $('#previewSize').value='360'
  change('zero')
  night.reset()
  zeroLook.value='clean'
  showPreset()
}
$('#quickOff').onclick=()=>{
  if(session?.test||frozen||mode!=='zero')return
  useSaved()
  if($('#previewSize').value==='360'){$('#previewSize').value='0';savePreview()}
  select.value='0'
  select.onchange()
  const url=new URL(location.href)
  if(url.searchParams.get('profile')==='lowlight'){
    url.searchParams.delete('profile')
    history.replaceState(history.state,'',url)
  }
  if(!session) {
    message.textContent='Zero-DCE · automatické rozlišení. Kameru zapneš tlačítkem výše.'
    $('#quick').focus({preventScroll:true})
  }
}
$('#quick').onclick=()=>{
  quick()
  $('#start').focus({preventScroll:true})
}
function openSection() {
  if(['#stability','#hwManager','#series','#nightTools','#nightGuide','#vlastni','#benchmark','#imagePanel','#normalization','#exposure','#compat'].includes(location.hash))$(location.hash).open=true
}
window.addEventListener('hashchange',openSection)
openSection()
stop(mode==='custom'?'Kresba bez úprav. Vyber vlastní TFLite nebo soubor z nabídky.':'Testovací kresba. Kameru zapneš tlačítkem výše.')

if(new URLSearchParams(location.search).get('profile')==='lowlight')quick()

mountHardware(()=>auto.refresh(),()=>!!session||auto.busy)
$('#settings').addEventListener('change',()=>auto.refresh())
$('.cleanupLink').addEventListener('click',event=>{
  if(!confirm('Zavřít kameru a přejít k výběru dat? Neuložené výsledky se ztratí.'))event.preventDefault()
})
