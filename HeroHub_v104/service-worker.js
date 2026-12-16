// Bump the cache name with every release so phones fetch the new files. Matches HERO_HUB_VERSION in index.html.
const CACHE_NAME = 'hero-hub-8.76.108-materialm';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/materialm.css?v=8.76.108-materialm',
  '/js/error-report.js?v=8.76.108-materialm',
  '/js/vendor/supabase.min.js?v=8.76.108-materialm',
  '/js/vendor/gsap.min.js?v=8.76.108-materialm',
  '/js/vendor/Flip.min.js?v=8.76.108-materialm',
  '/js/hq-motion.js?v=8.76.108-materialm',
  '/js/hq-pagefade.js?v=8.76.108-materialm',
  '/js/config.js?v=8.76.108-materialm',
  '/js/preload.js?v=8.76.108-materialm',
  '/js/lazy.js?v=8.76.108-materialm',   // loads the pages below that few people open on first open; they stay precached
  '/js/app.js?v=8.76.108-materialm',
  '/js/weather-nws.js?v=8.76.108-materialm',
  '/js/auth.js?v=8.76.108-materialm',
  '/js/passkey.js?v=8.76.108-materialm',
  '/js/page-hero.js?v=8.76.108-materialm',
  '/js/timeoff.js?v=8.76.108-materialm',
  '/js/hub-db.js?v=8.76.108-materialm',
  '/js/outbox.js?v=8.76.108-materialm',
  '/js/icons.js?v=8.76.108-materialm',
  '/js/title-case.js?v=8.76.108-materialm',
  '/js/notice.js?v=8.76.108-materialm',
  '/js/ui.js?v=8.76.108-materialm',
  '/js/layout.js?v=8.76.108-materialm',
  '/js/hq-meniscus.js?v=8.76.108-materialm',
  '/js/m3.js?v=8.76.108-materialm',
  '/js/hq-ui.js?v=8.76.108-materialm',
  '/js/chat-media.js?v=8.76.108-materialm',
  '/js/truck-checklist.js?v=8.76.108-materialm',
  '/js/uniforms.js?v=8.76.108-materialm',
  '/js/team-admin.js?v=8.76.108-materialm',
  '/js/weather-card.js?v=8.76.108-materialm',
  '/js/uniforms-admin.js?v=8.76.108-materialm',
  '/js/uniforms-admin-ops.js?v=8.76.108-materialm',
  '/js/topbar-align.js?v=8.76.108-materialm',
  '/js/notify.js?v=8.76.108-materialm',
  '/js/hq-touch.js?v=8.76.108-materialm',
  '/js/hq-datepick.js?v=8.76.108-materialm',
  '/js/shop.js?v=8.76.108-materialm',
  '/js/fieldops.js?v=8.76.108-materialm',
  '/js/vendor/qrcode.js?v=8.76.108-materialm',
  '/js/asset-labels.js?v=8.76.108-materialm',
  '/js/asset-scan.js?v=8.76.108-materialm',
  '/js/shoutout.js?v=8.76.108-materialm',
  '/js/asset-simple.js?v=8.76.108-materialm',
  '/js/equip-requests.js?v=8.76.108-materialm',
  '/js/checks.js?v=8.76.108-materialm',
  '/js/ontime.js?v=8.76.108-materialm',
  '/js/ontime-checkin.js?v=8.76.108-materialm',
  '/js/demo/demo-boot.js?v=8.76.108-materialm',
  '/js/demo/demo-client.js?v=8.76.108-materialm',
  '/js/demo/demo-seed.js?v=8.76.108-materialm',
  '/js/demo/seed-people.js?v=8.76.108-materialm',
  '/js/demo/seed-boards.js?v=8.76.108-materialm',
  '/js/demo/seed-money.js?v=8.76.108-materialm',
  '/js/demo/seed-ops.js?v=8.76.108-materialm',
  '/js/demo/seed-uniforms.js?v=8.76.108-materialm',
  '/js/demo/seed-chat.js?v=8.76.108-materialm',
  '/js/demo/seed-ontime.js?v=8.76.108-materialm',
  '/js/demo/demo-ui.js?v=8.76.108-materialm',
  '/css/demo.css?v=8.76.108-materialm',
  '/js/bids.js?v=8.76.108-materialm',
  '/js/touchups.js?v=8.76.108-materialm',
  '/js/asset-trucks.js?v=8.76.108-materialm',
  '/js/supplies.js?v=8.76.108-materialm',
  '/js/content.js?v=8.76.108-materialm',
  '/js/calc.js?v=8.76.108-materialm',
  '/js/weather-days.js?v=8.76.108-materialm',
  '/js/reports.js?v=8.76.108-materialm',
  '/js/tech-month.js?v=8.76.108-materialm',
  '/js/dashboard.js?v=8.76.108-materialm',
  '/js/dash-desk.js?v=8.76.108-materialm',
  '/js/online-now.js?v=8.76.108-materialm',
  '/js/mob-dash.js?v=8.76.108-materialm',
  '/js/hq-hub.js?v=8.76.108-materialm',
  '/js/page-leaderboard.js?v=8.76.108-materialm',
  '/js/page-points.js?v=8.76.108-materialm',
  '/js/page-announcements.js?v=8.76.108-materialm',
  '/js/page-truck.js?v=8.76.108-materialm',
  '/js/field-data.js?v=8.76.108-materialm',
  '/js/field-tools.js?v=8.76.108-materialm',
  '/js/truck-repairs.js?v=8.76.108-materialm',
  '/js/truck-maint.js?v=8.76.108-materialm',
  '/js/field-inspect.js?v=8.76.108-materialm',
  '/js/page-quote.js?v=8.76.108-materialm',
  '/js/upsells.js?v=8.76.108-materialm',
  '/js/products.js?v=8.76.108-materialm',
  '/js/smjobs.js?v=8.76.108-materialm',
  '/js/smjobs-setup.js?v=8.76.108-materialm',
  '/js/cal-model.js?v=8.76.108-materialm',
  '/js/company-calendar.js?v=8.76.108-materialm',
  '/js/page-profiles.js?v=8.76.108-materialm',
  '/js/polish.js?v=8.76.108-materialm',
  '/js/settings.js?v=8.76.108-materialm',
  '/js/shop-tv.js?v=8.76.108-materialm',
  '/js/tv.js?v=8.76.108-materialm',     // the shop TV page's script and styles; tv.html itself is never cached (see fetch)
  '/css/tv.css?v=8.76.108-materialm',
  '/js/today.js?v=8.76.108-materialm',
  '/css/page-settings.css?v=8.76.108-materialm',
  '/css/passkey.css?v=8.76.108-materialm',
  '/css/page-hero.css?v=8.76.108-materialm',
  '/css/pgx-money.css?v=8.76.108-materialm',
  '/css/pgx-time.css?v=8.76.108-materialm',
  '/css/pgx-team.css?v=8.76.108-materialm',
  '/css/pgx-gear.css?v=8.76.108-materialm',
  '/css/pgx-work.css?v=8.76.108-materialm',
  '/css/polish.css?v=8.76.108-materialm',
  '/css/m3.css?v=8.76.108-materialm',
  '/css/equip-requests.css?v=8.76.108-materialm',
  '/css/checks.css?v=8.76.108-materialm',
  '/css/ontime.css?v=8.76.108-materialm',
  '/css/bids.css?v=8.76.108-materialm',
  '/css/touchups.css?v=8.76.108-materialm',
  '/css/desk.css?v=8.76.108-materialm',
  '/css/hq-hub.css?v=8.76.108-materialm',
  '/css/mob-dash.css?v=8.76.108-materialm',
  '/css/online-now.css?v=8.76.108-materialm',
  '/css/team.css?v=8.76.108-materialm',
  '/css/weather-card.css?v=8.76.108-materialm',
  '/css/uniforms.css?v=8.76.108-materialm',
  '/css/boards.css?v=8.76.108-materialm',
  '/js/boards.js?v=8.76.108-materialm',
  '/js/boards-item.js?v=8.76.108-materialm',
  '/css/boards-item.css?v=8.76.108-materialm',
  '/js/digest.js?v=8.76.108-materialm',
  '/css/page-digest.css?v=8.76.108-materialm',
  '/js/forms.js?v=8.76.108-materialm',
  '/css/page-forms.css?v=8.76.108-materialm',
  '/css/hq-ui.css?v=8.76.108-materialm',
  '/css/pgx-polish.css?v=8.76.108-materialm',
  '/css/pp-header-tabs.css?v=8.76.108-materialm',
  '/css/pp-fab.css?v=8.76.108-materialm',
  '/css/pp-lists.css?v=8.76.108-materialm',
  '/css/pp-rows.css?v=8.76.108-materialm',
  '/css/pp-cards.css?v=8.76.108-materialm',
  '/css/shop.css?v=8.76.108-materialm',
  '/css/pp-cards-admin.css?v=8.76.108-materialm',
  '/css/pp-cards-kit.css?v=8.76.108-materialm',
  '/css/pp-cards-field.css?v=8.76.108-materialm',
  '/css/pp-cards-score.css?v=8.76.108-materialm',
  '/css/pp-cards-time.css?v=8.76.108-materialm',
  '/css/pp-forms.css?v=8.76.108-materialm',
  '/css/pp-desk.css?v=8.76.108-materialm',
  '/css/hq-calm.css?v=8.76.108-materialm',
  '/css/hq-audit.css?v=8.76.108-materialm',
  '/css/hq-meniscus.css?v=8.76.108-materialm',
  '/js/boards-admin.js?v=8.76.108-materialm',
  '/js/workspace-model.js?v=8.76.108-materialm',
  '/js/workspace.js?v=8.76.108-materialm',
  '/css/workspace.css?v=8.76.108-materialm',
  '/css/page-leaderboard.css?v=8.76.108-materialm',
  '/css/page-announcements.css?v=8.76.108-materialm',
  '/css/page-timeoff.css?v=8.76.108-materialm',
  '/css/page-truck.css?v=8.76.108-materialm',
  '/css/page-field.css?v=8.76.108-materialm',
  '/css/page-quote.css?v=8.76.108-materialm',
  '/css/page-chat.css?v=8.76.108-materialm',
  '/css/upsells.css?v=8.76.108-materialm',
  '/css/products.css?v=8.76.108-materialm',
  '/css/smjobs.css?v=8.76.108-materialm',
  '/css/company-calendar.css?v=8.76.108-materialm',
  '/assets/window-hero-monogram.svg', '/assets/fonts/inter-latin-var.woff2',
  '/assets/hero-hq-icon.svg', '/assets/hero-hq-mark-white.svg', '/assets/window-hero-wordmark-white.svg', '/assets/favicon.svg', '/assets/apple-touch-icon.png', '/assets/icon-192.png', '/assets/icon-512.png',
  '/assets/splash-640x1136.png', '/assets/splash-750x1334.png', '/assets/splash-828x1792.png', '/assets/splash-1125x2436.png', '/assets/splash-1170x2532.png', '/assets/splash-1179x2556.png', '/assets/splash-1242x2688.png', '/assets/splash-1284x2778.png', '/assets/splash-1290x2796.png', '/assets/splash-1536x2048.png', '/assets/splash-1620x2160.png', '/assets/splash-1668x2224.png', '/assets/splash-1668x2388.png', '/assets/splash-2048x2732.png',
  '/manifest.json?v=8.76.108-materialm'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS)).catch(err => console.warn('Hero HQ cache install skipped:', err)));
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

// The app asks for the icon number here too, so it's set from both places iOS reads it.
self.addEventListener('message', event => {
  const d = event.data;
  if (d && d.type === 'hh-badge' && self.navigator && 'setAppBadge' in self.navigator) {
    const n = Number(d.n) || 0;
    event.waitUntil((n > 0 ? self.navigator.setAppBadge(n) : self.navigator.clearAppBadge()).catch(() => null));
  }
});
self.addEventListener('message', event => {
  // The page asks a waiting worker to take over at a moment nobody is looking (app just opened, or in the background).
  if (event.data && event.data.type === 'HERO_HUB_SKIP_WAITING') { self.skipWaiting(); return; }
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
  // The shop TV page (tv.html) always comes from the network and is never cached: it is a different page from the
  // app, so the cached index.html must not stand in for it, and its HTML must never be stored as the app's page.
  const reqPath = new URL(request.url).pathname;
  if (reqPath === '/tv.html' || reqPath === '/tv' || reqPath === '/tv/' || reqPath.startsWith('/tv.html')) return;
  const isNavigation = request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html');

  if (isNavigation) {
    // Stale-while-revalidate for the page itself: the copy on the phone opens at once (no waiting on a weak signal),
    // and a fresh copy is fetched in the background. The first-ever visit, with nothing cached yet, waits for the
    // network; with no network and no copy the browser shows its offline page.
    // A release changes the version in index.html and here. The background copy is stored only when it is the same
    // version as this worker, so the cached page always matches the cached scripts and styles (offline keeps working).
    // A newer version instead makes this worker check for its replacement; the new worker precaches the new page and
    // takes over when the app is next closed, so the release shows on the launch after that.
    const network = fetch(request);
    event.waitUntil(network.then(response => {
      if (!response || response.status !== 200) return null;
      return response.clone().text().then(html => {
        const m = /HERO HUB BUILD VERSION:\s*([^\s<]+)/.exec(html);
        if (m && CACHE_NAME !== 'hero-hub-' + m[1]) return self.registration.update().catch(() => null);
        const page = () => new Response(html, { status: 200, statusText: 'OK', headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        return caches.open(CACHE_NAME).then(cache => Promise.all([cache.put('/index.html', page()), cache.put('/', page())]));
      });
    }).catch(() => null));
    event.respondWith(
      caches.match('/index.html').then(c => c || caches.match('/')).then(cached => {
        if (cached) return cached;
        return network.catch(() => Response.error());
      })
    );
    return;
  }

  const url = new URL(request.url);
  // Versioned files (js/app.js?v=8.76.108-materialm) never change under the same name: a release gives them a new one.
  // So they come straight from the phone once downloaded, instead of being downloaded again on every launch.
  if (url.searchParams.has('v')) {
    event.respondWith(
      caches.match(request).then(hit => hit || fetch(request).then(response => {
        if (response && response.status === 200) { const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => null); }
        return response;
      }))
    );
    return;
  }

  // Everything else of ours (images, icons): show the copy on the phone straight away and refresh it in the background.
  event.respondWith(
    caches.match(request).then(hit => {
      const update = fetch(request).then(response => {
        if (response && response.status === 200) { const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => null); }
        return response;
      }).catch(() => hit);
      return hit || update;
    })
  );
});


// ---------- phone notifications (Web Push from the hub-push Edge Function) ----------
// The payload is { id, title, body, url, tag, unread }; url is an in-app place such as "#timeoff" or "#teamchat:jobs".
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'Hero HQ';
  const show = self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/assets/icon-192.png',
    badge: '/assets/icon-192.png',
    tag: data.tag || ('hero-hub-' + (data.id || Date.now())),
    renotify: true,
    data: { url: data.url || '#', id: data.id || null }
  });
  const badge = (self.navigator && 'setAppBadge' in self.navigator && Number(data.unread) > 0)
    ? self.navigator.setAppBadge(Number(data.unread)).catch(() => null) : Promise.resolve();
  event.waitUntil(Promise.all([show, badge]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const d = event.notification.data || {};
  const url = typeof d.url === 'string' && d.url.charAt(0) === '#' ? d.url : '#';
  event.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const mine = all.find(c => new URL(c.url).origin === self.location.origin);
    if (mine) {
      // The open app moves to the place itself (js/notify.js), without a reload.
      mine.postMessage({ type: 'HERO_HUB_OPEN', url, id: d.id });
      try { await mine.focus(); } catch (e) {}
      return;
    }
    // No window open: start the app at the place; js/notify.js reads the hash after sign-in.
    await clients.openWindow('/' + url);
  })());
});
