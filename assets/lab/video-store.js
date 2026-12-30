// Each export owns a random file. A lock keeps cleanup away from other live tabs.
const folder='vision-video-temp'
export const supported=()=>!!(navigator.storage?.getDirectory&&navigator.storage.estimate&&navigator.locks&&
  globalThis.FileSystemFileHandle?.prototype.createWritable&&crypto.randomUUID)
async function directory(){
  return (await navigator.storage.getDirectory()).getDirectoryHandle(folder,{create:true})
}
export async function removeUnused(){
  const dir=await directory()
  let removed=0
  for await(const name of dir.keys()){
    if(!/^vision-[a-f0-9-]{36}\.(mp4|webm|tmp)$/.test(name))continue
    await navigator.locks.request(name,{ifAvailable:true},async lock=>{
      if(lock){
        await dir.removeEntry(name)
        removed++
      }
    })
  }
  return removed
}
export function diskBudget(estimate,{usage,quota}){
  const free=Math.floor(quota-usage)-32*1048576
  const required=Math.ceil(estimate*1.1)
  if(!Number.isSafeInteger(free)||!Number.isSafeInteger(required)||required<=0||free<required)
    throw Error('Málo místa pro dočasné video. Potřeba přibližně '+Math.ceil(required/1048576+32)+' MiB v úložišti webu. Zvol menší rozměry nebo kratší klip.')
  return {limit:free,cacheBudget:Math.min(2**31,free-required)}
}
// Own the lock in the page so terminating the inference worker cannot
// invalidate a completed download or leave a permanent lock after cancellation.
export async function reserveVideo(ext='tmp'){
  if(!supported())throw Error('Chybí místní úložiště pro video.')
  if(!['tmp','mp4','webm'].includes(ext))throw Error('Neznámý formát videa.')
  const dir=await directory(),name='vision-'+crypto.randomUUID()+'.'+ext
  let unlock
  await new Promise((resolve,reject)=>{
    navigator.locks.request(name,()=>new Promise(done=>{unlock=done;resolve()})).catch(reject)
  })
  try{
    const handle=await dir.getFileHandle(name,{create:true})
    return {handle,async dispose(){
      try{await dir.removeEntry(name).catch(()=>{})}finally{unlock()}
    }}
  }catch(error){unlock();throw error}
}
export async function temporaryVideo(estimate,reserved){
  if(!supported())throw Error('Chybí místní úložiště pro video. Vypni průběžný zápis.')
  const {limit,cacheBudget}=diskBudget(estimate,await navigator.storage.estimate())
  let lease,handle,stream,end=0
  return {
    cacheBudget,
    writable:new WritableStream({
      async write({data,position}){
        if(!stream)throw Error('Chybí cílový soubor videa.')
        end=Math.max(end,position+data.byteLength)
        if(!Number.isSafeInteger(position)||position<0||!Number.isSafeInteger(end)||end>limit)throw Error('Výstup překročil dostupné místo v úložišti webu.')
        await stream.write({type:'write',position,data})
      },
      async close(){
        await stream.close()
        stream=null
      }
    }),
    async start(ext){
      if(!reserved)lease=await reserveVideo(ext)
      handle=reserved??lease.handle
      stream=await handle.createWritable()
    },
    async file(){
      if(stream)throw Error('Zápis videa se nedokončil.')
      return handle.getFile()
    },
    async dispose(){
      try{
        if(stream)await stream.abort().catch(()=>{})
      }finally{await lease?.dispose()}
    }
  }
}
