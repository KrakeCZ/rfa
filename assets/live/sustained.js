import {keepAwake} from '../lab/performance.js?v=prep1'
// Adapt work admission only. Never change a selected model or tensor shape.
export function pace(){
  let interval=0,avg=0,frames=0
  return {
    get interval(){return interval},
    record(ms){
      avg=frames ? .85*avg+.15*ms:ms
      if(++frames%10===0){
        const next=Math.min(1000,Math.max(1000/30,avg*1.12))
        if(!interval||Math.abs(next-interval)>interval*.12)interval=next
      }
    }
  }
}
export function stability(download){
  const el=id=>document.getElementById(id)
  const button=el('startStability'),save=el('saveStability'),chart=el('stabilityGraph')
  let rows=[],timer,start,session,last,key,info,limit
  let columns,lock,minutes,cursor,backup
  const awake=el('awakeTrace'),persist=el('backupTrace'),recover=el('recoverTrace'),clear=el('clearTrace')
  const power=el('batteryTrace')
  let battery
  power.disabled=typeof globalThis.navigator?.getBattery!=='function'
  function powerSample(){
    if(!battery||!Number.isFinite(battery.level)||battery.level<0||battery.level>1)return
    return {percent:Math.round(battery.level*100),charging:battery.charging}
  }
  const storageKey='vision:stability:minutes'
  function showBackup(visible){recover.hidden=clear.hidden=!visible}
  function storageError(){
    backup=false
    el('traceWarning').textContent='Místní úložiště není dostupné. Ulož průběh ručně.'
  }
  try{showBackup(!!localStorage.getItem(storageKey))}catch{persist.disabled=true}
  recover.onclick=()=>{
    try{
      const data=localStorage.getItem(storageKey)
      if(data)download(new Blob([data],{type:'application/json'}),'Vision-Studio-minuty.json')
      else showBackup(false)
    }catch{storageError()}
  }
  clear.onclick=()=>{
    try{localStorage.removeItem(storageKey);showBackup(false)}catch{storageError()}
  }
  function checkpoint(final=false){
    if(!backup||!rows.length)return
    const end=rows.at(-1).seconds,begin=cursor?rows[cursor-1].seconds:0
    if(!final&&end-begin<60)return
    if(end>begin){
      const part=rows.slice(cursor)
      minutes.push({begin,end,battery:part.at(-1)?.battery,frames:part.reduce((a,r)=>a+r.frames,0),
        maxLatencyMs:Math.max(...part.map(r=>r.max??0))||null,
        busy:part.reduce((a,r)=>a+r.busy,0),limited:part.reduce((a,r)=>a+r.limited,0)})
      cursor=rows.length
    }
    try{
      localStorage.setItem(storageKey,JSON.stringify({info,minutes,partial:!final}))
      showBackup(true)
    }catch{storageError()}
  }
  function stop(reason){
    if(!timer)return
    clearInterval(timer)
    timer=null
    button.textContent='Spustit měření'
    save.disabled=!rows.length
    if(battery){
      info.batteryEnd=powerSample()
      if(info.batteryStart&&info.batteryEnd&&!info.batteryStart.charging&&!info.batteryEnd.charging&&
          rows.every(r=>r.battery?.charging===false))
        info.batteryDropPoints=info.batteryStart.percent-info.batteryEnd.percent
    }
    battery=null
    power.disabled=typeof globalThis.navigator?.getBattery!=='function'
    info.reason=reason
    const n=Math.floor(rows.length/3)
    const average=a=>a.reduce((s,r)=>s+r.fps,0)/a.length
    const initial=n?average(rows.slice(0,n)):0
    const change=initial?Math.round(100*(average(rows.slice(-n))/initial-1)):null
    info.changePercent=change
    el('stabilityText').textContent=reason+' · '+rows.length+' vzorků'+(change==null?'':' · změna FPS poslední třetiny oproti první '+change+' %')
    checkpoint(true)
    lock?.abort()
    awake.disabled=clear.disabled=false
    persist.disabled=false
    session=null
  }
  function counters(s){return [s.count-s.discarded,s.skippedBusy,s.skippedRate,s.gaps,performance.now()]}
  function tick(){
    const now=counters(session),dt=now[4]-last[4]
    if(dt<=0)return
    const frames=now[0]-last[0]
    const stats=frames>0?session.pipeline.report()?.totalMs:null
    const row={frames,correction:session.flow?.report(),battery:powerSample(),seconds:(now[4]-start)/1000,fps:(now[0]-last[0])*1000/dt,
      busy:now[1]-last[1],limited:now[2]-last[2],gaps:now[3]-last[3],
      p95:stats?.p95??null,p99:stats?.p99??null,max:stats?.max??null}
    last=now
    rows.push(row)
    checkpoint()
    const i=Math.min(chart.width-1,Math.floor(row.seconds*chart.width/limit))
    const col=columns[i]??={}
    for(const field of ['fps','p95','busy']){
      if(row[field]!=null)col[field]=Math.max(col[field]??0,row[field])
    }
    el('stabilityText').textContent=Math.round(row.seconds)+' / '+limit+' s · '+row.fps.toFixed(1)+' úprav/s · P95 '+(row.p95??'—')+' ms · přeskočeno '+(row.busy+row.limited)
    if(row.battery)el('stabilityText').textContent+=' · baterie '+row.battery.percent+' %'+(row.battery.charging?' · nabíjení':'')
    const c=chart.getContext('2d')
    c.clearRect(0,0,chart.width,chart.height)
    for(const [field,color] of [['fps','#10b899'],['p95','#f49e36'],['busy','#799af5']]){
      const max=Math.max(1,...columns.map(r=>r?.[field]||0))
      c.fillStyle=color
      columns.forEach((r,i)=>{
        if(r?.[field]!=null)c.fillRect(i,chart.height-3-(chart.height-6)*r[field]/max,Math.max(2,chart.width/limit),3)
      })
    }
    if(row.seconds>=limit)stop('Dokončeno')
  }
  save.onclick=()=>download(new Blob([JSON.stringify({info,rows},null,2)],{type:'application/json'}),'Vision-Studio-stabilita.json')
  return {
    get active(){return !!timer},
    start(s){
      if(timer)return stop('Zastaveno')
      if(!s?.lastResult||s.test){el('stabilityText').textContent='Nejdřív spusť kameru a počkej na první úpravu.';return}
      session=s
      limit=Number(el('stabilityDuration').value)
      rows=[]
      columns=Array(chart.width).fill(null)
      backup=persist.checked
      minutes=[]
      cursor=0
      awake.disabled=clear.disabled=persist.disabled=true
      el('traceWarning').textContent=''
      lock=new AbortController()
      if(awake.checked)keepAwake(lock.signal,text=>el('awakeStatus').textContent=text)
      key=s.key
      last=counters(s)
      start=last[4]
      info={started:new Date().toISOString(),requested:s.requested,requestedCameraFps:s.requestedCameraFps,
        videoRequested:el('videoGpu').checked,videoStatus:el('videoGpuStatus').textContent,
        fallback:s.videoError||s.reason||null,engine:s.backend,model:s.lastResult.model,preview:s.lastResult.preview,path:s.lastResult.path,seconds:limit}
      if(power.checked&&!power.disabled){
        const record=info
        record.batteryStatus='pending'
        Promise.resolve().then(()=>navigator.getBattery()).then(manager=>{
          if(record!==info||!timer)return
          battery=manager
          record.batteryStart=powerSample()
          record.batteryStatus=record.batteryStart?'available':'unknown'
        }).catch(()=>{record.batteryStatus='unavailable'})
      }
      power.disabled=true
      button.textContent='Ukončit měření'
      chart.hidden=false
      save.disabled=true
      timer=setInterval(tick,1000)
    },
    changed(s){if(timer&&s.key!==key)stop('Změna nastavení')},
    stop
  }
}

// Adapt only the canvas. A smaller preview must never silently recompile
// a user's graph or change the selected shape of fixed-input models.
export function previewBudget(ceiling,floor,fps){
  const min=Math.min(ceiling,Math.max(240,floor))
  const levels=[...new Set([min,320,360,480,640,ceiling])].filter(x=>x>=min&&x<=ceiling).sort((a,b)=>a-b)
  const budget=1000/Math.min(30,Math.max(1,fps||30))
  let index=levels.length-1,slow=0,fast=0
  return {
    get limit(){return levels[index]},
    record(ms){
      if(!Number.isFinite(ms)||ms<0)return
      slow=ms>budget*1.15?slow+1:0
      fast=ms<budget*.55?fast+1:0
      if(slow>=6&&index>0){index--;slow=fast=0}
      if(fast>=30&&index+1<levels.length){index++;slow=fast=0}
    }
  }
}

// Recompilation is expensive. Ignore startup, require sustained pressure,
// and allow recovery only with enough headroom for the larger input.
export function tensorBudget(levels,ceiling){
  const sizes=levels.filter(n=>n<=ceiling)
  if(sizes.length<2||sizes.at(-1)!==ceiling)return null
  const changes=[]
  let warm=5,slow=0,fast=0,after=0,target
  return (edge,ms,fps,now)=>{
    const i=sizes.indexOf(edge)
    if(i<0||!Number.isFinite(now)||now<after)return
    while(changes.length&&now-changes[0]>=300000)changes.shift()
    if(changes.length>=6)return
    if(!Number.isFinite(ms)||ms<=0||!Number.isFinite(fps)||fps<=0)return
    if(target!==fps){
      target=fps
      slow=fast=0
      warm=5
    }
    if(warm>0){warm--;return}
    const ratio=ms*Math.min(30,Math.max(1,fps))/1000
    slow=ratio>1.3?slow+1:0
    fast=ratio*(sizes[i+1]/edge)**2<.7?fast+1:0
    const next=slow>=12?sizes[i-1]:fast>=90?sizes[i+1]:null
    if(next){
      slow=fast=0
      warm=5
      after=now+20000
      changes.push(now)
      return next
    }
  }
}

// Zero-DCE accepts a new long edge on each frame without restarting the worker.
// Only raise quality after sustained headroom for the larger input area.
export function zeroBudget(selected,enabled){
  const ceiling=selected||192
  const adjust=(!selected||enabled)?tensorBudget([64,128,192,256,512],ceiling):null
  return {edge:selected||128,ceiling,adjust}
}
