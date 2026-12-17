// Shared harness for the React page tests that run on the built app (HeroHub_v104/dist) in demo mode:
// tests/digest/rdigest-test.js, tests/products/rproducts-test.js, tests/forms/rforms-test.js.
// serve() serves dist; open() opens a page with the shell up; fakeDb() swaps HubDB's client for fixtures.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json', webp: 'image/webp' };
function check(c, m) { if (!c) throw new Error(m); }
function serve(port) {
  const root = DIST;
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (!/\.[^/]*$/.test(p)) p = '/index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => s.listen(port, '127.0.0.1', () => r(s)));
}
// opts: viewport, mobile, motion (default reduced), role ('admin' | 'field'), fx (fixtures for fakeDb), screen, quiet (regex of console text that counts as an error)
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if ((opts.quiet || /the new [A-Za-z ]+ page did not load|React shell did not start|did not load; the previous/).test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1000);
  if (opts.role) await page.evaluate(r => { window.authUser.role = r; }, opts.role);
  if (opts.fx) await fakeDb(page, opts.fx);
  if (opts.screen) {
    await page.evaluate(s => window.goTo(s), opts.screen);
    await page.waitForTimeout(opts.settle || 900);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
// fx: { tables: { name: rows }, rpc: { name: result | (args, fx) => result } }. Every call is kept in window.__calls.
function fakeDb(page, fx) {
  return page.evaluate(fxs => {
    const fx = window.__fx = eval('(' + fxs + ')');
    window.__calls = [];
    const c = window.HubDB.client;
    c.rpc = (name, args) => {
      window.__calls.push({ kind: 'rpc', name, args: JSON.parse(JSON.stringify(args || {})) });
      const r = fx.rpc && fx.rpc[name];
      const v = typeof r === 'function' ? r(args, fx) : r;
      return Promise.resolve(v === undefined ? { data: null, error: { message: 'Could not find the function ' + name, code: 'PGRST202' } } : v);
    };
    c.from = (t) => {
      const call = { kind: 'from', table: t, ops: [] }; window.__calls.push(call);
      const q = {};
      ['select', 'in', 'eq', 'neq', 'order', 'limit', 'range', 'is', 'gte', 'lte'].forEach(k => { q[k] = (...a) => { call.ops.push([k].concat(JSON.parse(JSON.stringify(a)))); return q; }; });
      ['insert', 'update', 'upsert'].forEach(k => { q[k] = (v) => { call.write = k; call.values = JSON.parse(JSON.stringify(v)); return q; }; });
      q.then = (res, rej) => {
        let rows = (fx.tables && fx.tables[t]);
        if (typeof rows === 'function') rows = rows(call, fx);
        const out = rows === undefined ? { data: null, error: { message: 'relation "' + t + '" does not exist', code: '42P01' } } : { data: rows, error: null };
        return Promise.resolve(out).then(res, rej);
      };
      return q;
    };
    c.channel = () => { const ch = { on() { return ch; }, subscribe() { return ch; } }; return ch; };
    c.removeChannel = () => {};
    c.storage = { from: () => ({ createSignedUrls: async (paths) => ({ data: paths.map(p => ({ path: p, signedUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==' })) }),
      createSignedUrl: async (p) => ({ data: { signedUrl: 'data:,' + p } }), upload: async (p) => { window.__calls.push({ kind: 'upload', path: p }); return { data: { path: p } }; } }) };
  }, fnSource(fx));
}
// Fixtures may hold functions, so they travel as source text.
function fnSource(v) {
  if (typeof v === 'function') return v.toString();
  if (Array.isArray(v)) return '[' + v.map(fnSource).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).map(k => JSON.stringify(k) + ':' + fnSource(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
// Blur, a looping animation, a CSS animation still running from the legacy files, under a selector.
function calm(page, sel) {
  return page.evaluate(sel => {
    const all = [...document.querySelectorAll(sel.split(',').map(s => s + ' *').join(','))];
    const anims = document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest(sel));
    return {
      blur: all.filter(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)).map(e => e.className).slice(0, 3),
      looping: anims.filter(a => a.effect.getComputedTiming().iterations === Infinity).map(a => a.effect.target.className).slice(0, 3),
      css: anims.filter(a => a.animationName).map(a => a.animationName).slice(0, 5)
    };
  }, sel);
}
async function run(CASES, port) {
  check(fs.existsSync(path.join(DIST, 'index.html')), 'build first: cd HeroHub_v104 && npm run build');
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  const server = await serve(port), base = 'http://127.0.0.1:' + port + '/';
  const browser = await chromium.launch();
  let failed = 0, n = 0;
  for (const name of Object.keys(CASES)) {
    if (want.length && !want.includes(name)) continue;
    n++;
    try { await CASES[name](browser, base); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 3).join(' | ')); }
  }
  console.log((n - failed) + ' of ' + n + ' passed');
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
}
module.exports = { check, serve, open, fakeDb, calm, run, DIST };
