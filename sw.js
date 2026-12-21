// From vista@03b1f18 sw.js; changes: scope cache entries to this app and its public dependencies.
const CACHE = 'glc-visual-v1';
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !(request.url.startsWith(self.registration.scope) ||
      request.url.startsWith('https://cdn.jsdelivr.net/'))) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    let response;
    try {
      response = await fetch(request);
    } catch (error) {
      const cached = await cache.match(request);
      if (cached) return cached;
      throw error;
    }
    if (response.ok && ['basic', 'cors'].includes(response.type)) {
      event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
    }
    return response;
  })());
});
