// Centroids of isolated local maxima, followed by a rigid fit from star pairs.
export function stars(a,w,h){
  let sum=0,sq=0,n=0
  for(const v of a)if(Number.isFinite(v)){sum+=v;sq+=v*v;n++}
  const bg=sum/n,cut=bg+3*Math.sqrt(Math.max(0,sq/n-bg*bg))
  const points=[]
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
    const i=y*w+x,v=a[i]
    if(!(v>cut)||v<=a[i-1]||v<a[i+1]||v<=a[i-w]||v<a[i+w])continue
    let m=0,u=0,t=0
    for(let b=-2;b<=2;b++)for(let c=-2;c<=2;c++){
      const d=Math.max(0,a[i+b*w+c]-bg)
      m+=d;u+=c*d;t+=b*d
    }
    if(m>0)points.push({x:x+u/m,y:y+t/m,v,sharp:(v-bg)/m})
    if(points.length>=4096){points.sort((a,b)=>b.v-a.v);points.length=24}
  }
  return points.sort((a,b)=>b.v-a.v).slice(0,20)
}
export function align(ref,src){
  let best=null,score=0,err=Infinity
  for(const a of ref.slice(0,8))for(const b of ref.slice(0,10)){
    const x=b.x-a.x,y=b.y-a.y,d=x*x+y*y
    if(d<36)continue
    for(const p of src)for(const q of src){
      const u=q.x-p.x,v=q.y-p.y
      const length=Math.hypot(u,v)
      if(Math.abs(length-Math.sqrt(d))>1.5)continue
      const c=(x*u+y*v)/(Math.sqrt(d)*length),s=(x*v-y*u)/(Math.sqrt(d)*length)
      const dx=p.x-c*a.x+s*a.y,dy=p.y-s*a.x-c*a.y
      const used=new Set()
      let e=0
      for(const r of ref){
        const X=c*r.x-s*r.y+dx,Y=s*r.x+c*r.y+dy
        let min=2.25,match
        for(const z of src){
          const dist=(z.x-X)**2+(z.y-Y)**2
          if(dist<min&&!used.has(z)){min=dist;match=z}
        }
        if(match){used.add(match);e+=min}
      }
      if(used.size>=3&&(used.size>score||used.size===score&&e<err)){
        score=used.size;err=e;best={c,s,dx,dy,matches:score}
      }
    }
  }
  return best
}
export function warp(a,w,h,{c,s,dx,dy}){
  const out=new Float32Array(w*h).fill(NaN)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=c*x-s*y+dx,v=s*x+c*y+dy
    if(u<0||v<0||u>w-1||v>h-1)continue
    const l=Math.floor(u),t=Math.floor(v),i=t*w+l
    const j=i+(l<w-1?1:0),k=t<h-1?w:0
    const f=u-l,g=v-t
    out[y*w+x]=(a[i]*(1-f)+a[j]*f)*(1-g)+(a[i+k]*(1-f)+a[j+k]*f)*g
  }
  return out
}
export function clipped(values){
  let n=values.length
  if(n<5)return
  values.sort((a,b)=>a-b)
  const center=values[n>>1]
  const dev=values.map(x=>Math.abs(x-center)).sort((a,b)=>a-b)
  const limit=3*1.4826*dev[n>>1]
  while(values.length&&Math.abs(values.at(-1)-center)>limit)values.pop()
  while(values.length&&Math.abs(values[0]-center)>limit)values.shift()
}
