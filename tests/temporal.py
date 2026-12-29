"""Opt-in browser comparison against reference implementations. No downloads."""
import ctypes
import io
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import threading
from functools import partial

import numpy as np
from PIL import Image
from batch import dng
from browser import ROOT, TestServer, Handler, sync_playwright, expect
sys.path.insert(0,str(ROOT))
from scripts.sequence_graphs import checked, model_for, torch


def reference_lut(root,folder):
    # Compile only the pinned upstream forward loop, without the PyTorch ABI.
    src=checked(root/'FastLLVE/models/IALUT/IALUT_transform/IALUT/csrc/IALUT_transform_cpu.cpp',
                '3f40699693149feb564b9f3c4431fedc1b9b74953c32433c20b04bf629bcc7d3')
    body='\n'.join(src.decode().splitlines()[4:125])
    wrapper="""extern "C" void apply(float* x,float* table,int t,float* result){
      ialut_transform_4d_cpu_forward_impl<float>(128*128*t,x,table,t,128,128,33,3,result);
    }"""
    path=Path(folder)/'ialut.so'
    subprocess.run(['g++','-O2','-fPIC','-shared','-x','c++','-','-o',path],check=True,
                   input='#include <cmath>\n#include <cstdint>\n'+body+'\n'+wrapper,text=True)
    fn=ctypes.CDLL(str(path)).apply
    fn.argtypes=[ctypes.c_void_p,ctypes.c_void_p,ctypes.c_int,ctypes.c_void_p]
    fn.restype=None
    return fn


def fixture(raw,i):
    rng=np.random.default_rng(i+17)
    if raw:
        header=bytearray(dng(10,1000)[:1024])
        for j in range(struct.unpack_from('<H',header,8)[0]):
            tag=struct.unpack_from('<H',header,10+j*12)[0]
            sizes={256:256,257:256,278:256,279:256*256*2}
            if tag in sizes:
                struct.pack_into('<I',header,18+j*12,sizes[tag])
        pixels=rng.integers(64,1270,(256,256),dtype='<u2')
        payload=bytes(header)+pixels.tobytes()
        data=(pixels.reshape(128,2,128,2).transpose(0,2,1,3).reshape(128,128,4).astype('float32')-64)/4031
    else:
        pixels=rng.integers(0,96,(128,128,3),dtype='uint8')
        buf=io.BytesIO()
        Image.fromarray(pixels).save(buf,format='PNG')
        payload=buf.getvalue()
        data=pixels.astype('float32')/255
    return dict(name=str(i)+('.dng' if raw else '.png'),buffer=payload,mimeType='application/octet-stream'),data


@torch.no_grad()
def reference(model,values,raw,apply):
    x=torch.from_numpy(np.stack(values)[None])
    if raw:
        return model(x).numpy()
    video=x.permute(0,4,1,2,3).contiguous()
    codes,intensity=model.backbone(video,False)
    _,table=model.LUTGenerator(codes)
    source=torch.cat([video,intensity],1).contiguous()
    out=torch.empty_like(video)
    apply(source.data_ptr(),table.data_ptr(),len(values),out.data_ptr())
    return model.denoise(out.clamp(0,1))[:,:,len(values)//2].permute(0,2,3,1).numpy()


def verify(page,url,root,name,count,apply):
    raw=name=='brve'
    model,_=model_for(root,name)
    files,values=zip(*(fixture(raw,i) for i in range(count)))
    expected=reference(model,values,raw,apply)
    page.goto(url)
    page.wait_for_selector('#before[data-ready]')
    family='brve' if raw else 'fastllve'
    page.click('#modely summary')
    page.click(f'[data-adapter="{family}"]')
    page.click('#portLibrary summary')
    page.set_input_files('#portModel',str(root/(name+'.pth')))
    page.click('#portLibrary button:has-text("Uložit model")')
    expect(page.locator('#portLibrary small')).to_contain_text('Uloženo')
    page.reload()
    page.wait_for_selector('#before[data-ready]')
    page.click('#custom')
    page.click('#families summary')
    page.select_option('#families select',label='BRVE · LLRVD · PTH' if raw else f'FastLLVE · {name.upper() if name=="smid" else name.title()} · PTH')
    page.click('#library summary')
    page.click('#library button:has-text("Načíst")')
    expect(page.locator('#library small')).to_contain_text('Načteno')
    expect(page.locator('#sequenceMode')).to_have_value(family)
    page.set_input_files('#portFiles',list(reversed(files)))
    page.click('#runPorts')
    page.wait_for_selector('#labJob',state='hidden',timeout=150000)
    print(name,count,page.inner_text('#labStatus'),flush=True)
    expect(page.locator('#portResults img')).to_be_visible()
    with page.expect_download() as save:
        page.click('#portResults a[download$=".f32"]')
    actual=np.fromfile(save.value.path(),dtype='<f4').reshape(expected.shape)
    error=np.abs(expected-actual)
    print('max',error.max(),'mean',error.mean(),flush=True)
    assert np.isfinite(actual).all()
    assert error.mean()<(0.003 if raw else 0.00005) and error.max()<(0.05 if raw else 0.0005)
    with page.expect_download() as save:
        page.click('#portResults a[download$=".png"]')
    assert Image.open(save.value.path()).size==(128,128)


if __name__=='__main__':
    root=Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory() as folder, TestServer(('127.0.0.1',0),partial(Handler,directory=ROOT/'_site')) as server:
        apply=reference_lut(root,folder)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_PATH'))
            for name,count in [('indoor',3),('outdoor',5),('smid',7),('brve',3)]:
                if len(sys.argv)>2 and name not in sys.argv[2:]:
                    continue
                page=browser.new_page()
                verify(page,f'http://127.0.0.1:{server.server_port}/',root,name,count,apply)
                page.close()
            browser.close()
