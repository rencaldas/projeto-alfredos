// Service worker da PWA: deixa a casca do app abrir sem rede e acelera as visitas.
// Nunca guarda respostas do Supabase nem de outros domínios: as mensagens vêm sempre da rede.
const CACHE = 'alfredos-shell-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/assets/alfredo.webp', '/assets/secretario.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function fromNetwork(request, cacheKey = request) {
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(cacheKey, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Páginas: rede primeiro, para pegar a versão nova; sem rede, a casca guardada.
  if (request.mode === 'navigate') {
    event.respondWith(fromNetwork(request, '/').catch(async () => (await caches.match('/')) ?? Response.error()));
    return;
  }

  // Arquivos com hash no nome nunca mudam: cache primeiro.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(request).then((hit) => hit ?? fromNetwork(request)));
  }
});
