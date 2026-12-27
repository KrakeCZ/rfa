"""No saved models or real camera. Check the UI and atomic series lifecycle."""
import struct
from playwright.sync_api import expect


def night(browser, url, video):
    for w in [390, 1440]:
        p = browser.new_page(viewport={'width': w, 'height': 850})
        errors = []
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.set_default_timeout(12000)
        p.goto(url+'kamera/?mode=fast#series')
        p.evaluate(video)
        expect(p.locator('#beginStack')).to_be_disabled()
        p.click('#start')
        p.wait_for_selector('#state[data-state=on]')
        p.evaluate("document.getElementById('nightTools').open=true")
        p.locator('#noise').press('End')
        p.locator('#steady').press('End')
        p.locator('#flicker').press('End')
        p.check('#autoLight')
        p.select_option('#nightRate','5')
        expect(p.locator('#left')).to_have_text('Výřez')
        expect(p.locator('#nightGain')).to_contain_text('Zisk')
        if w<980:
            expect(p.locator('#nightMini')).to_be_visible()
        assert p.evaluate('window.calls===1 && document.body.scrollWidth<=innerWidth')
        p.click('#beginStack')
        expect(p.locator('#stackPreview')).to_be_visible()
        p.uncheck('#draft')
        expect(p.locator('#stackPreview')).to_be_hidden()
        expect(p.locator('#stackResult')).to_be_visible(timeout=12000)
        assert p.evaluate('document.getElementById("stackImage").width===640')
        with p.expect_download() as save:
            p.click('#saveStack')
        assert struct.unpack_from('>II',save.value.path().read_bytes(),16)==(640,360)
        before=p.eval_on_selector('#stackImage','c=>c.toDataURL()')
        p.locator('#frames').press('End')
        p.click('#beginStack')
        p.click('#abortStack')
        p.click('#beginStack')
        p.locator('#noise').press('Home')
        expect(p.locator('#abortStack')).to_be_hidden()
        p.click('#beginStack')
        p.evaluate('window.videoTrack.onmute()')
        expect(p.locator('#state')).to_have_attribute('data-state','missing')
        expect(p.locator('#abortStack')).to_be_hidden()
        expect(p.locator('#miniLive')).to_be_hidden()
        assert before==p.eval_on_selector('#stackImage','c=>c.toDataURL()')
        p.click('#stopCam')
        p.click('#dropStack')
        expect(p.locator('#stackResult')).to_be_hidden()
        p.reload()
        expect(p.locator('#steady')).to_have_value('100')
        expect(p.locator('#draft')).not_to_be_checked()
        assert not errors,errors
        p.close()
    print('Live controls, preview, PNG, cancellation, mute and preserved result OK',flush=True)
