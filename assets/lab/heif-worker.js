import init from '../raw/libheif.mjs'

self.onmessage=async({data:file})=>{
  let images=[]
  try{
    const lib=await init()
    images=new lib.HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()))
    const image=images.find(i=>i.is_primary())||images[0]
    if(!image)throw Error('Nepodporovaný nebo poškozený HEIF.')
    const w=image.get_width(),h=image.get_height()
    if(!(w>0&&h>0&&w<=16384&&h<=16384&&w*h<=52000000))
      throw Error('HEIF podporuje nejvýše 52 Mpx a 16 384 px na stranu.')
    const pixels=await new Promise((resolve,reject)=>{
      image.display({width:w,height:h,data:new Uint8ClampedArray(w*h*4)},
        out=>out?resolve(out.data):reject(Error('Dekódování HEIF selhalo.')))
    })
    postMessage({pixels,w,h},[pixels.buffer])
  }catch(e){postMessage({error:e.message||'HEIF nelze načíst.'})}
  finally{for(const image of images)image.free()}
}
