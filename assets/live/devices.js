// The choice belongs to the active tab. Never store camera IDs or labels.
export function direction(label='') {
  if(/\b(back|rear|environment|zadni|ruckseite|trasera|arriere|posteriore)\b/i.test(label.normalize('NFD').replace(/[\u0300-\u036f]/g,'')))return 'environment'
  if(/\b(front|frontale|user|selfie|predni|avant|delantera)\b/i.test(label.normalize('NFD').replace(/[\u0300-\u036f]/g,'')))return 'user'
}
// An already opened camera must not wait indefinitely for lens labels.
export async function cameras(devices,signal) {
  let timer,finish
  const stop=()=>finish([])
  if(signal?.aborted)return []
  try {
    const limit=new Promise(resolve=>{
      finish=resolve
      timer=setTimeout(stop,1500)
      signal?.addEventListener('abort',stop,{once:true})
    })
    const list=await Promise.race([devices.enumerateDevices(),limit])
    return list.filter(d=>d.kind==='videoinput'&&d.deviceId)
  } catch {return []}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',stop)}
}
export async function connect(devices,wanted,id,current,show,rate=24,signal,preferred) {
  const close=stream=>stream?.getTracks().forEach(t=>t.stop())
  const hint=rate===0?{}:{frameRate:{ideal:[5,10,15,24,30,60].includes(rate)?rate:24}}
  const byId=value=>({deviceId:{exact:value},...hint})
  const attempts=id?[byId(id)]:[
    {facingMode:{exact:wanted},width:{ideal:1280},height:{ideal:720},...hint},
    {facingMode:{ideal:wanted},...hint},true
  ]
  // An unambiguous lens from this tab is a hint, never a persistent lock.
  // A stale device ID must still allow normal facingMode negotiation.
  if(!id&&preferred)attempts.unshift(byId(preferred))
  let last,switched=false
  for(let i=0;i<attempts.length;i++) {
    const video=attempts[i]
    if(signal?.aborted||!current())return
    let stream
    try {
      stream=await devices.getUserMedia({video,audio:false})
      if(signal?.aborted||!current()){close(stream);return}
      const track=stream.getVideoTracks()[0]
      if(!track||track.readyState==='ended')throw new DOMException('No video','NotReadableError')
      const list=await cameras(devices,signal)
      if(signal?.aborted||!current()){close(stream);return}
      // A lens can disappear while the browser is enumerating cameras.
      if(track.readyState==='ended')throw new DOMException('Camera disconnected','NotReadableError')
      const info=track.getSettings?.()||{}
      const selected=info.deviceId||list.find(d=>d.label&&d.label===track.label)?.deviceId||video.deviceId?.exact
      show(list,selected)
      const actual=['environment','user'].includes(info.facingMode)?info.facingMode:
        direction(track.label)||direction(list.find(d=>d.deviceId===selected)?.label)
      if(video.deviceId&&info.deviceId&&info.deviceId!==video.deviceId.exact)throw new DOMException('Device mismatch','OverconstrainedError')
      if(!id&&preferred&&i===0&&actual!==wanted){
        close(stream)
        continue
      }
      if(!id&&!switched&&actual!==wanted) {
        const choices=list.filter(d=>d.deviceId!==selected&&direction(d.label)===wanted)
        if(choices.length) {
          // Many phones cannot open two cameras concurrently. The final
          // fallback is the working device, with its real direction displayed.
          close(stream)
          switched=true
          attempts.splice(i+1,attempts.length,...choices.slice(0,3).map(d=>byId(d.deviceId)),selected?byId(selected):true)
          continue
        }
        if(actual&&video.facingMode?.exact) {
          close(stream)
          continue
        }
      }
      return {stream,track,actual,selected}
    } catch(e) {
      close(stream)
      last=e
      if(!['OverconstrainedError','NotReadableError','NotFoundError','AbortError','TypeError','ConstraintNotSatisfiedError'].includes(e.name))throw e
      if(e.name==='NotReadableError'||e.name==='AbortError')await new Promise(r=>setTimeout(r,240))
    }
  }
  throw last
}
