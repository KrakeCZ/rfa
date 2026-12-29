import {profiles} from '../rt/profiles.js?v=size1'

export function catalog(container,open){
  const select=container.querySelector('select')
  const download=container.querySelector('a')
  const note=container.querySelector('small')
  select.replaceChildren(...profiles.map(({name,url},i)=>
    new Option(name+' · '+url.split('?')[0].split('.').pop().toUpperCase(),i)))
  select.onchange=()=>{
    const {edge,url,name,hash}=profiles[select.selectedIndex]
    download.href=url
    download.textContent='Stáhnout '+name+' ↗'
    note.textContent=(edge?'ONNX · výchozí '+edge+' × '+edge:'LiteRT')+' · RGB 0 až 1 · SHA-256 '+hash.slice(0,12)+'…'
      +(/Retinexformer|HVI|^Multinex ·/.test(name)?' Náročnější model, začni náhledem.':'')
  }
  select.onchange()
  const button=document.createElement('button'),info=document.createElement('small')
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
}
