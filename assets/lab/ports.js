const el=id=>document.getElementById(id)
export function ports(signal){
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    const worker=new Worker('./assets/rt/ports.js?v=frames',{type:'module'})
    const stop=()=>finish(signal.reason)
    const timer=setTimeout(()=>finish(Error('Výpočet překročil dvě minuty.')),120000)
    function finish(error,outputs){
      clearTimeout(timer)
      worker.terminate()
      signal.removeEventListener('abort',stop)
      if(error)reject(error)
      else resolve(outputs)
    }
    signal.addEventListener('abort',stop,{once:true})
    worker.onerror=()=>finish(Error('Nelze spustit adaptér.'))
    worker.onmessage=({data})=>finish(data.error&&Error(data.error),data.outputs)
    worker.postMessage({family:el('sequenceMode').value,sid:el('sidMode').checked,ratio:el('sidRatio').valueAsNumber,simd:el('sidSIMD').checked,file:el('portModel').files[0],manifest:el('portManifest').files[0],inputs:[...el('portFiles').files]})
  })
}
export function showPorts(outputs=[]){
  const list=el('portResults')
  for(const a of list.querySelectorAll('a'))URL.revokeObjectURL(a.href)
  list.replaceChildren()
  outputs.forEach(({name,blob,shape,backend},i)=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download=backend?name+'.f32':(i+1)+'-'+name.replace(/[^a-zA-Z0-9_-]/g,'_')+'.f32'
    a.textContent=(backend?backend+' · ':'')+'Uložit '+name+' · '+(shape.join(' × ')||'skalár')
    list.append(a)
  })
}
