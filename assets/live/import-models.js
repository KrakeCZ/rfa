import {list,fingerprint,insertModel} from './library.js?v=chunks121'
import {readWeights,ZERO,LOCAL_FP32,MIR} from './models.js?v=prep1'
import {profiles} from '../rt/profiles.js?v=lite109'
import {hash as retinex} from '../rt/retinex-template.js'
import {names,srModels} from '../rt/known.js?v=bulk117'
import {inspectModel} from './custom.js?v=lite109'

const pair=['33095251f9bea7a027c0605414f1ecd7fd2b29cee9946acabc8c1e670639a092',
  '6f79c1397cb9ce1dac363722dbe70147aee0ccca75e28338f8482fe515891399']
const labels={zero:'Zero-DCE',mir:'MIRNet',custom:'Vlastní model',astro:'Astro ONNX',sr:'Zvětšení',
  sid:'Sony SID',brve:'BRVE',fastllve:'FastLLVE','two-shots':'2-Shots','glow-fm':'GLOW-FM',realbasicvsr:'RealBasicVSR'}
async function registry(){
  const map=new Map()
  const add=(hash,kind,title,size)=>map.set(hash,{kind,title,size})
  add(ZERO,'zero','Epoch99')
  add(LOCAL_FP32,'zero','FP32')
  add(MIR,'mir','MIRNet DR')
  add(retinex,'custom','RetinexNet')
  for(const p of profiles)add(p.hash,'custom',p.name)
  for(const p of srModels)add(p.hash,'sr',p.title)
  for(const [hash,name] of names)add(hash,'astro',name)
  add((await import('../rt/sony-recipe.js')).default.source,'sid','Sony RAW',87552664)
  const {recipe}=await import('../rt/temporal.js?v=bulk117')
  for(const kind of ['brve','fastllve','two-shots','glow-fm','realbasicvsr']){
    const {weights}=await recipe(kind)
    for(const [hash,p] of Object.entries(weights))add(hash,kind,p.name,p.size)
  }
  return map
}

// A length can rule a checkpoint out, but only a pinned digest can select it.
export async function adapterFile(files){
  if(files.length>2)throw Error('Pro více modelů použij hromadný import v databázi modelů.')
  let file=files[0]
  if(files.length===2){
    if(file.size+files[1].size!==36425145)throw Error('Společně vyber pouze GLOW-FM-S a TAESD3. Pro více modelů použij databázi modelů.')
    file=new File([...files].sort((a,b)=>b.size-a.size),'GLOW-FM-S + TAESD3')
  }
  // The smallest supported adapter component is the TAESD3 decoder.
  // Avoid loading the sequence recipes for small single-image models.
  if(file.size<9848636&&!/\.(ckpt|safetensors|data-00000-of-00001)$/i.test(file.name))return null
  const map=await registry()
  const part=file.size===26576509||file.size===9848636
  const candidate=part||[...map.values()].some(meta=>meta.size===file.size)
  if(candidate){
    const hash=await fingerprint(await file.arrayBuffer())
    if(pair.includes(hash))throw Error('GLOW-FM-S potřebuje oba soubory. Vyber současně glow_fm_dll_s.ckpt a diffusion_pytorch_model.safetensors (TAESD3).')
    const meta=map.get(hash)
    if(meta?.size===file.size)return {...meta,file}
  }
  if(files.length===2||/\.(ckpt|safetensors|data-00000-of-00001)$/i.test(file.name))
    throw Error('Soubor neodpovídá ověřeným vahám SID Sony ani dvojici GLOW-FM-S a TAESD3. Zkontroluj stažení.')
  return null
}

// No model inference, network weight downloads or database writes during scan.
async function identify(file,map){
  if(!file.size||file.size>210*1048576)return {reason:'Mimo limit 210 MiB'}
  if(file.size===138883205){
    const {bytes}=await readWeights(file)
    file=new File([bytes],'mirnet_dr.tflite')
  }
  const bytes=await file.arrayBuffer()
  const hash=await fingerprint(bytes)
  if(pair.includes(hash))return {part:hash,file}
  let meta=map.get(hash)
  if(!meta&&bytes.byteLength>=8&&new DataView(bytes).getUint32(4,true)===0x334c4654){
    const {input}=inspectModel(bytes)
    meta={kind:'custom',title:'TFLite · '+input.w+' × '+input.h}
  }
  return meta?{...meta,hash,file}:{reason:'Nerozpoznáno'}
}

export async function scan(files,existing,signal,notify){
  const map=await registry(),parts=new Map(),rows=[]
  const seen=new Set(existing.map(item=>item.hash))
  async function check(file){
    let item
    try{item=await identify(file,map)}
    catch{item={reason:'Nečitelný nebo nepodporovaný model'}}
    signal.throwIfAborted()
    if(item.part&&!parts.has(item.part)){parts.set(item.part,file);return}
    if(item.part||seen.has(item.hash))item.reason='Duplicita'
    if(item.hash)seen.add(item.hash)
    rows.push({...item,name:file.webkitRelativePath||file.name})
  }
  let skipped=0
  for(const [i,file] of files.entries()){
    if(!/\.(onnx|pt|pth|tflite|ckpt|safetensors|zip|bin|data-00000-of-00001)$/i.test(file.name)){skipped++;continue}
    signal.throwIfAborted()
    notify(i+1,files.length)
    await check(file)
  }
  if(parts.size===2)await check(new File(pair.map(k=>parts.get(k)).sort((a,b)=>b.size-a.size),'GLOW-FM-S + TAESD3'))
  else for(const file of parts.values())rows.push({name:file.name,reason:'Chybí druhý soubor GLOW-FM-S + TAESD3'})
  rows.sort((a,b)=>(a.kind||'~').localeCompare(b.kind||'~')||a.name.localeCompare(b.name))
  return {rows,skipped}
}

export function setupImport(){
  const el=id=>document.getElementById(id)
  const folder=el('modelFolder'),files=el('modelFiles'),save=el('modelSave'),cancel=el('modelCancel')
  const result=el('modelReview'),status=el('modelStatus')
  folder.parentElement.hidden=!('webkitdirectory' in folder)
  let controller,pending=[]
  function busy(value){
    folder.disabled=files.disabled=value
    cancel.hidden=false
    save.hidden=value
  }
  function finish(message){
    pending=[]
    controller=null
    folder.disabled=files.disabled=false
    cancel.hidden=save.hidden=true
    status.textContent=message
  }
  function summary(){
    const selected=pending.filter(p=>p.box.checked)
    save.disabled=!selected.length
    save.textContent='Uložit vybrané ('+selected.length+') · '+(selected.reduce((sum,p)=>sum+p.file.size,0)/1048576).toFixed(1)+' MiB'
  }
  async function select(e){
    const batch=Array.from(e.target.files)
    e.target.value=''
    if(!batch.length)return
    controller=new AbortController()
    const {signal}=controller
    pending=[]
    result.replaceChildren()
    busy(true)
    status.textContent='Načítám místní katalog…'
    try{
      const {rows,skipped}=await scan(batch,await list(),signal,(n,total)=>status.textContent='Rozpoznávám '+n+' / '+total)
      signal.throwIfAborted()
      for(const row of rows){
        const line=document.createElement(row.reason?'div':'label')
        if(!row.reason){
          const box=document.createElement('input')
          box.type='checkbox'
          box.checked=true
          box.onchange=summary
          line.append(box)
          pending.push({...row,box,line})
        }
        line.append([row.title?.startsWith(labels[row.kind])?'':labels[row.kind],row.title,row.name,row.reason].filter(Boolean).join(' · '))
        result.append(line)
      }
      const note='Přeskočeno '+(rows.length-pending.length+skipped)+'. '
      if(!pending.length)return finish(note+'Žádný nový podporovaný model.')
      status.textContent=note+'Chceš vybrané modely uložit do místní knihovny pro rychlé načtení?'
      busy(false)
      summary()
      controller=null
    }catch(error){finish(signal.aborted?'Výběr zrušen.':'Import se nezdařil. '+error.message)}
  }
  folder.onchange=files.onchange=select
  cancel.onclick=()=>{
    if(controller){controller.abort();return}
    result.replaceChildren()
    finish('Výběr zrušen bez uložení.')
  }
  save.onclick=async()=>{
    controller=new AbortController()
    busy(true)
    const selected=pending.filter(p=>p.box.checked)
    for(const p of pending)p.box.disabled=true
    let done=0
    for(const p of selected){
      if(controller.signal.aborted)break
      status.textContent='Ukládám '+p.title+'…'
      try{await insertModel(p);done++;p.line.append(' · Uloženo')}
      catch(e){
        p.line.append(e?.name==='ConstraintError'?' · Již uloženo':e?.name==='QuotaExceededError'?' · Nedostatek místa':' · Zápis selhal')
        if(e?.name==='QuotaExceededError')break
      }
    }
    document.dispatchEvent(new Event('models-imported'))
    finish((controller.signal.aborted?'Zastaveno. ':'')+'Uloženo '+done+' z '+selected.length+'. Modely najdeš v místní knihovně příslušného režimu.')
  }
}
