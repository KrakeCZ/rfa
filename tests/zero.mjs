import {readFileSync,writeFileSync} from "node:fs"
import {readWeights} from "../assets/live/models.js"
import {strict as assert} from "node:assert"
const [wasm, model, input, output]=process.argv.slice(2)
const {instance:{exports:z}}=await WebAssembly.instantiate(readFileSync(wasm))
const rgba=(addr)=>new Uint8Array(z.memory.buffer,addr,512*512*4)
const src=rgba(z.frame_ptr()), dst=rgba(z.result_ptr())
if(model) {
  const {name,bytes}=await readWeights(new Blob([readFileSync(model)]))
  assert.equal(name,'zero')
  new Uint8Array(z.memory.buffer,z.model_ptr(),bytes.byteLength).set(new Uint8Array(bytes))
}
// Without a model, zero parameters make the network an identity transform.
z.prepare()
if (input) {
  const frame=readFileSync(input)
  assert.equal(frame.length, src.length)
  src.set(frame)
} else {
  for(let i=0;i<src.length;i++) src[i]=(i%4===3 ? 255 : (i*37+(i>>9))%256)
}
console.time("64 tiles")
for(let i=0;i<64;i++) z.tile(i)
console.timeEnd("64 tiles")
if(!model) assert.deepEqual(src,dst)
if(output) writeFileSync(output,dst)
