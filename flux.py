"""Local dashboard. All imports are processed in memory."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from analysis_csv import number, parse

BASE = Path(__file__).resolve().parent
BINARY = BASE / ('traffic.exe' if os.name == 'nt' else 'traffic')
FILES = {'/': 'dashboard/index.html', '/app.js': 'dashboard/app.js', '/style.css': 'dashboard/style.css',
         '/workspace.js': 'dashboard/workspace.js', '/workspace.css': 'dashboard/workspace.css',
         '/InterVariable.woff2': 'dashboard/InterVariable.woff2', '/iskcon-map.svg': 'dashboard/iskcon-map.svg',
         '/iskcon.csv': 'dashboard/iskcon.csv', '/jashoda.csv': 'dashboard/jashoda.csv',
         '/cameras.csv': 'dashboard/cameras.csv',
         '/nehrunagar.json': 'dashboard/nehrunagar.json', '/match.js': 'dashboard/match.js',
         '/analysis.js': 'dashboard/analysis.js', '/junction.js': 'dashboard/junction.js',
         '/street.js': 'dashboard/street.js', '/history.csv': 'dashboard/history.csv',
         '/roads.js': 'dashboard/roads.js', '/roads.csv': 'dashboard/roads.csv',
         '/sample.csv': 'dashboard/sample.csv', '/counts.csv': 'counts.csv', '/nehrunagar.csv': 'nehrunagar.csv'}
TYPES = {'.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.html': 'text/html', '.js': 'text/javascript', '.json':'application/json', '.css': 'text/css', '.csv': 'text/csv'}


def compare(body):
    if not BINARY.exists():
        raise ValueError('Build the C++ simulator first. See the README for the compiler command.')
    single = body['single'] is True
    sides = ['1N','1E','1S','1W'] if single else ['1N','1W','2N','2E','3S','3W','4S','4E']
    rates = body['rates']
    if set(rates) != set(sides) or len(body['fixed']) != 4:
        raise ValueError('Check the approach list and four green times.')
    lines = ['single'] if single else []
    lines.append('headway,' + str(number(str(body['headway']), 1, 10)))
    lines.append('fixed,' + ','.join(str(number(str(x), 5, 180)) for x in body['fixed']))
    for j, s in sides:
        lines.append(f'{j},{s},{number(str(rates[j+s]), 0, 3600)}')
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / 'scenario.csv'
        path.write_text('\n'.join(lines), encoding='ascii')
        result = subprocess.run([str(BINARY), 'bench', path.name], cwd=folder, capture_output=True,
                                text=True, timeout=30, check=True)
    output = []
    for row in result.stdout.splitlines()[2:]:
        name, *values = row.split()
        if len(values) != 5:
            raise ValueError('Unexpected simulator output. Rebuild the binary.')
        output.append([name, *map(float, values)])
    if len(output) != 3:
        raise ValueError('The simulator rejected the scenario.')
    return output


class Handler(BaseHTTPRequestHandler):
    def send_bytes(self, content, mime, status=200):
        self.send_response(status)
        self.send_header('Content-Type', mime if mime.startswith('font/') else mime + '; charset=utf-8')
        self.send_header('Content-Length', str(len(content)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'self'; connect-src 'self' https://overpass-api.de; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        route = self.path.split('?')[0]
        if route not in FILES:
            return self.send_error(404)
        path = BASE / FILES[route]
        self.send_bytes(path.read_bytes(), TYPES[path.suffix])

    def do_POST(self):
        port = self.server.server_port
        if self.headers.get('Host') not in (f'localhost:{port}', f'127.0.0.1:{port}') or self.headers.get('X-Flux') != '1':
            return self.send_error(403)
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 10 * 1024**2:
                raise ValueError('Choose a non-empty CSV up to 10 MB.')
            data = self.rfile.read(size)
            if self.path == '/analyze':
                result = parse(data)
            elif self.path == '/compare':
                result = compare(json.loads(data))
            else:
                return self.send_error(404)
            self.send_bytes(json.dumps(result).encode(), 'application/json')
        except ValueError as exc:
            self.send_bytes(str(exc).encode(), 'text/plain', 400)
        except (KeyError, TypeError, AttributeError, OSError, subprocess.SubprocessError):
            self.send_bytes(b'Unable to run the simulation. Check the inputs and build.', 'text/plain', 400)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8090)
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    print(f'Flux is running at http://127.0.0.1:{server.server_port}', flush=True)
    server.serve_forever()
