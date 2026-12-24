import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {readWeights,resizeMirnet,modelType} from '../assets/live/models.js'

const [, ,zeroFile,mirFile]=process.argv
const read=path=>readFileSync(path)
const rt=(await WebAssembly.instantiate(read('assets/live/preview.wasm'))).instance.exports
assert.throws(()=>modelType(42))
assert.equal(modelType(138883205),'mir')
assert.equal(modelType(37236000),'mir')
assert.equal(modelType(336156),'zero')
await assert.rejects(readWeights(new Blob([new Uint8Array(336156)])),/SHA-256/)
rt.prepare()
const plane=(w,h)=>new Uint8Array(rt.memory.buffer,rt.image_ptr(),w*h*4)
assert.equal(rt.preview(641,1,64),0)
assert.equal(rt.preview(1,1,513),0)
assert.equal(rt.preview(0,480,64),0)
for(const [w,h,edge] of [[640,360,64],[360,640,128],[97,65,96],[128,128,128]]){
  const px=plane(w,h)
  for(let i=0;i<px.length;i++)px[i]=(i*17+(i>>6))%256
  const src=px.slice()
  assert.equal(rt.preview(w,h,edge),1)
  assert.deepEqual(px,src)
}
console.log('Preview dimensions, invalid model, identity and aspect ratios OK')
if(zeroFile) {
  const {name,bytes}=await readWeights(new Blob([read(zeroFile)]))
  assert.equal(name,'zero')
  const full=(await WebAssembly.instantiate(read('assets/zero.wasm'))).instance.exports
  for(const z of [rt,full]){
    new Uint8Array(z.memory.buffer,z.model_ptr(),bytes.byteLength).set(new Uint8Array(bytes))
    z.prepare()
  }
  const input=plane(512,512)
  for(let i=0;i<input.length;i++) input[i]=(i%4===3 ? 255 : (i*37+(i>>8))%256)
  const original=input.slice()
  new Uint8Array(full.memory.buffer,full.frame_ptr(),input.length).set(original)
  for(let i=0;i<64;i++)full.tile(i)
  assert.equal(rt.preview(512,512,512),1)
  const expected=new Uint8Array(full.memory.buffer,full.result_ptr(),input.length)
  assert.deepEqual(input,expected)
  const repeat=()=>{
    const p=plane(481,277)
    p.set(original.subarray(0,p.length))
    assert.equal(rt.preview(481,277,128),1)
    return p.slice()
  }
  const a=repeat()
  rt.preview(320,640,64)
  assert.deepEqual(repeat(),a)
  console.log('Full-size Zero-DCE matches photo engine, no stale pixels across orientation changes')
}
if(mirFile) {
  const {name,bytes}=await readWeights(new Blob([read(mirFile)]))
  assert.equal(name,'mir')
  for(const n of [48,64,96,128,400])resizeMirnet(bytes.slice(0),n)
  console.log('All MIRNet tensor sizes verified')
}
