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
