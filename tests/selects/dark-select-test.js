// Dark mode: no drop-down anywhere may show the app's arrow tiled across the box (it used to, on every page whose
// own select rule reset the background). Walks the main pages on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/selects/dark-select-test.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8883);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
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
const PAGES = ['checks', 'boards', 'upsells', 'timeoff', 'touchups', 'ontime', 'reports', 'assets', 'truckinspect', 'calendar', 'smjobs', 'settings', 'admin', 'uniforms', 'forms', 'bids', 'pricing', 'calc', 'pwlog'];
// Every select on the page: a background image must not repeat.
const scan = () => [...document.querySelectorAll('select')].map(s => { const c = getComputedStyle(s); return { cls: (s.closest('[class]') || s).className.toString().slice(0, 40), img: c.backgroundImage !== 'none', rep: c.backgroundRepeat }; });

const CASES = {
  async dark_no_tiling(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce', colorScheme: 'dark' });
    const p = await ctx.newPage();
    await p.goto(base + '?demo');
    await p.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
    await p.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); });
    let seen = 0; const bad = [];
    for (const pg of PAGES) {
      await p.evaluate(id => { if (typeof window.goTo === 'function') window.goTo(id); }, pg);
      await p.waitForTimeout(700);
      await p.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); });
      const r = await p.evaluate(scan);
      seen += r.length;
      r.filter(x => x.img && !/^no-repeat/.test(x.rep)).forEach(x => bad.push(pg + ' ' + x.cls + ' ' + x.rep));
    }
    await ctx.close();
    check(seen >= 5, 'only saw ' + seen + ' selects; the walk is not reaching the pages');
    check(!bad.length, 'tiled arrows: ' + [...new Set(bad)].join(' | '));
  },
  // The Checks filters draw their own chevron, so in dark they carry no app arrow at all.
  async checks_filters(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    await p.goto(base + '?demo#checks');
    await p.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
    await p.waitForSelector('.rc-select select', { timeout: 10000 });
    const get = () => p.evaluate(() => [...document.querySelectorAll('.rc-select select')].map(s => getComputedStyle(s).backgroundImage));
    const light = await get();
    await p.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); });
    const dark = await get();
    await ctx.close();
    check(dark.length >= 1 && dark.every(x => x === 'none'), 'dark filters: ' + dark.join(','));
    check(JSON.stringify(light) === JSON.stringify(dark), 'light and dark differ: ' + light.join(',') + ' / ' + dark.join(','));
  }
};

(async () => {
  const only = process.argv.slice(2);
  const server = await serve(PORT, DIST), browser = await chromium.launch();
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (only.length && !only.includes(name)) continue;
    try { await fn(browser, 'http://127.0.0.1:' + PORT + '/'); console.log('ok   ' + name); }
    catch (e) { fail++; console.log('FAIL ' + name + ': ' + String(e.message).split('\n')[0]); }
  }
  await browser.close(); server.close();
  process.exit(fail ? 1 : 0);
})();
