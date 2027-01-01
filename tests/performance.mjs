import assert from 'node:assert/strict'
import {remember,saved,benchmark,eta,keepAwake,pattern,difference} from '../assets/lab/performance.js'
import {session} from '../assets/lab/session.js'

assert.equal(eta(1,.2),'')
assert.equal(eta(25,1),'')
assert.match(eta(5,.25),/15 s/)
assert.match(eta(60,.5),/1 min/)
assert.equal(difference(pattern(32,32),pattern(32,32)),0)
let time=0,closed=0
const config={w:4,h:4,kind:'fast'}
function engine({accelerator:id}){
  let n=0
  return {backend:id,close(){closed++},async process(input,w,h){
    n++
    time+=n===1?1000:({wasm:8,webgpu:4,webnn:1})[id]
    return {pixels:id==='webnn'?new Uint8ClampedArray(input.length).fill(200):input,w,h}
  }}
}
const ctrl=new AbortController()
const result=await benchmark(config,ctrl.signal,()=>{},engine,()=>time)
assert.equal(result.winner,'webgpu')
assert.equal(result.rows[1].ms,4)
assert.match(result.rows[2].error,/CPU/)
assert.equal(closed,3)
let runs=0
globalThis.Worker=class {
  postMessage(msg){
    runs++
    this.onmessage({data:msg.type==='init'?{backend:'LiteRT · CPU'}:{pixels:msg.rgba}})
  }
  terminate(){}
}
const strict=session({...config,accelerator:'webgpu',strict:true},ctrl.signal,()=>{})
await assert.rejects(strict.process(pattern(4,4),4,4),/Pouze CPU/)
assert.equal(runs,1)
const normal=session({...config,accelerator:'webgpu'},ctrl.signal,()=>{})
await normal.process(pattern(4,4),4,4)
assert.match(normal.backend,/záloha CPU/)
normal.close()
// Partial delegation can actually mean zero accelerated operations.
globalThis.Worker=class {
  postMessage(){this.onmessage({data:{backend:'LiteRT · WebNN požadováno / CPU',confirmed:false}})}
  terminate(){}
}
const uncertain=session({...config,accelerator:'webnn',strict:true},ctrl.signal,()=>{})
await assert.rejects(uncertain.process(pattern(4,4),4,4),/Nelze ověřit/)
let cpuAttempts=0
globalThis.Worker=class {
  postMessage(msg){
    if(msg.type==='init')cpuAttempts++
    this.onmessage({data:msg.type==='init'?{backend:'LiteRT · CPU'}:{error:'CPU failure'}})
  }
  terminate(){}
}
const failed=session({...config,accelerator:'webnn'},ctrl.signal,()=>{})
await assert.rejects(failed.process(pattern(4,4),4,4),/CPU failure/)
assert.equal(cpuAttempts,2)
const doc=Object.assign(new EventTarget(),{visibilityState:'visible'})
let grant,released=0
const stop=keepAwake(ctrl.signal,()=>{},doc,{request:()=>new Promise(r=>grant=r)})
ctrl.abort()
grant({async release(){released++}})
await new Promise(r=>setTimeout(r,0))
stop()
assert.equal(released,1)
console.log('Timing, accuracy, CPU fallback, cancellation and late wake lock OK')

// An acceleration error after the first tile retries that same tile on
// CPU. Later tiles must stay on CPU, without mutating the caller's choice.
const attempts=[]
globalThis.Worker=class {
  postMessage(msg,transfer){
    if(msg.type==='init'){
      this.device=msg.options.accelerator
      this.onmessage({data:{backend:this.device==='webgpu'?'WebGPU':'WASM SIMD'}})
      return
    }
    assert.equal(transfer.length,this.device==='wasm'?1:0)
    msg=structuredClone(msg,{transfer})
    const value=msg.rgba[0]
    attempts.push([this.device,value])
    this.onmessage({data:this.device==='webgpu'&&value===2?{error:'device lost'}:{pixels:msg.rgba}})
  }
  terminate(){}
}
const request={...config,accelerator:'webgpu',transferFrames:true}
const job=session(request,new AbortController().signal,()=>{})
for(const i of [1,2,3]){
  const frame=await job.process(new Uint8ClampedArray(64).fill(i),4,4)
  assert.equal(frame.pixels[0],i)
}
assert.deepEqual(attempts,[['webgpu',1],['webgpu',2],['wasm',2],['wasm',3]])
assert.equal(request.accelerator,'webgpu')
assert.match(job.backend,/záloha CPU místo WebGPU.*přerušil/)
job.close()
console.log('Mid-job fallback, tile order and backend label OK')

// A fallback keeps the original unmodified tile and a single policy per job.
for(const [gpu,failGpu,expected] of [
  [true,false,['webnn','webgpu','webgpu']],
  [true,true,['webnn','webgpu','wasm','wasm']],
  [false,false,['webnn','wasm','wasm']]
]){
  const log=[]
  globalThis.Worker=class {
    postMessage(msg,transfer){
      if(msg.type==='init'){
        this.device=msg.options.accelerator
        this.onmessage({data:{backend:{webnn:'WebNN',webgpu:'WebGPU',wasm:'CPU'}[this.device]}})
        return
      }
      const {rgba}=structuredClone(msg,{transfer})
      log.push(this.device)
      if(this.device==='webnn'||this.device==='webgpu'&&failGpu){
        rgba.fill(0)
        this.onmessage({data:{error:'private-driver-path'}})
      }else this.onmessage({data:{pixels:rgba}})
    }
    terminate(){}
  }
  const task=session({...config,accelerator:'webnn',policy:{gpu,threads:1},transferFrames:true},new AbortController().signal,()=>{})
  for(const i of [1,2])assert.equal((await task.process(new Uint8ClampedArray(64).fill(i),4,4)).pixels[0],i)
  assert.deepEqual(log,expected)
  assert.match(task.backend,gpu&&!failGpu?/záloha WebGPU místo WebNN/:/záloha CPU místo WebNN/)
  assert.doesNotMatch(task.backend,/private-driver-path/)
  task.close()
}
console.log('WebNN to WebGPU, double failure and direct CPU policy OK')

import {openNN,nnStatus,nnReasons} from '../assets/live/nn-support.js'
import {backendLabel,fallbackReason} from '../assets/lab/session.js'
assert.equal(backendLabel('webnn','WebGPU','WebNN · '+nnReasons.absent),
  'záloha WebGPU místo WebNN · WebNN chybí na stránce i ve výpočetním vlákně')
const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator')
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{}})
assert.equal(nnStatus(),'absent')
const opts=[]
navigator.ml={async createContext(options){
  opts.push(options)
  if(options.deviceType)throw new DOMException('legacy','NotSupportedError')
  return {accelerated:true}
}}
assert.equal(nnStatus(),'partial')
globalThis.MLGraphBuilder=class {}
assert.equal((await openNN()).route,'default')
assert.deepEqual(opts,[{accelerated:true,deviceType:'npu'},{accelerated:true,deviceType:'gpu'},{accelerated:true}])
navigator.ml.createContext=async()=>{opts.push(null);throw new DOMException('private','SecurityError')}
await assert.rejects(openNN(),{message:nnReasons.denied})
assert.equal(opts.length,4)
assert.equal(fallbackReason(nnReasons.graph),nnReasons.graph)
assert.equal(fallbackReason('private-driver-path').includes('private'),false)
delete globalThis.MLGraphBuilder
if(previous)Object.defineProperty(globalThis,'navigator',previous)
else delete globalThis.navigator

for(const [strict,losses,expected] of [
  [false,1,['webnn','webgpu']], [false,2,['webnn','webgpu','wasm']], [true,1,['webnn']]
]){
  const log=[]
  globalThis.Worker=class {
    postMessage(msg,transfer){
      if(msg.type==='init'){
        this.device=msg.options.accelerator
        this.onmessage({data:{backend:this.device==='webnn'?'WebNN':this.device==='wasm'?'CPU':'WebGPU'}})
        return
      }
      const {rgba}=structuredClone(msg,{transfer})
      assert.equal(rgba[0],95)
      log.push(this.device)
      if(log.length<=losses){
        rgba.fill(0)
        this.onmessage({data:{error:nnReasons.lost}})
      }else this.onmessage({data:{pixels:rgba}})
    }
    terminate(){}
  }
  const task=session({...config,accelerator:'webnn',strict,policy:{gpu:true,threads:1}},new AbortController().signal,()=>{})
  const value=task.process(new Uint8ClampedArray(64).fill(95),4,4)
  if(strict)await assert.rejects(value,{message:nnReasons.lost})
  else assert.equal((await value).pixels[0],95)
  assert.deepEqual(log,expected)
  task.close()
}
console.log('WebNN legacy preferences, denied API, single context recovery and strict benchmark OK')

// Exercise WebNN routing without assuming hardware on the CI runner.
import {nnEngine} from '../assets/live/webnn.js'
import {graphDevices,inspectNN} from '../assets/live/nn-support.js'
assert.deepEqual(graphDevices({devices:['gpu','gpu','cpu']}),['gpu','cpu'])
assert.deepEqual(graphDevices({devices:['private']}),[])
assert.deepEqual(graphDevices({}),[])
const paths=[],disposed=[]
let rejectGraph=false,second='gpu'
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{ml:{
  async createContext({deviceType}){
    paths.push(deviceType)
    return {deviceType,createTensor:()=>({}),writeTensor(){},dispatch(){},
      readTensor:()=>new Float32Array([0,0,0]).buffer,destroy(){disposed.push(deviceType)}}
  }
}}})
globalThis.MLGraphBuilder=class {
  constructor(context){this.request=context.deviceType}
  input(){}
  constant(){}
  conv2d(){}
  async build(){
    if(rejectGraph&&this.request==='npu')throw Error('driver detail')
    return {devices:[this.request==='gpu'?second:'cpu']}
  }
}
for(const [target,reject,device,want,route] of [
  ['auto',false,'gpu',['npu','gpu'],'gpu'],
  ['auto',true,'gpu',['npu','gpu'],'gpu'],
  ['auto',false,'cpu',['npu','gpu'],'npu'],
  ['gpu',false,'gpu',['gpu'],'gpu'],
  ['npu',false,'gpu',['npu'],'npu']
]){
  rejectGraph=reject
  second=device
  paths.length=disposed.length=0
  const run=await nnEngine(null,null,target)
  for(let i=0;i<3;i++){
    const result=await run(new Uint8ClampedArray(4),1,1,1)
    assert.equal(result.route,route)
    assert.deepEqual(result.devices,[route==='gpu'?device:'cpu'])
  }
  run.close()
  assert.deepEqual(paths,want)
  assert.deepEqual(disposed.sort(),[...want].sort())
}
rejectGraph=false
const incorrect=await inspectNN()
assert.deepEqual(incorrect.checks.map(x=>x.error),Array(3).fill(nnReasons.compute))
delete globalThis.MLGraphBuilder
if(previous)Object.defineProperty(globalThis,'navigator',previous)
else delete globalThis.navigator
// A confirmed WebNN graph on CPU is distinct from a silent CPU fallback.
// Simulate the relative timings measured on DPRNet and Zero-DCE.
async function rankCPU(ms,backend='LiteRT · WebNN · CPU'){
  return benchmark(config,new AbortController().signal,()=>{},({accelerator:id,strict})=>{
    assert.equal(strict,true)
    let n=0
    return {
      backend:id==='webnn'?backend:id,
      close(){},
      async process(pixels,w,h){
        time+=Array.isArray(ms[id])?ms[id][n++]:ms[id]
        return {pixels,w,h,devices:id==='webnn'?['cpu']:undefined}
      }
    }
  },()=>time)
}
const timing={wasm:392.8,webgpu:1236,webnn:186.1}
const cpuOnly=await rankCPU(timing)
assert.equal(cpuOnly.winner,'webnn')
assert.deepEqual(cpuOnly.rows[2].devices,['cpu'])
assert.equal(cpuOnly.rows[2].error,undefined)
assert.equal((await rankCPU({wasm:73.7,webgpu:18.3,webnn:35.5})).winner,'webgpu')
assert.equal((await rankCPU(timing,'WebNN požadováno / CPU')).winner,'wasm')
assert.equal((await rankCPU({...timing,webnn:[1,1,1,1,1,99]})).winner,'wasm')
const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
const cache=new Map()
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  setItem:(k,v)=>cache.set(k,v),getItem:k=>cache.get(k),removeItem:k=>cache.delete(k)
}})
try{
  assert.ok(remember('model',cpuOnly.winner))
  assert.equal(saved('model'),'webnn')
  assert.equal(saved('other'),undefined)
  remember('model',null)
  assert.equal(saved('model'),undefined)
}finally{
  if(storage)Object.defineProperty(globalThis,'localStorage',storage)
  else delete globalThis.localStorage
}
console.log('WebNN routing, readback, confirmed CPU ranking and saved choice OK')

import {recommend,automatic} from '../assets/live/automatic.js'
const candidates=[
  {accelerator:'wasm',ms:10,samples:[9,10,10,11,12]},
  {accelerator:'webnn',ms:9.8,samples:[9,9,9.8,11,14]},
  {accelerator:'webgpu',ms:1,error:'nepotvrzeno'}
]
assert.equal(recommend(candidates,'auto'),'wasm')
assert.equal(recommend(candidates,'maximum'),'webnn')
assert.equal(recommend(candidates,'balanced'),'wasm')
assert.equal(recommend(candidates.slice(2),'auto'),undefined)
assert.equal(automatic('webgpu'),false)
assert.equal(automatic('eco'),true)
console.log('Live recommendations, CPU margin and uncertain backend rejection OK')

{
  let clock=0
  const limits=[]
  const factory=({policy:{threads},accelerator})=>{
    assert.equal(accelerator,'wasm')
    limits.push(threads)
    return {backend:'ONNX · CPU · limit '+threads+' vlákna',close(){},async process(input,w,h){
      clock+=8/threads
      return {pixels:threads===4?new Uint8ClampedArray(input.length).fill(222):input,w,h}
    }}
  }
  const test=await benchmark(config,new AbortController().signal,()=>{},factory,()=>clock,[1,2,4])
  assert.deepEqual(limits,[1,2,4])
  assert.equal(test.bestThreads,2)
  assert.match(test.rows[2].error,/Odchylka/)
  assert.equal(test.winner,undefined)
}

import {rgbInputs} from '../assets/live/webnn.js'
function referenceRGB(pixels,w,h,nw,nh,rgb,reduced){
    for(let i=0,j=0;i<pixels.length;i+=4)for(let k=0;k<3;k++)rgb[j++]=pixels[i+k]/255
    if(reduced!==rgb) {
      const data=reduced
      for(let y=0;y<nh;y++)for(let x=0;x<nw;x++) {
        const l=Math.floor(x*w/nw),r=Math.max(l+1,Math.floor((x+1)*w/nw))
        const t=Math.floor(y*h/nh),d=Math.max(t+1,Math.floor((y+1)*h/nh))
        for(let c=0;c<3;c++) {
          let sum=0
          for(let j=t;j<d;j++)for(let i=l;i<r;i++)sum+=pixels[4*(j*w+i)+c]
          data[3*(y*nw+x)+c]=Math.round(sum/((r-l)*(d-t)))/255
        }
      }
    }
}
for(const [w,h,nw,nh] of [[1,1,1,1],[9,17,4,8],[9,13,16,24],[360,640,144,256],[640,360,512,288],[360,640,72,128]]){
  const pixels=new Uint8ClampedArray(w*h*4)
  const inputs=rgbInputs(w,h,nw,nh)
  const rgb=new Float32Array(w*h*3),reduced=nw===w&&nh===h?rgb:new Float32Array(nw*nh*3)
  for(const seed of [13,237]){
    for(let i=0;i<pixels.length;i++)pixels[i]=(i*71+(i>>7)+seed)%256
    referenceRGB(pixels,w,h,nw,nh,rgb,reduced)
    inputs.fill(pixels)
    assert.deepEqual(inputs.rgb,rgb)
    assert.deepEqual(inputs.reduced,reduced)
  }
}
console.log('WebNN RGB packing matched both reference tensors across 12 frames')

{
  const {srModels,checkONNX}=await import('../assets/rt/known.js')
  assert.equal(new Set(srModels.map(m=>m.size)).size,srModels.length)
  assert.throws(()=>checkONNX('0'.repeat(64),true))
  for(const model of srModels){
    assert.equal(checkONNX(model.hash,true),model.title)
    assert.throws(()=>checkONNX(model.hash,false))
    const make=({accelerator:backend})=>({backend,close(){},async process(input,w,h){
      time+=5
      const scale=model.scale
      return {w:w*scale,h:h*scale,pixels:new Uint8ClampedArray(input.length*scale*scale)}
    }})
    const test=await benchmark({...config,kind:'sr',nativeScale:model.scale},new AbortController().signal,()=>{},make,()=>time)
    assert.equal(test.rows[0].ms,5)
  }
  console.log('Pinned SR models, Astro isolation and native benchmark dimensions passed')
}

import {cameraResult} from '../assets/live/automatic.js'
{
  async function measure(retry,repeat=false,drift=false){
    let clock=0,calls=0
    const factory=({accelerator})=>({backend:accelerator,close(){},async process(input,w,h){
      if(accelerator!=='wasm')throw Error('private-file.tflite')
      calls++
      clock+=calls===3||(repeat&&calls===8)?100:5
      return {pixels:drift&&calls===2?new Uint8Array(input.length).fill(200):input,w,h}
    }})
    const r=await benchmark({w:4,h:4,kind:'fast'},new AbortController().signal,()=>{},factory,()=>clock,null,retry)
    assert.doesNotMatch(cameraResult(r.rows[1]),/private-file/)
    return [calls,r.winner,r.rows[0].error]
  }
  assert.deepEqual(await measure(false),[6,undefined,'Kolísání času'])
  assert.deepEqual(await measure(true),[11,'wasm',undefined])
  assert.deepEqual(await measure(true,true),[11,undefined,'Kolísání času'])
  assert.deepEqual(await measure(true,false,true),[6,undefined,'Odchylka od CPU'])
}
