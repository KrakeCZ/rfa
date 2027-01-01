"""Simulate selection during startup, repeated inputs and a slow decoder."""
import base64
from playwright.sync_api import expect


def photo_import(browser, url):
    p = browser.new_page(viewport={'width': 360, 'height': 800})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    # Select a real PNG as soon as the parser creates the file input, before
    # the module can register its handler. Avoid any sleep or network timing.
    p.add_init_script("""new MutationObserver((changes, observer) => {
        const input = document.getElementById('photo')
        if(!input) return
        observer.disconnect()
        window.selectedBeforeInit = !input.onchange
        window.choose = (w, type='image/png') => {
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = 64
          const bytes = Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c=>c.charCodeAt(0))
          const transfer = new DataTransfer()
          transfer.items.add(new File([bytes], 'camera.PNG', {type}))
          input.files = transfer.files
          input.dispatchEvent(new Event('change', {bubbles:true}))
        }
        choose(96)
    }).observe(document, {subtree:true, childList:true})""")
    p.goto(url)
    assert p.evaluate('window.selectedBeforeInit')
    expect(p.locator('#picture')).to_have_text('Vlastní fotografie')
    expect(p.locator('#nativeDims')).to_have_text('96 × 64 px')
    assert p.evaluate("document.getElementById('photo').files.length===0")
    # Keep the last good input if the new one cannot be read.
    p.set_input_files('#photo', dict(name='bad.png', mimeType='image/png', buffer=b'not an image'))
    expect(p.locator('#photoState')).to_contain_text('nelze přečíst')
    expect(p.locator('#nativeDims')).to_have_text('96 × 64 px')
    p.evaluate("choose(96,'')")
    expect(p.locator('#photoState')).to_contain_text('Načteno')
    p.evaluate("""() => {
        const decode = window.createImageBitmap.bind(window)
        window.createImageBitmap = f => new Promise(resolve => {
          window.finishFirst = () => resolve(decode(f))
        })
        choose(128)
        window.createImageBitmap = () => { throw Error('Fallback') }
        choose(160,'application/octet-stream')
        window.createImageBitmap = decode
    }""")
    expect(p.locator('#nativeDims')).to_have_text('160 × 64 px')
    assert p.evaluate('''async () => {
        const close=ImageBitmap.prototype.close
        const done=new Promise(resolve=>{
          ImageBitmap.prototype.close=function(){
            close.call(this)
            ImageBitmap.prototype.close=close
            resolve(true)
          }
        })
        finishFirst()
        return Promise.race([done,new Promise(resolve=>setTimeout(()=>resolve(false),5000))])
    }''')
    expect(p.locator('#nativeDims')).to_have_text('160 × 64 px')
    # Actual HEVC still image with misleading name and MIME.
    heic = base64.b64decode('AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAVZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABegABAAAAAAAAACIAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAAA1mlwcnAAAAC3aXBjbwAAAHhodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQArQgEBA3AAAAMAkAAAAwAAAwAeoDCBBZbqSSmubgIaDAgAAAMAyAAAAwAIQGIAAQAHRAHBcrAiQAAAABNjb2xybmNseAABAA0ABoAAAAAUaXNwZQAAAAAAAABgAAAAQAAAABBwaXhpAAAAAAMICAgAAAAXaXBtYQAAAAAAAAABAAEEgQIDBAAAACptZGF0AAAAHigBrwa4Y7Dc/9VyP///AWj6H+9g6n/iI2gTvxZPgA==')
    p.set_input_files('#photo', dict(name='phone.jpg', mimeType='image/jpeg', buffer=heic))
    expect(p.locator('#photoState')).to_contain_text('HEIF · 96 × 64', timeout=20000)
    p.click('#reset')
    expect(p.locator('#picture')).to_have_text('Testovací obraz')
    expect(p.locator('#photoState')).to_be_empty()
    assert not errors, errors
    p.close()
    print('Early photo selection, decode recovery and latest selection passed', flush=True)
