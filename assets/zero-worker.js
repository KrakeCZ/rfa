// Model bytes are never executed. Only the exact parameters at known offsets
// in the SHA-256 verified export are used by our fixed WebAssembly graph.
const url = 'https://huggingface.co/mlboydaisuke/zero-dce-litert/resolve/main/zerodce_512.tflite'
const expected = '5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1'
let runtime
async function start(file) {
  if (!self.crypto?.subtle || !self.WebAssembly) throw Error('Pro výpočet otevři stránku přes HTTPS v aktuálním prohlížeči.')
  const wasm = await fetch('./zero.wasm')
  if (!wasm.ok) throw Error('Chybí výpočetní modul. Zkus obnovit stránku.')
  const {instance:{exports:z}} = await WebAssembly.instantiate(await wasm.arrayBuffer())
  let bytes = file
  if (!bytes) {
    const reply = await fetch(url, { credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(25000) })
    if (!reply.ok) throw Error('Model se nepodařilo stáhnout. Zkus vybrat soubor ručně.')
    bytes = await reply.arrayBuffer()
  }
  if (bytes.byteLength !== 336156) throw Error('Nesouhlasí velikost. Použij přesně zerodce_512.tflite ve verzi FP32.')
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    b=>b.toString(16).padStart(2,'0')).join('')
  if (hash!==expected) throw Error('Nesouhlasí SHA-256 modelu. Výpočet se nespustil.')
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
