import {reserveVideo} from './video-store.js?v=seq104'
import {policy} from './policy.js?v=auto1'
const el=id=>document.getElementById(id)
const approved=new WeakMap()
export async function ports(signal,status,diagnostic=false){
  const gpu=!el('gpuRow').hidden&&el('portGPU').checked&&!!el('portModel').files.length
  const color=!el('colorRow').hidden&&el('portColor').checked
  const video=el('sequenceOutput').value==='video'?{
    threads:policy().threads,disk:el('sequenceDisk').checked,count:Number(el('windowFrames').value),limit:Number(el('sequenceLimit').value),fps:el('rawFps').valueAsNumber
  }:null
  const mode=gpu&&el('sequenceMode').value==='brve'?el('portDecoder').value:'base'
  const strict=gpu&&el('sequenceMode').value==='brve'&&el('portVerify').checked
  const testOnly=['deep','full','local','sparse','independent'].includes(mode)
  const fusion=mode==='fusion'
  const decoder=testOnly||fusion?mode:strict?mode+'-checked':mode==='last'
  const job={video,color,decoder,family:el('sequenceMode').value,sid:el('sidMode').checked,ratio:el('sidRatio').valueAsNumber,
    simd:el('sidSIMD').checked,file:el('portModel').files[0],manifest:el('portManifest').files[0],inputs:[...el('portFiles').files]}
  const key=[job.family,job.sid,mode,job.family==='fastllve'?(video?.count||job.inputs.length||3):0].join('/')
  if(diagnostic==='clip'){
    if(job.family!=='brve'||!video||!job.file||job.manifest)throw Error('Pro test vyber původní váhy BRVE bez JSON a souvislé video.')
    const count=Number(el('clipFrames').value)
    const [q]=await execute(signal,status,{...job,diagnostic:'clip',gpu:false,clipCount:count})
    return [{compute:'BRVE · '+q.source+' · '+q.count+' snímků · '+(q.ms/1000).toFixed(2)+' s · '+
      (1000*q.count/q.ms).toFixed(3)+' snímku/s · CPU/WASM · 128 × 128 · pouze měření'}]
  }
  if(diagnostic){
    if(!gpu||!navigator.gpu)throw Error('Vyber váhy a dostupné WebGPU.')
    approved.delete(job.file)
    status(fusion?'BRVE · porovnávám pět vzorků…':mode==='independent'?'BRVE · tři syntetické vstupy bez oprav…':'Diagnostika · porovnávám jednu syntetickou dlaždici s CPU…')
    const [{quality:q}]=await execute(signal,status,{...job,gpu:true,diagnostic:true})
    if(mode==='sparse'){
      if(![1,2].includes(q.cpuRuns)||q.checked!==1||q.total!==65536||q.layers!==120||!Number.isFinite(q.maxError)||
         !Number.isSafeInteger(q.patchBytes)||q.patchBytes<=0||q.patchBytes>33554432)
        throw Error('Neúplný test 120 aktivací BRVE.')
      const info='BRVE · 120 aktivací · počet běhů CPU '+q.cpuRuns+' · data oprav '+(q.patchBytes/1048576).toFixed(2)+
        ' MiB · maximum RAW '+q.maxError.toPrecision(3)+' · nad 1/255: '+q.over+' / '+q.total+' · pouze test'
      if(q.over!==0||q.maxError>1/255)throw Error(info)
      return [{compute:info}]
    }
    if(mode==='independent'){
      if(q.checked!==3||q.total!==196608||!Number.isFinite(q.maxError)||q.samples?.length!==3)
        throw Error('Neúplný test BRVE.')
      const detail=q.samples.map(s=>s.name+' '+s.maxError.toPrecision(3)).join(' · ')
      const summary='BRVE bez oprav · maxima '+detail+' · nad 1/255: '+q.over+' / '+q.total+' · pouze test'
      if(q.over||q.maxError>1/255)throw Error(summary)
      return [{compute:summary}]
    }
    if(fusion&&(q.checked!==5||!Number.isFinite(q.maxError)||q.maxError>1/255))
      throw Error('BRVE · pět vzorků neprošlo kontrolou přesnosti.')
    if(mode==='local'&&(q.checked!==1||q.gpuChecks!==12||!Number.isFinite(q.maxError)||q.maxError>1/255||
      ![q.whole,q.patched,q.savedBytes].every(v=>Number.isSafeInteger(v)&&v>=0)))
      throw Error('BRVE · cílená kontrola je neúplná nebo překročila 1/255.')
    const detail=mode==='local'?' · cíleně opravené hodnoty '+q.patched+' · celé tenzory '+q.whole+
      ' · vynechané kopie na GPU '+(q.savedBytes/1048576).toFixed(2)+' MiB · reference CPU':
      mode==='full'?' · opravené tenzory '+q.corrected+
      (q.signChanges!=null?' · změny znaménka na sledovaných pozicích '+q.signChanges:'')+
      (q.firstSignStage?' · první změna v části '+q.firstSignStage:''):''
    if(q.replaced)throw Error('Odchylka překročila 1/255. Pro export použij CPU.'+detail)
    if(!testOnly)approved.set(job.file,key)
    return [{compute:(fusion?'BRVE · 5 vzorků v toleranci 1/255':'Diagnostika · syntetická dlaždice v toleranci 1/255')+
      (q.checked?' · odchylka '+q.maxError.toPrecision(3):'')+
      detail+(testOnly?' · pouze test':' · WebGPU připraveno')}]
  }
  if(gpu&&testOnly)throw Error('Tento graf je pouze pro diagnostiku. Vyber režim bez označení „pouze test“.')
  const enabled=gpu&&navigator.gpu&&approved.get(job.file)===key
  if(gpu&&!enabled)throw Error('Nejdřív spusť samostatný test WebGPU nebo vypni WebGPU pro výpočet na CPU.')
  const outputs=await attempt(signal,status,{...job,gpu:!!enabled,decoder:fusion?'fusion':mode==='last'})
  if(outputs[0].quality?.fallback){
    approved.delete(job.file)
    outputs[0].compute='WebGPU → CPU · pokračování od chybné dlaždice'
  }else outputs[0].compute=!enabled?'ONNX CPU':job.family==='brve'?
    'WebGPU + CPU · rekonstrukce na GPU'+(fusion?' · po spojení snímků':mode==='last'?' · poslední blok dekodéru':''):'WebGPU'
  return outputs
}
async function attempt(signal,status,job){
  const disk=!job.video&&!job.manifest&&!el('floatDisk').parentElement.hidden&&el('floatDisk').checked
  const lease=job.video?.disk||disk?await reserveVideo():null
  try{
    const outputs=await execute(signal,status,disk?{...job,floatHandle:lease.handle}:lease?{...job,video:{...job.video,handle:lease.handle}}:job)
    if(disk&&!outputs[0].disk)throw Error('Adaptér nepodporuje zápis .f32 na disk.')
    if(lease)outputs[0].dispose=lease.dispose
    return outputs
  }catch(error){
    await lease?.dispose()
    throw error
  }
}
function execute(signal,status,job){
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    const worker=new Worker('./assets/rt/ports.js?v=stream156',{type:'module'})
    const stop=()=>finish(signal.reason)
    const fail=message=>finish(Error(message))
    const vsr=job.family==='realbasicvsr'&&!job.diagnostic
    const direct=job.diagnostic&&['independent','local','sparse'].includes(job.decoder)
    const watchdog=()=>setTimeout(()=>fail(direct?'BRVE pět minut neohlásil pokrok.':vsr?'RealBasicVSR pět minut neohlásil pokrok. Zkus menší model.':'Výpočet dvě minuty neohlásil pokrok.'),vsr||direct?300000:120000)
    let timer=watchdog()
    function finish(error,outputs){
      clearTimeout(timer)
      worker.terminate()
      signal.removeEventListener('abort',stop)
      if(error){if(!job.diagnostic)showPorts();reject(error)}
      else resolve(outputs)
    }
    signal.addEventListener('abort',stop,{once:true})
    worker.onerror=()=>fail('Nelze spustit adaptér.')
    worker.onmessage=({data})=>{
      if(data.progress){
        clearTimeout(timer)
        timer=watchdog()
        if(job.diagnostic)return status('Diagnostika · '+data.progress)
        if(data.fraction!=null)return status(data.progress,data.fraction)
        el('portResults').textContent=(data.family?.toUpperCase()||'SID Sony')+' · dlaždice '+data.progress
        return
      }
      if(data.retryCPU)return fail(data.error)
      finish(data.error&&Error(data.error),data.outputs)
    }
    try{worker.postMessage(job)}catch(error){finish(error)}
  })
}
let releaseFloat
export function showPorts(outputs=[]){
  releaseFloat?.()
  releaseFloat=outputs[0]?.disk?outputs[0].dispose:null
  const list=el('portResults')
  for(const a of list.querySelectorAll('a'))URL.revokeObjectURL(a.href)
  list.replaceChildren()
  outputs.forEach(({name,blob,shape,backend,raw,calibrated,png,clipped,previewFailed},i)=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download=backend?name+'.f32':(i+1)+'-'+name.replace(/[^a-zA-Z0-9_-]/g,'_')+'.f32'
    a.textContent=(backend?backend+' · ':'')+'Uložit '+name+' · '+(shape.join(' × ')||'skalár')
    list.append(a)
    if(outputs[i].disk)list.append('Dočasný soubor · '+(blob.size/1048576).toFixed(1)+' MiB · ulož před změnou vstupů.')
    if(png){
      const save=document.createElement('a'),img=document.createElement('img')
      save.href=URL.createObjectURL(png)
      save.download=a.download.replace(/\.f32$/,raw?'-preview.png':'.png')
      save.textContent=(calibrated?'PNG · profil DNG · ':raw?'Orientační PNG bez kalibrace barev · ':'Uložit PNG · ')+shape[2]+' × '+shape[1]+' px'
      img.src=save.href
      img.alt='Výstup modelu '+name
      list.append(save,img)
      if(clipped)list.append('PNG ořízlo '+clipped+' hodnot mimo rozsah 0–1. Soubor .f32 je zachovává.')
    }else if(previewFailed)list.append('PNG nelze vytvořit. Výstup .f32 je k dispozici.')
  })
}
