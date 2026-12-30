// Keep large blobs out of list queries. One transaction updates both stores.
// Re-opening a file still runs the original validation and worker checks.
import {ZERO,LOCAL_FP32,MIR,downloadZero,readWeights} from './models.js?v=prep1'
import {SR,checkONNX} from '../rt/known.js?v=sr116'

const dbName='rfa-vision-v1:'+new URL('../../',import.meta.url).pathname
async function transaction(mode,work){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open(dbName,1)
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('files')
      req.result.createObjectStore('index')
    }
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>resolve(req.result)
    req.onblocked=()=>{
      req.onsuccess=()=>req.result.close()
      reject(Error('Zavři ostatní karty laboratoře a zkus to znovu.'))
    }
  })
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['files','index'],mode)
      tx.onabort=()=>reject(tx.error||Error('Zápis se nezdařil.'))
      tx.onerror=()=>reject(tx.error)
      let req
      tx.oncomplete=()=>resolve(req?.result)
      try{req=work(tx.objectStore('files'),tx.objectStore('index'))}
      catch(e){tx.abort();reject(e)}
    })
  }finally{db.close()}
}
export async function stored(hash){
  const value=await transaction('readonly',files=>files.get(hash))
  // Also read File records from earlier installations.
  return value?.bytes instanceof ArrayBuffer?new File([value.bytes],value.name):value
}
const list=()=>transaction('readonly',(_,index)=>index.getAll())
const remove=hash=>transaction('readwrite',(files,index)=>{
  files.delete(hash)
  index.delete(hash)
})
async function fingerprint(bytes){
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
}
async function save(kind,file,validate){
  if(!file&&kind==='zero'){
    file=await downloadZero()
    if((await readWeights(file)).name!=='zero')throw Error('Chybí Zero-DCE.')
  }
  if(!file)throw Error('Nejdřív vyber model.')
  if(file.size>(kind==='astro'?20:kind==='sr'?68:140)*1024*1024)throw Error('Soubor je příliš velký.')
  const bytes=await file.arrayBuffer()
  const hash=await fingerprint(bytes)
  if(validate)await validate(kind,hash)
  if(kind==='astro'||kind==='sr'){
    checkONNX(hash,kind==='sr')
  }
  const name=file.name||(file.size===320017?'Epoch99.pth':'zerodce_512.tflite')
  const item={kind,name,hash,size:file.size}
  await transaction('readwrite',(files,index)=>{
    // Ephemeral WebKit stores can reject File and Blob records.
    files.put({bytes,name},hash)
    index.put(item,hash)
  })
  return item
}
function compatible(item,kind){
  const {hash}=item
  if(kind===item.kind)return true
  if(kind==='custom')return hash===LOCAL_FP32||hash===MIR
  if(kind==='zero')return hash===ZERO||hash===LOCAL_FP32
  if(kind==='mir')return hash===MIR
  return kind==='sr'&&hash===SR
}

export function library(box,context,load,validate){
  const node=tag=>document.createElement(tag)
  const title=node('summary'),pick=node('select'),help=node('p'),state=node('small'),row=node('div')
  const button=text=>{const b=node('button');b.type='button';b.textContent=text;row.append(b);return b}
  const keep=button('Uložit model'),open=button('Načíst'),del=button('Smazat kopii')
  pick.setAttribute('aria-label','Uložené modely pro tento režim')
  row.className='libraryActions'
  state.setAttribute('role','status')
  help.textContent='Uloží jen vybraný model v tomto prohlížeči. Seznam odpovídá režimu. Při vymazání dat webu kopie zmizí. Původní soubor si ponech.'
  box.append(title,help,pick,row,state)
  let version=0,active,working=false
  async function refresh(selected){
    const {kind,file}=context()
    box.hidden=!kind||kind==='fast'
    if(active!==kind)state.textContent=''
    active=kind
    const id=++version
    if(box.hidden)return
    title.textContent='Místní knihovna modelů'
    keep.textContent=kind==='zero'&&!file?'Uložit Zero-DCE od autorů':'Uložit model'
    keep.disabled=working||(!file&&kind!=='zero')
    open.disabled=del.disabled=true
    if(!box.open)return
    pick.disabled=true
    try{
      const items=(await list()).filter(x=>compatible(x,kind))
      if(id!==version)return
      const previous=selected||pick.value
      pick.replaceChildren(...items.map(x=>new Option(x.name+' · '+(x.size/1048576).toFixed(2)+' MiB · '+x.hash.slice(0,8),x.hash)))
      if(items.some(x=>x.hash===previous))pick.value=previous
      if(!items.length)pick.add(new Option('Zatím tu není žádný model',''))
      pick.disabled=working||!items.length
      open.disabled=del.disabled=pick.disabled
    }catch{
      if(id!==version)return
      keep.disabled=pick.disabled=true
      state.textContent='Místní databáze není dostupná. Soubor můžeš dál vybrat ručně.'
    }
  }
  async function action(which){
    if(working)return
    const {kind,file}=context()
    const hash=pick.value
    if(which===del&&!confirm('Smazat tuto místní kopii pro fotky i kameru? Původní soubor zůstane.'))return
    state.textContent='Pracuji…'
    working=pick.disabled=keep.disabled=open.disabled=del.disabled=true
    let selected
    try{
      if(which===keep){
        selected=(await save(kind,file,validate)).hash
        if(context().kind===kind)state.textContent='Uloženo v tomto prohlížeči.'
      }else if(which===del){
        await remove(hash)
        if(context().kind===kind)state.textContent='Kopie smazána. Načtený model zůstává do uvolnění v paměti.'
      }else{
        const blob=await stored(hash)
        if(!blob||await fingerprint(await blob.arrayBuffer())!==hash)throw Error('Kopie chybí nebo je poškozená. Vyber soubor znovu.')
        if(kind!==context().kind||file!==context().file)return
        const local=blob instanceof File?blob:new File([blob],(await list()).find(x=>x.hash===hash).name)
        await load(local)
        state.textContent=context().file===local?'Načteno z místní knihovny.':'Načtení nedokončeno.'
      }
    }catch(e){
      state.textContent=e?.name==='QuotaExceededError'?'Nedostatek místa. Smaž nepotřebné kopie.':e?.message||e?.name||'Místní úložiště není dostupné.'
    }finally{
      working=false
      refresh(selected)
    }
  }
  box.ontoggle=()=>refresh()
  for(const b of [keep,open,del])b.onclick=()=>action(b)
  return ()=>refresh()
}
