import {MIR_SIDES} from './models.js?v=prep1'

export const mirSizes=MIR_SIDES.map(n=>[n,n+' × '+n+' px'+(n===400?' · původní graf':n>=256?' · náročné':'')])

// Camera reuses the same select for Zero-DCE and MIRNet.
export function resolution(select,scope,initial,isMir=()=>true){
  const key='rfa:mir:side:'+scope
  let value=initial
  try{
    const n=Number(localStorage.getItem(key))
    if(MIR_SIDES.includes(n))value=n
  }catch{}
  if(scope==='photo'){
    select.replaceChildren(...mirSizes.map(([n,s])=>new Option(s,String(n))))
    select.value=String(value)
  }
  select.addEventListener('change',()=>{
    if(!isMir()||!MIR_SIDES.includes(Number(select.value)))return
    try{localStorage.setItem(key,select.value)}catch{}
  })
  return value
}
