// Opt-in only. Return metadata, never retain a readCFA pixel accessor across files.
import {readCFA} from './cfa.js?v=dng143'
const MiB=1048576
async function describe(file,role,signal){
  signal.throwIfAborted()
  if(!/\.dng$/i.test(file.name))throw Error(role+' · Vyber pouze soubory DNG.')
  if(file.size>128*MiB)throw Error(role+' · Soubor přesahuje 128 MiB.')
  const bytes=await file.arrayBuffer()
  signal.throwIfAborted()
  const {w,h,sourceWidth,sourceHeight,left,top,order,identity,exposure,iso,bits,tiled,black,white}=readCFA(bytes,role)
  return {w,h,sourceWidth,sourceHeight,left,top,bayer:order.map(n=>'RGB'[n]).join(''),
    identity,exposure,iso,bits,tiled,black,white}
}
export async function inspectDng(files,masters=[],signal=new AbortController().signal,progress=()=>{}){
  if(!files.length)throw Error('Vyber DNG.')
  let first,mismatch='',timeMismatch='',largest=0,total=0
  for(const [i,file] of files.entries()){
    const role='Snímek '+(i+1)
    progress(role+' / '+files.length)
    const raw=await describe(file,role,signal)
    first??=raw
    if(first.identity!==raw.identity)mismatch||=role+' má jiný snímač, ISO, výřez nebo kalibraci'
    if(first.exposure!==raw.exposure)timeMismatch||=role+' má jinou expozici'
    largest=Math.max(largest,file.size)
    total+=file.size
  }
  let calibration=''
  for(const [key,file] of masters){
    if(!file)continue
    try{
      if(file.size>72*MiB)throw Error(key+' přesahuje 72 MiB')
      const raw=await describe(file,key,signal)
      if(first.identity!==raw.identity)calibration||=key+' má odlišnou kalibraci nebo snímač'
      if(key==='dark'&&(raw.exposure!==first.exposure||timeMismatch))calibration||='Dark vyžaduje stejnou expozici jako všechny snímky'
    }catch(e){signal.throwIfAborted();calibration||=e.message}
  }
  const {w,h,sourceWidth,sourceHeight,left,top,bayer,exposure,iso,bits,tiled,black,white}=first
  const size=largest>72*MiB?'limit 72 MiB na DNG':''
  const pattern=bayer==='RGGB'?'':'vyžaduje RGGB'
  const sid=files.length!==1?'vyber jeden snímek':size||pattern
  const brve=mismatch||timeMismatch||pattern||
    (new Set(files.map(f=>f.name)).size!==files.length?'opakovaný název souboru':'')
  const line=(name,reason)=>name+' · '+(reason||'vstup vyhovuje')
  return [
    files.length+'× DNG · první snímek · '+sourceWidth+' × '+sourceHeight+' px · '+bits+' bitů · '+bayer+' · bez komprese · '+(tiled?'dlaždice':'proužky'),
    'Aktivní oblast '+w+' × '+h+' px od ['+left+', '+top+'] · ISO '+iso+' · '+exposure+' s · černá '+black+' · bílá '+white,
    line('Astro Bayer',mismatch||calibration||size||(files.length>64?'nejvýše 64 snímků':'')),
    line('SID Sony s původními vahami',sid),
    line('SID pro vlastní ONNX',sid||(w%32||h%32?'strany musí být dělitelné 32':'')),
    line('BRVE LLRVD',brve||(files.length!==3?'vyber tři snímky':total>128*MiB?'celkem nejvýše 128 MiB':'')),
    line('BRVE video',brve||(largest>42*MiB?'limit 42 MiB na DNG':w%4||h%4?'strany musí být dělitelné čtyřmi':'')),
    'Ověřena struktura a metadata. Obsah pixelů, váhy, nastavení exportu a výkon se netestují.'
  ]
}
