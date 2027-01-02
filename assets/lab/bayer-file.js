import {checkXL,loadXL} from './jxl.js'
import {readCFA,readBayer,calibrationBands} from './cfa.js?v=stream156'
import {decodeLossless as decode} from './lossless.js?v=astro144'

const MiB=1048576

// Large files use a bounded TIFF metadata prefix. The block offsets are
// validated against the real file size, not the length of this prefix.
export async function openBayer(file,role,options={}){
  if(!file?.name?.toLowerCase().endsWith('.dng')||file.size>512*MiB)
    throw Error(role+' · Vyber Bayer DNG do 512 MiB.')
  const opts={...options,decode}
  let bytes=await (file.size>8*MiB?file.slice(0,8*MiB):file).arrayBuffer()
  const inspect=()=>readCFA(bytes,role,{...opts,source:file,auto:true})
  let raw
  try{raw=inspect()}
  catch(e){
    if(!e.needDirectory||file.size>128*MiB)throw e
    // Smaller files can keep their TIFF directories at the end.
    bytes=await file.arrayBuffer()
    raw=inspect()
  }
  if(raw){
    if(raw.compression===1)return options.metadata?raw:windowed(raw)
    return compressed(raw,options.metadata)
  }
  if(file.size>bytes.byteLength)bytes=await file.arrayBuffer()
  return options.metadata?readCFA(bytes,role,opts):readBayer(bytes,role,opts)
}

// Cache a bounded row of decoded tiles, useful for overlapping neural tiles
// and for FITS traversal in either vertical direction.
async function compressed(raw,metadata){
  const {w,left,top,bits,tiled,sourceHeight,compression,layout}=raw
  const {source,rows,columns,across,starts,sizes,table}=layout
  const xl=compression!==7
  const decoder=xl&&!metadata?await loadXL():decode
  let block,first,band
  const cache=new Map()
  async function read(i){
    const height=tiled?rows:Math.min(rows,sourceHeight-i*rows)
    const bytes=new Uint8Array(await source.slice(starts[i],starts[i]+sizes[i]).arrayBuffer())
    try{
      if(bytes.length!==sizes[i])throw Error('Neúplný blok DNG.')
      if(xl)checkXL(bytes,columns,height,bits)
      if(metadata&&xl)return
      if(!metadata&&(!block||block.length!==columns*height))block=new Uint16Array(columns*height)
      decoder(bytes,columns,height,bits,metadata?null:block,columns,0,0)
    }catch(e){throw Error('Blok '+(i+1)+' · '+e.message)}
  }
  if(metadata){
    for(let i=0;i<starts.length;i++)await read(i)
    return raw
  }
  async function load(y,n){
    first=y
    if(!band||band.length<w*n)band=new Uint16Array(w*n)
    for(let v=top+y;v<top+y+n;){
      const count=Math.min(rows-v%rows,top+y+n-v)
      for(let tile=Math.floor(left/columns);tile*columns<left+w;tile++){
        const i=Math.floor(v/rows)*across+tile
        let pixels=cache.get(i)
        if(!pixels){
          await read(i)
          pixels=block
          if(rows*columns*across<=16777216&&count<rows){
            if(cache.size>=across)cache.delete(cache.keys().next().value)
            cache.set(i,pixels)
            block=null
          }
        }
        const base=tile*columns,x0=Math.max(0,left-base),x1=Math.min(columns,left+w-base)
        for(let j=0;j<count;j++){
          const start=(v%rows+j)*columns+x0,dst=(v-top-y+j)*w+base+x0-left
          band.set(pixels.subarray(start,start+x1-x0),dst)
        }
      }
      v+=count
    }
    if(table)for(let i=0;i<w*n;i++)band[i]=table[Math.min(band[i],table.length-1)]
  }
  return {...raw,load,at:(x,y)=>band[(y-first)*w+x]}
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

// Shared exposure, black corrections, dark and flat make calibration affine.
// Average valid linearized codes in double precision before the shared correction.
export function meanSensor(lights){
  const first=lights[0]
  if(lights.length===1)return first
  for(const light of lights.slice(1)){
    if(light.identity!==first.identity)throw Error('Mozaiky vyžadují shodný snímač, ISO, výřez, Bayer a kalibraci.')
    if(light.exposure!==first.exposure)throw Error('Plné mozaiky vyžadují stejný EXPTIME.')
  }
  return {...first,async load(y,n){
    for(const light of lights)if(light.load)await light.load(y,n)
  },at(x,y){
    let sum=0,count=0
    for(const light of lights){
      const value=light.at(x,y)
      if(Number.isFinite(value)&&value<first.white){sum+=value;count++}
    }
    return count?sum/count:NaN
  }}
}

export async function mosaic(files,opt,trim,notify){
  if(files.length<1||files.length>8)throw Error('Pro plnou mozaiku vyber 1 až 8 DNG.')
  if(files.length>1&&!opt.fixed)throw Error('Potvrď, že jsou snímky zarovnané na stejných pixelech snímače.')
  if(opt.rgb||opt.align||opt.hdr||opt.reject||opt.sigma||trim)
    throw Error('Pro plnou Bayerovu mozaiku vypni RGB, zarovnání, HDR a vyřazování.')
  const lights=[],options={stack:files.length>1}
  for(const file of files)lights.push(await openBayer(file,file.name,options))
  const raw=meanSensor(lights)
  const {w,h,order,exposure,iso}=raw
  const masters={}
  for(const key of ['bias','dark','flat'])if(opt[key])masters[key]=await openBayer(opt[key],key,options)
  const pattern=[2,3,0,1].map(k=>'RGB'[order[k]]).join('')
  const cards={SIMPLE:'T',BITPIX:-32,NAXIS:2,NAXIS1:w,NAXIS2:h,BAYERPAT:"'"+pattern+"'",
    ROWORDER:"'BOTTOM-UP'",BINNING:1,SRCFMT:"'DNG'",BUNIT:"'ADU'",EXPTIME:exposure,ISOSPEED:iso,
    NCOMBINE:files.length,...(options.stack?{COMBINE:"'MEAN'",EXPTOTAL:files.length*exposure}:{}),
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
    await calibrateFile(raw,masters,false,1,write,f=>notify({stage:options.stack?'Průměruji '+files.length+' mozaik':'Kalibruji Bayerovu mozaiku',fraction:f}))
    if(size>2880+w*h*4)await write(new Uint8Array(size-2880-w*h*4))
    if(stream){await stream.close();stream=null}
    const blob=handle?(await handle.getFile()).slice(0,undefined,'application/fits'):new Blob(parts,{type:'application/fits'})
    if(blob.size!==size)throw Error('Neúplná mozaika FITS.')
    return {blob,disk:!!handle,w,h,used:files.length,bayer:pattern,logs:['Kalibrovaná mozaika · '+pattern+' od prvního uloženého řádku · 32bitový FITS']}
  }finally{if(stream)await stream.abort().catch(()=>{})}
}
