// Only fixed strings and coarse capabilities may enter the UI or a report.
export const nnReasons={
  insecure:'WebNN vyžaduje HTTPS nebo localhost.',
  denied:'Prohlížeč zamítl přístup k WebNN.',
  absent:'WebNN chybí na stránce i ve výpočetním vlákně.',
  worker:'Tento model potřebuje WebNN ve výpočetním vlákně.',
  partial:'Prohlížeči chybí část rozhraní WebNN.',
  context:'Prohlížeč nevytvořil kontext WebNN.',
  graph:'WebNN nesestavilo graf pro tento model a rozměry.',
  tensor:'WebNN nevytvořilo potřebné tenzory.',
  lost:'Prohlížeč oznámil ztrátu kontextu WebNN.',
  compute:'WebNN nedokončilo výpočet snímku.',
  unconfirmed:'Modul nepotvrdil akceleraci.'
}
export function nnStatus(){
  if(globalThis.isSecureContext===false)return 'insecure'
  try{
    if(!globalThis.navigator?.ml?.createContext)return 'absent'
    return typeof globalThis.MLGraphBuilder==='function'?'available':'partial'
  }catch{return 'denied'}
}
export function nnError(e,stage){
  if(Object.values(nnReasons).includes(e?.message))return e.message
  return nnReasons[['SecurityError','NotAllowedError'].includes(e?.name)?'denied':stage]
}
export async function openNN(){
  const status=nnStatus()
  if(status!=='available')throw Error(nnReasons[status])
  // Current WebNN uses accelerated. Older engines may reject an explicit NPU.
  let context,route='preferred'
  try{
    context=await navigator.ml.createContext({accelerated:true,deviceType:'npu'})
  }catch(e){
    if(!['NotSupportedError','TypeError'].includes(e.name))throw Error(nnError(e,'context'))
    route='default'
    try{context=await navigator.ml.createContext({accelerated:true})}
    catch(err){throw Error(nnError(err,'context'))}
  }
  if(context.accelerated===false){
    context.destroy?.()
    throw Error(nnReasons.unconfirmed)
  }
  return {context,route}
}
export async function inspectNN(){
  const status=nnStatus()
  if(status!=='available')return {status}
  let context
  try{
    const opened=await openNN()
    context=opened.context
    const info={status,route:opened.route,lossEvent:!!context.lost?.then}
    try{
      const limits=context.opSupportLimits?.()
      if(['nhwc','nchw'].includes(limits?.preferredInputLayout))info.layout=limits.preferredInputLayout
      if(Number.isSafeInteger(limits?.maxTensorByteLength))info.maxBytes=limits.maxTensorByteLength
    }catch{} // Older API. The actual model test remains authoritative.
    return info
  }catch(e){return {status:'failed',reason:nnError(e,'context')}}
  finally{context?.destroy?.()}
}
