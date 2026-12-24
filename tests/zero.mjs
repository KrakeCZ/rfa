import {readFileSync,writeFileSync} from "node:fs"
import {createHash} from "node:crypto"
import {strict as assert} from "node:assert"
const [wasm, model, input, output]=process.argv.slice(2)
const {instance:{exports:z}}=await WebAssembly.instantiate(readFileSync(wasm))
const rgba=(addr)=>new Uint8Array(z.memory.buffer,addr,512*512*4)
const src=rgba(z.frame_ptr()), dst=rgba(z.result_ptr())
if(model) {
  const bytes=readFileSync(model)
  assert.equal(createHash("sha256").update(bytes).digest("hex"),"5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1")
  new Uint8Array(z.memory.buffer,z.model_ptr(),bytes.length).set(bytes)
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
