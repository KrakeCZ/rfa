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
// deviceType is used by Chromium builds. New implementations can ignore
// that hint. Only report the devices supplied by a compiled graph.
export function graphDevices(graph){
  try{
    const names=graph.devices
    if(Array.isArray(names)&&names.length&&names.every(d=>['cpu','gpu','npu'].includes(d)))
      return [...new Set(names)]
  }catch{}
  return []
}
export async function openNN(target='auto',power){
  const status=nnStatus()
  if(status!=='available')throw Error(nnReasons[status])
  const routes=target==='auto'?['npu','gpu','default']:[target]
  for(const route of routes){
    const options={accelerated:route!=='cpu'}
    if(['low-power','high-performance'].includes(power))options.powerPreference=power
    if(route!=='default')options.deviceType=route
    let context
    try{context=await navigator.ml.createContext(options)}
    catch(e){
      if(route!==routes.at(-1)&&['NotSupportedError','TypeError','OperationError'].includes(e.name))continue
      throw Error(nnError(e,'context'))
    }
    if(context.accelerated===false&&route!=='cpu'){
      context.destroy?.()
      if(route!==routes.at(-1))continue
      throw Error(nnReasons.unconfirmed)
    }
    return {context,route}
  }
}

// Run a real 1×1 convolution and verify readback. A context alone does
// not mean that a model can be compiled or that an accelerator was used.
async function testRoute(route,info,signal){
  let ctx,stage='context'
  const close=()=>ctx?.destroy?.()
  try{
    ctx=(await openNN(route)).context
    if(signal.aborted)return
    signal.addEventListener('abort',close,{once:true})
    if(!info.route){
      info.route=route
      info.lossEvent=!!ctx.lost?.then
      try{
        const limits=ctx.opSupportLimits?.()
        if(['nhwc','nchw'].includes(limits?.preferredInputLayout))info.layout=limits.preferredInputLayout
        if(Number.isSafeInteger(limits?.maxTensorByteLength))info.maxBytes=limits.maxTensorByteLength
      }catch{}
    }
    stage='graph'
    const b=new MLGraphBuilder(ctx),desc={dataType:'float32',shape:[1,1,1,1]}
    const y=b.conv2d(b.input('x',desc),b.constant(desc,Float32Array.of(2)),{inputLayout:'nhwc',filterLayout:'ohwi'})
    const graph=await b.build({y})
    stage='tensor'
    const x=await ctx.createTensor({...desc,writable:true})
    const output=await ctx.createTensor({...desc,readable:true})
    stage='compute'
    ctx.writeTensor(x,Float32Array.of(3))
    ctx.dispatch(graph,{x},{y:output})
    const value=new Float32Array(await ctx.readTensor(output))
    if(value.length!==1||value[0]!==6)throw Error()
    return {route,devices:graphDevices(graph)}
  }catch(e){return {route,error:nnError(e,stage)}}
  finally{
    signal.removeEventListener('abort',close)
    close()
  }
}
export async function inspectNN(signal=new AbortController().signal){
  const status=nnStatus()
  if(status!=='available')return {status}
  const info={status,checks:[]}
  for(const route of ['npu','gpu','cpu']){
    signal.throwIfAborted()
    const result=await testRoute(route,info,signal)
    signal.throwIfAborted()
    info.checks.push(result)
    if(result.error===nnReasons.denied)break
  }
  if(!info.route)Object.assign(info,{status:'failed',reason:info.checks[0].error})
  return info
}
