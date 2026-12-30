// Fixed pair of Zero-DCE exports. These are storage precisions. Driver
// arithmetic precision cannot be inferred from the model filename.
const hashes=['5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1',
              'b440524026213a6e8c522232099ebb04ebb5b29c59ae90911df708e3208dbe0f']
const median=values=>values.slice().sort((a,b)=>a-b)[2]
function run(file,hash,rgba,signal,progress){
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('../rt/camera-worker.js?v=shape106',import.meta.url))
    const stop=()=>finish(signal.reason)
    // A cold run and five measured runs may exceed two minutes together.
    // Renew only for a new stage. Always bound the entire model run.
    let timer,stage=-1
    const limit=setTimeout(()=>finish(Error('Test jednoho modelu překročil 6 minut.')),360000)
    function advance(next){
      if(next!==stage+1||next>5)return
      stage=next
      clearTimeout(timer)
      timer=setTimeout(()=>finish(Error('Test modelu 120 s nepokročil.')),120000)
      if(next>0)progress(next)
    }
    timer=setTimeout(()=>finish(Error('Příprava modelu překročila 120 s.')),120000)
    function finish(error,result){
      worker.terminate()
      clearTimeout(limit)
      clearTimeout(timer)
      signal.removeEventListener('abort',stop)
      if(error)reject(error)
      else resolve(result)
    }
    signal.addEventListener('abort',stop,{once:true})
    worker.onerror=()=>finish(Error('Nelze spustit měření.'))
    worker.onmessage=({data})=>{
      if(data.type==='error'||data.type==='lost')return finish(Error(data.error||'Ztráta GPU.'))
      if(data.type==='progress'&&stage>=0)return advance(data.sample)
      if(data.type==='ready'&&stage===-1){
        advance(0)
        if(!data.confirmed||data.backend!=='LiteRT · WebGPU')return finish(Error('Nepotvrzená GPU akcelerace · '+data.backend))
        worker.postMessage({type:'frame',benchmark:true,rgba,w:512,h:512,
          tuning:{color:'rgb',ranges:{order:'rgb',inRange:'unit',outRange:'unit'}}})
      }
      if(data.type==='frame'){
        if(data.samples?.length!==5||data.pixels?.length!==rgba.length||
          !data.samples.every(t=>Number.isFinite(t)&&t>=0))return finish(Error('Neúplné měření.'))
        finish(null,{pixels:data.pixels,timing:{hash,firstMs:data.firstMs,samples:data.samples,medianMs:median(data.samples)}})
      }
    }
    worker.postMessage({type:'init',kind:'custom',file,options:{hash,accelerator:'webgpu'}})
  })
}
export async function comparePair(files,signal,status){
  if(files.length!==2||files.some(f=>!f.size||f.size>400000))throw Error('Vyber oba odkázané soubory Zero-DCE.')
  const pair=[]
  for(const file of files){
    const sha=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
    const hash=Array.from(new Uint8Array(sha),x=>x.toString(16).padStart(2,'0')).join('')
    const index=hashes.indexOf(hash)
    if(index<0||pair[index])throw Error('Nesouhlasí dvojice SHA-256. Vyber jeden FP32 a jeden FP16.')
    pair[index]=file
  }
  if(!navigator.gpu)throw Error('WebGPU není dostupné.')
  const rgba=new Uint8ClampedArray(512*512*4)
  let seed=5
  for(let i=0;i<rgba.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const x=i/4%512,y=i>>11
    const v=y<200?x/8:y<400?x/8+(seed>>>28):x/2
    rgba.set([v,.8*v,1.2*v,255],i)
  }
  const outputs=[]
  for(let i=0;i<2;i++){
    const label='Měřím Zero-DCE · '+(i?'FP16':'FP32')+' · '
    status(label+'první běh a pět opakování')
    outputs.push(await run(pair[i],hashes[i],rgba,signal,n=>status(label+'opakování '+n+' / 5')))
  }
  const [a,b]=outputs
  let sum=0,max=0,clipped=0
  for(let i=0;i<rgba.length;i++)if(i%4!==3){
    const d=Math.abs(a.pixels[i]-b.pixels[i])
    sum+=d;max=Math.max(max,d)
    if(b.pixels[i]===255&&a.pixels[i]<255)clipped++
  }
  return {test:'Zero-DCE 512 · LiteRT WebGPU',precision:'weights',timestamp:new Date().toISOString(),
    fp32:a.timing,fp16:b.timing,mae:sum/786432,max,clipped}
}
