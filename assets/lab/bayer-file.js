import {readCFA,readBayer,calibrationBands} from './cfa.js?v=band154'
import {decodeLossless as decode} from './lossless.js?v=astro144'

const MiB=1048576

// Large files use a bounded TIFF metadata prefix. The block offsets are
// validated against the real file size, not the length of this prefix.
export async function openBayer(file,role,options={}){
  if(!file?.name?.toLowerCase().endsWith('.dng')||file.size>512*MiB)
    throw Error(role+' · Vyber Bayer DNG do 512 MiB.')
  const opts={...options,decode}
  if(file.size>60*MiB){
    const header=await file.slice(0,8*MiB).arrayBuffer()
    let raw
    try{raw=readCFA(header,role,{...opts,source:file})}
    catch(e){
      if(file.size>128*MiB)throw e
      // Small files with IFDs at the end can still use the original reader.
    }
    if(raw)return options.metadata?raw:windowed(raw)
  }
  const bytes=await file.arrayBuffer()
  return options.metadata?readCFA(bytes,role,opts):readBayer(bytes,role,opts)
}

export function windowed(raw){
  const {w,left,top,bits,layout}=raw
  const {source,rows,columns,across,starts,stride,le,table}=layout
  let first,band
  async function load(y,n){
    first=y
    if(!band||band.length<w*n)band=new Uint16Array(w*n)
    for(let v=top+y;v<top+y+n;){
      const count=Math.min(rows-v%rows,top+y+n-v)
      for(let tile=Math.floor(left/columns);tile*columns<left+w;tile++){
        const start=starts[Math.floor(v/rows)*across+tile]+(v%rows)*stride
        const base=tile*columns,x0=Math.max(0,left-base),x1=Math.min(columns,left+w-base)
        // A very narrow active crop may still refer to a wide encoded strip.
        const step=Math.max(1,Math.floor(4*MiB/stride))
        for(let j=0;j<count;j+=step){
          const height=Math.min(step,count-j),offset=start+j*stride
          const bytes=await source.slice(offset,offset+height*stride).arrayBuffer()
          if(bytes.byteLength!==height*stride)throw Error('Neúplný pruh DNG.')
          const d=new DataView(bytes)
          for(let row=0;row<height;row++){
            let i=(v-top-y+j+row)*w+base+x0-left
            for(let x=x0;x<x1;x++){
              let code
              if(bits===16)code=d.getUint16(row*stride+x*2,le)
              else{
                const bit=x*bits,p=row*stride+(bit>>3),end=(bit&7)+bits
                const value=d.getUint8(p)*256+d.getUint8(p+1)
                code=(end<=16?value>>>(16-end):(value*256+d.getUint8(p+2))>>>(24-end))&((1<<bits)-1)
              }
              band[i++]=table?table[Math.min(code,table.length-1)]:code
            }
          }
        }
      }
      v+=count
    }
  }
  return {...raw,load,at:(x,y)=>band[(y-first)*w+x]}
}

export async function calibrateFile(light,masters,color,bin,write,progress){
  if(bin===1&&!write)throw Error('Chybí výstup mozaiky.')
  const job=calibrationBands(light,masters,color,bin)
  while(true){
    const {value,done}=job.next()
    if(done)return value
    if(value.data){await write(value.data);continue}
    const {sources,y,n,flat}=value
    for(const src of sources)if(src?.load)await src.load(y,n)
    const fraction=(bin===1&&!flat?light.h-y:y+n)/light.h
    progress?.(masters.flat?((flat?0:1)+fraction)/2:fraction)
  }
}

export async function mosaic(files,opt,trim,notify){
  if(files.length!==1||opt.rgb||opt.align||opt.hdr||opt.reject||opt.sigma||trim)
    throw Error('Pro plnou Bayerovu mozaiku vyber jeden DNG a vypni RGB, zarovnání, HDR a vyřazování.')
  const raw=await openBayer(files[0],'Snímek')
  const {w,h,order,exposure,iso}=raw
  const masters={}
  for(const key of ['bias','dark','flat'])if(opt[key])masters[key]=await openBayer(opt[key],key)
  const pattern=[2,3,0,1].map(k=>'RGB'[order[k]]).join('')
  const cards={SIMPLE:'T',BITPIX:-32,NAXIS:2,NAXIS1:w,NAXIS2:h,BAYERPAT:"'"+pattern+"'",
    ROWORDER:"'BOTTOM-UP'",BINNING:1,SRCFMT:"'DNG'",BUNIT:"'ADU'",EXPTIME:exposure,ISOSPEED:iso,
    BIASCOR:masters.bias&&(!masters.dark||masters.flat)?'T':'F',DARKCOR:masters.dark?'T':'F',FLATCOR:masters.flat?'T':'F'}
  const header=Object.entries(cards).map(([k,v])=>{
    const value=String(v)
    return (k.padEnd(8)+'= '+(value.startsWith("'")?value:value.padStart(20))).padEnd(80)
  }).join('')+'END'
  const parts=[],size=2880+Math.ceil(w*h*4/2880)*2880
  // Private browser sessions can have a smaller OPFS quota than the FITS.
  let handle=opt.handle,stream
  if(handle){
    const budget=await navigator.storage.estimate().catch(()=>null)
    if(budget&&budget.quota-budget.usage<size+32*MiB)handle=null
  }
  async function write(bytes){
    if(stream)await stream.write(bytes)
    else parts.push(new Blob([bytes]))
  }
  try{
    if(handle)stream=await handle.createWritable()
    await write(new TextEncoder().encode(header.padEnd(2880)))
    await calibrateFile(raw,masters,false,1,write,f=>notify({stage:'Kalibruji Bayerovu mozaiku',fraction:f}))
    if(size>2880+w*h*4)await write(new Uint8Array(size-2880-w*h*4))
    if(stream){await stream.close();stream=null}
    const blob=handle?(await handle.getFile()).slice(0,undefined,'application/fits'):new Blob(parts,{type:'application/fits'})
    if(blob.size!==size)throw Error('Neúplná mozaika FITS.')
    return {blob,w,h,used:1,bayer:pattern,logs:['Kalibrovaná mozaika · '+pattern+' od prvního uloženého řádku · 32bitový FITS']}
  }finally{if(stream)await stream.abort().catch(()=>{})}
}
