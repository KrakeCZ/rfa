import recipe from './brve-stages.js'
import {openGraph} from './onnx.js?v=check95'
import {assembleBrve} from './temporal.js?v=stage112'

const shape=[1,3,128,128,4],output=[1,128,128,4]
const shapes={...recipe.shapes,frames:shape,result:output}

async function execute(runtime,inputs){
  const feeds={},values={}
  let results
  try{
    for(const name of runtime.session.inputNames){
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
    for(const t of Object.values(feeds))t.dispose()
  }
}

export function stagedBrve(bytes,open=openGraph,assemble=assembleBrve){
  const stages=[],quality={checked:0,replaced:0,maxError:0,corrected:0}
  let cpu
  async function run(input,out,data,dims,expected,progress=()=>{}){
    if(input!=='frames'||out!=='result'||dims.join()!==shape.join()||expected.join()!==output.join())
      throw Error('Neplatná dlaždice BRVE.')
    const state={frames:data}
    cpu??=await open(await assemble(bytes,recipe.baseline),'wasm',1)
    const ref=await execute(cpu,state)
    progress('CPU')
    try{
      for(const [i,part] of recipe.stages.entries()){
        stages[i]??=await open(await assemble(bytes,part),'webgpu',1)
        const values=await execute(stages[i],state)
        for(const [name,value] of Object.entries(values)){
          const target=ref[name]
          if(!target||target.length!==value.length)throw Error('Chyba kontroly BRVE.')
          let delta=0
          for(let j=0;j<value.length;j++)delta=Math.max(delta,Math.abs(value[j]-target[j]))
          // Reset accumulated drift before the next binary activation.
          const replace=delta>1/255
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
      return state.result
    }catch(error){throw Object.assign(Error(error.message),{retryCPU:true})}
  }
  async function close(){
    await Promise.all([cpu,...stages].map(r=>r?.session.release()))
  }
  return {run,close,quality}
}
