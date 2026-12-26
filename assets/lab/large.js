import {canvas,ctx} from './tiles.js?v=3'

export function layout(iw,ih,{w,h,scale},forceDisk=false) {
  if(![iw,ih,w,h,scale].every(Number.isSafeInteger)||Math.min(iw,ih)<1||
    iw*ih>210000000||Math.max(iw,ih)>32768||![1,2,4,8,16,24,32].includes(scale))
    throw Error('Vstup musí mít nejvýše 210 Mpx a 32 768 px na straně.')
  const width=iw*scale,height=ih*scale
  const disk=forceDisk||width*height>64000000||Math.max(width,height)>16384
  if(!disk&&scale===1)return {width,height,disk}
  // Leave context on all sides. TIFF tile dimensions must be multiples of 16.
  const dx=Math.floor(w*.75/16)*16,dy=Math.floor(h*.75/16)*16
  const count=Math.ceil(iw/dx)*Math.ceil(ih/dy)
  if(!dx||!dy||count>250000)throw Error('Zvol větší dlaždice modelu nebo menší vstup.')
  const block=dx*dy*scale*scale*3
  const start=256+16*count
  return {width,height,disk,dx,dy,count,block,start,bytes:start+block*count,scale}
}

// Little-endian BigTIFF. Uncompressed RGB tiles have fixed offsets even
// on the last row, so no seeking or retaining earlier tiles is necessary.
export function header({width,height,dx,dy,count,block,start,scale}) {
  const view=new DataView(new ArrayBuffer(start))
  const short=(p,x)=>view.setUint16(p,x,true)
  const long=(p,x)=>view.setBigUint64(p,BigInt(x),true)
  short(0,0x4949);short(2,43);short(4,8);long(8,16)
  long(16,11)
  let pos=24
  function entry(tag,type,n,value){
    short(pos,tag);short(pos+2,type);long(pos+4,n);long(pos+12,value)
    pos+=20
  }
  entry(256,4,1,width);entry(257,4,1,height)
  entry(258,3,3,0x000800080008)
  entry(259,3,1,1);entry(262,3,1,2);entry(277,3,1,3);entry(284,3,1,1)
  entry(322,4,1,dx*scale);entry(323,4,1,dy*scale)
  entry(324,16,count,count===1?start:256)
  entry(325,16,count,count===1?block:256+8*count)
  for(let i=0;i<count;i++){
    long(256+8*i,start+i*block)
    long(256+8*(count+i),block)
  }
  return view.buffer
}

export async function render(img,c,process,progress,signal,l,stream) {
  const {w,h,scale,tuning}=c
  const {width,height,dx,dy,count,block}=l
  const a=Math.floor((w-dx)/2),b=Math.floor((h-dy)/2)
  const native=c.kind==='sr'?4:1
  const input=ctx(canvas(w,h)),patch=ctx(canvas(w*native,h*native))
  input.imageSmoothingEnabled=false
  const tile=ctx(canvas(dx*scale,dy*scale))
  const output=stream?null:ctx(canvas(width,height))
  if(stream)await stream.write(header(l))
  let n=0
  for(let y=0;y<height/scale;y+=dy)for(let x=0;x<width/scale;x+=dx){
    signal.throwIfAborted()
    input.fillStyle='black'
    input.fillRect(0,0,w,h)
    input.drawImage(img,a-x,b-y)
    // Extend edge pixels into the context instead of adding a black frame.
    const left=Math.max(0,a-x),top=Math.max(0,b-y)
    const right=Math.min(w,width/scale-x+a),bottom=Math.min(h,height/scale-y+b)
    if(left)input.drawImage(input.canvas,left,0,1,h,0,0,left,h)
    if(right<w)input.drawImage(input.canvas,right-1,0,1,h,right,0,w-right,h)
    if(top)input.drawImage(input.canvas,0,top,w,1,0,0,w,top)
    if(bottom<h)input.drawImage(input.canvas,0,bottom-1,w,1,0,bottom,w,h-bottom)
    const result=await process(input.getImageData(0,0,w,h).data,w,h)
    if(result.w!==w*native||result.h!==h*native)throw Error('Chybná velikost výsledku.')
    patch.putImageData(new ImageData(result.pixels,result.w,result.h),0,0)
    tile.imageSmoothingQuality='high'
    tile.drawImage(patch.canvas,-a*scale,-b*scale,w*scale,h*scale)
    tile.globalAlpha=1-tuning.strength/100
    tile.drawImage(input.canvas,-a*scale,-b*scale,w*scale,h*scale)
    tile.globalAlpha=1
    if(stream){
      const rgba=tile.getImageData(0,0,dx*scale,dy*scale).data
      const rgb=new Uint8Array(block)
      for(let i=0,j=0;i<rgba.length;i+=4){
        rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]
      }
      await stream.write(rgb)
    }else output.drawImage(tile.canvas,x*scale,y*scale)
    progress(++n,count)
  }
  return output?.canvas
}
