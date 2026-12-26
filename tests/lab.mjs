import {strict as assert} from 'node:assert'
import {readFits,combine} from '../assets/lab/fits.js'
import {checkSize,plan} from '../assets/lab/tiles.js'

function exposure(a,b,width=2) {
  const keys={SIMPLE:'T',BITPIX:16,NAXIS:2,NAXIS1:width,NAXIS2:1,BSCALE:'2.0D+00',BZERO:10,BLANK:-32768}
  const cards=Object.entries(keys).map(([k,v])=>(k.padEnd(8)+'= '+String(v).padStart(20)).padEnd(80))
  const bytes=new ArrayBuffer(5760)
  new Uint8Array(bytes).set(new TextEncoder().encode((cards.join('')+'END').padEnd(2880)))
  const data=new DataView(bytes,2880)
  data.setInt16(0,a)
  data.setInt16(2,b)
  return new Blob([bytes])
}
const a=exposure(4,-32768),b=exposure(8,7)
const stack=await combine([a,b],()=>{})
assert.equal(stack.fits.byteLength,5760)
const mean=readFits(stack.fits)
assert.equal(mean.at(0),22)
assert.equal(mean.at(1),24)
assert.equal(stack.rgba[0],0)
assert.equal(stack.rgba[4],255)
await assert.rejects(combine([a,exposure(1,2,1)],()=>{}))
await assert.rejects(combine([exposure(-32768,-32768)],()=>{}))
assert.throws(()=>readFits(stack.fits.slice(0,2881)))
assert.throws(()=>checkSize(8192,8192))
checkSize(4000,3000)
for(const tile of [4,17,128,512,1024])for(const length of [1,tile,tile+1,1587,8192]){
  const p=plan(length,tile)
  assert.equal(p[0],0)
  assert(p.at(-1)+tile>=length)
  assert(p.at(-1)<length)
  for(let i=1;i<p.length;i++)assert.equal(p[i]-p[i-1],tile-Math.floor(tile/4))
}
console.log('FITS scaling, blanks, averaging, output, invalid files and tile coverage OK')
