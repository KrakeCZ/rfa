"""Install the pinned ONNX Runtime Web WASM and WebGPU distributions. No model download."""
import base64
import hashlib
import io
import tarfile
import time
from urllib.request import urlopen

VERSION = '1.31.1'
INTEGRITY = '5GeH+bWQ+HxM10z7erGlsWqryrwMbSvm/1tkIsKTT48g0fI19VXVVC435t4t7VsPdSQeS7NmuZPXrQ73k82URw=='
NOTICES = {
    'LICENSE': '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c',
    'ThirdPartyNotices.txt': '143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3'
}

def fetch(url):
    for attempt in range(5):
        try:
            with urlopen(url, timeout=70) as response:
                return response.read(48 * 1024 * 1024)
        except OSError:
            if attempt == 4:
                raise
            time.sleep(2**attempt + 2)

def install(dest):
    dest.mkdir(parents=True, exist_ok=True)
    data = fetch(f'https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-{VERSION}.tgz')
    if hashlib.sha512(data).digest() != base64.b64decode(INTEGRITY):
        raise ValueError('Unexpected ONNX Runtime Web package')
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as package:
        for name in ('ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm',
                     'ort.all.min.mjs', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm',
                     'ort.webgpu.min.mjs', 'ort-wasm-simd-threaded.asyncify.mjs',
                     'ort-wasm-simd-threaded.asyncify.wasm'):
            (dest/name).write_bytes(package.extractfile('package/dist/'+name).read())
    for name, digest in NOTICES.items():
        data = fetch(f'https://raw.githubusercontent.com/microsoft/onnxruntime/v{VERSION}/{name}')
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError('Unexpected ONNX Runtime notice')
        (dest/('LICENSE.txt' if name == 'LICENSE' else name)).write_bytes(data)
    print(f'ONNX Runtime Web {VERSION} verified and staged for optional photo inference.')
