import {MIR_SIDES} from './models.js?v=mir2'

export const mirSizes=MIR_SIDES.map(n=>[n,n+' × '+n+' px'+(n===400?' · původní graf':n>=256?' · náročné':'')])

// Keep the native selector for keyboard and assistive technology. The visible
// shortcuts dispatch the same change event, including camera restart handling.
export function resolution(select,scope,initial){
  const key='rfa:mir:side:'+scope
  let value=initial
  try{
    const n=Number(localStorage.getItem(key))
    if(MIR_SIDES.includes(n))value=n
  }catch{}
  const grid=document.createElement('div')
  grid.className='resolutionGrid'
  grid.setAttribute('role','group')
  grid.setAttribute('aria-label','Strana výpočtu v pixelech')
  select.after(grid)
  const buttons=new Map()
  function update(active){
    if(!active)return
    for(const [n,b] of buttons)b.setAttribute('aria-pressed',String(select.value===String(n)))
  }
  for(const n of MIR_SIDES){
    const b=document.createElement('button')
    b.type='button'
    b.textContent=n
    b.setAttribute('aria-label',n+' × '+n+' px')
    b.onclick=()=>{
      if(select.disabled||select.value===String(n))return
      select.value=String(n)
      select.dispatchEvent(new Event('change',{bubbles:true}))
    }
    grid.append(b)
    buttons.set(n,b)
  }
  if(scope==='photo'){
    select.replaceChildren(...mirSizes.map(([n,s])=>new Option(s,String(n))))
    select.value=String(value)
  }
  function show(active){
    grid.hidden=!active
    update(active)
  }
  show(scope==='photo')
  select.addEventListener('change',()=>{
    if(grid.hidden||!MIR_SIDES.includes(Number(select.value)))return
    update(true)
    try{localStorage.setItem(key,select.value)}catch{}
  })
  return {value,show}
}
