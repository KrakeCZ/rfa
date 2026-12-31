import {profiles} from '../rt/profiles.js?v=lite109'

export function catalog(container,open){
  const select=container.querySelector('select')
  const download=container.querySelector('a')
  const note=container.querySelector('small')
  select.replaceChildren(...profiles.map(({name,url},i)=>
    new Option(name+' · '+url.split('?')[0].split('.').pop().toUpperCase(),i)))
  // Only the photo studio has a sequence/RAW adapter. Reuse its download table.
  const rows=[...document.querySelectorAll('#modely tr[data-format]')]
  for(const row of rows){
    const option=new Option(row.cells[0].textContent+' · '+row.dataset.format,select.length)
    const link=row.querySelector('[data-adapter]')
    if(link){
      option.dataset.weightKind=link.dataset.adapter
      if(link.dataset.variant)option.dataset.variant=link.dataset.variant
    }
    select.add(option)
  }
  const help=container.querySelector('p')
  const extra=document.createElement('p')
  download.after(extra)
  const button=document.createElement('button'),info=document.createElement('small')
  select.onchange=()=>{
    const row=rows[select.selectedIndex-profiles.length]
    const adapter=row?.querySelector('[data-adapter]')
    extra.replaceChildren()
    extra.hidden=!adapter
    help.hidden=button.hidden=info.hidden=!!adapter
    if(row){
      const [source,...links]=row.cells[2].querySelectorAll('a')
      download.href=source.href
      download.textContent=(adapter?'Stáhnout ':'Autoři · ')+row.cells[0].textContent+' ↗'
      note.textContent=row.dataset.hint
      if(adapter){
        const launch=document.createElement('a')
        launch.href='#ports'
        launch.textContent='Otevřít adaptér'
        launch.onclick=e=>{e.preventDefault();adapter.click()}
        for(const link of links)extra.append(link.cloneNode(true),' · ')
        extra.append(launch)
      }
      return
    }
    const {edge,url,name,hash,nativeWidth,sizes}=profiles[select.selectedIndex]
    download.href=url
    download.textContent='Stáhnout '+name+' ↗'
    note.textContent=(edge?'ONNX · výchozí '+edge+' × '+edge:'LiteRT · výchozí '+nativeWidth+' × '+(sizes==='mobile'?nativeWidth*2/3:nativeWidth))+' · RGB 0 až 1 · SHA-256 '+hash.slice(0,12)+'…'
      +(/Retinexformer|HVI|^Multinex ·/.test(name)?' Náročnější model, začni náhledem.':'')
  }
  select.onchange()
  button.type='button'
  button.id='getRetinex'
  button.textContent='Načíst RetinexNet · experiment'
  info.setAttribute('role','status')
  info.textContent='Stáhne 8,1 MiB od weichen582 z GitHubu a sestaví ONNX 128 × 128. Pro offline použití zvol Uložit model.'
  container.append(button,info)
  button.onclick=async()=>{
    button.disabled=true
    info.textContent='Stahuji a kontroluji části Decom a Relight…'
    try{
      const {downloadRetinex}=await import('../rt/retinex.js')
      const file=await downloadRetinex()
      await open(file)
      info.textContent='ONNX sestaven · SHA-256 ověřeno. Před uložením zkontroluj výběr modelu.'
    }catch(e){info.textContent='RetinexNet · '+e.message}
    finally{button.disabled=false}
  }
  return ()=>rows[select.selectedIndex-profiles.length]?.querySelector('[data-adapter]')?.dataset.adapter
}

export function selectWeight(container,kind,title){
  const select=container.querySelector('select')
  const option=kind?[...select.options].find(({dataset})=>
    dataset.weightKind===kind&&(!dataset.variant||dataset.variant===title)):select.options[0]
  if(!option)throw Error('V katalogu chybí adaptér pro tyto váhy.')
  select.selectedIndex=option.index
  select.dispatchEvent(new Event('change'))
}
