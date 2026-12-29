"""Optional actual Sony weights. Compare browser ONNX to TensorFlow NHWC ops."""
import os
import struct
import sys
import threading
from functools import partial
from pathlib import Path
import numpy as np
from browser import ROOT, Handler, TestServer, sync_playwright, expect
from batch import dng


def reference(prefix, data):
    import tensorflow as tf
    read = tf.train.load_checkpoint(prefix).get_tensor

    def conv(x, name):
        return tf.nn.conv2d(x,read(name+'/weights'),1,'SAME') + read(name+'/biases')

    def pair(x, n):
        for i in [1,2]:
            x = conv(x, f'g_conv{n}_{i}')
            x = tf.maximum(x,0.2*x)
        return x

    x = tf.constant(data)
    levels = []
    for n in range(1,5):
        x = pair(x,n)
        levels.append(x)
        x = tf.nn.max_pool2d(x,2,2,'SAME')
    x = pair(x,5)
    for n,skip in enumerate(reversed(levels),6):
        filt = read('Variable' if n==6 else 'Variable_'+str(n-6))
        x = tf.nn.conv2d_transpose(x,filt,tf.shape(skip),[1,2,2,1],'SAME')
        x = pair(tf.concat([x,skip],3),n)
    return tf.nn.depth_to_space(conv(x,'g_conv10'),2).numpy()


def verify(page,url,prefix):
    page.goto(url)
    page.wait_for_selector('#before[data-ready]')
    page.click('#ports summary')
    page.check('#sidMode')
    page.set_input_files('#portModel',str(Path(prefix+'.data-00000-of-00001').resolve()))
    for seed,ratio,w,h in [(27,1,128,96),(39,10,128,96),(46,2,770,546)]:
        rng=np.random.default_rng(seed)
        pixels=rng.integers(64,1600,(h,w),dtype='<u2')
        header=bytearray(dng(10,1000)[:1024])
        for i in range(struct.unpack_from('<H',header,8)[0]):
            tag=struct.unpack_from('<H',header,10+i*12)[0]
            sizes={256:w,257:h,278:h,279:2*w*h}
            if tag in sizes:
                struct.pack_into('<I',header,18+i*12,sizes[tag])
        raw=bytes(header)+pixels.tobytes()
        page.fill('#sidRatio',str(ratio))
        page.set_input_files('#portFiles',dict(name='sony.dng',mimeType='application/octet-stream',buffer=raw))
        page.click('#runPorts')
        page.wait_for_selector('#labJob',state='hidden',timeout=120000)
        print(page.inner_text('#labStatus'),flush=True)
        expect(page.locator('#portResults img')).to_be_visible()
        with page.expect_download() as save:
            page.click('#portResults a[download$=".f32"]')
        actual=np.fromfile(save.value.path(),dtype='<f4').reshape(1,h,w,3)
        planes=[pixels[i::2,j::2] for i,j in [(0,0),(0,1),(1,1),(1,0)]]
        packed=np.stack(planes,-1).astype('float32')[None]
        packed=np.pad(packed,((0,0),(0,(-h//2)%16),(0,(-w//2)%16),(0,0)),mode='edge')
        expected=reference(prefix,np.clip((packed-64)/4031*ratio,0,1))[:,:h,:w]
        error=np.abs(expected-actual)
        print('Sony SID',w,h,ratio,'max',error.max(),'mean',error.mean(),flush=True)
        assert np.isfinite(actual).all() and error.max()<0.0005 and error.mean()<0.00005


if __name__=='__main__':
    with TestServer(('127.0.0.1',0),partial(Handler,directory=ROOT/'_site')) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_PATH'))
            verify(browser.new_page(),f'http://127.0.0.1:{server.server_port}/',sys.argv[1])
            browser.close()
