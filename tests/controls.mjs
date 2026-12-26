import {strict as assert} from 'node:assert'
import {beforeModel,afterModel,luma} from '../assets/live/effects.js'
import {rangeFor,closeEnough,cameraValues} from '../assets/live/controls.js'
import {codec,imageSpec} from '../assets/live/custom.js'

assert.equal(rangeFor({},'zoom'),null)
assert.equal(rangeFor({iso:{min:100,max:100}},'iso'),null)
assert.equal(rangeFor({iso:{min:0,max:Infinity}},'iso'),null)
const range=rangeFor({zoom:{min:1,max:4}},'zoom')
assert.equal(range.step,.03)
assert.ok(closeEnough(1.001,1,range))
assert.ok(!closeEnough(1.5,1,range))
assert.ok(!closeEnough(undefined,1,range))
assert.ok(!closeEnough('continuous','manual'))
assert.deepEqual(cameraValues({deviceId:'private',groupId:'private',label:'private',iso:50,zoom:2}),{iso:50,zoom:2})

const rgba=new Uint8ClampedArray([10,24,90,255,90,75,136,255,12,16,6,255])
assert.equal(luma(rgba,0),27)
for(const color of ['rgb','yuv','gray']){
  const pixels=rgba.slice()
  const src=beforeModel(pixels,{color})
  for(let i=0;i<pixels.length;i+=4) {
    if(color!=='rgb')assert.ok(pixels[i]===pixels[i+1]&&pixels[i]===pixels[i+2])
    for(let k=i;k<i+3;k++)pixels[k]+=20
  }
  afterModel(pixels,src,{color,contrast:false})
  for(let i=0;i<pixels.length;i++) {
    const expected=color==='gray'?luma(rgba,i-(i%4)):rgba[i]
    assert.equal(pixels[i],i%4===3?255:expected+20)
  }
}
const flat=new Uint8ClampedArray([16,16,16,255,18,18,18,255])
const original=flat.slice()
afterModel(flat,null,{color:'rgb',contrast:true})
assert.deepEqual(flat,original)
const gray=new Uint8ClampedArray([22,22,22,255,70,70,70,255])
afterModel(gray,null,{color:'gray',contrast:true})
assert.deepEqual([...gray],[0,0,0,255,144,144,144,255])

const manual={inScale:127.5,inOffset:1,outScale:127.5,outOffset:127.5}
for(const [dtype,scale,zero] of [['float32',1,0],['int8',2/255,0],['uint8',2/255,128]]){
  const input=imageSpec([1,4,4,3],dtype,scale,zero)
  const spec={input,output:input}
  const a=codec(spec,{inRange:'signed',outRange:'signed',order:'rgb'})
  const b=codec(spec,{inRange:'unit',outRange:'byte',order:'rgb',manual})
  const ref=a.pack(rgba,3,1),custom=b.pack(rgba,3,1)
  assert.deepEqual(custom,ref)
  assert.deepEqual(a.unpack(rgba.slice(),3,1,ref),b.unpack(rgba.slice(),3,1,custom))
}
console.log('Camera readback, settings privacy, YUV luma, contrast and manual normalization OK')

import {levels,freshness} from '../assets/live/freshness.js'
assert.equal(freshness(900,899,null),'waiting')
assert.equal(freshness(900,899,151),'on')
assert.equal(freshness(900,899,150),'late')
assert.equal(freshness(1200,200,100),'missing')
assert.equal(freshness(1200,1190,1150,true),'missing')
assert.deepEqual(levels(new Uint8ClampedArray([8,8,8,255,9,9,9,255,246,246,246,255,247,247,247,255])),{darkPct:25,brightPct:25})
assert.deepEqual(levels(new Uint8ClampedArray(128*128*4)),{darkPct:100,brightPct:0})
console.log('Frame freshness and input luminance checks OK')

import {applyTone} from '../assets/live/effects.js'
for(const [tone,expected] of [
  [{},[32,64,128,99]],
  [{ev:1},[64,128,255,99]],
  [{brightness:100},[255,255,255,99]],
  [{gain:0},[128,128,128,99]],
  [{gamma:2},[90,128,181,99]]
]){
  const p=new Uint8ClampedArray([32,64,128,99])
  applyTone(p,tone)
  assert.deepEqual([...p],expected)
}
console.log('RGB brightness, EV, contrast, gamma and alpha passed')
