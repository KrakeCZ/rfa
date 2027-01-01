"""Local integration fixtures for Vision Lab V1. No network or trained weights."""
import json
import os
import struct
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import expect


def exposure(value):
    keys = dict(SIMPLE='T', BITPIX=16, NAXIS=2, NAXIS1=2, NAXIS2=2)
    cards = ''.join(f'{key:<8}= {val:>20}'.ljust(80) for key, val in keys.items())
    data = (cards+'END').ljust(2880).encode() + struct.pack('>hhhh', value, 2, 3, 4)
    return dict(name=f'{value}.fits', mimeType='application/fits', buffer=data.ljust(5760, b'\0'))


def vision(browser, url, video=False):
    p = browser.new_page(viewport={'width': 390, 'height': 820})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(url)
    p.wait_for_selector('#before[data-ready]')
    p.click('#fast')
    p.click('#pin')
    left=p.eval_on_selector('#reference','c=>c.toDataURL()')
    p.click('#zero')
    assert left==p.eval_on_selector('#reference','c=>c.toDataURL()')
    p.click('#fast')
    p.click('#unpin')
    expect(p.locator('#reference')).to_be_hidden()
    p.click('#performanceBox summary')
    # A busy runner can invalidate one series. Repeat only a rejected timing
    # sample, still requiring a full valid result with all five measurements.
    for attempt in range(2):
        p.click('#findBest')
        expect(p.locator('#benchRows tr')).to_have_count(3, timeout=150000)
        print('Backend measurements', p.locator('#benchRows').inner_text(), flush=True)
        if 'Kolísání času' not in p.locator('#benchRows').inner_text() or 'Vybráno' in p.inner_text('#labStatus'):
            break
        if not attempt:
            p.reload()
            p.wait_for_selector('#before[data-ready]')
            p.click('#fast')
            if not p.locator('#findBest').is_visible():
                p.click('#performanceBox summary')
    expect(p.locator('#labStatus')).to_contain_text('Vybráno')
    assert p.input_value('#accelerator') == 'auto'
    with p.expect_download() as save:
        p.click('#exportBench')
    data = json.loads(save.value.path().read_bytes())
    assert data['model'] == 'fast' and data['winner'] in ('wasm', 'webgpu', 'webnn')
    assert len(data['rows'][0]['samples']) == 5
    assert p.evaluate('document.body.scrollWidth<=innerWidth')
    p.reload()
    p.wait_for_selector('#before[data-ready]')
    p.click('#fast')
    expect(p.locator('#bestInfo')).to_contain_text('uloženo')
    p.click('#performanceBox summary')
    # A model-specific recommendation is shared. Manual settings still override it.
    recommendation = {'wasm':'CPU','webgpu':'WebGPU','webnn':'WebNN'}[data['winner']]
    expect(p.locator('#backendInfo')).to_contain_text('Podle měření · '+recommendation)
    p.select_option('#accelerator', 'wasm')
    expect(p.locator('#backendInfo')).to_contain_text('CPU')
    p.select_option('#labBackend', 'webgpu')
    expect(p.locator('#backendInfo')).to_contain_text('Náhled · CPU')
    for target in ['#srEstimate','#videoBackend']:
        expect(p.locator(target)).to_contain_text('WebGPU')
    p.click('#more > summary')
    p.select_option('#srBackend','wasm')
    expect(p.locator('#srEstimate')).to_contain_text('CPU')
    expect(p.locator('#videoBackend')).to_contain_text('WebGPU')
    p.select_option('#srBackend','')
    p.click('#more > summary')
    p.select_option('#labBackend', '')
    expect(p.locator('#videoBackend')).to_contain_text('CPU')
    p.select_option('#accelerator', 'auto')
    p.click('#forgetBest')
    expect(p.locator('#bestInfo')).to_contain_text('bez uloženého')
    expect(p.locator('#backendInfo')).to_contain_text('Bez měření · CPU')
    # A broken measured accelerator must not be retried on every job.
    p.route('**/webgpu.js*',lambda r:r.fulfill(content_type='text/javascript',
            body="export async function gpuEngine(){throw Error('unavailable')}"))
    p.evaluate('''async () => {
      const {profile,remember}=await import('./assets/lab/performance.js')
      const {tuning}=await import('./assets/live/controls.js?v=auto1')
      remember(profile({kind:'fast',w:512,h:512,tuning:tuning('fast')}),'webgpu')
    }''')
    p.click('#nativeSize')
    expect(p.locator('#backendInfo')).to_contain_text('Podle měření · WebGPU')
    p.click('#whole')
    expect(p.locator('#labStatus')).to_contain_text('Hotovo',timeout=20000)
    expect(p.locator('#labStatus')).to_contain_text('záloha CPU místo WebGPU')
    expect(p.locator('#backendInfo')).to_contain_text('Bez měření · CPU')
    expect(p.locator('#accelerator')).to_have_value('auto')
    p.evaluate("()=>{document.querySelector('#whole').click();document.querySelector('#halt').click()}")
    expect(p.locator('#labStatus')).to_contain_text('zastaveno')
    p.click('#sky summary')
    p.set_input_files('#fits', [exposure(4), exposure(8)])
    p.click('#stack')
    expect(p.locator('#labStatus')).to_contain_text('počet expozic 2')
    expect(p.locator('#fitsCaption')).to_contain_text('2 / 2')
    expect(p.locator('#fitsDraft')).to_be_hidden()
    expect(p.locator('#coverage')).to_be_hidden()
    expect(p.locator('#fitsView canvas')).to_be_visible()
    with p.expect_download() as png:
        p.click('#fitsPng')
    assert struct.unpack_from('>II', png.value.path().read_bytes(), 16) == (2, 2)
    expect(p.locator('#nativeDims')).to_have_text('2 × 2 px')
    expect(p.locator('#quickDims')).to_have_text('2 × 2 px')
    with p.expect_download() as save:
        p.click('#labDownload')
    assert struct.unpack_from('>d', save.value.path().read_bytes(), 2880)[0] == 6
    assert not errors, errors
    p.close()
    print('Benchmark, persistence, JSON, cancellation and FITS OK', flush=True)
    if not video:
        return
    p = browser.new_page()
    p.add_init_script("""window.showSaveFilePicker=async()=>({createWritable:async()=>({
      write:async bytes=>{
        if(window.failWrite && window.parts.length===1)throw Error('Simulace přerušení')
        window.parts.push(bytes)
      },
      close:async()=>{window.saved=new Blob(window.parts)},
      abort:async()=>{window.parts=[]}
    })});window.parts=[]""")
    p.goto(url)
    p.wait_for_selector('#before[data-ready]')
    assert p.evaluate("""async()=>{
      const {tiled,canvas}=await import('./assets/lab/tiles.js')
      const pixels=new Uint8ClampedArray(512*512*4).fill(255)
      for(const scale of [2,3,4]){
        const config={kind:'sr',scale,w:128,h:128,tuning:{strength:100}}
        const out=await tiled(canvas(259,139),config,async()=>({pixels,w:512,h:512}),()=>{})
        if(out.width!==259*scale||out.height!==139*scale)return false
        if(!out.getContext('2d').getImageData(0,0,out.width,out.height).data.every(x=>x===255))return false
      }
      return true
    }""")
    p.click('#fast')
    p.click('#nativeSize')
    p.check('#toDisk')
    p.click('#whole')
    expect(p.locator('#labStatus')).to_contain_text('BigTIFF uložen')
    assert p.evaluate("""async()=>{const v=new DataView(await window.saved.arrayBuffer())
      return v.getUint16(2,true)===43 && v.getUint32(36,true)===512 &&
        v.getUint32(56,true)===384 && v.byteLength===288+2*384*384*3}""")
    digest = """async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await saved.arrayBuffer())))"""
    baseline = p.evaluate(digest)
    p.evaluate("window.parts=[];window.failWrite=true;document.querySelector('#resumeBox').open=true")
    p.check('#resumeDisk')
    p.click('#whole')
    expect(p.locator('#labStatus')).to_contain_text('Simulace přerušení')
    p.reload()
    p.wait_for_selector('#before[data-ready]')
    p.click('#fast')
    p.click('#nativeSize')
    p.check('#toDisk')
    p.evaluate("document.querySelector('#resumeBox').open=true")
    p.check('#resumeDisk')
    p.click('#whole')
    expect(p.locator('#labStatus')).to_contain_text('obnoveno 1 / 2')
    assert baseline == p.evaluate(digest)
    assert p.evaluate("""async()=>!(await Array.fromAsync((await navigator.storage.getDirectory()).keys())).includes('rfa-bigtiff')""")
    p.evaluate("""async()=>{
      const {checkpoint,discard,exclusive}=await import('./assets/lab/checkpoint.js?v=140')
      const img=document.createElement('canvas')
      img.width=img.height=2
      const config={kind:'fast',accelerator:'wasm',w:2,h:2}
      const layout={width:2,height:2,scale:1,block:12,count:1,bytes:300}
      const open=opts=>checkpoint(img,opts,layout,new AbortController().signal,()=>{})
      const reject=async(task,message)=>{
        try{await task()}catch(e){if(e.message.includes(message))return;throw e}
        throw Error('Expected '+message)
      }
      await exclusive(async()=>{
        await reject(()=>exclusive(discard),'jiná karta')
        const cache=await open(config)
        await cache.save(0,new Uint8Array(12))
        await reject(()=>open({...config,kind:'mir'}),'jiný zdroj')
        img.getContext('2d').fillRect(0,0,1,1)
        await reject(()=>open(config),'jiný zdroj')
        const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('rfa-bigtiff')
        const writer=await (await dir.getFileHandle('0')).createWritable()
        await writer.write(new Uint8Array(76))
        await writer.close()
        if(await cache.load(0))throw Error('Damaged block accepted')
        await discard()
        navigator.storage.estimate=async()=>({quota:50,usage:0})
        try{await reject(()=>open(config),'Málo místa')}
        finally{delete navigator.storage.estimate;await discard()}
      })
    }""")
    with TemporaryDirectory() as d:
        # Decode a full camera-sized source and exercise the real tile path.
        large=Path(d)/'large.jpg'
        subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=blue:size=16320x12240',
                        '-frames:v','1','-threads','1',str(large)],check=True)
        p.evaluate("""()=>{const f=document.createElement('input');f.type='file';f.id='largeTest';document.body.append(f)}""")
        p.set_input_files('#largeTest',str(large))
        stats=p.evaluate("""async()=>{
          const {batch}=await import('./assets/lab/batch.js')
          let bytes=0,tiles=0,closed=false
          const directory={getFileHandle:async()=>({createWritable:async()=>({
            write:async chunk=>{bytes+=chunk.byteLength},close:async()=>{closed=true}
          })})}
          const engine={process:async(pixels,w,h)=>{tiles++;return {pixels,w,h}}}
          const c={w:512,h:512,scale:1,tuning:{strength:100}}
          await batch([document.querySelector('#largeTest').files[0]],0,c,engine,
            new AbortController().signal,()=>{},document.createElement('ol'),false,{directory,wait:()=>{}})
          return [bytes,tiles,closed]
        }""")
        print('BigTIFF 199.76 Mpx',stats,flush=True)
        assert stats==[256+(16+384*384*3)*43*32,43*32,True],stats
        clip = Path(d)/'tone.webm'
        subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size=256x192:rate=10',
                        '-f','lavfi','-i','sine=frequency=440','-t','1','-c:v','libvpx','-c:a','libopus',str(clip)],check=True)
        sequence_disk(browser,url,clip)
        p.click('#movie summary')
        p.select_option('#videoSize','128')
        p.select_option('#videoMotion','both')
        p.set_input_files('#clip', str(clip))
        expect(p.locator('#clipPlan')).to_contain_text('v paměti', timeout=15000)
        p.check('#videoDisk')
        expect(p.locator('#clipPlan')).to_contain_text('na disku')
        p.uncheck('#videoDisk')
        p.click('#convert')
        expect(p.locator('#labStatus')).to_contain_text('se zvukem',timeout=30000)
        with p.expect_download() as save:
            p.click('#labDownload')
        output = str(save.value.path())
        audio = subprocess.check_output(['ffmpeg','-loglevel','error','-i',output,'-vn','-f','s16le','-'])
        assert len(audio)>80000 and any(audio)
        frames = subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0',
            '-show_entries','stream=nb_read_frames','-of','csv=p=0',output])
        assert int(frames)==10
        dims = subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0',
            '-show_entries','stream=width,height','-of','csv=p=0',output])
        assert dims.strip()==b'128,96', dims
        resume=p.evaluate("""async()=>{
          const {video}=await import('./assets/lab/video.js')
          const {discardVideo}=await import('./assets/lab/video-resume.js')
          await discardVideo()
          const file=document.querySelector('#clip').files[0]
          const config={size:'128',bounds:{w:128,h:96},resume:true,scale:1,motion:'both',tuning:{strength:100}}
          let calls=0
          const run=(cfg,stop)=>video(file,cfg,async(pixels,w,h)=>{
            if(++calls===stop)throw Error('interrupt')
            return {pixels,w,h}
          },new AbortController().signal,()=>{})
          try{await run(config,4);throw Error('missing interruption')}
          catch(e){if(!String(e).includes('interrupt')||calls!==4)throw e}
          try{await run({...config,motion:'off'});throw Error('unsafe cache hit')}
          catch(e){if(!String(e).includes('jiný obsah'))throw e}
          calls=0
          const result=await run(config)
          return [calls,result.info]
        }""")
        print('Video recovery',resume,flush=True)
        assert resume[0]==7 and 'obnoveno 3' in resume[1] and 'se zvukem' in resume[1]
        # Exercise the actual tiled codec path separately from trained-model speed.
        long_4k=os.getenv('VISION_LONG_4K')=='1'
        for mode,seconds,source,expected in [('fill2160',900 if long_4k else 10,'128x72','3840,2160'),('native',1860,'128x72','128,72')]:
            path=Path(d)/(mode+'.webm')
            subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size='+source+':rate='+('30' if mode=='fill2160' else '1'),
                '-f','lavfi','-i','sine=frequency=440','-t',str(seconds),'-c:v','libvpx','-c:a','libopus',str(path)],check=True)
            p.set_input_files('#clip',str(path))
            info=p.evaluate("""async ([size,long4k])=>{
              const {video}=await import('./assets/lab/video.js')
              const config={size,videoMbps:long4k?16:32,disk:true,scale:1,w:512,h:512,tuning:{strength:100}}
              const result=await video(document.querySelector('#clip').files[0],config,
                async(pixels,w,h)=>({pixels,w,h}),new AbortController().signal,()=>{})
              const a=document.createElement('a');a.href=URL.createObjectURL(result.blob)
              a.download='check.webm';window.downloadTest=a;window.cleanupTest=result.dispose
              return result.info
            }""",[mode,long_4k])
            with p.expect_download() as save:
                p.evaluate('window.downloadTest.click()')
            dims=subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0',
                '-show_entries','stream=width,height','-of','csv=p=0',str(save.value.path())])
            assert dims.strip().decode()==expected and 'se zvukem' in info,info
            if mode=='fill2160':
                count=subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0',
                    '-count_packets','-show_entries','stream=nb_read_packets','-of','csv=p=0',str(save.value.path())])
                assert int(count)==seconds*30,count
            assert p.evaluate('''async()=>{
              const {removeUnused}=await import('./assets/lab/video-store.js')
              const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('vision-video-temp')
              const occupied=await removeUnused()
              await window.cleanupTest()
              return occupied===0&&(await dir.keys().next()).done
            }''')
            print('4K / long video',info,flush=True)
    p.close()
    print('BigTIFF writer and WebM with 10 frames and audio OK',flush=True)


def sequence_disk(browser, url, clip):
    """Test real encoding, worker handoff and OPFS without downloading weights."""
    from batch import dng
    p = browser.new_page()
    p.route('**/rt/temporal.js*', lambda route: route.fulfill(content_type='application/javascript', body="""
      export function previewRaw(x,b){return b.fill(.35)}
      export async function openTemporal(family,file){return {close(){},async render({shape},report,write){
        if(file.name==='missing.pth')return
        const [,,h,w,c]=shape
        report(1)
        for(let y=0;y<h;y+=128)write(new Float32Array(w*Math.min(h-y,128)*c).fill(.55),y)
      }}}
    """))
    try:
        p.goto(url)
        p.wait_for_selector('#before[data-ready]')
        p.click('#ports > summary')
        for family in ['fastllve', 'brve']:
            p.select_option('#sequenceMode', family)
            p.select_option('#sequenceOutput', 'video')
            p.check('#sequenceDisk')
            p.set_input_files('#portModel', dict(name='test.pth',buffer=b'fixture',mimeType='application/octet-stream'))
            raw = family == 'brve'
            p.set_input_files('#portFiles', [
                dict(name=f'{n}.dng', buffer=dng(10,200*n), mimeType='image/x-adobe-dng')
                for n in [2,1,3,4]] if raw else str(clip))
            p.click('#runPorts')
            expect(p.locator('#labStatus')).to_contain_text('zápis na disk',timeout=30000)
            assert p.evaluate("""async()=>await (await import('./assets/lab/video-store.js')).removeUnused()""")==0
            with p.expect_download() as save:
                p.click('#labDownload')
            streams = json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames',
                '-show_streams','-of','json',str(save.value.path())]))['streams']
            assert [int(s['nb_read_frames']) for s in streams if s['codec_type']=='video']==[4 if raw else 10]
            assert [s['codec_name'] for s in streams if s['codec_type']=='audio']==([] if raw else ['opus'])
        p.set_input_files('#portModel', dict(name='missing.pth',buffer=b'fixture',mimeType='application/octet-stream'))
        p.click('#runPorts')
        expect(p.locator('#labStatus')).to_contain_text('nedodal celý snímek')
        expect(p.locator('#labDownload')).to_be_hidden()
    finally:
        p.close()
