import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const host = '127.0.0.1';
const port = 4173;
const indexPath = fileURLToPath(new URL('./index.html', import.meta.url));
const secretaryImagePath = fileURLToPath(new URL('./assets/secretario.png', import.meta.url));

createServer(async (request, response) => {
  if (request.method !== 'GET' || !['/', '/index.html', '/assets/secretario.png'].includes(request.url)) {
    response.writeHead(404).end();
    return;
  }

  try {
    const isImage = request.url === '/assets/secretario.png';
    const body = await readFile(isImage ? secretaryImagePath : indexPath);
    response.writeHead(200, { 'content-type': isImage ? 'image/png' : 'text/html; charset=utf-8' });
    response.end(body);
  } catch {
    response.writeHead(500).end('Não foi possível abrir o protótipo.');
  }
}).listen(port, host, () => {
  console.log(`Protótipo: http://${host}:${port}`);
});
