import {strict as assert} from 'node:assert'
import {nightFilter,accumulator} from '../assets/live/night.js'

const width=96,height=64
function frame(make,w=width,h=height){
  const px=new Uint8ClampedArray(w*h*4).fill(255)
  for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k+=4)px[k]=px[k+1]=px[k+2]=make(x,y)
  return px
}
const filter=nightFilter()
let t=0
const step=(p,opts={})=>filter(p,width,height,{noise:100,steady:100,time:t+=40,epoch:1,...opts})
const pattern=(x,y)=>(x*59+y*73+x*y*11)&127
step(frame(pattern))
const track=step(frame((x,y)=>pattern(x-3,y+2)))
assert.deepEqual([track.dx,track.dy],[3,-2])
assert.ok(track.crop.x>0&&track.crop.y<0)
const black=frame(()=>0)
assert.equal(step(black,{autoLight:true}).tracked,false)
assert.deepEqual(black,frame(()=>0))
const bright=frame(()=>80)
step(bright)
assert.deepEqual(bright,frame(()=>80))
const pause=frame(()=>82)
t+=900
assert.equal(step(pause).tracked,false)
assert.deepEqual(pause,frame(()=>82))
const changed=frame(()=>81)
assert.equal(step(changed,{epoch:2}).tracked,false)
assert.deepEqual(changed,frame(()=>81))
const flicker=frame(()=>84)
step(flicker,{noise:0,flicker:100,epoch:2})
assert.ok(flicker[0]<84&&flicker[0]>=81)
let seed=1,raw=0,filtered=0
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%11)-5
for(let n=0;n<18;n++){
  const pixels=frame((x,y)=>x>=n*3&&x<n*3+12&&y>40?55:10+rand())
  const copy=pixels.slice()
  step(pixels)
  for(let k=0;k<width*30*4;k+=4){
    raw+=(copy[k]-10)**2
    filtered+=(pixels[k]-10)**2
  }
  assert.equal(pixels[(50*width+n*3)*4],55)
}
assert.ok(filtered<raw*.6)
const series=accumulator(640,359,32)
for(let i=1;i<=32;i++){
  const result=series(frame(()=>i%2?255:1,640,359),i%2===0)
  assert.equal(result.count,i)
  if(i===32){
    assert.ok(result.done)
    assert.equal(result.width,640)
    assert.equal(result.height,359)
    assert.deepEqual(result.rgba,frame(()=>128,640,359))
  }else if(i%2===0)assert.equal(result.width,320)
  else assert.equal(result.rgba,undefined)
}
assert.throws(()=>series(black))
assert.throws(()=>accumulator(1,1,33))
assert.throws(()=>accumulator(640,360,3)(black))
console.log('Night motion, noise, flicker, resets and bounded stack OK')
