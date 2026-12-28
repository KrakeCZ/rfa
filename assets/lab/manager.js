const el=id=>document.getElementById(id)
const logKey='rfa:measurements:1'
const ids=['nnTarget','nnFallback','nnPower','cpuThreads']
function history(){
  try{
    const rows=JSON.parse(localStorage.getItem(logKey))
    if(Array.isArray(rows))return rows.filter(x=>typeof x==='string').slice(0,20)
  }catch{}
  return []
}
function render(){
  const list=el('recentRuns')
  if(!list)return
  list.replaceChildren(...history().map(text=>Object.assign(document.createElement('li'),{textContent:text})))
}
export function recordRun(scope,c,record){
  const values=record.rows.map(r=>r.error?r.accelerator+' ×':r.backend+' '+r.ms.toFixed(2)+' ms')
  const text=[new Date().toLocaleString('cs-CZ'),scope,c.title,c.hash?.slice(0,8),c.w+'×'+c.h,...values].filter(Boolean).join(' · ')
  try{localStorage.setItem(logKey,JSON.stringify([text,...history()].slice(0,20)))}catch{}
  render()
}
export function manager(busy){
  render()
  el('clearRuns').onclick=()=>{try{localStorage.removeItem(logKey)}catch{}render()}
  const status=el('configStatus')
  function apply(values){
    const inputs=ids.map(el)
    if(busy()||!values||Object.keys(values).length!==ids.length||
      inputs.some(input=>![...input.options].some(o=>!o.disabled&&o.value===values[input.id]))){
      status.textContent='Nastavení nelze použít. Ověř dostupná vlákna a ukonči výpočet.'
      return
    }
    for(const input of inputs)input.value=values[input.id]
    for(const input of inputs)input.dispatchEvent(new Event('change'))
    status.textContent='Nastavení hardwaru použito.'
  }
  el('resetHw').onclick=()=>apply({nnTarget:'auto',nnFallback:'gpu',nnPower:'default',cpuThreads:'1'})
  el('exportHw').onclick=()=>{
    const values=Object.fromEntries(ids.map(id=>[id,el(id).value]))
    const href=URL.createObjectURL(new Blob([JSON.stringify({version:1,values})],{type:'application/json'}))
    Object.assign(document.createElement('a'),{href,download:'Vision-Lab-HW-settings.json'}).click()
    setTimeout(()=>URL.revokeObjectURL(href),30000)
  }
  el('importHw').onchange=async e=>{
    const f=e.target.files[0]
    e.target.value=''
    if(!f)return
    try{
      if(f.size>4096)throw Error()
      const data=JSON.parse(await f.text())
      if(data.version!==1)throw Error()
      apply(data.values)
    }catch{status.textContent='Očekávám JSON nastavení hardwaru V1 do 4 KiB.'}
  }
}
