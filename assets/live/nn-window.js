import {nnStatus,nnReasons,nnError} from './nn-support.js?v=auto1'

// Only the two native, fixed graphs can ask for a page context. The worker
// verifies weights and retains capture, preprocessing and postprocessing.
export function computeWorker(url,accelerator,kind){
  const worker=new Worker(url)
  if(accelerator!=='webnn'||!['fast','zero'].includes(kind))return worker
  let closed=false,port,run
  const client={
    postMessage(msg,transfer){
      if(msg.type==='init')msg={...msg,options:{...msg.options,pageNN:nnStatus()}}
      worker.postMessage(msg,transfer)
    },
    terminate(){
      closed=true
      worker.terminate()
      port?.close()
      run?.close()
    }
  }
  worker.onerror=e=>client.onerror?.(e)
  worker.onmessageerror=e=>client.onmessageerror?.(e)
  worker.onmessage=async e=>{
    if(closed)return
    if(e.data.type!=='nnWindow')return client.onmessage?.(e)
    if(port)return
    port=e.data.port
    const status=nnStatus()
    if(status!=='available'){
      const key=status==='absent'&&e.data.status==='partial'?'partial':status
      return port.postMessage({error:nnReasons[key]})
    }
    try{
      const {nnEngine}=await import('./webnn.js?v=auto1')
      if(closed)return
      run=await nnEngine(e.data.weights,()=>port.postMessage({lost:true}),e.data.target,e.data.power)
      if(closed)return run.close()
      port.onmessage=async({data:{pixels,w,h,edge}})=>{
        try{
          const result=await run(pixels,w,h,edge)
          if(!closed)port.postMessage(result,[result.pixels.buffer])
        }catch(err){if(!closed)port.postMessage({error:nnError(err,'compute')})}
      }
      port.postMessage({ready:true})
    }catch(err){if(!closed)port.postMessage({error:nnError(err,'context')})}
  }
  return client
}

// One request in flight. A lost context also rejects a pending read.
export async function windowEngine(weights,onLost,target,power){
  const {port1,port2}=new MessageChannel()
  let pending,lost=false
  port1.onmessage=({data})=>{
    if(data.lost){lost=true;onLost?.()}
    if(!pending)return
    const {resolve,reject}=pending
    pending=null
    if(lost||data.error)reject(Error(lost?nnReasons.lost:data.error))
    else resolve(data)
  }
  const receive=()=>new Promise((resolve,reject)=>{pending={resolve,reject}})
  const init=receive()
  postMessage({type:'nnWindow',status:nnStatus(),target,power,weights,port:port2},[port2])
  await init
  const run=async(pixels,w,h,edge)=>{
    if(lost)throw Error(nnReasons.lost)
    port1.postMessage({pixels,w,h,edge},[pixels.buffer])
    return receive()
  }
  return run
}
