const CACHE_NAME = 'tradess-offline-shell-v2';
const APP_URL = new URL('./', self.registration.scope).href;
const INDEX_URL = new URL('index.html', self.registration.scope).href;
const CDN_HOSTS = new Set(['unpkg.com', 'cdn.jsdelivr.net']);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.add(new Request(INDEX_URL, {cache: 'reload'}));
    // Preload the two runtime libraries needed to render the app while offline.
    for (const url of [
      'https://unpkg.com/lightweight-charts@4.2.2/dist/lightweight-charts.standalone.production.js',
      'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js'
    ]) {
      try {
        const response = await fetch(url, {mode: 'no-cors'});
        if (response && (response.ok || response.type === 'opaque')) await cache.put(url, response);
      } catch (_) {}
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('tradess-offline-shell-') && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (CDN_HOSTS.has(url.hostname) && request.destination === 'script') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response && (response.ok || response.type === 'opaque')) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        const saved = await cache.match(request);
        if (saved) return saved;
        return new Response('Required app library is not available offline.', {status: 503});
      }
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(INDEX_URL, response.clone());
        return response;
      } catch (_) {
        return (await cache.match(INDEX_URL)) || (await cache.match(APP_URL)) || new Response('TRADE-SS is not available offline yet. Open it once while connected to the internet.', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const saved = await cache.match(request);
    if (saved) return saved;
    try {
      const response = await fetch(request);
      if (response && response.ok) await cache.put(request, response.clone());
      return response;
    } catch (_) {
      return new Response('', {status: 504, statusText: 'Offline'});
    }
  })());
});
