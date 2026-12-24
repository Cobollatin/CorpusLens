import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';

const root = resolve('dist/web/browser');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
};
createServer((request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url || '/', 'http://127.0.0.1').pathname);
    if (pathname.startsWith('/api/')) {
      response.writeHead(404).end('No service in the browser verification container.');
      return;
    }
    const requested = resolve(root, '.' + pathname);
    if (requested !== root && !requested.startsWith(root + sep)) {
      response.writeHead(400).end();
      return;
    }
    const file =
      existsSync(requested) && statSync(requested).isFile()
        ? requested
        : resolve(root, 'index.html');
    response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    createReadStream(file).pipe(response);
  } catch {
    response.writeHead(400).end();
  }
}).listen(8891, '127.0.0.1');
