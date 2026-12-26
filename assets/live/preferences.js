// Only deliberate changes persist. Never store files, camera IDs or device constraints here.
export function preference(element,name){
  const key='rfa:choice:1:'+name
  const check=element.type==='checkbox'
  function save(){
    if(element.disabled||!element.validity.valid)return
    try{localStorage.setItem(key,check?String(element.checked):element.value)}catch{}
  }
  try{
    const value=localStorage.getItem(key)
    if(value!==null&&!element.disabled){
      if(check)element.checked=value==='true'
      else if(element.options){
        if([...element.options].some(o=>o.value===value))element.value=value
      }else{
        const previous=element.value
        element.value=value
        if(!element.value||!element.validity.valid)element.value=previous
      }
    }
  }catch{}
  element.addEventListener('change',save)
  return save
}

// Bind once. An unloaded custom category supplies the defaults for new
// files, but changing a loaded file never updates the category default.
export function modelBackends(scope,...selects){
  const initial=selects.map(el=>el.value)
  let current
  function save(){
    if(!current)return
    try{localStorage.setItem(current,JSON.stringify(selects.map(el=>el.value)))}catch{}
  }
  function read(key){
    try{
      const data=JSON.parse(localStorage.getItem(key))
      if(Array.isArray(data))return data
    }catch{}
    return []
  }
  for(const el of selects)el.addEventListener('change',save)
  function select(kind,hash){
    const base='rfa:backend:1:'+scope+':'+kind
    const next=hash?base+':'+hash:base
    if(next===current)return
    current=next
    const defaults=read(base),stored=hash?read(next):defaults
    selects.forEach((el,i)=>{
      const value=stored[i]??defaults[i]
      el.value=[...el.options].some(o=>o.value===value)?value:initial[i]
    })
  }
  return {select,save}
}
