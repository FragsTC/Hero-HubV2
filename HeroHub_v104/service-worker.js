// Bump the cache name with every release so phones fetch the new files. Matches HERO_HUB_VERSION in index.html.
const CACHE_NAME = 'hero-hub-8.0.0-materialm';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/main.css?v=8.0.0-materialm',
  '/css/section-2.css?v=8.0.0-materialm',
  '/css/section-3.css?v=8.0.0-materialm',
  '/js/config.js?v=8.0.0-materialm',
  '/js/preload.js?v=8.0.0-materialm',
  '/js/app.js?v=8.0.0-materialm',
  '/js/auth.js?v=8.0.0-materialm',
  '/js/timeoff.js?v=8.0.0-materialm',
  '/js/hub-db.js?v=8.0.0-materialm',
  '/js/icons.js?v=8.0.0-materialm',
  '/js/ui.js?v=8.0.0-materialm',
  '/js/layout.js?v=8.0.0-materialm',
  '/css/theme.css?v=8.0.0-materialm',
  '/assets/hero-hub.png', '/assets/hero-hub.webp', '/assets/icon-192.png', '/assets/icon-512.png',
  '/assets/splash-640x1136.png', '/assets/splash-750x1334.png', '/assets/splash-828x1792.png', '/assets/splash-1125x2436.png', '/assets/splash-1170x2532.png', '/assets/splash-1179x2556.png', '/assets/splash-1242x2688.png', '/assets/splash-1284x2778.png', '/assets/splash-1290x2796.png', '/assets/splash-1536x2048.png', '/assets/splash-1620x2160.png', '/assets/splash-1668x2224.png', '/assets/splash-1668x2388.png', '/assets/splash-2048x2732.png',
  '/manifest.json?v=8.0.0-materialm'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS)).catch(err => console.warn('Hero Hub cache install skipped:', err)));
  // Do NOT skipWaiting: let the new worker wait and take over on the next
  // launch. Taking control mid-session (with clients.claim) caused a visible
  // flash/repaint on iOS. Version-query strings still fetch fresh assets.
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
    // Do NOT call clients.claim(): the active page keeps its current controller
    // until the next launch, which avoids a mid-session flash on iOS.
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'HERO_HUB_CLEAR_OLD_CACHES') {
    event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))));
  }
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const request = event.request;
  // Only this site's own files are cached. Database and other services' responses (Supabase, weather) always go to
  // the network, so nobody is shown stale or someone else's data from the cache.
  if (new URL(request.url).origin !== self.location.origin) return;
  const isNavigation = request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html');

  if (isNavigation) {
    // Network-first for navigations: always try to load the freshest index.html
    // when online, falling back to cache only when offline. This prevents the
    // app from being stuck on a stale cached shell after a deploy.
    event.respondWith(
      fetch(request).then(response => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put('/index.html', copy.clone());
            cache.put('/', copy.clone());
          }).catch(() => null);
        }
        return response;
      }).catch(() => caches.match('/index.html').then(c => c || caches.match('/')))
    );
    return;
  }

  event.respondWith(
    fetch(request, { cache: 'reload' })
      .then(response => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => null);
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});

