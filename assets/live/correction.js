// Display-only residual map. The model still owns one immutable input at a
// time. Never blend an old frame into the new picture or feed it back to AI.
export function sceneCut(a,b){
  if(a.length!==b.length)return true
  const step=Math.max(1,Math.floor(a.length/4096))*4
  let change=0,n=0
  for(let i=0;i<a.length;i+=step){
    change+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])
    n++
  }
  return change>3*42*n
}

export function correct(pixels,map,now){
  if(!map||now<map.at||now-map.at>=450||sceneCut(pixels,map.base))return false
  const {base,result}=map
  const strength=map.strength/100*Math.min(1,(450-(now-map.at))/150)
  for(let i=0;i<pixels.length;i+=4){
    const d=Math.max(Math.abs(pixels[i]-base[i]),Math.abs(pixels[i+1]-base[i+1]),Math.abs(pixels[i+2]-base[i+2]))
    if(d>=48)continue
    const weight=strength*Math.min(1,(48-d)/36)
    pixels[i]+=weight*(result[i]-base[i])
    pixels[i+1]+=weight*(result[i+1]-base[i+1])
    pixels[i+2]+=weight*(result[i+2]-base[i+2])
  }
  return true
}

export function liveMap(){
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  // Resample both sides of the residual identically, only at model cadence.
  // Never resize the live camera frame to match the smaller inference.
  let scratch
  function project(pixels,w,h,W,H){
    if(w===W&&h===H)return pixels
    scratch??=document.createElement('canvas')
    if(scratch.width!==w)scratch.width=w
    if(scratch.height!==h)scratch.height=h
    scratch.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0)
    if(canvas.width!==W)canvas.width=W
    if(canvas.height!==H)canvas.height=H
    ctx.drawImage(scratch,0,0,W,H)
    return ctx.getImageData(0,0,W,H).data
  }
  const times=[]
  let pending,map,geometry,shown=0,corrected=0,lastAge=null
  return {
    begin(pixels,key,at,strength,w,h,W,H){
      if(geometry!==key){geometry=key;map=null}
      const base=project(pixels,w,h,W,H)
      pending={base:base===pixels?pixels.slice():base,at,strength,w,h,W,H}
    },
    finish(result,w,h){
      if(pending&&pending.w===w&&pending.h===h&&result.length===4*w*h){
        map={...pending,result:project(result,w,h,pending.W,pending.H)}
      }else map=null
      pending=null
    },
    render(w,h,key,draw,original,processed,now){
      if(geometry!==key){map=pending=null;return false}
      if(canvas.width!==w)canvas.width=w
      if(canvas.height!==h)canvas.height=h
      draw(ctx)
      const image=ctx.getImageData(0,0,w,h)
      if(pending&&sceneCut(image.data,pending.base))pending=null
      original.drawImage(canvas,0,0)
      if(correct(image.data,map,now)){
        processed.putImageData(image,0,0)
        corrected++
        lastAge=now-map.at
      }else{
        map=null
        lastAge=null
        processed.drawImage(canvas,0,0)
      }
      shown++
      times.push(now)
      if(times.length>60)times.shift()
      return true
    },
    report(){
      const span=times.at(-1)-times[0]
      return {shown,corrected,original:shown-corrected,mapAgeMs:lastAge==null?null:Math.round(lastAge),
        canvasFps:span>0?Math.round(1000*(times.length-1)/span*10)/10:null}
    }
  }
}
