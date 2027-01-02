// Rebuild the SIMD implementation with python scripts/sid.py (ziglang 0.13.0).
const binary='AGFzbQEAAAABDAJgAAF/YAN/fX0BfwMFBAAAAAEFAwEAFAYJAX8BQYCAwAALByoFBm1lbW9yeQIABnNvdXJjZQAABGJhc2UAAQZyZXN1bHQAAgRwYWNrAAMKqAMECABBgIDAgAALCABBgIDEgAALCABBkIDEgAALigMEAX8EfQJ7A39BACEDAkAgAEF+akH+/wBLDQAgAkMAAJZDX0UNACACQwAAgD9gRQ0AIAFDAP9/R19FDQAgAEEBcQ0AIAFDAAAAAF5FDQBBACEDQQAqAoCAxIAAIgRDAAAAAGBFDQAgBCABXUUNAEEAIQNBACoChIDEgAAiBUMAAAAAYEUNACAFIAFdRQ0AQQAhA0EAKgKIgMSAACIGQwAAAABgRQ0AIAYgAV1FDQBBACEDQQAqAoyAxIAAIgdDAAAAAGBFDQAgByABXUUNACAC/RMgAf0TIAT9EyAF/SABIAf9IAIgBv0gAyII/eUB/ecBIQlBACEKQZCAxIAAIQtBgIDAgAAhDANAIAsgCSAMQYCAAmogDEGCgAJqIAz9XAIA/VUBAAL9VQEAA/2pAf37ASAI/eUB/eYB/QwAAAAAAAAAAAAAAAAAAAAA/esB/QwAAIA/AACAPwAAgD8AAIA//eoB/QsEACAMQQRqIQwgC0EQaiELQQEhAyAKQQJqIgogAEgNAAsLIAML'
export function packSid(raw,ratio,simd=true){
  const {w,h,order,black,white}=raw
  if(order.join()!=='0,1,1,2'||w%32||h%32||w*h>16000000)
    throw Error('SID vyžaduje RGGB a obě strany dělitelné 32, nejvýše 16 Mpx.')
  if(!(ratio>=1&&ratio<=300))throw Error('Poměr expozic SID musí být 1 až 300.')
  const levels=Array.isArray(black)?black:Array(4).fill(black)
  const data=new Float32Array(w*h),shape=[1,h/2,w/2,4]
  if(simd&&!raw.blackAt){
    let api
    try{
      const wasm=Uint8Array.from(atob(binary),c=>c.charCodeAt(0))
      api=new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports
    }catch{/* JS on browsers without SIMD */}
    if(api){
      const mem=api.memory.buffer
      new Float32Array(mem,api.base(),4).set(levels)
      const rows=new Uint16Array(mem,api.source(),32768)
      const result=new Float32Array(mem,api.result(),2*w)
      for(let y=0;y<h;y+=2){
        for(let x=0;x<w;x++){
          rows[x]=raw.at(x,y)
          rows[16384+x]=raw.at(x,y+1)
        }
        if(!api.pack(w,white,ratio))throw Error('Chybná kalibrace SID.')
        data.set(result,y*w)
      }
      return {data,shape,backend:'WASM SIMD'}
    }
  }
  let i=0
  for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2)for(const k of [0,1,3,2]){
    const u=x+k%2,row=y+(k>>1),v=raw.at(u,row)
    const zero=raw.blackAt?raw.blackAt(u,row):levels[k]
    data[i++]=Math.min(1,Math.max(0,(v-zero)*ratio/(white-(raw.maxBlack??levels[k]))))
  }
  return {data,shape,backend:'JS'}
}

// A row band starts on a complete Bayer cell. Keep absolute coordinates
// for the optional spatial black-level corrections.
function* sidRegions(raw){
  if(raw.w%32||raw.h%32||raw.w*raw.h>210000000)
    throw Error('Export SID vyžaduje rozměry dělitelné 32 a nejvýše 210 Mpx.')
  const rows=32*Math.max(1,Math.floor(1048576/(32*raw.w)))
  for(let y=0;y<raw.h;y+=rows){
    const shift=fn=>fn&&((x,row)=>fn(x,y+row))
    yield {y,region:{...raw,h:Math.min(rows,raw.h-y),at:shift(raw.at),blackAt:shift(raw.blackAt)}}
  }
}

export function* sidBands(raw,ratio,simd){
  for(const {region} of sidRegions(raw))yield packSid(region,ratio,simd)
}

export async function* sidFileBands(raw,ratio,simd){
  for(const {y,region} of sidRegions(raw)){
    if(raw.load)await raw.load(y,region.h)
    yield packSid(region,ratio,simd)
  }
}
