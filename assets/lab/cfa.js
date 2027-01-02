// Classic TIFF with a single main or SubIFD Bayer image,
// uncompressed unsigned strips or padded tiles. Never reinterpret a developed RGB preview.
import {checkXL,loadXL} from './jxl.js'

// Existing synchronous callers keep their original codec contract.
export async function readBayer(buffer,role,options){
  return readCFA(buffer,role,{...options,load:loadXL})
}
export function readCFA(buffer,role,{decode,metadata=false,bin,color=false,load,source,auto=false,stack=false}={}){
  // Only callers with the lossless decoder opt in to extended Bayer input.
  const d=new DataView(buffer)
  const fail=reason=>{throw Error(role+' · '+reason)}
  const check=(ok,why='Vyžaduji nekomprimovaný DNG Bayer 2 × 2 v proužcích nebo dlaždicích.')=>{if(!ok)fail(why)}
  const range=(pos,n)=>{
    if(pos>=0&&pos+n<=buffer.byteLength)return
    if(source&&buffer.byteLength<source.size)
      throw Object.assign(Error(role+' · Potřebná metadata DNG nejsou v prvních 8 MiB.'),{needDirectory:true})
    fail('Neúplná data DNG.')
  }
  range(0,8)
  const le=d.getUint16(0)===0x4949
  const u16=i=>d.getUint16(i,le),u32=i=>d.getUint32(i,le)
  check((le||u16(0)===0x4d4d)&&u16(2)===42)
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
  const root=directory(u32(4))
  let main=root
  function read(id,tags=main){
    const k=tags.get(id)
    if(k==null)return []
    const type=u16(k+2),n=u32(k+4),step=({1:1,2:1,3:2,4:4,5:8,10:8,13:4})[type]
    const delta=id===50715||id===50716
    const offsets=source&&[273,279,324,325].includes(id)
    check(step&&n&&n<=(id===50712||offsets?65536:delta?16384:8192))
    check(delta?type===10:type!==10||[50721,50722,50723,50724,50964,50965].includes(id))
    const start=n*step>4?u32(k+8):k+8
    range(start,n*step)
    return Array.from({length:n},(_,i)=>{
      const p=start+step*i
      if(type===10)return d.getInt32(p,le)/d.getInt32(p+4,le)
      return type===5?u32(p)/u32(p+4):step===4?u32(p):step===2?u16(p):d.getUint8(p)
    })
  }
  function num(id,fallback,tags=main){
    const a=read(id,tags)
    check(a.length<=1)
    return a[0]??fallback
  }
  const version=read(50706,root)
  check(version[0]===1)
  if(num(262)!==32803){
    const offsets=read(330)
    check(offsets.length>0&&offsets.length<=16,'Chybí Bayerova data. Lineární RGB DNG nelze kalibrovat jako Bayer.')
    const dirs=offsets.map(directory)
    if(dirs.some(tags=>num(262,0,tags)===34892)&&!dirs.some(tags=>num(262,0,tags)===32803))
      fail('Lineární DNG nemá Bayerovu mozaiku. Použij vyvolání RAW.')
    const images=dirs.filter(tags=>num(262,0,tags)===32803&&num(254,0,tags)===0)
    check(images.length===1,'Chybí jednoznačný hlavní Bayer SubIFD.')
    main=images[0]
  }
  const exif=root.has(34665)?directory(num(34665,null,root)):root
  const bits=num(258)
  check([10,12,14,16].includes(bits),'Bayer vyžaduje 10, 12, 14 nebo 16 bitů.')
  check(num(274,1,root)===1&&num(254,0)===0)
  const tiled=[322,323,324,325].some(id=>main.has(id))
  if(tiled)check(![273,278,279].some(id=>main.has(id)),'DNG kombinuje proužky a dlaždice.')
  const w=num(256),h=num(257)
  const compression=num(259,1)
  if(auto&&w*h<=(stack?4194304:52000000)&&source.size<=(stack?8:compression===1?60:128)*1048576)return null
  const xl=compression===52546||compression===50002
  if(xl){
    check(decode&&(metadata||load||source),'JPEG XL vyžaduje Astro Bayer, SID bez vlastního ONNX nebo původní BRVE.')
    check(num(52553,0)===0&&num(52553,0,root)===0,'Ztrátový JPEG XL není určen ke kalibraci Bayer.')
    check(num(317,1)===1,'JPEG XL s dodatečným prediktorem není podporován.')
  }
  check(xl||compression===1||(decode&&compression===7),'Komprese DNG '+compression+' není podporována pro Bayer. Vyber nekomprimovaný DNG.')
  check(num(262)===32803&&
    num(277,1)===1&&num(339,1)===1&&num(274,1)===1&&num(266,1)===1&&num(50711,1)===1)
  const limit=source?210000000:decode?52000000:16000000
  check(w>0&&h>0&&w%2===0&&h%2===0&&w<=16384&&h<=16384&&w*h<=limit,
    'Pro kalibraci použij sudé rozměry do '+limit/1000000+' Mpx a 16 384 px na straně.')
  if(compression===7){
    check(!main.has(347),'Sdílené tabulky JPEG nejsou podporovány.')
    check(bits!==16||version[1]>=1,'16bitový JPEG vyžaduje DNG 1.1 nebo novější.')
  }
  check(!main.has(51008))
  // DNG LinearizationTable contains unsigned SHORT samples. Codes past
  // the end saturate at the last entry before any black subtraction.
  if(main.has(50712))check(u16(main.get(50712)+2)===3,'Neplatná linearizační tabulka DNG.')
  const table=main.has(50712)?read(50712):null
  const linear=code=>table?table[Math.min(code,table.length-1)]:code
  // DNG defines the CFA pattern and repeating black levels relative to
  // ActiveArea. Apply the offset only when addressing the stored pixels.
  const rect=(id,defaults)=>{
    if(!main.has(id))return defaults
    check([3,4].includes(u16(main.get(id)+2)))
    const values=read(id)
    check(values.length%4===0)
    for(let i=0;i<values.length;i+=4){
      const [t,l,b,r]=values.slice(i,i+4)
      check(t<b&&l<r&&b<=h&&r<=w,'Neplatná oblast snímače DNG.')
    }
    return values
  }
  const area=rect(50829,[0,0,h,w])
  const [top,left,bottom,right]=area
  check(area.length===4&&(bottom-top)%2===0&&(right-left)%2===0,'Aktivní oblast DNG vyžaduje sudé rozměry.')
  if(bin)astroGeometry(right-left,bottom-top,bin,color)
  const masks=rect(50830,[])
  check(!masks.length||main.has(50714),'Maskované oblasti vyžadují uvedenou černou úroveň.')
  for(let i=0;i<masks.length;i+=4){
    const [t,l,b,r]=masks.slice(i,i+4)
    check(b<=top||r<=left||t>=bottom||l>=right,'Maska zasahuje do aktivní oblasti DNG.')
  }
  const order=read(33422)
  check(read(33421).join()==='2,2'&&['0112','1021','1201','2110'].includes(order.join(''))&&
    (!main.has(50710)||read(50710).join()==='0,1,2'))
  const columns=tiled?num(322):w,rows=tiled?num(323):num(278,h)
  check(Number.isSafeInteger(columns)&&columns>0&&Number.isSafeInteger(rows)&&rows>0)
  if(tiled)check(columns%16===0&&rows%16===0&&columns<=16384&&rows<=16384,
    'Rozměry dlaždice musí být násobky 16 do 16 384 px.')
  const across=Math.ceil(w/columns),stride=Math.ceil(columns*bits/8)
  const starts=read(tiled?324:273),sizes=read(tiled?325:279)
  check(starts.length===across*Math.ceil(h/rows)&&sizes.length===starts.length,
    'Neúplný seznam datových bloků DNG.')
  starts.forEach((start,i)=>{
    // TIFF tiles include padding even at the bottom and right edges.
    const expected=stride*(tiled?rows:Math.min(rows,h-i*rows))
    check(Number.isSafeInteger(start)&&start>=8&&Number.isSafeInteger(sizes[i])&&(compression!==1?sizes[i]>0:sizes[i]===expected),'Neplatná délka nebo pozice bloku DNG.')
    check(start+sizes[i]<=(source?.size??buffer.byteLength),'Neúplná data DNG.')
  })
  const blocks=starts.map((start,i)=>[start,start+sizes[i]]).sort((a,b)=>a[0]-b[0])
  check(blocks.every(([start],i)=>!i||start>=blocks[i-1][1]),'Datové bloky DNG se překrývají.')
  const camera=read(50708,root),iso=read(34855,exif)[0],exposure=read(33434,exif)[0]
  check(camera.length>1&&Number.isInteger(iso)&&iso>0,'Chybí model snímače nebo ISO.')
  check(Number.isFinite(exposure)&&exposure>0,'Chybí platný čas ExposureTime (EXPTIME).')
  const blacks=main.has(50714)?read(50714):[0],repeat=read(50713)
  check(blacks.length===1&&(!repeat.length||repeat.join()==='1,1')||
    blacks.length===4&&repeat.join()==='2,2','Neznámý vzor černých úrovní.')
  const white=num(50717,2**bits-1)
  check(white<=(table?65535:2**bits-1)&&blacks.every(b=>b>=0&&white>b))
  const black=blacks.length===1?blacks[0]:blacks
  function corrections(id,length){
    if(!main.has(id))return null
    const values=read(id)
    check(values.length===length&&values.every(Number.isFinite),'Neplatné korekce černé úrovně DNG.')
    return values
  }
  const dx=corrections(50715,right-left),dy=corrections(50716,bottom-top)
  let blackAt,maxBlack
  if(dx||dy){
    const base=(x,y)=>blacks.length===1?black:black[2*(y&1)+(x&1)]
    blackAt=(x,y)=>base(x,y)+(dx?.[x]??0)+(dy?.[y]??0)
    // Row and column maxima must belong to the same CFA phase as the base.
    function maxima(a){
      if(!a)return [0,0]
      const m=[-Infinity,-Infinity]
      for(let i=0;i<a.length;i++)m[i&1]=Math.max(m[i&1],a[i])
      return m
    }
    const mx=maxima(dx),my=maxima(dy)
    maxBlack=-Infinity
    for(let y=0;y<2;y++)for(let x=0;x<2;x++)
      maxBlack=Math.max(maxBlack,base(x,y)+mx[x]+my[y])
    check(maxBlack<white,'Korekce černé dosahuje bílé úrovně DNG.')
  }
  const identity=JSON.stringify([camera,iso,w,h,order,black,white,bits,area,table,dx,dy])
  // Read optional profile tags only for the explicit BRVE display mode.
  function colorProfile(){
    const second=root.has(50722)&&num(50779,0,root)===21
    if(root.has(50722)&&!second&&num(50778,0,root)!==21)
      fail('Pro dvojitý profil vyber DNG s maticí D65.')
    const index=second?1:0
    const match=read(50931,root).join()===read(50932,root).join()
    const forwardTag=50964+index
    if(root.has(forwardTag))check(u16(root.get(forwardTag)+2)===10,'Neplatný typ ForwardMatrix v DNG.')
    return {index:index+1,matrix:read(50721+index,root),neutral:read(50728,root),
      whiteXY:read(50729,root),forward:root.has(forwardTag)?read(forwardTag,root):undefined,
      balance:root.has(50727)?read(50727,root):[1,1,1],
      calibration:match&&root.has(50723+index)?read(50723+index,root):[1,0,0,0,1,0,0,0,1]}
  }
  const info={compression,bits,tiled,iso,left,top,sourceWidth:w,sourceHeight:h,identity,w:right-left,h:bottom-top,order,black,blackAt,maxBlack,white,exposure,colorProfile}
  if(source){
    if(compression!==1){
      const padded=columns*across*(tiled?rows*Math.ceil(h/rows):h)
      const blockHeight=tiled?rows:Math.min(rows,h)
      check(padded<=Math.max(1048576,w*h*2)&&padded<=256000000,'Nadměrná výplň dlaždic DNG.')
      check(columns*blockHeight<=4194304&&sizes.every(n=>n<=16777216),
        'Velký DNG vyžaduje samostatné bloky do 4 194 304 pixelů a 16 MiB.')
    }
    return {...info,layout:{starts,sizes,rows,columns,across,stride,le,table,source}}
  }
  if(compression!==1){
    const padded=columns*across*(tiled?rows*Math.ceil(h/rows):h)
    check(padded<=Math.max(1048576,w*h*2)&&padded<=64000000,'Nadměrná výplň dlaždic DNG.')
    function visit(fn,samples){
      for(const [i,start] of starts.entries()){
        const height=tiled?rows:Math.min(rows,h-i*rows)
        try{
          fn(new Uint8Array(buffer,start,sizes[i]),columns,height,bits,samples,w,i%across*columns,Math.floor(i/across)*rows)
        }catch(e){fail('Blok '+(i+1)+' · '+e.message)}
      }
    }
    function finish(fn){
      const samples=metadata?null:new Uint16Array(w*h)
      if(fn)visit(fn,samples)
      let profile,profileError
      if(color)try{profile=colorProfile()}catch(e){profileError=e.message}
      return decodedSensor({bits,tiled,iso,left,top,sourceWidth:w,sourceHeight:h,identity,w:right-left,h:bottom-top,
        order,black,blackAt,maxBlack,white,exposure,compression},samples,table,profile,profileError)
    }
    if(!xl)return finish(decode)
    visit(checkXL)
    return metadata?finish():load().then(finish)
  }
  return {...info,at(x,y){
    x+=left
    y+=top
    const tileX=tiled?Math.floor(x/columns):0
    const row=starts[Math.floor(y/rows)*across+tileX]+(y%rows)*stride
    x-=tileX*columns
    if(bits===16)return linear(u16(row+2*x))
    // TIFF FillOrder 1 packs non-byte-aligned values MSB first, restarting each row.
    const bit=x*bits,offset=row+(bit>>3),end=(bit&7)+bits
    const v=d.getUint8(offset)*256+d.getUint8(offset+1)
    return linear((end<=16?v>>>(16-end):(v*256+d.getUint8(offset+2))>>>(24-end))&((1<<bits)-1))
  }}
}
function decodedSensor(info,samples,table,profile,profileError){
  if(profile||profileError)info.colorProfile=()=>{
    if(profileError)throw Error(profileError)
    return profile
  }
  if(samples)info.at=(x,y)=>{
    const code=samples[(y+info.top)*info.sourceWidth+x+info.left]
    return table?table[Math.min(code,table.length-1)]:code
  }
  return info
}
export function astroGeometry(w,h,bin,color){
  if(![2,4,8].includes(bin)||w%bin||h%bin)throw Error(bin===4?'Pro blok 4 × 4 musí být obě strany aktivní oblasti dělitelné čtyřmi.':'Obě strany aktivní oblasti musí být dělitelné velikostí bloku.')
  if(w*h/(bin*bin)>(color?4000000:8000000))throw Error('Pro tento snímek vyber v Astro větší blok (4 × 4 či 8 × 8) nebo menší výřez. Limit výstupu je 8 Mpx pro jas a 4 Mpx pro RGB.')
}
export function calibrateCFA(light,masters,color,bin=2){
  if(bin===1)throw Error("Pro mozaiku použij plný export.")
  const job=calibrationBands(light,masters,color,bin)
  let step=job.next()
  while(!step.done)step=job.next()
  return step.value
}

// A synchronous sensor already has all rows. The file adapter loads only
// the requested window before resuming the same arithmetic.
export function* calibrationBands(light,{bias,dark,flat},color,bin){
  const {w,h,order,exposure,black,white,identity}=light
  const full=bin===1
  if(!full)astroGeometry(w,h,bin,color)
  const rows=Math.max(8,8*Math.floor(1048576/(8*w)))
  for(const [role,img] of Object.entries({bias,dark,flat})){
    if(img&&img.identity!==identity)throw Error(role+' · Nesouhlasí model snímače, ISO, rozměry, Bayer nebo úrovně.')
  }
  if(dark&&dark.exposure!==exposure)throw Error('Dark vyžaduje stejný EXPTIME jako snímek.')
  const base=(x,y)=>bias?bias.at(x,y):light.blackAt?light.blackAt(x,y):Array.isArray(black)?black[(y%2)*2+x%2]:black
  const averages=[0,0,0,0],counts=[0,0,0,0]
  if(flat){
    for(let y=0;y<h;y++){
      if(y%rows===0)yield {sources:[flat,bias],y,n:Math.min(rows,h-y),flat:true}
      for(let x=0;x<w;x++){
        const k=(y%2)*2+x%2,v=flat.at(x,y),gain=v-base(x,y)
        if(v<white&&gain>0){averages[k]+=gain;counts[k]++}
      }
    }
    if(counts.some(n=>!n))throw Error('Flat nemá platné hodnoty ve všech pozicích Bayerovy masky.')
    averages.forEach((v,k)=>averages[k]=v/counts[k])
  }
  function sample(u,v){
    const k=2*(v&1)+(u&1),raw=light.at(u,v),zero=dark?dark.at(u,v):base(u,v)
    const flatValue=flat?flat.at(u,v):0
    const gain=flat?(flatValue-base(u,v))/averages[k]:1
    return raw<white&&zero<white&&gain>0&&(!flat||flatValue<white)?(raw-zero)/gain:NaN
  }
  const sources=[light,dark,flat,(!dark||flat)?bias:null]
  if(full){
    // FITS row zero corresponds to the bottom of the active area.
    for(let end=h;end>0;end-=rows){
      const y=Math.max(0,end-rows)
      yield {sources,y,n:end-y}
      const data=new DataView(new ArrayBuffer((end-y)*w*4))
      let offset=0
      for(let v=end-1;v>=y;v--)for(let u=0;u<w;u++,offset+=4)
        data.setFloat32(offset,sample(u,v))
      yield {data:data.buffer}
    }
    return
  }
  const values=new Float32Array(w*h/(bin*bin))
  const channels=color?Array.from({length:3},()=>new Float32Array(values.length)):null
  const cell=new Float64Array(3),cells=bin*bin/4
  for(let y=0;y<h;y+=bin){
    if(y%rows===0)yield {sources,y,n:Math.min(rows,h-y)}
    for(let x=0;x<w;x+=bin){
      cell.fill(0)
      for(let dy=0;dy<bin;dy++)for(let dx=0;dx<bin;dx++)
        cell[order[2*(dy&1)+(dx&1)]]+=sample(x+dx,y+dy)
      cell[1]/=2
      for(let c=0;c<3;c++)cell[c]/=cells
      const i=(h/bin-1-y/bin)*w/bin+x/bin
      values[i]=(cell[0]+2*cell[1]+cell[2])/4
      if(color)for(let c=0;c<3;c++)channels[c][i]=cell[c]
    }
  }
  return {values,channels,format:'cfa',sensor:identity,width:w,height:h,w:w/bin,h:h/bin,bin,exposure,at:i=>values[i]}
}
