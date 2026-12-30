import {hash as retinexHash} from '../rt/retinex-template.js'
// Local image-to-image TFLite files. Only read enough of the FlatBuffer to
// check resource limits, image layout and quantization. LiteRT loads the
// graph separately, in a disposable worker, after an explicit user action.
import {profiles} from '../rt/profiles.js?v=lite109'
export const maxBytes=128*1024*1024
export const maxSide=1024
const bad='Soubor nemá čitelnou strukturu TFLite. Vyber celý soubor .tflite.'
const one='Model musí mít jeden obrazový vstup a jeden obrazový výstup.'
const types=new Map([[0,'float32'],[3,'uint8'],[9,'int8']])
const arrays={float32:Float32Array,uint8:Uint8Array,int8:Int8Array}

function check(condition,message=bad) {
  if(!condition)throw Error(message)
}
export function imageSpec(shape,dtype,scale,zero) {
  check(shape.length===4 && shape[0]===1,one+' Očekávám čtyři rozměry a dávku 1.')
  const last=shape[3]===1||shape[3]===3
  const [h,w,c]=last?shape.slice(1):[shape[2],shape[3],shape[1]]
  check(c===1||c===3,'Model musí vracet a přijímat obraz s jedním nebo třemi kanály (NHWC nebo NCHW).')
  check([w,h].every(n=>Number.isInteger(n)&&n>=4&&n<=maxSide),'Šířka i výška obrazu musí být pevné, od 4 do 1024 px.')
  check(Object.hasOwn(arrays,dtype),'Podporované typy vstupu a výstupu jsou float32, uint8 a int8.')
  let range='unit'
  if(dtype==='float32') {
    scale=1
    zero=0
  } else {
    const min=dtype==='uint8'?0:-128
    if(dtype==='uint8' && scale==null && zero==null) {scale=1;zero=0}
    check(Number.isFinite(scale)&&scale>0&&Number.isInteger(zero)&&zero>=min&&zero<=min+255,
      'Chybí platná škála nebo nulový bod osmibitového obrazu.')
    // Normalization is a hint, independent of the quantization parameters.
    range=scale*255>4?'byte':(min-zero)*scale<-.25?'signed':'unit'
  }
  return {shape,dtype,w,h,c,layout:last?'NHWC':'NCHW',scale,zero,range}
}

export function inspectModel(bytes) {
  return inspectLite(bytes)
}
function inspectLite(bytes,resize) {
  check(bytes.byteLength<=maxBytes,'Soubor překračuje limit 128 MiB.')
  const v=new DataView(bytes)
  const checkAt=(p,n)=>{check(p>=0&&p+n<=v.byteLength);return p}
  const byte=p=>v.getUint8(checkAt(p,1))
  const u16=p=>v.getUint16(checkAt(p,2),true)
  const i32=p=>v.getInt32(checkAt(p,4),true)
  const u32=p=>v.getUint32(checkAt(p,4),true)
  const ref=p=>{
    const d=u32(p)
    check(d>=4)
    return checkAt(p+d,4)
  }
  // FlatBuffer vtables can be shared and can precede or follow a table.
  function field(t,k,n=4) {
    const vt=t-i32(t), size=u16(vt), length=u16(vt+2)
    check(size>=4&&size%2===0&&length>=4)
    checkAt(vt,size)
    checkAt(t,length)
    if(4+2*k>=size)return 0
    const off=u16(vt+4+2*k)
    if(!off)return 0
    check(off>=4&&off+n<=length)
    return t+off
  }
  function vector(t,k,stride=4) {
    const address=field(t,k)
    if(!address)return {start:0,length:0}
    const p=ref(address), length=u32(p)
    return {start:checkAt(p+4,length*stride),length}
  }
  function item(vec,i) {
    check(i>=0&&i<vec.length)
    return ref(vec.start+4*i)
  }
  function scalar(t,k) {
    const a=field(t,k)
    return a?u32(a):0
  }
  function byteField(t,k) {
    const a=field(t,k,1)
    return a?byte(a):0
  }
  check(bytes.byteLength>=16&&u32(4)===0x334c4654,'Chybí značka TFL3. Vyber rozbalený soubor .tflite.')
  const model=ref(0)
  check(scalar(model,0)===3,'Očekávám model TFLite verze 3.')
  const graphs=vector(model,2), signatures=vector(model,7)
  check(graphs.length===1&&signatures.length<=1,'Vyexportuj jeden výpočetní graf s nejvýše jednou signaturou.')
  const graph=item(graphs,0), tensors=vector(graph,0), ops=vector(graph,3), codes=vector(model,1)
  check(tensors.length>0&&tensors.length<=32768&&ops.length<=16384&&codes.length<=1024,
    'Model má příliš mnoho operací nebo tenzorů pro mobilní náhled.')
  for(let i=0;i<codes.length;i++) {
    const t=item(codes,i)
    check(byteField(t,0)!==32&&scalar(t,3)!==32&&!field(t,1),
      'Vlastní operace a Flex nejsou v této verzi dostupné. Použij vestavěné operace LiteRT.')
  }
  function io(k) {
    const indices=vector(graph,k)
    check(indices.length===1,one)
    const index=i32(indices.start), t=item(tensors,index)
    if(signatures.length) {
      const sig=item(signatures,0), maps=vector(sig,k-1)
      check(scalar(sig,4)===0&&maps.length===1&&scalar(item(maps,0),1)===index,one)
    }
    const dims=vector(t,0), declared=vector(t,7)
    check(dims.length===4,one+' Očekávám tvar NHWC nebo NCHW.')
    const shape=Array.from({length:4},(_,j)=>i32(dims.start+j*4))
    if(declared.length) {
      check(declared.length===4&&shape.every((n,j)=>{
        const sig=i32(declared.start+j*4)
        return sig===n||(j===0&&sig===-1&&n===1)
      }),'Dynamická výška, šířka nebo počet kanálů. Exportuj model s pevnou velikostí obrazu.')
    }
    const dtype=types.get(byteField(t,1))
    let scale,zero
    const q=field(t,4)
    if(q&&dtype!=='float32') {
      const qt=ref(q), scales=vector(qt,2), zeros=vector(qt,3,8)
      check(!byteField(qt,4)&&scales.length<=1&&zeros.length<=1,
        'Pro obraz je podporována pouze jedna kvantizační škála na celý tenzor.')
      if(scales.length)scale=v.getFloat32(scales.start,true)
      if(zeros.length)zero=Number(v.getBigInt64(zeros.start,true))
    }
    return imageSpec(shape,dtype,scale,zero)
  }
  // Called only on a fresh worker copy after an exact catalog SHA-256 match.
  if(resize){
    const {w,h}=resize.input,mobile=resize.profile.sizes==='mobile'
    let changed=0
    for(let i=0;i<tensors.length;i++){
      const dims=vector(item(tensors,i),0)
      for(let j=0;j<dims.length;j++){
        const pos=dims.start+4*j,n=i32(pos)
        if(n<=128)continue
        const value=mobile?({400:h,600:w,404:h+4,604:w+4})[n]:n===256?w:null
        check(value)
        v.setInt32(pos,value,true)
        changed++
      }
    }
    check(changed===(mobile?42:161))
    if(!mobile){
      // CPGA-Net: Slice/Reshape constants (tensors 63,45,36), then
      // global max pool kernel and stride (operators 90,60).
      for(const pos of [784,788,22700,23392,55388,55392,55396,55400,56844,56848,56852,56856]){
        check(i32(pos)===256)
        v.setInt32(pos,w,true)
      }
      // Two spatial Sum -> Mul means. Leave the channel factor 1/16 alone.
      for(const pos of [33496,33528]){
        check(v.getFloat32(pos,true)===1/256)
        v.setFloat32(pos,1/w,true)
      }
    }
  }
  const input=io(1),output=io(2)
  check(input.w===output.w&&input.h===output.h,'Vstupní a výstupní obraz musí mít stejnou šířku a výšku.')
  // Bound declared intermediate sizes too. Runtime memory can still vary.
  for(let i=0;i<tensors.length;i++) {
    const dims=vector(item(tensors,i),0)
    check(dims.length<=16)
    let count=1
    for(let j=0;j<dims.length;j++) {
      const n=i32(dims.start+4*j)
      check(n>=0&&n<=33554432&&(count*=Math.max(1,n))<=33554432,
        'Vnitřní tenzor překračuje limit mobilního náhledu nebo má neurčitou velikost.')
    }
  }
  return {input,output}
}

export async function readCustom(file,side) {
  check(file&&file.size<=maxBytes,'Vyber model do 128 MiB.')
  const bytes=await file.arrayBuffer()
  const sum=await crypto.subtle.digest('SHA-256',bytes)
  const hash=Array.from(new Uint8Array(sum),b=>b.toString(16).padStart(2,'0')).join('')
  const profile=hash===retinexHash?{name:"RetinexNet · experiment",retinex:true,sizes:'retinex',edge:128,hash}:profiles.find(p=>p.hash===hash)
  if(profile?.edge){
    const image=imageSpec([1,3,profile.edge,profile.edge],'float32')
    return {bytes,spec:{input:image,output:image,profile,hash}}
  }
  if(!profile&&/\.(?:pt|pth|onnx)$/i.test(file.name)&&
     (bytes.byteLength<8||new DataView(bytes).getUint32(4,true)!==0x334c4654))
    throw Error('Neznámý otisk. Pro PT, PTH a ONNX vyber přesný soubor z nabídky. Pro Cosmic Clarity použij Astro ONNX.')
  const spec={...inspectModel(bytes),hash,profile}
  if(profile?.nativeWidth&&side!=null&&side!==spec.input.w){
    const {sized}=await import('./input-size.js?v=lite109')
    const resized=sized(spec,side)
    const actual=inspectLite(bytes,resized)
    check(actual.input.shape.join()===resized.input.shape.join()&&actual.output.shape.join()===resized.output.shape.join())
    return {bytes,spec:{...actual,hash,profile}}
  }
  return {bytes,spec}
}
export function matchRuntime(model,spec) {
  for(const [tensors,expected] of [[model.getInputDetails(),spec.input],[model.getOutputDetails(),spec.output]]) {
    check(tensors.length===1&&tensors[0].dtype===expected.dtype&&
      Array.from(tensors[0].shape).join()===expected.shape.join(),
      'Rozměry nebo typ obrazu po načtení nesouhlasí s údaji v souboru.')
  }
}

// Keep padding black in the *image* domain, including for signed models.
export function codec({input,output},{inRange,outRange,order,manual}) {
  const ranges={unit:[1,0],signed:[2,-1],byte:[255,0]}
  check(Object.hasOwn(ranges,inRange)&&Object.hasOwn(ranges,outRange)&&['rgb','bgr'].includes(order))
  const [a,b]=ranges[inRange], [c,d]=ranges[outRange]
  const {w:W,h:H}=input, plane=W*H
  const data=new arrays[input.dtype](plane*input.c)
  const min=input.dtype==='uint8'?0:-128
  const encode=v=>{
    const real=manual?v/manual.inScale-manual.inOffset:v*a/255+b
    return input.dtype==='float32'?real:Math.max(min,Math.min(min+255,Math.round(real/input.scale)+input.zero))
  }
  const decode=v=>{
    check(Number.isFinite(v),'Výstup obsahuje neplatné hodnoty. Zkontroluj rozsah nebo export modelu.')
    const real=(v-output.zero)*output.scale
    return manual?real*manual.outScale+manual.outOffset:real*(255/c)-d*(255/c)
  }
  const index=(spec,pos,k)=>spec.layout==='NHWC'?pos*spec.c+k:pos+plane*k
  const red=order==='rgb'?0:2, blue=2-red
  // Most camera models use this layout. Hoist range conversion out of
  // the pixel loop and walk contiguous rows, including letterboxed inputs.
  const unitRGB=!manual&&inRange==='unit'&&outRange==='unit'&&
    [input,output].every(t=>t.layout==='NHWC'&&t.dtype==='float32'&&t.c===3)
  const lut=unitRGB?Float32Array.from({length:256},(_,i)=>i/255):null
  function normalized(image,x,y,w,h,values){
    let p=0
    for(let j=0;j<h;j++){
      let i=((j+y)*W+x)*3
      const end=i+w*3
      if(!values){
        while(i<end){
          data[i++]=lut[image[p+red]]
          data[i++]=lut[image[p+1]]
          data[i++]=lut[image[p+blue]]
          p+=4
        }
      }else{
        while(i<end){
          const r=values[i++],g=values[i++],b=values[i++]
          check(Number.isFinite(r)&&Number.isFinite(g)&&Number.isFinite(b),
            'Výstup obsahuje neplatné hodnoty. Zkontroluj rozsah nebo export modelu.')
          image[p+red]=r*255
          image[p+1]=g*255
          image[p+blue]=b*255
          p+=4
        }
      }
    }
  }
  function process(image,w,h,values) {
    check(w>=1&&h>=1&&w<=W&&h<=H&&image.length===w*h*4)
    const x=(W-w)>>1,y=(H-h)>>1
    if(values)check(values instanceof arrays[output.dtype]&&values.length===plane*output.c,
      'Výstup neodpovídá očekávanému obrazu.')
    else if(w!==W||h!==H)data.fill(encode(0))
    if(unitRGB)return normalized(image,x,y,w,h,values)
    let p=0
    for(let j=0;j<h;j++) {
      let pos=(j+y)*W+x
      for(let i=0;i<w;i++,p+=4,pos++) {
        if(!values) {
          if(input.c===1)data[pos]=encode(.299*image[p]+.587*image[p+1]+.114*image[p+2])
          else {
            data[index(input,pos,0)]=encode(image[p+red])
            data[index(input,pos,1)]=encode(image[p+1])
            data[index(input,pos,2)]=encode(image[p+blue])
          }
        } else if(output.c===1)image[p]=image[p+1]=image[p+2]=decode(values[pos])
        else {
          image[p+red]=decode(values[index(output,pos,0)])
          image[p+1]=decode(values[index(output,pos,1)])
          image[p+blue]=decode(values[index(output,pos,2)])
        }
      }
    }
  }
  return {
    pack(image,w,h){process(image,w,h);return data},
    unpack(image,w,h,values){process(image,w,h,values);return image}
  }
}
