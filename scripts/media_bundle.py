"""Install only the unmodified browser module and its license. Loaded on demand."""
import base64
import hashlib
import io
import tarfile
from astro import fetch

VERSION = '1.66.8'
INTEGRITY = '/1FZuI/nWLOxvDSNTyTh5dYaVenQvAzfBm3c+jkVCiaPeuR1rSoEKS5plM8l8cJxp2TLD3BhNNtYVp4lHkh4Og=='

def install(dest):
    data = fetch(f'https://registry.npmjs.org/mediabunny/-/mediabunny-{VERSION}.tgz')
    if hashlib.sha512(data).digest() != base64.b64decode(INTEGRITY):
        raise ValueError('Unexpected Mediabunny package')
    dest.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as package:
        for path, target in [('dist/bundles/mediabunny.min.mjs','mediabunny.min.mjs'), ('LICENSE','LICENSE.txt')]:
            (dest/target).write_bytes(package.extractfile('package/'+path).read())
