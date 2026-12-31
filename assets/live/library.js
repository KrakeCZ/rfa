// Keep large blobs out of list queries. One transaction updates both stores.
// Re-opening a file still runs the original validation and worker checks.
import {ZERO,LOCAL_FP32,MIR,downloadZero,readWeights} from './models.js?v=prep1'
import {SR,checkONNX} from '../rt/known.js?v=bulk117'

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
      tx.onerror=e=>reject(e.target.error||tx.error||Error('Zápis se nezdařil.'))
      let req
      tx.oncomplete=()=>resolve(req?.result)
      try{req=work(tx.objectStore('files'),tx.objectStore('index'))}
      catch(e){tx.abort();reject(e)}
    })
  }finally{db.close()}
}
// Keep each structured clone below the browser's per-record limit.
// Array keys sort by numeric part and never collide with legacy string keys.
const chunks=hash=>IDBKeyRange.bound([hash,0],[hash,Number.MAX_SAFE_INTEGER])
const partSize=32*1048576
async function writeModel(item,bytes,method){
  const {hash,name}=item
  const large=bytes.byteLength>96*1048576
  const write=blobs=>transaction('readwrite',(files,index)=>{
    if(!large)files[method]({bytes,name},hash)
    else{
      for(let i=0;i<bytes.byteLength;i+=partSize){
        const view=new Uint8Array(bytes,i,Math.min(partSize,bytes.byteLength-i))
        files[method](blobs?new Blob([view]):bytes.slice(i,i+partSize),[hash,i/partSize])
      }
      files[method]({name,parts:Math.ceil(bytes.byteLength/partSize)},hash)
    }
    index[method](item,hash)
  })
  try{await write(large)}
  catch(e){
    // Private WebKit stores can reject blobs. Retry only after atomic abort.
    if(!large||!['DataCloneError','UnknownError','NotSupportedError'].includes(e?.name))throw e
    await write(false)
  }
}
// Keep metadata and all chunks in the same read snapshot. Convert each
// private structured clone to an immutable Blob as its individual read completes.
export async function stored(hash){
  const value=await transaction('readonly',files=>{
    const result={}
    const header=files.get(hash)
    header.onsuccess=()=>{
      const record=header.result
      if(!record||!Object.hasOwn(record,'parts')){result.result=record;return}
      result.result=null
      // The largest accepted file is 210 MiB. Check the key range as well
      // so a missing, shifted or extra part cannot be silently ignored.
      if(!Number.isSafeInteger(record.parts)||record.parts<1||record.parts>7)return
      const count=files.count(chunks(hash))
      let valid=true
      const parts=[]
      // Two pending reads overlap disk and conversion without queuing a whole file.
      function queue(i){
        if(i>=record.parts)return
        const request=files.get([hash,i])
        request.onsuccess=()=>{
          if(!valid||count.result!==record.parts)return
          const part=request.result
          if(part instanceof Blob&&part.size>0&&part.size<=partSize)parts.push(part)
          else if(part instanceof ArrayBuffer&&part.byteLength>0&&part.byteLength<=partSize){
            parts.push(new Blob([part]))
            // Only detach our private clone, never a caller's buffer.
            part.transfer?.(0)
          }else valid=false
          if(parts.length===record.parts)result.result=new File(parts,record.name)
          else if(valid)queue(i+2)
        }
      }
      queue(0)
      queue(1)
    }
    return result
  })
  if(value===null)throw Error('Chybí část uloženého modelu nebo je poškozená.')
  // Also read File records from earlier installations.
  return value?.bytes instanceof ArrayBuffer?new File([value.bytes],value.name):value
}
const list=()=>transaction('readonly',(_,index)=>index.getAll())
const remove=hash=>transaction('readwrite',(files,index)=>{
  files.delete(hash)
  files.delete(chunks(hash))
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
  if(file.size>(kind==='astro'?20:kind==='sr'?128:kind==='realbasicvsr'?210:140)*1024*1024)throw Error('Soubor je příliš velký.')
  const bytes=await file.arrayBuffer()
  const hash=await fingerprint(bytes)
  if(validate)await validate(kind,hash)
  if(kind==='astro'||kind==='sr'){
    checkONNX(hash,kind==='sr')
  }
  const name=file.name||(file.size===320017?'Epoch99.pth':'zerodce_512.tflite')
  const item={kind,name,hash,size:file.size}
  await writeModel(item,bytes,'put')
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
    const {kind,file,filter}=context()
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
      let items=(await list()).filter(x=>compatible(x,kind))
      if(filter&&items.length)items=await filter(items)
      if(id!==version)return
      const previous=selected||pick.value
      pick.replaceChildren(...items.map(x=>new Option((x.title?x.title+' · ':'')+x.name+' · '+(x.size/1048576).toFixed(2)+' MiB · '+x.hash.slice(0,8),x.hash)))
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
  document.addEventListener('models-imported',()=>refresh())
  box.ontoggle=()=>refresh()
  for(const b of [keep,open,del])b.onclick=()=>action(b)
  return ()=>refresh()
}

// Recheck the selected file just before committing. add() makes a concurrent
// import in another tab harmless and keeps the original name and category.
export async function insertModel({kind,file,hash,title}){
  const bytes=await file.arrayBuffer()
  if(await fingerprint(bytes)!==hash)throw Error('Soubor se změnil.')
  const name=file.name
  await writeModel({name,kind,hash,title,size:file.size},bytes,'add')
}
export {list,fingerprint}
