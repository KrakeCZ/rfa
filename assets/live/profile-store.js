// Named snapshots are separate from automatic per-model preferences and weights.
const dbName='vision-profiles:'+new URL('../../',import.meta.url).pathname
const el=id=>document.getElementById(id)
async function store(mode,action){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open(dbName,1)
    req.onupgradeneeded=()=>req.result.createObjectStore('profiles',{keyPath:['model','name']})
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>resolve(req.result)
  })
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('profiles',mode)
      const req=action(tx.objectStore('profiles'))
      tx.oncomplete=()=>resolve(req.result)
      tx.onabort=()=>reject(tx.error)
    })
  }finally{db.close()}
}
const night=['noise','steady','flicker','autoLight','nightRate']
const numeric=['iso','zoom','exposureTime','exposureCompensation','crop']
function check(ok){if(!ok)throw Error('Profil je neplatný nebo patří jinému modelu či režimu.')}
function nameOf(value){
  check(typeof value==='string'&&value.trim().length>0&&value.length<=64&&!/[\x00-\x1f]/.test(value))
  return value.trim()
}
function validate(p,model,fields,live){
  check(p?.format==='vision-look-1'&&p.model===model)
  const values={}
  for(const id of fields){
    const input=el(id),v=p.values?.[id]
    if(input.type==='checkbox')check(typeof v==='boolean')
    else if(input.options)check([...input.options].some(o=>o.value===v))
    else{
      const probe=input.cloneNode()
      probe.value=v
      check(Number.isFinite(v)&&Number(probe.value)===v)
    }
    values[id]=v
  }
  const camera={}
  if(live&&p.camera){
    for(const k of numeric)if(Object.hasOwn(p.camera,k)){
      check(Number.isFinite(p.camera[k]))
      camera[k]=p.camera[k]
    }
    if(Object.hasOwn(p.camera,'exposureMode')){
      check(['manual','continuous','single-shot'].includes(p.camera.exposureMode))
      camera.exposureMode=p.camera.exposureMode
    }
  }
  return {format:p.format,name:nameOf(p.name),model,values,camera}
}
export function namedProfiles({key,read,restore,live,camera}){
  const trigger=document.createElement('button')
  trigger.type='button'
  trigger.id='looks'
  trigger.textContent='Moje profily'
  el('profileState').after(trigger)
  const box=document.createElement('dialog')
  box.className='looks'
  box.setAttribute('aria-labelledby','looksTitle')
  box.innerHTML=`<h2 id="looksTitle">Moje profily</h2>
    <p>Obraz a normalizace pro tento model. ${live?'Včetně nočních úprav a ručně nastavených hodnot aktivní kamery. ':''}Bez vah a snímků.</p>
    <label>Název nového profilu<input maxlength="64" placeholder="Např. Noční zahrada"></label>
    <button id="saveLook">Uložit aktuální nastavení</button>
    <label>Uložené profily<select id="savedLooks"></select></label>
    <div><button id="applyLook">Použít</button><button id="exportLook">Export JSON</button><button id="deleteLook">Smazat</button></div>
    <input id="lookFile" type="file" accept=".json,application/json" hidden>
    <button id="importLook">Import JSON</button><button id="closeLooks">Zavřít</button>
    <p role="status"></p>`
  document.body.append(box)
  const status=box.querySelector('[role=status]'),name=box.querySelector('input'),list=el('savedLooks')
  const fields=[...Object.keys(read()),...(live?night:[])]
  const selected=()=>[model,list.value]
  const valid=p=>validate(p,model,fields,live)
  let model,busy=false
  async function refresh(pick){
    const keys=await store('readonly',s=>s.getAllKeys(IDBKeyRange.bound([model,''],[model,[]])))
    list.replaceChildren(...keys.map(([,n])=>new Option(n,n)))
    if(pick)list.value=pick
    for(const id of ['applyLook','exportLook','deleteLook','savedLooks'])el(id).disabled=!keys.length
  }
  async function run(action){
    if(busy)return
    busy=true
    status.textContent=''
    box.setAttribute('aria-busy','true')
    try{
      check(model&&model===key())
      await action()
    }catch(e){
      status.textContent=e.name==='ConstraintError'?'Název už existuje. Zvol jiný nebo původní profil smaž.':
        e.message?.startsWith('Profil ')?e.message:'Operace se nezdařila. Ověř soubor a dostupnost úložiště.'
    }finally{box.removeAttribute('aria-busy');busy=false}
  }
  trigger.onclick=()=>{
    if(busy)return
    model=key()
    if(!model){el('profileState').textContent='Nejdřív vyber model.';return}
    el('looksTitle').textContent='Moje profily'+(model.endsWith(':lowlight')?' · Šero':'')
    name.value=''
    list.replaceChildren()
    box.showModal()
    run(()=>refresh())
  }
  async function add(p){
    await store('readwrite',s=>s.add(p))
    await refresh(p.name)
    status.textContent='Uloženo · '+p.name
    name.value=''
  }
  el('saveLook').onclick=()=>run(async()=>{
    if(!name.value.trim()){status.textContent='Zadej název profilu.';return}
    const values=read()
    if(live)for(const id of night){
      const x=el(id)
      values[id]=x.type==='checkbox'?x.checked:x.options?x.value:Number(x.value)
    }
    await add(valid({format:'vision-look-1',model,name:name.value,values,camera:camera()?.profile()}))
  })
  el('deleteLook').onclick=()=>run(async()=>{
    if(!list.value||!confirm('Smazat profil „'+list.value+'“?'))return
    await store('readwrite',s=>s.delete(selected()))
    await refresh()
    status.textContent='Profil smazán. Aktuální nastavení zůstalo.'
  })
  const load=async()=>valid(await store('readonly',s=>s.get(selected())))
  el('applyLook').onclick=()=>run(async()=>{
    const p=await load()
    check(model===key()&&box.open)
    restore(p.values)
    el('toneSlot').dispatchEvent(new CustomEvent('adjust',{bubbles:true}))
    el('color').dispatchEvent(new Event('change',{bubbles:true}))
    if(live)for(const id of night){
      const x=el(id)
      if(x.type==='checkbox')x.checked=p.values[id]
      else x.value=p.values[id]
      for(const type of ['input','change'])x.dispatchEvent(new Event(type,{bubbles:true}))
    }
    const note=Object.keys(p.camera).length?
      await camera()?.applyProfile(p.camera)??'Pro nastavení snímače spusť kameru a použij profil znovu.':''
    status.textContent='Obraz nastaven · '+p.name+'. '+note
    el('profileState').textContent=status.textContent
    if(!note)box.close()
  })
  el('exportLook').onclick=()=>run(async()=>{
    const p=await load(),link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}))
    link.download='Vision-'+p.name.replace(/[^\p{L}\d _-]/gu,'_')+'.json'
    box.append(link)
    link.click()
    link.remove()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  })
  el('importLook').onclick=()=>el('lookFile').click()
  el('lookFile').onchange=e=>{
    const f=e.target.files[0]
    e.target.value=''
    if(f)run(async()=>{
      check(f.size<=16384)
      const p=valid(JSON.parse(await f.text()))
      const n=prompt('Uložit profil pod názvem?',p.name)
      if(n!==null)await add({...p,name:nameOf(n)})
    })
  }
  el('closeLooks').onclick=()=>box.close()
}
