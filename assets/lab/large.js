import {canvas,ctx} from './tiles.js?v=5'

// The neural network always emits 4x. A custom pixel budget only changes
// the final sampling grid. Round down on each axis so PNG never exceeds it.
export function pngSize(iw,ih,target){
  const max=target==='fit'
  if(!max&&(!Number.isFinite(target)||target<.001||target>64))
    throw Error('Zadej cílovou velikost od 0,001 Mpx, nejvýše 64.')
  const factor=Math.min(32,16384/Math.max(iw,ih),Math.sqrt((max?64:target)*1e6/(iw*ih)))
  const width=Math.floor(iw*factor),height=Math.floor(ih*factor)
  if(width<=iw||height<=ih)throw Error('Pro zvětšení do PNG vyber menší vstup nebo vyšší cíl.')
  return {width,height}
}

export function layout(iw,ih,{w,h,scale,target},forceDisk=false) {
  if(![iw,ih,w,h,scale].every(Number.isSafeInteger)||Math.min(iw,ih)<1||
    iw*ih>210000000||Math.max(iw,ih)>32768||![1,2,3,4,5,6,7,8,16,24,32].includes(scale))
    throw Error('Vstup musí mít nejvýše 210 Mpx a 32 768 px na straně.')
  const custom=target!==undefined
  if(custom&&forceDisk)throw Error('Pro volbu Mpx vypni přímý zápis BigTIFF.')
  const {width,height}=custom?pngSize(iw,ih,target):{width:iw*scale,height:ih*scale}
  const disk=forceDisk||width*height>64000000||Math.max(width,height)>16384
  if(!disk&&!custom&&scale===1)return {width,height,disk}
  // Leave context on all sides. TIFF tile dimensions must be multiples of 16.
  const dx=Math.floor(w*.75/16)*16,dy=Math.floor(h*.75/16)*16
  const count=Math.ceil(iw/dx)*Math.ceil(ih/dy)
  if(!dx||!dy||count>250000)throw Error('Zvol větší dlaždice modelu nebo menší vstup.')
  if(custom)return {width,height,disk,dx,dy,count,iw,ih,custom}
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

export async function render(img,c,process,progress,signal,l,stream,cache) {
  const {w,h,scale,tuning}=c
  const {width,height,dx,dy,count,block}=l
  const a=Math.floor((w-dx)/2),b=Math.floor((h-dy)/2)
  const native=c.kind==='sr'?(c.nativeScale??4):1
  const input=ctx(canvas(w,h)),patch=ctx(canvas(w*native,h*native))
  input.imageSmoothingEnabled=false
  const tile=l.custom?null:ctx(canvas(dx*scale,dy*scale))
  const iw=l.iw||width/scale,ih=l.ih||height/scale
  const sx=width/iw,sy=height/ih
  const output=stream?null:ctx(canvas(width,height))
  if(stream)await stream.write(header(l))
  let n=0,pending
  // One owned RGB block may be written while the next tile is inferred.
  // Never overlap two writes or return while a write is outstanding.
  try{
    for(let y=0;y<ih;y+=dy)for(let x=0;x<iw;x+=dx){
      signal.throwIfAborted()
      if(cache){
        await pending
        const saved=await cache.load(n)
        if(saved){
          await stream.write(saved)
          progress(++n,count)
          continue
        }
      }
      input.fillStyle='black'
      input.fillRect(0,0,w,h)
      input.drawImage(img,a-x,b-y)
      // Extend edge pixels into the context instead of adding a black frame.
      const left=Math.max(0,a-x),top=Math.max(0,b-y)
      const right=Math.min(w,iw-x+a),bottom=Math.min(h,ih-y+b)
      if(left)input.drawImage(input.canvas,left,0,1,h,0,0,left,h)
      if(right<w)input.drawImage(input.canvas,right-1,0,1,h,right,0,w-right,h)
      if(top)input.drawImage(input.canvas,0,top,w,1,0,0,w,top)
      if(bottom<h)input.drawImage(input.canvas,0,bottom-1,w,1,0,bottom,w,h-bottom)
      const result=await process(input.getImageData(0,0,w,h).data,w,h)
      if(result.w!==w*native||result.h!==h*native)throw Error('Chybná velikost výsledku.')
      patch.putImageData(new ImageData(result.pixels,result.w,result.h),0,0)
      if(l.custom){
        // A single global scale with integer clip edges. Context extends past
        // the clip for the resampling kernel, including the final partial tile.
        const x0=Math.round(x*sx),y0=Math.round(y*sy)
        output.save()
        output.beginPath()
        output.rect(x0,y0,Math.round((x+dx)*sx)-x0,Math.round((y+dy)*sy)-y0)
        output.clip()
        output.imageSmoothingQuality='high'
        output.drawImage(patch.canvas,(x-a)*sx,(y-b)*sy,w*sx,h*sy)
        output.globalAlpha=1-tuning.strength/100
        if(tuning.strength!==100)output.drawImage(input.canvas,(x-a)*sx,(y-b)*sy,w*sx,h*sy)
        output.restore()
        progress(++n,count)
        continue
      }
      tile.imageSmoothingQuality='high'
      tile.drawImage(patch.canvas,-a*scale,-b*scale,w*scale,h*scale)
      tile.globalAlpha=1-tuning.strength/100
      if(tuning.strength!==100)tile.drawImage(input.canvas,-a*scale,-b*scale,w*scale,h*scale)
      tile.globalAlpha=1
      if(stream){
        const rgba=tile.getImageData(0,0,dx*scale,dy*scale).data
        const rgb=new Uint8Array(block)
        for(let i=0,j=0;i<rgba.length;i+=4){
          rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]
        }
        if(cache)await cache.save(n,rgb)
        await pending
        signal.throwIfAborted()
        pending=Promise.resolve(stream.write(rgb))
        pending.catch(()=>{})
      }else output.drawImage(tile.canvas,x*scale,y*scale)
      progress(++n,count)
    }
  }finally{await pending}
  return output?.canvas
}
