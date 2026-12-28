// Network first. Only fall back to a complete, explicitly installed release.
// No cross-origin requests, dynamic URLs, camera frames or models are cached.
const root=self.registration.scope
const pointer=new URL('offline.json',root).href
const prefix='rfa-v1:'+root
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  const request=event.request
  if(request.method!=='GET'||!request.url.startsWith(root)||request.headers.has('Range'))return
  const url=new URL(request.url)
  url.search=url.hash=''
  if(url.pathname.endsWith('/'))url.pathname+='index.html'
  const load=async()=>{
    try{return await fetch(request,request.mode==='navigate'?{cache:'no-cache'}:{})}
    catch(e){
      const index=await caches.open(prefix)
      const info=await index.match(pointer)
      if(!info)throw e
      const {cache}=await info.json()
      if(!cache.startsWith(prefix+':'))throw e
      const saved=await caches.match(url,{cacheName:cache})
      if(saved)return saved
      throw e
    }
  }
  event.respondWith((async()=>{
    const response=await load()
    if(!response.ok||response.redirected||response.type==='opaque')return response
    const navigation=request.mode==='navigate'&&['index.html','kamera/index.html'].some(p=>url.href===root+p)
    if(!navigation&&request.destination!=='worker')return response
    try{
      if(!await (await caches.open(prefix)).match(root+'.isolate'))return response
      const headers=new Headers(response.headers)
      headers.set('Cross-Origin-Embedder-Policy','require-corp')
      if(navigation)headers.set('Cross-Origin-Opener-Policy','same-origin')
      return new Response(response.body,{headers,status:response.status,statusText:response.statusText})
    }catch{return response}
  })())
})
