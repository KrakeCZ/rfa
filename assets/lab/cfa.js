// Narrow sensor profile: classic TIFF, little endian, single IFD0 Bayer image,
// uncompressed unsigned 16-bit strips. Never reinterpret a developed RGB preview.
export function readCFA(buffer,role){
  const d=new DataView(buffer)
  const fail=reason=>{throw Error(role+' · '+reason)}
  const check=(ok,why='Vyžaduji nekomprimovaný 16bitový DNG Bayer 2 × 2 v hlavním IFD.')=>{if(!ok)fail(why)}
  const range=(pos,n)=>check(pos>=0&&pos+n<=buffer.byteLength,'Neúplná data DNG.')
  range(0,8)
  const u16=i=>d.getUint16(i,true),u32=i=>d.getUint32(i,true)
  check(u32(0)===0x002a4949)
  function directory(start){
    range(start,2)
    const n=u16(start),tags=new Map()
    check(n<=1024)
    range(start+2,n*12+4)
    for(let i=0;i<n;i++){
      const k=start+2+12*i,id=u16(k)
      check(!tags.has(id))
      tags.set(id,k)
    }
    return tags
  }
  const main=directory(u32(4))
  function read(id,tags=main){
    const k=tags.get(id)
    if(k==null)return []
    const type=u16(k+2),n=u32(k+4),step=({1:1,2:1,3:2,4:4,5:8})[type]
    check(step&&n&&n<=8192)
    const start=n*step>4?u32(k+8):k+8
    range(start,n*step)
    return Array.from({length:n},(_,i)=>{
      const p=start+step*i
      return type===5?u32(p)/u32(p+4):step===4?u32(p):step===2?u16(p):d.getUint8(p)
    })
  }
  function num(id,fallback){
    const a=read(id)
    check(a.length<=1)
    return a[0]??fallback
  }
  const exif=main.has(34665)?directory(num(34665)):main
  const w=num(256),h=num(257),rows=num(278,h)
  check(read(50706)[0]===1&&num(258)===16&&num(259,1)===1&&num(262)===32803&&
    num(277,1)===1&&num(339,1)===1&&num(274,1)===1&&num(266,1)===1&&num(50711,1)===1)
  check(w>0&&h>0&&w%2===0&&h%2===0&&w<=16384&&h<=16384&&w*h<=16000000,
    'Pro kalibraci použij sudé rozměry do 16 Mpx a 16 384 px na straně.')
  check(![50712,50715,50716,50830,51008].some(tag=>main.has(tag))&&
    (!main.has(50829)||read(50829).join()=== [0,0,h,w].join()))
  const order=read(33422)
  check(read(33421).join()==='2,2'&&['0112','1021','1201','2110'].includes(order.join(''))&&
    (!main.has(50710)||read(50710).join()==='0,1,2'))
  const starts=read(273),sizes=read(279)
  check(Number.isInteger(rows)&&rows>0&&starts.length===Math.ceil(h/rows)&&sizes.length===starts.length)
  starts.forEach((start,i)=>{
    check(Number.isInteger(start)&&sizes[i]===2*w*Math.min(rows,h-i*rows))
    range(start,sizes[i])
  })
  const camera=read(50708),iso=read(34855,exif)[0],exposure=read(33434,exif)[0]
  check(camera.length>1&&Number.isInteger(iso)&&iso>0,'Chybí model snímače nebo ISO.')
  check(Number.isFinite(exposure)&&exposure>0,'Chybí platný čas ExposureTime (EXPTIME).')
  const black=num(50714,0),white=num(50717,65535)
  check(black>=0&&white>black&&white<=65535)
  const identity=JSON.stringify([camera,iso,w,h,order,black,white])
  return {identity,w,h,order,black,white,exposure,at(x,y){
    return u16(starts[Math.floor(y/rows)]+2*((y%rows)*w+x))
  }}
}
export function calibrateCFA(light,{bias,dark,flat},color){
  const {w,h,order,exposure,black,white,identity}=light
  for(const [role,img] of Object.entries({bias,dark,flat})){
    if(img&&img.identity!==identity)throw Error(role+' · Nesouhlasí model snímače, ISO, rozměry, Bayer nebo úrovně.')
  }
  if(dark&&dark.exposure!==exposure)throw Error('Dark vyžaduje stejný EXPTIME jako snímek.')
  const base=(x,y)=>bias?bias.at(x,y):black
  const averages=[0,0,0,0],counts=[0,0,0,0]
  if(flat){
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const k=(y%2)*2+x%2,v=flat.at(x,y),gain=v-base(x,y)
      if(v<white&&gain>0){averages[k]+=gain;counts[k]++}
    }
    if(counts.some(n=>!n))throw Error('Flat nemá platné hodnoty ve všech pozicích Bayerovy masky.')
    averages.forEach((v,k)=>averages[k]=v/counts[k])
  }
  const values=new Float32Array(w*h/4)
  const channels=color?Array.from({length:3},()=>new Float32Array(values.length)):null
  const cell=new Float64Array(3)
  for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
    cell.fill(0)
    for(let k=0;k<4;k++){
      const u=x+k%2,v=y+(k>>1),raw=light.at(u,v),zero=dark?dark.at(u,v):base(u,v)
      const gain=flat?(flat.at(u,v)-base(u,v))/averages[k]:1
      const valid=raw<white&&zero<white&&gain>0&&(!flat||flat.at(u,v)<white)
      cell[order[k]]+=valid?(raw-zero)/gain:NaN
    }
    cell[1]/=2
    const i=(h/2-1-y/2)*w/2+x/2
    values[i]=(cell[0]+2*cell[1]+cell[2])/4
    if(color)for(let c=0;c<3;c++)channels[c][i]=cell[c]
  }
  return {values,channels,format:'cfa',sensor:identity,width:w,height:h,w:w/2,h:h/2,bin:2,exposure,at:i=>values[i]}
}
