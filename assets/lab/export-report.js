const MiB=1048576
const size=bytes=>bytes<MiB?Math.ceil(bytes/1024)+' KiB':(bytes/MiB).toFixed(1)+' MiB'

// Only called by the explicit compatibility check. Web storage quota is
// independent of the free space in the user's download destination.
export async function storageLines(w,h,formats,storage=globalThis.navigator?.storage){
  let free
  try{
    const budget=await storage?.estimate?.()
    if(Number.isFinite(budget?.quota)&&Number.isFinite(budget?.usage))
      free=Math.max(0,budget.quota-budget.usage)
  }catch{/* A denied estimate must not block reading DNG metadata. */}
  const raw=w*h*4
  const lines=[free===undefined?'Kvóta webu není dostupná.':'Odhad volné kvóty webu · '+size(free)]
  for(const format of formats){
    const bytes=format==='FITS'?2880+Math.ceil(raw/2880)*2880:format==='SID RGB'?raw*3:raw
    const verdict=free===undefined?'':free>=bytes+32*MiB?' · kvóta s rezervou stačí':' · kvóta s rezervou nestačí'
    lines.push(format+' · výstup '+size(bytes)+verdict)
  }
  lines.push('Odhad pro dočasný zápis počítá s rezervou 32 MiB. Pro stažení potřebuješ další místo mimo kvótu webu. PNG není započítán.')
  return lines
}

// Allowlist only aggregate metrics. No references to Files, paths, EXIF,
// device identifiers, model names supplied by the user or raw error text.
export function exportReport(format,files,output,elapsedMs){
  const shape=output.shape
  return {
    format,
    inputs:files.length,
    inputBytes:Array.from(files).reduce((sum,file)=>sum+file.size,0),
    used:output.used??files.length,
    width:output.w??shape[2],height:output.h??shape[1],
    channels:shape?.[3]??(output.rgb?3:1),
    outputBytes:output.blob.size,
    pngBytes:output.png?.size??0,
    storage:output.disk?'OPFS':'Blob',
    elapsedMs:Math.round(elapsedMs)
  }
}

export function reportLabel(r){
  return [r.format,r.width+' × '+r.height+' px',r.used+' / '+r.inputs+' sn.',
    (r.elapsedMs/1000).toFixed(2)+' s',size(r.outputBytes),
    r.storage==='OPFS'?'dočasné úložiště webu (OPFS)':'Blob'].join(' · ')
}
