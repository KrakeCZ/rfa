// Positional writes preserve sensor orientation even for vertically mirrored
// Bayer masks. Only return a downloadable file after a complete, closed export.
export async function floatOutput(handle,size,reverse,produce){
  if(!handle)return produce()
  if(!Number.isSafeInteger(size)||size<=0)throw Error('Neplatná velikost výstupu .f32.')
  const budget=await globalThis.navigator?.storage?.estimate?.().catch(()=>null)
  if(budget&&budget.quota-budget.usage<size+32*1048576)
    throw Error('Málo místa pro .f32. Uvolni celkem alespoň '+Math.ceil(size/1048576+32)+' MiB v úložišti webu.')
  const stream=await handle.createWritable()
  let written=0,closed=false
  async function write(values,position){
    const length=values.byteLength
    if(!length||written+length>size||position!==(reverse?size-written-length:written))
      throw Error('Nesouvislé pruhy .f32.')
    await stream.write({type:'write',position,data:values})
    written+=length
  }
  try{
    const output=await produce(write)
    if(written!==size)throw Error('Neúplný zápis .f32.')
    await stream.close()
    closed=true
    const file=await handle.getFile()
    if(file.size!==size)throw Error('Chybná délka souboru .f32.')
    return {...output,blob:file,disk:true}
  }finally{if(!closed)await stream.abort().catch(()=>{})}
}
