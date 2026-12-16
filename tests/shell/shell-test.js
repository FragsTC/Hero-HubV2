// The built app (HeroHub_v104/dist): Vite build + React shell. Step 0 and Step 1 of the React move.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/shell/shell-test.js [case,...]
// OLD_DIST=<folder with an earlier build> also runs the "phone already has the old version" case.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8871);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
function check(c, m) { if (!c) throw new Error(m); }

// A static server with the same rewrites as vercel.json. server.root can be swapped to act out a new deploy.
function serve(port, root) {
  const s = { root };
  s.http = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/tv') p = '/tv.html';
    else if (!/\.[^/]*$/.test(p)) p = '/index.html';
    const f = path.join(s.root, p);
    if (!f.startsWith(s.root) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => s.http.listen(port, '127.0.0.1', () => r(s)));
}
async function open(browser, url, opts = {}) {
  const ctx = opts.context || await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, serviceWorkers: opts.sw ? 'allow' : 'block' });
  const page = await ctx.newPage(), errors = [], requests = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Hero HQ: .* failed|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('request', r => requests.push(r.url()));
  page.on('dialog', d => d.accept());
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(opts.wait || 1500);
  return { ctx, page, errors, requests, close: () => ctx.close() };
}
const visibleScreen = page => page.evaluate(() => { const s = [...document.querySelectorAll('.screen')].find(x => x.style.display !== 'none' && x.offsetParent !== null); return s && s.id; });

const CASES = {
  // The demo opens, the shell starts, the legacy app is untouched and nothing reaches Supabase.
  async demo_loads(browser, base) {
    const d = await open(browser, base + '?demo');
    const st = await d.page.evaluate(() => ({
      ready: hqShell.ready, err: hqShell.error && String(hqShell.error), ver: window.HERO_HUB_VERSION,
      user: hqShell.user() && hqShell.user().uid, legacy: window.authUser && window.authUser.uid,
      root: !!document.getElementById('hq-react-root'), rootHidden: document.getElementById('hq-react-root').hidden,
      bridged: hqShell.goToBridged(), hash: location.hash, goTo: typeof window.goTo, mod: document.querySelectorAll('head script[type=module][src^="/app/main-"]').length
    }));
    const screen = await visibleScreen(d.page);
    await d.close();
    check(st.ready && !st.err, 'shell not ready: ' + st.err);
    check(st.legacy && st.user === st.legacy, 'auth not mirrored: ' + st.user + ' vs ' + st.legacy);
    check(st.root && st.rootHidden, 'react root should exist and be hidden');
    check(!st.bridged, 'goTo bridge should be off until a React screen exists');
    check(st.mod === 1, 'module tag count ' + st.mod);
    check(screen === 'home', 'screen ' + screen);
    check(!d.errors.length, d.errors.join(' | '));
    check(!d.requests.some(u => /supabase\.co/.test(u)), 'contacted Supabase');
  },
  // Lazy-loaded pages (js/lazy.js) still arrive from their own files.
  async lazy_pages(browser, base) {
    const d = await open(browser, base + '?demo');
    for (const id of ['boards', 'points', 'teamchat', 'calendar']) {
      await d.page.evaluate(i => window.goTo(i), id); await d.page.waitForTimeout(1200);
      check(await visibleScreen(d.page) === id, 'did not open ' + id);
    }
    const lazy = d.requests.filter(u => /\/js\/[^?]+\.js\?v=/.test(u)).length;
    await d.close();
    check(lazy > 20, 'few versioned scripts: ' + lazy);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The router leaves every legacy address alone.
  async deep_links(browser, base) {
    let d = await open(browser, base + '?demo#points', { wait: 2500 });
    check(await visibleScreen(d.page) === 'points', '#points opened ' + await visibleScreen(d.page));
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
    d = await open(browser, base + '?demo#boards?item=nope', { wait: 2500 });
    check(await visibleScreen(d.page) === 'boards', '#boards?item opened ' + await visibleScreen(d.page));
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
    d = await open(browser, base + '?demo#asset=NOPE-1', { wait: 2500 });
    const cls = await d.page.evaluate(() => ['#asset=T1', '#points', '#type=recovery&access_token=x', '#boards?item=9', '#teamchat:dm-1', '#/__shell', '#/nope', ''].map(h => { const c = hqShell.classifyHash(h); return c.kind + ':' + (c.name || c.path || ''); }));
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
    check(cls.join(',') === 'legacy:asset,legacy:screen,legacy:auth,legacy:board-item,legacy:screen,react:/__shell,react:/nope,none:', 'classify ' + cls.join(','));
  },
  // #/__shell shows the status page; closing it returns to the app with a clean address.
  async shell_status(browser, base) {
    const d = await open(browser, base + '?demo#/__shell');
    const rows = await d.page.evaluate(() => { const o = {}; document.querySelectorAll('[data-shell-row]').forEach(r => o[r.getAttribute('data-shell-row')] = r.textContent); return o; });
    check(Object.keys(rows).length >= 6, 'status rows ' + JSON.stringify(rows));
    await d.page.screenshot({ path: path.join(__dirname, 'shots', 'shell-status.png') });
    // Live checks run as the demo person against the demo data: every row answers, and the test preference is gone after.
    await d.page.click('[data-shell-run]');
    await d.page.waitForFunction(() => /Run again/.test(document.querySelector('[data-shell-run]').textContent), null, { timeout: 30000 });
    const live = await d.page.evaluate(async () => { const o = {}; document.querySelectorAll('[data-shell-row]').forEach(r => o[r.getAttribute('data-shell-row')] = r.lastChild.textContent); o._left = await hqPrefs.get('_shellcheck', true); return o; });
    await d.page.screenshot({ path: path.join(__dirname, 'shots', 'shell-status-live.png') });
    check(/Saved, read back, removed/.test(live['Save a preference']), 'prefs check: ' + live['Save a preference']);
    check(/rows$/.test(live['Start My Day, inspections, tool scans']) && live._left === undefined, 'live rows ' + JSON.stringify(live));
    await d.page.click('[data-shell-close]');
    await d.page.waitForTimeout(400);
    const after = await d.page.evaluate(() => ({ hash: location.hash, hidden: document.getElementById('hq-react-root').hidden, search: location.search }));
    await d.close();
    check(after.hidden && after.hash === '' && after.search === '?demo', 'after close ' + JSON.stringify(after));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A React page registered for a screen id opens through goTo, and goTo to a legacy screen leaves it.
  async react_screen_bridge(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(async () => {
      const flagsBefore = Object.keys(window.goTo).length;
      hqShell.registerScreen('zztest', function () { return 'React test page'; });
      window.goTo('zztest'); await new Promise(r => setTimeout(r, 400));
      const a = { hash: location.hash, hidden: document.getElementById('hq-react-root').hidden, text: document.getElementById('hq-react-root').textContent, bridged: hqShell.goToBridged(), flags: Object.keys(window.goTo).length >= flagsBefore };
      window.goTo('boards'); await new Promise(r => setTimeout(r, 1200));
      return { a, b: { hash: location.hash, hidden: document.getElementById('hq-react-root').hidden } };
    });
    const screen = await visibleScreen(d.page);
    await d.close();
    check(r.a.bridged && r.a.hash === '#/zztest' && !r.a.hidden && /React test page/.test(r.a.text), 'open ' + JSON.stringify(r.a));
    check(r.a.flags, 'goTo lost its flags');
    check(r.b.hidden && r.b.hash === '' && screen === 'boards', 'leave ' + JSON.stringify(r.b) + ' ' + screen);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Three features saving their own key at the same moment all keep their value.
  async prefs_one_owner(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(async () => {
      await Promise.all([hqPrefs.set('dash', { t: 1 }), hqPrefs.set('tiles', ['a', 'b']), hqPrefs.set('mdash', { order: ['x'], hidden: [] })]);
      const row = await HubDB.client.from('hub_user_prefs').select('data').eq('user_id', authUser.uid).maybeSingle();
      await hqPrefs.set('tiles', null);
      const row2 = await HubDB.client.from('hub_user_prefs').select('data').eq('user_id', authUser.uid).maybeSingle();
      return { one: row.data && row.data.data, two: row2.data && row2.data.data, peek: hqPrefs.peek('dash') };
    });
    await d.close();
    check(r.one && r.one.dash && r.one.dash.t === 1 && r.one.tiles.length === 2 && r.one.mdash.order[0] === 'x', 'lost a key ' + JSON.stringify(r.one));
    check(r.two && !('tiles' in r.two) && r.two.dash.t === 1 && r.peek.t === 1, 'remove ' + JSON.stringify(r.two));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Message from the "online now" list opens Team Chat.
  async online_message(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.evaluate(() => { const b = document.createElement('div'); b.id = 'hq-on-pop'; b.innerHTML = '<button data-hq-msg="u-test">Message</button>'; document.body.appendChild(b); b.firstChild.click(); });
    await d.page.waitForTimeout(1500);
    const screen = await visibleScreen(d.page);
    await d.close();
    check(screen === 'teamchat', 'Message opened ' + screen);
  },
  // Shop TV loads from the build with its own scripts and no shell.
  async tv_page(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const res = await page.goto(base + 'tv#TESTCODE'); await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({ shell: typeof window.hqShell, scripts: document.scripts.length, title: document.title, body: document.body.innerText.length }));
    await ctx.close();
    check(res.status() === 200 && st.shell === 'undefined' && st.scripts > 1 && st.body > 0, 'tv ' + JSON.stringify(st));
    check(!errors.length, errors.join(' | '));
  },
  // The service worker installs from the build's own file list, and the app starts with no network at all.
  // (Demo mode never registers a service worker, so these two cases open the plain address and stop at sign-in.)
  async offline_reload(browser, base) {
    const d = await open(browser, base, { sw: true, wait: 4000 });
    await d.page.waitForFunction(() => navigator.serviceWorker.getRegistration().then(r => !!(r && r.active && r.active.state === 'activated')), null, { timeout: 30000 });
    await d.page.reload(); await d.page.waitForTimeout(2500);
    const n = await d.page.evaluate(async () => { const k = await caches.keys(); let n = 0; for (const c of k) n += (await (await caches.open(c)).keys()).length; return { k, n, ctl: !!navigator.serviceWorker.controller }; });
    await d.ctx.setOffline(true);
    await d.page.reload(); await d.page.waitForTimeout(3000);
    const st = await d.page.evaluate(async () => ({
      ready: !!(window.hqShell && hqShell.ready), goTo: typeof window.goTo, hubdb: !!(window.HubDB && HubDB.__outbox), login: !!document.querySelector('#login, #auth-screen, .login-screen, [id*=login]'),
      lazy: await fetch('/js/boards.js?v=' + window.HERO_HUB_VERSION).then(r => r.ok, () => false),
      supa: await fetch('https://nppnaqupnfxxfbnihcoy.supabase.co/rest/v1/').then(() => 'answered', () => 'failed')
    }));
    await d.close();
    check(n.ctl && n.k.length === 1 && n.n > 150, 'cache ' + JSON.stringify(n));
    check(st.ready && st.goTo === 'function' && st.hubdb && st.lazy, 'offline start ' + JSON.stringify(st));
    check(st.supa === 'failed', 'a Supabase request was answered while offline: the service worker must never do that');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A phone that has the previous build picks up this one through the existing update flow (Update ready bar).
  async upgrade_from_old(browser, base, server) {
    const OLD = process.env.OLD_DIST;
    if (!OLD) { console.log('     (skipped: set OLD_DIST)'); return; }
    server.root = path.resolve(OLD);
    const d = await open(browser, base, { sw: true, wait: 4000 });
    await d.page.waitForFunction(() => navigator.serviceWorker.getRegistration().then(r => !!(r && r.active && r.active.state === 'activated')), null, { timeout: 30000 });
    await d.page.reload(); await d.page.waitForTimeout(2500);
    const v1 = await d.page.evaluate(() => ({ v: window.HERO_HUB_VERSION, shell: typeof window.hqShell, ctl: !!navigator.serviceWorker.controller }));
    server.root = DIST;
    await d.page.reload();
    for (let i = 0; i < 15; i++) { await d.page.waitForTimeout(2000); if (await d.page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !!(r && r.waiting) && typeof window.hhApplyUpdate === 'function')).catch(() => false)) break; }
    const mid = await d.page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { v: window.HERO_HUB_VERSION, waiting: !!(r && r.waiting), apply: typeof window.hhApplyUpdate }; });
    await d.page.evaluate(() => window.hhApplyUpdate && window.hhApplyUpdate()).catch(() => {});
    await d.page.waitForTimeout(7000);
    await d.page.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 }).catch(() => {});
    const v2 = await d.page.evaluate(async () => ({ v: window.HERO_HUB_VERSION, shell: !!(window.hqShell && hqShell.ready), caches: await caches.keys(), ctl: !!navigator.serviceWorker.controller }));
    await d.close();
    console.log('     ' + v1.v + ' -> ' + JSON.stringify(mid) + ' -> ' + JSON.stringify(v2));
    check(v1.ctl && v1.shell === 'undefined', 'old build not in control ' + JSON.stringify(v1));
    check(mid.v === v1.v && mid.waiting, 'new worker should wait while the old page is open ' + JSON.stringify(mid));
    check(v2.v !== v1.v && v2.shell && v2.ctl, 'did not move to the new build ' + JSON.stringify(v2));
    check(v2.caches.length === 1 && v2.caches[0].indexOf(v2.v) > 0, 'old caches left ' + v2.caches.join(','));
  }
};

(async () => {
  check(fs.existsSync(path.join(DIST, 'index.html')), 'build first: cd HeroHub_v104 && npm run build');
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  let failed = 0;
  for (const name of Object.keys(CASES)) {
    if (want.length && !want.includes(name)) continue;
    server.root = DIST;
    try { await CASES[name](browser, base, server); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.http.close();
  process.exit(failed ? 1 : 0);
})();
