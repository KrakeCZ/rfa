import {hash,slots,template} from './retinex-template.js'

const base='https://raw.githubusercontent.com/weichen582/RetinexNet/fdc15ebc179209d17c77371a825df351a5be3ff5/model/'
const shards=[
  ['Decom',4026440,'c12d0caa441bcb2c36f4d0cbba445909ebdd53306aa06fddc7668cf16b881cf3'],
  ['Relight',4433456,'2ad5e072852426b1176598c252b6edcbd159e79e9fd3eb05ef5d9d9d169b8d29']
]
async function verify(buffer,id){
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))
  if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==id)
    throw Error('RetinexNet · nesouhlasí SHA-256.')
}
export async function assemble(parts){
  for(const [j,[name,length,id]] of shards.entries()){
    if(parts[j]?.byteLength!==length)throw Error('Chybí část '+name)
    await verify(parts[j],id)
  }
  const bytes=Uint8Array.from(atob(template),x=>x.charCodeAt(0))
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const graph=await new Response(stream).arrayBuffer()
  const dest=new DataView(graph)
  // TensorFlow HWIO -> ONNX OIHW. Bias vectors use the same loop with I=K=1.
  for(const [pos,p,start,k,i,o] of slots){
    const src=new DataView(parts[p],start)
    let offset=pos
    for(let n=0;n<o;n++)for(let c=0;c<i;c++)for(let j=0;j<k*k;j++){
      dest.setUint32(offset,src.getUint32(4*((j*i+c)*o+n),true),true)
      offset+=4
    }
  }
  await verify(graph,hash)
  return new File([graph],'RetinexNet-128.onnx',{type:'application/octet-stream'})
}
export async function downloadRetinex(){
  const parts=[]
  for(const [name] of shards){
    const url=base+name+'/RetinexNet-tensorflow.data-00000-of-00001'
    const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(90000)})
    if(!response.ok)throw Error(name+' · HTTP '+response.status)
    parts.push(await response.arrayBuffer())
  }
  return assemble(parts)
}
