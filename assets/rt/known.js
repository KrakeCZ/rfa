export const names=new Map([
 ['d9c3ab0ee808cbbe576aa3ea4c806b1e3117e47d807603bf03c0bb2f849667a6','DarkStar'],
 ['c9e743b2df74a7be82336650233f903abb6a47e3a8d478668893f8e912b28a46','Denoise'],
 ['21691f14cfa59fea9bd0c6c912830cc70e25cd410f3fb07660c4aab2fd6817a0','Nonstellar R2'],
 ['27729fb769300849a858a169db767bacfe5a884f20e1ffdd5db7c69e750b0f5a','Stellar'],
 ['710af1d2c85cc28f893a30e2b7da4d8ce97a7645580f9ef7bae44be21ec06df7','Satellite Removal'],
 ['ef7a152f50e688f1b71faf99f73dc212089ff1dd6ad48cb59be67297f276a7ce','SuperRes']
])
export const SR='09b757accd747d7e423c1d352b3e8f23e77cc5742d04bae958d4eb8082b76fa4'
export const srModels=[
  {hash:SR,size:4871181,title:'Real-ESRGAN ×4',scale:4},
  {hash:'5505e2d8baceac077a0978cdad5174f4d1eba28dcd417607aed6a4fcd271fae3',size:121756205,title:'SwinIR-L ×4',scale:4,edge:64},
  {hash:'4f17d96ebe9ece84257464c574d93a3cc3e7604da2097815e02952a1c84c1cb9',size:67156252,title:'Real-ESRGAN x2plus ×2',scale:2},
  {hash:'e839f18712dbace998cc0dc17933c5f2ac45036f6aa87a6178ed9ae344f61f7d',size:129160,title:'QuickSRNet Small ×4',scale:4,archive:true}
]
export function checkONNX(hash,sr){
  if(sr){
    const model=srModels.find(m=>m.hash===hash)
    if(!model)throw Error('Vyber původní ONNX nebo celý ZIP ze sekce Zvětšení.')
    return model.title
  }
  if(hash==='57c42837ad47a4d19edc50f3c5a2012c8c583ecccf29d3df5c4ecf8e88237c20')
    throw Error('Detektor stopy vrací jen skóre. Vyber obrazový model z tabulky.')
  if(!names.has(hash))throw Error('Neznámý otisk ONNX. Použij některý ze šesti uvedených obrazových modelů.')
  return names.get(hash)
}
