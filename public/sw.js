const CACHE_NAME = 'print-amir-cache-v3';
const IMAGE_CACHE_NAME = 'print-amir-images-v3';
const VALID_CACHES = [CACHE_NAME, IMAGE_CACHE_NAME];

const APP_SHELL = [
  '/manifest.json',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

function isProductionEnv() {
  const host = self.location.hostname;
  return (
    host !== 'localhost' &&
    host !== '127.0.0.1' &&
    !host.startsWith('192.168.') &&
    !host.startsWith('10.')
  );
}

// registerType: 'autoUpdate' + skipWaiting: true
self.addEventListener('install', (event) => {
  self.skipWaiting();
  if (!isProductionEnv()) return;

  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(APP_SHELL).catch(() => {
        // Ignore individual asset failure
      })
    )
  );
});

// clientsClaim: true + cleanupOutdatedCaches: true
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (!VALID_CACHES.includes(key)) {
              return caches.delete(key);
            }
            return Promise.resolve();
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (!isProductionEnv()) return;

  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept local print bridge or LAN printer portals
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return;
  if (/^192\.168\./.test(url.hostname) || /^10\./.test(url.hostname)) return;

  if (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return;
  }

  // CRITICAL FOR MOBILE PWA & UPDATES:
  // Navigation / index.html / manifest / sw MUST use NetworkFirst so mobile never loads stale HTML pointing to deleted JS chunks.
  const isNavigationOrShell =
    request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/manifest.webmanifest';

  if (isNavigationOrShell) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, clone))
              .catch(() => {});
          }
          return networkResponse;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match('/index.html'))
        )
    );
    return;
  }

  // External images or static media: CacheFirst in production with strict statuses: [200]
  const isImageRequest =
    request.destination === 'image' ||
    /\.(png|jpg|jpeg|webp|svg|ico)$/i.test(url.pathname) ||
    url.hostname.includes('ibb.co');

  if (isImageRequest) {
    event.respondWith(
      caches.open(IMAGE_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                const clone = networkResponse.clone();
                cache.put(request, clone).catch(() => {});
              }
              return networkResponse;
            })
            .catch(() => cached || new Response('', { status: 504 }));
        })
      )
    );
    return;
  }

  // Hashed immutable JS/CSS/MJS/WOFF2 build assets: CacheFirst with strict statuses: [200]
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, responseClone))
              .catch(() => {});
          }
          return networkResponse;
        })
        .catch(() => new Response('Offline', { status: 503, statusText: 'Offline' }));
    })
  );
});
