import {profiles} from '../rt/profiles.js?v=size1'

export function catalog(container){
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
}
