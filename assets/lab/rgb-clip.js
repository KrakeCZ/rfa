// Rebuild from engine/rgb_clip.cpp with scripts/clip.py.
const binary='AGFzbQEAAAABCgJgAAF/YAJ/fwADBAMAAAEFAwEAFwYJAX8BQYCAwAALByMEBm1lbW9yeQIABnNvdXJjZQAABnJlc3VsdAABBGNsaXAAAgr4CQMIAEGAgMCAAAsIAEGAgNiAAAvjCQUJfwR9AXsJfwN8I4CAgIAAQcAMayICJICAgIAAAkAgAEF/akE/Sw0AIAFBf2pB/wNLDQBBACEDQYCAwIAAIQQgAkGwBGohBSACQYAEakEgaiEGIAJBgARqQRBqIQcDQCAEIQggACEJQQAhCgNAAkAgCCoCACILiyIMQwAAgH9eIAxDAACAf11yQQFHDQAgCEGAEGoqAgAiDYsiDEMAAIB/XiAMQwAAgH9dckEBRw0AIAhBgCBqKgIAIg6LIgxDAACAf14gDEMAAIB/XXJBAUcNACACQcAEaiAKQQR0av0MAAAAAAAAAAAAAAAAAACAPyAL/SAAIA39IAEgDv0gAv0LBAAgCkEBaiEKCyAIQYAwaiEIIAlBf2oiCQ0ACyAF/QwAAAAAAAAAAAAAAAAAAAAAIg/9CwQAIAYgD/0LBAAgByAP/QsEACACIA/9CwSABAJAIApBBUgNACAKQYGAgIB4cSEQIApB/v///wdxIREgAiAKQQF2IghBBHRqIRIgAiAIQQN0aiETIAIgCkECdEF8akF4cWohFEEAIRUDQCACIQggAkHABGohCSAKIRYDQCAIIAkgFUEDcUECdCIXaioCALs5AwAgCUEQaiEJIAhBCGohCCAWQX9qIhYNAAtBASEWIAIhGANAIAIgFkEDdGorAwAhGSAYIQggFiEJAkADQCAIKwMAIhogGWRFDQEgCEEIaiAaOQMAIAhBeGohCCAJQX9qIgkNAAtBACEJCyACIAlBA3RqIBk5AwAgGEEIaiEYIBZBAWoiFiAKRw0ACyAUKwMAIBMrAwCgRAAAAAAAAOA/oiIb/RQhDyACIQggESEJA0AgCCAI/QAEACAP/fEB/ewB/QsEACAIQRBqIQggCUF+aiIJDQALIBIhCCAQIQkCQCAKIBFGDQADQCAIIAgrAwAgG6GZOQMAIAhBCGohCCAJQX9qIgkNAAsLQQEhFiACIRgDQCACIBZBA3RqKwMAIRkgGCEIIBYhCQJAA0AgCCsDACIaIBlkRQ0BIAhBCGogGjkDACAIQXhqIQggCUF/aiIJDQALQQAhCQsgAiAJQQN0aiAZOQMAIBhBCGohGCAWQQFqIhYgCkcNAAsgFCsDACATKwMAoEQAAAAAAADgP6JEX5hMFYzKEUCiIRogAkGABGohCCACQcAEaiEJIAohFgNAIAggCC0AACAJIBdqKgIAuyAboZkgGmRyOgAAIAlBEGohCSAIQQFqIQggFkF/aiIWDQALIBVBAWoiFUEDRw0ACwsCQAJAIApBAU4NAP0MAAAAAAAAAAAAAAAAAAAAACEPDAELAkACQCAKQQFHDQBBACEY/QwAAAAAAAAAAAAAAAAAAAAAIQ8MAQsgCkEBcSEX/QwAAAAAAAAAAAAAAAAAAAAAIQ8gAkHABGohCSACQYAEaiEIIApB/v///wdxIhghFgNAAkAgCC0AAA0AIA8gCf0ABAD95AEhDwsCQCAIQQFqLQAADQAgDyAJQRBq/QAEAP3kASEPCyAIQQJqIQggCUEgaiEJIBZBfmoiFg0ACyAXRQ0BCyACQYAEaiAYai0AAA0AIA8gAkHABGogGEEEdGr9AAQA/eQBIQ8LIANBBHRBgIDYgABqIA/9CwQAIARBBGohBCADQQFqIgMgAUcNAAsLIAJBwAxqJICAgIAACw=='
function median(a){
  a.sort((x,y)=>x-y)
  return (a[(a.length-1)>>1]+a[a.length>>1])/2
}
function reference(frames,rgb,count){
  for(let i=0;i<count.length;i++){
    const valid=frames.filter(f=>f.every(p=>Number.isFinite(p[i])))
    let kept=valid
    if(valid.length>=5){
      for(let c=0;c<3;c++){
        const m=median(valid.map(f=>f[c][i]))
        const limit=3*1.4826*median(valid.map(f=>Math.abs(f[c][i]-m)))
        kept=kept.filter(f=>Math.abs(f[c][i]-m)<=limit)
      }
    }
    count[i]=kept.length
    for(let c=0;c<3;c++)rgb[c][i]=kept.reduce((s,f)=>s+f[c][i],0)/kept.length
  }
  return 'JS'
}
export function clipRGB(frames,rgb,count,simd=true){
  if(!simd||frames.length>64)return reference(frames,rgb,count)
  try{
    const bytes=Uint8Array.from(atob(binary),c=>c.charCodeAt(0))
    const {source,result,clip,memory}=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
    const input=new Float32Array(memory.buffer,source(),512*3*64)
    const output=new Float32Array(memory.buffer,result(),512*4)
    for(let i=0;i<count.length;i+=512){
      const size=Math.min(count.length-i,512)
      frames.forEach((f,j)=>f.forEach((p,c)=>input.set(p.subarray(i,i+size),(3*j+c)*512)))
      clip(frames.length,size)
      for(let j=0;j<size;j++){
        const n=count[i+j]=output[4*j+3]
        for(let c=0;c<3;c++)rgb[c][i+j]=output[4*j+c]/n
      }
    }
    return 'C++ / WASM SIMD'
  }catch{return reference(frames,rgb,count)}
}
