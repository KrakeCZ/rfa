"""Opt-in Chromium integration test with a synthetic camera and SwiftShader."""
import json
import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from browser import Handler, ROOT, VIDEO


def report(page, path):
    with page.expect_download() as save:
        page.click('#report')
    data = json.loads(save.value.path().read_text(encoding='utf-8'))
    assert data['framePath'] == path and data['engine'] == 'WebGPU', data
    assert data['pipeline']['samples'] >= 5
    print(path, data['pipeline'], flush=True)


def check(browser, url):
    page = browser.new_page(viewport={'width': 390, 'height': 820})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url + 'kamera/?mode=fast')
    # Asymmetric stripes make both mirroring and the crop boundaries observable.
    assert page.evaluate('''async () => {
      const {videoRenderer}=await import('../assets/live/video-gpu.js?v=1')
      const device=await (await navigator.gpu.requestAdapter()).requestDevice()
      const render=await videoRenderer(device)
      const c=new OffscreenCanvas(160,80), g=c.getContext('2d')
      for(let i=0;i<4;i++){
        g.fillStyle=['red','lime','blue','white'][i]
        g.fillRect(i*40,0,40,80)
      }
      const frame=new VideoFrame(c,{timestamp:0})
      const out=await render(frame,80,40,true,2)
      const dest=new OffscreenCanvas(160,40).getContext('2d')
      dest.drawImage(out,0,0)
      const rgb=x=>Array.from(dest.getImageData(x,20,1,1).data).slice(0,3)
      out.close()
      frame.close()
      device.destroy()
      return [rgb(5),rgb(75)]
    }''') == [[0,0,255],[0,255,0]]
    page.evaluate(VIDEO)
    page.click('[data-mode=fast]')
    page.select_option('#accelerator', 'webgpu')
    page.select_option('#previewSize', '640')
    page.click('#start')
    expect(page.locator('#device')).to_contain_text('WebGPU', timeout=20000)
    page.wait_for_timeout(3000)
    report(page, 'rgba')
    page.check('#videoGpu')
    expect(page.locator('#videoGpuStatus')).to_contain_text('Aktivní', timeout=15000)
    page.wait_for_timeout(3000)
    report(page, 'videoFrame')
    # Read both canvases in one task, including the moving red rectangle.
    result = page.evaluate("""() => {
      const read=id=>document.getElementById(id).getContext('2d').getImageData(0,0,640,360).data
      const a=read('original'), b=read('processed')
      let diff=0, red=0
      for(let i=0;i<a.length;i+=4){
        if(a[i]>160)red++
        const y=.213*a[i]+.715*a[i+1]+.072*a[i+2]
        for(let j=0;j<3;j++){
          const ref=Math.max(0,Math.min(255,Math.round(1.5*(y+1.3*(a[i+j]-y))-23.75)))
          diff=Math.max(diff,Math.abs(ref-b[i+j]))
        }
      }
      return [diff,red,a.slice(-4)[0]]
    }""")
    print('Max error, red area, background', result)
    assert result[0] <= 2 and result[1] == 140*360 and abs(result[2]-38)<=1
    page.select_option('#color','gray',force=True)
    expect(page.locator('#videoGpuStatus')).to_contain_text('Běžná cesta')
    page.wait_for_timeout(2000)
    report(page,'rgba')
    page.select_option('#color','rgb',force=True)
    expect(page.locator('#videoGpuStatus')).to_contain_text('Aktivní')
    page.click('#stopCam')
    assert page.evaluate('videoTrack.readyState==="ended"')
    # Simulate a blocked shader module and require stock WebGPU to keep running.
    page.route('**/video-gpu.js*', lambda route: route.abort())
    page.click('#start')
    expect(page.locator('#videoGpuStatus')).to_contain_text('Přímý přenos selhal', timeout=15000)
    page.wait_for_timeout(2500)
    report(page,'rgba')
    assert page.evaluate('window.calls===2')
    page.click('#stopCam')
    page.goto(url+'#hwManager')
    page.click('#bufferTest')
    expect(page.locator('#bufferDownload')).to_be_visible(timeout=145000)
    with page.expect_download() as save:
        page.click('#bufferDownload')
    results=json.loads(save.value.path().read_text())['results']
    print('GPU buffer results', results, flush=True)
    assert results['onnx']['ok'] and results['lite']['ok'], results
    capture=results['capture']
    if capture.get('reason')=='mismatch':
        assert 1<=capture['pass']<=3 and capture['maxError']>=0.002
        assert type(capture['matchesPrevious']) is bool
    for result in results.values():
        if result['ok']:
            assert len(result['times'])==3 and result['maxError']<0.002
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=ROOT/'_site')) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('BROWSER_PATH'),args=[
                '--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader',
                '--disable-vulkan-surface','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            check(browser, f'http://127.0.0.1:{server.server_port}/')
            browser.close()
