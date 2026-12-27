import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {imageSpec,inspectModel,readCustom,matchRuntime,codec,maxBytes} from '../assets/live/custom.js'

// Build just the metadata being read. No graph implementation or weights.
function metadata({outChannels=3,outputs=1,width=48,type=0}={}) {
  const b=new ArrayBuffer(768),v=new DataView(b)
  const put=(p,n)=>v.setUint32(p,n,true)
  const ref=(p,t)=>put(p,t-p)
  let cursor=8
  const allocate=n=>{const p=cursor;cursor+=(n+3)&~3;return p}
  const table=keys=>{
    const len=2*(Math.max(...keys)+3),vt=allocate(len),t=allocate(4+keys.length*4)
    v.setUint16(vt,len,true)
    v.setUint16(vt+2,4+keys.length*4,true)
    put(t,t-vt)
    const fields={}
    keys.forEach((key,i)=>{
      const offset=4+4*i
      v.setUint16(vt+4+key*2,offset,true)
      fields[key]=t+offset
    })
    return {t,...fields}
  }
  const vector=(p,data)=>{
    const start=allocate(4+data.length*4)
    ref(p,start)
    put(start,data.length)
    data.forEach((n,i)=>put(start+4+4*i,n))
    return start+4
  }
  const model=table([0,2])
  ref(0,model.t)
  put(4,0x334c4654)
  put(model[0],3)
  const graphs=vector(model[2],[0]),graph=table([0,1,2])
  ref(graphs,graph.t)
  vector(graph[1],[0])
  vector(graph[2],Array(outputs).fill(1))
  const tensors=vector(graph[0],[0,0])
  for(const [i,c] of [3,outChannels].entries()) {
    const t=table([0,1])
    ref(tensors+i*4,t.t)
    vector(t[0],[1,32,width,c])
    put(t[1],type)
  }
  return b.slice(0,cursor)
}

assert.throws(()=>inspectModel(new ArrayBuffer(24)),/TFL3/)
assert.throws(()=>inspectModel(metadata({outputs:2})),/jeden obrazový/)
assert.throws(()=>inspectModel(metadata({outChannels:24})),/kanály/)
assert.throws(()=>inspectModel(metadata({width:1025})),/1024/)
assert.throws(()=>inspectModel(metadata({type:2})),/float32/)
const bytes=metadata()
assert.throws(()=>inspectModel(bytes.slice(0,bytes.byteLength-4)),/strukturu/)
await assert.rejects(readCustom({size:maxBytes+1}),/128 MiB/)
const {spec}=await readCustom(new Blob([bytes]))
assert.equal(spec.hash,createHash('sha256').update(new Uint8Array(bytes)).digest('hex'))
assert.deepEqual(spec.input.shape,[1,32,48,3])
assert.equal(spec.output.layout,'NHWC')
const model={getInputDetails:()=>[spec.input],getOutputDetails:()=>[spec.output]}
matchRuntime(model,spec)
assert.throws(()=>matchRuntime({...model,getOutputDetails:()=>[]},spec),/nesouhlasí/)
assert.throws(()=>imageSpec([2,4,4,3],'float32'),/dávku/)
assert.throws(()=>imageSpec([1,4,4,3],'int8',0,0),/škála/)
assert.throws(()=>imageSpec([1,4,4,3],'int8',.5,-153),/škála/)

const raw=new Uint8ClampedArray([40,123,246,255,255,0,36,255])
for(const shape of [[1,4,6,3],[1,3,4,6]]) {
  for(const [type,scale,zero,range] of [
    ['float32',1,0,'unit'],['float32',1,0,'signed'],['float32',1,0,'byte'],
    ['uint8',undefined,undefined,'byte'],['uint8',1/255,0,'unit'],
    ['int8',1/255,-128,'unit'],['int8',2/255,0,'signed']
  ]) {
    const t=imageSpec(shape,type,scale,zero)
    if(type!=='float32')assert.equal(t.range,range)
    for(const order of ['rgb','bgr']) {
      const o=codec({input:t,output:t},{inRange:range,outRange:range,order})
      const image=raw.slice()
      const tensor=o.pack(image,2,1)
      if(type==='float32'&&range==='signed')assert.equal(tensor[0],-1)
      if(type==='float32'&&range==='byte')assert.equal(tensor[t.layout==='NHWC'?24:8],order==='rgb'?40:246)
      image.fill(0)
      o.unpack(image,2,1,tensor)
      assert.ok(image.every((v,i)=>i%4===3||Math.abs(raw[i]-v)<=1))
    }
  }
}
const gray=imageSpec([1,4,6,1],'float32')
const g=codec({input:gray,output:gray},{inRange:'unit',outRange:'unit',order:'rgb'})
const values=g.pack(raw,2,1)
const result=g.unpack(raw.slice(),2,1,values)
assert.equal(result[0],Math.round(.299*40+.587*123+.114*246))
assert.equal(result[0],result[1])
assert.equal(result[1],result[2])
values[8]=NaN
assert.throws(()=>g.unpack(raw,2,1,values),/neplatné hodnoty/)
assert.throws(()=>g.unpack(raw,2,1,new Uint8Array(24)),/očekávanému/)
console.log('Custom image metadata, rejection, layouts, color, normalization and quantization OK')

// Optionally inspect actual local exports without committing them.
if(process.argv[1]?.endsWith('/custom.mjs')) {
  for(const file of process.argv.slice(2)) {
    const {spec:s}=await readCustom(new Blob([readFileSync(file)]))
    console.log(s.hash,s.input.dtype,s.input.shape,'->',s.output.dtype,s.output.shape)
  }
}

// Live float32 RGB path must match generic manual normalization exactly,
// also after changing aspect ratio and reusing a formerly full tensor.
for(const order of ['rgb','bgr']){
  const opts={inRange:'unit',outRange:'unit',order}
  const fast=codec(spec,opts)
  const ref=codec(spec,{...opts,manual:{inScale:255,inOffset:0,outScale:255,outOffset:0}})
  for(const [w,h] of [[48,32],[17,32],[48,19]]){
    const rgba=Uint8ClampedArray.from({length:w*h*4},(_,i)=>(i*31)%256)
    const values=fast.pack(rgba,w,h)
    assert.deepEqual(values,ref.pack(rgba,w,h))
    const result=Float32Array.from(values,(_,i)=>(i%513-100)/255)
    assert.deepEqual(fast.unpack(rgba.slice(),w,h,result),ref.unpack(rgba.slice(),w,h,result))
    result.fill(NaN)
    assert.throws(()=>fast.unpack(rgba,w,h,result),/neplatné hodnoty/)
  }
}
