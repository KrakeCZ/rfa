import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {profiles} from '../assets/rt/profiles.js'
import {templates,recipes} from '../assets/rt/recipes.js'
import {readCustom} from '../assets/live/custom.js'
import {materialize} from '../assets/rt/family.js'

assert.equal(profiles.length,15)
assert.deepEqual(new Set(Object.keys(recipes)),new Set(profiles.filter(p=>p.edge).map(p=>p.hash)))
for(const [hash,{template,slots,digest}] of Object.entries(recipes)){
  assert(profiles.some(p=>p.hash===hash&&p.edge))
  assert.match(digest,/^[0-9a-f]{64}$/)
  const graph=gunzipSync(Buffer.from(templates[template],'base64'))
  assert(slots.length>0&&slots.length%3===0)
  for(let i=0;i<slots.length;i+=3){
    const [dst,src,size]=slots.slice(i,i+3)
    assert(dst>=0&&src>=0&&size>0&&dst+size<=graph.length)
    assert(graph.subarray(dst,dst+size).every(x=>x===0))
  }
}
const wrong=new Blob([Uint8Array.of(80,75,3,4)])
wrong.name='Epoch99.pth'
await assert.rejects(readCustom(wrong),/Neznámý otisk/)
for(const file of (process.argv[1].endsWith('families.mjs')?process.argv.slice(2):[])){
  const data=readFileSync(file)
  const {bytes,spec}=await readCustom(new Blob([data]))
  assert(spec.profile)
  if(spec.profile.edge){
    await materialize(bytes,spec.hash)
    new Uint8Array(bytes).fill(0)
    await assert.rejects(materialize(bytes,spec.hash),/nesouhlasí/)
  }
}
console.log('Family profiles, zeroed parameter slots and rejection OK')
