import {preference} from './preferences.js?v=1'

const el=id=>document.getElementById(id)
const show=(id,text)=>{if(el(id).textContent!==text)el(id).textContent=text}
function paint(canvas,{width,height,rgba}){
  canvas.width=width
  canvas.height=height
  canvas.getContext('2d').putImageData(new ImageData(rgba,width,height),0,0)
  canvas.hidden=false
}
function clear(canvas){
  canvas.hidden=true
  canvas.width=canvas.height=1
}

export function nightPanel(download){
  let active,live=false,nextScope=0,epoch=0
  const bins=new Uint32Array(64),scope=el('hist').getContext('2d')
  const ids=['noise','steady','flicker','autoLight','nightRate','frames','draft']
  const saves=ids.map(id=>preference(el(id),'night:'+id))
  const num=id=>Number(el(id).value)
  const label=id=>{el(id).previousElementSibling.value=el(id).value+(id==='frames'?'':' %')}
  for(const id of ['noise','steady','flicker','frames']){
    label(id)
    el(id).oninput=()=>label(id)
  }
  const mobile=matchMedia('(max-width:980px)')
  let miniAt=0
  if(mobile.matches)el('nightTools').open=false
  const reset=()=>{
    epoch++
    if(active)end('Nastavení se změnilo. Spusť novou sérii.')
  }
  for(const id of ['nightTools','cameraTools','studio','liveCompute','qualityBox','customBox']){
    for(const event of ['input','adjust','change'])el(id).addEventListener(event,reset)
  }
  el('resetNight').onclick=()=>{
    reset()
    ;['noise','steady','flicker'].forEach(id=>{el(id).value=0;label(id)})
    el('autoLight').checked=false
    el('nightRate').value='0'
    saves.slice(0,5).forEach(save=>save())
  }
  function options(){
    const noise=num('noise'),steady=num('steady'),flicker=num('flicker'),autoLight=el('autoLight').checked
    return noise||steady||flicker||autoLight?{noise,steady,flicker,autoLight}:null
  }
  function end(text){
    const job=active
    active=null
    if(job){
      clearTimeout(job.timer)
      job.worker.terminate()
    }
    clear(el('stackPreview'))
    el('frames').disabled=false
    el('beginStack').hidden=false
    el('beginStack').disabled=!live
    el('stackProgress').hidden=el('abortStack').hidden=true
    show('stackState',text)
  }
  function availability(on,phase){
    if(phase!=='on')el('miniLive').hidden=true
    if(on===live)return
    live=on
    end(on?'Připraveno ke skládání.':active?'Série zrušena při změně obrazu.':'Nejdřív spusť kameru a zapni porovnání.')
  }
  function tick(job){
    clearTimeout(job.timer)
    job.timer=setTimeout(()=>{if(active===job)end('Série vypršela. Zkus menší rozlišení.')},30000)
  }
  el('beginStack').onclick=()=>{
    if(!live||active)return
    try{
      const worker=new Worker(new URL('./stack-worker.js?v=1',import.meta.url),{type:'module'})
      const job=active={worker,total:num('frames'),start:performance.now()}
      tick(job)
      el('beginStack').hidden=el('frames').disabled=true
      el('stackProgress').hidden=el('abortStack').hidden=false
      el('stackProgress').max=job.total
      el('stackProgress').value=0
      show('stackState','Čekám na nový snímek…')
      worker.onerror=worker.onmessageerror=()=>{if(active===job)end('Chyba skládání. Zkus menší náhled.')}
      worker.onmessage=({data})=>{
        if(active!==job)return
        job.pending=false
        tick(job)
        el('stackProgress').value=data.count
        const title=data.count+' / '+job.total+' · '+job.model
        try{
          if(data.done){
            // Commit the completed canvas only after the last frame is ready.
            const canvas=document.createElement('canvas')
            paint(canvas,data)
            canvas.id='stackImage'
            canvas.setAttribute('aria-label','Dokončený průměr')
            el('stackImage').replaceWith(canvas)
            show('stackLabel',title+' · '+data.width+' × '+data.height+' px')
            el('stackResult').hidden=false
            end('Série dokončena. PNG je připravené.')
          }else{
            show('stackState',title)
            if(el('draft').checked&&data.rgba)paint(el('stackPreview'),data)
          }
        }catch{end('Náhled se nepodařilo zobrazit.')}
      }
    }catch{end('Prohlížeč nespustil skládání.')}
  }
  el('draft').onchange=()=>{if(!el('draft').checked)clear(el('stackPreview'))}
  el('abortStack').onclick=()=>end('Série zrušena.')
  el('dropStack').onclick=()=>{
    clear(el('stackImage'))
    el('stackResult').hidden=true
    if(!active)show('stackState','Výsledek smazán.')
  }
  el('saveStack').onclick=()=>{
    const canvas=el('stackImage')
    canvas.toBlob(blob=>{
      if(canvas!==el('stackImage')||el('stackResult').hidden)return
      if(blob)download(blob,'AiChat-Serie-'+Date.now()+'.png')
      else show('stackState','PNG nelze uložit.')
    },'image/png')
  }
  window.addEventListener('pagehide',()=>el('dropStack').click())
  return {
    options,reset,availability,
    get active(){return !!active},
    get epoch(){return epoch},
    get rate(){return num('nightRate')},
    close(){
      availability(false)
      el('nightMini').width=1
      scope.clearRect(0,0,384,72)
      show('nightReadout','Čeká na kameru')
      show('nightGain','')
    },
    histogram(pixels,now){
      if(now<nextScope)return
      nextScope=now+200
      bins.fill(0)
      const stride=4*Math.max(1,Math.floor(pixels.length/32768))
      let sum=0,n=0,max=1
      for(let k=0;k<pixels.length;k+=stride){
        const y=(77*pixels[k]+150*pixels[k+1]+29*pixels[k+2]+128)>>8
        max=Math.max(max,++bins[y>>2])
        sum+=y;n++
      }
      show('nightReadout','Průměr '+Math.round(sum/n)+' / 255')
      scope.clearRect(0,0,384,72)
      scope.fillStyle='#21334b'
      for(let i=1;i<4;i++)scope.fillRect(i*96,0,1,72)
      for(let i=0;i<64;i++){
        scope.fillStyle=i<2||i>61?'#ffc472':'#70ddcf'
        scope.fillRect(i*6,72,5,-70*Math.sqrt(bins[i]/max))
      }
    },
    frame(s,dst,model,tracking){
      show('nightGain',tracking?'Zisk '+tracking.gain.toFixed(2)+'×':'')
      if(mobile.matches&&el('nightTools').open&&s.phase==='on'&&!s.direct){
        if(s.frameAt>=miniAt){
          const mini=el('nightMini')
          const scale=Math.min(1,240/Math.max(dst.width,dst.height))
          const w=Math.max(1,Math.round(dst.width*scale)),h=Math.max(1,Math.round(dst.height*scale))
          if(mini.width!==w||mini.height!==h){mini.width=w;mini.height=h}
          mini.getContext('2d').drawImage(dst,0,0,w,h)
          el('miniLive').hidden=false
          miniAt=s.frameAt+85
        }
      }else el('miniLive').hidden=true
      const job=active
      if(!job||s.frameAt<job.start)return
      if(job.key&&job.key!==s.key)return end('Obraz se změnil. Spusť novou sérii.')
      if(job.pending)return
      job.key=s.key
      job.model=model
      const w=dst.width,h=dst.height
      try{
        const pixels=dst.getContext('2d').getImageData(0,0,w,h).data
        job.pending=true
        job.worker.postMessage({pixels,w,h,total:job.total,preview:el('draft').checked},[pixels.buffer])
      }catch{end('Snímek nelze přidat do série.')}
    }
  }
}
