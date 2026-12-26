// The photo and camera paths share one trusted source and verification code.
let runtime
async function start(file) {
  if (!self.crypto?.subtle || !self.WebAssembly) throw Error('Pro výpočet otevři stránku přes HTTPS v aktuálním prohlížeči.')
  const wasm = await fetch('./zero.wasm')
  if (!wasm.ok) throw Error('Chybí výpočetní modul. Zkus obnovit stránku.')
  const {instance:{exports:z}} = await WebAssembly.instantiate(await wasm.arrayBuffer())
  const api=await import('./live/models.js?v=epoch99')
  const source=file instanceof Blob?file:file?new Blob([file]):await api.downloadZero()
  if(api.modelType(source.size)!=='zero') throw Error('Pro fotografii vyber Epoch99.pth.')
  const {bytes}=await api.readWeights(source)
  new Uint8Array(z.memory.buffer,z.model_ptr(),bytes.byteLength).set(new Uint8Array(bytes))
  z.prepare()
  return z
}
self.onmessage = async ({data:{rgba,weights}}) => {
  try {
    if (weights || !runtime) runtime = await start(weights)
    const z=runtime
    const input=new Uint8ClampedArray(z.memory.buffer,z.frame_ptr(),512*512*4)
    if (input.length!==rgba.length) throw Error('Neplatný rozměr obrazu.')
    input.set(rgba)
    const begin=performance.now()
    for (let i=0;i<64;i++) {
      z.tile(i)
      if (i%2===1) postMessage({progress:Math.round((i+1)*100/64)})
    }
    const result=new Uint8ClampedArray(z.memory.buffer,z.result_ptr(),input.length).slice()
    postMessage({result,ms:Math.round(performance.now()-begin)},[result.buffer])
  } catch(e) {
    const error = e.name==='CompileError' ? 'Prohlížeč nepodporuje WebAssembly SIMD. Použij Fast Retinex nebo novější prohlížeč.' :
      ['TimeoutError','TypeError','NetworkError'].includes(e.name) ? 'Načtení se nezdařilo. Zkontroluj síť nebo vyber model ručně.' : e.message
    postMessage({error})
  }
}
