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

def capture_lifetime(data):
    """Keep external GPU handles alive while ORT replays a bound graph.

    The native WebGPU build unregisters feed/fetch handles in run's finally.
    Retain one extra reference per captured slot until releaseSession. Session
    IDs, not device IDs, own these references. Never change ordinary runs.
    """
    if hashlib.sha256(data).hexdigest() != '329cd956772397a1aedd668e911195d39afefb182f6fc14aafa4f08ac8d8f379':
        raise ValueError('Recheck WebGPU capture lifetime for the new ORT build')
    # Hr: u=capture, o=session ID, a=IO slot, h=GPUBuffer, y=register.
    # $e: t=session ID, e=WASM module. Drop pins after native session release.
    edits = [
        (b'l=y(h,o)}}else', b"""l=y(h,o);
if(u){
  const slots=visionCaptureBuffers.get(o)??new Map();
  if(!slots.has(a)){
    y(h,o);
    slots.set(a,h);
    visionCaptureBuffers.set(o,slots);
  }else if(slots.get(a)!==h){
    throw Error("Graph Capture requires stable GPU buffers");
  }
}
}}else"""),
        (b',le.delete(t)},rt=new Map', b""";
const slots=visionCaptureBuffers.get(t);
if(slots){
  visionCaptureBuffers.delete(t);
  for(const buffer of slots.values())e.webgpuUnregisterBuffer(buffer);
}
le.delete(t)},rt=new Map""")
    ]
    for before, after in edits:
        if data.count(before) != 1:
            raise ValueError('Unexpected WebGPU binding code')
        data = data.replace(before, after)
    return b'// Vision Studio modification: retain captured IO handles through session release.\nconst visionCaptureBuffers=new Map();\n' + data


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
            content = package.extractfile('package/dist/'+name).read()
            if name == 'ort.webgpu.min.mjs':
                content = capture_lifetime(content)
            (dest/name).write_bytes(content)
    for name, digest in NOTICES.items():
        data = fetch(f'https://raw.githubusercontent.com/microsoft/onnxruntime/v{VERSION}/{name}')
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError('Unexpected ONNX Runtime notice')
        (dest/('LICENSE.txt' if name == 'LICENSE' else name)).write_bytes(data)
    print(f'ONNX Runtime Web {VERSION} verified and staged for optional photo inference.')
