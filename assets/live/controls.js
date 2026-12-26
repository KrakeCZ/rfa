// The browser may advertise a control without granting write access to it.
// Keep requested values separate from the settings exposed by the track.
const $=id=>document.getElementById(id)
const num=x=>Number(x).toLocaleString('cs-CZ',{maximumFractionDigits:5})
const names={zoom:'Zoom kamery',iso:'ISO',exposureTime:'Čas expozice',exposureCompensation:'Korekce EV'}
const supported=r=>r&&Number.isFinite(r.min)&&Number.isFinite(r.max)&&r.max>r.min
export function rangeFor(caps,key) {
  const cap=caps[key]
  if(!supported(cap))return null
  const {min,max}=cap
  const step=Number.isFinite(cap.step)&&cap.step>0?cap.step:(max-min)/100
  return {min,max,step}
}
export function cameraValues(settings) {
  const clean={}
  for(const key of ['width','height','frameRate','facingMode','exposureMode',...Object.keys(names)]) {
    if(typeof settings[key]==='string'||Number.isFinite(settings[key]))clean[key]=settings[key]
  }
  return clean
}
export function closeEnough(actual,requested,range) {
  if(typeof requested==='string')return actual===requested
  return Number.isFinite(actual)&&Math.abs(actual-requested)<=Math.max(1e-6,range.step*.5)
}
function slider(slot,id,title,{min,max,step},initial,onchange,unit='',live=true) {
  const row=document.createElement('div')
  row.className='slider'
  const label=document.createElement('label')
  label.htmlFor=id
  label.textContent=title
  const output=document.createElement('span')
  const input=document.createElement('input')
  Object.assign(input,{type:'range',id,min,max,step,value:initial})
  const render=()=>{
    output.textContent=num(input.value)+unit
    input.setAttribute('aria-valuetext',output.textContent)
  }
  const commit=()=>{onchange(Number(input.value));if(live)slot.dispatchEvent(new CustomEvent("adjust",{bubbles:true}))}
  input.oninput=()=>{render();if(live)commit()}
  if(!live)input.onchange=commit
  const buttons=[]
  const button=(text,description,action)=>{
    const b=document.createElement('button')
    b.type='button'
    b.textContent=text
    b.setAttribute('aria-label',description+' · '+title)
    b.onclick=()=>{action();render();commit()}
    buttons.push(b)
    return b
  }
  const down=button('−','Snížit',()=>input.stepDown())
  const up=button('+','Zvýšit',()=>input.stepUp())
  const reset=button('↺','Obnovit',()=>{input.value=initial})
  row.append(label,output,reset,down,input,up)
  slot.append(row)
  render()
  return {
    set(value){if(Number.isFinite(value))input.value=value;render()},
    enable(yes){for(const node of [input,...buttons])node.disabled=!yes},
    actual(value){output.textContent=Number.isFinite(value)?num(value)+unit:'neověřeno'}
  }
}

export function diagnostics(track) {
  let cap={},actual={}
  try {cap=track?.getCapabilities?.()||{};actual=track?.getSettings?.()||{}}catch { /* optional */ }
  const yes=value=>value?'ano':'ne'
  const rows=[
    ['Kamera přes web',yes(isSecureContext&&navigator.mediaDevices?.getUserMedia)],
    ['WebAssembly',yes(typeof WebAssembly!=='undefined')],
    ['Rozhraní WebGPU',yes(navigator.gpu)],
    ['Rozhraní WebNN',yes(navigator.ml?.createContext)],
    ['Časování snímků',typeof HTMLVideoElement.prototype.requestVideoFrameCallback==='function'?'video':'displej']
  ]
  if(track) {
    rows.push(['Obraz',actual.width?actual.width+' × '+actual.height:'nezjištěno'])
    for(const [key,name] of Object.entries(names)) {
      const r=rangeFor(cap,key)
      rows.push([name,r?num(r.min)+' až '+num(r.max):key==='zoom'?'výřez':'nedostupné'])
    }
  }
  $('features').replaceChildren(...rows.flatMap(([key,value])=>{
    const term=document.createElement('dt'),data=document.createElement('dd')
    term.textContent=key
    data.textContent=value
    return [term,data]
  }))
}

export function attachCamera(track) {
  let caps={}
  try {if(track.applyConstraints)caps=track.getCapabilities?.()||{}}catch { /* crop still works */ }
  const read=()=>{try{return track.getSettings?.()||{}}catch{return {}}}
  const original=read()
  let actual=original,alive=true,crop=1,busy=false
  const notice=$('cameraNotice'),mode=$('exposureMode')
  const sliders={},ranges={},desired={}
  const modes=(Array.isArray(caps.exposureMode)?caps.exposureMode:[]).filter(m=>['continuous','manual','single-shot'].includes(m))
  const adjustable=modes.includes('manual')&&(modes.length>1||original.exposureMode!=='manual')
  const options={continuous:'Automaticky',manual:'Ručně','single-shot':'Jednorázově'}
  mode.replaceChildren(...modes.map(m=>new Option(options[m],m)))
  $('exposureLabel').hidden=!adjustable
  $('zoomSlot').replaceChildren()
  $('hardware').replaceChildren()
  notice.textContent=''
  $('cameraTools').hidden=false
  diagnostics(track)
  function show() {
    if(!alive)return
    if(modes.includes(actual.exposureMode))mode.value=actual.exposureMode
    const current=actual.exposureMode||mode.value
    mode.disabled=busy
    for(const [key,control] of Object.entries(sliders)) {
      if(!busy) {
        control.set(actual[key])
        control.actual(actual[key])
      }
      const allowed=key==='exposureTime'?(!current||current==='manual'):
                    key==='exposureCompensation'?current!=='manual':true
      control.enable(!busy&&allowed)
    }
    $('resetCam').disabled=busy
    $('readCam').disabled=busy
    const missing=['iso','exposureTime','exposureCompensation'].filter(k=>!sliders[k]).map(k=>names[k])
    const parts=[]
    if(missing.length)parts.push('Kamera nezpřístupnila tyto volby – '+missing.join(', ')+'.')
    if(sliders.exposureTime)parts.push('Čas je v jednotkách zařízení. Pokud je k dispozici volba režimu, čas upravuj ručně a EV v automatice.')
    const report=Object.entries(sliders).map(([k])=>Number.isFinite(actual[k])?names[k]+' '+num(actual[k]):null).filter(Boolean)
    if(report.length)parts.push('Kamera hlásí '+report.join(' · ')+'.')
    $('cameraHint').textContent=parts.join(' ')
  }
  // Some Chromium builds reject mixing image-capture and basic constraints.
  // Send only the requested camera controls and serialize writes.
  async function apply(change,reset=false) {
    if(!alive||busy)return
    const next=reset?{}:{...desired,...change}
    if(next.exposureMode==='manual')delete next.exposureCompensation
    if(next.exposureMode&&next.exposureMode!=='manual')delete next.exposureTime
    const requested=reset?{}:{...next}
    if(!reset&&change.exposureTime!=null&&modes.includes('manual'))requested.exposureMode='manual'
    if(requested.exposureMode==='manual') {
      delete requested.exposureCompensation
      // Some drivers require a concrete time in the same update as manual mode.
      if(sliders.exposureTime&&requested.exposureTime==null&&Number.isFinite(actual.exposureTime))
        requested.exposureTime=actual.exposureTime
    }
    if(reset) {
      for(const key of Object.keys(sliders))if(Number.isFinite(original[key]))requested[key]=original[key]
      if(adjustable&&modes.includes(original.exposureMode))requested.exposureMode=original.exposureMode
      if(original.exposureMode==='manual')delete requested.exposureCompensation
      else if(original.exposureMode)delete requested.exposureTime
    }
    busy=true
    notice.textContent='Ověřuji změnu…'
    show()
    // A fulfilled advanced constraint may have been silently ignored.
    // Retry once with basic image constraints, then verify every field.
    let rejected=false,missed=[]
    const keys=Object.keys(requested)
    for(const constraints of [{advanced:keys.length?[requested]:[]},requested]) {
      try {
        await track.applyConstraints(constraints)
        rejected=false
        await new Promise(resolve=>setTimeout(resolve,180))
      } catch {
        if(constraints.advanced)rejected=true
      }
      if(!alive)return
      actual=read()
      missed=keys.filter(k=>!closeEnough(actual[k],requested[k],ranges[k]))
      if(!missed.length||!keys.length)break
    }
    if(!rejected) {
      for(const key of Object.keys(desired))delete desired[key]
      for(const [key,value] of Object.entries(next))if(!missed.includes(key))desired[key]=value
    }
    busy=false
    show()
    notice.textContent=rejected?'Kamera změnu odmítla. Zkus jinou hodnotu nebo režim.':
      missed.length?'Kamera nepotvrdila změnu – '+missed.map(k=>names[k]||'režim expozice').join(', ')+'.':'Nastavení potvrzeno kamerou.'
  }
  mode.onchange=()=>apply({exposureMode:mode.value})
  for(const [key,label] of Object.entries(names)) {
    const range=rangeFor(caps,key)
    if(!range)continue
    ranges[key]=range
    sliders[key]=slider($(key==='zoom'?'zoomSlot':'hardware'),key,label,range,original[key]??range.min,
      value=>apply({[key]:value}),key==='zoom'?'×':'',false)
  }
  const digital=slider($(sliders.zoom?'hardware':'zoomSlot'),'digitalZoom','Digitální výřez',{min:1,max:4,step:.05},1,x=>{crop=x},'×')
  $('resetCam').onclick=()=>{
    digital.set(1)
    crop=1
    if(Object.keys(sliders).length||adjustable)apply({},true)
    else notice.textContent='Výřez obnoven.'
  }
  $('readCam').onclick=()=>{actual=read();show();notice.textContent='Zobrazuji údaje, které kamera právě hlásí.'}
  show()
  return {
    get crop(){return crop},
    snapshot(){return {...cameraValues(read()),crop}},
    dispose(){
      alive=false
      $('cameraTools').hidden=true
      $('zoomSlot').replaceChildren()
      $('hardware').replaceChildren()
      mode.onchange=$('resetCam').onclick=$('readCam').onclick=null
      diagnostics()
    }
  }
}
const fields={inScale:255,inOffset:0,outScale:255,outOffset:0}
export function setupTuning() {
  slider($('strengthSlot'),'strength','Síla úpravy',{min:0,max:100,step:1},100,()=>{},' %')
  const handles={}
  for(const [key,init] of Object.entries(fields)) {
    const input=key.startsWith('in'),scale=key.endsWith('Scale')
    const range=scale?{min:1,max:255,step:.5}:input?{min:-1,max:1,step:.01}:{min:-255,max:255,step:.5}
    handles[key]=slider($(input?'inputSliders':'outputSliders'),key,(input?'Vstup':'Výstup')+' · '+(scale?'měřítko':'posun'),range,init,()=>{})
  }
  $('resetNorm').onclick=()=>{for(const [key,value] of Object.entries(fields))handles[key].set(value)}
  $('manualNorm').onchange=()=>{
    const active=$('manualNorm').checked
    $('manualSliders').hidden=!active
    $('inRange').disabled=$('outRange').disabled=active
  }
  $('color').onchange=()=>{$('colorHint').hidden=$('color').value==='rgb'}
  if($('features'))diagnostics()
}
export function resetNormalization() {
  $('manualNorm').checked=false
  $('manualNorm').onchange()
  $('resetNorm').onclick()
}
export function tuning(kind) {
  const manual=(kind==='custom'||kind==='mir')&&$('manualNorm').checked?
    Object.fromEntries(Object.keys(fields).map(k=>[k,Number($(k).value)])):null
  return {color:$('color').value,strength:Number($('strength').value),contrast:$('contrast').checked,manual}
}
