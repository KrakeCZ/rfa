// One in-flight frame. Keep timestamps in their own clock domain.
// Canvas submission is measurable here, physical display time is not.
const round=x=>Math.round(x*100)/100
function stats(values){
  values.sort((a,b)=>a-b)
  const n=values.length
  if(!n)return null
  return {median:round((values[(n-1)>>1]+values[n>>1])/2),p95:round(values[Math.ceil(.95*n)-1]),
    p99:round(values[Math.ceil(.99*n)-1]),max:round(values[n-1])}
}
export function pipeline(){
  const rows=[]
  return {
    reset(){rows.length=0},
    record({frameAt,prepareAt,postAt,frameCallbacks:callbacks},received,drawn,workerMs,nnTiming){
      const trip=received-postAt
      rows.push({frameAt,drawn,callbacks,nnTiming,waitMs:prepareAt-frameAt,prepareMs:postAt-prepareAt,
        workerMs,overheadMs:trip>=workerMs?trip-workerMs:null,
        canvasMs:drawn-received,totalMs:drawn-frameAt})
      if(rows.length>60)rows.shift()
    },
    report(){
      if(!rows.length)return null
      const first=rows[0],last=rows[rows.length-1]
      const fps=(count,time)=>time>0?round(count*1000/time):null
      const result={samples:rows.length,
        callbackFps:fps(last.callbacks-first.callbacks,last.frameAt-first.frameAt),
        completedFps:fps(rows.length-1,last.drawn-first.drawn)}
      for(const key of ['waitMs','prepareMs','workerMs','overheadMs','canvasMs','totalMs'])
        result[key]=stats(rows.map(row=>row[key]).filter(Number.isFinite))
      if(last.nnTiming){
        result.webnn={}
        for(const key of ['packMs','writeMs','dispatchReadMs','unpackMs'])
          result.webnn[key]=stats(rows.map(row=>row.nnTiming?.[key]).filter(Number.isFinite))
      }
      return result
    }
  }
}

export function describe(report){
  if(!report)return 'Čekám na nový snímek.'
  const fmt=x=>x==null?'—':x.toLocaleString('cs-CZ')
  const ms=key=>fmt(report[key]?.median)
  const nn=report.webnn
  return 'Kamera '+fmt(report.callbackFps)+' sn./s · hotovo '+fmt(report.completedFps)+' úprav/s · vzorků '+report.samples+
    '. Mediány v ms — čekání '+ms('waitMs')+', příprava '+ms('prepareMs')+', vlákno '+ms('workerMs')+
    ', režie '+ms('overheadMs')+', plátno '+ms('canvasMs')+'. Celkem '+ms('totalMs')+' ms · P95 '+fmt(report.totalMs.p95)+' ms · P99 '+fmt(report.totalMs.p99)+' ms.'+
    (nn?' WebNN · mediány v ms — RGB '+fmt(nn.packMs?.median)+', zápis '+fmt(nn.writeMs?.median)+
      ', výpočet a čtení '+fmt(nn.dispatchReadMs?.median)+', převod výstupu '+fmt(nn.unpackMs?.median)+'.':'')
}
