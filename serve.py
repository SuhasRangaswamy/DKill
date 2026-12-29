"""Local web server for the game:  python serve.py [port]   then open http://localhost:8123

Browsers refuse to load ES modules from file://, so the game needs a server. Windows often has the wrong
MIME type for .js in the registry, so the types are set here.
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.css': 'text/css', '.html': 'text/html'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
    root = str(Path(__file__).resolve().parent)
    print('DKill: http://localhost:%d' % port, flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), partial(Handler, directory=root)).serve_forever()
