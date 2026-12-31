"""Inject backend failures independently of the host driver or real camera."""
import json
import re
from playwright.sync_api import expect


def recovery(browser, url, video):
    p = browser.new_page(viewport={'width': 390, 'height': 820})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(url + 'kamera/?mode=fast')
    p.evaluate(video)
    p.evaluate("""() => {
      const Native = Worker
      window.attempts = []
      window.Worker = class {
        constructor(url, options) {
          if (!String(url).includes('camera-worker')) return new Native(url, options)
          window.current = this
        }
        emit(data) { this.onmessage({data}) }
        terminate() { window.retired = this }
        postMessage({type,options,rgba,w,h,number}) {
          if (type === 'init') {
            const k = options.accelerator
            attempts.push(k)
            const backend = {webgpu:'WebGPU',webnn:'WebNN',wasm:'CPU · RGB'}[k]
            setTimeout(()=>this.emit({type:'ready',backend}),window.delayInit||5)
          } else {
            if(this.busy)throw Error('Concurrent frames')
            this.busy = true
            setTimeout(()=>{
              this.busy = false
              this.emit({type:'frame',pixels:rgba,w,h,number,ms:12})
            },window.delayFrame||12)
          }
        }
      }
      window.fail = () => current.emit({type:'error',error:'private-driver-path'})
    }""")
    state = p.locator('#state')
    p.select_option('#accelerator', 'webgpu')
    p.evaluate('window.delayFrame=1400')
    p.click('#start')
    expect(state).to_have_text('Počítám')
    expect(p.locator('#overlay')).to_be_hidden()
    expect(p.locator('#frameFlag')).to_contain_text('Přímý obraz')
    expect(p.locator('#processed')).not_to_be_visible()
    expect(state).to_have_text('Zpoždění')
    expect(p.locator('#processed')).to_be_visible()
    expect(p.locator('#frameFlag')).to_contain_text('Starší snímek')
    p.evaluate('videoTrack.onmute()')
    expect(state).to_have_attribute('data-state','missing')
    saved = p.eval_on_selector('#processed','c=>c.toDataURL()')
    p.evaluate('videoTrack.onunmute()')
    expect(state).to_have_text('Počítám')
    expect(p.locator('#frameFlag')).to_contain_text('počítám další')
    expect(p.locator('#overlay')).to_be_hidden()
    expect(p.locator('#processed')).to_be_visible()
    expect(p.locator('#hold')).to_be_disabled()
    assert saved == p.eval_on_selector('#processed','c=>c.toDataURL()')
    p.evaluate('window.delayFrame=0')
    expect(state).to_have_text('Živě',timeout=8000)
    p.locator('#zoom').evaluate("""el=>{el.value=2;el.dispatchEvent(new Event('change'))}""")
    p.wait_for_function('videoTrack.getSettings().zoom===2')
    p.evaluate('window.delayFrame=1050')
    expect(state).to_have_text('Zpoždění')
    p.evaluate('window.delayFrame=0')
    expect(state).to_have_text('Živě')
    assert p.evaluate('attempts') == ['webgpu']
    p.evaluate('window.delayFrame=110')
    p.click('#nightTools summary')
    p.check('#adaptivePreview')
    expect(p.locator('#processed')).to_have_attribute('width', re.compile(r'^(480|360|320|240)$'), timeout=12000)
    p.uncheck('#adaptivePreview')
    p.evaluate('window.delayFrame=0')
    expect(p.locator('#processed')).to_have_attribute('width','640')
    assert p.evaluate('attempts') == ['webgpu']
    print('Adaptive preview reduced and restored without restarting worker',flush=True)
    p.evaluate("window.delayInit=250;current.emit({type:'lost'})")
    expect(p.locator('#view')).to_have_class(re.compile(r'\bdirect\b'))
    p.evaluate("retired.emit({type:'error',error:'obsolete'})")
    expect(state).to_have_text('Živě')
    assert p.evaluate('attempts') == ['webgpu', 'webgpu']
    p.evaluate('fail()')
    expect(p.locator('#retryBackend')).to_be_visible()
    expect(state).to_have_text('Živě')
    expect(p.locator('#accelerator')).to_have_value('webgpu')
    assert p.evaluate('attempts') == ['webgpu', 'webgpu', 'wasm']
    p.locator('#benchmark').evaluate('d=>d.open=true')
    with p.expect_download() as save:
        p.click('#report')
    data = json.loads(save.value.path().read_text(encoding='utf-8'))
    assert data['acceleratorRetries'] == 1 and data['engine'] == 'CPU · RGB'
    assert data['p95Ms'] == data['medianMs'] == 12 and data['sourceCallbacks'] >= data['frames']
    assert 'ztrátu zařízení WebGPU' in data['retryReason']
    assert data['fallbackReason'] and 'private-driver-path' not in str(data)
    p.click('#retryBackend')
    expect(state).to_have_text('Živě')
    expect(p.locator('#backendStatus')).to_have_text('WebGPU')
    p.select_option('#accelerator', 'webnn')
    expect(state).to_have_text('Živě')
    p.evaluate('fail()')
    expect(state).to_have_text('Živě')
    expect(p.locator('#backendStatus')).to_contain_text('záloha WebGPU místo WebNN')
    expect(state).to_have_text('Živě')
    p.evaluate('fail()')
    expect(p.locator('#backendStatus')).to_contain_text('záloha CPU místo WebNN')
    expect(state).to_have_text('Živě')
    assert p.evaluate("attempts.slice(-3)") == ['webnn','webgpu','wasm']
    assert p.evaluate("calls===1 && videoTrack.readyState==='live' && videoTrack.getSettings().zoom===2")
    # A preference edit should not rewrite a live result's policy.
    p.locator('#hwManager').evaluate('d=>d.open=true')
    p.select_option('#nnFallback', 'cpu')
    with p.expect_download() as save:
        p.click('#report')
    result = json.loads(save.value.path().read_text(encoding='utf-8'))
    assert result['hardwarePolicy'] == {'gpu':True,'threads':1}
    assert result['webnnPage'] in ('available','absent','partial','denied')
    assert result['requestedBackend'] == 'webnn' and result['engine'] == 'CPU · RGB'
    assert 'WebNN' in result['fallbackReason'] and 'WebGPU' in result['fallbackReason']
    p.click('#retryBackend')
    expect(state).to_have_text('Živě')
    p.evaluate('fail()')
    expect(state).to_have_text('Živě')
    p.evaluate('fail()')
    expect(p.locator('#backendStatus')).to_contain_text('záloha CPU místo WebNN')
    expect(state).to_have_text('Živě')
    assert p.evaluate("attempts.slice(-3)") == ['webnn','webnn','wasm']
    with p.expect_download() as save:
        p.click('#report')
    assert json.loads(save.value.path().read_text(encoding='utf-8'))['hardwarePolicy'] == {'gpu':False,'threads':1}
    p.evaluate('window.delayInit=500')
    p.click('#retryBackend')
    p.click('#stopCam')
    p.evaluate("retired.emit({type:'ready',backend:'obsolete'})")
    expect(state).to_have_text('Ukázka')
    assert p.evaluate("calls===1 && videoTrack.readyState==='ended'")
    assert not errors, errors
    p.close()
    print('Slow frames, worker recovery, bounded fallback, retry and stop passed', flush=True)


def map_preview(browser, url, video):
    p = browser.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    try:
        p.goto(url+'kamera/?mode=zero')
        assert p.evaluate('''async()=>{
          const {liveMap}=await import('../assets/live/correction.js')
          const map=liveMap()
          const ctx=()=>new OffscreenCanvas(8,4).getContext('2d')
          const left=ctx(),right=ctx()
          const flat=v=>Uint8ClampedArray.from({length:8},(_,i)=>i%4===3?255:v)
          map.begin(flat(20),'A',0,50,2,1,8,4)
          map.finish(flat(60),2,1)
          const draw=g=>{g.fillStyle='rgb(24,24,24)';g.fillRect(0,0,8,4)}
          const red=g=>g.getImageData(7,3,1,1).data[0]
          map.render(8,4,'A',draw,left,right,100)
          if(red(left)!==24||red(right)!==44)return false
          map.render(8,4,'A',draw,left,right,451)
          return red(right)===24&&map.report().corrected===1
        }''')
        p.evaluate(video)
        p.route('**/camera-worker.js*', lambda r: r.fulfill(content_type='application/javascript', body="""
          let busy=false
          onmessage=({data})=>{
            if(data.type==='init'){
              postMessage({type:'verified',file:new Blob(['fixture'])})
              postMessage({type:'ready',backend:'CPU'})
              return
            }
            if(busy)throw Error('Concurrent inference')
            busy=true
            const {rgba,w,h,number}=data
            for(let i=0;i<rgba.length;i+=4)rgba[i]+=30
            setTimeout(()=>{
              busy=false
              postMessage({type:'frame',pixels:rgba,w,h,number,ms:170},[rgba.buffer])
            },170)
          }"""))
        p.select_option('#accelerator','wasm')
        p.select_option('#quality','128')
        p.locator('#nightTools').evaluate('(d)=>d.open=true')
        p.check('#liveMap')
        p.select_option('#nightRate','5')
        p.click('#start')
        expect(p.locator('#mapStats')).to_contain_text('stáří mapy',timeout=15000)
        p.wait_for_function("""()=>Number(document.querySelector('#rate').textContent.replace(',','.'))>0""")
        with p.expect_download() as save:
            p.locator('#report').evaluate('b=>b.click()')
        data=json.loads(save.value.path().read_text(encoding='utf-8'))
        stats=data['correction']
        assert stats['corrected']>0 and stats['canvasFps']>data['previewFps'],data
        p.uncheck('#liveMap')
        expect(p.locator('#mapStats')).to_be_hidden()
        p.click('#stopCam')
        assert not errors,errors
        print('Live camera map and slower inference',stats,data['previewFps'],flush=True)
    finally:
        p.close()


def startup_recovery(browser, url, video):
    """Cold worker, pending permission, late stream, missing labels and GPU probe."""
    p = browser.new_page(viewport={'width': 390, 'height': 820})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(url+'kamera/?mode=fast#benchmark')
    p.evaluate(video)
    p.select_option('#accelerator', 'wasm')
    p.evaluate("""() => {
      const Native=Worker, timer=setTimeout
      window.shortenWorker=true
      window.silent=2
      window.Worker=class {
        constructor(url, options){
          if(!String(url).includes('camera-worker')||!window.silent)return new Native(url, options)
          window.silent--
        }
        postMessage(){}
        terminate(){}
      }
      window.setTimeout=(fn,ms,...args)=>timer(fn,
        (ms===12000&&window.shortenWorker)||(ms===30000&&window.shorten)?120:ms,...args)
    }""")
    p.click('#benchStart')
    state = p.locator('#state')
    expect(state).to_have_attribute('data-state', 'error')
    assert p.evaluate('silent===0 && calls===0')
    p.evaluate('window.shortenWorker=false')
    p.click('#retryLive')
    expect(state).to_have_text('Test výkonu', timeout=15000)
    assert p.evaluate('calls===0')
    p.evaluate("""() => {
      const dev=navigator.mediaDevices, get=dev.getUserMedia
      window.shorten=true
      dev.getUserMedia=constraints=>new Promise(resolve=>{
        dev.getUserMedia=get
        window.late=async()=>{
          const stream=await get(constraints)
          window.oldTrack=stream.getVideoTracks()[0]
          resolve(stream)
        }
      })
      dev.enumerateDevices=()=>new Promise(()=>{})
    }""")
    p.click('#start')
    expect(state).to_have_attribute('data-state', 'error')
    expect(p.locator('#message')).to_contain_text('30 sekund')
    p.evaluate('window.shorten=false')
    p.click('#retryLive')
    expect(state).to_have_text('Živě', timeout=12000)
    p.evaluate('window.activeTrack=videoTrack; late()')
    assert p.evaluate("oldTrack.readyState==='ended' && activeTrack.readyState==='live'")
    p.click('#stopCam')
    assert p.evaluate("activeTrack.readyState==='ended'")
    p.evaluate("""() => {
      window.shorten=true
      Object.defineProperty(navigator,'gpu',{configurable:true,value:{
        requestAdapter:()=>new Promise(()=>{})
      }})
      document.querySelector('#precisionTest').click()
    }""")
    expect(p.locator('#precisionNote')).to_contain_text('30 sekund')
    expect(p.locator('#hardwareTest')).to_be_enabled()
    p.evaluate("""() => {
      window.shorten=false
      const btn=document.querySelector('#precisionTest')
      btn.click()
      btn.click()
    }""")
    expect(p.locator('#precisionNote')).to_contain_text('zastaveno')
    expect(p.locator('#hardwareTest')).to_be_enabled()
    assert not errors, errors
    p.close()
    p = browser.new_page()
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.add_init_script('''{
      const decode=HTMLImageElement.prototype.decode
      let first=true
      HTMLImageElement.prototype.decode=function(){
        if(this.id==='raw'&&first){first=false;return Promise.reject(Error('decode'))}
        if(this.id==='mirResult')return new Promise(()=>{})
        return decode.call(this)
      }
    }''')
    p.goto(url)
    expect(p.locator('#status')).to_contain_text('Ukázka se nenačetla', timeout=10000)
    p.click('#reset')
    p.wait_for_selector('#before[data-ready]', timeout=10000)
    assert not errors, errors
    p.close()
    print('Cold startup, late permission, stalled lens list and GPU probe recovery passed', flush=True)


def frame_recovery(browser, url, video):
    """Lose a callback, pause playback and then stop real delivery."""
    p = browser.new_page(viewport={'width': 390, 'height': 820})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(url+'kamera/?mode=fast')
    p.evaluate(video)
    p.select_option('#accelerator', 'wasm')
    p.click('#start')
    state = p.locator('#state')
    expect(state).to_have_text('Živě', timeout=15000)
    p.evaluate("""() => {
      const v=document.querySelector('#video'),request=v.requestVideoFrameCallback.bind(v)
      window.firstTrack=videoTrack
      window.dropped=0;window.registrations=0
      v.requestVideoFrameCallback=fn=>{
        v.requestVideoFrameCallback=next=>{window.registrations++;v.dataset.rearmed="yes";return request(next)}
        return request((...args)=>{
          window.dropped++
          window.lateFrame=()=>fn(...args)
        })
      }
    }""")
    expect(p.locator('#video')).to_have_attribute('data-rearmed','yes',timeout=6000)
    expect(state).to_have_text('Živě')
    assert p.evaluate('dropped===1')
    assert p.evaluate("()=>{const n=registrations;lateFrame();return registrations===n}")
    p.evaluate("document.querySelector('#video').pause()")
    expect(p.locator('#video')).to_have_js_property('paused', False, timeout=4500)
    expect(state).to_have_text('Živě')
    assert p.evaluate("calls===1 && firstTrack===videoTrack && videoTrack.readyState==='live'")
    p.locator('#benchmark').evaluate('d=>d.open=true')
    with p.expect_download() as save:
        p.click('#report')
    data = json.loads(save.value.path().read_text(encoding='utf-8'))
    assert data['sourceRetries'] >= data['sourceRecoveries'] >= 2, data
    p.evaluate('window.pauseSource=true')
    expect(state).to_have_attribute('data-state','missing')
    expect(state).to_have_attribute('data-state','error',timeout=8000)
    assert p.evaluate("calls===1 && firstTrack.readyState==='ended'")
    assert not errors, errors
    p.close()
    print('Lost frame callback, paused playback and real source outage passed', flush=True)


def prepared_camera(browser, url, video):
    p = browser.new_page()
    p.goto(url+'kamera/?mode=zero')
    p.evaluate(video)
    p.evaluate("""() => {
      window.starts=[]
      const Native=Worker
      window.Worker=class {
        constructor(url,options){
          if(!String(url).includes('camera-worker'))return new Native(url,options)
        }
        terminate(){}
        postMessage({type,options,rgba,w,h,number}){
          if(type==='init'){
            starts.push(options.half)
            this.onmessage({data:{type:'verified',file:new Blob(['fixture'])}})
            setTimeout(()=>this.onmessage({data:{type:'ready',backend:'WebGPU',support:{precision:{mode:'mixed'}}}}),5)
          }else setTimeout(()=>this.onmessage({data:{type:'frame',pixels:rgba,w,h,number,ms:12}}),12)
        }
      }
    }""")
    p.select_option('#accelerator','webgpu')
    p.check('#halfGpu')
    p.click('#prepareGpu')
    expect(p.locator('#state')).to_have_text('Příprava dokončena')
    assert p.evaluate('[calls,starts]') == [0,[True]]
    p.click('#start')
    expect(p.locator('#state')).to_have_text('Živě')
    assert p.evaluate('[calls,starts]') == [1,[True]]
    p.click('#stopCam')
    p.click('#start')
    expect(p.locator('#state')).to_have_text('Živě')
    assert p.evaluate('[calls,starts]') == [2,[True,False]]
    p.close()
    print('GPU preparation isolated, worker reused, ordinary start skips probes',flush=True)


def interrupted_play(browser, url, video):
    """Stop while play() is pending, then deliver obsolete completions."""
    p = browser.new_page()
    try:
        p.goto(url+'kamera/?mode=fast')
        p.evaluate(video)
        p.select_option('#accelerator','wasm')
        p.evaluate("""()=>{
          navigator.mediaDevices.enumerateDevices=async()=>[]
          window.pending=[]
          const play=HTMLMediaElement.prototype.play
          HTMLMediaElement.prototype.play=function(){
            if(pending.length>=3)return play.call(this)
            window.pendingVideo=this
            return new Promise(r=>pending.push(r))
          }
        }""")
        for i in range(3):
            p.click('#start')
            p.wait_for_function('n=>pending.length===n',arg=i+1,timeout=10000)
            p.click('#stopCam')
            assert p.evaluate("""()=>videoTrack.readyState==='ended'&&!videoTrack.onended&&
                !videoTrack.onmute&&!videoTrack.onunmute&&!pendingVideo.srcObject""")
        p.click('#start')
        expect(p.locator('#state')).to_have_text('Živě',timeout=12000)
        p.evaluate("pending.forEach(done=>done())")
        assert p.evaluate("videoTrack.readyState==='live'&&pendingVideo.srcObject.getVideoTracks()[0]===videoTrack")
        p.click('#stopCam')
        assert p.evaluate("videoTrack.readyState==='ended'&&!videoTrack.onended&&!pendingVideo.srcObject")
    finally:
        p.close()
