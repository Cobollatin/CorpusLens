// Serves the static export the way Vercel does, by the rules in vercel.json, and answers the API
// calls with the responses that were recorded from the real API. Nothing here leaves the machine.
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const site = join(root, 'out');
const recorded = (name) => readFileSync(join(root, 'testing/api', `${name}.json`), 'utf8');
const chapters = readdirSync(join(root, 'testing/api')).map((name) => name.replace(/\.json$/, ''));
const { redirects, headers } = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
const everywhere = Object.fromEntries(headers[0].headers.map(({ key, value }) => [key, value]));

const types = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const searches = {
  'E John 3:16': 'search-citation-en',
  'S Juan 3:16': 'search-citation-es',
  'E love that never ends': 'search-keyword-en',
  'S amor de Dios por el mundo': 'search-keyword-es',
  'E anxious about tomorrow': 'search-fallback-en',
  'S angustia por el mañana': 'search-fallback-es',
};

async function answerApi(request, response, pathname) {
  const json = (status, name) =>
    response
      .writeHead(status, { ...everywhere, 'Content-Type': 'application/json' })
      .end(recorded(name));
  if (pathname === '/api/v1/search' && request.method === 'POST') {
    let body = '';
    for await (const chunk of request) body += chunk;
    const { language, query } = JSON.parse(body);
    return json(200, searches[`${language} ${query}`] ?? 'search-empty');
  }
  const chapter = pathname.replace('/api/v1/chapters/', 'chapter-').replaceAll('/', '-');
  return chapters.includes(chapter) ? json(200, chapter) : json(404, 'chapter-missing');
}

function read(pathname) {
  // cleanUrls: /en is en.html
  for (const candidate of [pathname, `${pathname}.html`]) {
    try {
      const path = join(site, normalize(candidate));
      if (!path.startsWith(site)) return;
      return {
        body: readFileSync(path),
        type: types[extname(path)] ?? 'application/octet-stream',
      };
    } catch {
      // Try the next name.
    }
  }
}

const port = Number(process.env.PORT ?? 8891);
createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  if (pathname.startsWith('/api/')) return void answerApi(request, response, pathname);

  const redirect = redirects.find(
    ({ source, has = [] }) =>
      source === pathname &&
      has.every(({ key, value }) =>
        new RegExp(`^${value}$`).test(request.headers[key.toLowerCase()] ?? ''),
      ),
  );
  if (redirect) return void response.writeHead(307, { Location: redirect.destination }).end();

  const file = read(pathname);
  const { body, type } = file ?? read('/404');
  response.writeHead(file ? 200 : 404, { ...everywhere, 'Content-Type': type }).end(body);
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
