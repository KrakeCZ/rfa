"""Optional developer check. Uses Chromium's experimental WebNN, no physical camera."""
import json
import os
import threading
import argparse
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from browser import ROOT, Handler, VIDEO
from webgpu import select_weights


def check_worker_rejection(browser, url):
    for error, via_page in [('NotSupportedError', True), ('NotAllowedError', False)]:
        page = browser.new_page()

        def reject_context(route):
            response = route.fetch()
            body = "navigator.ml.createContext=async()=>{throw new DOMException('private','" + error + "')}\n"
            route.fulfill(response=response, body=body + response.text())

        page.route('**/rt/camera-worker.js*', reject_context)
        page.goto(url)
        result = page.evaluate("""async()=>{
          const {session}=await import('./assets/lab/session.js')
          const engine=session({kind:'fast',edge:16,accelerator:'webnn',strict:true,
            frameTuning:{color:'rgb'}},new AbortController().signal,()=>{})
          try{
            await engine.process(new Uint8ClampedArray(16*16*4),16,16)
            return engine.backend
          }catch(e){return e.message}
          finally{engine.close()}
        }""")
        assert ('přes stránku' in result if via_page else 'zamítl přístup' in result), result
        page.close()
    print('Worker context failure can use the page, access denial cannot')


def check(browser, url, filename, page_only):
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    if page_only:
        def hide_worker_api(route):
            response = route.fetch()
            route.fulfill(response=response, body="Object.defineProperty(navigator,'ml',{value:null});\n" + response.text())
        page.route('**/rt/camera-worker.js*', hide_worker_api)
    page.goto(url)
    if filename:
        select_weights(page, filename)
    rows = page.evaluate("""async() => {
      const {session}=await import('./assets/lab/session.js')
      const {pattern,difference}=await import('./assets/lab/performance.js')
      const file=document.querySelector('#testWeights')?.files[0],rows=[]
      for(const kind of file?['fast','zero']:['fast']){
        const engine=accelerator=>session({kind,file,edge:64,accelerator,strict:true,frameTuning:{color:'rgb'}},
          new AbortController().signal,()=>{})
        const cpu=engine('wasm'), nn=engine('webnn')
        try{
          for(const [w,h] of [[128,96],[128,96],[96,128],[128,96]]){
            const input=pattern(w,h)
            const a=await cpu.process(input,w,h), b=await nn.process(input,w,h)
            rows.push({kind,backend:nn.backend,w,h,mae:difference(a.pixels,b.pixels)})
          }
        }finally{cpu.close();nn.close()}
      }
      return rows
    }""")
    for row in rows:
        assert 'WebNN' in row['backend'] and ('přes stránku' in row['backend']) == page_only, row
        assert row['mae'] <= 2, row
    assert not errors, errors
    print(rows[0]['backend'], len(rows), 'frames, max RGB MAE', max(r['mae'] for r in rows), flush=True)
    if page_only:
        # Capture actual contexts without emulating their implementation.
        page.goto(url + 'kamera/?mode=fast')
        page.evaluate(VIDEO)
        page.evaluate("""() => {
          const create=navigator.ml.createContext.bind(navigator.ml)
          window.contexts=[]
          navigator.ml.createContext=async opts=>{
            const ctx=await create(opts)
            contexts.push(ctx)
            return ctx
          }
        }""")
        page.locator('#hwManager').evaluate('d=>d.open=true')
        page.select_option('#nnFallback','cpu')
        page.select_option('#nnTarget','npu')
        page.select_option('#accelerator','webnn')
        page.click('#start')
        state=page.locator('#state')
        expect(state).to_have_text('Živě',timeout=20000)
        expect(page.locator('#backendStatus')).to_contain_text('přes stránku')
        page.evaluate('contexts[0].destroy()')
        expect(page.locator('#backendStatus')).to_contain_text('nový pokus',timeout=20000)
        expect(state).to_have_text('Živě',timeout=20000)
        assert page.evaluate('contexts.length===2')
        page.evaluate('contexts[1].destroy()')
        expect(page.locator('#retryBackend')).to_be_visible(timeout=20000)
        expect(page.locator('#accelerator')).to_have_value('webnn')
        page.click('#retryBackend')
        expect(state).to_have_text('Živě',timeout=20000)
        expect(page.locator('#backendStatus')).to_contain_text('WebNN · přes stránku · ')
        assert page.evaluate('calls===1 && contexts.length===3')
        page.locator('#benchmark').evaluate('d=>d.open=true')
        with page.expect_download() as save:
            page.click('#report')
        report = json.loads(save.value.path().read_text(encoding='utf-8'))
        assert report['webnnPage'] == 'available'
        assert report['workerSupport']['nnState'] == 'absent'
        assert report['workerSupport']['pageContext'] is True
        assert report['engine'].startswith('WebNN · přes stránku · ')
        assert report['workerSupport']['request']=='npu'
        page.click('#stopCam')
        assert not errors, errors
        print('Context loss, recovery, bounded fallback and manual return on one stream OK')
    page.close()


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--zero', type=Path, help='Local verified Zero-DCE file')
    options = args.parse_args()
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=ROOT/'_site')) as srv, sync_playwright() as pw:
        threading.Thread(target=srv.serve_forever,daemon=True).start()
        url = f'http://127.0.0.1:{srv.server_port}/'
        browser = pw.chromium.launch(executable_path=os.getenv('BROWSER_PATH'),
                                     args=['--enable-features=WebMachineLearningNeuralNetwork'])
        for page_only in (False, True):
            check(browser, url, options.zero, page_only)
        check_worker_rejection(browser, url)
        browser.close()
        srv.shutdown()
