const $=q=>document.querySelector(q)
const $$=q=>[...document.querySelectorAll(q)]
const normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
const gh='https://github.com/KrakeCZ/rfa/blob/main/'
const source=$('#before'), result=$('#after'), divider=$('#split'), statusLine=$('#status')
const context = canvas=>canvas.getContext('2d',{willReadFrequently:true})
const frame=document.createElement('canvas')
frame.width=frame.height=512
let demo=true, mirReady=false, pending=null, netImage=null, mode='zero', loaded=false, seq=0, notice
function notify(message) {
  $('#toast').textContent=message
  $('#toast').hidden=false
  clearTimeout(notice)
  notice=setTimeout(()=>$('#toast').hidden=true,2400)
}
function split() {
  $('#comparison').style.setProperty('--pos',divider.value+'%')
  divider.setAttribute('aria-valuetext',divider.value+' % původní snímek')
}
divider.addEventListener('input',split)
split()
function stop() {
  pending?.terminate()
  pending=null
  loaded=false
  $('#run').textContent='Načíst model a spustit'
  working(false)
}
function working(busy) {
  $('#run').hidden=busy
  $('#cancel').hidden=!busy
  $('#localModel').disabled=busy
  $('#manual').hidden=busy
  $('#progress').hidden=!busy
  $('#progress').value=0
}
function paint(img) {
  const c=context(result)
  c.clearRect(0,0,result.width,result.height)
  c.drawImage(img,0,0,result.width,result.height)
}
function fast() {
  // Android ColorMatrix, contrast then saturation. Clamp only after composition.
  const data=context(source).getImageData(0,0,source.width,source.height)
  const p=data.data
  for(let i=0;i<p.length;i+=4) {
    const y=.213*p[i]+.715*p[i+1]+.072*p[i+2]
    for(let k=i;k<i+3;k++) p[k]=1.5*(y+1.3*(p[k]-y))-23.75
  }
  context(result).putImageData(data,0,0)
}
function show(next) {
  mode=next==='mir' && (!demo || !mirReady) ? 'zero' : next
  $('#mirnet').disabled=!demo || !mirReady
  $('#mirnet').setAttribute('aria-pressed',mode==='mir')
  $('#mirHint').hidden=mode!=='mir' && demo
  $('#zero').setAttribute('aria-pressed',mode==='zero')
  $('#fast').setAttribute('aria-pressed',mode==='fast')
  $('#model').hidden=mode!=='zero'
  $('#right').textContent=mode==='fast'?'Fast Retinex':netImage?'Zero-DCE':'Bez úpravy'
  if (mode==='mir') {
    $('#right').textContent='MIRNet'
    paint($('#mirResult'))
    statusLine.textContent='Předpočítaný výsledek z LiteRT. MIRNet zpracoval vstup 400 × 400 px.'
  } else if (mode==='fast') {
    fast()
    statusLine.textContent='Přepočet podle matice z AiChatu. Nejtmavší odstíny mohou zmizet.'
  } else {
    paint(netImage || source)
    statusLine.textContent=!netImage ? 'Vpravo je zatím původní snímek. Spusť výpočet níže.' :
      netImage.ms!=null ? 'Hotovo za '+(netImage.ms/1000).toLocaleString('cs-CZ',{maximumFractionDigits:2})+' s na tomto zařízení.' :
      'Předpočítaná ukázka na testovací kresbě. Posuň dělicí čáru.'
  }
}
function drawInput(img,sample) {
  if (!$('#cancel').hidden) stop()
  const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height
  const factor=512/Math.max(w,h)
  result.width=source.width=Math.max(1,Math.round(w*factor))
  result.height=source.height=Math.max(1,Math.round(h*factor))
  $('#comparison').style.aspectRatio=source.width+' / '+source.height
  $('#comparison').style.maxWidth='min(100%, '+(source.width/source.height*67)+'svh, '+(source.width/source.height*600)+'px)'
  const t=context(source)
  t.fillStyle='#000'
  t.fillRect(0,0,source.width,source.height)
  t.drawImage(img,0,0,source.width,source.height)
  demo=sample
  netImage=demo?$('#enhanced'):null
  $('#reset').hidden=demo
  $('#picture').textContent=demo?'Testovací obraz': 'Vlastní fotografie'
  $('#dims').textContent=source.width+' × '+source.height+' px'
  divider.value='47'
  split()
  show(mode)
}
async function startDemo() {
  const ticket=++seq
  try {
    await Promise.all([$('#raw').decode(),$('#enhanced').decode(),
      $('#mirResult').decode().then(()=>{mirReady=true}).catch(()=>{mirReady=false})])
    if (location.hash==='#mirnet' && seq===ticket) mode='mir'
    if (seq===ticket) {
      drawInput($('#raw'),true)
      if (mode==='mir') $('#comparison').scrollIntoView({block:'center'})
    }
  } catch { statusLine.textContent='Ukázka se nenačetla. Obnov stránku nebo vyber vlastní fotku.' }
}
$('#photo').onchange=async e=>{
  const f=e.target.files[0]
  if (!f) return
  e.target.value=''
  const ticket=++seq
  if (!/^image\/(jpeg|png|webp|avif)$/i.test(f.type)||f.size>25*1024*1024) return notify('Vyber JPEG, PNG, WebP nebo AVIF do 25 MB.')
  const url=URL.createObjectURL(f)
  try {
    const img=new Image()
    img.src=url
    await img.decode()
    if(ticket!==seq) return
    if(Math.max(img.width,img.height)>8*Math.min(img.width,img.height)) return notify('Vyber méně protáhlý obrázek.')
    drawInput(img,false)
  } catch { notify('Tento obrázek nejde přečíst. Zkus formát JPEG.') }
  finally {URL.revokeObjectURL(url)}
}
$('#reset').onclick=startDemo
$('#zero').onclick=()=>{if(mode!=='zero')show('zero')}
$('#mirnet').onclick=()=>{if(!$('#cancel').hidden)stop();show('mir')}
$('#fast').onclick=()=>{if(!$('#cancel').hidden)stop();show('fast')}
$('#cancel').onclick=()=>{stop();show(mode);notify('Výpočet zastaven.')}
function run(weights=null) {
  if(!$('#cancel').hidden) return
  working(true)
  statusLine.textContent=loaded&&!weights ? 'Počítám nový snímek…' : 'Načítám a ověřuji model…'
  const c=context(frame)
  c.fillStyle='#000'
  c.fillRect(0,0,512,512)
  const x=(512-source.width)>>1,y=(512-source.height)>>1
  c.drawImage(source,x,y)
  const rgba=c.getImageData(0,0,512,512).data
  function fail(message) {stop();statusLine.textContent=message}
  try {
    pending??=new Worker('./assets/zero-worker.js?v=epoch99')
    pending.onmessage=({data})=>{
      if (data.error) return fail(data.error)
      if (data.progress) {
        $('#progress').value=data.progress
        statusLine.textContent='Počítám Zero-DCE…'
        return
      }
      loaded=true
      working(false)
      $('#run').textContent='Spustit znovu'
      c.putImageData(new ImageData(data.result,512,512),0,0)
      netImage=document.createElement('canvas')
      netImage.width=source.width
      netImage.height=source.height
      context(netImage).drawImage(frame,-x,-y)
      netImage.ms=data.ms
      show('zero')
    }
    pending.onerror=()=>fail('Výpočet nelze spustit. Zkus moderní prohlížeč s WebAssembly SIMD.')
    pending.postMessage({rgba,weights},weights?[rgba.buffer,weights]:[rgba.buffer])
  } catch {fail('Výpočet vyžaduje webový prohlížeč s podporou Web Workers.')}
}
$('#run').onclick=()=>run()
$('#localModel').onchange=async e=>{
  const f=e.target.files[0]
  e.target.value=''
  if(!f) return
  if(f.size!==320017 && f.size!==336156) return notify('Vyber Epoch99.pth nebo podporovaný místní export Zero-DCE FP32.')
  try {const bytes=await f.arrayBuffer();if(mode==='zero')run(bytes)}
  catch { notify('Soubor nelze otevřít.') }
}
startDemo()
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
  const el=document.getElementById(location.hash.slice(1))
  if (!el) return
  if (el.id==='mirnet' && demo && mirReady) {
    if (!$('#cancel').hidden) stop()
    show('mir')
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
window.addEventListener('pagehide',()=>{if(!$('#cancel').hidden){stop();show(mode)}})
