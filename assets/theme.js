// Pick a theme before the first paint. Only this preference survives a reload.
;(() => {
  const root=document.documentElement
  const key='rfa-theme'
  const apply=light=>{
    root.dataset.theme=light?'light':'dark'
    document.querySelector('meta[name="theme-color"]').content=light?'#f6f7f9':'#0b111b'
    const button=document.getElementById('theme')
    if(!button)return
    button.hidden=false
    button.title=light?'Zapnout tmavý režim':'Zapnout světlý režim'
    button.setAttribute('aria-label',button.title)
  }
  let light=false
  try {light=localStorage.getItem(key)==='light'} catch { /* Private window. */ }
  apply(light)
  addEventListener('DOMContentLoaded',()=>{
    apply(light)
    document.getElementById('theme').onclick=()=>{
      apply(light=!light)
      try {localStorage.setItem(key,root.dataset.theme)} catch { /* Use session only. */ }
    }
  })
})()

// A reset tab must not discard an active export in another editor.
if(navigator.locks){
  let release,cleaning=false
  addEventListener('pageshow',e=>{
    if(e.persisted&&cleaning){location.reload();return}
    cleaning=false
    const open=new Promise(resolve=>{release=resolve})
    navigator.locks.request('vision-studio-active',{mode:'shared'},()=>open).catch(()=>{})
  })
  addEventListener('click',e=>{if(e.target.closest?.('.cleanupLink')&&!e.defaultPrevented)cleaning=true})
  addEventListener('pagehide',()=>release?.())
}
