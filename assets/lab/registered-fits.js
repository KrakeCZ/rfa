import {stars,align} from './registration.js?v=200'
import {photoKind,isRaster} from './photo-format.js'

const block=262144
// Read only the requested rows of one FITS plane. Preserve double precision
// and convert integer BLANK before applying BSCALE and BZERO.
async function rows(src,c,y,end){
  const n=src.w*(end-y),start=(c*src.h+y)*src.w*src.step
  const view=new DataView(await src.body.slice(start,start+n*src.step).arrayBuffer())
  const out=new Float64Array(n)
  for(let i=0;i<n;i++){
    const v=view[src.method](i*src.step)
    out[i]=v===src.blank?NaN:v*src.scale+src.zero
  }
  return out
}
async function calibrated(src,c,y,end,m){
  const a=await rows(src,c,y,end)
  const bias=m.bias&&(!m.dark||m.flat)?await rows(m.bias,0,y,end):null
  const sub=m.dark?await rows(m.dark,0,y,end):bias
  const flat=m.flat?await rows(m.flat,0,y,end):null
  if(sub||flat)for(let i=0;i<a.length;i++){
    const f=flat?flat[i]-(bias?.[i]??0):1
    a[i]=f>0&&Number.isFinite(f)?(a[i]-(sub?.[i]??0))*(flat?m.norm/f:1):NaN
  }
  return a
}
async function detect(src,m,stride){
  const {w,h}=src,points=[]
  for(let y=0;y<h;y+=stride){
    // The centroid window extends two rows beyond the strip.
    const lo=Math.max(0,y-2),hi=Math.min(h,y+stride+2)
    const a=await calibrated(src,0,lo,hi,m)
    if(src.color){
      const g=await rows(src,1,lo,hi),b=await rows(src,2,lo,hi)
      for(let i=0;i<a.length;i++)a[i]=.2126*a[i]+.7152*g[i]+.0722*b[i]
    }
    for(const p of stars(a,w,hi-lo))points.push({...p,y:p.y+lo})
  }
  return points.sort((a,b)=>b.v-a.v).slice(0,20)
}
function interpolate(a,i,j,t){
  return t===0?a[i]:a[i]*(1-t)+a[j]*t
}
// For a rotated strip split X as needed so even a quarter turn never
// requires loading an entire large plane. Do not extrapolate at borders.
async function add(src,channel,y,end,m,sum,count){
  const {w,h,fit}=src
  if(!fit){
    const a=await calibrated(src,channel,y,end,m)
    for(let i=0;i<a.length;i++)if(Number.isFinite(a[i])){sum[i]+=a[i];count[i]++}
    return
  }
  const {c,s,dx,dy}=fit
  const span=s===0?w:Math.max(1,Math.floor(block/w/Math.abs(s)))
  for(let x0=0;x0<w;x0+=span){
    const x1=Math.min(w,x0+span)
    const lo=Math.max(0,Math.floor(Math.min(s*x0,s*(x1-1))+Math.min(c*y,c*(end-1))+dy))
    const hi=Math.min(h,Math.floor(Math.max(s*x0,s*(x1-1))+Math.max(c*y,c*(end-1))+dy)+2)
    if(hi<=lo)continue
    const a=await calibrated(src,channel,lo,hi,m)
    for(let r=y;r<end;r++)for(let x=x0;x<x1;x++){
      const u=c*x-s*r+dx,v=s*x+c*r+dy
      if(u<0||u>w-1||v<0||v>h-1)continue
      const l=Math.floor(u),t=Math.floor(v),i=(t-lo)*w+l
      const f=u-l,g=v-t
      const top=interpolate(a,i,i+1,f)
      const value=g===0?top:top*(1-g)+interpolate(a,i+w,i+w+1,f)*g
      if(Number.isFinite(value)){
        const k=(r-y)*w+x
        sum[k]+=value
        count[k]++
      }
    }
  }
}

export async function processFull(files,opt,notify,readFits,decode){
  const masters={},frames=[],logs=[],formats=new Set()
  async function source(file,role){
    const format=await photoKind(file)
    if(format==='fits')return {...readFits(await file.slice(0,288000).arrayBuffer(),file),format}
    if(opt.bias||opt.dark||opt.flat)throw Error('Bias, Dark a Flat vyžadují původní 2D FITS.')
    const {w,h,body}=await decode(file,opt,role)
    return {format,w,h,body,color:opt.rgb,step:4,method:'getFloat32',scale:1,zero:0,exposure:NaN}
  }
  const first=await source(files[0],'Snímek 1')
  const {w,h,color,format,exposure}=first,stride=Math.max(1,Math.floor(block/w))
  if(opt.rgb&&!color)throw Error('Pro 2D FITS vypni RGB.')
  if(first.bayer)throw Error('Plný export nepodporuje nezpracovanou Bayerovu masku. Použij běžnou kalibraci.')
  if(opt.align&&files.length<2)throw Error('Pro zarovnání vyber alespoň dva snímky.')
  if(w*h*(color?3:1)*8>768*1048576)throw Error('Výstup float64 přesahuje 768 MiB. Zvol menší rozlišení.')
  if(format!=='fits'&&first.body.size*files.length>768*1048576)
    throw Error('Série přesahuje 768 MiB dekódovaných dat. Vyber méně snímků nebo jasový výstup.')
  function compatible(img,role){
    if(w!==img.w||h!==img.h)throw Error(role+' · jiné rozměry '+img.w+' × '+img.h+' px, první má '+w+' × '+h+' px.')
    if(img.color!==color||img.bayer||img.sensor!==first.sensor||
      (format!==img.format&&!(isRaster(format)&&isRaster(img.format))))
      throw Error(role+' · Nesouhlasí snímač, formát nebo počet kanálů.')
  }
  for(const key of ['bias','dark','flat'])if(opt[key]){
    if(color)throw Error('Kalibrace je pouze pro 2D FITS.')
    const img=await source(opt[key],key)
    compatible(img,key)
    masters[key]=img
  }
  if(masters.dark&&(!(exposure>0)||!Number.isFinite(exposure)||masters.dark.exposure!==exposure))
    throw Error('Dark vyžaduje stejný kladný EXPTIME jako snímek.')
  if(masters.flat){
    let total=0,n=0
    for(let y=0;y<h;y+=stride){
      const values=await calibrated(masters.flat,0,y,Math.min(h,y+stride),{bias:masters.bias})
      for(const v of values)if(v>0&&Number.isFinite(v)){total+=v;n++}
    }
    if(!n||!Number.isFinite(total))throw Error('Neplatný Flat.')
    masters.norm=total/n
  }
  let ref
  for(const [j,file] of files.entries()){
    const role='Snímek '+(j+1),img=j?await source(file,role):first
    compatible(img,role)
    if(!Object.is(img.exposure,exposure))throw Error(role+' · Nesouhlasí EXPTIME.')
    if(opt.align){
      const points=await detect(img,masters,stride)
      if(!j)ref=points
      else img.fit=align(ref,points)
      if(points.length<3||(j&&!img.fit))throw Error(role+' · Pro zarovnání chybí shoda alespoň tří hvězd.')
      if(j){
        const {dx,dy,c,s,matches}=img.fit
        logs.push(role+' · shod '+matches+' · posun '+dx.toFixed(2)+' / '+dy.toFixed(2)+' px · '+(Math.atan2(s,c)*180/Math.PI).toFixed(3)+'°')
      }
    }
    formats.add(img.format)
    frames.push(img)
    notify({stage:role+' / '+files.length,fraction:.4*(j+1)/files.length})
  }
  const channels=color?3:1,used=frames.length
  const cards={SIMPLE:'T',BITPIX:-64,NAXIS:color?3:2,NAXIS1:w,NAXIS2:h}
  if(color)Object.assign(cards,{NAXIS3:3,CTYPE3:"'RGB'"})
  Object.assign(cards,{NCOMBINE:used,SRCFMT:"'"+(formats.size>1?'MIXED':format.toUpperCase())+"'",ALIGNED:opt.align?'T':'F'})
  if(Number.isFinite(exposure)&&exposure>0)cards.EXPTIME=exposure
  if(masters.dark||masters.bias)cards.SUBTRACT=masters.dark?"'DARK'":"'BIAS'"
  if(masters.flat)cards.FLATCOR='T'
  const header=Object.entries(cards).map(([k,v])=>
    (k.padEnd(8)+'= '+(String(v).startsWith("'")?v:String(v).padStart(20))).padEnd(80)).join('')+'END'
  const parts=[header.padEnd(2880)]
  let valid=0
  for(let c=0;c<channels;c++)for(let y=0;y<h;y+=stride){
    const end=Math.min(h,y+stride),sum=new Float64Array((end-y)*w),count=new Uint8Array(sum.length)
    for(const frame of frames)await add(frame,c,y,end,masters,sum,count)
    const data=new DataView(sum.buffer)
    for(let i=0;i<count.length;i++){
      if(count[i])valid++
      data.setFloat64(8*i,count[i]?sum[i]/count[i]:NaN)
    }
    parts.push(new Blob([sum.buffer]))
    notify({stage:'Skládám FITS',fraction:.4+.6*(c+end/h)/channels})
  }
  if(!valid)throw Error('V datech nejsou platné pixely.')
  const size=8*w*h*channels
  parts.push(new Uint8Array((2880-size%2880)%2880))
  const blob=new Blob(parts,{type:'application/fits'})
  if(blob.size!==2880+Math.ceil(size/2880)*2880)throw Error('Neúplný FITS.')
  return {blob,w,h,rgb:color,used,logs}
}
