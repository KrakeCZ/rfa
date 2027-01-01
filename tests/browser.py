"""Cross-engine functional tests. No physical camera, downloaded model or trained weights."""
import json
import os
import sys
import struct
import subprocess
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import flatbuffers
import tflite as t
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def sqrt_graph():
    """Create one parameter-free SQRT operation for a repeatable TFLite test in memory."""
    b = flatbuffers.Builder(512)

    def vector(start, values, offsets=False):
        start(b, len(values))
        for value in reversed(values):
            if offsets:
                b.PrependUOffsetTRelative(value)
            else:
                b.PrependInt32(value)
        return b.EndVector()

    shape = vector(t.TensorStartShapeVector, [1, 64, 96, 3])
    tensors = []
    for name in ['image', 'result']:
        key = b.CreateString(name)
        t.TensorStart(b)
        t.TensorAddName(b, key)
        t.TensorAddShape(b, shape)
        t.TensorAddType(b, t.TensorType.FLOAT32)
        tensors.append(t.TensorEnd(b))

    inputs = vector(t.OperatorStartInputsVector, [0])
    outputs = vector(t.OperatorStartOutputsVector, [1])
    t.OperatorStart(b)
    t.OperatorAddInputs(b, inputs)
    t.OperatorAddOutputs(b, outputs)
    op = t.OperatorEnd(b)
    ops = vector(t.SubGraphStartOperatorsVector, [op], True)
    io = vector(t.SubGraphStartTensorsVector, tensors, True)
    name = b.CreateString('main')
    t.SubGraphStart(b)
    t.SubGraphAddName(b, name)
    t.SubGraphAddInputs(b, inputs)
    t.SubGraphAddOutputs(b, outputs)
    t.SubGraphAddTensors(b, io)
    t.SubGraphAddOperators(b, ops)
    graphs = vector(t.ModelStartSubgraphsVector, [t.SubGraphEnd(b)], True)
    t.OperatorCodeStart(b)
    t.OperatorCodeAddDeprecatedBuiltinCode(b, t.BuiltinOperator.SQRT)
    t.OperatorCodeAddBuiltinCode(b, t.BuiltinOperator.SQRT)
    codes = vector(t.ModelStartOperatorCodesVector, [t.OperatorCodeEnd(b)], True)
    t.BufferStart(b)
    buffers = vector(t.ModelStartBuffersVector, [t.BufferEnd(b)], True)
    t.ModelStart(b)
    t.ModelAddVersion(b, 3)
    t.ModelAddOperatorCodes(b, codes)
    t.ModelAddSubgraphs(b, graphs)
    t.ModelAddBuffers(b, buffers)
    b.Finish(t.ModelEnd(b), file_identifier=b'TFL3')
    return bytes(b.Output())


class Handler(SimpleHTTPRequestHandler):
    # Match the portable server even when Windows has no JavaScript MIME for .mjs.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      '.wasm': 'application/wasm', '.mjs': 'text/javascript', '.js': 'text/javascript'}

    def log_message(self, *args):
        pass


# Generate video frames with a predictable range of colours. Simulate a track
# that accepts, ignores or rejects writes. The browser's video pipeline is real.
VIDEO = """() => {
  const c=document.createElement('canvas'),g=c.getContext('2d')
  c.width=640
  c.height=360
  let i=0
  setInterval(()=>{
    if(window.pauseSource)return
    g.fillStyle='rgb(38,60,78)'
    g.fillRect(0,0,640,360)
    g.fillStyle='rgb(180,120,88)'
    g.fillRect((i++%9)*50,0,140,360)
  },60)
  window.calls=0
  const devices=navigator.mediaDevices
  if(!devices) throw Error('MediaDevices unavailable')
  Object.defineProperty(navigator,'mediaDevices',{value:devices,configurable:true})
  devices.getUserMedia=async ({audio,video})=>{
    window.captureHint=video?.frameRate?.ideal
    if(audio!==false)throw Error('Unexpected microphone request')
    const stream=c.captureStream(16)
    const track=stream.getVideoTracks()[0]
    window.videoTrack=track
    const values={width:640,height:360,iso:100,exposureMode:'continuous',
       exposureTime:20,exposureCompensation:0,zoom:1,deviceId:'never-export',groupId:'never-export'}
    const full=window.calls++===0
    track.getSettings=()=>({...values})
    track.getCapabilities=()=>full?{
      iso:{min:50,max:800,step:50},zoom:{min:1,max:4,step:.1},
      exposureTime:{min:1,max:100,step:1},exposureCompensation:{min:-2,max:2,step:.1},
      exposureMode:['continuous','manual']}:({})
    track.getConstraints=()=>({width:{ideal:1280}})
    track.applyConstraints=async ({advanced,width,...basic})=>{
      if(width)throw Error('Do not mix capture and stream constraints')
      const update=advanced?advanced[0]:basic
      if(advanced&&update?.exposureTime===30)return
      if(update?.iso===200)return
      if(update?.iso===250)throw Error('Rejected')
      Object.assign(values,update)
    }
    return stream
  }
}"""


def exercise(browser, options, url, profile, zero=None):
    ctx = browser.new_context(**options)
    p = ctx.new_page()
    errors, requests = [], []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda r: requests.append((r.method, urlsplit(r.url).netloc)) if urlsplit(r.url).scheme!='blob' else None)
    p.set_default_timeout(20000)
    p.goto(url)
    expect(p.locator('html')).to_have_attribute('data-theme', 'dark')
    p.evaluate(VIDEO)
    try:
        p.wait_for_selector('#before[data-ready]')
    except Exception:
        print('Startup errors',errors,p.evaluate('''() => [...document.images].filter(
          img=>!img.naturalWidth).map(img=>img.id)'''),flush=True)
        raise
    p.set_input_files('#photo', str(ROOT/'assets/pred.png'))
    expect(p.locator('#picture')).to_have_text('Vlastní fotografie')
    expect(p.locator('#nativeSize')).to_have_attribute('aria-pressed','true')
    expect(p.locator('#labBackend')).to_have_value('')
    expect(p.locator('#photoControls select:has(option[value=webgpu])')).to_have_count(2)
    expect(p.locator('#more #srBackend')).to_have_value('')
    expect(p.locator('#labBackend')).to_be_visible()
    expect(p.locator('#accelerator')).to_be_visible()
    p.click('#quickSize')
    for choice in ['fast','astro','custom','zero','mirnet']:
        p.click('#'+choice)
        assert p.locator('#accelerator option[value=webgpu]').count() == 1
        assert not p.locator('#backendBox').evaluate('(e)=>e.hidden')
    expect(p.locator('#mirHint')).to_be_visible()
    expect(p.locator('#savePhoto')).to_be_hidden()
    p.click('#custom')
    p.set_input_files('#localModel', {'name': 'sqrt.tflite', 'mimeType': 'application/octet-stream',
                                     'buffer': sqrt_graph()})
    expect(p.locator('#customSize')).to_contain_text('pevný profil')
    expect(p.locator('#customSize')).to_be_disabled()
    p.click('#run')
    expect(p.locator('#status')).to_contain_text('Hotovo', timeout=20000)
    if profile == 'desktop' and browser.browser_type.name == 'chromium':
        p.click('#performanceBox summary')
        p.click('#findBest')
        expect(p.locator('#benchRows tr')).to_have_count(3,timeout=150000)
        expect(p.locator('#benchTitle')).to_contain_text('96 × 64')
        expect(p.locator('#labStatus')).to_contain_text('Vybráno')
        p.click('#forgetBest')
        p.click('#performanceBox summary')
    same = 'document.querySelector("#before").toDataURL()===document.querySelector("#after").toDataURL()'
    assert not p.evaluate(same)
    p.click('#studio summary')
    p.locator('#strength').press('Home')
    assert p.evaluate(same)
    p.locator('#strength').press('End')
    assert not p.evaluate(same)
    p.check('#contrast')
    expect(p.locator('#savePhoto')).to_be_hidden()
    p.select_option('#color', 'gray')
    p.check('#manualNorm')
    p.click('#run')
    expect(p.locator('#status')).to_contain_text('Hotovo', timeout=20000)
    with p.expect_download() as save:
        p.click('#savePhoto')
    assert save.value.path().read_bytes().startswith(bytes.fromhex('89504e470d0a1a0a'))
    assert p.evaluate('window.calls') == 0
    p.click('#astro')
    p.set_input_files('#localModel', {'name': 'unknown.onnx', 'mimeType': 'application/octet-stream',
                                     'buffer': b'unknown'})
    p.click('#run')
    expect(p.locator('#status')).to_contain_text('Neznámý otisk')
    # Generate a non-square source in the page. It overlaps on both axes.
    p.click('#fast')
    p.select_option('#accelerator', 'webnn')
    p.evaluate("""async () => {
      const c=document.createElement('canvas')
      c.width=883
      c.height=655
      const g=c.getContext('2d')
      g.fillStyle='rgb(90,90,90)'
      g.fillRect(0,0,c.width,c.height)
      const dt=new DataTransfer()
      dt.items.add(new File([await new Promise(r=>c.toBlob(r))],'grid.png',{type:'image/png'}))
      const pick=document.querySelector('#photo')
      pick.files=dt.files
      pick.dispatchEvent(new Event('change'))
    }""")
    expect(p.locator('#sourceSize')).to_contain_text('883 × 655')
    expect(p.locator('#cancel')).to_be_hidden(timeout=30000)
    p.click('#more summary')
    p.select_option('#srScale', '24')
    expect(p.locator('#srEstimate')).to_contain_text('21192 × 15720')
    expect(p.locator('#srEstimate')).to_contain_text('BigTIFF')
    p.select_option('#srScale', '2')
    expect(p.locator('#srEstimate')).to_contain_text('1766 × 1310')
    p.click('#more summary')
    expect(p.locator('#nativeSize')).to_have_attribute('aria-pressed','true')
    expect(p.locator('#nativeDims')).to_have_text('883 × 655 px')
    expect(p.locator('#whole')).to_be_visible()
    expect(p.locator('#run')).to_be_hidden()
    p.select_option('#accelerator', 'wasm')
    expect(p.locator('#backendInfo')).to_contain_text('CPU')
    p.click('#quickSize')
    expect(p.locator('#whole')).to_be_hidden()
    expect(p.locator('#quickDims')).to_have_text('512 × 380 px')
    with p.expect_download() as save:
        p.click('#savePhoto')
    assert struct.unpack('>II',save.value.path().read_bytes()[16:24])==(512,380)
    p.click('#nativeSize')
    expect(p.locator('#savePhoto')).to_be_hidden()
    p.select_option('#accelerator', 'webnn')
    for target in ['#backendInfo','#srEstimate','#videoBackend']:
        expect(p.locator(target)).to_contain_text('WebNN')
    p.click('#whole')
    expect(p.locator('#labStatus')).to_contain_text('Hotovo', timeout=30000)
    expect(p.locator('#labDownload')).to_contain_text('883 × 655')
    with p.expect_download() as full:
        p.click('#saveFull')
    assert struct.unpack('>II',full.value.path().read_bytes()[16:24])==(883,655)
    assert p.locator('#processed').evaluate("""async img=>{
      await img.decode()
      if(img.naturalWidth!==883||img.naturalHeight!==655)return false
      const c=document.createElement('canvas')
      c.width=883
      c.height=655
      const g=c.getContext('2d')
      g.drawImage(img,0,0)
      const bytes=g.getImageData(0,0,883,655).data
      return Math.abs(bytes[0]-111)<=1 && bytes.every((x,i)=>i%4===3?x===255:x===bytes[0])
    }""")
    p.select_option('#accelerator', 'wasm')
    expect(p.locator('#saveFull')).to_be_hidden()
    expect(p.locator('#fileInfo')).to_contain_text('Poslední soubor')
    p.click('#continue')
    expect(p.locator('#sourceSize')).to_contain_text('Krok 1')
    p.click('#undoInput')
    expect(p.locator('#sourceSize')).to_have_text('883 × 655 px')
    print(profile, 'overlap, WebNN or CPU fallback and chaining passed', flush=True)
    p.click('#modely summary')
    assert p.evaluate('document.body.scrollWidth<=innerWidth')
    print(profile, 'custom photo, strength, export, ONNX rejection and privacy passed', flush=True)
    p.click('#theme')
    p.goto(url+'kamera/')
    expect(p.locator('html')).to_have_attribute('data-theme', 'light')
    p.click('#theme')
    assert p.locator('#zeroSource .hfLink').get_attribute('href').startswith('https://huggingface.co/')
    assert p.locator('#downloadModel').get_attribute('href').endswith('/Epoch99.pth')
    assert p.evaluate('document.body.scrollWidth<=innerWidth')
    assert p.input_value('#previewSize') == '0'
    p.evaluate(VIDEO)
    p.click('#custom')
    p.set_input_files('#file', {'name': 'sqrt.tflite', 'mimeType': 'application/octet-stream',
                                'buffer': sqrt_graph()})
    expect(p.locator('#customSize')).to_contain_text('pevný profil')
    expect(p.locator('#customSize')).to_be_disabled()
    p.click('#tryDrawing')
    try:
        p.locator('#state[data-state=frozen],#state[data-state=error]').wait_for()
        assert p.inner_text('#state') == 'Test kresby', p.inner_text('#message')
        assert p.evaluate('window.calls') == 0
        # The square-root graph must actually brighten the sample.
        assert p.evaluate("""() => {
            const mean=id=>document.getElementById(id).getContext('2d').getImageData(0,0,512,384)
               .data.reduce((s,n,i)=>s+(i%4===0?n:0),0)/(512*384)
            return mean('processed')-mean('original')>15
        }""")
        print(profile, 'LiteRT CPU, SQRT and sample passed', flush=True)
        # Repeated runs must always start from the original sample, never the
        # previous output. SQRT is non-idempotent, so pixel equality detects this.
        pixels = p.eval_on_selector('#processed', 'c=>c.toDataURL()')
        p.click('#benchmark summary')
        p.click('#benchStart')
        expect(p.locator('#state')).to_have_text('Test výkonu', timeout=20000)
        assert p.evaluate('window.calls') == 0
        assert p.eval_on_selector('#processed', 'c=>c.toDataURL()') == pixels
        with p.expect_download() as save:
            p.click('#report')
        bench = json.loads(save.value.path().read_text(encoding='utf-8'))
        assert bench['benchmark'] and bench['camera'] is None and bench['previewFps'] is None
        assert bench['source'] == 'pred.png' and bench['preview'] == [512, 384]
        assert bench['hardwarePolicy'] == {'gpu':True,'threads':1}
        assert len(bench['samplesMs']) == 5
        assert bench['medianMs'] == sorted(bench['samplesMs'])[2]
        assert bench['firstInferenceMs'] >= 0 and bench['setupMs'] >= 0
        print(profile, 'repeatable drawing benchmark passed', flush=True)
        p.click('#clear')
        p.click('#normalization summary')
        p.check('#manualNorm')
        p.locator('#inScale').press('ArrowLeft')
        assert p.input_value('#inScale') == '254.5'
        p.click('#resetNorm')
        assert p.input_value('#inScale') == '255'
        p.locator('#captureRate').select_option('60',force=True)
        p.click('#start')
        p.locator('#state[data-state=on]').wait_for()
        assert p.evaluate('window.captureHint') == 60
        expect(p.locator('#captureRate')).to_be_disabled()
        p.click('#exposure summary')
        expect(p.locator('#exposureTime')).to_be_disabled()
        p.select_option('#exposureMode', 'manual')
        expect(p.locator('#exposureTime')).to_be_enabled()
        expect(p.locator('#exposureCompensation')).to_be_disabled()

        def apply(key, value, text='potvrzeno'):
            p.locator('#'+key).evaluate("""(el,value)=>{
                el.value=value
                el.dispatchEvent(new Event('change'))
            }""", value)
            expect(p.locator('#cameraNotice')).to_contain_text(text)

        apply('iso', 150)
        apply('iso', 200, 'nepotvrdila')
        assert p.input_value('#iso') == '150'
        apply('iso', 250, 'odmítla')
        apply('exposureTime', 30)
        apply('zoom', 2)
        assert p.evaluate('window.videoTrack.getSettings().zoom') == 2
        p.click('#resetCam')
        expect(p.locator('#exposureCompensation')).to_be_enabled()
        apply('exposureCompensation', -1)
        p.select_option('#color', 'yuv')
        p.check('#contrast')
        assert p.evaluate('document.body.scrollWidth<=innerWidth')
        p.click('#hold')
        assert p.evaluate('window.videoTrack.readyState') == 'ended'
        p.click('#fast')
        p.click('#start')
        p.locator('#state[data-state=on]').wait_for()
        # Pause delivery without ending the stream. Hide the stale result
        # and don't present an in-flight reply as new after the interruption.
        p.click('#direct')
        expect(p.locator('#state')).to_have_attribute('data-state','direct')
        expect(p.locator('#hold')).to_be_disabled()
        expect(p.locator('#processed')).not_to_be_visible()
        p.evaluate('window.videoTrack.onmute()')
        expect(p.locator('#state')).to_have_attribute('data-state','missing')
        expect(p.locator('#rate')).to_have_text('—')
        expect(p.locator('#frameFlag')).to_contain_text('Bez nových')
        p.evaluate('window.videoTrack.onunmute()')
        expect(p.locator('#direct')).to_be_enabled()
        p.click('#direct')
        p.locator('#state[data-state=on]').wait_for()
        expect(p.locator('#frameFlag')).to_be_hidden()
        if browser.browser_type.name == 'chromium':
            # No mute event. Stop delivering canvas frames without ending the track.
            p.evaluate('window.pauseSource=true')
            expect(p.locator('#state')).to_have_attribute('data-state','missing')
            expect(p.locator('#rate')).to_have_text('—')
            expect(p.locator('#hold')).to_be_disabled()
            p.evaluate('window.pauseSource=false')
            p.locator('#state[data-state=on]').wait_for()
        p.locator('#digitalZoom').press('ArrowRight')
        assert p.input_value('#digitalZoom') == '1.05'
        p.select_option('#previewSize', '360')
        expect(p.locator('#size')).to_contain_text('360')
        p.select_option('#color', 'gray')
        p.wait_for_timeout(650)
        p.click('#hold')
        assert p.evaluate("""() => {
          const a=document.getElementById('processed').getContext('2d').getImageData(0,0,360,180).data
          for(let i=0;i<a.length;i+=4) if(a[i]!==a[i+1]||a[i]!==a[i+2])return false
          return true
        }""")
        with p.expect_download() as save:
            p.click('#report')
        report = json.loads(save.value.path().read_text(encoding='utf-8'))
        assert 'never-export' not in str(report)
        assert report['settings']['color'] == 'gray'
        assert report['camera']['crop'] == 1.05
        assert report['preview'][0] == 360
        assert report['requestedCameraFps'] == 60
        timing = report['pipeline']
        assert 1 <= timing['samples'] <= 60
        assert timing['totalMs']['p95'] >= timing['totalMs']['median'] >= timing['workerMs']['median']
        expect(p.locator('#captureRate')).to_be_enabled()
        assert report['sourceGaps'] >= 1 and report['browserFrameMs'] >= 0
        assert 0 <= report['inputLevels']['darkPct'] <= 100
        assert 0 <= report['inputLevels']['brightPct'] <= 100
        print(profile, 'camera mute, direct view and recovery passed', flush=True)
        # Simulate a driver returning the front lens despite a rear request.
        p.evaluate("""() => {
          const devices=navigator.mediaDevices, get=devices.getUserMedia
          const list=[['f','Front Camera'],['r','Zadní kamera']]
          devices.enumerateDevices=async()=>list.map(([deviceId,label])=>({deviceId,label,kind:'videoinput'}))
          window.opens=[]
          devices.getUserMedia=async constraints=>{
            if(window.videoTrack.readyState!=='ended')throw Error('Camera was not released')
            const deviceId=constraints.video.deviceId?.exact||'f'
            window.opens.push(deviceId)
            const stream=await get(constraints)
            const track=stream.getVideoTracks()[0]
            track.getSettings=()=>({deviceId})
            return stream
          }
        }""")
        p.click('#start')
        p.locator('#state[data-state=on]').wait_for()
        assert p.evaluate('window.opens') == ['f','r']
        assert p.input_value('#cameraId') == 'r'
        p.click('#refreshDevices')
        # A track label is available before the first frame settles the layout.
        # Check both the stream and the displayed result across repeated turns.
        for _ in range(2):
            p.select_option('#cameraId','f')
            expect(p.locator('#device')).to_contain_text('Přední',timeout=17000)
            expect(p.locator('#state')).to_have_attribute('data-state','on',timeout=17000)
            assert p.evaluate('window.videoTrack.getSettings().deviceId') == 'f'
            opened = p.evaluate('window.opens.length')
            p.click('#turn')
            expect(p.locator('#device')).to_contain_text('Zadní',timeout=17000)
            expect(p.locator('#state')).to_have_attribute('data-state','on',timeout=17000)
            assert p.evaluate('window.opens.slice('+str(opened)+')') == ['r']
            assert p.evaluate('window.videoTrack.getSettings().deviceId') == 'r'
            assert p.input_value('#cameraId') == 'r'
        p.evaluate('window.videoTrack.onended()')
        p.click('#retryLive')
        p.locator('#state[data-state=on]').wait_for()
        p.click('#stopCam')
        print(profile, 'rear fallback, explicit lens and restart passed', flush=True)
        expect(p.locator('#quick')).to_be_visible()
        p.click('#quick')
        expect(p.locator('#quickReady')).to_be_visible()
        expect(p.locator('#quick')).to_be_hidden()
        expect(p.locator('#start')).to_be_enabled()
        assert p.input_value('#quality') == '64'
        assert p.input_value('#previewSize') == '360'
        assert not p.evaluate('!!document.querySelector("video").srcObject')
        p.click('#quickOff')
        expect(p.locator('#quality')).to_have_value('0')
        expect(p.locator('#previewSize')).to_have_value('0')
        expect(p.locator('#quick')).to_be_visible()
        p.click('#quick')
        p.select_option('#quality', '128')
        expect(p.locator('#quickReady')).to_be_hidden()
        p.click('#quick')
        p.get_by_role('button', name='Snížit · Síla úpravy').click()
        expect(p.locator('#quick')).to_be_visible()
        p.click('#quick')
        expect(p.locator('#quickReady')).to_be_visible()
        p.goto(url+'kamera/?profile=lowlight')
        expect(p.locator('#quickReady')).to_be_visible()
        expect(p.locator('#quick')).to_be_hidden()
        expect(p.locator('#start')).to_be_visible()
        assert p.input_value('#quality') == '64' and p.input_value('#previewSize') == '360'
        assert not p.evaluate('!!document.querySelector("video").srcObject')
        expect(p.locator('#accelerator')).to_be_visible()
        p.click('#quickOff')
        assert 'profile=lowlight' not in p.url
        p.reload()
        expect(p.locator('#quality')).to_have_value('0')
        p.click('#quick')
        p.evaluate(VIDEO)
        print(profile, 'preset and direct link passed', flush=True)
        # Simulate unavailable compute support, even with navigator.gpu present.
        p.route('**/webgpu.js*', lambda r: r.fulfill(
            content_type='text/javascript',
            body="export async function gpuEngine(){throw Error('GPU unavailable')}"))
        p.click('#fast')
        p.select_option('#accelerator', 'webgpu')
        p.locator('#benchmark').evaluate('(d)=>d.open=true')
        p.click('#benchStart')
        expect(p.locator('#state')).to_have_text('Test výkonu', timeout=20000)
        expect(p.locator('#backendStatus')).to_contain_text('CPU')
        with p.expect_download() as save:
            p.click('#report')
        report = json.loads(save.value.path().read_text(encoding='utf-8'))
        assert report['requestedBackend'] == 'webgpu' and report['engine']=='CPU · RGB'
        # Firefox may reject the adapter before the routed import is hit.
        reason = report['fallbackReason']
        assert reason.startswith('WebGPU · ') and reason.split(' · ',1)[1] in ('Akceleraci se nepodařilo spustit.',
                          'Rozhraní není dostupné ve výpočetním vlákně.'), reason
        expect(p.locator('#backendStatus')).to_contain_text(reason.rstrip('.'))
        assert not p.evaluate('window.calls')
        p.select_option('#accelerator', 'wasm')
        p.click('#quick')
        print(profile, 'WebGPU failure and CPU retry passed', flush=True)
        if zero:
            p.click('#zero')
            p.set_input_files('#file', zero)
            p.wait_for_selector('#remove')
            p.select_option('#quality', '64')
            p.click('#start')
            p.locator('#state[data-state=on]').wait_for()
            p.click('#quickOff')
            expect(p.locator('#quality')).to_have_value('0')
            expect(p.locator('#previewSize')).to_have_value('0')
            assert p.evaluate('window.calls===1 && window.videoTrack.readyState==="live"')
            p.click('#stopCam')
            print(profile, 'local Zero-DCE preview passed', flush=True)
        assert not errors, errors
        assert all(m=='GET' and host==urlsplit(url).netloc for m,host in requests), set(requests)
        print(profile, 'PASS', len(requests), 'local GET requests', flush=True)
    except Exception:
        print(profile, ascii((p.inner_text('#message'), p.inner_text('#modelInfo'), errors)))
        raise
    finally:
        ctx.close()


def hardware(browser, url):
    p = browser.new_page(viewport={'width': 360, 'height': 820})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(url + '#hwManager')
    expect(p.locator('#nnFallback')).to_have_value('gpu')
    expect(p.locator('#cpuThreads')).to_be_disabled()
    p.select_option('#nnFallback','cpu')
    p.select_option('#nnTarget','gpu')
    p.goto(url + 'kamera/#hwManager')
    expect(p.locator('#nnFallback')).to_have_value('cpu')
    expect(p.locator('#nnTarget')).to_have_value('gpu')
    p.evaluate(VIDEO)
    p.evaluate("document.getElementById('hardwareTest').click();document.getElementById('hardwareTest').click()")
    expect(p.locator('#hwStatus')).to_have_text('Test zastaven.')
    p.click('#hardwareTest')
    expect(p.locator('#hwSave')).to_be_visible(timeout=120000)
    assert p.locator('#hwResults dt').all_text_contents() == ['CPU','WebGPU','WebNN']
    with p.expect_download() as save:
        p.click('#hwSave')
    data = json.loads(save.value.path().read_text(encoding='utf-8'))
    assert data['settings'] == {'gpu':False,'threads':1,'target':'gpu'}
    assert data['features']['isolated'] is False
    assert data['features']['pageIsolated'] is False
    assert data['features']['threadLimit'] == 1
    assert data['release'] in p.inner_text('#hwManager')
    assert data['features']['nnWindow'] in ('available','absent','partial','denied')
    assert data['features']['nnWorker']['status'] in ('available','absent','partial','denied','failed','timeout')
    assert len(data['rows'][0]['samples']) == 5 and data['rows'][0]['mae'] == 0
    assert not p.evaluate('window.calls')
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    p.close()
    print('Shared HW settings, strict benchmark, stop and local report passed', flush=True)


def isolated_camera(browser, url):
    p = browser.new_page(viewport={'width': 390, 'height': 820})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('dialog', lambda d: d.accept())
    p.goto(url + 'kamera/#hwManager')
    p.select_option('#nnPower', 'low-power')
    p.click('#isolate')
    p.wait_for_function("() => crossOriginIsolated && typeof SharedArrayBuffer==='function'")
    expect(p.locator('#nnPower')).to_have_value('low-power')
    if p.evaluate('navigator.hardwareConcurrency') >= 2:
        p.select_option('#cpuThreads', '2')
    p.evaluate(VIDEO)
    p.click('[data-mode=fast]')
    p.select_option('#accelerator', 'balanced')
    p.click('#compareLive')
    expect(p.locator('#compareNote')).to_contain_text('Vybráno', timeout=120000)
    assert not p.evaluate('window.calls')
    expect(p.locator('#accelerator')).to_have_value('balanced')
    p.reload()
    p.click('[data-mode=fast]')
    expect(p.locator('#compareNote')).to_contain_text('Uloženo')
    p.select_option('#previewSize', '360')
    expect(p.locator('#compareNote')).to_contain_text('Bez měření')
    p.goto(url + '#hwManager')
    assert p.evaluate('crossOriginIsolated')
    expect(p.locator('#recentRuns li')).to_have_count(1)
    p.click('#isolate')
    p.wait_for_function('() => !crossOriginIsolated')
    expect(p.locator('#cpuThreads')).to_be_disabled()
    p.goto(url + '#batch')
    p.set_input_files('#photos',[{'name':str(i)+'.png','mimeType':'image/png','buffer':b'x'} for i in range(52)])
    expect(p.locator('#fileQueue')).to_be_visible()
    expect(p.locator('#queuedFiles input:checked')).to_have_count(50)
    p.click('#queueNone')
    expect(p.locator('#runBatch')).to_be_disabled()
    p.check('#queuedFiles input >> nth=51')
    p.click('#closeQueue')
    expect(p.locator('#runBatch')).to_be_enabled()
    assert not errors, errors
    p.close()
    print('Isolation, live recommendation, settings, history and batch window OK',flush=True)


def restored_settings(browser, url):
    p = browser.new_page(viewport={'width': 390, 'height': 844})
    try:
        for path, values in [
            ('kamera/', dict(captureRate='60', adaptiveRate=True, adaptivePreview=True, stabilityDuration='300')),
            ('', dict(videoSize='custom', videoWidth='1280', videoLock=False, videoHeight='720'))
        ]:
            p.goto(url + path)
            p.evaluate("""values => {
                for (const [id, value] of Object.entries(values)) {
                    const el = document.getElementById(id)
                    el[typeof value === 'boolean' ? 'checked' : 'value'] = value
                    el.dispatchEvent(new Event('change', {bubbles:true}))
                }
            }""", values)
            p.reload()
            for key, value in values.items():
                field = p.locator('#' + key)
                if isinstance(value, bool):
                    expect(field).to_be_checked(checked=value)
                else:
                    expect(field).to_have_value(value)
    finally:
        p.close()


class TestServer(ThreadingHTTPServer):
    # A cold page opens many module requests in parallel on loopback.
    request_queue_size = 128


def windows_photo_extensions():
    # Report only the two codec families for the Actions account, without installing anything.
    query = """
    foreach ($codec in 'HEIF', 'HEVC') {
        try {
            $found = @(Get-AppxPackage -Name "Microsoft.*$codec*" -ErrorAction Stop)
            Write-Output "Photo codec $codec packages: $($found.Count)"
        } catch { Write-Output "Photo codec $codec packages: unknown" }
    }
    """
    try:
        subprocess.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', query],
                       timeout=15, check=True)
    except (OSError, subprocess.SubprocessError):
        print('Windows photo extension status unavailable', flush=True)


def main():
    name = sys.argv[1]
    if sys.platform == 'win32' and os.environ.get('GITHUB_ACTIONS') == 'true':
        windows_photo_extensions()
    with TestServer(('127.0.0.1', 0), partial(Handler, directory=ROOT/'_site')) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/'
        with sync_playwright() as pw:
            engine = getattr(pw, 'chromium' if name in ['msedge','chrome'] else name)
            kw = {'headless': True}
            if name in ['msedge','chrome']:
                kw['channel'] = name
            if os.environ.get('BROWSER_PATH'):
                kw['executable_path'] = os.environ['BROWSER_PATH']
            browser = engine.launch(**kw)
            print(name, browser.version, sys.platform, flush=True)
            if name == 'chromium':
                isolated_camera(browser, url)
            restored_settings(browser, url)
            hardware(browser,url)
            from photo_import import photo_import
            photo_import(browser, url)
            from vision import vision
            from storage import storage
            storage(browser, url, sqrt_graph(), name == 'chromium')
            if name == "chromium":
                from storage import looks_and_cleanup, large_library
                looks_and_cleanup(browser, url)
                large_library(browser, url)
            if name == 'chromium':
                from camera_recovery import recovery, map_preview, startup_recovery, frame_recovery
                from camera_recovery import prepared_camera, interrupted_play
                prepared_camera(browser, url, VIDEO)
                interrupted_play(browser, url, VIDEO)
                map_preview(browser, url, VIDEO)
                recovery(browser, url, VIDEO)
                startup_recovery(browser, url, VIDEO)
                frame_recovery(browser, url, VIDEO)
                from night import night
                night(browser,url,VIDEO)
                from batch import batch_test, queue_recovery
                batch_test(browser, url, sqrt_graph())
                queue_recovery(browser, url)
            vision(browser, url, name == 'chromium')
            exercise(browser, {}, url, 'desktop', os.environ.get('LOCAL_ZERO'))
            mobile = {'chromium':'Pixel 7','webkit':'iPhone 15'}.get(name)
            if mobile:
                exercise(browser, pw.devices[mobile], url, mobile+' emulation', os.environ.get('LOCAL_ZERO'))
            browser.close()
        server.shutdown()


if __name__ == '__main__':
    main()
