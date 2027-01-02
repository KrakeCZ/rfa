"""Synthetic Bayer DNG, RGBE and a real ZIP download. No trained weights."""
import struct
import zipfile
from playwright.sync_api import expect


def dng(exposure=None,level=None,iso=100):
    def pack(fmt, *args):
        return struct.pack('<'+fmt, *args)
    entries = [
        (256,4,[128]), (257,4,[96]), (258,3,[16]), (259,3,[1]), (262,3,[32803]),
        (273,4,[1024]), (277,3,[1]), (278,4,[96]), (279,4,[128*96*2]),
        (33421,3,[2,2]), (33422,1,[0,1,1,2]), (50706,1,[1,4,0,0]),
        (50707,1,[1,1,0,0]), (50708,2,b'Test camera\0'), (50714,3,[64]),
        (50717,4,[4095]), (50721,10,[v for i in range(9) for v in (int(i%4==0),1)]),
        (50728,5,[1,1]*3), (50778,3,[21])]
    if exposure is not None:
        entries.extend([(33434,5,[1,exposure]),(34855,3,[iso])])
        entries.sort()
    buf = bytearray(b'II'+pack('HIH',42,8,len(entries)))
    extra = bytearray()
    for tag,kind,values in entries:
        data = pack({1:'B',2:'B',3:'H',4:'I',5:'I',10:'i'}[kind]*len(values), *values)
        buf.extend(pack('HHI',tag,kind,len(values)//(2 if kind in (5,10) else 1)))
        if len(data)>4:
            buf.extend(pack('I',14+12*len(entries)+len(extra)))
            extra.extend(data)
        else:
            buf.extend(data.ljust(4,b'\0'))
    return bytes((buf+bytes(4)+extra).ljust(1024,b'\0'))+pack('128H',*[100+24*i if level is None else level for i in range(128)])*96


def adapter_picker(browser,url):
    """Use a synthetic digest in an isolated tab. Never load a model runtime."""
    import hashlib, json
    p=browser.new_page(viewport={'width':360,'height':800})
    size=10*1024*1024
    digest=hashlib.sha256(bytes(size)).hexdigest()
    weights={digest:dict(name='outdoor',family='fastllve',size=size)}
    p.route('**/fastllve-recipe.js',lambda route:route.fulfill(
        content_type='text/javascript',body='export const weights='+json.dumps(weights)))
    p.goto(url)
    p.wait_for_selector('#before[data-ready]')
    p.click('#custom')
    assert p.locator('#localModel').evaluate('e=>e.multiple && !e.accept')
    def choose(last):
        p.evaluate("""async ([size,last])=>{
          const input=document.querySelector('#localModel')
          const bytes=new Uint8Array(size)
          bytes[size-1]=last
          const transfer=new DataTransfer()
          transfer.items.add(new File([bytes],'renamed (2).pth'))
          input.files=transfer.files
          await input.onchange({target:input})
        }""",[size,last])
    choose(1)
    expect(p.locator('#status')).to_contain_text('Neznámý otisk')
    assert not p.locator('#ports').evaluate('e=>e.open')
    choose(0)
    expect(p.locator('#sequenceMode')).to_have_value('fastllve')
    expect(p.locator('#families option:checked')).to_contain_text('Outdoor')
    assert p.locator('#portModel').evaluate('e=>e.files[0].name')=='renamed (2).pth'
    p.set_input_files('#localModel',dict(name='broken.ckpt',mimeType='application/octet-stream',buffer=b'bad'))
    expect(p.locator('#status')).to_contain_text('TAESD3')
    assert p.locator('#portModel').evaluate('e=>e.files[0].name')=='renamed (2).pth'
    p.close()
    print('Automatic adapter, variant, damaged weights and retained selection passed',flush=True)


def jpegxl_bayer(p):
    # imagecodecs.jpegxl_encode, lossless 12-bit 128 x 96 ramp in one
    # padded tile. The physical image excludes two columns and two rows.
    tile = bytes.fromhex("ff0ad76050dc08080001009c014b3841f5423f7c7095187c9f84849280881125e2c6a0dd80c0922f008000004d471a1200000000000000000000000000000000000000000000000000000000000000d863638df1d2c2ddeff2081225ebb3fd4b987f4b676af96e051ff2005e0f1303300f86060d")
    buf = bytearray(dng(25)[:1024])
    fields = {256:(256,126), 257:(257,94), 258:(258,12), 259:(259,52546),
              273:(324,1024), 278:(323,96), 279:(325,len(tile)), 50778:(322,128)}
    for offset in range(10,10+12*struct.unpack_from('<H',buf,8)[0],12):
        tag = struct.unpack_from('<H',buf,offset)[0]
        if tag in fields:
            key,value = fields[tag]
            struct.pack_into('<H',buf,offset,key)
            struct.pack_into('<I',buf,offset+8,value)
    result = p.evaluate("""async bytes=>{
      const {readBayer,calibrateCFA}=await import('./assets/lab/cfa.js')
      const {decodeLossless:decode}=await import('./assets/lab/lossless.js')
      const {inspectDng}=await import('./assets/lab/dng-check.js')
      const data=Uint8Array.from(bytes)
      const report=await inspectDng([new File([data],'tile.dng')])
      const raw=await readBayer(data.buffer,'tile',{decode})
      for(let y=0;y<94;y++)for(let x=0;x<126;x++)
        if(raw.at(x,y)!==100+24*x)throw Error('JPEG XL sample mismatch')
      const calibrated=calibrateCFA(raw,{},false)
      return [report[0].includes('JPEG XL'),calibrated.at(0),calibrated.at(62)]
    }""",list(buf+tile))
    assert result==[True,48,3024],result
    print('JPEG XL Bayer padded tile, exact samples and calibration passed')


def batch_test(browser,url,graph):
    adapter_picker(browser,url)
    p=browser.new_page(viewport={'width':360,'height':800})
    p.goto(url)
    p.wait_for_selector('#before[data-ready]')
    def file(name,buf):
        return dict(name=name,mimeType='application/octet-stream',buffer=buf)
    jpegxl_bayer(p)
    p.click('#modely summary')
    sample=[file('one.tflite',graph),file('copy.tflite',graph),file('bad.onnx',b'bad')]
    p.set_input_files('#modelFiles',[file('model.ckpt (1).data-00000-of-00001',b'bad')])
    expect(p.locator('#modelReview')).to_contain_text('model.ckpt (1).data-00000-of-00001')
    expect(p.locator('#modelReview input')).to_have_count(0)
    p.set_input_files('#modelFiles',sample)
    expect(p.locator('#modelReview input')).to_have_count(1)
    expect(p.locator('#modelReview')).to_contain_text('Duplicita')
    expect(p.locator('#modelReview')).to_contain_text('Nerozpoznáno')
    p.click('#modelCancel')
    p.set_input_files('#modelFiles',sample)
    expect(p.locator('#modelReview input')).to_have_count(1)
    p.click('#modelSave')
    expect(p.locator('#modelStatus')).to_contain_text('Uloženo 1 z 1')
    p.set_input_files('#modelFiles',sample)
    expect(p.locator('#modelStatus')).to_contain_text('Žádný nový')
    p.click('[data-adapter="realbasicvsr"]')
    expect(p.locator('#sequenceOutput')).to_have_value('video')
    expect(p.locator('#windowFrames')).to_be_hidden()
    p.select_option('#sequenceMode','')
    p.click('#ports > summary')
    p.click('#modely summary')
    p.click('#custom')
    p.click('#families summary')
    assert p.locator('#families option').count()==25
    assert not p.locator('#researchModels, #modely ul').count()
    for row in p.locator('#modely tr[data-format]').all():
        name=row.locator('th').text_content()
        p.select_option('#families select',label=name+' · '+row.get_attribute('data-format'))
        expect(p.locator('#families a.support')).to_have_attribute('href',row.locator('td:last-child a').first.get_attribute('href'))
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    p.select_option('#families select',label='FastLLVE · Indoor · PTH')
    p.click('#families a[href="#ports"]')
    expect(p.locator('#sequenceMode')).to_have_value('fastllve')
    p.select_option('#sequenceMode','')
    p.click('#ports > summary')
    p.select_option('#families select',label='SCI · medium · PT')
    expect(p.locator('#families a')).to_have_attribute('href', 'https://raw.githubusercontent.com/vis-opt-group/SCI/f6f88fd73cd614dbeee17d61a0dbde3678b7e183/CVPR/weights/medium.pt')
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    p.click('#families summary')
    p.set_input_files('#localModel',file('sqrt.tflite',graph))
    expect(p.locator('#chosen')).to_contain_text('sqrt')
    p.click('#develop summary')
    p.check('#rawRoll')
    raw=file('vzorek.dng',dng())
    p.set_input_files('#negative',raw)
    p.click('#developOne')
    expect(p.locator('#labStatus')).to_contain_text('Vyvoláno',timeout=20000)
    p.click('#whole')
    expect(p.locator('#labStatus')).to_contain_text('Hotovo',timeout=30000)
    expect(p.locator('#labDownload')).to_contain_text('128 × 96')
    p.click('#batch summary')
    hdr=file('vzorek.hdr', b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 64 +X 96\n'+
             bytes([2,2,0,96,224,64,224,96,224,128,224,129])*64)
    p.set_input_files('#photos',[raw,file('bad.hdr',b'invalid'),hdr,hdr])
    p.click('#runBatch')
    expect(p.locator('#labStatus')).to_contain_text('Hotovo · 3 / 4',timeout=45000)
    expect(p.locator('#batchList')).to_contain_text('přeskočeno')
    with p.expect_download() as save:
        p.click('#labDownload')
    with zipfile.ZipFile(save.value.path()) as z:
        assert z.testzip() is None
        assert z.namelist()==['001-vzorek.png','003-vzorek.png','004-vzorek.png']
        assert [struct.unpack('>II',z.read(n)[16:24]) for n in z.namelist()]==[(128,96),(96,64),(96,64)]
    result=p.evaluate("""async()=>{
      const {batch}=await import('./assets/lab/batch.js')
      const chunks=[]
      const directory={getFileHandle:async()=>({createWritable:async()=>({
        write:async chunk=>chunks.push(chunk),close:async()=>chunks.push('done')
      })})}
      const c={w:128,h:128,scale:1,tuning:{strength:100}}
      const engine={process:async(pixels,w,h)=>({pixels,w,h})}
      const png=await new Promise(r=>document.createElement('canvas').toBlob(r))
      const {ok,parts}=await batch([new File([png],'test.png')],0,c,engine,
        new AbortController().signal,()=>{},document.createElement('ol'),false,{directory,wait:()=>{}})
      return [ok,parts.length,new Uint8Array(chunks[0].buffer||chunks[0])[2],chunks.at(-1)]
    }""")
    assert result==[1,0,43,'done'],result
    p.click('#sky summary')
    p.click('#linearRaw')
    expect(p.locator('#labStatus')).to_contain_text('RGB16',timeout=20000)
    with p.expect_download() as save:
        p.click('#labDownload')
    tif=file('linear.tiff',save.value.path().read_bytes())
    def bitmap(kind,width=300,height=150):
        import base64
        uri=p.evaluate("""([kind,width,height])=>{
          const c=document.createElement('canvas'),g=c.getContext('2d')
          c.width=width;c.height=height
          g.fillStyle='#8090ff';g.fillRect(0,0,c.width,c.height)
          return c.toDataURL('image/'+kind)
        }""",[kind,width,height])
        return file('test.'+kind,base64.b64decode(uri.split(',')[1]))
    from photo_import import HEIC
    mixed=[file('phone.jpg',HEIC),bitmap('jpeg',96,64),bitmap('png',96,64)]
    p.set_input_files('#fits',mixed+[bitmap('png',98,64)])
    p.click('#stack')
    expect(p.locator('#labStatus')).to_contain_text('Snímek 4 · 98 × 64 px',timeout=30000)
    expect(p.locator('#labStatus')).to_contain_text('96 × 64 px')
    for color in [False,True]:
        p.set_checked('#rgbFits',color)
        p.set_input_files('#fits',mixed)
        p.click('#stack')
        expect(p.locator('#labStatus')).to_contain_text('počet expozic 3 / 3',timeout=30000)
        with p.expect_download() as save:
            p.click('#labDownload')
        data=save.value.path().read_bytes()
        assert b"'MIXED'" in data[:2880] and (b'CTYPE3' in data[:2880])==color
        value=struct.unpack_from('>d',data,2880)[0]
        assert (.44<value<.51 if color else .24<value<.33),value
    p.uncheck('#rgbFits')
    # Full size preserves odd edges, row order and values across strip boundaries.
    def original(inputs,color=False):
        p.set_checked('#rgbFits',color)
        p.set_input_files('#fits',inputs)
        p.click('#fullFits')
        expect(p.locator('#labStatus')).to_contain_text('Plné rozlišení',timeout=30000)
        with p.expect_download() as save:
            p.click('#labDownload')
        data=save.value.path().read_bytes()
        assert len(data)%2880==0
        cards={data[k:k+8].strip():data[k+10:k+30].strip() for k in range(0,2880,80)}
        assert int(cards[b'NCOMBINE'])==len(inputs) and cards[b'BINNING']==b'1'
        assert int(cards[b'BITPIX'])==(-32 if len(inputs)==1 else -64)
        assert int(cards[b'NAXIS'])==(3 if color else 2)
        return data
    for photo in [raw,tif,hdr,bitmap('png'),bitmap('jpeg'),mixed[0]]:
        single=original([photo],True)
        avg=original([photo,photo],True)
        assert struct.unpack_from('>f',single,2880)==struct.unpack_from('>d',avg,2880)
        if photo==raw:
            full_raw=single[2880:]
        if photo==tif:
            assert full_raw==single[2880:]
    combined=original(mixed)
    assert b"'MIXED'" in combined[:2880] and .24<struct.unpack_from('>d',combined,2880)[0]<.33
    p.check('#alignFits')
    p.click('#fullFits')
    expect(p.locator('#labStatus')).to_contain_text('zarovnání')
    # Four stars, a detector offset and partial coverage at the edge.
    def sky(name,shift=0,base=12,stars=True):
        keys=dict(SIMPLE='T',BITPIX=16,NAXIS=2,NAXIS1=64,NAXIS2=64,EXPTIME=10)
        head=''.join(f'{k:<8}= {v:>20}'.ljust(80) for k,v in keys.items())+'END'
        pixels=[base]*4096
        if stars:
            for x,y,v in [(12,11,330),(38,16,230),(43,37,120),(16,49,80)]:
                pixels[(y+shift)*64+x+shift]+=v
        return file(name+'.fits',head.ljust(2880).encode()+struct.pack('>4096h',*pixels)+bytes(448))
    for role,base in [('bias',1),('dark',2),('flat',11)]:
        p.set_input_files('#'+role+'Fits',sky(role,base=base,stars=False))
    p.set_input_files('#fits',[sky('first'),sky('second',2)])
    p.click('#fullFits')
    expect(p.locator('#labStatus')).to_contain_text('Plné rozlišení')
    expect(p.locator('#astroLog')).to_contain_text('2.00 / 2.00')
    with p.expect_download() as save:
        p.click('#labDownload')
    aligned=save.value.path().read_bytes()
    assert b'ALIGNED' in aligned[:2880] and b'FLATCOR' in aligned[:2880]
    assert struct.unpack_from('>d',aligned,2880+8*(11*64+12))[0]==340
    assert struct.unpack_from('>d',aligned,2880+8*4095)[0]==10
    for role in ['bias','dark','flat']:
        p.set_input_files('#'+role+'Fits',[])
    print('Full calibration, star registration and valid border samples passed',flush=True)
    p.uncheck('#alignFits')
    p.set_input_files('#fits',[bitmap('png',96,64),bitmap('jpeg',98,64)])
    p.click('#fullFits')
    expect(p.locator('#labStatus')).to_contain_text('98 × 64')
    print('Full-resolution FITS mono, RGB, RAW, TIFF, HDR, HEIC and mixed mean passed',flush=True)
    for image in [raw,tif,hdr,bitmap('png'),bitmap('jpeg')]:
        p.set_input_files('#fits',[image,image])
        p.click('#stack')
        expect(p.locator('#labStatus')).to_contain_text('počet expozic 2 / 2',timeout=30000)
        with p.expect_download() as save:
            p.click('#labDownload')
        fits=save.value.path().read_bytes()
        assert fits.startswith(b'SIMPLE') and b'SRCFMT' in fits[:2880]
        print('Astro stack',image['name'],len(fits),flush=True)
    p.check('#rgbFits')
    for photo in [raw,tif,hdr,bitmap('png'),bitmap('jpeg')]:
        p.set_input_files('#fits',[photo,photo])
        p.click('#stack')
        expect(p.locator('#labStatus')).to_contain_text('počet expozic 2 / 2',timeout=30000)
        with p.expect_download() as save:
            p.click('#labDownload')
        fits=save.value.path().read_bytes()
        header={fits[k:k+8].strip():fits[k+10:k+30].strip() for k in range(0,2880,80)}
        assert header[b'NAXIS']==header[b'NAXIS3']==b'3'
        assert header[b'BITPIX']==b'-64' and header[b'NCOMBINE']==b'2'
        plane=int(header[b'NAXIS1'])*int(header[b'NAXIS2'])*8
        channels=[struct.unpack_from('>d',fits,2880+i*plane)[0] for i in range(3)]
        if photo['name'].endswith('png'):
            assert abs(channels[0]-.21586)<.0001 and .27<channels[1]<.29 and channels[2]==1
        if photo==raw:
            dng_rgb=fits[2880:]
        if photo==tif:
            assert dng_rgb==fits[2880:]
        print('RGB FITS',photo['name'],channels,flush=True)
    # Reopen the exported RGB image without selecting any photo mode.
    p.uncheck('#rgbFits')
    p.set_input_files('#fits',file('roundtrip.fits',fits))
    p.click('#stack')
    expect(p.locator('#astroLog')).to_contain_text('RGB FITS')
    with p.expect_download() as saved:
        p.click('#labDownload')
    assert saved.value.path().read_bytes()[2880:]==fits[2880:]
    p.check('#rgbFits')
    p.check('#sigmaFits')
    p.set_input_files('#fits',[bitmap('png') for _ in range(5)])
    p.click('#stack')
    expect(p.locator('#labStatus')).to_contain_text('počet expozic 5 / 5',timeout=30000)
    with p.expect_download() as save:
        p.click('#labDownload')
    clipped=save.value.path().read_bytes()
    assert b'SIGMA' in clipped[:2880] and abs(struct.unpack_from('>d',clipped,2880)[0]-.21586)<.0001
    p.uncheck('#sigmaFits')
    p.check('#cfaFits')
    p.set_input_files('#fits',file('light.dng',dng(10,1000)))
    for role,level in [('bias',60),('flat',650),('dark',100)]:
        p.set_input_files('#'+role+'Fits',file(role+'.dng',dng(10,level)))
    p.click('#stack')
    expect(p.locator('#labStatus')).to_contain_text('počet expozic 1 / 1')
    with p.expect_download() as save:
        p.click('#labDownload')
    body=save.value.path().read_bytes()[2880:]
    assert set(struct.unpack_from('>9216d',body))=={900.0}
    p.click('#astroCheck')
    expect(p.locator('#astroReport')).to_contain_text('Astro Bayer · vstup vyhovuje')
    # Independent imagecodecs.ljpeg_encode fixture, constant 1000, 128 x 96.
    jpeg=bytes.fromhex('ffd8ffc400150001010000000000000000000000000000000fffc3000b100060008001001100ffda000801000006000081f380')+bytes(1535)+b'\xff\xd9'
    header=bytearray(dng(10,1000)[:1024])
    for pos in range(10,10+12*struct.unpack_from('<H',header,8)[0],12):
        tag=struct.unpack_from('<H',header,pos)[0]
        if tag==259:struct.pack_into('<H',header,pos+8,7)
        if tag==279:struct.pack_into('<I',header,pos+8,len(jpeg))
    p.set_input_files('#fits',file('sample.dng',bytes(header)+jpeg))
    p.select_option('#cfaBin','4')
    p.click('#astroCheck')
    expect(p.locator('#astroReport')).to_contain_text('JPEG SOF3')
    expect(p.locator('#astroReport')).to_contain_text('32 × 24 px RGB')
    p.click('#stack')
    expect(p.locator('#labStatus')).to_contain_text('počet expozic 1 / 1')
    with p.expect_download() as save:
        p.click('#labDownload')
    exported=save.value.path().read_bytes()
    assert b'BINNING =                    4' in exported[:2880]
    assert set(struct.unpack_from('>2304d',exported,2880))=={900.0}
    p.select_option('#cfaBin','8')
    p.click('#stack')
    expect(p.locator('#labStatus')).to_contain_text('počet expozic 1 / 1')
    with p.expect_download() as save:
        p.click('#labDownload')
    small=save.value.path().read_bytes()
    assert b'BINNING =                    8' in small[:2880]
    assert set(struct.unpack_from('>576d',small,2880))=={900.0}
    p.uncheck('#rgbFits')
    p.click('#fullFits')
    expect(p.locator('#labStatus')).to_contain_text('Bayer GBRG')
    with p.expect_download() as save:
        p.click('#labDownload')
    mosaic=save.value.path().read_bytes()
    assert b"BAYERPAT= 'GBRG'" in mosaic[:2880]
    assert set(struct.unpack_from('>12288f',mosaic,2880))=={900.0}
    p.set_input_files('#fits',[file('a.dng',bytes(header)+jpeg),file('b.dng',dng(10,1400))])
    p.click('#fullFits')
    expect(p.locator('#labStatus')).to_contain_text('Potvrď')
    p.check('#fixedBayer')
    p.click('#fullFits')
    expect(p.locator('#labStatus')).to_contain_text('2 sn.')
    with p.expect_download() as save:
        p.click('#labDownload')
    stack=save.value.path().read_bytes()
    assert b'NCOMBINE=                    2' in stack[:2880]
    assert set(struct.unpack_from('>12288f',stack,2880))=={1100.0}
    expect(p.locator('#exportMetrics')).to_contain_text('Bayer FITS')
    p.click('#exportSummary summary')
    with p.expect_download() as save:
        p.click('#saveExportReport')
    import json
    summary=json.loads(save.value.path().read_bytes())
    assert summary['used']==2 and summary['outputBytes']==len(stack) and summary['channels']==1
    assert summary['elapsedMs']>=0 and '.dng' not in str(summary)
    p.click('#exportSummary summary')
    p.set_input_files('#fits',file('sample.dng',bytes(header)+jpeg))
    assert not p.is_checked('#fixedBayer')
    p.check('#rgbFits')
    p.select_option('#cfaBin','2')
    p.set_input_files('#darkFits',file('dark.dng',dng(20,100)))
    expect(p.locator('#astroReport')).to_be_empty()
    p.click('#astroCheck')
    expect(p.locator('#astroReport')).to_contain_text('Dark vyžaduje')
    p.click('#stack')
    expect(p.locator('#labStatus')).to_contain_text('EXPTIME')
    p.set_input_files('#darkFits',file('dark.dng',dng(10,100,200)))
    p.click('#stack')
    expect(p.locator('#labStatus')).to_contain_text('ISO')
    print('Bayer DNG calibration and rejection passed',flush=True)
    import base64,io
    archives=p.evaluate("""async()=>{
      const {splitZip}=await import('./assets/lab/batch.js')
      const zip=splitZip(160)
      for(let i=0;i<5;i++)await zip.add('snímek'+i+'.png',new Blob(['abc']),new AbortController().signal)
      return Promise.all(zip.finish().map(async part=>btoa(String.fromCharCode(...new Uint8Array(await part.arrayBuffer())))))
    }""")
    assert len(archives)==5
    for i,archive in enumerate(archives):
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(archive))) as z:
            assert z.testzip() is None and z.read(f'snímek{i}.png')==b'abc'
    print('Split ZIPs verified',flush=True)
    p.click('#modely summary')
    for family in ['fastllve','brve','sid']:
        p.click(f'[data-adapter="{family}"]')
        expect(p.locator('#portLibrary')).to_be_visible()
        assert p.is_checked('#sidMode')==(family=='sid')
        assert p.input_value('#sequenceMode')==('' if family=='sid' else family)
    p.select_option('#sequenceMode','fastllve')
    p.select_option('#sequenceOutput','video')
    expect(p.locator('#windowFrames')).to_be_visible()
    expect(p.locator('#portGPU')).to_be_visible()
    expect(p.locator('#portColor')).to_be_hidden()
    assert not p.locator('#portFiles').evaluate('(e)=>e.multiple')
    p.select_option('#sequenceMode','brve')
    expect(p.locator('#sequenceOutput')).to_have_value('frame')
    expect(p.locator('#jpegHelp')).to_be_visible()
    p.set_input_files('#portFiles',file('one.JPG',b'bad'))
    expect(p.locator('#portColor')).to_be_hidden()
    assert p.evaluate("""async()=>{
      const {packJpeg}=await import('./assets/rt/brve-jpeg.js')
      const canvas=document.createElement('canvas')
      canvas.width=17
      canvas.height=13
      const ctx=canvas.getContext('2d')
      async function photo(name,v){
        ctx.fillStyle='rgb('+v+',0,0)'
        ctx.fillRect(0,0,17,13)
        return new File([await new Promise(r=>canvas.toBlob(r,'image/jpeg'))],name)
      }
      const one=await photo('1.JPG',0)
      const single=await packJpeg([one])
      const photos=[await photo('10.jpeg',255),one,await photo('2.jpg',128)]
      const triple=await packJpeg(photos)
      const {negatives,windows}=await import('./assets/rt/sequence-video.js')
      const series=[]
      for await(const group of windows(negatives(photos,25),3)){
        const {raw,timestamp,duration}=group[1]
        if(raw.w!==20||raw.h!==16||timestamp!==series.length/25||duration!==1/25)return false
        series.push(raw.at(0,0))
      }
      if(series.length!==3||!series.every((v,i)=>v===triple.sensors[i].at(0,0)))return false
      const [a,b,c]=triple.sensors.map(s=>s.at(0,0))
      return single.shape.join()==='1,3,7,9,4'&&single.sensors.length===3&&
        single.sensors.every(s=>s===single.sensors[0])&&a<b&&b<c
    }""")
    p.select_option('#sequenceOutput','video')
    expect(p.locator('#rawFps')).to_be_visible()
    p.click('#sequenceRaw summary')
    p.select_option('#clipFrames','50')
    p.fill('#rawFps','60')
    p.click('#probeClip')
    expect(p.locator('#labStatus')).to_contain_text('původní váhy BRVE')
    expect(p.locator('#rawFps')).to_have_value('60')
    expect(p.locator('#clipFrames')).to_have_value('50')
    p.click('#sequenceRaw summary')
    p.check('#portGPU')
    expect(p.locator('#portDecoder')).to_be_visible()
    expect(p.locator('#portVerify')).to_be_visible()
    p.select_option('#portDecoder','fusion')
    expect(p.locator('#portVerify')).to_be_hidden()
    p.set_input_files('#portModel',file('dummy.pth',b'test'))
    p.click('#runPorts')
    expect(p.locator('#labStatus')).to_contain_text('Nejdřív spusť')
    p.select_option('#portDecoder','local')
    expect(p.locator('#portVerify')).to_be_hidden()
    p.click('#runPorts')
    expect(p.locator('#labStatus')).to_contain_text('pouze pro diagnostiku')
    p.select_option('#portDecoder','independent')
    expect(p.locator('#portVerify')).to_be_hidden()
    p.set_input_files('#portModel',file('dummy.pth',b'test'))
    p.click('#runPorts')
    expect(p.locator('#labStatus')).to_contain_text('pouze pro diagnostiku')
    p.set_input_files('#portModel',[])
    p.select_option('#portDecoder','full')
    expect(p.locator('#portVerify')).to_be_hidden()
    p.select_option('#portDecoder','deep')
    expect(p.locator('#portVerify')).to_be_hidden()
    p.select_option('#portDecoder','base')
    p.uncheck('#portGPU')
    expect(p.locator('#portDecoder')).to_be_hidden()
    expect(p.locator('#portVerify')).to_be_hidden()
    expect(p.locator('#portColor')).to_be_visible()
    assert p.locator('#portFiles').evaluate('(e)=>e.multiple')
    p.set_input_files('#portFiles',[file('1.dng',dng(10,200)),file('2.dng',dng(10,300,200))])
    error=p.evaluate('''async () => {
        const {negatives}=await import('./assets/rt/sequence-video.js')
        try { for await(const f of negatives([...document.querySelector('#portFiles').files],25)){} }
        catch(e){ return e.message }
    }''')
    assert 'ISO' in error,error
    color=p.evaluate('''async () => {
        const {negatives}=await import('./assets/rt/sequence-video.js')
        const {displayMatrix,colorPreview}=await import('./assets/rt/dng-color.js')
        const {value}=await negatives([document.querySelector('#portFiles').files[0]],25).next()
        return [...colorPreview([1,1,1,1],displayMatrix(value.raw.colorProfile()))]
    }''')
    assert all(abs(v-1)<1e-5 for v in color),color
    p.click('[data-adapter="sid"]')
    expect(p.locator('#sequenceOutput')).to_be_hidden()
    p.click('#portLibrary summary')
    p.set_input_files('#portModel',file('wrong.pth',b'invalid'))
    p.click('#portLibrary button:has-text("Uložit model")')
    expect(p.locator('#portLibrary small')).to_contain_text('SHA-256')
    p.set_input_files('#portModel',[])
    p.click('#portLibrary summary')
    p.fill('#sidRatio','2')
    p.set_input_files('#portFiles',file('compressed.dng',bytes(header)+jpeg))
    p.click('#portsCheck')
    expect(p.locator('#portsReport')).to_contain_text('SID Sony s původními vahami · vstup vyhovuje')
    expect(p.locator('#portsReport')).to_contain_text('vlastní ONNX vyžaduje nekomprimovaný Bayer')
    p.click('#runPorts')
    expect(p.locator('#labStatus')).to_contain_text('vstup SID')
    with p.expect_download() as save:
        p.click('#portResults a')
    compressed=save.value.path().read_bytes()
    result=p.evaluate("""async()=>{
      const f=document.querySelector('#portFiles').files[0]
      const {packSequence}=await import('./assets/rt/sequences.js')
      const {negatives}=await import('./assets/rt/sequence-video.js')
      const {displayMatrix}=await import('./assets/rt/dng-color.js')
      const series=[1,2,3].map(n=>new File([f],n+'.dng'))
      const {sensors}=await packSequence('brve',series,true,true,true)
      const first=(await negatives(series,25).next()).value.raw
      return [sensors[1].at(127,95),first.at(1,1),displayMatrix(sensors[1].colorProfile()).length,displayMatrix(first.colorProfile()).length]
    }""")
    assert result==[1000,1000,9,9],result
    p.set_input_files('#portFiles',file('sid.dng',dng(10,1000)))
    p.click('#portsCheck')
    expect(p.locator('#portsReport')).to_contain_text('SID pro vlastní ONNX · vstup vyhovuje')
    p.click('#runPorts')
    expect(p.locator('#labStatus')).to_contain_text('vstup SID')
    with p.expect_download() as save:
        p.click('#portResults a')
    assert compressed==save.value.path().read_bytes()
    expect(p.locator('#exportMetrics')).to_contain_text('Blob')
    if p.locator('#floatDisk').is_visible():
        p.check('#floatDisk')
        p.click('#runPorts')
        expect(p.locator('#portResults')).to_contain_text('Dočasný soubor')
        expect(p.locator('#exportMetrics')).to_contain_text('OPFS')
        with p.expect_download() as save:
            p.click('#portResults a')
        assert compressed==save.value.path().read_bytes()
        p.uncheck('#floatDisk')
    values=struct.unpack('<12288f',compressed)
    assert max(abs(v-2*(1000-64)/(4095-64)) for v in values)<1e-6
    # Opset 17 Gather(R,G1,B) + nearest 2x, no learned parameters.
    import hashlib,json
    graph=base64.b64decode('CAk6kgIKIgoBeAoDaWR4EgNyZ2IiBkdhdGhlcioLCgRheGlzGAOgAQIKeAoDcmdiCgAKBXNjYWxlEgF5IgZSZXNpemUqLwoeY29vcmRpbmF0ZV90cmFuc2Zvcm1hdGlvbl9tb2RlIgphc3ltbWV0cmljoAEDKhIKBG1vZGUiB25lYXJlc3SgAQMqGAoMbmVhcmVzdF9tb2RlIgVmbG9vcqABAxIIc2lkLXRlc3QqDggDEAc6AwABAkIDaWR4Kh0IBBABIhAAAIA/AAAAQAAAAEAAAIA/QgVzY2FsZVobCgF4EhYKFAgBEhAKAggBCgIIMAoCCEAKAggEYhwKAXkSFwoVCAESEQoCCAEKAghgCgMIgAEKAggDQgQKABAR')
    profile={'version':1,'sha256':hashlib.sha256(graph).hexdigest(),
             'inputs':[dict(name='x',file='sid.f32',shape=[1,48,64,4])],
             'outputs':[dict(name='y',shape=[1,96,128,3])]}
    p.set_input_files('#portModel',file('sid.onnx',graph))
    p.set_input_files('#portManifest',file('sid.json',json.dumps(profile).encode()))
    p.click('#runPorts')
    expect(p.locator('#labStatus')).to_contain_text('ONNX CPU',timeout=30000)
    with p.expect_download() as save:
        p.click('#portResults a[download$=".f32"]')
    rgb=struct.unpack('<36864f',save.value.path().read_bytes())
    assert max(abs(v-values[0]) for v in rgb)<1e-6
    p.set_input_files('#portModel',[])
    p.set_input_files('#portManifest',[])
    # Opset 17 controls, no trained weights. Select frame 1 for both RGB
    # sequences. BRVE also selects RGB and resizes, GLOW-FM is identity.
    probes = {'brve': 'CAk6jAIKJgoBeAoFaW5kZXgSBWZyYW1lIgZHYXRoZXIqCwoEYXhpcxgBoAECCigKBWZyYW1lCgNyZ2ISBXNtYWxsIgZHYXRoZXIqCwoEYXhpcxgDoAECCi8KBXNtYWxsCgAKBXNjYWxlEgF5IgZSZXNpemUqEgoEbW9kZSIHbmVhcmVzdKABAxIFcHJvYmUqDBAHOgEBQgVpbmRleCoOCAMQBzoDAAECQgNyZ2IqHQgEEAEiEAAAgD8AAABAAAAAQAAAgD9CBXNjYWxlWiIKAXgSHQobCAESFwoCCAEKAxIBVAoDEgFICgMSAVcKAggEYh8KAXkSGgoYCAESFAoCCAEKBBICT0gKBBICT1cKAggDQgQKABAR', 'fastllve': 'CAk6fgoiCgF4CgVpbmRleBIBeSIGR2F0aGVyKgsKBGF4aXMYAaABAhIFcHJvYmUqDBAHOgEBQgVpbmRleFoiCgF4Eh0KGwgBEhcKAggBCgMSAVQKAxIBSAoDEgFXCgIIA2IfCgF5EhoKGAgBEhQKAggBCgQSAk9ICgQSAk9XCgIIA0IECgAQEQ==', 'glow-fm': 'CAk6WQoQCgF4EgF5IghJZGVudGl0eRIFcHJvYmVaHQoBeBIYChYIARISCgIIAQoDEgFICgMSAVcKAggDYh8KAXkSGgoYCAESFAoCCAEKBBICT0gKBBICT1cKAggDQgQKABAR'}
    for family,count in [('brve',3),('two-shots',2),('fastllve',3),('glow-fm',1)]:
        p.select_option('#sequenceMode',family)
        files=[file(f'{i}.dng',dng(10,1000+i)) if family=='brve' else
               dict(bitmap('png'),name=f'{i}.png') for i in reversed(range(count))]
        p.set_input_files('#portFiles',files)
        p.click('#runPorts')
        expect(p.locator('#labStatus')).to_contain_text('vstup '+family.upper(),timeout=15000)
        with p.expect_download() as save:
            p.click('#portResults a')
        seq=save.value.path().read_bytes()
        if family=='brve':
            assert len(seq)==3*128*96*4
            assert abs(struct.unpack_from('<f',seq)[0]-(1000-64)/(4095-64))<1e-6
        else:
            assert len(seq)==count*300*150*3*4
            assert abs(struct.unpack_from('<f',seq)[0]-128/255)<1e-6
        model=base64.b64decode(probes.get(family,probes['fastllve']))
        raw=family=='brve'
        shape=[1]+(['*'] if count>1 else [])+['*','*',4 if raw else 3]
        spec=dict(version=1,family=family,sha256=hashlib.sha256(model).hexdigest(),
                  inputs=[dict(name='x',file=family+'.f32',shape=shape)],
                  outputs=[dict(name='y',shape=[1,'*','*',3])])
        p.set_input_files('#portModel',file('test.onnx',model))
        p.set_input_files('#portManifest',file('test.json',json.dumps(spec).encode()))
        p.click('#runPorts')
        expect(p.locator('#labStatus')).to_contain_text('ONNX CPU',timeout=30000)
        with p.expect_download() as save:
            p.click('#portResults a[download$=".f32"]')
        out=save.value.path().read_bytes()
        width,height=(128,96) if raw else (300,150)
        assert len(out)==width*height*12
        if raw:
            assert max(abs(v-(1001-64)/4031) for v in struct.unpack('<36864f',out))<1e-6
        else:
            assert out==seq[:len(out)]
        with p.expect_download() as save:
            p.click('#portResults a[download$=".png"]')
        assert save.value.path().read_bytes().startswith(b'\x89PNG\r\n\x1a\n')
        pixel=p.locator('#portResults img').evaluate("""async img=>{
          await img.decode()
          const ctx=document.createElement('canvas').getContext('2d')
          ctx.drawImage(img,0,0)
          return [img.naturalWidth,img.naturalHeight,...ctx.getImageData(0,0,1,1).data]
        }""")
        assert pixel==[width,height]+([59,59,59,255] if raw else [128,144,255,255]),pixel
        p.set_input_files('#portModel',[])
        p.set_input_files('#portManifest',[])
        expect(p.locator('#portResults img')).to_have_count(0)
        print(family,'ONNX, float32 and PNG passed',flush=True)
    print('SID DNG to normalized NHWC and ONNX control passed',flush=True)
    p.click('#offline summary')
    with p.expect_download() as save:
        p.click('#portable')
    with zipfile.ZipFile(save.value.path()) as z:
        assert z.testzip() is None and 'assets/raw/libraw.wasm' in z.namelist()
        assert 'spustit.py' in z.namelist()
        assert not any(n.endswith(('.tflite','.onnx','.pth','.zip','.dng')) for n in z.namelist())
    p.close()
    print('DNG, HDR, TFLite, mixed batch and portable ZIP passed',flush=True)


def queue_recovery(browser, url):
    context = browser.new_context(viewport={'width': 390, 'height': 820})
    def open_batch():
        p = context.new_page()
        p.goto(url)
        p.wait_for_selector('#before[data-ready]')
        p.click('#fast')
        p.click('#batch summary')
        return p
    try:
        p = open_batch()
        files = [dict(name='same.dng', mimeType='application/octet-stream', buffer=dng()) for _ in range(3)]
        p.set_input_files('#photos', files)
        p.check('#saveQueue')
        # Pause on the first committed checkpoint, then destroy the tab.
        p.evaluate("""() => {
            const note=document.querySelector('#savedQueue')
            const observer=new MutationObserver(()=>{
                if(!note.textContent.includes('1 / 3'))return
                observer.disconnect()
                document.querySelector('#pauseBatch').click()
            })
            observer.observe(note,{childList:true})
        }""")
        p.click('#runBatch')
        expect(p.locator('#pauseBatch')).to_have_text('Pokračovat', timeout=30000)
        p.close()
        p = open_batch()
        expect(p.locator('#savedQueue')).to_contain_text('1 / 3')
        p.click('#zero')
        p.click('#resumeQueue')
        expect(p.locator('#labStatus')).to_contain_text('původní model')
        p.click('#fast')
        p.click('#resumeQueue')
        expect(p.locator('#labStatus')).to_contain_text('Hotovo · 3 / 3', timeout=30000)
        expect(p.locator('#batchList li').first).to_contain_text('obnoveno')
        with p.expect_download() as save:
            p.click('#labDownload')
        with zipfile.ZipFile(save.value.path()) as z:
            assert z.testzip() is None
            assert z.namelist() == ['001-same.png','002-same.png','003-same.png']
            assert len({z.read(name) for name in z.namelist()}) == 1
        p.once('dialog', lambda d:d.accept())
        p.click('#forgetQueue')
        expect(p.locator('#resumeQueue')).to_be_hidden()
        p.reload()
        p.wait_for_selector('#before[data-ready]')
        expect(p.locator('#savedQueue')).to_have_text('')
        print('Saved batch, closed tab, model mismatch, restored ZIP and deletion passed', flush=True)
    finally:
        context.close()
