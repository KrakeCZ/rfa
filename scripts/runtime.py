"""Fetch only the locked public LiteRT.js distribution for the Pages build.
No package install scripts, dynamic versions or untrusted archive paths.
"""
import base64
import hashlib
import io
from pathlib import Path
import shutil
import tarfile
import time
from urllib.request import urlopen

version='2.6.0'
packages={
    'core': 'TH6/5zLq57YzyZH6q+vO8be1SvTH76uDFe+CiL0wWtRNTUDhc2GAWm2YCohhnyt4fPvefSNztg5PKFZGAYL0cw==',
    'wasm-utils':'rxARtl8owf+aPV2TsMiAClYDBaEDemML3PjrzBxIpGCvv6POswR7068Kt0sIkrK5XvKkY2Z+JLcm3a9CHmvuUg=='
}
def download(name):
    url=f'https://registry.npmjs.org/@litertjs/{name}/-/{name}-{version}.tgz'
    for attempt in range(3):
        try:
            with urlopen(url,timeout=60) as response:
                data=response.read(32000000)
            break
        except OSError:
            if attempt==2:
                raise
            time.sleep(2**attempt)
    if hashlib.sha512(data).digest()!=base64.b64decode(packages[name]):
        raise ValueError(f'Bad integrity for {name}')
    return tarfile.open(fileobj=io.BytesIO(data),mode='r:gz')

def install(dest):
    dest.mkdir(parents=True,exist_ok=True)
    for name in packages:
        with download(name) as pack:
            content=pack.extractfile('package/dist/index.js').read()
            if name=='core':
                assert content.count(b'"@litertjs/wasm-utils"')==1
                content=content.replace(b'"@litertjs/wasm-utils"',b'"./utils.js"')
                content=b'// Modified for local hosting. Only the wasm-utils import path changed.\n'+content
                for flavor in ('','compat_','jspi_'):
                    for ext in ('js','wasm'):
                        file='litert_wasm_'+flavor+'internal.'+ext
                        data=pack.extractfile('package/wasm/'+file).read()
                        if file=='litert_wasm_jspi_internal.js':
                            # Read-only observer in our isolated worker. The pinned
                            # distribution is verified before this local change.
                            hook=b'const graph = await graph_builder.build(named_operands);'
                            if data.count(hook)!=1:
                                raise ValueError('Recheck LiteRT WebNN graph diagnostics')
                            data=data.replace(hook,hook+b'\n    // Vision Lab modification: report compiled devices.\n    globalThis.visionGraphReady?.(graph);')
                        (dest/file).write_bytes(data)
            target='index.js' if name=='core' else 'utils.js'
            (dest/target).write_bytes(content)
    shutil.copyfile(Path(__file__).resolve().parents[1]/'vendor/LiteRT-LICENSE.txt',dest/'LICENSE.txt')
    print(f'LiteRT.js {version} verified and staged for optional MIRNet and local TFLite inference.')

if __name__=='__main__':
    install(Path(__file__).resolve().parents[1]/'_site/assets/rt')
