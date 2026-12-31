import {strict as assert} from 'node:assert'
import {pipeline,describe} from '../assets/live/pipeline.js'
import {connect} from '../assets/live/devices.js'

const meter=pipeline()
assert.equal(meter.report(),null)
for(let i=0;i<61;i++){
  const t=i*50
  meter.record({frameAt:t,prepareAt:t+1,postAt:t+3,frameCallbacks:2*i},t+30,t+34,i?25:100)
}
const report=meter.report()
assert.deepEqual([report.samples,report.callbackFps,report.completedFps],[60,40,20])
for(const [key,value] of Object.entries({waitMs:1,prepareMs:2,workerMs:25,overheadMs:2,canvasMs:4,totalMs:34}))
  assert.deepEqual(report[key],{median:value,p95:value,p99:value,max:value})
assert.ok(!describe(report).includes('NaN'))
meter.reset()
for(let i=1;i<=60;i++)meter.record({frameAt:0,prepareAt:0,postAt:0,frameCallbacks:i},0,i,0)
assert.deepEqual(meter.report().totalMs,{median:30.5,p95:57,p99:60,max:60})
meter.reset()
meter.record({frameAt:0,prepareAt:0,postAt:0,frameCallbacks:1},2,3,3)
assert.equal(meter.report().overheadMs,null)
assert.equal(meter.report().completedFps,null)
for(const [request,expected] of [[undefined,24],[0,undefined],[5,5],[10,10],[15,15],[30,30],[60,60],[200,24]]){
  let hint
  const devices={async getUserMedia({video}){
    hint=video.frameRate?.ideal
    if(request===0)assert.ok(!Object.hasOwn(video,"frameRate"))
    return {getVideoTracks:()=>[{getSettings:()=>({deviceId:'lens'})}]}
  }}
  await connect(devices,'environment','lens',()=>true,()=>{},request)
  assert.equal(hint,expected)
}
console.log('Camera pipeline timing and frame rate hints passed')

meter.reset()
for(let i=1;i<=3;i++)meter.record({frameAt:0,prepareAt:0,postAt:0,frameCallbacks:i},10,12,10,
  {packMs:i,writeMs:0,dispatchReadMs:8-i,unpackMs:1})
assert.equal(meter.report().webnn.packMs.median,2)
assert.equal(meter.report().webnn.dispatchReadMs.p95,7)
assert.match(describe(meter.report()),/WebNN · mediány/)
meter.reset()
meter.record({frameAt:1,prepareAt:2,postAt:2,frameCallbacks:1},5,6,3)
assert.equal(meter.report().webnn,undefined)

import {correct,sceneCut} from '../assets/live/correction.js'
const base=new Uint8ClampedArray(400).fill(30)
const map={at:100,base,result:new Uint8ClampedArray(400).fill(90),strength:50}
const fresh=base.slice()
fresh[0]=210
fresh[4]=35
assert.equal(correct(fresh,map,200),true)
assert.deepEqual([...fresh.slice(0,8)],[210,30,30,30,65,60,60,30])
const cut=base.map(()=>200)
assert.ok(sceneCut(base,cut))
assert.equal(correct(cut,map,200),false)
assert.equal(cut[0],200)
assert.equal(correct(base.slice(),map,550),false)
const fade=base.slice()
correct(fade,map,475)
assert.equal(fade[0],45)
console.log('Live residual: motion, scene cut, strength and expiration passed')

import {compatibleReplay} from '../assets/rt/model-video.js'
assert.ok(compatibleReplay([0,.5],[.0001,.5]))
assert.ok(!compatibleReplay([0],[NaN]))
assert.ok(!compatibleReplay([1],[0]))
assert.ok(!compatibleReplay([1],[1,1]))

// A known opposite lens must avoid opening the wrong camera first. If it
// disappeared, allow the normal automatic path. Never override an explicit ID.
for(const stale of [false,true]){
  const requests=[]
  const devices={
    enumerateDevices:async()=>[{kind:'videoinput',deviceId:'r',label:'Zadní kamera'}],
    async getUserMedia({video}){
      requests.push(video.deviceId?.exact||video.facingMode?.exact)
      if(stale&&video.deviceId)throw new DOMException('Gone','NotFoundError')
      return {getVideoTracks:()=>[{getSettings:()=>({deviceId:'r'})}]}
    }
  }
  const lens=await connect(devices,'environment','',()=>true,()=>{},24,undefined,stale?'old':'r')
  assert.equal(lens.actual,'environment')
  assert.deepEqual(requests,stale?['old','environment']:['r'])
  requests.length=0
  if(stale)await assert.rejects(connect(devices,'environment','manual',()=>true,()=>{},24,undefined,'r'),{name:'NotFoundError'})
  else await connect(devices,'environment','r',()=>true,()=>{},24,undefined,'old')
  assert.deepEqual(requests,[stale?'manual':'r'])
}

{
  const {videoModel}=await import('../assets/rt/model-video.js')
  const original=globalThis.GPUBufferUsage
  globalThis.GPUBufferUsage={STORAGE:1,COPY_SRC:2,COPY_DST:4}
  try{
    const freed=[]
    const device={createBuffer:()=>({destroy:()=>freed.push('buffer')})}
    await assert.rejects(videoModel(device,{w:64,h:64},async(src,onClose)=>{
      onClose(()=>freed.push('input'))
      onClose(()=>{throw Error('cleanup')})
      throw Error('setup')
    }),/setup/)
    assert.deepEqual(freed,['input','buffer'])
  }finally{
    if(original===undefined)delete globalThis.GPUBufferUsage
    else globalThis.GPUBufferUsage=original
  }
}
