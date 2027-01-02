// Feed top-down RGBA offsets, emit bottom-up FITS planes. Only one strip
// per channel is writable. Blob snapshots keep completed rows immutable.
export function stripPlane(w,h,color){
  if(![w,h].every(n=>Number.isSafeInteger(n)&&n>0&&n<=16384)||w*h>52000000)
    throw Error('Limit pro plný FITS je 52 Mpx a 16 384 px na straně.')
  const rows=Math.min(h,256,Math.floor(262144/w))
  const parts=Array.from({length:color?3:1},()=>[])
  const views=parts.map(()=>new DataView(new ArrayBuffer(rows*w*4)))
  let next=0,end=Math.min(rows,h)*w
  return {pixel(offset,r,g,b){
    if(offset!==next*4||next>=w*h)throw Error('Chybné pořadí pixelů.')
    const x=next%w,k=(end-next-w+2*x)*4
    if(color){
      views[0].setFloat32(k,r)
      views[1].setFloat32(k,g)
      views[2].setFloat32(k,b)
    }else views[0].setFloat32(k,.2126*r+.7152*g+.0722*b)
    if(++next===end){
      const size=((end-1)%(w*rows)+1)*4
      for(let c=0;c<parts.length;c++)
        parts[c].push(new Blob([new Uint8Array(views[c].buffer,0,size)]))
      end=Math.min(w*h,end+w*rows)
    }
  },finish(){
    if(next!==w*h)throw Error('Neúplná fotografie.')
    return {w,h,body:new Blob(parts.flatMap(p=>p.reverse()))}
  }}
}

export async function assemble(frames,w,h,color,format,progress){
  const n=frames.length,size=w*h*(color?3:1)*4
  if(!n||frames.some(f=>f.size!==size))throw Error('Neúplná data pro FITS.')
  const cards={SIMPLE:'T',BITPIX:n===1?-32:-64,NAXIS:color?3:2,NAXIS1:w,NAXIS2:h}
  if(color)Object.assign(cards,{NAXIS3:3,CTYPE3:"'RGB'"})
  Object.assign(cards,{NCOMBINE:n,BINNING:1,SRCFMT:"'"+format.toUpperCase()+"'"})
  const header=Object.entries(cards).map(([k,v])=>{
    const value=String(v)
    return (k.padEnd(8)+'= '+(value.startsWith("'")?value:value.padStart(20))).padEnd(80)
  }).join('')+'END'
  const parts=[header.padEnd(2880)]
  if(n===1)parts.push(frames[0])
  else{
    // One MiB of float32 samples at a time, double precision throughout the mean.
    for(let start=0;start<size;start+=1048576){
      const end=Math.min(size,start+1048576)
      const sum=new Float64Array((end-start)/4)
      for(const frame of frames){
        const src=new DataView(await frame.slice(start,end).arrayBuffer())
        for(let i=0;i<sum.length;i++)sum[i]+=src.getFloat32(i*4)
      }
      const out=new DataView(sum.buffer)
      for(let i=0;i<sum.length;i++)out.setFloat64(i*8,sum[i]/n)
      parts.push(new Blob([sum.buffer]))
      progress(end/size)
    }
  }
  const bytes=n===1?size:2*size
  parts.push(new Uint8Array((2880-bytes%2880)%2880))
  const file=new Blob(parts,{type:'application/fits'})
  if(file.size!==2880+Math.ceil(bytes/2880)*2880)throw Error('Neúplný FITS.')
  return file
}
