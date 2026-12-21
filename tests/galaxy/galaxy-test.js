// The Customer galaxy page (HeroHub_v104/src/galaxy), on the built app in demo mode: 1,400 made-up customers from
// js/demo/seed-money.js, nothing from the network.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/galaxy/galaxy-test.js [case,...]   SHOTS=1 saves screenshots.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8896);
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
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: opts.motion || 'reduce' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/customer galaxy (did not load|stopped)|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser && typeof window.goTo === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(1200);
  if (opts.dark) await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  if (opts.before) await page.evaluate(opts.before);
  if (!opts.stay) { await page.evaluate(() => window.goTo('galaxy')); await page.waitForTimeout(opts.wait || 1500); }
  const done = async () => { await ctx.close(); check(!errors.length, errors.join(' | ')); };
  return { ctx, page, done };
}
const shot = (p, name) => (process.env.SHOTS ? p.screenshot({ path: path.join(__dirname, 'shots', name + '.png') }) : null);
const G = '#galaxy-root ';
const keys = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#galaxy-root .cgx-key')].map(b => [b.dataset.cgxGroup, +b.querySelector('span').textContent.replace(/,/g, '')])));
// How many canvas pixels are painted in a colour close to this one: proves the dots are really drawn.
const painted = (p, rgb) => p.evaluate(want => {
  const c = document.querySelector('#galaxy-root .cgx-canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 150 && Math.abs(d[i] - want[0]) < 26 && Math.abs(d[i + 1] - want[1]) < 26 && Math.abs(d[i + 2] - want[2]) < 26) n++;
  return n;
}, rgb);

const CASES = {
  // A manager on a computer: the page opens from goTo, every customer is counted, and all six colours are painted.
  async page(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(() => ({
      active: document.getElementById('galaxy').classList.contains('active'), ready: !!document.querySelector('#galaxy-root [data-cgx-ready]'),
      dots: +document.querySelector('#galaxy-root .cgx-canvas').dataset.cgxDots, h1: document.querySelector('#galaxy-root h1').textContent,
      lists: [...document.querySelectorAll('#galaxy-root [data-cgx-list]')].map(s => s.dataset.cgxList + ':' + s.querySelectorAll('.cgx-row').length),
      menu: !!document.querySelector('.m-nav-item[data-item="galaxy"]'), overflow: document.documentElement.scrollWidth > window.innerWidth + 1
    }));
    check(r.active && r.ready, 'page did not open: ' + JSON.stringify(r));
    check(r.dots === 1400 && r.h1 === '1,400 customers', 'expected 1,400 customers: ' + JSON.stringify(r));
    check(r.lists.join() === 'due:5,lapsed:5', 'call lists wrong: ' + r.lists);
    check(r.menu, 'no menu row for the page'); check(!r.overflow, 'page is wider than the window');
    const k = await keys(d.page);
    check(Object.values(k).reduce((a, b) => a + b, 0) === 1400 && k.gold > 0 && k.due > 0 && k.lapsed > 0, 'group counts wrong: ' + JSON.stringify(k));
    const red = await painted(d.page, [240, 103, 107]), gold = await painted(d.page, [245, 197, 66]);
    check(red > 400 && gold > 40, 'dots not painted: red ' + red + ', gold ' + gold);
    await shot(d.page, 'page-light'); await d.done();
  },
  // Hiding a group empties its colour; a town narrows the counts; Homes only drops commercial customers.
  async filters(browser, base) {
    const d = await open(browser, base + '?demo');
    const before = await keys(d.page);
    await d.page.click(G + '[data-cgx-group="lapsed"]'); await d.page.waitForTimeout(300);
    check(await d.page.getAttribute(G + '[data-cgx-group="lapsed"]', 'aria-pressed') === 'false', 'legend button did not toggle');
    check(await painted(d.page, [240, 103, 107]) < 40, 'lapsed dots still painted after hiding the group');
    await d.page.click(G + '[data-cgx-group="lapsed"]');
    await d.page.click(G + '[data-cgx-town="Cary"]'); await d.page.waitForTimeout(300);
    const cary = await keys(d.page), sum = o => Object.values(o).reduce((a, b) => a + b, 0);
    check(sum(cary) > 100 && sum(cary) < sum(before), 'town did not narrow the counts: ' + sum(cary));
    check((await d.page.textContent(G + 'h1')).indexOf(sum(cary).toLocaleString('en-US')) === 0, 'headline should follow the town');
    await d.page.click(G + '[data-cgx-town="All"]');
    await d.page.click(G + '[data-cgx-homes]'); await d.page.waitForTimeout(300);
    const homes = await keys(d.page);
    check(sum(homes) < sum(before) && sum(homes) > sum(before) * 0.85, 'Homes only should drop a few commercial customers: ' + sum(homes));
    await d.done();
  },
  // Picking a customer from a list, from search and from the canvas all fill the same card; its link goes to ServiceMinder.
  async pick(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click(G + '[data-cgx-list="lapsed"] .cgx-row >> nth=0'); await d.page.waitForTimeout(500);
    let c = await d.page.evaluate(() => { const s = document.querySelector('#galaxy-root .cgx-cust'); return s && { name: s.querySelector('h2').textContent, group: s.querySelector('.cgx-group').textContent, href: s.querySelector('a').href, target: s.querySelector('a').target, rel: s.querySelector('a').rel }; });
    check(c && /Lapsed/.test(c.group), 'customer card did not open: ' + JSON.stringify(c));
    check(/^https:\/\/serviceminder\.com\/o\/(2665|2667)\/contacts\/details\/9\d{5}$/.test(c.href) && c.target === '_blank' && /noopener/.test(c.rel), 'ServiceMinder link wrong: ' + JSON.stringify(c));
    await d.page.click(G + '.cgx-x'); await d.page.waitForTimeout(400);
    check(!(await d.page.$(G + '.cgx-cust')), 'card should close');
    await d.page.fill('#cgx-q', 'quinn dem'); await d.page.waitForTimeout(300);
    const found = await d.page.$$eval(G + '.cgx-search .cgx-row b', els => els.map(e => e.textContent));
    check(found.length > 0 && found.every(n => /quinn dem/i.test(n)), 'search results wrong: ' + found);
    await d.page.keyboard.press('Tab'); await d.page.keyboard.press('Enter'); await d.page.waitForTimeout(500);
    check((await d.page.textContent(G + '.cgx-cust h2')) === found[0], 'keyboard pick from search failed');
    await d.page.fill('#cgx-q', '');
    // The canvas: hover the middle of the stage until a dot answers, then click it.
    const box = await d.page.locator(G + '.cgx-canvas').boundingBox();
    let tip = null;
    for (let i = 0; i < 400 && !tip; i++) { const a = i * 0.7, r = 20 + i * 0.5; await d.page.mouse.move(box.x + box.width / 2 + Math.cos(a) * r, box.y + box.height / 2 + Math.sin(a) * r * 0.7); tip = await d.page.$(G + '.cgx-tip b'); if (tip) { const name = await tip.textContent(); await d.page.mouse.down(); await d.page.mouse.up(); await d.page.waitForTimeout(500); check((await d.page.textContent(G + '.cgx-cust h2')) === name, 'clicking a dot should open that customer'); } }
    check(tip, 'no dot answered the pointer');
    await shot(d.page, 'picked'); await d.done();
  },
  // It turns slowly, stops under the pointer, and holds still for reduced motion.
  async motion(browser, base) {
    const moved = async (page, ms) => { const el = page.locator(G + '.cgx-canvas'), a = await el.screenshot(); await page.waitForTimeout(ms); return !a.equals(await el.screenshot()); };
    const d = await open(browser, base + '?demo', { motion: 'no-preference' });
    check(await moved(d.page, 2500), 'the galaxy should turn');
    const box = await d.page.locator(G + '.cgx-canvas').boundingBox();
    await d.page.mouse.move(box.x + 12, box.y + 12); await d.page.waitForTimeout(300);
    check(!(await moved(d.page, 1500)), 'the galaxy should stop under the pointer');
    await d.done();
    const s = await open(browser, base + '?demo');
    check(!(await moved(s.page, 1500)), 'the galaxy moved under reduced motion');
    await s.done();
  },
  // Dark theme, and the states with no data: the function missing, a failed load with Try again, a phone.
  async states(browser, base) {
    const dk = await open(browser, base + '?demo', { dark: true });
    check(await dk.page.$(G + '[data-cgx-ready]'), 'dark theme did not draw'); await shot(dk.page, 'page-dark'); await dk.done();
    const off = await open(browser, base + '?demo', { before: () => { window.HQDemo.rpcs.hub_customer_galaxy = () => { const e = new Error('Could not find the function public.hub_customer_galaxy without parameters in the schema cache'); e.code = 'PGRST202'; throw e; }; } });
    check((await off.page.textContent(G + '.cgx-note h2')) === 'Not switched on yet', 'missing function should read as not switched on'); await off.done();
    const bad = await open(browser, base + '?demo', { before: () => { window.__n = 0; const real = window.HQDemo.rpcs.hub_customer_galaxy; window.HQDemo.rpcs.hub_customer_galaxy = function () { if (window.__n++ === 0) throw new Error('network down'); return real.apply(this, arguments); }; } });
    check((await bad.page.textContent(G + '.cgx-note h2')) === "Couldn't load customers", 'failed load should say so');
    await bad.page.click(G + '.cgx-note .hq-tbtn'); await bad.page.waitForTimeout(800);
    check(await bad.page.$(G + '[data-cgx-ready]'), 'Try again should load the page'); await bad.done();
    const ph = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, before: () => { window.__calls = 0; const real = window.HQDemo.rpcs.hub_customer_galaxy; window.HQDemo.rpcs.hub_customer_galaxy = function () { window.__calls++; return real.apply(this, arguments); }; } });
    const p = await ph.page.evaluate(() => ({ note: (document.querySelector('#galaxy-root .cgx-note h2') || {}).textContent, calls: window.__calls, canvas: !!document.querySelector('#galaxy-root canvas') }));
    check(p.note === 'Made for a bigger screen' && p.calls === 0 && !p.canvas, 'phone should load nothing: ' + JSON.stringify(p)); await ph.done();
  },
  // A tech has no Customer galaxy: no menu row, and goTo does not open it.
  async tech(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const r = await d.page.evaluate(() => ({ tiles: (window.authUser.tiles || []).indexOf('galaxy'), active: document.getElementById('galaxy').classList.contains('active'),
      row: (() => { const el = document.querySelector('.m-nav-item[data-item="galaxy"]'); return el ? getComputedStyle(el).display : 'none'; })() }));
    check(r.tiles < 0 && !r.active && r.row === 'none', 'a tech should not reach the page: ' + JSON.stringify(r));
    await d.done();
  }
};

(async () => {
  const want = (process.argv[2] || '').split(',').filter(Boolean), names = Object.keys(CASES).filter(n => !want.length || want.includes(n));
  const server = await serve(PORT, DIST), browser = await chromium.launch();
  let bad = 0;
  for (const n of names) {
    try { await CASES[n](browser, 'http://127.0.0.1:' + PORT + '/'); console.log('ok   ' + n); }
    catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message.split('\n').slice(0, 12).join(' | ')); }
  }
  await browser.close(); server.close();
  console.log(bad ? bad + ' failed' : 'all ' + names.length + ' passed');
  process.exit(bad ? 1 : 0);
})();
