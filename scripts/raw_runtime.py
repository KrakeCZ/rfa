"""Install a fixed single-threaded LibRaw build, including notices."""
import hashlib
import io
import tarfile
from astro import fetch


def install(dest):
    data = fetch('https://registry.npmjs.org/@colorhythm/libraw-wasm/-/libraw-wasm-1.1.1.tgz')
    if hashlib.sha256(data).hexdigest() != '8359d72b65c7ffdc1695d3ef3d7ed45cb27197a351aef13af1f3af2410d46ffb':
        raise ValueError('Unexpected LibRaw package')
    dest.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
        for path in ('dist/libraw.mjs', 'dist/libraw.wasm', 'LICENSE', 'LibRaw/LICENSE.CDDL',
                     'LibRaw/LICENSE.LGPL', 'LibRaw/COPYRIGHT', 'README.md'):
            (dest / path.split('/')[-1]).write_bytes(archive.extractfile('package/' + path).read())

    # Lazy, self-hosted HEIF decoder with embedded WebAssembly.
    import base64
    data = fetch('https://registry.npmjs.org/libheif-js/-/libheif-js-1.23.7.tgz')
    if hashlib.sha512(data).digest() != base64.b64decode(
            'jX25Uc3WYfIG3w3FJAMOIsW+H1mbnjcTA9S0E+a272o4WKQNgUBXMhWpPFijvwzHU2D0nKVuNx0zJY4qYk0dwg=='):
        raise ValueError('Unexpected libheif package')
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
        for path, name in [('libheif-wasm/libheif-bundle.mjs', 'libheif.mjs'),
                           ('libheif-wasm/LICENSE', 'libheif.LICENSE'), ('LICENSE', 'libheif-js.LICENSE')]:
            (dest / name).write_bytes(archive.extractfile('package/' + path).read())

    # Only the decoder. Never fetch codec code at runtime from a third party.
    data = fetch('https://registry.npmjs.org/@cornerstonejs/codec-libjxl/-/codec-libjxl-1.2.1.tgz')
    if hashlib.sha256(data).hexdigest() != 'a7d61ec666da7ccfa26f1ec4b13f47e86bc021c62e2623b7acb7b14e514a6bc6':
        raise ValueError('Unexpected JPEG XL package')
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
        for ext in ('js', 'wasm'):
            name = 'jpegxlwasm_decode.' + ext
            (dest / name).write_bytes(archive.extractfile('package/dist/' + name).read())
