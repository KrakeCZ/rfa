// ISO 10918-1 Annex H. One self-contained SOF3 scan per DNG strip/tile.
// Interleaved components are consecutive CFA samples, never RGB. No resampling.
export function decodeLossless(data,width,height,bits,out,stride,x0,y0){
  let p=0,channels=0
  const tables=[],ids=[],scan=[]
  function check(ok){
    if(!ok)throw Error('Neplatný nebo nepodporovaný bezeztrátový JPEG v DNG (SOF3).')
  }
  function word(){check(p+2<=data.length);return data[p++]*256+data[p++]}
  check(word()===0xffd8)
  let predictor
  while(!predictor){
    const tag=word(),length=word(),end=p+length-2
    check(length>=2&&end<=data.length)
    if(tag===0xffc3){
      check(!channels&&length>=11&&data[p++]===bits&&word()===height)
      const cols=word()
      channels=data[p++]
      check(channels>=1&&channels<=4&&cols*channels===width&&length===8+3*channels)
      for(let i=0;i<channels;i++){
        const id=data[p++]
        check(!ids.includes(id)&&data[p++]===17&&data[p++]===0)
        ids.push(id)
      }
    }else if(tag===0xffc4){
      while(p<end){
        const id=data[p++]
        check(id<4&&p+16<=end)
        const counts=data.subarray(p,p+16),start=p+16
        p+=16
        let code=0
        for(let n=1;n<=16;n++){
          code*=2
          for(let j=0;j<counts[n-1];j++){
            check(p<end&&code<(1<<n)-1&&data[p]<=16)
            p++
            code++
          }
        }
        check(p>start&&p-start<=17)
        tables[id]={codes:data.subarray(start,p),counts}
      }
    }else if(tag===0xffda){
      check(channels&&length===6+2*channels&&data[p++]===channels)
      for(let i=0;i<channels;i++){
        const id=data[p++],sel=data[p++]
        check(id===ids[i]&&!(sel&15)&&tables[sel>>4])
        scan.push(tables[sel>>4])
      }
      predictor=data[p++]
      check(predictor>=1&&predictor<=7&&data[p++]===0&&data[p++]===0)
    }else{
      check(tag===0xfffe||(tag>=0xffe0&&tag<=0xffef))
      p=end
    }
    check(p===end)
  }
  check(data[data.length-2]===255&&data[data.length-1]===217)
  if(!out)return
  let buffer=0,available=0
  function take(n){
    while(available<n){
      check(p<data.length-2)
      const byte=data[p++]
      if(byte===255)check(data[p++]===0)
      buffer=(buffer<<8)|byte
      available+=8
    }
    available-=n
    return (buffer>>>available)&((1<<n)-1)
  }
  const lines=new Uint16Array(width*2),mid=1<<(bits-1)
  for(let y=0;y<height;y++){
    const row=(y&1)*width,prev=width-row
    for(let x=0;x<width;x++){
      const table=scan[x%channels]
      let code=0,first=0,index=0,n=1
      for(;;n++){
        check(n<=16)
        code=2*code+take(1)
        if(code<first+table.counts[n-1])break
        index+=table.counts[n-1]
        first=2*(first+table.counts[n-1])
      }
      const size=table.codes[index+code-first]
      let delta=size===16?-32768:take(size)
      if(size>0&&size<16&&delta<(1<<(size-1)))delta-= (1<<size)-1
      let prediction=mid
      if(x<channels){
        if(y)prediction=lines[prev+x]
      }else{
        const a=lines[row+x-channels]
        prediction=a
        if(y&&predictor!==1){
          const b=lines[prev+x],c=lines[prev+x-channels]
          switch(predictor){
            case 2:prediction=b;break
            case 3:prediction=c;break
            case 4:prediction=a+b-c;break
            case 5:prediction=a+((b-c)>>1);break
            case 6:prediction=b+((a-c)>>1);break
            case 7:prediction=(a+b)>>1
          }
        }
      }
      const value=(prediction+delta)&65535
      check(value<2*mid)
      lines[row+x]=value
      if(x0+x<stride&&y0+y<out.length/stride)out[(y0+y)*stride+x0+x]=value
    }
  }
  check(p===data.length-2)
}
