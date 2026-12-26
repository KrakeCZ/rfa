"""Measure synthetic scenes with two local model files and a built _site."""
import argparse
import json
import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright, expect
from browser import ROOT, Handler


def measure(p, url, zero, mir):
    p.goto(url)
    expect(p.locator('#quality')).to_have_value('64')
    expect(p.locator('#previewSize')).to_have_value('360')
    assert not p.evaluate('!!document.querySelector("video").srcObject')
    p.evaluate("""() => {
      const c=document.createElement('canvas'), g=c.getContext('2d')
      c.width=640;c.height=360
      let noise=g.createImageData(640,360),seed=1
      for(let i=0;i<noise.data.length;i+=4){
        seed=Math.imul(seed,1664525)+1013904223>>>0
        noise.data[i]=noise.data[i+1]=noise.data[i+2]=seed>>>29;noise.data[i+3]=255
      }
      window.scene='black'
      setInterval(()=>{
        if(scene==='noise')g.putImageData(noise,0,0)
        else {
          g.fillStyle='black';g.fillRect(0,0,640,360)
          if(scene==='steps') {
            for(let i=0;i<4;i++){const v=[4,8,16,32][i];g.fillStyle='rgb('+v+','+v+','+v+')';g.fillRect(160*i,0,160,360)}
          }
        }
      },50)
      navigator.mediaDevices.getUserMedia=async()=>c.captureStream(20)
      window.runs=0
      new MutationObserver(()=>window.runs++).observe(document.querySelector('#median'),{childList:true})
    }""")
    for mode,path,n in [('zero',zero,64),('mir',mir,32),('mir',None,64)]:
        p.click('#'+mode)
        if path:
            p.set_input_files('#file',str(path))
            p.wait_for_selector('#remove')
        p.select_option('#quality',str(n))
        p.select_option('#previewSize','360')
        p.evaluate('scene="black"')
        p.click('#start')
        expect(p.locator('#hold')).to_be_enabled(timeout=80000)
        for scene in ['black','noise','steps']:
            count=p.evaluate('(v)=>{window.scene=v;return window.runs}',scene)
            p.wait_for_function('n=>window.runs>n', arg=count+3, timeout=60000)
            scores=p.evaluate("""()=>['original','processed'].map(id=>{
              const c=document.getElementById(id),w=c.width,h=c.height,g=c.getContext('2d')
              return [0,1,2,3].map(i=>{
                const d=g.getImageData(Math.floor(w*(i+.5)/4)-16,Math.floor(h/2)-16,32,32).data
                let s=0,sq=0
                for(let a=0;a<d.length;a+=4){let y=(299*d[a]+587*d[a+1]+114*d[a+2])/1000;s+=y;sq+=y*y}
                return [Math.round(s/1024*100)/100,Math.sqrt(Math.max(0,sq/1024-(s/1024)**2)).toFixed(2)]
              })
            })""")
            if scene == 'black':
                assert all(a <= 1 for a, _ in scores[0]), scores
                expect(p.locator('#light')).to_contain_text('šum')
            if scene == 'steps':
                assert scores[1][0][0] < scores[1][-1][0], scores
            print(mode,n,scene,scores,p.inner_text('#state'),p.inner_text('#light'))
        with p.expect_download() as save:
            p.click('#report')
        report=json.loads(save.value.path().read_text())
        print('TEST',mode,n,'n',report['frames'],'fps',report['previewFps'],'median',report['medianMs'],'frameMs',report['browserFrameMs'],'gaps',report['sourceGaps'],'late',report['slowFrames'])
        p.click('#stopCam')


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('zero', type=Path)
    args.add_argument('mir', type=Path)
    files = args.parse_args()
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=ROOT/'_site')) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/kamera/?profile=lowlight'
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('BROWSER_PATH'), args=['--disable-gpu'])
            print(browser.version)
            page = browser.new_page(viewport={'width': 390, 'height': 895}, is_mobile=True, has_touch=True)
            measure(page, url, files.zero, files.mir)
            browser.close()
        server.shutdown()
