"""Browser tests for local storage, offline updates and pixel budgets."""
from hashlib import sha256
from playwright.sync_api import expect


def storage(browser, url, graph, offline):
    ctx = browser.new_context(viewport={'width': 390, 'height': 820})
    errors = []

    def page(path=''):
        p = ctx.new_page()
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.set_default_timeout(15000)
        p.goto(url+path)
        p.wait_for_selector('#before[data-ready]' if not path else '#brightness', state='attached')
        p.click('#custom')
        p.click('#library summary')
        return p

    def choose(name, data):
        p.set_input_files('#localModel', dict(name=name, mimeType='application/octet-stream', buffer=data))
        expect(p.locator('#chosen')).to_contain_text(name)

    def action(label):
        p.locator('#library').get_by_role('button', name=label, exact=True).click()

    # Exercise the model-dependent panels, including controls created by JavaScript.
    for path,modes in [('', ['zero','mirnet','custom','astro','fast']),
                       ('kamera/', ['zero','mir','custom','fast'])]:
        p = page(path)
        if path:
            p.locator('#normalization').evaluate('d=>d.open=true')
        else:
            p.click('#studio summary')
        for mode in modes:
            p.click('#'+mode)
            for name in ['strength','brightness','ev','gain','gamma','color','contrast','accelerator']:
                expect(p.locator('#'+name)).to_be_visible()
            dynamic = mode in ['mir','mirnet'] or (path and mode=='zero')
            assert p.is_visible('#quality') == bool(dynamic)
            assert p.is_visible('#manualNorm') == (mode in ['mir','mirnet','custom'])
            if path:
                expect(p.locator('#previewSize')).to_be_visible()
            if mode=='custom':
                p.set_input_files('#file' if path else '#localModel',
                                  dict(name='fixture.tflite',mimeType='application/octet-stream',buffer=graph))
                expect(p.locator('#spec' if path else '#chosen')).to_contain_text('96')
                for name in ['inRange','outRange','order']:
                    expect(p.locator('#'+name)).to_be_visible()
        p.close()
    # Protect the complete list and the link from the visible controls to the export.
    sizes = [32,48,64,96,128,160,192,256,320,384,400]
    for path,button,default,side in [('', '#mirnet',128,192), ('kamera/','#mir',64,48)]:
        p = page(path)
        p.click(button)
        expect(p.locator('#quality')).to_have_value(str(default))
        assert p.locator('#quality option').evaluate_all('(xs)=>xs.map(o=>Number(o.value))') == sizes
        box = '#qualityBox' if path else '#mirSize'
        expect(p.locator(box+' select')).to_have_count(1)
        expect(p.locator(box+' button')).to_have_count(0)
        expect(p.locator('#quality')).to_be_visible()
        p.select_option('#quality',str(side))
        expect(p.locator('#quality')).to_have_value(str(side))
        assert p.evaluate('document.body.scrollWidth <= innerWidth')
        if not path:
            expect(p.locator('#videoBackend')).to_contain_text('192 × 192')
        p.close()
    for path,button,side in [('', '#mirnet',192), ('kamera/','#mir',48)]:
        p = page(path)
        p.click(button)
        expect(p.locator('#quality')).to_have_value(str(side))
        p.select_option('#quality','400')
        expect(p.locator('#quality')).to_have_value('400')
        p.click('#custom')
        expect(p.locator('#quality')).to_be_hidden()
        if path:
            p.click('#zero')
            assert p.locator('#quality option').evaluate_all('(xs)=>xs.map(o=>Number(o.value))') == [0,64,128,192,256,512]
            p.select_option('#quality','128')
            p.select_option('#previewSize','480')
            p.select_option('#accelerator','webnn')
        else:
            p.select_option('#labBackend','webgpu')
            p.click('#movie summary')
            p.select_option('#videoSize','256')
            p.click('#more > summary')
            p.select_option('#srScale','mp')
            p.fill('#srMP','1.25')
            p.locator('#srMP').blur()
        p.close()
    p = page('kamera/')
    p.click('#zero')
    expect(p.locator('#quality')).to_have_value('128')
    expect(p.locator('#previewSize')).to_have_value('480')
    expect(p.locator('#accelerator')).to_have_value('webnn')
    p.click('#mir')
    expect(p.locator('#accelerator')).to_have_value('wasm')
    expect(p.locator('#quality')).to_have_value('400')
    p.close()
    p = page()
    expect(p.locator('#labBackend')).to_have_value('webgpu')
    expect(p.locator('#videoSize')).to_have_value('256')
    expect(p.locator('#srScale')).to_have_value('mp')
    expect(p.locator('#srMP')).to_have_value('1.25')
    p.click('#mirnet')
    expect(p.locator('#labBackend')).to_have_value('')
    p.click('#custom')
    expect(p.locator('#labBackend')).to_have_value('webgpu')
    p.select_option('#labBackend','')
    choose('sqrt.tflite', graph)
    p.select_option('#labBackend','webnn')
    action('Uložit model')
    expect(p.locator('#library small')).to_contain_text('Uloženo')
    p.click('#studio summary')
    p.locator('#brightness').press('ArrowRight')
    p.locator('#gamma').press('End')
    p.check('#manualNorm')
    p.locator('#inScale').press('Home')
    choose('duplicate.tflite', graph)
    action('Uložit model')
    expect(p.locator('#library option')).to_have_count(1)
    expect(p.locator('#library option')).to_contain_text('duplicate.tflite')
    expect(p.locator('#library option')).to_contain_text(sha256(graph).hexdigest()[:8])
    # Different graph name inside the FlatBuffer, identical filename on disk.
    choose('duplicate.tflite', graph.replace(b'main', b'test'))
    expect(p.locator('#gamma')).to_have_value('1')
    expect(p.locator('#labBackend')).to_have_value('')
    expect(p.locator('#manualNorm')).not_to_be_checked()
    p.close()
    p = page('kamera/')
    action('Načíst')
    expect(p.locator('#library small')).to_contain_text('Načteno')
    expect(p.locator('#gamma')).to_have_value('1')
    expect(p.locator('#spec')).to_be_visible()
    p.close()
    p = page()
    action('Načíst')
    expect(p.locator('#library small')).to_contain_text('Načteno')
    expect(p.locator('#labBackend')).to_have_value('webnn')
    expect(p.locator('#gamma')).to_have_value('3')
    expect(p.locator('#brightness')).to_have_value('1')
    expect(p.locator('#manualNorm')).to_be_checked()
    expect(p.locator('#inScale')).to_have_value('1')
    p.click('#studio summary')
    p.click('#restore')
    expect(p.locator('#gamma')).to_have_value('1')
    p.click('#more > summary')
    p.select_option('#srScale', 'mp')
    p.fill('#srMP', '0.75')
    expect(p.locator('#srEstimate')).to_contain_text('1000 × 750 px')
    p.fill('#srMP', '65')
    expect(p.locator('#srEstimate')).to_contain_text('nejvýše 64')
    p.click('#fitPng')
    expect(p.locator('#srEstimate')).to_contain_text('PNG')
    p.click('#srStudio summary')
    p.locator('#sr-gamma').press('End')
    expect(p.locator('#gamma')).to_have_value('1')
    assert p.evaluate('document.body.scrollWidth <= innerWidth')
    # Fractional projection, four-way intersections and partial edge tiles.
    assert p.evaluate("""async()=>{
      const {render,layout}=await import('./assets/lab/large.js')
      const img=document.createElement('canvas')
      img.width=199
      img.height=109
      const config={kind:'sr',scale:4,w:128,h:128,target:.307,tuning:{strength:100}}
      const plan=layout(img.width,img.height,config)
      const pixels=new Uint8ClampedArray(512*512*4).fill(93)
      for(let i=3;i<pixels.length;i+=4)pixels[i]=255
      let done=0
      const result=await render(img,config,async()=>({w:512,h:512,pixels}),
        n=>{done=n},new AbortController().signal,plan)
      return done===6 && result.width*result.height<=307000 &&
        result.getContext('2d').getImageData(0,0,result.width,result.height)
          .data.every((x,i)=>x===(i%4===3?255:93))
    }""")
    if offline:
        p.click('#offline summary')
        p.check('#alsoZip')
        with p.expect_download(timeout=90000) as archive:
            p.click('#prepareOffline')
        assert archive.value.suggested_filename=='AiChat-Vision-Lab-V1.zip'
        p.uncheck('#alsoZip')
        expect(p.locator('#offlineState')).to_contain_text('Uložená verze', timeout=90000)
        assert p.evaluate('''async () => {
          const root=new URL('./', location.href).href
          const index=await caches.open('rfa-v1:'+root)
          const {cache,ui,storedBytes,bytes}=await (await index.match(new URL('offline.json',root))).json()
          const files=await caches.open(cache)
          if(ui!==document.getElementById('videoBuild').dataset.build)return false
          if(window.CompressionStream&&window.DecompressionStream){
            const wasm=await files.match(new URL('assets/rt/litert_wasm_jspi_internal.wasm',root))
            if(!(storedBytes<bytes)||wasm?.headers.get('X-Vision-Pack')!=='gzip')return false
          }
          for(const ext of ['js','wasm']){
            if(!await files.match(new URL('assets/rt/litert_wasm_jspi_internal.'+ext,root)))return false
          }
          return true
        }''')
        # Failed update must not displace a complete installation.
        p.evaluate("""() => {
          const fetchOriginal=window.fetch
          window.fetch=async (u,o)=>String(u).endsWith('GIT_BLOBS.txt')?
            new Response('corrupt'):fetchOriginal(u,o)
        }""")
        p.click('#prepareOffline')
        expect(p.locator('#offlineState')).to_contain_text('Verze souborů se liší')
        p.close()
        ctx.set_offline(True)
        p = page('kamera/?mode=custom')
        action('Načíst')
        expect(p.locator('#spec')).to_be_visible()
        p.close()
        p = page()
        expect(p.locator('#sr-gamma')).to_have_value('3')
        action('Načíst')
        expect(p.locator('#library small')).to_contain_text('Načteno')
        p.click('#quickSize')
        p.click('#run')
        expect(p.locator('#status')).to_contain_text('Hotovo', timeout=30000)
        p.click('#offline summary')
        p.click('#removeOffline')
        expect(p.locator('#offlineState')).to_contain_text('odstraněn')
        assert not p.evaluate("async()=> (await caches.keys()).some(k=>k.startsWith('rfa-v1:'))")
        print('Offline cold start, camera, update rollback, LiteRT and removal passed', flush=True)
    p.once('dialog', lambda d: d.accept())
    action('Smazat kopii')
    expect(p.locator('#library option')).to_contain_text('Zatím')
    assert not errors, errors
    ctx.close()
    print('Local library, duplicate, isolated profiles, reset and MP controls passed', flush=True)


def looks_and_cleanup(browser, url):
    """Use a fresh context. Never touch the tester's model library."""
    ctx = browser.new_context(viewport={'width': 360, 'height': 800})
    try:
        p = ctx.new_page()
        p.on('dialog', lambda d: d.accept('Noc 2') if d.type == 'prompt' else d.accept())
        for path in ['', 'kamera/']:
            p.goto(url+path)
            ready = '#brightness' if path else '#before[data-ready]'
            p.wait_for_selector(ready, state='attached')
            p.evaluate("""()=>{
                const e=document.querySelector('#ev')
                e.value=1.5
                e.dispatchEvent(new Event('input',{bubbles:true}))
                document.querySelector('#looks').click()
            }""")
            p.fill('.looks input[maxlength]', 'Noc')
            p.click('#saveLook')
            expect(p.locator('#savedLooks')).to_have_value('Noc')
            with p.expect_download() as dl:
                p.click('#exportLook')
            data = dl.value.path().read_bytes()
            p.click('#deleteLook')
            expect(p.locator('#savedLooks')).to_be_disabled()
            p.set_input_files('#lookFile', dict(name='ok.json', mimeType='application/json', buffer=data))
            expect(p.locator('#savedLooks')).to_have_value('Noc 2')
            p.reload()
            p.wait_for_selector(ready, state='attached')
            p.evaluate("""()=>{
                const e=document.querySelector('#ev')
                e.value=0
                e.dispatchEvent(new Event('input',{bubbles:true}))
                document.querySelector('#looks').click()
            }""")
            expect(p.locator('#savedLooks')).to_have_value('Noc 2')
            p.click('#applyLook')
            expect(p.locator('#ev')).to_have_value('1.5')
            p.evaluate("document.querySelector('#looks').click()")
            expect(p.locator('#savedLooks')).to_have_value('Noc 2')
            p.set_input_files('#lookFile', dict(name='bad.json', mimeType='application/json',
                                                buffer=data.replace(b'1.5', b'9999')))
            expect(p.locator('.looks [role=status]')).to_contain_text('neplatný')
            p.click('#closeLooks')
            assert p.evaluate('document.body.scrollWidth <= innerWidth')
        p.evaluate("localStorage.setItem('other','ok')")
        q = ctx.new_page()
        q.goto(url)
        q.wait_for_selector('#before[data-ready]', state='attached')
        p.click('.cleanupLink')
        p.click('#all')
        p.click('#erase')
        expect(p.locator('[role=status]')).to_contain_text('ostatní karty')
        assert p.evaluate("localStorage.length>1")
        q.close()
        p.click('#erase')
        expect(p.locator('[role=status]')).to_contain_text('odstraněna')
        assert p.evaluate("Object.keys(localStorage)") == ['other']
        assert not p.evaluate("async()=> (await indexedDB.databases()).some(x=>x.name.startsWith('vision-profiles:'))")
    finally:
        ctx.close()


def large_library(browser, url):
    """Large snapshots, legacy buffers and a simulated private store."""
    ctx = browser.new_context()
    try:
        p = ctx.new_page()
        p.goto(url+'assets/cleanup.html')
        for fallback in [False, True]:
            info = p.evaluate("""async fallback=>{
              const {insertModel,fingerprint}=await import('./live/library.js')
              const a=new Uint8Array(96*1048576+1)
              for(let i=0;i<a.length;i+=32*1048576)a[i]=i/33554432+1
              a[1]=Number(fallback)
              const hash=await fingerprint(a)
              const file=new File([a],'test.onnx')
              const add=IDBObjectStore.prototype.add
              let rejected=false
              if(fallback)IDBObjectStore.prototype.add=function(v,key){
                if(v instanceof Blob&&key[1]===1){
                  rejected=true
                  throw new DOMException('private','DataCloneError')
                }
                return add.call(this,v,key)
              }
              try{await insertModel({kind:'realbasicvsr',file,hash,title:'fixture'})}
              finally{IDBObjectStore.prototype.add=add}
              return {hash,rejected}
            }""",fallback)
            assert info['rejected'] == fallback
            p.reload()
            assert p.evaluate("""async hash=>{
              const {stored,fingerprint}=await import('./live/library.js')
              const f=await stored(hash)
              if(f.name!=='test.onnx'||await fingerprint(await f.arrayBuffer())!==hash)return false
              const db=await new Promise(resolve=>{
                const q=indexedDB.open('rfa-vision-v1:'+new URL('../',location.href).pathname)
                q.onsuccess=()=>resolve(q.result)
              })
              const tx=db.transaction('files','readwrite')
              tx.objectStore('files').delete([hash,1])
              await new Promise(resolve=>tx.oncomplete=resolve)
              db.close()
              try{await stored(hash);return false}catch(e){return e.message.includes('Chybí část')}
            }""",info['hash'])
    finally:
        ctx.close()
