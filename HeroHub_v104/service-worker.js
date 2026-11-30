// Bump cache name to force service worker to fetch updated assets for the v104 light tool icon contrast.
// Updated cache name for v104 light tool icon contrast.  Bumping the
// version ensures browsers download the latest navigation assets and avoid stale
// cached files.  See index.html for matching version strings.
const CACHE_NAME = 'hero-hub-6.1.104-v104-light-tool-icons';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/main.css?v=6.1.104-v104-light-tool-icons',
  '/css/section-2.css?v=6.1.104-v104-light-tool-icons',
  '/css/section-3.css?v=6.1.104-v104-light-tool-icons',
  '/js/config.js?v=6.1.104-v104-light-tool-icons',
  '/js/preload.js?v=6.1.104-v104-light-tool-icons',
  '/js/app.js?v=6.1.104-v104-light-tool-icons',
  '/js/auth.js?v=6.1.104-v104-light-tool-icons',
  '/js/firebase-module.js?v=6.1.104-v104-light-tool-icons',
  '/assets/hero-hub.png', '/assets/hero-hub.webp', '/assets/icon-192.png', '/assets/icon-512.png',
  '/assets/splash-640x1136.png', '/assets/splash-750x1334.png', '/assets/splash-828x1792.png', '/assets/splash-1125x2436.png', '/assets/splash-1170x2532.png', '/assets/splash-1179x2556.png', '/assets/splash-1242x2688.png', '/assets/splash-1284x2778.png', '/assets/splash-1290x2796.png', '/assets/splash-1536x2048.png', '/assets/splash-1620x2160.png', '/assets/splash-1668x2224.png', '/assets/splash-1668x2388.png', '/assets/splash-2048x2732.png',
  '/manifest.json?v=6.1.104-v104-light-tool-icons'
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

// Hero Hub 5.7.20-rest-auth-token-prep: iOS PWA launch stability fix


// Hero Hub v93: connected mobile accordion headers for dashboard dropdown sections.

// Hero Hub v93: professional mobile dashboard polish so load and navigation states match.
