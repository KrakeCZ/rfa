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
  assert.deepEqual(report[key],{median:value,p95:value})
assert.ok(!describe(report).includes('NaN'))
meter.reset()
meter.record({frameAt:0,prepareAt:0,postAt:0,frameCallbacks:1},2,3,3)
assert.equal(meter.report().overheadMs,null)
assert.equal(meter.report().completedFps,null)
for(const [request,expected] of [[undefined,24],[30,30],[60,60],[200,24]]){
  let hint
  const devices={async getUserMedia({video}){
    hint=video.frameRate.ideal
    return {getVideoTracks:()=>[{getSettings:()=>({deviceId:'lens'})}]}
  }}
  await connect(devices,'environment','lens',()=>true,()=>{},request)
  assert.equal(hint,expected)
}
console.log('Camera pipeline timing and frame rate hints passed')
