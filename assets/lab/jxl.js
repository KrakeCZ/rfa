// Bare JPEG XL SizeHeader and ImageMetadata prefix (ISO/IEC 18181-1).
// Reject unsupported geometry before the decoder allocates its output.
export function checkXL(data,w,h,bits){
  function require(ok){
    if(!ok)throw Error('JPEG XL · očekávám samostatný jednokanálový proud se shodnými rozměry a bitovou hloubkou.')
  }
  if(w*h>4194304||data.length>16777216)throw Error('JPEG XL · limit 4 194 304 pixelů a 16 MiB na blok.')
  // Some encoders wrap level 10 samples in a minimal container. Require
  // signature + file type + level 10 + one complete codestream, nothing else.
  if(data[0]===0){
    const header=[0,0,0,12,74,88,76,32,13,10,135,10,0,0,0,20,102,116,121,112,
      106,120,108,32,0,0,0,0,106,120,108,32,0,0,0,9,106,120,108,108,10]
    require(data.length>49&&header.every((v,i)=>data[i]===v))
    const view=new DataView(data.buffer,data.byteOffset,data.byteLength)
    require(view.getUint32(41)===data.length-41&&view.getUint32(45)===0x6a786c63)
    data=data.subarray(49)
  }
  require(data[0]===255&&data[1]===10)
  let pos=16
  function read(n){
    require(pos+n<=8*data.length)
    let v=0
    for(let i=0;i<n;i++,pos++)v|=((data[pos>>3]>>(pos&7))&1)<<i
    return v
  }
  const small=read(1)
  const size=()=>small?8*(1+read(5)):1+read([9,13,18,30][read(2)])
  const height=size(),ratio=read(3)
  const width=ratio?Math.floor(height*[0,1,12,4,3,16,5,2][ratio]/[1,1,10,3,2,9,4,1][ratio]):size()
  require(height===h&&width===w)
  // No default 8-bit metadata, transforms, preview, animation or float samples.
  require(!read(1)&&!read(1)&&!read(1))
  const depth=read(2)
  require((depth===3?1+read(6):[8,10,12][depth])===bits)
  read(1) // modular buffer precision
  require(!read(2)&&!read(1)) // no extra channels or XYB
}

let ready
export async function loadXL(){
  try{
    ready??=import('../raw/jpegxlwasm_decode.js').then(m=>m.default())
    const codec=await ready
    return (data,w,h,bits,out,stride,x,y)=>{
      const decoder=new codec.JpegXLDecoder()
      try{
        decoder.getEncodedBuffer(data.length).set(data)
        decoder.decode()
        const info=decoder.getFrameInfo()
        if(info.width!==w||info.height!==h||info.componentCount!==1||info.bitsPerSample!==bits||info.isSigned)
          throw Error('Neshoda parametrů JPEG XL.')
        const bytes=decoder.getDecodedBuffer()
        if(bytes.byteLength!==w*h*2)throw Error('Neúplný blok JPEG XL.')
        const pixels=new Uint16Array(bytes.buffer,bytes.byteOffset,w*h)
        const cols=Math.min(w,stride-x),rows=Math.min(h,out.length/stride-y)
        for(let j=0;j<rows;j++)out.set(pixels.subarray(j*w,j*w+cols),(y+j)*stride+x)
      }catch(e){
        if(typeof e==='number')codec.decrementExceptionRefcount?.(e)
        throw Error('Nelze přečíst obrazová data JPEG XL.')
      }finally{decoder.delete()}
    }
  }catch{
    ready=undefined
    throw Error('Dekodér JPEG XL není dostupný. Aktualizuj aplikaci a ověř podporu WebAssembly SIMD.')
  }
}
