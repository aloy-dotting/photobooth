/* Service worker: caches the app shell + assets so the booth works offline
   once it has been opened once. Bump CACHE_VERSION whenever assets change. */
const CACHE_VERSION = 'photobooth-v56';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/config.js',
  './js/app.js',
  './vendor/mp4-muxer.js',
  './manifest.webmanifest',
  './assets/stamp.png',
  './assets/video-bg.png',
  './assets/cursor.gif',
  './assets/frames/classic.png',
  './assets/frames/ghost.png',
  './assets/stamp-ghost.png',
  './assets/pokemon/oshawott.png',
  './assets/pokemon/oshawott-guide.png',
  './assets/pokemon/oshawott-icon.png',
  './assets/pokemon/rowlet-icon.png',
  './assets/pokemon/eevee-icon.png',
  './assets/pokemon/eevee.png',
  './assets/pokemon/eevee-guide.png',
  './assets/pokemon/rowlet.png',
  './assets/pokemon/gengar.png',
  './assets/pokemon/mimikyu.png',
  './assets/pokemon/mimikyu-icon.png',
  './assets/pokemon/maushold.png',
  './assets/pokemon/maushold-icon.png',
  './assets/pokemon/gengar-icon.png',
  './assets/pokemon/tinkaton frame.png',
  './assets/pokemon/tinkaton-icon.png',
  './assets/pokemon/wooper.png',
  './assets/pokemon/wooper-icon.png',
  './assets/pokemon/psyduck.png',
  './assets/pokemon/psyduck-icon.png',
  './assets/fonts/SmoothMarker.ttf',
  './assets/fonts/Pixellari.ttf',
  './assets/fonts/pixelify-sans-latin-400-normal.woff2',
  './assets/fonts/pixelify-sans-latin-600-normal.woff2',
  './assets/fonts/pixelify-sans-latin-700-normal.woff2',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first, fall back to cache (so updates are picked up when online).
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_VERSION).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
