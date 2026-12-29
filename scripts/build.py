"""Assemble the public site using only the Python standard library."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import os
import sys
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
OUT = ROOT / '_site'

# The only remote weights are loaded by the user's browser. Protect Pages
# even if an ignored file is force-added or copied into a public directory.
def check_public_files(files):
    blocked = {'.pth','.pt','.ckpt','.tflite','.onnx','.safetensors','.gguf',
               '.h5','.keras','.pb','.bin','.task','.zip','.tar','.gz','.tgz','.7z','.apk'}
    for path in files:
        if path.is_symlink() or path.suffix.lower() in blocked:
            raise ValueError(f'Unexpected model, archive or symlink: {path}')
        if not path.is_file():
            continue
        with path.open('rb') as f:
            head = f.read(132)
        if (head[4:8] == b'TFL3' or head.startswith((b'PK\x03\x04', b'GGUF',
                b'version https://git-lfs.github.com/spec/', b'\x80\x02\x8a\x0a\x6c\xfc\x9c\x46'))):
            raise ValueError(f'Model, archive or LFS pointer: {path}')

if (ROOT/'.git').exists():
    tracked = subprocess.check_output(['git','ls-files','-z']).split(b'\0')
    check_public_files(Path(os.fsdecode(f)) for f in tracked if f)
for directory in ('assets','repo'):
    check_public_files(Path(directory).rglob('*'))

repo = 'https://github.com/KrakeCZ/rfa/blob/main/'
source = 'https://github.com/KrakeCZ/aichat/blob/'
rev = 'c5db47f1d36b7a4e8d805f8518fb4c17743ed5e4'
lines = Path('GIT_BLOBS.txt').read_text(encoding='utf-8').splitlines()
assert lines[0] == 'KrakeCZ/aichat @ ' + rev
manifest = {}
for line in lines[2:]:
    digest, path = line.split('  ')
    assert path.startswith('repo/') and '..' not in Path(path).parts
    body = Path(path).read_bytes()
    sig = b'blob ' + str(len(body)).encode() + b'\x00' + body
    assert hashlib.sha1(sig).hexdigest() == digest, path
    manifest[path] = len(body.splitlines())
assert len(manifest) == 19
assert set(manifest) == {x.as_posix() for x in Path('repo').rglob('*') if x.is_file()}
print('19 original Git blobs verified')

def icon(name):
    return '<svg aria-hidden="true"><use href="#'+name+'"/></svg>'

def read(path):
    return Path(path).read_text(encoding='utf-8')

def render_files():
    seen = set()
    for line in read('docs/SOUBORY.md').splitlines():
        if '](../repo/' not in line:
            continue
        category, link, why, tip = (s.strip() for s in line.strip('|').split('|'))
        name, path, start, end = re.fullmatch(r'\[([\w.]+)\]\(\.\./(repo/[^#]+)#L(\d+)-L(\d+)\)',link).groups()
        assert name == Path(path).name and 1 <= int(start) <= int(end) <= manifest[path]
        assert path not in seen
        seen.add(path)
        key = escape(' '.join((category,name,why,tip)))
        ref = f'{path}#L{start}-L{end}'
        uid = 'soubor-'+Path(name).stem
        yield f"""<details class="entry" id="{uid}" data-key="{key}" data-group="{escape(category)}" data-path="{path}" data-lines="{start}-{end}">
          <summary><span>{name}</span><small>{escape(category)}</small>{icon('plus')}</summary>
          <p>{escape(why)}</p><p>{escape(tip)}</p>
          <div class="row-actions"><a href="{repo+ref}">GitHub · ř. {start}–{end} ↗</a>
          <a href="{source+rev+'/'+ref[5:]}">Originál ↗</a>
          <button data-copy="link">{icon('copy')} Odkaz</button></div>
          <pre tabindex="0" aria-label="Kód souboru {name}"><code>Načítám výřez…</code></pre>
          <div class="fileactions"><button class="expand">Celý soubor</button>
          <button data-copy="file">{icon('copy')} Prompt k souboru</button></div></details>"""
    assert seen == set(manifest)

def render_prompts():
    prompts = re.findall(r'## (\d+)\. (.+?)\n\n```text\n(.*?)\n```',read('docs/PROMPTY.md'),re.S)
    assert len(prompts) == 6
    for i,title,body in prompts:
        yield f"""<details id="prompt-{i}"><summary>{i}. {escape(title)}{icon('plus')}</summary>
          <pre>{escape(body)}</pre>
          <button class="btn dark" data-copy="prompt">{icon('copy')} Zkopírovat prompt</button></details>"""

# A reproducible UI identifier shared between the lab and camera. The
# offline manifest also covers the generated HTML, so it has its own ID.
ui_hash=hashlib.sha256()
for root in ('assets','web','scripts'):
    for path in sorted(Path(root).rglob('*')):
        if path.is_file() and path.suffix in {'.py','.html','.js','.css','.wasm'}:
            ui_hash.update(path.as_posix().encode()+b'\0'+hashlib.sha256(path.read_bytes()).digest())
ui=ui_hash.hexdigest()[:10]
output = read('web/template.html').replace('<!-- UI -->',ui).replace('<!-- HARDWARE -->',read('web/hardware.html')).replace('<!-- FILES -->','\n'.join(render_files()))
output = output.replace('<!-- PROMPTS -->','\n'.join(render_prompts()))
assert output.count('class="entry"') == 19 and output.count('data-copy="prompt"') == 6
for path in ('assets/style.css','assets/app.js','assets/theme.css','assets/theme.js'):
    version=hashlib.sha256(Path(path).read_bytes()).hexdigest()[:12]
    output=output.replace('"'+path+'"',f'"{path}?v={version}"')

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.urls = []
    def handle_starttag(self,tag,attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            assert attrs['id'] not in self.ids, attrs['id']
            self.ids.add(attrs['id'])
        for key in ('href','src','data-path'):
            if key in attrs:
                self.urls.append(attrs[key])

# Static links and interactive pickers share a single catalog.
profiles = json.loads(read('assets/rt/profiles.js').split('export const profiles=',1)[1])
assert len({item['hash'] for item in profiles}) == len(profiles)
rows = []
for item in profiles:
    assert re.fullmatch('[a-f0-9]{64}',item['hash'])
    url = item['url']
    assert url.startswith(('https://raw.githubusercontent.com/', 'https://huggingface.co/'))
    kind = urlsplit(url).path.split('.')[-1].upper()
    rows.append(f'<tr><th scope="row">{escape(item["name"])}</th><td>Vlastní model</td>'
                f'<td><a href="{escape(url)}" target="_blank" rel="noopener noreferrer">{kind} ↗</a></td></tr>')
assert output.count('<!--FAMILY_ROWS-->') == 1
output = output.replace('<!--FAMILY_ROWS-->', '\n'.join(rows))

links = Links()
links.feed(output)
for url in links.urls:
    if url.startswith('#'):
        assert url[1:] in links.ids, url
    elif url.startswith(repo):
        assert Path(urlsplit(url[len(repo):]).path).is_file(), url
    elif urlsplit(url).path=='kamera/':
        assert Path('web/kamera/index.html').is_file()
    elif not url.startswith('https://'):
        assert Path(urlsplit(url).path).is_file(), url
for p in [Path('README.md'),*Path('docs').glob('*.md')]:
    for href in re.findall(r'\]\(([^)]+)\)', read(p)):
        if not urlsplit(href).scheme:
            assert (p.parent / urlsplit(href).path).exists(), href
assert Path('assets/zero.wasm').read_bytes()[:4] == b'\x00asm'
if OUT.exists():
    shutil.rmtree(OUT)
OUT.mkdir()
for name in ('assets','repo'):
    shutil.copytree(name,OUT/name)
(OUT/'index.html').write_text(output,encoding='utf-8')
(OUT/'START.html').write_text(output,encoding='utf-8')
shutil.copyfile('GIT_BLOBS.txt', OUT/'GIT_BLOBS.txt')
camera=read('web/kamera/index.html').replace('<!-- UI -->',ui).replace('<!-- HARDWARE -->',read('web/hardware.html'))
for path in ('assets/live/camera.js','assets/live/camera.css','assets/theme.css','assets/theme.js'):
    version=hashlib.sha256(Path(path).read_bytes()).hexdigest()[:12]
    camera=camera.replace('"../'+path+'"',f'"../{path}?v={version}"')
(OUT/'kamera').mkdir()
(OUT/'kamera/index.html').write_text(camera,encoding='utf-8')
cam=Links()
cam.feed(camera)
for url in cam.urls:
    if url.startswith('#'):
        assert url[1:] in cam.ids, url
    elif url.startswith(repo):
        assert Path(urlsplit(url[len(repo):]).path).is_file(), url
    elif not url.startswith('https://') and url!='../assets/rt/LICENSE.txt':
        assert (OUT/'kamera'/urlsplit(url).path).exists(),url
assert Path('assets/live/preview.wasm').read_bytes()[:4]==b'\x00asm'
if '--without-mirnet' not in sys.argv:
    from runtime import install
    install(OUT/'assets/rt')
    from astro import install as install_astro
    install_astro(OUT/'assets/ort')
    from media_bundle import install as install_video
    install_video(OUT/'assets/media')
    from raw_runtime import install as install_raw
    install_raw(OUT/'assets/raw')
shutil.copyfile('web/offline-worker.js', OUT/'offline-worker.js')
check_public_files(OUT.rglob('*'))
# Only the already audited public build is eligible for the offline cache.
files=[]
size=0
for path in sorted(OUT.rglob('*')):
    if not path.is_file() or path.name=='offline-worker.js':
        continue
    size+=path.stat().st_size
    files.append((path.relative_to(OUT).as_posix(),hashlib.sha256(path.read_bytes()).hexdigest()))
version=hashlib.sha256(json.dumps(files).encode()).hexdigest()[:12]
(OUT/'offline.json').write_text(json.dumps(dict(version=version,ui=ui,files=files,bytes=size)),encoding='utf-8')
print('Built _site with 19 file previews and six prompts. Internal links verified.')

# Optional portable copy. Package only the audited site, never the workspace.
if '--offline-zip' in sys.argv or '--without-mirnet' not in sys.argv:
    if '--without-mirnet' in sys.argv:
        raise ValueError('The portable site needs the full runtime.')
    from zipfile import ZipFile, ZIP_DEFLATED
    archive = ROOT / 'AiChat-Vision-Lab-V1.zip'
    with ZipFile(archive, 'w', compression=ZIP_DEFLATED) as z:
        for name in ['offline-worker.js', 'offline.json', *(path for path, _ in files)]:
            z.write(OUT / name, name)
        z.write(ROOT / 'scripts/spustit.py', 'spustit.py')
    print(f'Portable site ready: {archive.name} · {version}')
    # Serve this one audited artifact directly. Never include it in itself.
    shutil.copyfile(archive, OUT/archive.name)
