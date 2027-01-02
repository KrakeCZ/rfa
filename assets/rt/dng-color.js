// Display transform only. Use one D65 profile (or the sole matrix).
// Adapt the scene neutral to the sRGB white point in Bradford space.
const d65=[.95047,1,1.08883]
const bradford=[.8951,.2664,-.1614,-.7502,1.7135,.0367,.0389,-.0685,1.0296]
const srgb=[3.2404542,-1.5371385,-.4985314,-.969266,1.8760108,.041556,.0556434,-.2040259,1.0572252]
const diagonal=([r,g,b])=>[r,0,0,0,g,0,0,0,b]
const apply=(m,[x,y,z])=>[0,3,6].map(i=>m[i]*x+m[i+1]*y+m[i+2]*z)
const multiply=(a,b)=>a.map((_,k)=>{
  const i=k-k%3,j=k%3
  return a[i]*b[j]+a[i+1]*b[j+3]+a[i+2]*b[j+6]
})
function check(ok){
  if(!ok)throw Error('Chybí použitelný barevný profil DNG nebo bílý bod (AsShotNeutral či AsShotWhiteXY). Vypni převod barev BRVE.')
}
function inverse([a,b,c,d,e,f,g,h,i]){
  const adj=[e*i-f*h,c*h-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d]
  const det=a*adj[0]+b*adj[3]+c*adj[6]
  check(Number.isFinite(det)&&Math.abs(det)>1e-9)
  return adj.map(v=>v/det)
}
export function displayMatrix({matrix,neutral,balance,calibration,forward,whiteXY=[]}){
  for(const m of [matrix,calibration])check(m.length===9&&m.every(Number.isFinite))
  const positive=v=>v.length===3&&v.every(n=>Number.isFinite(n)&&n>0)
  check(positive(balance))
  const individual=multiply(diagonal(balance),calibration)
  const camera=multiply(individual,matrix)
  let xyz=inverse(camera)
  if(whiteXY.length){
    const [x,y]=whiteXY
    check(!neutral.length&&whiteXY.length===2&&x>0&&y>0&&x+y<1)
    const v=apply(camera,[x/y,1,(1-x-y)/y])
    check(positive(v))
    neutral=v.map(n=>n/Math.max(...v))
  }
  check(positive(neutral))
  if(forward!==undefined){
    // DNG: undo individual camera calibration before white balancing.
    // ForwardMatrix maps equal reference RGB to XYZ D50. Allow rounding
    // of the profile coefficients and normalize those small deviations.
    const d50=[.96422,1,.82521]
    check(forward.length===9&&forward.every(Number.isFinite))
    inverse(forward)
    const sums=apply(forward,[1,1,1])
    check(sums.every((v,i)=>Math.abs(v-d50[i])<.01))
    const normalized=multiply(diagonal(d50.map((v,i)=>v/sums[i])),forward)
    const reference=inverse(individual)
    const refWhite=apply(reference,neutral)
    check(positive(refWhite))
    xyz=multiply(normalized,multiply(diagonal(refWhite.map(v=>1/v)),reference))
  }
  const white=apply(bradford,apply(xyz,neutral))
  check(white.every(v=>v>1e-6))
  const scale=diagonal(apply(bradford,d65).map((v,i)=>v/white[i]))
  const transform=[srgb,inverse(bradford),scale,bradford,xyz].reduce(multiply)
  check(transform.every(v=>Number.isFinite(v)&&Math.abs(v)<100))
  return transform
}
export function colorPreview(raw,m,rgb=new Float32Array(raw.length/4*3)){
  for(let i=0,j=0;i<raw.length;i+=4){
    const r=raw[i],g=(raw[i+1]+raw[i+2])/2,b=raw[i+3]
    for(let k=0;k<9;k+=3){
      const v=Math.max(0,Math.min(1,r*m[k]+g*m[k+1]+b*m[k+2]))
      rgb[j++]=v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055
    }
  }
  return rgb
}
