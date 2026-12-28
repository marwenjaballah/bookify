const CACHE_NAME = 'bookify-offline-v1';
const STATIC_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/pdf.worker.min.mjs',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Only cache same-origin requests and Tesseract traineddata/wasm CDN assets for offline reuse
  const isSameOrigin = url.origin === self.location.origin;
  const isTesseractAsset =
    url.hostname.includes('jsdelivr.net') ||
    url.hostname.includes('tessdata') ||
    url.pathname.endsWith('.traineddata.gz') ||
    url.pathname.endsWith('.wasm');

  if (!isSameOrigin && !isTesseractAsset) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (!response || response.status !== 200) return response;
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => cached || new Response('Offline', { status: 503 }));
    })
  );
});
