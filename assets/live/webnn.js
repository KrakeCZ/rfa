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
  let small,pack,devices
  async function ensure(w,h,edge){
    const ratio=weights?edge/Math.max(w,h):1
    const nw=Math.max(1,Math.round(w*ratio)),nh=Math.max(1,Math.round(h*ratio))
    if(key!==[w,h,nw,nh].join()) {
      small?.destroy()
      pack=rgbInputs(w,h,nw,nh)
      await prepare(w,h,nw,nh)
      devices=graphDevices(graph)
    }
  }
  async function frame(pixels,w,h,edge){
    await ensure(w,h,edge)
    stage='compute'
    const start=performance.now()
    pack.fill(pixels)
    const packed=performance.now()
    ctx.writeTensor(input,pack.rgb)
    const feeds={rgb:input}
    if(weights) {
      ctx.writeTensor(small,pack.reduced)
      feeds.small=small
    }
    const written=performance.now()
    ctx.dispatch(graph,feeds,{result:output})
    const values=new Float32Array(await ctx.readTensor(output))
    const read=performance.now()
    if(values.length!==pack.rgb.length)throw Error('Chyba výstupu WebNN.')
    for(let i=0,j=0;i<pixels.length;i+=4)for(let k=0;k<3;k++){
      const v=values[j++]
      if(!Number.isFinite(v))throw Error('Neplatný výstup WebNN.')
      pixels[i+k]=255*v
    }
    return {pixels,w,h,devices,route,nnTiming:{packMs:packed-start,writeMs:written-packed,
      dispatchReadMs:read-written,unpackMs:performance.now()-read}}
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

// Keep the original byte rounding before normalization. Precompute area
// boundaries once per graph, including nearest samples on upscaled axes.
const unit=Float32Array.from({length:256},(_,i)=>i/255)
export function rgbInputs(w,h,nw,nh){
  const rgb=new Float32Array(w*h*3)
  const reduced=nw===w&&nh===h?rgb:new Float32Array(nw*nh*3)
  const bounds=(n,m)=>Uint32Array.from({length:m+1},(_,i)=>Math.floor(i*n/m))
  const xs=bounds(w,nw),ys=bounds(h,nh)
  function fill(pixels){
    for(let i=0,j=0;i<pixels.length;i+=4){
      rgb[j++]=unit[pixels[i]]
      rgb[j++]=unit[pixels[i+1]]
      rgb[j++]=unit[pixels[i+2]]
    }
    if(reduced===rgb)return
    let out=0
    for(let y=0;y<nh;y++){
      const top=ys[y],bottom=Math.max(top+1,ys[y+1])
      for(let x=0;x<nw;x++){
        const left=xs[x],right=Math.max(left+1,xs[x+1])
        const count=(right-left)*(bottom-top)
        let r=0,g=0,b=0
        for(let j=top;j<bottom;j++){
          const end=4*(j*w+right)
          for(let i=4*(j*w+left);i<end;i+=4){
            r+=pixels[i];g+=pixels[i+1];b+=pixels[i+2]
          }
        }
        reduced[out++]=unit[Math.round(r/count)]
        reduced[out++]=unit[Math.round(g/count)]
        reduced[out++]=unit[Math.round(b/count)]
      }
    }
  }
  return {rgb,reduced,fill}
}
