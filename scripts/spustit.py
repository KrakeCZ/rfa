"""Loopback-only launcher for the extracted Vision Lab offline ZIP (Python 3.9+)."""
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent


class LocalSite(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      '.wasm': 'application/wasm', '.mjs': 'text/javascript', '.js': 'text/javascript'}

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def send_head(self):
        if self.headers.get('Host') != f'127.0.0.1:{self.server.server_port}':
            self.send_error(400)
            return
        path = unquote(urlsplit(self.path).path)
        name = path[1:] + ('index.html' if path.endswith('/') else '')
        if name not in self.server.public:
            self.send_error(404)
            return
        self.path = '/' + name
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404)


def serve(root=ROOT, port=8080):
    from functools import partial
    manifest = json.loads((root / 'offline.json').read_text(encoding='utf-8'))
    public = {'offline.json', 'offline-worker.js', *(name for name, _ in manifest['files'])}
    for name in public:
        file = root / name
        if not file.resolve().is_relative_to(root) or not file.is_file():
            raise ValueError(f'Neplatná cesta nebo chybějící soubor {name}')
    server = ThreadingHTTPServer(('127.0.0.1', port), partial(LocalSite, directory=str(root)))
    server.public = public
    return server


if __name__ == '__main__':
    with serve() as site:
        print('Vision Studio V1.0 · vývoj · http://127.0.0.1:8080/ · Ctrl+C pro ukončení', flush=True)
        try:
            site.serve_forever()
        except KeyboardInterrupt:
            pass
