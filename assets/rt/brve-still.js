import {restoreBand} from './bayer.js'
import {openTemporal,previewRaw} from './temporal.js?v=tiles155'

// Snapshot normalized rows before blendFrames reuses its scratch arrays.
// PNG is optional. Losing the canvas must not discard the float result.
export async function brveStill(file,packed,report,gpu,decoder,convert=previewRaw){
  const [,,h,w]=packed.shape
  const orientation=packed.sensors[0]
  const chunks=[]
  let ctx,clipped=0,next=0
  try{ctx=new OffscreenCanvas(w,h).getContext('2d')}catch{}
  function write(values,y){
    if(y!==next||values.length%(4*w))throw Error('Neplatné pořadí řádků BRVE.')
    const rows=values.length/(4*w)
    next+=rows
    const outY=restoreBand(values,w,h,4,y,orientation)
    chunks.push(new Blob([values]))
    if(!ctx)return
    try{
      const data=convert(values)
      const image=ctx.createImageData(w,rows)
      for(let i=0,j=0;i<data.length;j+=4){
        for(let c=0;c<3;c++){
          const v=data[i++]
          if(v<0||v>1)clipped++
          image.data[j+c]=Math.round(255*Math.max(0,Math.min(1,v)))
        }
        image.data[j+3]=255
      }
      ctx.putImageData(image,0,outY)
    }catch{ctx=null}
  }
  const graph=await openTemporal('brve',file,1,gpu,decoder)
  let result
  try{result=await graph.render(packed,report,write)}
  finally{await graph.close()}
  result.blob=new Blob(orientation.flipY?chunks.reverse():chunks)
  if(next!==h||result.blob.size!==w*h*16)throw Error('Neúplný výstup BRVE.')
  try{result.png=await ctx.canvas.convertToBlob({type:'image/png'});result.clipped=clipped}
  catch{result.previewFailed=true}
  return result
}
