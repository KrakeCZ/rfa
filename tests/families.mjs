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
  if(spec.profile.nativeWidth){
    for(const n of sides(spec.profile)){
      const copy=await readCustom(new Blob([data]),n)
      assert.deepEqual(copy.spec.input.shape,sized(spec,n).input.shape)
      assert.equal(copy.spec.hash,spec.hash)
      if(n===spec.profile.nativeWidth)assert.deepEqual(Buffer.from(copy.bytes),data)
    }
    await assert.rejects(readCustom(new Blob([data]),123))
  }
  if(spec.profile.edge){
    await materialize(bytes,spec.hash)
    new Uint8Array(bytes).fill(0)
    await assert.rejects(materialize(bytes,spec.hash),/nesouhlasí/)
  }
}
console.log('Family profiles, zeroed parameter slots and rejection OK')

import {setGraphSize} from '../assets/rt/family.js'
import {sides,sized,changeInput,restoreInput} from '../assets/live/input-size.js'
assert.equal(profiles.filter(p=>sides(p).length).length,15)
for(const profile of profiles){
  const options=sides(profile)
  if(!options.length){
    assert.throws(()=>sized({profile},256))
    continue
  }
  if(profile.nativeWidth){
    assert(options.includes(profile.nativeWidth))
    const mobile=profile.sizes==='mobile'
    const t={layout:mobile?'NHWC':'NCHW'}
    for(const n of options){
      const next=sized({profile,input:t,output:t},n)
      assert.deepEqual(next.input.shape,mobile?[1,n*2/3,n,3]:[1,3,n,n])
      assert.deepEqual(next.output.shape,next.input.shape)
    }
    assert.throws(()=>sized({profile},123))
    continue
  }
  assert(options.includes(profile.edge))
  const original=gunzipSync(Buffer.from(templates[recipes[profile.hash].template],'base64'))
  for(const n of options){
    const graph=Buffer.from(original)
    setGraphSize(graph,profile,n)
    if(profile.hvi){
      assert.deepEqual(graph,original)
      continue
    }
    for(const offset of [47,42,11,6]){
      const pos=graph.length-offset
      assert.equal((graph[pos]&127)+(graph[pos+1]<<7),n)
    }
    if(profile.sizes==='former'){
      assert.equal(graph.readBigInt64LE(2993),BigInt(n))
      assert.equal(graph.readBigInt64LE(46825),BigInt(n*n/4))
      assert.equal(graph.readBigInt64LE(125369),BigInt(n*n/16))
    }else assert.deepEqual(graph.subarray(0,-47),original.subarray(0,-47))
  }
  const bad=Buffer.from(original)
  assert.throws(()=>setGraphSize(original,profile,513))
  if(profile.hvi)continue
  if(profile.sizes==='former'){
    bad[171273]^=1
    const before=Buffer.from(bad)
    assert.throws(()=>setGraphSize(bad,profile,160),/mezivýsledků/)
    assert.deepEqual(bad,before)
    bad[171273]^=1
  }
  bad[bad.length-1]^=1
  assert.throws(()=>setGraphSize(bad,profile,options.find(n=>n!==profile.edge)))
}
const mobile=profiles.find(p=>p.name==='MobileIE-6Ch')
const basic={profile:mobile,hash:mobile.hash,input:{w:192},output:{w:192}}
const store=new Map()
const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)
}})
try{
  const next=changeInput('live',basic,320)
  assert.deepEqual(next.input.shape,[1,3,320,320])
  assert.deepEqual(next.output.shape,next.input.shape)
  assert.equal(restoreInput('live',basic).input.w,320)
  assert.equal(restoreInput('photo',basic).input.w,192)
  assert.equal(restoreInput('live',{...basic,hash:'different'}).input.w,192)
  store.set([...store.keys()][0],'999')
  assert.equal(restoreInput('live',basic).input.w,192)
}finally{
  if(previous)Object.defineProperty(globalThis,'localStorage',previous)
  else delete globalThis.localStorage
}
