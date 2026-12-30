// Only opt in after testing the exact export at every size. An arbitrary
// TFLite shape or a model filename is not evidence that resizing is safe.
const groups={
  mobile:[192,240,288,384,480,600],
  cpga:[128,160,192,224,256],
  former:[128,160,192],
  hvi:[128,160,192,224,256],
  retinex:[128,160,192,224,256],
  rgb:[128,160,192,224,256,320,384,448,512],
  // Zero-DCE++ downsamples by 12 before upsampling the curve.
  curve12:[144,192,240,288,336,384,432,480]
}
export const sides=profile=>groups[profile?.sizes]||[]

const height=(profile,w)=>profile.sizes==='mobile'?w*2/3:w
export function sized(spec,n){
  if(!sides(spec.profile).includes(n))throw Error('Profil tento rozměr nepodporuje.')
  const h=height(spec.profile,n)
  const resize=t=>({...t,w:n,h,shape:t.layout==='NHWC'?[1,h,n,3]:[1,3,h,n]})
  return {...spec,input:resize(spec.input),output:resize(spec.output)}
}

const key=(scope,spec)=>'rfa:input:v1:'+scope+':'+spec.hash
export function restoreInput(scope,spec){
  let n
  try{n=Number(localStorage.getItem(key(scope,spec)))}catch{}
  return sides(spec.profile).includes(n)?sized(spec,n):spec
}
export function changeInput(scope,spec,n){
  const next=sized(spec,n)
  try{localStorage.setItem(key(scope,spec),String(n))}catch{}
  return next
}
export function showInput(select,active,spec){
  select.parentElement.hidden=!active
  if(!active)return
  const sizes=sides(spec?.profile)
  select.disabled=!sizes.length
  if(!spec)select.replaceChildren(new Option('Nejdřív vyber model',''))
  else if(!sizes.length)select.replaceChildren(new Option(spec.input.w+' × '+spec.input.h+' px · pevný profil',''))
  else {
    select.replaceChildren(...sizes.map(n=>new Option(n+' × '+height(spec.profile,n)+' px'+
      (n===(spec.profile.edge??spec.profile.nativeWidth)?' · výchozí':n>=384?' · náročné':''),String(n))))
    select.value=String(spec.input.w)
  }
  select.nextElementSibling.textContent=!spec?'Možnosti určíme podle souboru.':sizes.length?
    'Větší vstup vyžaduje více paměti. Při potížích vyber výchozí velikost.':
    'Pro tento soubor používáme původní rozměry. Další velikosti nejsou ověřené.'
}
