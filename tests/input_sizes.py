"""Optional Chromium integration test with local author files, no downloads."""
import hashlib
import json
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright, expect
from browser import ROOT, Handler, VIDEO


def check(page, url, files):
    profiles = json.loads((ROOT / 'assets/rt/profiles.js').read_text().split('profiles=')[1])
    models = {hashlib.sha256(f.read_bytes()).hexdigest(): f for f in files}
    page.set_default_timeout(30000)
    page.goto(url + 'kamera/?mode=custom')
    page.evaluate(VIDEO)
    select = page.locator('#customSize')
    count = 0
    for profile in profiles:
        if not profile.get('sizes') or profile['hash'] not in models:
            continue
        page.set_input_files('#file', models[profile['hash']])
        expect(select).to_have_value(str(profile.get('edge') or profile['nativeWidth']))
        for side in select.locator('option').evaluate_all('opts => opts.map(o => o.value)'):
            select.select_option(side)
            page.click('#tryDrawing')
            page.locator('#state[data-state=frozen],#state[data-state=error]').wait_for()
            assert page.inner_text('#state') == 'Test kresby', page.inner_text('#message')
            height = str(int(side)*2//3) if profile['sizes']=='mobile' else side
            assert page.inner_text('#size') == side + '×' + height
            count += 1
        print(profile['name'], count, flush=True)
    assert count and page.evaluate('window.calls') == 0
    for profile in profiles:
        if not profile.get('nativeWidth') or profile['hash'] not in models:
            continue
        file = models[profile['hash']]
        native = str(profile['nativeWidth'])
        height = '128' if native == '600' else '192'
        page.goto(url + 'kamera/?mode=custom')
        page.evaluate(VIDEO)
        page.set_input_files('#file', file)
        expect(select).to_have_value(native)
        page.click('#start')
        for side, h in [(native, '400' if native == '600' else native), ('192', height)]:
            select.select_option(side)
            expect(page.locator('#size')).to_have_text(side + '×' + h, timeout=30000)
        assert page.evaluate('window.calls') == 1
        page.click('#stopCam')
        page.goto(url)
        page.wait_for_selector('#before[data-ready]')
        page.click('#custom')
        page.select_option('#accelerator', 'wasm')
        page.set_input_files('#localModel', file)
        expect(select).to_have_value(native)
        select.select_option('192')
        page.click('#run')
        expect(page.locator('#savePhoto')).to_be_visible(timeout=30000)
        expect(page.locator('#chosen')).to_contain_text('192 × ' + height)
        print(profile['name'], 'live + photo OK', flush=True)
    page.goto(url + 'kamera/?mode=custom')
    page.evaluate(VIDEO)
    mobile = next(p for p in profiles if p['name'] == 'MobileIE-6Ch')
    if mobile['hash'] not in models:
        return
    file = models[mobile['hash']]
    page.set_input_files('#file', file)
    expect(select).to_have_value('512')
    page.select_option('#previewSize', '640')
    page.click('#start')
    for n in ('512', '128', '384'):
        select.select_option(n)
        expect(page.locator('#size')).to_have_text(n + '×' + n, timeout=30000)
        assert page.input_value('#previewSize') == '640'
    assert page.evaluate('window.calls') == 1
    page.click('#stopCam')
    page.goto(url)
    page.wait_for_selector('#before[data-ready]')
    page.click('#custom')
    page.select_option('#accelerator', 'wasm')
    page.set_input_files('#localModel', file)
    expect(select).to_have_value('192')
    select.select_option('320')
    page.click('#run')
    expect(page.locator('#savePhoto')).to_be_visible(timeout=30000)
    expect(page.locator('#chosen')).to_contain_text('320 × 320')


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=ROOT / '_site')) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv('BROWSER_PATH'))
        check(browser.new_page(viewport={'width': 390, 'height': 844}),
              f'http://127.0.0.1:{server.server_port}/', map(Path, sys.argv[1:]))
        browser.close()
