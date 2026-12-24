import {readWeights, ZERO_URL, MIR_URL} from './models.js?v=epoch99'

const $=q=>document.querySelector(q)
const video=$('#video'), view=$('#view'), src=$('#original'), dst=$('#processed')
const state=$('#state'), message=$('#message'), select=$('#quality')
const controls=[...document.querySelectorAll('[data-mode]')]
const files={zero:null,mir:null}
const config={
  zero:{name:'Zero-DCE',url:ZERO_URL,model:'Zero-DCE · Epoch99.pth · 320 kB',
    desc:'Síť odhadne úpravu jasu na menším obrazu. Vypočtené křivky použije na stejný snímek ve vyšším rozlišení.',
    info:'Po spuštění se váhy načtou přímo z GitHubu autorů. Můžeš také vybrat vlastní kopii Epoch99.pth.',
    sizes:[[0,'Automaticky · 64 až 192 px'],[64,'64 px · rychle'],[128,'128 px · vyváženě'],[192,'192 px · detail'],[256,'256 px · náročné'],[512,'512 px · pomalé']]},
  mir:{name:'MIRNet',url:MIR_URL,model:'MIRNet DR · 37,2 MB',
    desc:'Experimentální živý náhled. MIRNet zpracuje celý zmenšený snímek. I na výkonném telefonu může být pomalý.',
    info:'Stáhni fixed_shape.zip (139 MB) a vyber celý archiv nebo rozbalený mirnet_dr.tflite. Při prvním spuštění se načte i LiteRT (asi 11 MB).',
    sizes:[[64,'64 × 64 px · doporučeno'],[48,'48 × 48 px · rychle'],[96,'96 × 96 px · detail'],[128,'128 × 128 px · náročné'],[400,'400 × 400 px · velmi pomalé']]},
  fast:{name:'Fast Retinex',sizes:[],desc:'Používá barevnou matici z AiChatu. Nevyžaduje žádný model. Zvýší kontrast a sytost, nejtmavší odstíny ale můžou zmizet.'}
}
const choices={zero:0,mir:64,fast:640}
const buffer=document.createElement('canvas'), small=document.createElement('canvas')
const context=canvas=>canvas.getContext('2d',{alpha:false,willReadFrequently:true})
const safeStop=s=>s?.getTracks().forEach(t=>t.stop())
const labels={user:'Přední',environment:'Zadní'}
let mode='zero',facing='environment',session=null,frozen=false,verification=0,expanded=false
let sample=0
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
function settings() {
  for(const button of controls) button.setAttribute('aria-pressed',mode===button.dataset.mode)
  const cfg=config[mode]
  $('#description').textContent=cfg.desc
  $('#qualityBox').hidden=$('#fileBox').hidden=mode==='fast'
  select.replaceChildren(...cfg.sizes.map(([n,s])=>new Option(s,String(n))))
  select.value=String(choices[mode])
  if(mode!=='fast') {
    $('#downloadModel').href=cfg.url
    const label=mode==='zero'&&files.zero?.size===336156?'Zero-DCE · místní FP32 · 336 kB':cfg.model
    $('#modelState').textContent=label+(files[mode]?' · ověřený':'')
    $('#zeroSource').hidden=mode!=='zero'
    $('#mirSource').hidden=mode!=='mir'
    $('#modelState').classList.toggle('valid',!!files[mode])
    $('#modelInfo').textContent=files[mode]?'Model je připravený v paměti této stránky.':cfg.info
    $('#remove').hidden=!files[mode]
  }
  $('#start span').textContent=mode==='mir'&&!files.mir?'Vybrat MIRNet':frozen?'Spustit znovu':'Spustit kameru'
  labelCamera()
}
function ui(active) {
  $('#start').hidden=active
  $('#stopCam').hidden=$('#hold').hidden=!active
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
function wipe() {
  for(const c of [buffer,small,src,dst]) {c.width=1;c.height=1}
  $('#rate').textContent=$('#duration').textContent=$('#size').textContent='—'
  $('#device').textContent='Kamera vypnutá'
  $('#right').textContent='Úprava'
}
const demos={}
async function demo() {
  const ticket=++sample
  const get=async name=>{
    if(!demos[name]) {
      const img=new Image()
      img.src='../assets/'+name+'.png'
      demos[name]=img.decode().then(()=>img)
    }
    return demos[name]
  }
  try {
    const [a,b]=await Promise.all([get('pred'),get(mode==='mir'?'mirnet':'po')])
    if(ticket!==sample||session||frozen) return
    layout(512,384)
    context(src).drawImage(a,0,0)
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
  const old=session
  session=null
  sample++
  if(old) {
    clearTimeout(old.timeout)
    clearTimeout(old.watch)
    if(old.vfc!=null) video.cancelVideoFrameCallback?.(old.vfc)
    if(old.raf!=null) cancelAnimationFrame(old.raf)
    old.worker?.terminate()
    safeStop(old.stream)
  }
  video.pause()
  video.srcObject=null
}
function stop(text='Kamera je vypnutá. Na obrázku je testovací kresba.',error=false) {
  verification++
  release()
  frozen=false
  wipe()
  ui(false)
  displayState(error?'error':'idle',error?'Chyba':'Ukázka',text)
  demo()
}
function freeze() {
  if(!session?.count)return
  release()
  frozen=true
  buffer.width=small.width=1
  ui(false)
  $('#device').textContent='Kamera vypnutá'
  displayState('frozen','Zmrazeno','Poslední dvojice zůstala na obrazovce. Kameru jsme vypnuli.')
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
  c.fillText('Originál',12,26)
  c.fillText(config[mode].name+'  ·  '+$('#size').textContent,otherX+12,otherY+26,w-24)
  c.drawImage(src,0,40)
  c.drawImage(dst,otherX,otherY+40)
  canvas.toBlob(blob=>{
    if(!blob) {message.textContent='Uložení se nezdařilo.';return}
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download='AiChat-'+mode+'-'+Date.now()+'.png'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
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
function waitFrame(s) {
  if(session!==s)return
  const capture=()=>{
    if(session!==s)return
    if(!video.videoWidth || !video.videoHeight || video.readyState<2) {waitFrame(s);return}
    if(!video.requestVideoFrameCallback && s.time===video.currentTime){waitFrame(s);return}
    s.time=video.currentTime
    try {submit(s)} catch {stop('Čtení obrazu se nezdařilo. Zkus kameru znovu.',true)}
  }
  if(video.requestVideoFrameCallback)s.vfc=video.requestVideoFrameCallback(capture)
  else s.raf=requestAnimationFrame(capture)
}
function submit(s) {
  const vw=video.videoWidth,vh=video.videoHeight
  const factor=Math.min(1,640/Math.max(vw,vh))
  const width=Math.max(1,Math.round(vw*factor)),height=Math.max(1,Math.round(vh*factor))
  sizeCanvas(buffer,width,height)
  const b=context(buffer)
  b.setTransform(s.front?-1:1,0,0,1,s.front?width:0,0)
  b.drawImage(video,0,0,width,height)
  b.resetTransform()
  let input=buffer
  if(mode==='mir') {
    const k=s.edge/Math.max(width,height)
    sizeCanvas(small,Math.max(1,Math.round(width*k)),Math.max(1,Math.round(height*k)))
    const c=context(small)
    c.imageSmoothingQuality='high'
    c.drawImage(buffer,0,0,small.width,small.height)
    input=small
  }
  const w=input.width,h=input.height
  const rgba=context(input).getImageData(0,0,w,h).data
  s.worker.postMessage({type:'frame',rgba,w,h,number:++s.sent,edge:s.edge},[rgba.buffer])
}
function draw(s,data) {
  if(data.number!==s.sent || data.number<=s.count)return
  const now=performance.now()
  const w=buffer.width,h=buffer.height
  layout(w,h)
  context(src).drawImage(buffer,0,0)
  const image=new ImageData(data.pixels,data.w,data.h)
  if(data.w===w&&data.h===h) context(dst).putImageData(image,0,0)
  else {
    sizeCanvas(small,data.w,data.h)
    context(small).putImageData(image,0,0)
    context(dst).drawImage(small,0,0,w,h)
  }
  s.count++
  clearTimeout(s.watch)
  s.watch=setTimeout(()=>{if(s===session)stop('Kamera přestala dodávat snímky. Zkus menší rozlišení.',true)},mode==='mir'?120000:30000)
  if(s.count===1) {
    $('#hold').disabled=false
    $('#device').textContent=labels[facing]+' · '+s.backend
    $('#right').textContent=config[mode].name
    displayState('on','Živě','Obě části jsou ze stejného okamžiku. Přetažením čáry je porovnáš.')
  }
  s.times.push(now)
  if(s.times.length>12)s.times.shift()
  if(s.count===1||now-s.lastStats>350||s.count===2) {
    const fps=(s.times.length-1)*1000/(now-s.times[0])
    $('#rate').textContent=Number.isFinite(fps)?fps.toLocaleString('cs-CZ',{maximumFractionDigits:2}):'—'
    $('#duration').textContent=data.ms>1000?(data.ms/1000).toLocaleString('cs-CZ',{maximumFractionDigits:1})+' s':Math.max(1,Math.round(data.ms))+' ms'
    const k=s.edge/Math.max(w,h)
    $('#size').textContent=mode==='mir'?s.edge+'×'+s.edge:mode==='zero'?Math.round(w*k)+'×'+Math.round(h*k):w+'×'+h
    s.lastStats=now
  }
  if(mode==='zero'&&!choices.zero) {
    s.avg=s.avg===undefined?data.ms:.72*s.avg+.28*data.ms
    if(s.count-s.changed>=5 && (s.avg>165&&s.edge>64 || s.avg<42&&s.edge<192)) {
      s.edge+=s.avg>165?-64:64
      s.changed=s.count
      s.avg=undefined
    }
  }
  // Request the newest camera frame only when this one has been displayed.
  waitFrame(s)
}
async function camera(s) {
  if(session!==s)return
  displayState('loading','Připojuji','Čekám na povolení kamery…')
  try {
    const stream=await navigator.mediaDevices.getUserMedia({video:{
      facingMode:{ideal:facing},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:24,max:30}
    },audio:false})
    if(session!==s||document.hidden){safeStop(stream);return}
    s.stream=stream
    const track=stream.getVideoTracks()[0]
    const actual=track.getSettings?.().facingMode
    if(actual==='user'||actual==='environment') facing=actual
    labelCamera()
    s.front=facing==='user'
    track.onended=()=>{if(session===s)stop('Spojení s kamerou se přerušilo. Zkus ji znovu zapnout.',true)}
    video.srcObject=stream
    video.muted=true
    await video.play()
    if(session!==s)return
    displayState('loading','Zpracování','Počítám první snímek…')
    s.watch=setTimeout(()=>{if(session===s)stop('První snímek trvá příliš dlouho. Sniž rozlišení.',true)},mode==='mir'?120000:30000)
    waitFrame(s)
  } catch(e) {if(session===s) stop(camError(e),true)}
}
function start() {
  if(mode==='mir'&&!files.mir) {$('#file').click();return}
  if(!isSecureContext || !navigator.mediaDevices?.getUserMedia)
    return stop('Kamera vyžaduje HTTPS a samostatný prohlížeč. Otevři odkaz v Chrome nebo Safari.',true)
  if(document.hidden)return
  verification++
  release()
  frozen=false
  wipe()
  const s={times:[],count:0,sent:0,edge:choices[mode]||128,lastStats:0,changed:0}
  session=s
  ui(true)
  displayState('loading','Příprava','Spouštím '+config[mode].name+'…')
  try {
    s.worker=new Worker('../assets/rt/camera-worker.js?v=epoch99')
    s.timeout=setTimeout(()=>{if(session===s)stop('Načítání trvá příliš dlouho. Zkontroluj připojení nebo vyzkoušej Fast Retinex.',true)},90000)
    s.worker.onmessage=({data})=>{
      if(session!==s)return
      if(data.type==='error')return stop(data.error,true)
      if(data.type==='note')return displayState('loading','Příprava',data.message)
      if(data.type==='verified'){files[mode]=data.file;settings();return}
      if(data.type==='ready') {
        clearTimeout(s.timeout)
        s.backend=data.backend
        camera(s)
        return
      }
      if(data.type==='frame') {
        try {draw(s,data)} catch {stop('Zobrazení selhalo. Zkus jinou velikost náhledu.',true)}
      }
    }
    s.worker.onerror=()=>{if(session===s)stop('Spuštění enginu selhalo. Obnov stránku a zkus znovu.',true)}
    s.worker.postMessage({type:'init',kind:mode,edge:s.edge,file:files[mode]})
  } catch {stop('Prohlížeč nespustil výpočet. Zkus aktuální Chrome nebo Safari.',true)}
}
function change(next) {
  const active=!!session
  mode=next
  if(active && (mode!=='mir'||files.mir))start()
  else stop(mode==='mir'&&!files.mir?'Ukázková kresba. Pro kameru vyber MIRNet ze svého zařízení.':undefined)
}
for(const button of controls)button.onclick=()=>{if(mode!==button.dataset.mode)change(button.dataset.mode)}
select.onchange=()=>{
  choices[mode]=Number(select.value)
  if(session)start()
  else if(frozen)stop()
}
$('#file').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  stop('Ověřuji soubor…')
  const ticket=++verification
  $('#start').disabled=true
  $('#modelState').textContent='Ověřuji soubor…'
  try {
    const {name}=await readWeights(file)
    if(ticket!==verification)return
    files[name]=file
    mode=name
    stop('Model ověřen. Klepni na Spustit kameru.')
  } catch(err) {
    if(ticket===verification)stop(err.message,true)
  }
}
$('#remove').onclick=()=>{files[mode]=null;stop('Model byl uvolněn z paměti stránky.')}
$('#start').onclick=start
$('#stopCam').onclick=()=>stop()
$('#turn').onclick=()=>{
  facing=facing==='user'?'environment':'user'
  labelCamera()
  if(session)start()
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
  for(const el of document.querySelectorAll('header,.intro,#settings,.help,footer'))el.inert=expanded
}
$('#enlarge').onclick=enlarge
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded)enlarge()})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&session)stop('Po skrytí stránky se kamera vypnula. Spusť ji ručně.')
})
window.addEventListener('pagehide',()=>{stop();files.zero=files.mir=null;settings()})
ui(false)
demo()
