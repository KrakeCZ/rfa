// Input files are untrusted. Check identity before parsing or compilation.
export const ZERO_URL = 'https://raw.githubusercontent.com/Li-Chongyi/Zero-DCE/e0f4adc54d0f23348c4a9b84acc08fe8778d5bfd/Zero-DCE_code/snapshots/Epoch99.pth'
export const MIR_URL = 'https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/download/v0.1.0/fixed_shape.zip'
export const ZERO = 'a4395acb874f320375d9704997cef874eaaaaa26a1777ceb29a92b70f74c3612'
export const LOCAL_FP32 = '5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1'
export const MIR = 'bd9fc6274f55154a1f4d03fa01d166bfa0ce27c2cda46f0d9256e598dcb93b8b'
const PACKED = '556342232d87eb0d4447f1f8e0b038277ad3fde29bd4e95f1fb9bf62ed335fd5'
export function modelType(size) {
  if (size===320017 || size===336156) return 'zero'
  if (size===37236000 || size===138883205) return 'mir'
  throw Error('Vyber Epoch99.pth, podporovaný soubor .tflite nebo původní fixed_shape.zip.')
}
export async function downloadZero() {
  // The receiving worker validates the pinned digest again before inference.
  try{
    const {stored}=await import('./library.js?v=chunks121')
    const local=await stored(ZERO)||await stored(LOCAL_FP32)
    if(local)return local
  }catch{ /* Storage is optional. */ }
  const res=await fetch(ZERO_URL,{credentials:'omit',referrerPolicy:'no-referrer',
    redirect:'error',signal:AbortSignal.timeout(30000)})
  if(!res.ok) throw Error('Stažení od autorů Zero-DCE selhalo. Vyber místní soubor Epoch99.pth.')
  return res.blob()
}
async function hash(bytes) {
  if (!globalThis.crypto?.subtle) throw Error('Ověření souboru vyžaduje HTTPS.')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')
}
// Read ONLY the 14 raw float32 arrays in the pinned checkpoint. No pickle
// decoder, code execution or generic PyTorch loader. PyTorch uses OIHW,
// engine/zero.c reads OHWI. Keep the existing WASM memory layout, with
// empty gaps. The temporary buffer is not an exported TFLite model.
function packEpoch99(bytes) {
  const src=new DataView(bytes), dst=new DataView(new ArrayBuffer(336156))
  const weights=[2521,80273,5985,43129,246185,117145,190881]
  const biases=[42993,80001,2385,2249,80137,42857,319921]
  const outWeights=[13624,17272,54328,91384,128440,202360,276280]
  const outBiases=[13304,332008,332568,333128,333688,334248,334556]
  for(let l=0;l<7;l++) {
    const n=l===0?3:l<4?32:64, m=l===6?24:32
    for(let o=0;o<m;o++) {
      dst.setUint32(outBiases[l]+4*o,src.getUint32(biases[l]+4*o,true),true)
      for(let k=0;k<9;k++) for(let i=0;i<n;i++) {
        const from=weights[l]+4*((o*n+i)*9+k)
        const to=outWeights[l]+4*((o*9+k)*n+i)
        dst.setUint32(to,src.getUint32(from,true),true)
      }
    }
  }
  return dst.buffer
}
// Keep the verified DR member instead of reopening the full ZIP for each worker.
// Never trust names or cached metadata. Each worker verifies its own input.
export async function prepareWeights(file,notify) {
  const {name,bytes}=await readWeights(file,notify)
  return {name,file:file.size===138883205?new File([bytes],'mirnet_dr.tflite'):file}
}
export async function readWeights(file,notify=()=>{}) {
  const name=modelType(file.size)
  let bytes
  if (file.size===138883205) {
    // Only the pinned compressed member in the exact upstream archive.
    // No directory walking, file system writes or arbitrary ZIP extraction.
    notify('Čtu MIRNet z archivu…')
    const compressed=await file.slice(100,35782911).arrayBuffer()
    notify('Ověřuji SHA-256 komprimovaných dat…')
    if(await hash(compressed)!==PACKED)
      throw Error('Tento archiv neobsahuje očekávanou položku. Vyber přímo mirnet_dr.tflite.')
    try {
      notify('Rozbaluji MIRNet DR…')
      const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
      bytes=await new Response(stream).arrayBuffer()
    } catch {throw Error('Rozbal stažený archiv v telefonu a vyber mirnet_dr.tflite.')}
  } else {
    notify('Čtu data modelu…')
    bytes=await file.arrayBuffer()
  }
  notify('Ověřuji SHA-256 modelu…')
  const official=file.size===320017
  const expected=name==='mir'?MIR:official?ZERO:LOCAL_FP32
  if (await hash(bytes)!==expected)
    throw Error('SHA-256 nesouhlasí s podporovanou verzí. Použij soubor z odkazu v návodu.')
  return {name,bytes:official?packEpoch99(bytes):bytes}
}

// Adapt the *verified* MIRNet DR FlatBuffer in worker memory only. Only its
// dimension vectors and five size constants change. No edits to learned weights.
// Fields follow the TFLite schema (Model, SubGraph, Tensor, Buffer).
export const MIR_SIDES=Object.freeze([32,48,64,96,128,160,192,256,320,384,400])
export function resizeMirnet(buffer,side) {
  if (!MIR_SIDES.includes(side) || buffer.byteLength!==37236000)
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
