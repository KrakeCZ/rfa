"""Optional synthetic integration checks. Install onnx to generate a tiny test graph."""
from browser import *
from batch import dng
import hashlib
from onnx import helper, TensorProto


def studio(p,url):
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.goto(url)
    p.wait_for_selector('#before[data-ready]')
    def file(name,buf):
        return dict(name=name,mimeType='application/octet-stream',buffer=buf)
    p.click('#develop summary')
    p.set_input_files('#negative',file('raw.dng',dng()))
    p.click('#linearRaw')
    expect(p.locator('#labStatus')).to_contain_text('RGB16',timeout=20000)
    with p.expect_download() as save:p.click('#labDownload')
    raw=save.value.path().read_bytes()
    assert raw[:4]==b'II*\0' and len(raw)==160+128*96*6
    print('RGB16 ok')
    p.click('#ports summary')
    def port(name):return helper.make_tensor_value_info(name,TensorProto.FLOAT,[2])
    inputs=['a','b']
    outputs=['sum','difference']
    graph=helper.make_graph([helper.make_node('Add',inputs,['sum']),helper.make_node('Sub',inputs,['difference'])],
        'Studio',list(map(port,inputs)),list(map(port,outputs)))
    model=helper.make_model(graph,ir_version=9,opset_imports=[helper.make_opsetid('',17)]).SerializeToString()
    spec=dict(version=1,sha256=hashlib.sha256(model).hexdigest(),
        inputs=[dict(name=k,file=k+'.f32',shape=[2]) for k in inputs],
        outputs=[dict(name=k,shape=[2]) for k in outputs])
    p.set_input_files('#portModel',file('pair.onnx',model))
    p.set_input_files('#portManifest',file('pair.json',json.dumps(spec).encode()))
    p.set_input_files('#portFiles',[file('a.f32',struct.pack('<ff',3,4)),file('b.f32',struct.pack('<ff',1,2))])
    p.click('#runPorts')
    p.wait_for_selector('#labJob',state='hidden',timeout=40000)
    print(p.inner_text('#labStatus'))
    expect(p.locator('#portResults a')).to_have_count(2)
    for i,expected in enumerate([(4.,6.),(2.,2.)]):
        with p.expect_download() as save:p.locator('#portResults a').nth(i).click()
        assert struct.unpack('<ff',save.value.path().read_bytes())==expected
    p.click('#fast')
    p.click('#batch summary')
    p.set_input_files('#photos',[file('test.dng',dng()) for _ in range(4)])
    p.evaluate("()=>{document.querySelector('#runBatch').click()}")
    p.wait_for_selector('#pauseBatch')
    p.click('#pauseBatch')
    expect(p.locator('#pauseBatch')).to_have_text('Pokračovat')
    p.click('#pauseBatch')
    expect(p.locator('#labStatus')).to_contain_text('Hotovo · 4 / 4',timeout=30000)
    p.goto(url+'kamera/?mode=fast')
    p.evaluate(VIDEO)
    p.click('[data-mode=fast]')
    p.check('#adaptiveRate',force=True)
    p.click('#start')
    p.locator('#state[data-state=on]').wait_for()
    p.click('#stability summary')
    p.click('#startStability')
    expect(p.locator('#saveStability')).to_be_enabled(timeout=16000)
    with p.expect_download() as save:p.click('#saveStability')
    record=json.loads(save.value.path().read_text())
    assert len(record['rows'])>=9 and record['info']['reason']=='Dokončeno'
    print('Stability',len(record['rows']))
    assert not errors,errors


if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=ROOT/'_site')) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            b=pw.chromium.launch(executable_path=os.getenv('BROWSER_PATH'))
            studio(b.new_page(),f'http://127.0.0.1:{server.server_port}/')
            b.close()
