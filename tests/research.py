"""Optional Chromium end-to-end comparisons with separately obtained authors' weights."""
from browser import ROOT, TestServer, Handler, partial, threading, sync_playwright
from batch import dng
from playwright.sync_api import expect
from pathlib import Path
import io, os, sys
import numpy as np
from PIL import Image
import torch

sys.path.insert(0,str(ROOT/'scripts'))
import glow_graph
from sequence_graphs import model_for

def verify(browser,url,root,name):
    glow=name=='glow'
    page=browser.new_page(viewport={'width':390,'height':820})
    page.on('pageerror',lambda e: print(e,flush=True))
    page.goto(url)
    page.wait_for_selector('#before[data-ready]')
    page.click('#custom')
    page.click('#families summary')
    if glow:
        label='GLOW-FM-S · CKPT'
        files=[root/'glow.ckpt',root/'tae.safetensors']
        data=np.random.default_rng(42).integers(0,64,(256,256,3),dtype=np.uint8)
        image=io.BytesIO()
        Image.fromarray(data).save(image,format='PNG')
        fixture=dict(name='dark.png',buffer=image.getvalue(),mimeType='image/png')
        sample=data.astype(np.float32)/255
    else:
        label='2-Shots · '+('LRID' if name.startswith('lrid') else 'SID/ELD')+' · PTH'
        files=[root/(name+'.pth')]
        fixture=dict(name='test.dng',buffer=dng(10),mimeType='image/x-adobe-dng')
        plane=np.frombuffer(fixture['buffer'],dtype='<u2',offset=1024).reshape(96,128)
        sample=plane.reshape(48,2,64,2).transpose(0,2,1,3).reshape(48,64,4)
        sample=(sample.astype(np.float32)-64)*2/4031
        if name.startswith('sid_eld'): sample=np.clip(sample,0,1)
        sample=np.pad(sample,((0,80),(0,64),(0,0)),mode='edge')
    page.select_option('#families select',label=label)
    page.set_input_files('#localModel',[str(p) for p in reversed(files)])
    page.click('#library summary')
    page.click('#library button:has-text("Uložit model")')
    expect(page.locator('#library small')).to_contain_text('Uloženo',timeout=20000)
    page.reload()
    page.wait_for_selector('#before[data-ready]')
    page.click('#custom')
    page.click('#families summary')
    page.select_option('#families select',label=label)
    page.click('#library summary')
    page.click('#library button:has-text("Načíst")')
    expect(page.locator('#library small')).to_contain_text('Načteno',timeout=20000)
    if not glow: page.fill('#sidRatio','2')
    page.set_input_files('#portFiles',fixture)
    page.click('#runPorts')
    page.wait_for_selector('#labJob',state='hidden',timeout=150000)
    print(label,page.inner_text('#labStatus'),flush=True)
    expect(page.locator('#portResults img')).to_be_visible()
    with page.expect_download() as save:
        page.click('#portResults a[download$=".f32"]')
    actual=np.fromfile(save.value.path(),dtype='<f4')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    with page.expect_download() as save:
        page.click('#portResults a[download$=".png"]')
    assert Image.open(save.value.path()).size==((256,256) if glow else (64,48))
    page.close()
    with torch.inference_mode():
        if glow:
            model,_,_=glow_graph.model_for(root/'glow',[p.read_bytes() for p in files])
        else:
            model,_=model_for(root,name)
        expected=model(torch.from_numpy(sample)[None,None]).numpy()
    if not glow: expected=expected[:,:48,:64]
    error=np.abs(actual.reshape(expected.shape)-expected)
    print('max',error.max(),'mean',error.mean(),flush=True)
    assert error.max()<0.001 and error.mean()<0.00005

if __name__=='__main__':
    root=Path(sys.argv[1]).resolve()
    with TestServer(('127.0.0.1',0),partial(Handler,directory=ROOT/'_site')) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_PATH'))
            for name in sys.argv[2:] or ['sid_eld_net_final','lrid_net_final','glow']:
                verify(browser,f'http://127.0.0.1:{server.server_port}/',root,name)
            browser.close()
