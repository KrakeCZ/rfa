import {openNN,nnError,nnReasons,graphDevices} from './nn-support.js?v=auto1'
// Fixed NHWC graphs. Only called with verified Zero-DCE weights or no weights.
// deviceType is a preference. The browser may choose a different device.
export async function nnEngine(weights,onLost,target='auto',power){
  let active,closed=false
  async function create(route){
    let engine
    engine=await createEngine(weights,()=>{
      if(engine&&active===engine&&!closed)onLost?.()
    },route,power)
    if(closed){engine.close();throw Error(nnReasons.lost)}
    return engine
  }
  active=await create(target)
  // Probe at most once. Some browsers accept an NPU request and compile
  // on CPU. Keep that working graph if the GPU alternative fails.
  let negotiate=target==='auto'&&active.route==='npu'
  const run=async(pixels,w,h,edge)=>{
    if(closed)throw Error(nnReasons.lost)
    if(negotiate){
      negotiate=false
      let cpu=false
      try{
        cpu=(await active.prepare(w,h,edge)).join()==='cpu'
        if(!cpu)return active(pixels,w,h,edge)
      }catch(e){
        if(![nnReasons.graph,nnReasons.tensor].includes(e.message))throw e
        active.close()
      }
      if(closed)throw Error(nnReasons.lost)
      let next
      try{
        next=await create('gpu')
        const devices=await next.prepare(w,h,edge)
        if(closed)throw Error(nnReasons.lost)
        if(!cpu||devices.some(d=>d==='gpu'||d==='npu')){
          active.close()
          active=next
        }else next.close()
      }catch(e){
        next?.close()
        if(!cpu||closed||e.message===nnReasons.denied)throw e
      }
    }
    return active(pixels,w,h,edge)
  }
  run.close=()=>{closed=true;active.close()}
  return run
}
async function createEngine(weights,onLost,target,power) {
  const {context:ctx,route}=await openNN(target,power)
  let closed=false,lost=false,stage
  ctx.lost?.then(()=>{
    if(closed)return
    lost=true
    onLost?.()
  })
  const desc=shape=>({dataType:'float32',shape})
  let graph,input,output,key
  async function prepare(w,h,nw,nh) {
    key=null
    for(const obj of [graph,input,output])obj?.destroy?.()
    stage='graph'
    const b=new MLGraphBuilder(ctx)
    const constant=(shape,data)=>b.constant(desc(shape),data)
    const frame=desc([1,h,w,3])
    const rgb=b.input('rgb',frame)
    let y
    if(!weights) {
      const matrix=Float32Array.from({length:9},(_,i)=>
        1.5*((i%3===Math.floor(i/3)?1.3:0)-.3*[.213,.715,.072][i%3]))
      y=b.conv2d(rgb,constant([3,1,1,3],matrix),{inputLayout:'nhwc',filterLayout:'ohwi',
        bias:constant([3],new Float32Array(3).fill(-23.75/255))})
    } else {
      const bank=[13624,17272,54328,91384,128440,202360,276280]
      const bias=[13304,332008,332568,333128,333688,334248,334556]
      const activations=[b.input('small',desc([1,nh,nw,3]))]
      for(let i=0;i<7;i++) {
        const c=i===0?3:i<4?32:64,m=i===6?24:32
        const src=i<4?activations[i]:b.concat([activations[7-i],activations[i]],3)
        const z=b.conv2d(src,constant([m,3,3,c],new Float32Array(weights,bank[i],9*c*m)),{
          inputLayout:'nhwc',filterLayout:'ohwi',padding:[1,1,1,1],
          bias:constant([m],new Float32Array(weights,bias[i],m))})
        activations.push(i===6?b.tanh(z):b.relu(z))
      }
      let curves=activations[7]
      if(w!==nw||h!==nh)curves=b.resample2d(curves,{axes:[1,2],sizes:[h,w],mode:'linear'})
      y=rgb
      for(const r of b.split(curves,8,{axis:3}))y=b.add(y,b.mul(r,b.sub(b.mul(y,y),y)))
    }
    graph=await b.build({result:y})
    stage='tensor'
    input=await ctx.createTensor({...frame,writable:true})
    output=await ctx.createTensor({...frame,readable:true})
    if(weights)small=await ctx.createTensor({...desc([1,nh,nw,3]),writable:true})
    key=[w,h,nw,nh].join()
  }
  let small,rgb,reduced,reducedHeight,reducedWidth,devices
  async function ensure(w,h,edge){
    const ratio=weights?edge/Math.max(w,h):1
    const nw=Math.max(1,Math.round(w*ratio)),nh=Math.max(1,Math.round(h*ratio))
    if(key!==[w,h,nw,nh].join()) {
      small?.destroy()
      rgb=new Float32Array(w*h*3)
      reduced=nw===w&&nh===h?rgb:new Float32Array(nw*nh*3)
      await prepare(w,h,nw,nh)
      reducedHeight=nh
      reducedWidth=nw
      devices=graphDevices(graph)
    }
  }
  async function frame(pixels,w,h,edge){
    await ensure(w,h,edge)
    const nh=reducedHeight,nw=reducedWidth
    stage='compute'
    for(let i=0,j=0;i<pixels.length;i+=4)for(let k=0;k<3;k++)rgb[j++]=pixels[i+k]/255
    ctx.writeTensor(input,rgb)
    const feeds={rgb:input}
    if(weights) {
      const data=reduced
      if(data!==rgb)for(let y=0;y<nh;y++)for(let x=0;x<nw;x++) {
        const l=Math.floor(x*w/nw),r=Math.max(l+1,Math.floor((x+1)*w/nw))
        const t=Math.floor(y*h/nh),d=Math.max(t+1,Math.floor((y+1)*h/nh))
        for(let c=0;c<3;c++) {
          let sum=0
          for(let j=t;j<d;j++)for(let i=l;i<r;i++)sum+=pixels[4*(j*w+i)+c]
          data[3*(y*nw+x)+c]=Math.round(sum/((r-l)*(d-t)))/255
        }
      }
      ctx.writeTensor(small,data)
      feeds.small=small
    }
    ctx.dispatch(graph,feeds,{result:output})
    const values=new Float32Array(await ctx.readTensor(output))
    if(values.length!==rgb.length)throw Error('Chyba výstupu WebNN.')
    for(let i=0,j=0;i<pixels.length;i+=4)for(let k=0;k<3;k++){
      const v=values[j++]
      if(!Number.isFinite(v))throw Error('Neplatný výstup WebNN.')
      pixels[i+k]=255*v
    }
    return {pixels,w,h,devices,route}
  }
  const run=async(...args)=>{
    if(lost||closed)throw Error(nnReasons.lost)
    try{
      const out=await frame(...args)
      if(lost||closed)throw Error(nnReasons.lost)
      return out
    }catch(e){throw Error(lost?nnReasons.lost:nnError(e,stage||'compute'))}
  }
  run.prepare=async(w,h,edge)=>{
    try{
      await ensure(w,h,edge)
      return devices
    }catch(e){throw Error(lost?nnReasons.lost:nnError(e,stage||'graph'))}
  }
  run.route=route
  run.close=()=>{
    if(closed)return
    closed=true
    ctx.destroy?.()
  }
  return run
}
