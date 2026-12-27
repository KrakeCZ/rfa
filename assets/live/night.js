// One history per live worker. Estimate translation in model input pixels.
// Flat, repetitive and changing scenes must not drive the viewport.
const limit=(v,m)=>Math.max(-m,Math.min(m,v))
function shift(a,b,w,h,r,delta){
  const step=Math.max(2,Math.floor(Math.sqrt(w*h/530)))
  const border=r+1
  let best=Infinity,second=Infinity,dx=0,dy=0,zero
  for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
    let cost=0,n=0
    const off=y*w+x
    for(let j=border;j<h-border;j+=step)for(let i=j*w+border;i<(j+1)*w-border;i+=step){
      cost+=Math.min(32,Math.abs(a[i]-b[i-off]-delta))
      n++
    }
    cost/=n
    if(!x&&!y)zero=cost
    if(cost<best){second=best;best=cost;dx=x;dy=y}
    else if(cost<second)second=cost
  }
  if(best>11||!Number.isFinite(best))return null
  if(zero-best<.55||second-best<.22)return zero<7?{dx:0,dy:0,still:true}:null
  return {dx,dy}
}

export function nightFilter(){
  let last,history,scratch,plane,change,stamp,key,mean,smoothed,x=0,y=0
  return function process(p,w,h,{noise,steady,flicker,autoLight,time,epoch}){
    const id=[w,h,epoch].join('/')
    const n=w*h
    if(!plane||plane.length!==n||change.length!==Math.ceil(w/4)*Math.ceil(h/4)){
      change=new Float32Array(Math.ceil(w/4)*Math.ceil(h/4))
      plane=new Uint8Array(n)
      last=new Uint8Array(n)
      history=new Uint8ClampedArray(n*4)
      scratch=new Uint8ClampedArray(n*4)
    }
    let sum=0
    for(let i=0,k=0;i<n;i++,k+=4){
      const v=(77*p[k]+150*p[k+1]+29*p[k+2]+128)>>8
      plane[i]=v
      sum+=v
    }
    const avg=sum/n,delta=avg-mean
    const r=Math.min(9,Math.floor(Math.min(w,h)/10))
    const continuous=id===key&&time>stamp&&time-stamp<750&&Math.abs(delta)<12
    const motion=continuous&&r&&(noise||steady)?shift(plane,last,w,h,r,delta):null
    if(!motion){x=0;y=0}
    const margin=steady?r:0
    if(motion&&steady){
      x=limit((x+motion.dx)*.86,margin)
      y=limit((y+motion.dy)*.86,margin)
    }
    // A block gate catches small coherent changes, a channel gate protects
    // individual edges. Never blend across a cut or beyond the last frame.
    if(motion&&noise&&Math.abs(delta)<6){
      const {dx,dy}=motion
      const scale=noise/100*.73
      const cols=Math.ceil((w-Math.abs(dx))/4),rows=Math.ceil((h-Math.abs(dy))/4)
      let cell=0
      for(let j=Math.max(0,dy);j<Math.min(h,h+dy);j+=4)
        for(let i=Math.max(0,dx);i<Math.min(w,w+dx);i+=4){
          const endX=Math.min(i+4,w,w+dx),endY=Math.min(j+4,h,h+dy)
          let diff=0
          for(let row=j;row<endY;row++)for(let col=i;col<endX;col++)
            diff+=plane[row*w+col]-last[(row-dy)*w+col-dx]
          change[cell++]=diff/((endX-i)*(endY-j))-delta
        }
      // A faint moving edge often spans multiple adjacent blocks. Check
      // coherent changes along both axes before accepting the history.
      cell=0
      for(let j=Math.max(0,dy);j<Math.min(h,h+dy);j+=4)
        for(let i=Math.max(0,dx);i<Math.min(w,w+dx);i+=4){
          const endX=Math.min(i+4,w,w+dx),endY=Math.min(j+4,h,h+dy)
          const k=cell++,v=change[k]
          const across=k%cols&&k%cols<cols-1?Math.abs(change[k-1]+v+change[k+1])/3:0
          const down=k>=cols&&k<(rows-1)*cols?Math.abs(change[k-cols]+v+change[k+cols])/3:0
          const gate=scale*Math.min(1,1.7-Math.abs(v)*.52,2.4-Math.max(across,down)*1.25)
          if(gate<=0)continue
          for(let row=j;row<endY;row++)for(let col=i;col<endX;col++){
            let k=(row*w+col)*4,b=k-(dy*w+dx)*4
            const d=Math.max(Math.abs(p[k]-history[b]),Math.abs(p[k+1]-history[b+1]),Math.abs(p[k+2]-history[b+2]))
            if(d>=11)continue
            const mix=gate*Math.min(1,(11-d)/6)
            for(let c=0;c<3;c++)p[k+c]+=mix*(history[b+c]-p[k+c])
          }
        }
    }
    scratch.set(p)
    const tmp=history;history=scratch;scratch=tmp
    const old=last;last=plane;plane=old
    key=id;stamp=time;mean=avg
    smoothed=continuous ? .8*smoothed+.2*avg:avg
    // Bounded digital correction. Black stays black. No sensor commands.
    const gain=(autoLight?Math.min(2,Math.max(1,38/Math.max(1,smoothed))):1)*
      (flicker?1+limit((smoothed-avg)/Math.max(12,avg),.18)*flicker/100:1)
    if(gain!==1)for(let k=0;k<p.length;k+=4)for(let c=0;c<3;c++)p[k+c]*=gain
    return {gain,tracked:!!motion,dx:motion?.dx||0,dy:motion?.dy||0,
      crop:margin?{x:x*steady/100/w,y:y*steady/100/h,borderX:margin/w,borderY:margin/h}:null}
  }
}

// Bounded sum for 32 eight-bit RGB frames. A partial result is for display only.
export function accumulator(w,h,total){
  if(![w,h,total].every(Number.isInteger)||w<1||h<1||Math.max(w,h)>1024||total<2||total>32)
    throw Error('Neplatné rozměry série.')
  const sum=new Uint16Array(w*h*4)
  let count=0
  return (pixels,preview)=>{
    if(count>=total||pixels.length!==sum.length)throw Error('Změnil se rozměr snímku.')
    count++
    const done=count===total
    for(let i=0;i<sum.length;i++)sum[i]+=pixels[i]
    if(!done&&!preview)return {count}
    const step=done?1:Math.max(1,Math.ceil(Math.max(w,h)/320))
    const width=Math.ceil(w/step),height=Math.ceil(h/step)
    const rgba=step===1?pixels:new Uint8ClampedArray(width*height*4)
    for(let j=0,k=0;j<h;j+=step)for(let i=0;i<w;i+=step){
      const pos=4*(j*w+i)
      for(let c=0;c<4;c++)rgba[k++]=sum[pos+c]/count
    }
    return {count,done,rgba,width,height}
  }
}
