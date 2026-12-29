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
