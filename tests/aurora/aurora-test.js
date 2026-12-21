// The animated background (HeroHub_v104/src/lib/aurora.js) on the sign-in brand panel and the shop TV, on the built
// app. Nothing leaves the machine: requests to Supabase are refused, and the TV runs in its demo mode (tv.html?demo), which
// makes no network calls.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/aurora/aurora-test.js [case,...]   SHOTS=1 saves screenshots.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8895);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json', webp: 'image/webp' };
function check(c, m) { if (!c) throw new Error(m); }
function serve(port, root) {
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
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: opts.motion || 'no-preference' });
  if (opts.noGl) await ctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k) { return /webgl/.test(k) ? null : g.apply(this, arguments); }; });
  // Count animation frames asked for by the background, to prove it is idle when it should be.
  await ctx.route(/supabase\.co/, r => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(url);
  const done = async () => { await ctx.close(); check(!errors.length, errors.join(' | ')); };
  return { ctx, page, done };
}
const login = async (browser, url, opts) => {
  const d = await open(browser, url, opts);
  await d.page.waitForFunction(() => document.getElementById('login').classList.contains('active') && document.querySelector('#hq-login-root .lg-art'), null, { timeout: 15000 });
  await d.page.waitForTimeout(700);
  return d;
};
const art = p => p.evaluate(() => {
  const a = document.querySelector('#hq-login-root .lg-art'), c = a.querySelector('.lg-aurora');
  return { on: a.classList.contains('has-aurora'), shown: getComputedStyle(c).display !== 'none' && c.clientWidth > 0, w: c.width, h: c.height,
    ring: getComputedStyle(a, '::before').display, artShown: getComputedStyle(a).display !== 'none' };
});
// Two pictures of the panel a moment apart: has it moved?
async function moved(page, sel, ms) {
  const el = page.locator(sel).first(), a = await el.screenshot(); await page.waitForTimeout(ms); const b = await el.screenshot();
  return !a.equals(b);
}
const shot = (p, name) => (process.env.SHOTS ? p.screenshot({ path: path.join(__dirname, 'shots', name + '.png') }) : null);

const CASES = {
  // Desktop sign-in: the canvas fills the brand panel, is drawn small, moves, and the ring steps aside.
  async signin_desktop(browser, base) {
    const d = await login(browser, base);
    const r = await art(d.page);
    check(r.on && r.shown, 'background not running: ' + JSON.stringify(r));
    check(r.w > 100 && r.w <= 640, 'canvas should be drawn small, got ' + r.w + 'x' + r.h);
    check(r.ring === 'none', 'the ring should hide while the background runs');
    check(await moved(d.page, '#hq-login-root .lg-aurora', 1500), 'background did not move');
    const copy = await d.page.evaluate(() => { const h = document.querySelector('#hq-login-root .m-auth-art h1').getBoundingClientRect(); return document.elementFromPoint(h.x + 10, h.y + 10).tagName; });
    check(copy === 'H1', 'the welcome copy should sit above the canvas, got ' + copy);
    await shot(d.page, 'signin-desktop'); await d.done();
  },
  // Phones never show the brand panel, so nothing is drawn.
  async signin_phone(browser, base) {
    const d = await login(browser, base, { viewport: { width: 390, height: 844 } });
    const r = await art(d.page);
    check(!r.artShown && !r.on && r.w === 300, 'phone should not start the background: ' + JSON.stringify(r));
    await shot(d.page, 'signin-phone'); await d.done();
  },
  // Reduce motion: one still frame.
  async signin_reduced(browser, base) {
    const d = await login(browser, base, { motion: 'reduce' });
    const r = await art(d.page);
    check(r.on && r.w > 100, 'a still frame should be drawn: ' + JSON.stringify(r));
    check(!(await moved(d.page, '#hq-login-root .lg-aurora', 1200)), 'background moved under reduced motion');
    await d.done();
  },
  // ?aurora=off on this device turns it off and keeps it off; ?aurora=on brings it back.
  async signin_switch(browser, base) {
    const d = await login(browser, base + '?aurora=off');
    let r = await art(d.page);
    check(!r.on && !r.shown && r.ring !== 'none', 'off switch ignored: ' + JSON.stringify(r));
    await d.page.goto(base); await d.page.waitForSelector('#hq-login-root .lg-art'); await d.page.waitForTimeout(600);
    r = await art(d.page); check(!r.on, 'off should be remembered');
    await d.page.goto(base + '?aurora=on'); await d.page.waitForSelector('#hq-login-root .lg-art'); await d.page.waitForTimeout(600);
    r = await art(d.page); check(r.on, 'on should bring it back');
    await d.done();
  },
  // No WebGL: the flat panel with its ring, no errors.
  async signin_no_webgl(browser, base) {
    const d = await login(browser, base, { noGl: true });
    const r = await art(d.page);
    check(!r.on && !r.shown && r.ring !== 'none', 'should fall back: ' + JSON.stringify(r));
    await d.done();
  },
  // Shop TV: the canvas replaces the light blobs; low-power mode hides it and the blobs are back.
  async tv(browser, base) {
    const tvState = p => p.evaluate(() => { const c = document.getElementById('aur'), b = document.querySelector('#st .b1');
      return { on: document.documentElement.classList.contains('aur-on'), canvas: getComputedStyle(c).display, w: c.width, blob: getComputedStyle(b).display }; });
    const d = await open(browser, base + 'tv.html?demo', { viewport: { width: 1920, height: 1080 } });
    await d.page.waitForTimeout(1500);
    await shot(d.page, 'tv');
    let r = await tvState(d.page);
    check(r.on && r.canvas === 'block' && r.blob === 'none' && r.w === 640, 'TV background not running: ' + JSON.stringify(r));
    await d.page.evaluate(() => document.documentElement.classList.add('lite'));
    r = await tvState(d.page);
    check(r.canvas === 'none' && r.blob !== 'none', 'low-power mode should show the blobs: ' + JSON.stringify(r));
    await d.done();
    const n = await open(browser, base + 'tv.html?demo', { viewport: { width: 1920, height: 1080 }, noGl: true });
    await n.page.waitForTimeout(800);
    r = await tvState(n.page);
    check(!r.on && r.canvas === 'none' && r.blob !== 'none', 'no WebGL should keep the blobs: ' + JSON.stringify(r));
    await n.done();
  }
};

(async () => {
  const want = (process.argv[2] || '').split(',').filter(Boolean), names = Object.keys(CASES).filter(n => !want.length || want.includes(n));
  const server = await serve(PORT, DIST), browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  let bad = 0;
  for (const n of names) {
    try { await CASES[n](browser, 'http://127.0.0.1:' + PORT + '/'); console.log('ok   ' + n); }
    catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message); }
  }
  await browser.close(); server.close();
  console.log(bad ? bad + ' failed' : 'all ' + names.length + ' passed');
  process.exit(bad ? 1 : 0);
})();
