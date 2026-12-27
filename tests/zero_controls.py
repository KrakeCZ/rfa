"""Run against _site with a verified local Zero-DCE model and a virtual camera."""
import json
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright, expect
from browser import ROOT, Handler, VIDEO


def check(p, url, model):
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(10000)
    p.goto(url + 'kamera/')
    p.evaluate("""() => {
        localStorage.setItem('rfa:adjust:1:live:zero:', JSON.stringify({color:'gray', strength:0}))
        localStorage.setItem('rfa:adjust:1:live:zero:lowlight', JSON.stringify({gamma:2}))
        localStorage.setItem('rfa:choice:1:night:autoLight', 'true')
        localStorage.setItem('rfa:choice:1:night:nightRate', '5')
    }""")
    p.reload()
    p.evaluate(VIDEO.replace('38,60,78', '9,5,3'))
    p.set_input_files('#file', model)
    p.wait_for_selector('#remove')
    p.click('#start')
    expect(p.locator('#hold')).to_be_enabled()
    expect(p.locator('#zeroInfo')).to_contain_text('černobíle')
    expect(p.locator('#zeroInfo')).to_contain_text('digitální zisk')
    sample = """() => Array.from(document.querySelector('#processed').getContext('2d')
                .getImageData(601,160,1,1).data).slice(0,3)"""
    p.select_option('#zeroLook', 'clean')
    expect(p.locator('#right')).to_have_text('Jen Zero-DCE')
    clean = p.evaluate(sample)
    assert clean[0] > clean[1] > clean[2] and clean[0] > 30, clean
    p.select_option('#zeroLook', 'shadows')
    expect(p.locator('#right')).to_contain_text('γ')
    lifted = p.evaluate(sample)
    assert all(a > b for a,b in zip(lifted, clean)), (lifted, clean)
    with p.expect_download() as save:
        p.click('#report')
    report = json.loads(save.value.path().read_text())
    assert report['night'] == {'rate': 0}
    assert report['settings']['tone']['gamma'] == 1.55
    assert report['settings']['color'] == 'rgb' and report['settings']['strength'] == 100
    p.select_option('#zeroLook', 'luma')
    expect(p.locator('#right')).to_have_text('Jas · γ')
    luma = p.evaluate(sample)
    assert max(luma)-min(luma) < max(lifted)-min(lifted) and min(luma)>min(clean), luma
    p.select_option('#zeroLook', 'saved')
    expect(p.locator('#right')).to_have_text('Zero-DCE · Y')
    assert max(p.evaluate(sample)) < 20
    assert p.evaluate('window.calls===1 && document.body.scrollWidth <= innerWidth')
    p.click('#stopCam')
    p.click('#quick')
    expect(p.locator('#quick')).to_be_hidden()
    p.click('#start')
    expect(p.locator('#right')).to_have_text('Jen Zero-DCE')
    p.click('#quickOff')
    expect(p.locator('#zeroLook')).to_have_value('saved')
    expect(p.locator('#color')).to_have_value('gray')
    p.select_option('#zeroLook', 'clean')
    p.select_option('#color', 'yuv')
    expect(p.locator('#zeroLook')).to_have_value('saved')
    p.select_option('#zeroLook', 'clean')
    p.click('#fast')
    expect(p.locator('#zeroCompare')).to_be_hidden()
    expect(p.locator('#nightGain')).to_contain_text('Zisk')
    assert p.evaluate("JSON.parse(localStorage['rfa:adjust:1:live:zero:lowlight']).gamma") == 2
    assert not errors, errors
    print('Zero-DCE RGB, lifted shadows, Night bypass, report and restore OK', clean, lifted, luma)


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=ROOT/'_site')) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.environ.get('BROWSER_PATH'))
        page = browser.new_page(viewport={'width': 390, 'height': 820})
        check(page, f'http://127.0.0.1:{server.server_port}/', Path(sys.argv[1]).resolve())
        browser.close()
        server.shutdown()
