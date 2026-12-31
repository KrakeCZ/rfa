import {makeBridge} from './brve-bridge.js?v=local129'
import recipe from './brve-stages.js?v=threshold114'
import {openGraph} from './onnx.js?v=check95'
import {assembleBrve} from './temporal.js?v=threshold114'

const shape=[1,3,128,128,4],output=[1,128,128,4]
const shapes={...recipe.shapes,frames:shape,result:output}

async function execute(runtime,inputs,bridge){
  const feeds={},values={}
  let results
  try{
    for(const name of runtime.session.inputNames){
      if(bridge){
        feeds[name]=bridge.input(name)
        if(!feeds[name])throw Error('Chybí GPU vstup BRVE.')
        continue
      }
      if(!inputs[name])throw Error('Chybí vstup BRVE.')
      feeds[name]=new runtime.ort.Tensor('float32',inputs[name],shapes[name])
    }
    results=await runtime.session.run(feeds)
    for(const name of runtime.session.outputNames){
      const tensor=results[name]
      if(tensor?.type!=='float32'||tensor.dims.join()!==shapes[name].join())
        throw Error('Neplatný výstup BRVE.')
      runtime.verify(tensor)
      const data=await tensor.getData()
      if(data.length!==tensor.dims.reduce((a,b)=>a*b)||!data.every(Number.isFinite))throw Error('Neplatné hodnoty BRVE.')
      values[name]=data.slice()
    }
    return values
  }finally{
    for(const t of Object.values(results??{}))t.dispose()
    if(!bridge)for(const t of Object.values(feeds))t.dispose()
  }
}

function readThresholds(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const thresholds={}
  for(const [name,offsets] of Object.entries(recipe.biases)){
    const channels=shapes[name][1]
    const levels=new Float32Array(channels*offsets.length)
    offsets.forEach((start,k)=>{
      for(let c=0;c<channels;c++){
        const bias=view.getFloat32(start+4*c,true)
        if(!Number.isFinite(bias))throw Error('Neplatný práh BRVE.')
        levels[k*channels+c]=-bias
      }
    })
    thresholds[name]=levels
  }
  return thresholds
}

function signChanged(name,values,target,levels){
  if(!levels)return false
  const [,channels,h,w]=shapes[name],area=h*w
  for(let block=0;block<values.length/area;block++){
    for(let k=block%channels;k<levels.length;k+=channels){
      const t=levels[k]
      for(let i=block*area;i<(block+1)*area;i++)
        if((values[i]<t)!==(target[i]<t)||(values[i]>t)!==(target[i]>t))return true
    }
  }
  return false
}

export function stagedBrve(bytes,open=openGraph,assemble=assembleBrve,local=false){
  const thresholds=readThresholds(bytes)
  const stages=[],quality={checked:0,replaced:0,maxError:0,corrected:0}
  let cpu,bridge
  async function run(input,out,data,dims,expected,progress=()=>{}){
    if(input!=='frames'||out!=='result'||dims.join()!==shape.join()||expected.join()!==output.join())
      throw Error('Neplatná dlaždice BRVE.')
    const state={frames:data}
    let fixed=false
    cpu??=await open(await assemble(bytes,recipe.baseline),'wasm',1)
    const ref=await execute(cpu,state)
    progress('CPU')
    try{
      for(const [i,part] of recipe.stages.entries()){
        stages[i]??=await open(await assemble(bytes,part),'webgpu',1)
        if(!i&&stages[i].ort.env?.webgpu?.device&&stages[i].ort.Tensor.fromGpuBuffer)
          bridge??=await makeBridge(stages[i].ort,shapes,thresholds,local)
        if(local&&!bridge)throw Error('Cílená oprava vyžaduje sdílené buffery WebGPU.')
        if(bridge&&i<recipe.stages.length-1){
          const {count,signFix,signChanges,whole,patched,savedBytes}=await bridge.run(stages[i],data,ref)
          if(local){
            quality.patched=(quality.patched??0)+patched
            quality.whole=(quality.whole??0)+whole
            quality.savedBytes=(quality.savedBytes??0)+savedBytes
          }
          quality.corrected+=count
          quality.signChanges=(quality.signChanges??0)+signChanges
          if(signFix)quality.firstSignStage??=i+1
          fixed||=signFix
          quality.gpuChecks=(quality.gpuChecks??0)+stages[i].session.outputNames.length
          for(const name of stages[i].session.outputNames)delete ref[name]
          progress('WebGPU '+(i+1)+' / '+recipe.stages.length)
          continue
        }
        const values=await execute(stages[i],state,bridge)
        for(const [name,value] of Object.entries(values)){
          const target=ref[name]
          if(!target||target.length!==value.length)throw Error('Chyba kontroly BRVE.')
          let delta=0
          for(let j=0;j<value.length;j++)delta=Math.max(delta,Math.abs(value[j]-target[j]))
          // Reset accumulated drift before the next binary activation.
          const changed=signChanged(name,value,target,thresholds[name])
          fixed||=changed
          const replace=delta>1/255||changed
          state[name]=replace?target:value
          if(name==='result'){
            quality.checked++
            quality.maxError=Math.max(quality.maxError,delta)
            if(replace)quality.replaced++
          }else if(replace)quality.corrected++
        }
        progress('WebGPU '+(i+1)+' / '+recipe.stages.length)
      }
      if(!state.result)throw Error('Chybí výstup BRVE.')
      quality.signFixes=(quality.signFixes??0)+Number(fixed)
      return state.result
    }catch(error){throw Object.assign(Error(error.message),{retryCPU:true})}
  }
  async function close(){
    try{await Promise.all([cpu,...stages].map(r=>r?.session.release()))}
    finally{bridge?.close()}
  }
  return {run,close,quality}
}

// Isolated diagnostic. Never supply a CPU intermediate to the WebGPU session,
// and never return pixels that could accidentally be used for export.
export async function independentBrve(bytes,progress=()=>{},open=openGraph,assemble=assembleBrve,connect=makeBridge){
  let seed=3
  const samples=[
    ['vzorek',i=>(i%199)/1000],
    ['šero',()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*.02],
    ['plocha',()=>.01]
  ].map(([name,value])=>({name,frames:Float32Array.from({length:196608},(_,i)=>value(i))}))
  const quality={checked:0,maxError:0,over:0,total:0,samples:[]}
  progress('CPU · příprava BRVE')
  const cpu=await open(bytes,'wasm',1)
  try{
    for(const sample of samples){
      progress('CPU · '+sample.name)
      sample.reference=(await execute(cpu,{frames:sample.frames.slice()})).result
    }
  }finally{await cpu.session.release()}

  const stages=[]
  let bridge
  try{
    for(const sample of samples){
      for(const [i,part] of recipe.stages.entries()){
        progress('WebGPU · '+sample.name+' · '+(i+1)+' / '+recipe.stages.length)
        const runtime=stages[i]??=await open(await assemble(bytes,part),'webgpu',1)
        bridge??=await connect(runtime.ort,shapes)
        if(i<recipe.stages.length-1){
          await bridge.forward(runtime,sample.frames)
          continue
        }
        const {result}=await execute(runtime,null,bridge)
        if(!result||!sample.reference)throw Error('Chybí výstup BRVE.')
        let maxError=0,over=0
        for(let j=0;j<result.length;j++){
          const delta=Math.abs(result[j]-sample.reference[j])
          maxError=Math.max(maxError,delta)
          if(delta>1/255)over++
        }
        quality.samples.push({name:sample.name,maxError,over})
        quality.checked++
        quality.maxError=Math.max(quality.maxError,maxError)
        quality.total+=result.length
        quality.over+=over
      }
    }
  }finally{
    try{await Promise.all(stages.map(r=>r.session.release()))}
    finally{bridge?.close()}
  }
  return quality
}
