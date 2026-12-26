import assert from 'node:assert/strict'
import {benchmark,eta,keepAwake,pattern,difference} from '../assets/lab/performance.js'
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
const doc=Object.assign(new EventTarget(),{visibilityState:'visible'})
let grant,released=0
const stop=keepAwake(ctrl.signal,()=>{},doc,{request:()=>new Promise(r=>grant=r)})
ctrl.abort()
grant({async release(){released++}})
await new Promise(r=>setTimeout(r,0))
stop()
assert.equal(released,1)
console.log('Timing, accuracy, CPU fallback, cancellation and late wake lock OK')
