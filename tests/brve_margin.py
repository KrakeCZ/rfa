"""Measure GPU-only candidate selection against WASM. Never correct or export a frame."""
import json
from pathlib import Path
import sys

from brve_sign import evaluate

CHECK = """async disableFusion => {
  const {openGraph}=await import('/assets/rt/onnx.js')
  const bytes=new Uint8Array(await document.querySelector('#signProbe').files[0].arrayBuffer())
  const gpu=await openGraph(bytes,'webgpu',1,undefined,disableFusion)
  let cpu
  try{
    const device=gpu.ort.env.webgpu.device
    const bands=[0,1e-6,1e-5,1e-4,1e-3].map(Math.fround)
    // Nonnegative finite float32 bit patterns have unsigned numeric order.
    // Compare bits so negative zero and subnormal values are handled explicitly.
    const limits=new Uint32Array(Float32Array.from(bands).buffer)
    const code=`
      @group(0) @binding(0) var<storage,read> values:array<u32>;
      @group(0) @binding(1) var<storage,read_write> masks:array<u32>;
      @compute @workgroup_size(128)
      fn classify(@builtin(global_invocation_id) id:vec3u){
        let i=id.x;
        if(i>=arrayLength(&values)){return;}
        let v=values[i]&0x7fffffffu;
        var bits=128u;
        ${bands.map((_,k)=>'if(v<='+limits[k]+'u){bits|='+ (1<<k)+'u;}').join(' ')}
        if(v>=0x7f800000u){bits=64u;}
        masks[i]=bits;
      }`
    const pipeline=await device.createComputePipelineAsync({layout:'auto',
      compute:{module:device.createShaderModule({code}),entryPoint:'classify'}})
    async function classify(input,n){
      const size=n*4,U=GPUBufferUsage
      const flags=device.createBuffer({size,usage:U.STORAGE|U.COPY_SRC})
      const read=device.createBuffer({size,usage:U.MAP_READ|U.COPY_DST})
      try{
        const cmd=device.createCommandEncoder(),pass=cmd.beginComputePass()
        pass.setPipeline(pipeline)
        pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
          {binding:0,resource:{buffer:input,size}},{binding:1,resource:{buffer:flags,size}}]}))
        pass.dispatchWorkgroups(Math.ceil(n/128))
        pass.end()
        cmd.copyBufferToBuffer(flags,0,read,0,size)
        device.queue.submit([cmd.finish()])
        await read.mapAsync(GPUMapMode.READ)
        return new Uint32Array(read.getMappedRange()).slice()
      }finally{read.destroy();flags.destroy()}
    }
    function expected(x){
      if(!Number.isFinite(x))return 64
      let bits=128
      for(let k=0;k<bands.length;k++)if(Math.abs(x)<=bands[k])bits|=1<<k
      return bits
    }
    const edge=Float32Array.from([0,-0,2**-149,-(2**-149),NaN,Infinity,-Infinity,
      ...bands.flatMap(x=>[x,-x,x*1.001,-x*1.001]),1])
    const buffer=device.createBuffer({size:edge.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
    try{
      device.queue.writeBuffer(buffer,0,edge)
      const masks=await classify(buffer,edge.length)
      if(!masks.every((v,i)=>v===expected(edge[i])))throw Error('GPU margin boundary check')
    }finally{buffer.destroy()}
    cpu=await openGraph(bytes,'wasm',1)
    async function run(runtime,data){
      const frames=new runtime.ort.Tensor('float32',data,[1,3,128,128,4])
      try{return await runtime.session.run({frames})}finally{frames.dispose()}
    }
    const rows=[]
    for(const scale of [.02,1])for(const seed of [1,2,3,4,5,6,7,8]){
      let state=seed
      const data=Float32Array.from({length:196608},()=>{
        state=(Math.imul(state,1664525)+1013904223)>>>0
        return state/4294967296*scale
      })
      const out=await run(gpu,data)
      let ref
      try{
        const selected={}
        for(const [name,t] of Object.entries(out)){
          gpu.verify(t)
          selected[name]=await classify(t.gpuBuffer,t.size)
        }
        // Only now obtain reference values. No CPU data is fed into the shader.
        ref=await run(cpu,data)
        if(Object.keys(out).length!==6)throw Error('Incomplete BRVE prefix')
        for(const name of gpu.session.outputNames){
          const t=out[name]
          const mask=selected[name],a=await t.getData(),b=await ref[name].getData()
          if(!a.length||a.length!==b.length||a.length!==mask.length||t.dims.join()!==ref[name].dims.join())
            throw Error('Shape mismatch '+name)
          const flagged=bands.map(()=>0),caught=bands.map(()=>0)
          let flips=0,maxDistance=0
          for(let i=0;i<a.length;i++){
            if(!Number.isFinite(a[i])||!Number.isFinite(b[i])||mask[i]!==expected(a[i]))
              throw Error('Invalid sample or mask '+name+' '+i)
            const flip=Math.sign(a[i])!==Math.sign(b[i])
            if(flip){flips++;maxDistance=Math.max(maxDistance,Math.abs(a[i]))}
            if(mask[i]===128)continue
            for(let k=0;k<bands.length;k++)if(mask[i]&(1<<k)){
              flagged[k]++
              if(flip)caught[k]++
            }
          }
          rows.push({scale,seed,name,total:a.length,flips,maxDistance,flagged,caught})
        }
      }finally{for(const t of [...Object.values(out),...Object.values(ref||{})])t.dispose()}
    }
    return {bands,rows}
  }finally{await cpu?.session.release();await gpu.session.release()}
}"""


if __name__ == '__main__':
    report = evaluate(Path(sys.argv[1]), CHECK)
    rows = report['rows']
    if len(rows) != 96:
        raise ValueError('Incomplete margin test')
    for start in (1, 5):
        group = [r for r in rows if start <= r['seed'] < start+4]
        first = []
        for seed in range(start, start+4):
            for scale in (.02, 1):
                sample = [r for r in group if r['seed'] == seed and r['scale'] == scale]
                if len({r['name'] for r in sample}) != 6:
                    raise ValueError('Missing sign input')
                first.extend([r for r in sample if r['flips']][:1])
        print(f'Seeds {start}..{start+3}, positions={sum(r["total"] for r in group)}', file=sys.stderr)
        for i, band in enumerate(report['bands']):
            flips = sum(row['flips'] for row in group)
            caught = sum(row['caught'][i] for row in group)
            flagged = sum(row['flagged'][i] for row in group)
            early = sum(row['caught'][i] for row in first)
            total = sum(row['flips'] for row in first)
            print(f'{band:.1g} flagged={flagged} caught={caught} missed={flips-caught} '
                  f'false_positive={flagged-caught} first_layer={early}/{total}', file=sys.stderr)
    print(json.dumps(report, allow_nan=False))
