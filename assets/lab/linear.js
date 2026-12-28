// One uncompressed, interleaved little-endian RGB16 TIFF strip.
export function linearTiff(rgb,w,h){
  if(!(rgb instanceof Uint16Array)||rgb.length!==3*w*h)throw Error('Chybné RGB16.')
  const head=new DataView(new ArrayBuffer(160))
  const short=(k,v)=>head.setUint16(k,v,true),long=(k,v)=>head.setUint32(k,v,true)
  short(0,0x4949);short(2,42);long(4,8)
  const tags=[[256,4,w],[257,4,h],[258,3,150,3],[259,3,1],[262,3,2],[273,4,160],
    [277,3,3],[278,4,h],[279,4,rgb.byteLength],[284,3,1]]
  short(8,tags.length)
  tags.forEach(([tag,type,v,n=1],i)=>{
    const k=10+i*12
    short(k,tag);short(k+2,type);long(k+4,n);long(k+8,v)
  })
  for(let i=150;i<156;i+=2)short(i,16)
  return new Blob([head,rgb],{type:'image/tiff'})
}
