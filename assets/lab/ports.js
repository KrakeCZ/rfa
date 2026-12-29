const el=id=>document.getElementById(id)
export function ports(signal,status){
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    const worker=new Worker('./assets/rt/ports.js?v=video94',{type:'module'})
    const stop=()=>finish(signal.reason)
    const watchdog=()=>setTimeout(()=>finish(Error('Výpočet dvě minuty neohlásil pokrok.')),120000)
    let timer=watchdog()
    function finish(error,outputs){
      clearTimeout(timer)
      worker.terminate()
      signal.removeEventListener('abort',stop)
      if(error){showPorts();reject(error)}
      else resolve(outputs)
    }
    signal.addEventListener('abort',stop,{once:true})
    worker.onerror=()=>finish(Error('Nelze spustit adaptér.'))
    worker.onmessage=({data})=>{
      if(data.progress){
        clearTimeout(timer)
        timer=watchdog()
        if(data.fraction!=null)return status(data.progress,data.fraction)
        el('portResults').textContent=(data.family?.toUpperCase()||'SID Sony')+' · dlaždice '+data.progress
        return
      }
      finish(data.error&&Error(data.error),data.outputs)
    }
    const video=el('sequenceOutput').value==='video'?{
      count:Number(el('windowFrames').value),limit:Number(el('sequenceLimit').value),fps:el('rawFps').valueAsNumber
    }:null
    worker.postMessage({video,family:el('sequenceMode').value,sid:el('sidMode').checked,ratio:el('sidRatio').valueAsNumber,simd:el('sidSIMD').checked,file:el('portModel').files[0],manifest:el('portManifest').files[0],inputs:[...el('portFiles').files]})
  })
}
export function showPorts(outputs=[]){
  const list=el('portResults')
  for(const a of list.querySelectorAll('a'))URL.revokeObjectURL(a.href)
  list.replaceChildren()
  outputs.forEach(({name,blob,shape,backend,raw,png,clipped,previewFailed},i)=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download=backend?name+'.f32':(i+1)+'-'+name.replace(/[^a-zA-Z0-9_-]/g,'_')+'.f32'
    a.textContent=(backend?backend+' · ':'')+'Uložit '+name+' · '+(shape.join(' × ')||'skalár')
    list.append(a)
    if(png){
      const save=document.createElement('a'),img=document.createElement('img')
      save.href=URL.createObjectURL(png)
      save.download=a.download.replace(/\.f32$/,raw?'-preview.png':'.png')
      save.textContent=(raw?'Orientační PNG bez kalibrace barev · ':'Uložit PNG · ')+shape[2]+' × '+shape[1]+' px'
      img.src=save.href
      img.alt='Výstup modelu '+name
      list.append(save,img)
      if(clipped)list.append('PNG ořízlo '+clipped+' hodnot mimo rozsah 0–1. Soubor .f32 je zachovává.')
    }else if(previewFailed)list.append('PNG nelze vytvořit. Výstup .f32 je k dispozici.')
  })
}
