import {plane,fromRGB,studioTiff,raster} from './astro-photo.js?v=full148'
import {isRaster} from './photo-format.js'
let astro=false,large=false,color=false,strip
function send(image){
  const buffers=image.values?[image.values.buffer,...(image.channels||[]).map(c=>c.buffer)]:image.rgba?[image.rgba.buffer]:[]
  postMessage(image,buffers)
}
// One dedicated worker per file. Termination releases the complete WASM heap.
function check(w,h){
  if(!w||!h||w*h>(large?52000000:26000000)||Math.max(w,h)>16384)throw Error('Limit '+(large?52:26)+' Mpx a 16 384 px na straně. Pro větší RAW zvol rozšířený režim.')
}
function render(w,h,ev,hdr,roll=false){
  check(w,h)
  const rgba=new Uint8ClampedArray(w*h*4)
  const gain=2**ev
  function channel(v){
    v*=gain
    if(hdr)v=v/(1+v)
    else if(roll&&v>.7)v=1-.09/(v-.4)
    return 255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055)
  }
  return {rgba,pixel(i,r,g,b){
    rgba[i++]=channel(r)
    rgba[i++]=channel(g)
    rgba[i++]=channel(b)
    rgba[i]=255
  }}
}
async function raw(bytes,ev,roll,linear){
  const init=(await import('../raw/libraw.mjs')).default
  const m=await init()
  const lr=m._libraw_init(0),p=m._malloc(bytes.length),error=m._malloc(4)
  if(!lr||!p||!error)throw Error('Nedostatek paměti pro RAW.')
  const fail=()=>{throw Error('LibRaw tento soubor nedokáže vyvolat. Zkontroluj formát a kompresi.')}
  m.HEAPU8.set(bytes,p)
  if(m._libraw_open_buffer(lr,p,bytes.length))fail()
  check(m._libraw_get_raw_width(lr),m._libraw_get_raw_height(lr))
  m._libraw_set_use_camera_wb(lr,1)
  m._libraw_set_output_color(lr,1)
  m._libraw_set_output_bps(lr,16)
  m._libraw_set_gamma(lr,0,1)
  m._libraw_set_gamma(lr,1,1)
  m._libraw_set_no_auto_bright(lr,1)
  if(m._libraw_unpack(lr)||m._libraw_dcraw_process(lr))fail()
  const ptr=m._libraw_dcraw_make_mem_image(lr,error)
  if(!ptr)fail()
  // libraw_processed_image_t, little-endian WASM32.
  const info=new DataView(m.HEAPU8.buffer,ptr,16)
  const h=info.getUint16(4,true),w=info.getUint16(6,true)
  check(w,h)
  if(info.getUint16(8,true)!==3||info.getUint16(10,true)!==16||info.getUint32(12,true)!==6*w*h)fail()
  const rgb=new Uint16Array(m.HEAPU8.buffer,ptr+16,3*w*h)
  if(astro)return fromRGB(rgb,w,h,color?4000000:8000000,color,strip)
  if(linear){
    const {linearTiff}=await import('./linear.js?v=200')
    return {tiff:linearTiff(rgb,w,h),w,h}
  }
  const {rgba,pixel}=render(w,h,ev,false,roll)
  for(let i=0,j=0;i<rgb.length;i+=3,j+=4)pixel(j,rgb[i]/65535,rgb[i+1]/65535,rgb[i+2]/65535)
  return {rgba,w,h}
}
function radiance(bytes,ev){
  const bad=()=>{throw Error('Očekávám Radiance RGBE s orientací −Y +X. Zkontroluj data HDR.')}
  const head=new TextDecoder('latin1').decode(bytes.subarray(0,8192))
  const match=/^#\?(?:RADIANCE|RGBE)\r?\n[\s\S]*?\r?\n\r?\n-Y (\d+) \+X (\d+)\r?\n/.exec(head)
  if(!match||!match[0].includes('FORMAT=32-bit_rle_rgbe'))bad()
  const h=Number(match[1]),w=Number(match[2])
  check(w,h)
  const dst=strip?strip(w,h,color):astro?plane(w,h,color?4000000:8000000,color):render(w,h,ev,true)
  const {rgba,pixel,image}=dst
  const row=new Uint8Array(4*w)
  let pos=match[0].length
  for(let y=0;y<h;y++){
    if(w>=8&&bytes[pos]===2&&bytes[pos+1]===2&&bytes[pos+2]<128){
      if(bytes[pos+2]*256+bytes[pos+3]!==w)bad()
      pos+=4
      for(let k=0;k<4;k++){
        let x=0
        while(x<w){
          const n=bytes[pos++],len=n>128?n-128:n
          if(!len||x+len>w)bad()
          const value=bytes[pos]
          for(let j=0;j<len;j++)row[4*(x++)+k]=n>128?value:bytes[pos++]
          if(n>128)pos++
        }
      }
    }else{
      row.set(bytes.subarray(pos,pos+4*w))
      pos+=4*w
      for(let i=0;i<row.length;i+=4)if(row[i]===1&&row[i+1]===1&&row[i+2]===1)bad()
    }
    if(pos>bytes.length)bad()
    for(let i=0;i<row.length;i+=4){
      const f=row[i+3]?2**(row[i+3]-136):0
      pixel(y*w*4+i,row[i]*f,row[i+1]*f,row[i+2]*f)
    }
  }
  return strip?dst.finish():image||{rgba,w,h}
}
self.onmessage=async({data:{file,kind,ev,roll,linear,stack,extended,full}})=>{
  try{
    if(full)strip=(await import('./full-fits.js')).stripPlane
    astro=!!stack
    color=stack==='rgb'
    large=astro||extended
    if(astro&&isRaster(kind)){
      const image=await raster(file,color,kind,strip)
      return send(image)
    }
    const bytes=new Uint8Array(await file.arrayBuffer())
    if(astro&&kind==='tiff'){
      const {rgb,w,h}=studioTiff(bytes)
      const image=fromRGB(rgb,w,h,color?4000000:8000000,color,strip)
      return send(image)
    }
    if(linear&&/\.hdr$/i.test(file.name))throw Error('RGB16 TIFF vyžaduje RAW nebo DNG.')
    const image=await ((astro?kind==='hdr':/\.hdr$/i.test(file.name))?radiance:raw)(bytes,ev,roll,linear)
    send(image)
  }catch(e){postMessage({error:e.message||'Chyba dekodéru RAW/HDR.'})}
}
