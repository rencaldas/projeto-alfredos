// Serve a versão compilada (dist/) só neste computador, em http://127.0.0.1:4173.
// Rotas do app (/caixa, /m/:id...) caem no index.html; arquivos com hash ficam em cache.
// Com --background, reabre a si mesmo sem janela e sai (usado no atalho de logon do Windows).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.argv.includes('--background')) {
  const args = process.argv.slice(1).filter((arg) => arg !== '--background');
  spawn(process.execPath, args, { detached: true, windowsHide: true, stdio: 'ignore' }).unref();
  process.exit(0);
}

const ROOT = fileURLToPath(new URL('./dist/', import.meta.url));
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 4173;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY'
};

async function resolveFile(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const target = normalize(join(ROOT, decoded));
  if (!target.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) return null;
  try {
    const info = await stat(target);
    if (info.isFile()) return target;
  } catch { /* cai no index.html abaixo */ }
  return null;
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { ...HEADERS, Allow: 'GET, HEAD' }).end();
    return;
  }
  const { pathname } = new URL(req.url ?? '/', `http://${HOST}`);
  const file = (await resolveFile(pathname)) ?? (extname(pathname) ? null : join(ROOT, 'index.html'));
  if (!file) {
    res.writeHead(404, { ...HEADERS, 'Content-Type': TYPES['.txt'] }).end('Não encontrado');
    return;
  }
  try {
    const body = await readFile(file);
    const hashed = file.includes(`${sep}assets${sep}`) && /-[\w-]{8,}\.\w+$/.test(file);
    res.writeHead(200, {
      ...HEADERS,
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache'
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(500, { ...HEADERS, 'Content-Type': TYPES['.txt'] }).end('Rode "npm run build" antes.');
  }
});

server.listen(PORT, HOST, () => console.log(`Alfredos em http://${HOST}:${PORT}`));
