import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const host = '127.0.0.1';
const port = 4173;
const file = (path) => fileURLToPath(new URL(path, import.meta.url));

// Lista fechada de rotas: o servidor nunca lê um caminho vindo da URL.
const routes = {
  '/': { path: file('./index.html'), type: 'text/html; charset=utf-8' },
  '/index.html': { path: file('./index.html'), type: 'text/html; charset=utf-8' },
  '/assets/secretario.png': { path: file('./assets/secretario.png'), type: 'image/png' },
  '/assets/alfredo.webp': { path: file('./assets/alfredo.webp'), type: 'image/webp' }
};

createServer(async (request, response) => {
  const route = request.method === 'GET' && Object.hasOwn(routes, request.url) ? routes[request.url] : undefined;
  if (!route) {
    response.writeHead(404).end();
    return;
  }

  try {
    const body = await readFile(route.path);
    response.writeHead(200, { 'content-type': route.type });
    response.end(body);
  } catch {
    response.writeHead(500).end('Não foi possível abrir o protótipo.');
  }
}).listen(port, host, () => {
  console.log(`Protótipo: http://${host}:${port}`);
});
