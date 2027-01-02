// Mirror an even active area, including its black level corrections. Keep the
// original identity for series validation. Never allocate another full mosaic.
export function asRGGB(raw){
  const {w,h,order,black}=raw
  const red=['0112','1021','1201','2110'].indexOf(order.join(''))
  if(red<0||w%2||h%2)throw Error('Vyber sudou oblast s Bayerovou maskou 2 × 2.')
  if(!red)return raw
  const flipX=!!(red&1),flipY=!!(red&2)
  const mirror=fn=>(x,y)=>fn(flipX?w-1-x:x,flipY?h-1-y:y)
  return {...raw,flipX,flipY,load:raw.load&&((y,n)=>raw.load(flipY?h-y-n:y,n)),order:[0,1,1,2],at:mirror(raw.at),
    blackAt:raw.blackAt&&mirror(raw.blackAt),
    black:Array.isArray(black)?black.map((_,k)=>black[k^red]):black}
}

// Only finished rows can be mutated. Move RGB pixels or whole packed RAW cells,
// preserving model channel order. The last band can be shorter than the rest.
export function restoreBand(data,w,h,channels,y,{flipX,flipY}){
  if(!flipX&&!flipY)return y
  const rows=data.length/(w*channels)
  for(let j=0;j<rows;j++){
    const target=flipY?rows-1-j:j
    if(target<j)break
    for(let i=0;i<w;i++){
      const a=(j*w+i)*channels,b=(target*w+(flipX?w-1-i:i))*channels
      if(a>=b)break
      for(let k=0;k<channels;k++){
        const value=data[a+k]
        data[a+k]=data[b+k]
        data[b+k]=value
      }
    }
  }
  return flipY?h-y-rows:y
}
