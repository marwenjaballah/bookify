const CACHE_NAME = 'bookify-offline-v2';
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
  const isSameOrigin = url.origin === self.location.origin;

  // Never intercept sw.js itself so browsers always check for updates
  if (isSameOrigin && url.pathname === '/sw.js') return;

  const isTesseractAsset =
    url.hostname.includes('jsdelivr.net') ||
    url.hostname.includes('tessdata') ||
    url.pathname.endsWith('.traineddata.gz') ||
    url.pathname.endsWith('.wasm');

  if (!isSameOrigin && !isTesseractAsset) return;

  // 1. Network-First for page navigations / HTML so online users always get the latest deployment
  if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((c) => c || caches.match('/')))
    );
    return;
  }

  // 2. Cache-First for immutable Next.js hashed chunks & Tesseract WASM/traineddata
  if ((isSameOrigin && url.pathname.startsWith('/_next/static/')) || isTesseractAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // 3. Stale-While-Revalidate for other same-origin files (icons, manifest, pdf.worker.min.mjs)
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
