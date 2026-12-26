// Browser frame callbacks give evidence of delivery, not physical sensor time.
export const SOURCE_LIMIT=1000, RESULT_LIMIT=750, STOP_LIMIT=5000
export function freshness(now,sourceAt,resultAt,muted=false) {
  if(muted||now-sourceAt>=SOURCE_LIMIT)return 'missing'
  if(resultAt==null)return 'waiting'
  return now-resultAt>=RESULT_LIMIT?'late':'on'
}
// Sample the *input* canvas before filtering. This measures encoded levels,
// never illuminance, scene visibility, or whether the image contains an object.
export function levels(pixels) {
  const count=pixels.length/4
  const stride=Math.max(1,Math.floor(count/4096))
  let n=0,black=0,white=0
  for(let i=0;i<pixels.length;i+=stride*4) {
    const y=299*pixels[i]+587*pixels[i+1]+114*pixels[i+2]
    if(y<=8000)black++
    if(y>=247000)white++
    n++
  }
  return {darkPct:Math.round(100*black/n),brightPct:Math.round(100*white/n)}
}
