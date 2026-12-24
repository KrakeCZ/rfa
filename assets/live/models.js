// Input files are untrusted. Check identity before parsing or compilation.
export const ZERO_URL = 'https://huggingface.co/mlboydaisuke/zero-dce-litert/resolve/main/zerodce_512.tflite'
export const ZERO = '5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1'
export const MIR = 'bd9fc6274f55154a1f4d03fa01d166bfa0ce27c2cda46f0d9256e598dcb93b8b'
const PACKED = '556342232d87eb0d4447f1f8e0b038277ad3fde29bd4e95f1fb9bf62ed335fd5'
export function modelType(size) {
  if (size===336156) return 'zero'
  if (size===37236000 || size===138883205) return 'mir'
  throw Error('Vyber zerodce_512.tflite (FP32), mirnet_dr.tflite nebo původní fixed_shape.zip.')
}
async function hash(bytes) {
  if (!globalThis.crypto?.subtle) throw Error('Ověření souboru vyžaduje HTTPS.')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')
}
export async function readWeights(file) {
  const name=modelType(file.size)
  let bytes
  if (file.size===138883205) {
    // Only the pinned compressed member in the exact upstream archive.
    // No directory walking, file system writes or arbitrary ZIP extraction.
    const member=file.slice(100,35782911)
    if(await hash(await member.arrayBuffer())!==PACKED)
      throw Error('Tento archiv neobsahuje očekávanou položku. Vyber přímo mirnet_dr.tflite.')
    try {
      const stream=member.stream().pipeThrough(new DecompressionStream('deflate-raw'))
      bytes=await new Response(stream).arrayBuffer()
    } catch {throw Error('Rozbal stažený archiv v telefonu a vyber mirnet_dr.tflite.')}
  } else bytes=await file.arrayBuffer()
  if (await hash(bytes)!==(name==='mir'?MIR:ZERO))
    throw Error('SHA-256 nesouhlasí s podporovanou verzí. Použij soubor z odkazu v návodu.')
  return {name,bytes}
}

// Adapt the *verified* MIRNet DR FlatBuffer in worker memory only. Only its
// dimension vectors and five size constants change. No edits to learned weights.
// Fields follow the TFLite schema (Model, SubGraph, Tensor, Buffer).
export function resizeMirnet(buffer,side) {
  if (![48,64,96,128,400].includes(side) || buffer.byteLength!==37236000)
    throw Error('Neočekávaný rozměr MIRNetu.')
  if(side===400) return
  const view=new DataView(buffer)
  const u32=i=>view.getUint32(i,true)
  const u16=i=>view.getUint16(i,true)
  const indirect=i=>i+u32(i)
  function field(table,index) {
    const vt=table-view.getInt32(table,true), ofs=4+2*index
    if(ofs>=u16(vt)) return 0
    const off=u16(vt+ofs)
    return off ? table+off : 0
  }
  function vector(table,index) {
    const addr=field(table,index)
    return addr?indirect(addr):0
  }
  const item=(v,i)=>indirect(v+4+i*4)
  const root=indirect(0), graph=item(vector(root,2),0)
  const ts=vector(graph,0), bs=vector(root,4), changed=new Set()
  function resize(start,n) {
    for(let i=0;i<n;i++) {
      const pos=start+4*i, d=u32(pos)
      if(!changed.has(pos) && (d===400||d===200||d===100)) {
        view.setUint32(pos,d*side/400,true)
        changed.add(pos)
      }
    }
  }
  for(let i=0;i<u32(ts);i++) {
    const t=item(ts,i)
    for(const f of [0,7]) {
      const shape=vector(t,f)
      if (shape) resize(shape+4,u32(shape))
    }
    const type=field(t,1), id=field(t,2)
    if(type && view.getUint8(type)===2 && id) {
      const data=vector(item(bs,u32(id)),0)
      if(data && u32(data)<=64) resize(data+4,u32(data)/4)
    }
  }
  if(changed.size!==1992) throw Error('Ověření rozměrů MIRNetu selhalo.')
}
