// Opt-in only. Return metadata, never retain a readCFA pixel accessor across files.
import {storageLines} from './export-report.js'
import {astroGeometry} from './cfa.js?v=report157'
import {openBayer} from './bayer-file.js?v=report157'
import {displayMatrix} from '../rt/dng-color.js?v=color153'
const MiB=1048576
async function describe(file,role,signal,color=false){
  signal.throwIfAborted()
  if(!/\.dng$/i.test(file.name))throw Error(role+' · Vyber pouze soubory DNG.')
  const raw=await openBayer(file,role,{metadata:true,color})
  signal.throwIfAborted()
  const {w,h,sourceWidth,sourceHeight,left,top,order,identity,exposure,iso,bits,tiled,black,white,compression}=raw
  let profile
  if(color)try{
    const p=raw.colorProfile()
    displayMatrix(p)
    profile=(p.forward?'ForwardMatrix':'ColorMatrix')+p.index+' · '+(p.whiteXY.length?'AsShotWhiteXY':'AsShotNeutral')
  }catch(e){profile='nedostupné · '+e.message}
  return {profile,w,h,sourceWidth,sourceHeight,left,top,bayer:order.map(n=>'RGB'[n]).join(''),
    identity,exposure,iso,bits,tiled,black,white,compression}
}
export async function inspectDng(files,masters=[],signal=new AbortController().signal,progress=()=>{},{bin=2,color=false}={}){
  if(!files.length)throw Error('Vyber DNG.')
  // Use exactly the frame chosen by each exporter, independent of picker order.
  const still=files.length===3?[...files].sort((a,b)=>a.name<b.name?-1:1)[1]:null
  const video=[...files].sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}))[0]
  let pngProfile,videoProfile
  let restricted=''
  let first,mismatch='',timeMismatch='',largest=0
  for(const [i,file] of files.entries()){
    const role='Snímek '+(i+1)
    progress(role+' / '+files.length)
    const raw=await describe(file,role,signal,file===still||file===video)
    if(file===still)pngProfile=raw.profile
    if(file===video)videoProfile=raw.profile
    first??=raw
    if(raw.compression!==1)restricted='vlastní ONNX vyžaduje nekomprimovaný Bayer'
    else if(raw.sourceWidth*raw.sourceHeight>16000000)restricted||='limit čtečky vlastního ONNX 16 Mpx'
    if(first.identity!==raw.identity)mismatch||=role+' má jiný snímač, ISO, výřez nebo kalibraci'
    if(first.exposure!==raw.exposure)timeMismatch||=role+' má jinou expozici'
    largest=Math.max(largest,file.size)
  }
  let calibration=''
  for(const [key,file] of masters){
    if(!file)continue
    try{
      const raw=await describe(file,key,signal)
      if(first.identity!==raw.identity)calibration||=key+' má odlišnou kalibraci nebo snímač'
      if(key==='dark'&&(raw.exposure!==first.exposure||timeMismatch))calibration||='Dark vyžaduje stejnou expozici jako všechny snímky'
    }catch(e){signal.throwIfAborted();calibration||=e.message}
  }
  const {w,h,sourceWidth,sourceHeight,left,top,bayer,exposure,iso,bits,tiled,black,white}=first
  let geometry=''
  try{astroGeometry(w,h,bin,color)}catch(e){geometry=e.message}
  const size=largest>72*MiB?'limit 72 MiB na DNG':''
  const pattern=bayer==='RGGB'?'':'vyžaduje RGGB'
  const videoLimit=largest>128*MiB||sourceWidth*sourceHeight>52000000?'limit 52 Mpx a 128 MiB na DNG':''
  const sid=files.length!==1?'vyber jeden snímek':''
  const brve=mismatch||timeMismatch||
    (new Set(files.map(f=>f.name)).size!==files.length?'opakovaný název souboru':'')
  const formats=[]
  if(!mismatch&&!calibration&&!timeMismatch&&files.length<=8)formats.push('FITS')
  if(!sid){
    formats.push('SID RGB')
    if(!pattern&&!(w%32||h%32))formats.push('sid.f32')
  }
  if(!brve&&files.length===3)formats.push('BRVE RAW')
  const space=formats.length?await storageLines(w,h,formats):[]
  signal.throwIfAborted()
  const line=(name,reason)=>name+' · '+(reason||'vstup vyhovuje')
  return [
    files.length+'× DNG · první snímek · '+sourceWidth+' × '+sourceHeight+' px · '+bits+' bitů · '+bayer+(first.compression===7?' · JPEG SOF3 · ':first.compression!==1?' · JPEG XL · ':' · bez komprese · ')+(tiled?'dlaždice':'proužky'),
    'Aktivní oblast '+w+' × '+h+' px od ['+left+', '+top+'] · ISO '+iso+' · '+exposure+' s · černá '+black+' · bílá '+white,
    line('Astro Bayer',mismatch||calibration||timeMismatch||geometry||(files.length>64?'nejvýše 64 snímků':'')),
    ...(!geometry?['Astro · '+bin+' × '+bin+' → '+w/bin+' × '+h/bin+' px'+(color?' RGB':' jas')]:[]),
    line('FITS · plná Bayerova mozaika',mismatch||calibration||timeMismatch||(files.length>8?'nejvýše 8 snímků':Math.ceil(w*h*4/MiB)+' MiB dat · bez RGB a zarovnání'+(files.length>1?' · potvrď shodu polohy':'' ))),
    line('SID Sony s původními vahami',sid),
    ...(w*h>52000000?['Velký výstup · SID Sony bez PNG '+Math.ceil(w*h*12/MiB)+' MiB · sid.f32 nebo BRVE RAW '+Math.ceil(w*h*4/MiB)+' MiB · ověř volné místo a paměť.']:[]),
    line('SID · export tenzoru',sid||pattern||(w%32||h%32?'strany musí být dělitelné 32':'')),
    line('SID pro vlastní ONNX',sid||pattern||restricted||size||(w%32||h%32?'strany musí být dělitelné 32':w*h>4194304||Math.max(w,h)>8192?'limit tenzorů 64 MiB nebo délka strany':'')),
    line('BRVE LLRVD',brve||(files.length!==3?'vyber tři snímky':'')),
    line('BRVE video',brve||videoLimit||(w%4||h%4?'strany musí být dělitelné čtyřmi':Math.max(w,h)>7680||Math.min(w,h)>4320?'vstup nejvýše 7680 × 4320 nebo na výšku':'')),
    ...(still?['Barvy BRVE PNG · '+still.name+' · '+pngProfile]:[]),
    'Barvy BRVE '+(files.length===1?'DNG':'video')+' · '+video.name+' · '+videoProfile,
    ...space,
    'Ověřena struktura a metadata. Obsah pixelů, váhy, nastavení exportu a výkon se netestují.'
  ]
}
