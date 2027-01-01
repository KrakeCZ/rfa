async independent => {
  const {openGraph}=await import('/assets/rt/onnx.js')
  const bytes=new Uint8Array(await document.querySelector('#signProbe').files[0].arrayBuffer())
  const {chain,sizes}=independent
  const cpu=await openGraph(chain?bytes.slice(0,sizes[0]):bytes,'wasm',1)
  const parts=[]
  const gpu=independent&&!chain?await openGraph(bytes,'webgpu',1):null
  const adapter=await navigator.gpu?.requestAdapter()
  if(!adapter)throw Error('Missing WebGPU adapter')
  const device=await adapter.requestDevice()
  const errors=[]
  device.addEventListener('uncapturederror',event=>errors.push(event.error.message))
  const {STORAGE,COPY_SRC,COPY_DST,MAP_READ}=GPUBufferUsage
  const pipelines=new Map()
  // Keep the traversal C, kernel Y, kernel X. Each thread owns one output.
  // Only the feature layer uses 36 terms (4 real input channels). Bias comes last.
  async function pipeline(stride,block,edge){
    const key=[stride,block,edge].join()
    if(!pipelines.has(key)){
      const module=device.createShaderModule({code:`
        @group(0) @binding(0) var<storage,read> x:array<f32>;
        @group(0) @binding(1) var<storage,read> w:array<f32>;
        @group(0) @binding(2) var<storage,read> bias:array<f32>;
        @group(0) @binding(3) var<storage,read_write> dst:array<f32>;
        const stride=${stride}u;
        const edge=${edge}u;
        const side=edge*stride;
        const outputs=3072u/edge;
        const channels=${block===36?'4u':'outputs/stride'};
        const terms=channels*9u;
        const blockSize=${block}u;
        @compute @workgroup_size(64)
        fn conv(@builtin(global_invocation_id) id:vec3u){
          let p=id.x;
          if(p>=arrayLength(&dst)){return;}
          let n=p/(edge*edge*outputs);
          let co=(p/(edge*edge))%outputs;
          let y=((p/edge)%edge)*stride;
          let x0=(p%edge)*stride;
          var total=0.0;
          for(var start=0u;start<terms;start+=blockSize){
            var partial=0.0;
            let end=min(start+blockSize,terms);
            for(var k=start;k<end;k++){
              let row=y+(k%9u)/3u;
              let col=x0+k%3u;
              if(row>0u && row<=side && col>0u && col<=side){
                let i=((n*channels+k/9u)*side+row-1u)*side+col-1u;
                partial+=x[i]*w[co*terms+k];
              }
            }
            total+=partial;
          }
          dst[p]=total+bias[co];
        }`})
      pipelines.set(key,await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'conv'}}))
    }
    return pipelines.get(key)
  }
  /* MLAS sigmoid coefficients below
MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
  */
  // One workgroup per frame. Reproduce the observed WASM reductions, then
  // convolve the three statistics across neighbouring channels.
  async function attentionPipeline(edge){
    const key='attention'+edge
    if(!pipelines.has(key)){
      const module=device.createShaderModule({code:`
        @group(0) @binding(0) var<storage,read> x:array<f32>;
        @group(0) @binding(1) var<storage,read> w:array<f32>;
        @group(0) @binding(2) var<storage,read_write> dst:array<f32>;
        const count=${edge*edge}u;
        const channels=${3072/edge}u;
        var<workgroup> stats:array<vec3f,96>;
        @compute @workgroup_size(96)
        fn attention(@builtin(workgroup_id) frame:vec3u,@builtin(local_invocation_index) c:u32){
          let index=frame.x*channels+c;
          if(c<channels){
            let base=index*count;
            var sum=0.0;
            var magnitude=vec4f(0.0);
            for(var i=0u;i<count;i++){
              let v=x[base+i];
              sum+=v;
              magnitude[i%4u]+=abs(v);
            }
            let mean=sum/f32(count);
            var squares=0.0;
            for(var i=0u;i<count;i++){
              let delta=x[base+i]-mean;
              squares+=delta*delta;
            }
            let pair=magnitude.xy+magnitude.zw;
            stats[c]=vec3f((pair.x+pair.y)/f32(count),mean,sqrt(squares/f32(count-1u)+1e-6));
          }
          workgroupBarrier();
          if(c>=channels){return;}
          var z=0.0;
          for(var k=0u;k<9u;k++){
            let j=c+k%3u;
            if(j>0u && j<=channels){z+=stats[j-1u][k/3u]*w[k];}
          }
          // Rational sigmoid coefficients from ONNX Runtime MLAS v1.31.1,
          // onnxruntime/core/mlas/lib/logistic.cpp (Microsoft, MIT).
          let v=clamp(z,-18.0,18.0);
          let t=v*v;
          var num=4.37031012579801e-11f*t+1.15627324459942e-07f;
          num=num*t+6.08574864600143e-05f;
          num=num*t+8.51377133304701e-03f;
          num=num*t+2.48287947061529e-01f;
          var den=6.10247389755681e-13f*t+5.76102136993427e-09f;
          den=den*t+6.29106785017040e-06f;
          den=den*t+1.70198817374094e-03f;
          den=den*t+1.16817656904453e-01f;
          den=den*t+9.93151921023180e-01f;
          dst[index]=clamp((v*num)/den+0.5,0.0,1.0);
        }`})
      pipelines.set(key,await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'attention'}}))
    }
    return pipelines.get(key)
  }
  async function compare(inputs,ref,stride,block,edge,retain=false,attention=false){
    const allocated=[]
    function buffer(size,usage){
      const b=device.createBuffer({size,usage})
      allocated.push(b)
      return b
    }
    try{
      const pipe=attention?await attentionPipeline(edge):await pipeline(stride,block,edge)
      const bindings=inputs.map(a=>{
        const b=buffer(a.byteLength,STORAGE|COPY_DST)
        device.queue.writeBuffer(b,0,a)
        return b
      })
      const dst=buffer(ref.byteLength,STORAGE|COPY_SRC)
      const read=buffer(ref.byteLength,MAP_READ|COPY_DST)
      const cmd=device.createCommandEncoder()
      const pass=cmd.beginComputePass()
      pass.setPipeline(pipe)
      pass.setBindGroup(0,device.createBindGroup({layout:pipe.getBindGroupLayout(0),
        entries:[...bindings,dst].map((buffer,binding)=>({binding,resource:{buffer}}))}))
      pass.dispatchWorkgroups(attention?3:Math.ceil(ref.length/64))
      pass.end()
      cmd.copyBufferToBuffer(dst,0,read,0,ref.byteLength)
      device.queue.submit([cmd.finish()])
      await read.mapAsync(GPUMapMode.READ)
      const result=new Float32Array(read.getMappedRange())
      let max=0,different=0
      for(let i=0;i<ref.length;i++){
        const d=Math.abs(result[i]-ref[i])
        if(!Number.isFinite(d))throw Error('Invalid convolution')
        if(d!==0)different++
        max=Math.max(max,d)
      }
      if(retain)return {different,max,data:result.slice()}
      read.unmap()
      return {different,max}
    }finally{for(const b of allocated)b.destroy()}
  }
  const results=[]
  try{
    if(chain){
      let pos=sizes[0]
      for(const size of sizes.slice(1)){
        parts.push(await openGraph(bytes.slice(pos,pos+size),'webgpu',1))
        pos+=size
      }
    }
    const initial=independent.seed??3
    let seed=initial
    for(const [sample,value] of [['sign',i=>(i%199)/1000],['dark',()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*.02],
      ['flat',()=>.01],['bright',i=>{if(!i)seed=initial;return (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296}]]){
      const data=Float32Array.from({length:196608},(_,i)=>value(i))
      const frames=new cpu.ort.Tensor('float32',data,[1,3,128,128,4])
      const carry=new Map()
      let out,upstream,source
      try{
        out=await cpu.session.run({frames})
        if(gpu){
          source=new gpu.ort.Tensor('float32',data,[1,3,128,128,4])
          upstream=await gpu.session.run({frames:source})
        }
        const ts=cpu.session.outputNames.map(n=>out[n])
        const actual=upstream?await Promise.all(cpu.session.outputNames.map(async n=>{
          const t=upstream[n]
          if(n.endsWith("/Sign_output_0")||n.endsWith("/Conv_output_0"))gpu.verify(t)
          return {dims:t.dims,data:await t.getData(),location:t.location}
        })):ts
        let offset=0
        for(let layer=1;layer<=11;layer++){
          const stride=layer===5||layer===9?2:1
          const edge=layer<=4?128:layer<=8?64:32,channels=3072/edge
          const x=ts[offset],w=ts[offset+1],ref=ts[offset+stride+1]
          const b=stride===2?ts[offset+2].data:new Float32Array(channels)
          const c=channels/stride,h=edge*stride
          if(x.dims.join()!==[3,c,h,h].join()||w.dims.join()!==[channels,c,3,3].join()||
            b.length!==channels||ref.dims.join()!==[3,channels,edge,edge].join()||!x.data.every(v=>v===0||Math.abs(v)===1))
            throw Error('Unexpected operands')
          let stemMetrics,attentionMetrics
          const part=parts[layer-1]
          const names=cpu.session.outputNames.slice(offset,offset+stride+2)
          const local=actual.slice(offset,offset+names.length)
          if(part){
            if(layer===1&&independent.stem){
              const {name,weights,bias,scale}=independent.stem
              // NHWC to NCHW, three frames with four packed Bayer channels.
              const input=Float32Array.from(data,(_,i)=>{
                const pixel=Math.floor(i/65536)*16384+i%16384
                return data[pixel*4+Math.floor(i/16384)%4]*scale
              })
              const refStem=out[name]
              if(refStem.dims.join()!=='3,24,128,128')throw Error('Feature shape mismatch')
              const operands=[input,new Float32Array(weights),new Float32Array(bias)]
              const {data:features,...metrics}=await compare(operands,refStem.data,1,36,128,true)
              stemMetrics={total:features.length,...metrics}
              carry.set(name,new part.ort.Tensor('float32',features,refStem.dims))
            }else if(layer===1)carry.set('frames',new part.ort.Tensor('float32',data,frames.dims))
            const feeds=Object.fromEntries(part.session.inputNames.map(name=>[name,carry.get(name)]))
            const values=await part.session.run(feeds)
            for(const t of carry.values())t.dispose()
            carry.clear()
            for(const [name,t] of Object.entries(values))carry.set(name,t)
            for(const [i,name] of names.entries()){
              const t=carry.get(name)
              if(i===0||i===names.length-1)part.verify(t)
              if(t.dims.join()!==local[i].dims.join())throw Error('Segment shape mismatch')
              local[i]={data:await t.getData()}
            }
          }
          const spec=independent.attention?.[layer]
          if(spec){
            const t=carry.get(spec.input),original=carry.get(spec.name)
            part.verify(t)
            const x=await t.getData(),target=out[spec.name]
            if(t.dims.join()!==[3,channels,edge,edge].join()||target.data.length!==3*channels)
              throw Error('Unexpected DACA shape')
            const {data:gain,...metrics}=await compare([x,new Float32Array(spec.weights)],target.data,1,0,edge,true,true)
            attentionMetrics=metrics
            const dims=original.dims
            original.dispose()
            carry.set(spec.name,new part.ort.Tensor('float32',gain,dims))
          }
          const ax=local[0],aw=local[1],ab=stride===2?local[2].data:b

          const operands=[ax.data,aw.data,ab]
          const changes=operands.map((a,i)=>{
            const target=[x.data,w.data,b][i]
            if(a.length!==target.length)throw Error('Operand length mismatch')
            let count=0
            for(let k=0;k<a.length;k++){
              if(!Number.isFinite(a[k]))throw Error('Invalid operand')
              if(a[k]!==target[k])count++
            }
            return count
          })
          const serial=await compare(operands,ref.data,stride,c*9,edge)
          const {data:next,...blocked}=await compare(operands,ref.data,stride,128,edge,chain==='blocked'||independent.stem)
          if(part&&layer<11){
            const name=names.at(-1)
            if(!parts[layer].session.inputNames.includes(name))throw Error('Disconnected segment')
            carry.get(name).dispose()
            carry.set(name,new part.ort.Tensor('float32',next??local.at(-1).data.slice(),ref.dims))
          }
          if(errors.length)throw Error(errors.join())
          const native=local.at(-1).data
          let nativeDifferent=0,nativeMax=0
          if(native.length!==ref.data.length)throw Error('Output size mismatch')
          for(let i=0;i<native.length;i++){
            const d=Math.abs(native[i]-ref.data[i])
            if(!Number.isFinite(d))throw Error('Invalid native output')
            nativeMax=Math.max(nativeMax,d)
            if(d)nativeDifferent++
          }
          offset+=stride+2
          results.push({sample,layer,attention:attentionMetrics,stem:stemMetrics,total:ref.data.length,changes,serial,blocked,
            ...(gpu||part?{nativeDifferent,nativeMax}:{})})
        }
      }finally{
        for(const t of carry.values())t.dispose()
        source?.dispose()
        for(const t of Object.values(upstream??{}))t.dispose()
        frames.dispose()
        for(const t of Object.values(out??{}))t.dispose()
      }
    }
    return results
  }finally{device.destroy();for(const part of parts)await part.session.release();await gpu?.session.release();await cpu.session.release()}
}
