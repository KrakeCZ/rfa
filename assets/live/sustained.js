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
  function stop(reason){
    if(!timer)return
    clearInterval(timer)
    timer=null
    button.textContent='Spustit měření'
    save.disabled=!rows.length
    info.reason=reason
    const n=Math.floor(rows.length/3)
    const average=a=>a.reduce((s,r)=>s+r.fps,0)/a.length
    const initial=n?average(rows.slice(0,n)):0
    const change=initial?Math.round(100*(average(rows.slice(-n))/initial-1)):null
    info.changePercent=change
    el('stabilityText').textContent=reason+' · '+rows.length+' vzorků'+(change==null?'':' · změna FPS poslední třetiny oproti první '+change+' %')
    session=null
  }
  function counters(s){return [s.count-s.discarded,s.skippedBusy,s.skippedRate,s.gaps,performance.now()]}
  function tick(){
    const now=counters(session),dt=now[4]-last[4]
    const row={seconds:(now[4]-start)/1000,fps:(now[0]-last[0])*1000/dt,
      busy:now[1]-last[1],limited:now[2]-last[2],gaps:now[3]-last[3],
      p95:now[0]>last[0]?session.pipeline.report()?.totalMs.p95??null:null}
    last=now
    rows.push(row)
    el('stabilityText').textContent=Math.round(row.seconds)+' / '+limit+' s · '+row.fps.toFixed(1)+' úprav/s · P95 '+(row.p95??'—')+' ms · přeskočeno '+(row.busy+row.limited)
    const c=chart.getContext('2d')
    c.clearRect(0,0,chart.width,chart.height)
    for(const [field,color] of [['fps','#10b899'],['p95','#f49e36'],['busy','#799af5']]){
      const max=Math.max(1,...rows.map(r=>r[field]||0))
      c.fillStyle=color
      rows.forEach((r,i)=>{
        if(r[field]!=null)c.fillRect(i*chart.width/limit,chart.height-3-(chart.height-6)*r[field]/max,Math.max(2,chart.width/limit),3)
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
      key=s.key
      last=counters(s)
      start=last[4]
      info={engine:s.backend,model:s.lastResult.model,preview:s.lastResult.preview,path:s.lastResult.path,seconds:limit}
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
