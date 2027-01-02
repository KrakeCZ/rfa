import {strict as assert} from 'node:assert'
import {align,stars,warp,clipped} from '../assets/lab/registration.js'
import {videoSize} from '../assets/lab/video-size.js'
import {validate,verifyTensor} from '../assets/rt/ports.js'
import {linearTiff} from '../assets/lab/linear.js'
import {pace,previewBudget} from '../assets/live/sustained.js'
import {combine,readFits} from '../assets/lab/fits.js'

const field=new Float32Array(64*64)
for(const [x,y,a] of [[12,11,330],[38,16,230],[43,37,120],[16,49,80]])field[y*64+x]=a
const moved=new Float32Array(field.length)
moved.set(field.subarray(0,field.length-130),130)
const ref=stars(field,64,64)
const fit=align(ref,stars(moved,64,64))
assert.ok(Math.abs(fit.dx-2)<.01&&Math.abs(fit.dy-2)<.01)
assert.equal(warp(moved,64,64,fit)[11*64+12],330)
const rotated=align(ref,ref.map(p=>({x:63-p.y,y:p.x})))
assert.ok(Math.abs(rotated.s-1)<.001)
assert.equal(align(ref,[]),null)
const values=[3,4,5,6,1500]
clipped(values)
assert.deepEqual(values,[3,4,5,6])
function fits(values,exposure=1,w=values.length){
  const cards={SIMPLE:'T',BITPIX:-32,NAXIS:2,NAXIS1:w,NAXIS2:values.length/w,EXPTIME:exposure}
  const header=Object.entries(cards).map(([k,v])=>(k.padEnd(8)+'= '+String(v).padStart(20)).padEnd(80)).join('')+'END'
  const view=new DataView(new ArrayBuffer(4*values.length))
  values.forEach((v,i)=>view.setFloat32(i*4,v))
  return new Blob([header.padEnd(2880),view])
}
async function stack(files,opt){
  return readFits((await combine(files,()=>{},false,false,opt)).fits)
}
assert.equal((await stack([fits([12,32])],{bias:fits([1,1]),dark:fits([2,2]),flat:fits([2,4])})).at(0),20)
assert.equal((await stack([fits([2]),fits([6],3),fits([256])],{hdr:true,white:255})).at(0),2)
assert.equal((await stack([3,4,5,6,1500].map(v=>fits([v])),{sigma:true})).at(0),4.5)
assert.equal((await stack([fits(field,1,64),fits(moved,1,64)],{align:true})).at(11*64+12),330)
const tiff=new DataView(await linearTiff(new Uint16Array([1,32768,65535]),1,1).arrayBuffer())
assert.equal(tiff.getUint16(164,true),65535)
assert.equal(videoSize(2160,3840,{size:'1080'},1).h,1920)
assert.equal(videoSize(960,540,{size:'sr'},1).w,3840)
assert.throws(()=>videoSize(960,540,{size:'sr'},61))
assert.throws(()=>videoSize(7680,4320,{size:'native'},1))
assert.equal(videoSize(480,360,{size:'custom',customWidth:1280,lock:true},1).h,960)
const port={name:'a',file:'a.f32',shape:[2]}
const profile={version:1,sha256:'f'.repeat(64),inputs:[port],outputs:[port]}
assert.equal(validate(profile),profile)
assert.throws(()=>validate({...profile,inputs:[port,port]}))
assert.throws(()=>verifyTensor(port,new Float32Array([0,NaN]),[2]))
const p=pace()
for(let i=0;i<20;i++)p.record(100)
assert.ok(p.interval>100)
for(let i=0;i<30;i++)p.record(5)
assert.ok(p.interval<40)
console.log('Studio calibration, registration, HDR, rejection, TIFF, video geometry, ports and pacing passed')

const preview=previewBudget(640,384,30)
for(let i=0;i<5;i++)preview.record(100)
assert.equal(preview.limit,640)
preview.record(100)
assert.equal(preview.limit,480)
for(let i=0;i<60;i++)preview.record(80)
assert.equal(preview.limit,384)
for(let i=0;i<29;i++)preview.record(8)
assert.equal(preview.limit,384)
preview.record(8)
assert.equal(preview.limit,480)
for(let i=0;i<60;i++)preview.record(8)
assert.equal(preview.limit,640)
const fixed=previewBudget(360,512,15)
for(let i=0;i<60;i++)fixed.record(120)
assert.equal(fixed.limit,360)
console.log('Preview latency thresholds, shape floor and manual ceiling passed')

// Simulate eight hours without holding a camera or a real wake lock.
{
  const {stability}=await import('../assets/live/sustained.js')
  const nodes={},node=id=>nodes[id]??={}
  let tick,now=0,data,stored
  Object.assign(node('stabilityGraph'),{width:600,height:128,getContext:()=>({clearRect(){},fillRect(){}})})
  node('stabilityDuration').value='28800'
  node('backupTrace').checked=true
  node('batteryTrace').checked=true
  const battery={level:.85,charging:false}
  const mocks={
    navigator:{getBattery:()=>battery},document:{getElementById:node},performance:{now:()=>now},
    localStorage:{getItem:()=>stored,setItem:(key,v)=>stored=JSON.parse(v),removeItem:()=>stored=null},
    setInterval:fn=>tick=fn,clearInterval:()=>tick=null
  }
  const old=Object.getOwnPropertyDescriptors(globalThis)
  try{
    for(const [name,value] of Object.entries(mocks))Object.defineProperty(globalThis,name,{value,configurable:true})
    const t=stability(blob=>data=blob)
    const s={count:0,discarded:0,skippedBusy:0,skippedRate:0,gaps:0,lastResult:{path:'videoFrame'},
      pipeline:{report:()=>({totalMs:{p95:22,p99:34,max:35}})}}
    t.start(s)
    await new Promise(resolve=>setTimeout(resolve,0))
    for(let i=0;i<28800;i++){
      now+=1000
      if(i===14400)battery.level=.50
      s.count+=i<14400?20:10
      tick()
      if(i===60)assert.equal(stored.partial,true)
    }
    assert.equal(t.active,false)
    assert.equal(stored.partial,false)
    assert.equal(stored.minutes.length,480)
    assert.equal(stored.info.changePercent,-50)
    assert.equal(stored.info.batteryDropPoints,35)
    assert.equal(stored.minutes.at(-1).battery.percent,50)
    node('saveStability').onclick()
    const result=JSON.parse(await data.text())
    assert.equal(result.rows.length,28800)
    assert.equal(result.rows.at(-1).p99,34)
    node('clearTrace').onclick()
    assert.equal(stored,null)
    console.log('8h simulated stability, checkpoint, slowdown and export passed')
  }finally{
    for(const name in mocks)if(old[name])Object.defineProperty(globalThis,name,old[name]);else delete globalThis[name]
  }
}

import {fromRGB,studioTiff,plane} from '../assets/lab/astro-photo.js'
assert.equal(studioTiff(new Uint8Array(tiff.buffer)).rgb[1],32768)
assert.throws(()=>studioTiff(new Uint8Array(160)))
const mono=fromRGB(Uint16Array.of(65535,65535,65535,0,0,0),1,2)
assert.deepEqual([...mono.values],[0,1])
assert.equal(plane(4000,3000).image.bin,2)
assert.equal(videoSize(288,512,{size:'fill2160'},10.74).w,2160)
assert.equal(videoSize(288,512,{size:'2160'},10.74).w,288)
assert.equal(videoSize(288,512,{size:'sr'},10.74).h,2048)
await assert.rejects(stack([fits([3])],{dark:fits([1],2)}),/EXPTIME/)
await assert.rejects(stack([Object.assign(new Blob(['bad']),{name:'bad.jpg'})],{photos:true}),/JPEG/)
console.log('Photo bridge, orientation, dark exposure, JPEG gate and portrait video passed')

import {tensorBudget,zeroBudget} from '../assets/live/sustained.js'
assert.equal(tensorBudget([],96),null)
const govern=tensorBudget([64,96,128],96)
for(let i=0;i<16;i++)assert.equal(govern(96,100,30,i),undefined)
assert.equal(govern(96,100,30,16),64)
for(let i=0;i<100;i++)assert.equal(govern(64,5,30,200),undefined)
for(let i=0;i<94;i++)assert.equal(govern(64,5,30,21000+i),undefined)
assert.equal(govern(64,5,30,21100),96)

import {splitZip} from '../assets/lab/batch.js'
const split=splitZip(128),signal=new AbortController().signal
for(const name of ['a','b','c'])await split.add(name,new Blob([new Uint8Array(28)]),signal)
const archives=split.finish()
assert.equal(archives.length,3)
for(const archive of archives){
  assert.equal(archive.size,128)
  const view=new DataView(await archive.arrayBuffer())
  assert.equal(view.getUint32(106,true),0x06054b50)
  assert.equal(view.getUint16(116,true),1)
}
await assert.rejects(split.add('z',new Blob([new Uint8Array(29)]),signal),/Jediný/)
const rgbTest=fromRGB(Uint16Array.of(65535,0,0,0,65535,0),1,2,4000000,true)
assert.deepEqual(rgbTest.channels.map(x=>[...x]),[[0,1],[1,0],[0,0]])
assert.throws(()=>videoSize(3840,2160,{size:'native'},200),/512 MiB/)
assert.ok(videoSize(3840,2160,{size:'native',disk:true},200).estimate>512*1048576)
console.log('RGB planes, ZIP boundary and video budgets passed')

import {clipRGB} from '../assets/lab/rgb-clip.js'
for(const simd of [true,false]){
  const frames=[0,1,2,3,4].map(j=>[j===4?99:1,j,2].map(x=>new Float32Array(513).fill(x)))
  frames[0][2][0]=NaN
  for(const f of frames)f[0][1]=NaN
  const rgb=frames[0].map(()=>new Float64Array(513)),coverage=new Uint8Array(513)
  assert.equal(clipRGB(frames,rgb,coverage,simd),simd?'C++ / WASM SIMD':'JS')
  assert.deepEqual(rgb.map(p=>p[512]),[1,1.5,2])
  assert.deepEqual([coverage[0],coverage[1],coverage[512]],[4,0,4])
  assert.ok(Number.isNaN(rgb[0][1]))
}

import {readCFA,calibrateCFA} from '../assets/lab/cfa.js'
function sensorFixture(bits,le,nested,tiled=false,extraTags=[]){
  const buf=new ArrayBuffer(tiled?3072:1100),d=new DataView(buf)
  const put=(p,n,size)=>d['setUint'+size*8](p,n,le)
  put(0,le?0x4949:0x4d4d,2);put(2,42,2);put(4,8,4)
  let extra=720
  function directory(p,items){
    put(p,items.length,2)
    for(const [id,type,...a] of items){
      p+=2
      const size=type===10?8:[0,1,1,2,4,8][type]
      put(p,id,2);put(p+2,type,2);put(p+4,(type===10||type===5)?a.length/2:a.length,4)
      let start=p+8
      if(a.length*size>4){
        put(start,extra,4);start=extra;extra+=a.length*size/(type===10||type===5?2:1)
      }
      a.forEach((v,i)=>put(start+i*Math.min(size,4),v,Math.min(size,4)))
      p+=10
    }
  }
  const stride=Math.ceil(6*bits/8)
  const tags=[[50706,1,1,4,0,0],[50708,2,65,66,0],[34855,3,200],[33434,5,1,50]]
  const image=[[256,4,6],[257,4,2],[258,3,bits],[262,3,32803],[273,4,1024,1060],
    [278,4,1],[279,4,stride,stride],[33421,3,2,2],[33422,1,0,1,1,2],[50713,3,2,2],[50714,3,10,20,30,40]]
  if(tiled){
    const len=16*16*bits/8
    image[0][2]=18;image[1][2]=18
    image.splice(4,3,[322,4,16],[323,4,16],[324,4,2048,1024,2560,1536],[325,4,len,len,len,len])
  }
  image.push(...extraTags)
  directory(8,tags.concat(nested?[[330,4,360],[262,3,2]]:image))
  if(nested)directory(360,image)
  for(let y=0;y<(tiled?18:2);y++){
    for(let col=0;col<(tiled?18:6);col++){
      const row=tiled?[2048,1024,2560,1536][(y>>4)*2+(col>>4)]+y%16*2*bits:1024+36*y
      const x=col%16
      const v=tiled?100+18*y+col:2**(bits-1)+10*(1+2*y+x%2)
      if(bits===16)put(row+2*x,v,2)
      else for(let j=0;j<bits;j++){
        const bit=x*bits+j,p=row+(bit>>3)
        put(p,d.getUint8(p)|((v>>(bits-1-j))&1)<<(7-bit%8),1)
      }
    }
  }
  return buf
}
for(const bits of [10,12,14,16])for(const le of [true,false])for(const nested of [true,false]){
  const buf=sensorFixture(bits,le,nested),raw=readCFA(buf,'Light')
  const result=calibrateCFA(raw,{},true)
  for(const plane of result.channels)assert.deepEqual([...plane],Array(3).fill(2**(bits-1)))
  assert.throws(()=>readCFA(buf.slice(0,1061),'Dark'),/Dark/)
}
console.log('16 Bayer strip profiles and truncated strips verified')

import {packSid} from '../assets/lab/sid.js'
const sidPlane={w:32,h:32,order:[0,1,1,2],black:[10,20,30,40],white:100,
  at:(x,y)=>[10,40,110,55][(y%2)*2+x%2]}
const sid=packSid(sidPlane,2)
assert.equal(sid.backend,'WASM SIMD')
assert.deepEqual(sid.shape,[1,16,16,4])
assert.deepEqual([...sid.data.slice(0,4)],[0,.5,.5,1])
assert.deepEqual(sid.data,packSid(sidPlane,2,false).data)
assert.throws(()=>packSid({...sidPlane,order:[2,1,1,0]},1))
assert.throws(()=>packSid(sidPlane,301))
console.log('SID packer SIMD and JS reference passed')
import {diskBudget} from '../assets/lab/video-store.js'
const largeVideo=videoSize(3840,2160,{size:'native',disk:true},3600)
assert.ok(largeVideo.estimate>2**31)
assert.throws(()=>diskBudget(largeVideo.estimate,{quota:2**31,usage:0}),/Málo místa/)
assert.throws(()=>diskBudget(1e6,{}),/Málo místa/)
assert.equal(diskBudget(largeVideo.estimate,{quota:2**35,usage:0}).cacheBudget,2**31)
assert.equal(diskBudget(1000,{quota:32*1048576+1300,usage:100}).cacheBudget,100)
assert.equal(videoSize(4320,7680,{size:'native',disk:true},3).h,7680)
assert.throws(()=>videoSize(7682,4320,{size:'native',disk:true},1))
assert.throws(()=>videoSize(7680,4320,{size:'native',disk:true},Infinity))
assert.equal(videoSize(7680,4320,{size:'2160',disk:true},1).w,3840)
for(const [size,factor] of [['sr2',2],['sr3',3],['sr',4]]){
  for(const disk of [false,true]){
    const w=disk?7680:3840,h=w*9/16,duration=disk?1800:60
    for(const [W,H] of [[w,h],[h,w]]){
      const v=videoSize(W/factor,H/factor,{size,disk},duration)
      assert.deepEqual([v.w,v.h,v.tiles],[W,H,true])
      assert.throws(()=>videoSize(W/factor+2,H/factor,{size,disk},1),/AI zvětšení/)
    }
  }
  assert.throws(()=>videoSize(960,540,{size},61),/60 s/)
}
assert.throws(()=>videoSize(321,180,{size:'sr3',disk:true},1),/sudé/)
assert.equal(videoSize(3840,2160,{size:'native',disk:true,videoMbps:16},900).bitrate,16000000)
assert.throws(()=>videoSize(3840,2160,{size:'native',disk:true,videoMbps:0},900))

assert.equal(zeroBudget(256,false).adjust,null)
assert.equal(zeroBudget(64,true).adjust,null)
const autoZero=zeroBudget(0,false)
assert.equal(autoZero.edge,128)
assert.equal(autoZero.ceiling,192)
const zeroAdjust=zeroBudget(256,true).adjust
// At 10 Hz the same 78 ms result fits. At 30 Hz a single spike is insufficient.
for(let i=0;i<100;i++)assert.equal(zeroAdjust(256,78,10,i),undefined)
for(let i=0;i<16;i++)assert.equal(zeroAdjust(256,78,30,100+i),undefined)
assert.equal(zeroAdjust(256,20,30,116),undefined)
for(let i=0;i<11;i++)assert.equal(zeroAdjust(256,78,30,117+i),undefined)
assert.equal(zeroAdjust(256,78,30,128),192)
for(let i=0;i<100;i++)assert.equal(zeroAdjust(192,5,30,200+i),undefined)
for(let i=0;i<94;i++)assert.equal(zeroAdjust(192,5,30,21000+i),undefined)
assert.equal(zeroAdjust(192,5,30,21100),256)
for(let i=0;i<120;i++)assert.equal(zeroAdjust(256,5,30,42000+i),undefined)
console.log('Zero-DCE target rate, cooldown, recovery and fixed input passed')

for(const bits of [10,12,14,16])for(const le of [true,false])for(const nested of [true,false]){
  const buf=sensorFixture(bits,le,nested,true)
  const raw=readCFA(buf,'Light')
  for(let y=0;y<18;y++)for(let x=0;x<18;x++)assert.equal(raw.at(x,y),100+18*y+x)
  const dark=readCFA(buf,'Dark')
  for(const channel of calibrateCFA(raw,{dark},true).channels)assert.ok(channel.every(v=>v===0))
  assert.throws(()=>readCFA(buf.slice(0,2560),'Flat'),/Flat/)
  const d=new DataView(buf)
  // TileOffsets is the first external array in the image directory.
  const off=(nested?360:8)+2+(nested?6:10)*12
  assert.equal(d.getUint16(off,le),324)
  d.setUint32(d.getUint32(off+8,le),1024,le)
  assert.throws(()=>readCFA(buf,'Dark'),/překrývají/)
}
console.log('16 tiled DNG profiles: borders, shuffled tiles, dark, overlap and truncation passed')

import {sequenceShape} from '../assets/rt/sequences.js'
assert.deepEqual(sequenceShape('brve',3,128,96).input,[1,3,48,64,4])
assert.deepEqual(sequenceShape('two-shots',2,96,64).input,[1,2,64,96,3])
assert.deepEqual(sequenceShape('fastllve',5,96,64).input,[1,5,64,96,3])
assert.deepEqual(sequenceShape('glow-fm',1,96,64).output,[1,64,96,3])
assert.throws(()=>sequenceShape('brve',3,97,96))
assert.throws(()=>sequenceShape('fastllve',4,64,64))
assert.throws(()=>sequenceShape('two-shots',2,4000,3000))
assert.throws(()=>sequenceShape('glow-fm',2,96,64))

import {resolveProfile} from '../assets/rt/ports.js'
const flexible={...profile,family:'fastllve',
  inputs:[{name:'x',file:'fastllve.f32',shape:[1,'*','*','*',3]}],
  outputs:[{name:'y',shape:[1,'*','*',3]}]}
for(const [count,w,h] of [[3,96,64],[5,128,96]]){
  const {input:shape,output}=sequenceShape('fastllve',count,w,h)
  const resolved=resolveProfile(flexible,{shape,output},'fastllve')
  assert.deepEqual(resolved.inputs[0].shape,shape)
  assert.deepEqual(resolved.outputs[0].shape,output)
  for(const bad of [[1,7,'*','*',3],[1,'*','*','*','*'],['*',count,h,w,3],[1,h,w,3]]){
    assert.throws(()=>resolveProfile({...flexible,inputs:[{...flexible.inputs[0],shape:bad}]},{shape,output},'fastllve'))
  }
  assert.throws(()=>resolveProfile(flexible,{shape,output},'brve'))
}
assert.throws(()=>resolveProfile(flexible))
assert.throws(()=>resolveProfile(flexible,{shape:[1,15,4096,4096,3],output:[1,4096,4096,3]},'fastllve'))
console.log('Dynamic image profiles, fixed axes, family and memory limits passed')

import {regions,sonyGraph,sonyCore} from '../assets/rt/sony.js'
import sonyRecipe from '../assets/rt/sony-recipe.js'
assert.deepEqual([2,4,8,undefined].map(sonyCore),[256,256,512,512])
for(const core of [256,512])for(const [w,h] of [[128,96],[770,546],[4000,4000],[16384,96]]){
  let covered=0
  for(const {x,y,left,top,width,height,cw,ch} of regions(w,h,core)){
    assert.equal(x,covered%w)
    assert.equal(y,Math.floor(covered/w/core)*core)
    assert.ok([left,top,width,height].every(n=>n%32===0))
    assert.ok(width<=core+448&&height<=core+448&&left<=x&&top<=y)
    assert.ok(left+width>=x+cw&&top+height>=y+ch)
    covered+=cw
    if(x+cw===w)covered+=w*(ch-1)
  }
  assert.equal(covered,w*h)
}
assert.equal(sonyRecipe.parts.reduce((n,[literal,,bytes])=>n+atob(literal).length+bytes,0),sonyRecipe.size)
await assert.rejects(sonyGraph({size:1}),/Sony/)
await assert.rejects(sonyGraph({size:87552664,arrayBuffer:async()=>new ArrayBuffer(16)}),/SHA-256/)
console.log('Sony graph integrity and tile coverage through 16 MP passed')

import {nativeShape} from '../assets/rt/sequences.js'
import {blendFrames,materializeSequence,previewRaw} from '../assets/rt/temporal.js'
assert.deepEqual(nativeShape('fastllve',7,1920,1080).input,[1,7,1080,1920,3])
assert.deepEqual(nativeShape('brve',3,4000,3000).input,[1,3,1500,2000,4])
assert.throws(()=>nativeShape('brve',5,128,128))
assert.throws(()=>nativeShape('brve',3,127,128))
assert.throws(()=>nativeShape('fastllve',3,1921,1080))
assert.throws(()=>nativeShape('fastllve',9,128,128))
assert.deepEqual([...previewRaw([0,1,1,0])],[0,1,0])
await assert.rejects(materializeSequence('brve',{size:2}),/váhy/)
await assert.rejects(materializeSequence('fastllve',{size:44450470,arrayBuffer:async()=>new ArrayBuffer(16)}),/SHA-256/)
for(const [w,h] of [[15,29],[128,128],[259,141]]){
  const frame=w*h*3
  const data=Uint8Array.from({length:frame*3},(_,i)=>(i*31)%251)
  const result=await blendFrames({data,shape:[1,3,h,w,3]},async tile=>tile.slice(128*128*3,128*128*6),()=>{})
  assert.ok(result.every((v,i)=>Math.abs(v-data[i+frame]/255)<1e-6))
}
const sensors=[0,1,2].map(t=>({white:110,black:[10,10,10,10],at:(x,y)=>10+10*t+2*y+x}))
const mosaic=await blendFrames({sensors,shape:[1,3,1,1,4]},async tile=>tile.slice(65536,131072),()=>{})
assert.deepEqual([...mosaic].map(v=>Math.round(100*v)),[10,11,12,13])
console.log('Temporal RGB / RGGB order, padding, overlap, geometry and rejection passed')

assert.deepEqual(nativeShape('two-shots',1,512,384).input,[1,1,192,256,4])
assert.deepEqual(nativeShape('glow-fm',1,640,480).input,[1,1,480,640,3])
assert.throws(()=>nativeShape('two-shots',2,128,96))
assert.throws(()=>nativeShape('two-shots',1,127,96))
assert.throws(()=>nativeShape('glow-fm',2,256,256))
assert.throws(()=>nativeShape('glow-fm',1,1921,1080))
const dark=[{black:10,white:110,at:(x,y)=>5+x*10+y*100}]
for(const lrid of [true,false]){
  const raw=await blendFrames({sensors:dark,shape:[1,1,1,1,4]},async tile=>tile,()=>{},{ratio:2,lrid})
  assert.deepEqual([...raw].map(v=>Math.round(10*v)),lrid?[-1,1,19,21]:[0,1,10,10])
}
const rgb=Uint8Array.from({length:271*175*3},(_,i)=>i%251)
const merged=await blendFrames({data:rgb,shape:[1,1,175,271,3]},async (tile,dims)=>{
  assert.deepEqual(dims,[1,1,256,256,3])
  return tile
},()=>{},{edge:256})
assert.ok(merged.every((v,i)=>Math.abs(v-rgb[i]/255)<1e-6))
console.log('2-Shots RAW exposure, GLOW-FM overlap and input constraints passed')

const {windows}=await import('../assets/rt/sequence-video.js')
for(const width of [3,5,7])for(const length of [0,1,2,3,5,8,47]){
  const frames=Array.from({length},(_,i)=>i)
  let centre=0
  for await(const group of windows(frames,width)){
    assert.deepEqual(group,Array.from({length:width},(_,i)=>
      Math.min(length-1,Math.max(0,centre+i-(width>>1)))))
    centre++
  }
  assert.equal(centre,length)
}
console.log('Temporal video windows verified')

{
const {displayMatrix,colorPreview}=await import('../assets/rt/dng-color.js')
const eye=[1,0,0,0,1,0,0,0,1]
const profile={neutral:[.52,1,.75],matrix:[.8,-.2,.1,-.1,1,.2,.05,.1,.76],balance:[1,1,1],calibration:eye}
const matrix=displayMatrix(profile)
const neutral=colorPreview([.52,1,1,.75,.26,.4,.6,.375],matrix)
assert.ok(neutral.slice(0,3).every(v=>Math.abs(v-1)<1e-5))
assert.ok(neutral.slice(3).every(v=>Math.abs(v-.735357)<1e-5))
for(const bad of [{matrix:Array(9).fill(1)},{neutral:[0,1,1]},{balance:[NaN,1,1]}])
  assert.throws(()=>displayMatrix({...profile,...bad}),/DNG/)

{
  // Bradford-adapted sRGB primaries in D50 XYZ. Going back to sRGB should
  // recover primaries and the scene white, even with camera corrections.
  const forward=[.4360747,.3850649,.1430804,.2225045,.7168786,.0606169,.0139322,.0971045,.7141733]
  const p={...profile,forward,neutral:[.5,1,.75]}
  const m=displayMatrix(p)
  for(const [i,v] of m.entries())assert.ok(Math.abs(v-[2,0,0,0,1,0,0,0,4/3][i])<.0005)
  const corrected=displayMatrix({...p,balance:[1,2,1],calibration:[1,.1,0,0,1,0,0,0,1],neutral:[.55,1,.75]})
  assert.ok(Math.abs(corrected[1]+.1)<.0005)
  const xy=displayMatrix({...p,neutral:[],whiteXY:[.2,.4],matrix:eye})
  xy.forEach((v,i)=>assert.ok(Math.abs(v-[2,0,0,0,1,0,0,0,1][i])<.0005))
  for(const bad of [{forward:eye},{forward:Array(9).fill(0)},{whiteXY:[.2,.4]},
                    {neutral:[],whiteXY:[.8,.7]},{neutral:[],whiteXY:[0,0]}])
    assert.throws(()=>displayMatrix({...p,...bad}),/DNG/)
}

const {checkedGraph,compareTile}=await import('../assets/rt/checked-graph.js')
assert.throws(()=>compareTile([.3],[NaN]))
assert.throws(()=>compareTile([.3],[.31]))
let references=0,releases=0,drift=0
const checkGraph=await checkedGraph(null,true,false,async(_,backend)=>({
  ort:{Tensor:class {dispose(){}}},
  verify(){},
  session:{
    async release(){releases++},
    async run(){
      if(backend==='wasm')references++
      return {out:{type:'float32',dims:[1],dispose(){},
        getData:async()=>Float32Array.of(backend==='wasm'?0:drift)}}
    }
  }
}))
const infer=n=>checkGraph.run('in','out',new Float32Array(n),[n],[1])
await infer(3);await infer(3);await infer(5)
assert.equal(references,2)
drift=.01
await assert.rejects(infer(7),e=>e.retryCPU===true)
await checkGraph.close()
assert.equal(releases,4)
console.log('DNG neutral, sRGB, invalid matrices and per-shape GPU checks passed')
}

{
  const {splitBrve}=await import('../assets/rt/temporal.js')
  const {checkedGraph}=await import('../assets/rt/checked-graph.js')
  await assert.rejects(splitBrve(new Uint8Array(8)),/otisk/)
  await assert.rejects(splitBrve(new Uint8Array(8),true),/otisk/)
  await assert.rejects(splitBrve(new Uint8Array(8),'deep'),/otisk/)
  const calls=[],closed=[]
  let borrowed
  const mock=async(name,backend)=>{
    calls.push([name,backend])
    const packed=name==='features'
    const dims=packed?[1,28,128,128]:[1,128,128,4]
    return {ort:{Tensor:class {constructor(type,data){this.data=data} dispose(){}}},verify(){},session:{
      async release(){closed.push(name)},
      async run(feeds){
        if(name==='reconstruct')assert.equal(feeds.packed.data===borrowed,true)
        assert.deepEqual(Object.keys(feeds),[name==='reconstruct'?'packed':'frames'])
        return {[packed?'packed':'result']:{type:'float32',dims,dispose(){},
          getData:async()=>borrowed=new Float32Array(dims.reduce((a,b)=>a*b))}}
      }
    }}
  }
  const graph=await checkedGraph('full',true,false,mock,{trunk:'features',head:'reconstruct'})
  for(let i=0;i<2;i++)await graph.run('frames','result',null,[1,3,128,128,4],[1,128,128,4])
  await graph.close()
  assert.deepEqual(calls,[['full','wasm'],['features','wasm'],['reconstruct','webgpu']])
  assert.deepEqual(closed.sort(),['features','full','reconstruct'])
  console.log('BRVE split integrity, reference, device routing and session reuse passed')
}

{
  const adapt=tensorBudget([64,128],128)
  const sample=(edge,start,count)=>{
    let next
    for(let i=0;i<count;i++)next=adapt(edge,edge===128?100:2,30,start+10*i)??next
    return next
  }
  for(let i=0;i<6;i++)assert.equal(sample(i%2?64:128,i*22000,95),i%2?128:64)
  assert.equal(sample(128,140000,17),undefined)
  assert.equal(sample(128,301000,17),64)
  console.log('Tensor adaptation resumes after the rolling limit')
}
for(const bits of [10,12,14,16])for(const le of [true,false])for(const nested of [true,false]){
  const frame=(area,mask)=>readCFA(sensorFixture(bits,le,nested,true,
    [[50829,4,...area],...(mask?[[50830,4,...mask]]:[])]),'Crop')
  const crop=frame([1,1,17,17],[0,0,1,18])
  assert.deepEqual([crop.w,crop.h,crop.at(0,0),crop.at(15,15)],[16,16,119,404])
  assert.deepEqual(crop.order,[0,1,1,2])
  assert.equal(calibrateCFA(crop,{},true).channels[0][56],109)
  assert.throws(()=>calibrateCFA(crop,{dark:frame([0,0,16,16])}),/dark/)
  assert.throws(()=>frame([0,0,16,16],[0,0,2,18]),/Crop/)
  for(const area of [[1,1,18,17],[0,2,18,20],[4,2,2,4],[0,0,2]])
    assert.throws(()=>frame(area),/Crop/)
  const strip=readCFA(sensorFixture(bits,le,nested,false,[[50829,3,0,2,2,6]]),'Strip')
  assert.equal(strip.w,4)
  assert.equal(strip.at(3,1),2**(bits-1)+40)
}
console.log('ActiveArea in packed strips and padded tiles, masks and sensor identity passed')

{
  for(const [w,h,c] of [[17,23,3],[128,128,4],[131,129,4],[259,355,3],[173,412,4]]){
    const scratch={},shape=[1,3,h,w,c]
    const packed=c===4?{shape,sensors}:{shape,images:[0,1,2].map(t=>new Uint8Array(w*h*c).fill(t))}
    let old
    for(const frame of [1,2]){
      let n=0
      const predict=async tile=>{
        const i=++n
        return Float32Array.from(tile.subarray(0,128*128*c),(v,k)=>v+frame+i/13+k%9)
      }
      const expected=await blendFrames(packed,predict,()=>{})
      n=0
      const actual=new Float32Array(w*h*c)
      let end=0
      await blendFrames(packed,predict,()=>{},{scratch,writeRows(values,y){
        assert.equal(y*w*c,end)
        actual.set(values,end)
        end+=values.length
      }})
      assert.equal(end,actual.length)
      assert.deepEqual(actual,expected)
      assert.equal(scratch.sums.length,Math.min(128,h)*w*c)
      if(old)assert.equal(old===scratch.sums,true)
      old=scratch.sums
    }
  }
  console.log('RGB and RGGB video bands match full float frames, including reused scratch')
}

for(const channels of [28,52,64]){
  const {checkedGraph}=await import('../assets/rt/checked-graph.js')
  const previous=globalThis.GPUBufferUsage
  globalThis.GPUBufferUsage={STORAGE:1,COPY_DST:2,COPY_SRC:4}
  let allocated=0,writes=0,destroyed=0,released=0
  const device={
    createBuffer({size}){
      assert.equal(size,channels*128*128*4)
      allocated++
      return {destroy(){destroyed++}}
    },
    queue:{writeBuffer(buffer,offset,data){assert.equal(data[0],++writes);buffer.first=data[0]}}
  }
  class Tensor{
    constructor(type,data){this.data=data}
    dispose(){}
    static fromGpuBuffer(buffer){return {buffer,dispose(){released++}}}
  }
  const open=async name=>({ort:{Tensor,env:{webgpu:{device}}},verify(){},session:{
    release(){},
    async run(feeds){
      const trunk=name==='trunk'
      const first=feeds.frames?.data[0]??feeds.packed.buffer.first
      const data=new Float32Array(trunk?channels*128*128:1)
      data[0]=first
      return {[trunk?'packed':'result']:{type:'float32',dims:trunk?[1,channels,128,128]:[1],
        getData:async()=>data,dispose(){}}}
    }
  }})
  const graph=await checkedGraph('full',true,false,open,{trunk:'trunk',head:'head',channels})
  try{
    for(let i=1;i<=8;i++){
      const values=await graph.run('frames','result',Float32Array.of(i),[1],[1])
      assert.equal(values[0],i)
    }
  }finally{
    await graph.close()
    if(previous===undefined)delete globalThis.GPUBufferUsage
    else globalThis.GPUBufferUsage=previous
  }
  assert.deepEqual([allocated,writes,destroyed,released],[1,8,1,1])
  console.log('BRVE input buffer allocated once, refreshed every tile and released')
}

for(const bits of [10,12,14,16])for(const le of [true,false]){
  const table=Array.from({length:110},(_,i)=>10*i)
  const frame=(type,values,tiled=true)=>readCFA(sensorFixture(bits,le,true,tiled,
    [[50712,type,...values],[50717,4,2000]]),'Light')
  const raw=frame(3,table)
  assert.equal(raw.at(0,0),1000)
  assert.equal(raw.at(17,17),1090)
  assert.equal(frame(3,table,false).at(0,0),1090)
  assert.throws(()=>frame(4,[100]),/tabulka/)
  assert.throws(()=>frame(3,[]))
  table[100]++
  assert.throws(()=>calibrateCFA(raw,{dark:frame(3,table)},true),/Nesouhlasí/)
}
console.log('DNG linearization, saturation and calibration identity OK')

{
  const prev=globalThis.GPUBufferUsage
  globalThis.GPUBufferUsage={STORAGE:1,COPY_DST:2,COPY_SRC:4}
  let creates=0,destroys=0,writes=0
  const device={
    createBuffer(){creates++;return {destroy(){destroys++}}},
    queue:{writeBuffer(buffer,offset,data){writes++;buffer.value=data[0]}}
  }
  class Tensor{
    constructor(type,data,dims){this.value=data[0];this.dims=dims}
    dispose(){}
    static fromGpuBuffer(buffer,{dims}){return {buffer,dims,dispose(){}}}
  }
  const open=async()=>({ort:{Tensor,env:{webgpu:{device}}},verify(){},session:{
    release(){},
    async run({frames}){
      return {result:{type:'float32',dims:frames.dims,dispose(){},
        getData:async()=>Float32Array.of(frames.buffer?.value??frames.value,0)}}
    }
  }})
  const {checkedGraph}=await import('../assets/rt/checked-graph.js')
  const graph=await checkedGraph('fast',true,false,open,null,true)
  try{
    for(const [i,dims] of [[1,2],[1,2],[2,1],[1,2]].entries()){
      const values=await graph.run('frames','result',Float32Array.of(i,0),dims,dims)
      assert.equal(values[0],i)
    }
  }finally{
    await graph.close()
    if(prev===undefined)delete globalThis.GPUBufferUsage
    else globalThis.GPUBufferUsage=prev
  }
  assert.deepEqual([creates,writes,destroys],[3,4,3])
  console.log('FastLLVE refreshes the GPU input and reallocates on shape changes')
}

for(const bits of [10,12,14,16])for(const le of [true,false]){
  const frame=(...tags)=>readCFA(sensorFixture(bits,le,true,true,
    [[50829,3,1,1,3,5],...tags]),'Delta')
  const dx=[50715,10,9,2,-1,2,1,1,-2,1],dy=[50716,10,2,1,-1,1]
  const raw=frame(dx,dy)
  assert.equal(raw.blackAt(0,0),16.5)
  assert.equal(raw.blackAt(3,1),37)
  assert.equal(raw.maxBlack,38.5)
  assert.equal(frame(dx).maxBlack,39.5)
  assert.equal(frame(dy).maxBlack,39)
  const astro=calibrateCFA(raw,{},true)
  assert.equal(astro.channels[0][0],119-16.5)
  assert.equal(astro.channels[2][1],140-37)
  assert.throws(()=>calibrateCFA(raw,{dark:frame(dx)},true),/Nesouhlasí/)
  assert.throws(()=>frame([50716,10,1,1]))
  assert.throws(()=>frame([50716,10,1,0,1,1]))
  assert.throws(()=>frame([50716,3,1,1]))
  assert.throws(()=>frame([50716,10,1,1,65536,1]))
  const expected=(119-16.5)/(raw.white-38.5)
  const packed=await blendFrames({sensors:[raw],shape:[1,1,1,2,4]},async tile=>tile,()=>{})
  assert.ok(Math.abs(packed[0]-expected)<1e-7)
  const sid=packSid({...raw,w:32,h:32,at:(x,y)=>raw.at(x%4,y%2),blackAt:(x,y)=>raw.blackAt(x%4,y%2)},1)
  assert.equal(sid.backend,'JS')
  assert.equal(sid.data[0],Math.fround(expected))
}
console.log('Signed DNG column/row deltas, phase maxima, crop, SID and temporal data OK')

{
  const {checkedGraph}=await import('../assets/rt/checked-graph.js')
  let tile=0,released=0,passes=0,disposed=0
  const result=(values,dims=[2])=>({type:'float32',dims,dispose(){disposed++},getData:async()=>values})
  const mock=async name=>({ort:{Tensor:class {dispose(){}}},verify(){},session:{
    release(){released++},
    async run(){
      if(name==='trunk'){
        passes++
        const packed=result(new Float32Array(64*128*128),[1,64,128,128])
        if(passes===4)return {packed}
        return {packed,result:result(Float32Array.of(0,0))}
      }
      assert.equal(name,'head')
      return {result:result(Float32Array.of(.001,++tile===2?.01:0))}
    }
  }})
  const graph=await checkedGraph(null,true,false,mock,{trunk:'trunk',head:'head',channels:64,verifyEvery:true})
  const run=()=>graph.run('frames','result',null,[1,3,128,128,4],[2])
  try{
    assert.equal((await run())[0],Math.fround(.001))
    assert.deepEqual([...(await run())],[0,0])
    assert.equal((await run())[0],Math.fround(.001))
    assert.deepEqual(graph.quality,{checked:3,replaced:1,maxError:Math.fround(.01)})
    assert.equal(passes,3)
    assert.equal(disposed,9)
    await assert.rejects(run(),error=>error.retryCPU===true)
    assert.equal(disposed,10)
    assert.equal(tile,3)
  }finally{await graph.close()}
  assert.equal(released,2)
  console.log('BRVE shares one CPU pass, replaces drift and rejects a missing reference')
}

{
  const {stagedBrve}=await import('../assets/rt/brve-pipeline.js')
  const {default:recipe}=await import('../assets/rt/brve-stages.js?v=threshold114')
  const opened=[],closed=[],progress=[]
  const drift=[.003,.01521,.002,NaN]
  const tap=Object.keys(recipe.biases)[0],out=[1,128,128,4]
  const mock=async (part,backend)=>{
    opened.push(backend)
    const index=recipe.stages.indexOf(part)
    const names=index<0?[tap,'result']:index===0?[tap]:index===7?['result']:[]
    const input=index===1?tap:'frames'
    return {ort:{Tensor:class {constructor(type,data){this.data=data} dispose(){}}},verify(){},session:{
      inputNames:[input],outputNames:names,release(){closed.push(backend)},
      async run(feeds){
        if(index===1)assert.equal(feeds[tap].data[0],0)
        return Object.fromEntries(names.map(name=>{
          const dims=name===tap?recipe.shapes[tap]:out
          const values=new Float32Array(dims.reduce((a,b)=>a*b))
          if(index>=0)values[0]=name===tap ? 2**-26 : drift.shift()
          return [name,{type:'float32',dims,dispose(){},getData:async()=>values}]
        }))
      }
    }}
  }
  const graph=stagedBrve(new Uint8Array(Math.max(...Object.values(recipe.biases).flat())+192),mock,(_,part)=>part)
  const run=()=>graph.run('frames','result',new Float32Array(196608),[1,3,128,128,4],out,m=>progress.push(m))
  try{
    assert.equal((await run())[0],Math.fround(.003))
    assert.equal((await run())[0],0)
    assert.equal((await run())[0],Math.fround(.002))
    assert.equal(progress.length,27)
    assert.deepEqual(graph.quality,{checked:3,replaced:1,corrected:3,signFixes:3,maxError:Math.fround(.01521)})
    await assert.rejects(run(),error=>error.retryCPU===true)
  }finally{await graph.close()}
  assert.deepEqual(opened,['wasm',...Array(8).fill('webgpu')])
  assert.deepEqual(closed.sort(),opened)
  console.log('BRVE checks intermediate drift and final tiles, rejects NaN and closes all stages')
}

{
  const {exportGraph}=await import('../assets/rt/checked-graph.js')
  const log=[],closed=[]
  class Tensor{
    constructor(type,data,dims){Object.assign(this,{type,data,dims})}
    getData(){return this.data}
    dispose(){}
  }
  const open=async(_,backend)=>({ort:{Tensor},verify(){},session:{
    run({x}){
      log.push([backend,x.data[0]])
      if(backend==='webgpu'&&x.data[0]===2)throw Error('device lost')
      return {y:x}
    },release(){closed.push(backend)}
  }})
  const graph=await exportGraph('model',true,false,open)
  for(const n of [1,2,3]){
    const [v]=await graph.run('x','y',Float32Array.of(n),[1],[1])
    assert.equal(v,n)
  }
  await graph.close()
  assert.deepEqual(log,[['webgpu',1],['webgpu',2],['wasm',2],['wasm',3]])
  assert.deepEqual(closed,['webgpu','wasm'])
  assert.equal(graph.quality.fallback,true)
  const tiles=await exportGraph('model',true,false,open)
  const tile=n=>tiles.runTile('x','y',Float32Array.of(n),[1],[1])
  const first=await tile(1)
  assert.equal(first[0],1)
  const second=await tile(2)
  assert.equal(second,first)
  assert.equal(second[0],2)
  assert.equal(tiles.quality.fallback,true)
  const owned=await tiles.run('x','y',Float32Array.of(7),[1],[1])
  assert.equal(await tile(3),second)
  assert.equal(owned[0],7)
  const resized=await tiles.runTile('x','y',Float32Array.of(4,5),[2],[2])
  assert.deepEqual([...resized],[4,5])
  await assert.rejects(tile(NaN),/Neplatné/)
  await tiles.close()
  const limits=[]
  const threaded=await exportGraph('model',true,false,(model,backend,count)=>{
    limits.push([backend,count])
    return open(model,backend)
  },null,false,4)
  await threaded.run('x','y',Float32Array.of(2),[1],[1])
  await threaded.close()
  assert.deepEqual(limits,[['webgpu',1],['wasm',4]])
  await assert.rejects(exportGraph('x',true,false,open,{verifyEvery:true}))
  console.log('Export skips reference inference and retries only the failed tile')
}

// A three-frame SR window must emit every output row exactly once, including
// the right and bottom edges between non-uniformly spaced overlapping tiles.
{
  const w=99,h=87,c=3,s=4,edge=64
  const images=[0,1,2].map(n=>Uint8Array.from({length:w*h*c},(_,i)=>(i+13*n)%251))
  let row=0
  await blendFrames({images,shape:[1,3,h,w,c]},async tile=>{
    const out=new Float32Array(edge*edge*s*s*c)
    for(let i=0;i<out.length;i++){
      const p=Math.floor(i/c)
      out[i]=tile[(edge*edge+Math.floor(p/(edge*s*s))*edge+Math.floor(p/s)%edge)*c+i%c]
    }
    return out
  },()=>{},{edge,scale:s,writeRows(values,y){
    assert.equal(y,row)
    for(let i=0;i<values.length;i++){
      const p=Math.floor(i/c)
      const idx=(Math.floor((y+Math.floor(p/(w*s)))/s)*w+Math.floor(p/s)%w)*c+i%c
      assert.equal(Math.round(values[i]*255),images[1][idx])
    }
    row+=values.length/(w*s*c)
  }})
  assert.equal(row,h*s)
  console.log('Temporal 4x SR overlap and streamed output rows passed')
}

{
  const {independentBrve}=await import('../assets/rt/brve-pipeline.js')
  const history=[],inputs=[]
  let invalid=false
  const open=async(_,backend)=>{
    history.push(backend)
    let step=0
    return {ort:{Tensor:class {constructor(type,data){this.data=data} dispose(){}}},
      verify(){},session:{inputNames:['frames'],outputNames:['result'],
      release(){history.push('close '+backend)},
      async run(feeds){
        assert.deepEqual(Object.keys(feeds),['frames'])
        const data=feeds.frames.data
        const values=new Float32Array(65536)
        if(backend==='wasm')inputs.push(data.slice())
        else{
          assert.deepEqual(data,inputs[step])
          values[0]=invalid?NaN:[.001,.005,.01][step]
        }
        data.fill(0)
        step++
        return {result:{type:'float32',dims:[1,128,128,4],getData:()=>values,dispose(){values.fill(0)}}}
      }}}
  }
  let frames,steps
  const connect=async()=>({
    forward(runtime,data){
      if(!steps)frames={data}
      assert.equal(frames.data,data)
      steps=(steps||0)+1
    },
    input(){assert.equal(steps,7);steps=0;return frames},
    close(){history.push('bridge')}
  })
  const run=()=>independentBrve(null,()=>{},open,(_,part)=>part,connect)
  const q=await run()
  assert.deepEqual(history,['wasm','close wasm',...Array(8).fill('webgpu'),...Array(8).fill('close webgpu'),'bridge'])
  assert.deepEqual(q.samples.map(s=>s.over),[0,1,1])
  assert.equal(q.over,2)
  assert.equal(q.total,196608)
  assert.equal(q.maxError,Math.fround(.01))
  assert.equal(q.checked,3)
  assert.equal(q.result,undefined)
  invalid=true
  await assert.rejects(run(),/Neplatné hodnoty/)
  assert.equal(history.at(-1),'bridge')
  console.log('BRVE direct test preserves raw drift, rejects NaN and closes independent sessions')
}

{
  const {probeFusion}=await import('../assets/rt/temporal.js')
  const split={channels:28,verifyEvery:false}
  const log=[]
  let bad=0
  async function create(bytes,gpu,disable,open,parts,reuse,diagnostic){
    if(gpu){
      assert.equal(parts,split)
      assert.equal(diagnostic,false)
      assert.equal(log.at(-1),'closed CPU')
    }
    let count=0
    return {
      async run(input,output,data){
        log.push([gpu,++count,data[3]])
        const result=new Float32Array(65536)
        if(gpu&&count===5)result[65535]=bad
        return result
      },
      close(){log.push(gpu?'closed GPU':'closed CPU')}
    }
  }
  const check=()=>probeFusion(null,split,undefined,create)
  assert.equal((await check()).checked,5)
  assert.deepEqual(log.slice(0,5).map(x=>x[2]),log.slice(6,11).map(x=>x[2]))
  for(const delta of [.004,NaN]){
    bad=delta
    await assert.rejects(check(),Number.isNaN(delta)?/Neplatné/:/vzorek 5/)
    assert.equal(log.at(-1),'closed GPU')
  }
  console.log('BRVE fusion checks five independent references and rejects drift')
}

{
  const {recurrent,centreTile,probeClip}=await import('../assets/rt/brve-clip.js')
  const {default:{names:[raw,features,initial,shifted]}}=await import('../assets/rt/brve-clip-recipe.js')
  const plane=65536,width=plane*6
  const tile=centreTile({w:4,h:4,black:0,white:16,at:(x,y)=>4*y+x})
  assert.deepEqual([...tile.slice(0,4)],[0,1/16,4/16,5/16])
  assert.deepEqual([...tile.slice(-4)],[10/16,11/16,14/16,15/16])
  await assert.rejects(probeClip(null,[],51),/délka/)
  await assert.rejects(probeClip(null,[{}],3),/alespoň/)
  for(const n of [3,5,7,10,25,50]){
    let steps=0,batches=0
    const frames=Array.from({length:n},(_,i)=>new Float32Array(plane).fill(i+1))
    const result=await recurrent(frames,input=>{
      batches++
      const f=new Float32Array(width*3)
      for(let j=0;j<3;j++)f[j*width]=input[j*plane]
      return {[raw]:input,[features]:f,[initial]:f}
    },state=>{
      const a=++steps
      assert.equal(state[2*width],a+2)
      if(a>1)assert.equal(state[0],a+100)
      const next=new Float32Array(width*3)
      next[0]=a
      next[width]=a+101
      next[2*width]=a+202
      return next
    },batch=>{
      const y=new Float32Array(plane*3)
      for(let j=0;j<3;j++){
        y[j*plane]=batch[shifted][j*width]
        y[j*plane+plane/4]=batch[features][j*width]
      }
      return y
    })
    assert.equal(batches,Math.ceil(n/3))
    assert.equal(steps,n-2)
    assert.equal(result.length,n)
    for(const [i,y] of result.entries()){
      assert.equal(y[0],i+1+(i===n-1?200:i===n-2?100:0))
      assert.equal(y[1],i+1)
    }
  }
  console.log('BRVE clip state, frame order, remainder and Bayer alignment passed')
}
{
  const {mosaic,packJpeg}=await import('../assets/rt/brve-jpeg.js')
  const sensor=mosaic(Uint8Array.of(255,0,0,255,0,128,0,255,0,64,0,255,0,0,255,255),2,2)
  assert.equal(sensor.at(0,0),1)
  assert.ok(Math.abs(sensor.at(1,0)-.21586)<.00001)
  assert.ok(Math.abs(sensor.at(0,1)-.05127)<.00001)
  assert.equal(sensor.at(1,1),1)
  const odd=mosaic(Uint8Array.of(255,0,255,255),1,1)
  assert.deepEqual([odd.at(0,0),odd.at(1,0),odd.at(0,1),odd.at(1,1)],[1,0,0,1])
  await assert.rejects(packJpeg([{name:'1.jpg'},{name:'2.jpeg'}]),/jeden nebo tři/)
  await assert.rejects(packJpeg([{name:'1.jpg'},{name:'2.jpeg'},{name:'3.dng'}]),/Nemíchej/)
  await assert.rejects(packJpeg([{name:'1.jpg',size:43*1048576}]),/42 MiB/)
  console.log('BRVE JPEG mosaic and input checks passed')
}
{
  const {negatives}=await import('../assets/rt/sequence-video.js')
  const one={name:'1.JPG',size:1},two={name:'2.jpeg',size:1}
  await assert.rejects(negatives([one],25).next(),/alespoň dvě/)
  await assert.rejects(negatives([one,{name:'2.dng'}],25).next(),/Nemíchej/)
  await assert.rejects(negatives([one,one],25).next(),/pojmenované/)
  await assert.rejects(negatives([one,two],61).next(),/FPS/)
  await assert.rejects(negatives([one,{...two,size:43*1048576}],25).next(),/42 MiB/)
  console.log('BRVE JPEG video input checks passed')
}

{
  const {checkPatch}=await import('../assets/rt/brve-sparse.js')
  const patch=(ids,x,n=8)=>checkPatch(Int32Array.from(ids),Float32Array.from(x),n)
  assert.deepEqual([...patch([1,2,3,7],[-.00001,0,-0,.00009]).indices],[1,2,3,7])
  assert.ok(Object.is(patch([0],[-0]).updates[0],-0))
  assert.equal(patch([2],[.4]).updates.length,1)
  for(const ids of [[],[-1],[8],[2,2],[4,2]])assert.throws(()=>patch(ids,ids))
  for(const a of [[],[NaN],[Infinity],[-Infinity]])assert.throws(()=>patch([0],a))
  assert.throws(()=>patch([0],[1],0))
  assert.throws(()=>checkPatch(new Int32Array(1048577),new Float32Array(1048577),1048577))
  console.log('BRVE compact patch bounds, lengths, signed zeros and invalid values passed')
}

{
  const {canvasContrast,afterModel}=await import('../assets/live/effects.js')
  const tone={gamma:1.05,ev:1.5,gain:89,brightness:-4}
  for(const [w,h] of [[11,7],[2048,1027]]){
    const rgba=Uint8ClampedArray.from({length:w*h*4},(_,i)=>
      i%4===3?255:(i%113)+(i>=w*1024*4?120:0))
    const expected=rgba.slice()
    afterModel(expected,null,{contrast:true,color:'rgb',tone})
    let peak=0
    canvasContrast({
      getImageData(x,y,width,height){
        const data=rgba.slice(y*w*4,(y+height)*w*4)
        peak=Math.max(peak,data.length)
        return {data}
      },
      putImageData({data},x,y){rgba.set(data,y*w*4)}
    },w,h,tone)
    assert.ok(peak<=8*1024*1024)
    assert.deepEqual(rgba,expected)
  }
  console.log('Global photo contrast matches full-frame bytes with bounded readback')
}

{
  const {connect}=await import('../assets/live/devices.js')
  let opens=0,stops=0,track
  const devices={
    async getUserMedia(){
      opens++
      track={readyState:'live',label:'rear',stop(){stops++}}
      const tracks=[track]
      return {getTracks:()=>tracks,getVideoTracks:()=>tracks}
    },
    async enumerateDevices(){if(opens===1)track.readyState='ended';return []}
  }
  const picked=await connect(devices,'environment',null,()=>true,()=>{})
  assert.equal(picked.track.readyState,'live')
  assert.deepEqual([opens,stops],[2,1])
  picked.track.stop()
  console.log('Disconnected camera retired before publishing the lens')
}

{
  let reads=0
  const raw={black:0,white:1023,at(x,y){reads++;return (x+y)%1024}}
  const shape=[1,3,128,128,4],plane=128*128*4
  const scratch={}
  for(const repeat of [true,false]){
    const sensors=repeat?[raw,raw,raw]:[raw,{...raw},{...raw}]
    reads=0
    await blendFrames({shape,sensors},async tile=>{
      assert.deepEqual(tile.subarray(0,plane),tile.subarray(plane,2*plane))
      assert.deepEqual(tile.subarray(0,plane),tile.subarray(2*plane))
      return tile.subarray(plane,2*plane)
    },()=>{},{scratch})
    assert.equal(reads,repeat?plane:3*plane)
    scratch.tile.fill(NaN)
  }
  console.log('Repeated BRVE input normalized once without mixing separate frames')
}

{
  const {exportGraph}=await import('../assets/rt/checked-graph.js')
  const previous={GPUBufferUsage:globalThis.GPUBufferUsage,GPUMapMode:globalThis.GPUMapMode}
  globalThis.GPUBufferUsage={STORAGE:1,COPY_SRC:2,COPY_DST:4,MAP_READ:8}
  globalThis.GPUMapMode={READ:1}
  let allocated=0,destroyed=0,mapped=0,unmapped=0,disposed=0
  const device={
    createBuffer({size}){
      allocated++
      return {data:new Float32Array(size/4),destroy(){destroyed++},
        async mapAsync(){mapped++},getMappedRange(){return this.data.buffer},unmap(){unmapped++}}
    },
    createCommandEncoder(){return {
      copyBufferToBuffer(src,a,dst,b,size){assert.equal(size,src.data.byteLength);dst.data.set(src.data)},
      finish(){return {}}
    }},
    queue:{writeBuffer(buffer,offset,data){buffer.data.set(data)},submit(){}}
  }
  class Tensor{
    static fromGpuBuffer(buffer,{dims,dataType}){
      return {buffer,dims,type:dataType,dispose(){disposed++}}
    }
  }
  const graph=await exportGraph('fast',true,false,async(_,backend)=>{
    assert.equal(backend,'webgpu')
    return {ort:{Tensor,env:{webgpu:{device}}},verify(){},session:{release(){},
      async run({frames},{result}){
        result.buffer.data[0]=frames.buffer.data[0]*2
        return {result}
      }}}
  },null,true)
  try{
    for(let i=1;i<=128;i++){
      const result=await graph.runTile('frames','result',Float32Array.of(i),[1],[1])
      assert.equal(result[0],2*i)
    }
  }finally{
    await graph.close()
    for(const [key,value] of Object.entries(previous)){
      if(value===undefined)delete globalThis[key]
      else globalThis[key]=value
    }
  }
  assert.deepEqual([allocated,destroyed,disposed,mapped,unmapped],[3,3,2,128,128])
  console.log('FastLLVE reuses and frees both GPU tensors and the staging buffer')
}

import {inspectDng} from '../assets/lab/dng-check.js'
{
  const sample=(n,extra=[])=>({name:n+'.dng',size:3072,arrayBuffer:async()=>sensorFixture(12,true,true,true,extra)})
  const triple=[sample(1),sample(2),sample(3)]
  const info=(await inspectDng(triple)).join('\n')
  assert.match(info,/12 bitů · RGGB/)
  assert.match(info,/BRVE LLRVD · vstup vyhovuje/)
  assert.match(info,/BRVE video · strany/)
  const single=(await inspectDng([sample(1)])).join('\n')
  assert.match(single,/SID Sony s původními vahami · vstup vyhovuje/)
  assert.match(single,/SID pro vlastní ONNX · strany/)
  await assert.rejects(inspectDng([sample(1,[[259,3,7]])]),/SOF3/)
  await assert.rejects(inspectDng([sample(1)],[],AbortSignal.abort()),{name:'AbortError'})
  const cut=sample(4,[[50829,3,0,0,16,16]])
  assert.match((await inspectDng([sample(1),cut])).join('\n'),/Snímek 2 má jiný/)
  assert.match((await inspectDng([sample(1)],[['bias',cut]])).join('\n'),/bias má odlišnou/)
}

// Independently encoded 8 × 4 ramp, imagecodecs.ljpeg_encode predictor 6.
{
  const {decodeLossless}=await import('../assets/lab/lossless.js')
  const bytes=Buffer.from('ffd8ffc4001700010101010000000000000000000000000301040cffc3000b0c0004000801001100ffda0008010000060000e7ff00b6db6e84444444d08888889a11111110ffd9','hex')
  const out=new Uint16Array(32)
  decodeLossless(bytes,8,4,12,out,8,0,0)
  assert.deepEqual([...out],Array.from({length:32},(_,i)=>i))
  assert.throws(()=>decodeLossless(bytes.subarray(0,-2),8,4,12,out,8,0,0))
  assert.throws(()=>decodeLossless(bytes,4,8,12,out,8,0,0))
  const raw=readCFA(sensorFixture(12,true,true,true,[[50829,3,0,0,16,16]]),'Light')
  const full=calibrateCFA(raw,{},true),small=calibrateCFA(raw,{},true,4)
  assert.equal(small.bin,4)
  assert.equal(small.w,4)
  for(const [k,plane] of small.channels.entries()){
    const src=full.channels[k]
    for(let i=0;i<16;i++){
      const n=(i>>2)*16+2*(i%4)
      assert.equal(plane[i],(src[n]+src[n+1]+src[n+8]+src[n+9])/4)
    }
  }
  assert.throws(()=>calibrateCFA(readCFA(sensorFixture(12,true,true,true),'X'),{},false,4),/čtyřmi/)
}

{
  const {stripPlane,assemble}=await import('../assets/lab/full-fits.js')
  const w=1025,h=517
  const frames=[]
  for(const delta of [0,1]){
    const dst=stripPlane(w,h,true)
    for(let i=0;i<w*h;i++)dst.pixel(4*i,i+delta,2*i,3*i)
    frames.push(dst.finish().body)
  }
  for(const n of [1,2]){
    const file=await assemble(frames.slice(0,n),w,h,true,'png',()=>{})
    const img=readFits(await file.arrayBuffer())
    assert.equal(file.size%2880,0)
    assert.equal(img.bitpix,n===1?-32:-64)
    for(const i of [0,w-1,w,255*w,256*w,511*w,w*h-1]){
      const j=(h-1-Math.floor(i/w))*w+i%w
      assert.deepEqual(img.channels.map(c=>c[j]),[i+(n-1)/2,2*i,3*i])
    }
  }
  console.log('Full FITS odd dimensions, vertical order, RGB planes and exact mean passed')
}

{
  const {fullExport}=await import('../assets/lab/fits.js')
  const render=async(files,opt={})=>{
    const result=await fullExport(files,{full:true,...opt},false,()=>{})
    return readFits(await result.blob.arrayBuffer())
  }
  const masters={bias:fits([1,1]),dark:fits([2,2]),flat:fits([2,4])}
  const out=await render([fits([12,32])],masters)
  assert.equal(out.bitpix,-64)
  assert.equal(out.at(0),20)
  assert.equal(out.at(1),20)
  assert.ok(Number.isNaN((await render([fits([12,32])],{flat:fits([0,2])})).at(0)))
  await assert.rejects(render([fits([12,32])],{dark:fits([1,1],2)}),/EXPTIME/)
  await assert.rejects(render([fits([1,2]),fits([1,2],2)]),/EXPTIME/)
  await assert.rejects(render([fits([1,2])],{flat:fits([1])}),/rozměry/)
  const shift=await render([fits(field,1,64),fits(moved,1,64)],{align:true})
  assert.equal(shift.at(11*64+12),330)
  assert.equal(shift.at(13*64+14),0)
  const turn=new Float32Array(4096)
  field.forEach((v,i)=>turn[(i%64)*64+63-(i>>6)]=v)
  const spin=await render([fits(field,1,64),fits(turn,1,64)],{align:true})
  assert.equal(spin.at(11*64+12),330)
  await assert.rejects(render([fits(field,1,64),fits(new Float32Array(4096),1,64)],{align:true}),/hvězd/)
  console.log('Native full FITS calibration, shift, rotation, invalid flat and mismatch guards passed')
}

{
  assert.deepEqual(nativeShape('brve',3,8000,6500).input,[1,3,3250,4000,4])
  assert.deepEqual(nativeShape('brve',3,16384,12288).input,[1,3,6144,8192,4])
  assert.throws(()=>nativeShape('brve',3,16384,13000))
  assert.throws(()=>nativeShape('two-shots',1,8000,6500))
  const {sidBands}=await import('../assets/lab/sid.js')
  const sensor={w:1024,h:1056,order:[0,1,1,2],black:[64,60,62,61],white:4095,
    at:(x,y)=>(x*9+y*17)%4096}
  for(const simd of [true,false]){
    const chunks=[...sidBands(sensor,2,simd)]
    assert.ok(chunks.length>1)
    const actual=new Float32Array(await new Blob(chunks.map(x=>x.data)).arrayBuffer())
    assert.deepEqual(actual,packSid(sensor,2,simd).data)
    sensor.blackAt=(x,y)=>60+(x+y)%11
    sensor.maxBlack=70
  }
  console.log('SID strip tensor order and BRVE native dimension limits passed')
}

{
  const {asRGGB,restoreBand}=await import('../assets/rt/bayer.js')
  const masks=['0112','1021','1201','2110']
  for(const [i,mask] of masks.entries()){
    const raw={w:6,h:8,order:[...mask].map(Number),identity:mask,black:[11,12,13,14],
      at:(x,y)=>10*y+x,blackAt:(x,y)=>100*x+y}
    const view=asRGGB(raw)
    if(!i)assert.equal(view,raw)
    assert.equal(view.identity,mask)
    assert.deepEqual(view.order,[0,1,1,2])
    for(let y=0;y<8;y++)for(let x=0;x<6;x++){
      const u=i&1?5-x:x,v=i&2?7-y:y
      assert.equal(view.at(x,y),raw.at(u,v))
      assert.equal(view.blackAt(x,y),raw.blackAt(u,v))
      assert.equal(view.black[2*(y%2)+x%2],raw.black[2*(v%2)+u%2])
    }
    for(const c of [3,4]){
      const out=new Float32Array(6*8*c)
      for(const [y,n] of [[0,3],[3,3],[6,2]]){
        const band=Float32Array.from({length:6*n*c},(_,k)=>view.at(Math.floor(k/c)%6,y+Math.floor(k/(6*c)))*10+k%c)
        out.set(band,restoreBand(band,6,8,c,y,view)*6*c)
      }
      out.forEach((v,k)=>assert.equal(v,raw.at(Math.floor(k/c)%6,Math.floor(k/(6*c)))*10+k%c))
    }
  }
  assert.throws(()=>asRGGB({w:4,h:3,order:[0,1,1,2]}))
  assert.throws(()=>asRGGB({w:4,h:4,order:[1,1,0,2]}))
  for(const code of [52546,50002])
    assert.throws(()=>readCFA(sensorFixture(12,true,true,true,[[259,3,code]]),'DNG'),/JPEG XL/)
}
{
  const {packSequence}=await import('../assets/rt/sequences.js')
  function file(name,mask){
    const buf=sensorFixture(12,true,true,true)
    const d=new DataView(buf)
    for(let i=362;i<362+12*d.getUint16(360,true);i+=12)
      if(d.getUint16(i,true)===33422)new Uint8Array(buf,i+8,4).set(mask)
    return {name:name+'.dng',size:buf.byteLength,arrayBuffer:async()=>buf}
  }
  for(const pattern of ['1021','1201','2110']){
    const series=[1,2,3].map(n=>file(n,[...pattern].map(Number)))
    const report=(await inspectDng(series.slice(0,1))).join('\n')
    assert.match(report,/SID Sony s původními vahami · vstup vyhovuje/)
    assert.match(report,/SID · export tenzoru · vyžaduje RGGB/)
    assert.match((await inspectDng(series)).join('\n'),/BRVE LLRVD · vstup vyhovuje/)
    const packed=await packSequence('brve',series,false,true)
    assert.deepEqual(packed.sensors[0].order,[0,1,1,2])
    series[1]=file(2,[0,1,1,2])
    await assert.rejects(packSequence('brve',series,false,true),/stejný snímač/)
  }
  console.log('Four Bayer masks, band orientation, black levels, mixed series and JPEG XL diagnostics passed')
}

{
  const {checkXL}=await import('../assets/lab/jxl.js')
  const header=Uint8Array.from([255,10,215,96,80,220,8,8])
  checkXL(header,128,96,12)
  assert.throws(()=>checkXL(header,128,96,10),/JPEG XL/)
  assert.throws(()=>checkXL(header,126,96,12),/JPEG XL/)
  assert.throws(()=>checkXL(header.subarray(0,3),128,96,12),/JPEG XL/)
  assert.throws(()=>checkXL(header,4096,4096,12),/limit/)
  const lossy=sensorFixture(12,true,true,true,[[259,3,52546],[52553,5,1,2]])
  assert.throws(()=>readCFA(lossy,'test',{decode:true,metadata:true}),/Ztrátový/)
}

{
  const cm=[1,0,0,0,1,0,0,0,1]
  const fm=[43607,38507,14308,22250,71688,6062,1393,9710,71418]
  const tag=(id,a,d)=>[id,10,...a.flatMap(v=>[v,d])]
  const common=[tag(50721,cm,1),tag(50722,cm,1),[50778,3,17],[50779,3,21]]
  const file=(name,tags,le=true)=>({name,size:1100,arrayBuffer:async()=>sensorFixture(12,le,false,false,[...common,...tags])})
  const xy=file('10.dng',[[50729,5,1,5,2,5],tag(50965,fm,100000)],false)
  const neutral=file('2.dng',[[50728,5,1,2,1,1,1,1]])
  const invalid=file('1.dng',[[50728,5,1,2,1,1,1,1],tag(50965,cm,1)])
  const report=(await inspectDng([neutral,xy,invalid])).join('\n')
  assert.match(report,/Barvy BRVE PNG · 10.dng · ForwardMatrix2 · AsShotWhiteXY/)
  assert.match(report,/Barvy BRVE video · 1.dng · nedostupné/)
  assert.match(report,/BRVE LLRVD · vstup vyhovuje/)
  assert.match((await inspectDng([neutral])).join('\n'),/ColorMatrix2 · AsShotNeutral/)
  assert.equal(readCFA(await xy.arrayBuffer(),'test').colorProfile().index,2)
  console.log('DNG profile selection, invalid profile isolation and white point passed')
}

{
  const {fullExport,readFits}=await import('../assets/lab/fits.js')
  const crop=[[50829,3,2,2,18,18]]
  for(const bits of [10,12,14,16])for(const le of [true,false]){
    const bytes=sensorFixture(bits,le,true,true,crop)
    const raw=readCFA(bytes,'light')
    const {windowed,calibrateFile}=await import('../assets/lab/bayer-file.js')
    const source=new Blob([bytes])
    const lazy=windowed(readCFA(bytes,'light',{source}))
    const img=await calibrateFile(lazy,{},true,8)
    assert.deepEqual(img.channels,calibrateCFA(raw,{},true,8).channels)
    const strips=sensorFixture(bits,le,false)
    const stripe=windowed(readCFA(strips,'test',{source:new Blob([strips])}))
    assert.deepEqual((await calibrateFile(stripe,{},true,2)).channels,
      calibrateCFA(readCFA(strips,'test'),{},true,2).channels)
    assert.equal(img.w,2)
    const file=Object.assign(new Blob([bytes]),{name:'sample.dng'})
    const result=await fullExport([file],{cfa:true},false,()=>{})
    const fit=readFits(await result.blob.arrayBuffer())
    assert.equal(fit.bayer,"'GBRG'")
    assert.equal(result.blob.size,5760)
    for(let y=0;y<16;y++)for(let x=0;x<16;x++)
      assert.equal(fit.at((15-y)*16+x),raw.at(x,y)-raw.black[2*(y%2)+x%2])
    const ref=calibrateCFA(raw,{},true,2)
    for(let c=0;c<3;c++)for(let i=0;i<4;i++){
      let total=0
      for(let j=0;j<16;j++)total+=ref.channels[c][(i>>1)*32+(i%2)*4+(j>>2)*8+j%4]
      assert.equal(img.channels[c][i],total/16)
    }
  }
}

{
  const {calibrateFile}=await import('../assets/lab/bayer-file.js')
  const frame=at=>({w:4096,h:264,white:65535,black:0,order:[0,1,1,2],exposure:2,identity:'camera',at})
  const light=frame(()=>900)
  const masters={bias:frame(()=>10),dark:frame(()=>100),flat:frame((x,y)=>y<256?110:210)}
  const mean=(256*100+8*200)/264
  const values=(await calibrateFile(light,masters,false,8)).values
  assert.equal(values[0],Math.fround(800*mean/200))
  assert.equal(values.at(-1),Math.fround(800*mean/100))
  const bands=[]
  await calibrateFile(light,masters,false,1,bytes=>bands.push(new DataView(bytes)))
  assert.equal(bands.length,2)
  assert.equal(bands[0].getFloat32(0),values[0])
  assert.equal(bands[1].getFloat32(bands[1].byteLength-4),values.at(-1))
  masters.dark.exposure=1
  await assert.rejects(calibrateFile(light,masters,false,1,()=>{}),/EXPTIME/)
}

{
  const {fullExport}=await import('../assets/lab/fits.js')
  const file=Object.assign(new Blob([sensorFixture(16,true,false)]),{name:'sample.dng'})
  const saved=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  let aborted=false
  try{
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{storage:{estimate:async()=>({quota:2**30,usage:0})}}})
    const handle={createWritable:async()=>({
      async write(){throw Object.assign(Error('quota'),{name:'QuotaExceededError'})},
      async abort(){aborted=true}
    })}
    const run=options=>fullExport([file],{cfa:true,...options},false,()=>{})
    const retried=await run({handle})
    assert.equal(aborted,true)
    assert.deepEqual(await retried.blob.arrayBuffer(),await (await run({})).blob.arrayBuffer())
    await assert.rejects(run({rgb:true}),/vypni RGB/)
  }finally{
    if(saved)Object.defineProperty(globalThis,'navigator',saved)
    else delete globalThis.navigator
  }
}

// A small, independently encoded SOF3 strip repeated in a sparse large file.
// Force the streaming path and test cropped reads across a strip boundary.
{
  const {openBayer}=await import('../assets/lab/bayer-file.js')
  const bytes=Buffer.from('ffd8ffc4001700010101010000000000000000000000000301040cffc3000b0c0004000801001100ffda0008010000060000e7ff00b6db6e84444444d08888889a11111110ffd9','hex')
  const header=sensorFixture(12,true,false,false,[[259,3,7],[50829,3,2,2,6,6]])
  const d=new DataView(header)
  for(let i=10;i<10+12*d.getUint16(8,true);i+=12){
    const tag=d.getUint16(i,true)
    if([256,257,278].includes(tag))d.setUint32(i+8,tag===278?4:8,true)
    if(tag===273||tag===279){
      const offset=d.getUint32(i+8,true)
      d.setUint32(offset,tag===273?1024:bytes.length,true)
      d.setUint32(offset+4,tag===273?1200:bytes.length,true)
    }
  }
  const file={name:'sparse.dng',size:129*1048576,slice(start,end){
    if(!start)return new Blob([header])
    assert.equal(end-start,bytes.length)
    return new Blob([bytes])
  }}
  const raw=await openBayer(file,'test')
  for(const [y,n] of [[1,2],[0,4],[2,2]]){
    await raw.load(y,n)
    for(let j=y;j<y+n;j++)for(let x=0;x<4;x++)assert.equal(raw.at(x,j),8*((j+2)%4)+2+x)
  }
  const short={...file,slice:(start,end)=>start?new Blob([bytes.subarray(2)]):file.slice(start,end)}
  await assert.rejects((await openBayer(short,'test')).load(0,4),/Neúplný blok/)
}

{
  const {meanSensor,calibrateFile}=await import('../assets/lab/bayer-file.js')
  const sensor=at=>({w:4,h:2,identity:'same',exposure:2,white:1000,black:10,at})
  const a=sensor(x=>[30,1000,10,NaN][x])
  const b=sensor(x=>[31,90,1000,1000][x])
  const full=meanSensor([a,b])
  let samples
  await calibrateFile(full,{dark:sensor(()=>20)},false,1,buf=>{
    samples=Array.from({length:8},(_,i)=>new DataView(buf).getFloat32(i*4))
  })
  assert.deepEqual(samples,[10.5,70,-10,NaN,10.5,70,-10,NaN])
  assert.throws(()=>meanSensor([a,{...b,identity:'other'}]),/shodný/)
  assert.throws(()=>meanSensor([a,{...b,exposure:1}]),/EXPTIME/)
}
{
  const {floatOutput}=await import('../assets/rt/float-output.js')
  const result=new Uint8Array(12)
  let aborted=0,closed=0
  const handle={
    async createWritable(){return {
      async write({position,data}){await Promise.resolve();result.set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength),position)},
      async abort(){aborted++},async close(){closed++}
    }},
    async getFile(){return new Blob([result])}
  }
  for(const reverse of [true,false]){
    const values=Float32Array.of(1,2,3)
    const out=await floatOutput(handle,12,reverse,async write=>{
      for(const row of reverse?[1,0]:[0,1])await write(values.subarray(row,row?3:1),row*4)
      return {}
    })
    assert.deepEqual(new Float32Array(await out.blob.arrayBuffer()),values)
  }
  await assert.rejects(floatOutput(handle,12,false,write=>write(Float32Array.of(1),4)),/Nesouvislé/)
  await assert.rejects(floatOutput(handle,12,false,write=>write(Float32Array.of(1),0)),/Neúplný/)
  assert.deepEqual([closed,aborted],[2,2])
}

{
  const {exportReport,storageLines,reportLabel}=await import('../assets/lab/export-report.js')
  const quota=32*1048576+5760
  const lines=await storageLines(8,8,['FITS','SID RGB'],{estimate:async()=>({quota,usage:0})})
  assert.match(lines[1],/stačí/)
  assert.doesNotMatch(lines[1],/nestačí/)
  const short=await storageLines(8,8,['FITS'],{estimate:async()=>({quota,usage:1})})
  assert.match(short[1],/nestačí/)
  const denied=await storageLines(8,8,['FITS'],{estimate:async()=>{throw Error('denied')}})
  assert.match(denied[0],/není dostupná/)
  const r=exportReport('BRVE RAW',[{size:100,name:'secret.dng'}],{
    shape:[1,8,16,4],disk:true,blob:{size:2048},png:{size:70},logs:['secret'],name:'private'
  },3456.7)
  assert.deepEqual(r,{format:'BRVE RAW',inputs:1,inputBytes:100,used:1,width:16,height:8,channels:4,
    outputBytes:2048,pngBytes:70,storage:'OPFS',elapsedMs:3457})
  assert.match(reportLabel(r),/OPFS/)
}
