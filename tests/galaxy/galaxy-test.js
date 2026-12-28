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
// How many canvas pixels lean this way. Dots are see-through and add up as light, so the test looks at hue, not at an
// exact colour. 'warm' = lapsed (red over blue and green), 'gold' = red and green well over blue.
const painted = (p, kind) => p.evaluate(want => {
  const c = document.querySelector('#galaxy-root .cgx-canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if (d[i + 3] > 120 && (want === 'gold' ? r > 150 && g > 120 && b < g - 40 : r > 150 && g < r - 60 && b > g - 30)) n++; }
  return n;
}, kind);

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
    const red = await painted(d.page, 'warm'), gold = await painted(d.page, 'gold');
    check(red > 400 && gold > 40, 'dots not painted: red ' + red + ', gold ' + gold);
    await shot(d.page, 'page-light'); await d.done();
  },
  // The galaxy takes the full width, with search and the two call lists side by side under it. A customer picked down there
  // shows on the galaxy, back in view.
  async width(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(() => { const b = s => document.querySelector('#galaxy-root ' + s).getBoundingClientRect(), g = b('.cgx-stage'), all = b('.cgx'), f = b('.cgx-search'), u = b('[data-cgx-list="due"]'), l = b('[data-cgx-list="lapsed"]');
      return { full: all.width - g.width < 2, under: f.top > g.bottom, row: Math.abs(f.top - u.top) < 2 && Math.abs(u.top - l.top) < 2 && f.right <= u.left && u.right <= l.left }; });
    check(r.full && r.under && r.row, 'layout wrong: ' + JSON.stringify(r));
    await d.page.click(G + '[data-cgx-list="lapsed"] .cgx-row >> nth=4'); await d.page.waitForTimeout(700);
    const c = await d.page.evaluate(() => { const q = document.querySelector('#galaxy-root .cgx-cust').getBoundingClientRect(), g = document.querySelector('#galaxy-root .cgx-stage').getBoundingClientRect(); return { seen: document.elementFromPoint(q.left + 40, q.top + 12).closest('.cgx-cust') !== null && q.bottom <= innerHeight, on: q.top >= g.top && q.bottom <= g.bottom && q.right <= g.right }; });
    check(c.seen && c.on, 'the card should be on the galaxy and in view: ' + JSON.stringify(c));
    await shot(d.page, 'picked-from-list'); await d.done();
  },
  // Hiding a group empties its colour; a town narrows the counts; Homes only drops commercial customers.
  async filters(browser, base) {
    const d = await open(browser, base + '?demo');
    const before = await keys(d.page);
    const lit = await painted(d.page, 'warm');
    await d.page.click(G + '[data-cgx-group="lapsed"]'); await d.page.waitForTimeout(300);
    check(await d.page.getAttribute(G + '[data-cgx-group="lapsed"]', 'aria-pressed') === 'false', 'legend button did not toggle');
    const left = await painted(d.page, 'warm'); check(left < lit * 0.1, 'lapsed dots still painted after hiding the group: ' + left + ' of ' + lit);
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
  // Archive from a list and from the card: they leave the dots, the counts and the lists, sit under Archived, can be found by
  // search, and come back with Undo or Bring back. The archive outlives a refresh, and a failed save puts them back.
  async archive(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page, dots = () => p.getAttribute(G + '.cgx-canvas', 'data-cgx-dots').then(Number);
    const names = list => p.$$eval(G + '[data-cgx-list="' + list + '"] .cgx-row b', e => e.map(x => x.textContent));
    const ids = list => p.$$eval(G + '[data-cgx-list="' + list + '"] .cgx-row', e => e.map(x => x.dataset.cgxRow));
    const k0 = await keys(p), due = await ids('due'), dueName = (await names('due'))[0], lapsed = await ids('lapsed');
    check(!(await p.$(G + '[data-cgx-archived]')), 'nobody is archived yet');
    await p.click(G + '[data-cgx-list="due"] [data-cgx-archive] >> nth=0'); await p.waitForTimeout(400);
    let k = await keys(p);
    check(k.due === k0.due - 1 && await dots() === 1399 && (await p.textContent(G + 'h1')) === '1,399 customers', 'counts should drop by one: ' + JSON.stringify(k));
    check((await ids('due'))[0] === due[1] && (await ids('due')).length === 5, 'the next customer should move up');
    const bar = await p.evaluate(() => { const b = document.querySelector('#galaxy-root .cgx-said').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; });
    check(bar && (await p.textContent(G + '.cgx-said span')) === dueName + ' archived', 'the Undo bar should be in view');
    await p.click(G + '[data-cgx-undo]'); await p.waitForTimeout(400);
    check((await keys(p)).due === k0.due && (await ids('due'))[0] === due[0] && await dots() === 1400, 'Undo should bring them back');
    // The card.
    await p.click(G + '[data-cgx-list="lapsed"] .cgx-row >> nth=0'); await p.waitForTimeout(500);
    const who = await p.textContent(G + '.cgx-cust h2');
    await shot(p, 'archive-card');
    await p.click(G + '[data-cgx-card-archive]'); await p.waitForTimeout(500);
    check(!(await p.$(G + '.cgx-cust')) && (await keys(p)).lapsed === k0.lapsed - 1 && (await ids('lapsed'))[0] === lapsed[1], 'archiving from the card failed');
    await p.click(G + '.cgx-bar .hq-tbtn'); await p.waitForTimeout(900);
    check((await keys(p)).lapsed === k0.lapsed - 1, 'the archive should outlive a refresh');
    await p.click(G + '[data-cgx-archived]'); await p.waitForTimeout(300);
    check((await ids('archived')).join() === lapsed[0], 'Archived list wrong');
    await p.locator(G + '[data-cgx-list="archived"]').scrollIntoViewIfNeeded(); await shot(p, 'archive-list');
    await p.fill('#cgx-q', who); await p.waitForTimeout(300);
    check((await p.$$eval(G + '.cgx-search .cgx-row small', e => e.map(x => x.textContent))).some(t => /^Archived/.test(t)), 'search should still find an archived customer');
    await p.click(G + '[data-cgx-list="archived"] .cgx-row'); await p.waitForTimeout(500);
    check(/^Archived/.test(await p.textContent(G + '.cgx-group')), 'the card should say Archived');
    await p.click(G + '[data-cgx-card-back]'); await p.waitForTimeout(400);
    check((await keys(p)).lapsed === k0.lapsed && !(await p.$(G + '[data-cgx-list="archived"]')), 'Bring back failed');
    // The save fails: they go back where they were, and the page says so.
    await p.evaluate(() => { const c = window.HubDB.client, real = c.from.bind(c); c.from = t => (t === 'hub_galaxy_archive' ? { upsert: () => Promise.resolve({ error: { message: 'no signal' } }) } : real(t)); });
    await p.click(G + '[data-cgx-list="due"] [data-cgx-archive] >> nth=0'); await p.waitForTimeout(600);
    check(/^Couldn't save/.test(await p.textContent(G + '.cgx-said span')) && (await keys(p)).due === k0.due, 'a failed save should put them back');
    await d.done();
  },
  // Who counts as archived: not somebody with a visit booked or a job after they were archived.
  async returns() {
    const { stillArchived } = await import('../../HeroHub_v104/src/galaxy/model.js'), row = { last_done: '2025-06-10' };
    check(stillArchived({ last: '2025-06-10', next: null }, row), 'same last job, nothing booked: archived');
    check(!stillArchived({ last: '2025-06-10', next: '2027-01-05' }, row), 'booked: back');
    check(!stillArchived({ last: '2027-01-05', next: null }, row), 'a new job: back');
    check(!stillArchived({ last: '2025-06-10', next: null }, undefined), 'never archived');
  },
  // It turns slowly, stops under the pointer, and holds still for reduced motion.
  async motion(browser, base) {
    const turn = page => page.getAttribute(G + '.cgx-canvas', 'data-cgx-turn').then(Number);
    const moved = async (page, ms) => { const a = await turn(page); await page.waitForTimeout(ms); return Math.abs(await turn(page) - a) > 0.001; };
    const d = await open(browser, base + '?demo', { motion: 'no-preference', wait: 3000 });
    check(await moved(d.page, 1500), 'the galaxy should turn');
    const box = await d.page.locator(G + '.cgx-canvas').boundingBox();
    await d.page.mouse.move(box.x + 12, box.y + 12); await d.page.waitForTimeout(1500);
    check(!(await moved(d.page, 1500)), 'the galaxy should stop under the pointer');
    await d.done();
    // The canvas's own pixels, not a screenshot: a screenshot also catches the rounded edge of the page around it.
    const s = await open(browser, base + '?demo'), pixels = () => s.page.evaluate(() => document.querySelector('#galaxy-root .cgx-canvas').toDataURL()), a = await pixels();
    await s.page.waitForTimeout(1500);
    check(a.length > 50000 && a === await pixels(), 'the galaxy moved under reduced motion');
    await s.done();
  },
  // Dots keep apart, and stay at the distance their last job says (the nudge in or out is small).
  async layout() {
    const M = await import('../../HeroHub_v104/src/galaxy/model.js'), now = new Date(2026, 11, 22, 12), rows = [];
    let s = 5; const R = () => (s = s * 16807 % 2147483647) / 2147483647;
    const towns = [['Durham', .33], ['Cary', .65], ['Chapel Hill', .85], ['Raleigh', .995], ['Sanford', 1]];
    for (let i = 0; i < 4400; i++) { const q = R(), day = new Date(+now - R() * 36 * 30.4375 * 864e5); rows.push(['d', i + 1, 'Sample ' + i, towns.find(t => q <= t[1])[0], day.toISOString().slice(0, 10), 1, Math.round(150 * Math.exp(R() * R() * 4.4)), null, false, null]); }
    const t0 = Date.now(), g = M.build(rows, now), took = Date.now() - t0, L = g.list.map(d => ({ x: Math.cos(d.ang) * d.r, y: Math.sin(d.ang) * d.r, d }));
    let touching = 0;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (Math.hypot(a.x - b.x, a.y - b.y) < a.d.size + b.d.size) touching++; }
    check(touching < 45, touching + ' pairs of dots overlap');
    check(g.list.every(d => Math.abs(d.r - M.radiusFor(d.months)) <= 7.01), 'a dot left its month');
    check(took < 1500, 'placing 4,400 dots took ' + took + ' ms');
    console.log('     4,400 dots placed in ' + took + ' ms, ' + touching + ' overlapping pairs');
  },
  // Zoom: the buttons, a pinch, drag to move without picking anybody, and Show all. A plain wheel is left to the page.
  async zoom(browser, base) {
    const d = await open(browser, base + '?demo'), z = () => d.page.getAttribute(G + '.cgx-canvas', 'data-cgx-zoom').then(Number), b = await d.page.locator(G + '.cgx-canvas').boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await d.page.mouse.move(x, y); await d.page.mouse.wheel(0, -200); await d.page.waitForTimeout(200);
    check(await z() === 1, 'a plain wheel should not zoom');
    await d.page.click(G + '[data-cgx-zoom-in]'); check(await z() === 1.6, 'zoom in button');
    await d.page.mouse.move(x, y); await d.page.keyboard.down('Control'); await d.page.mouse.wheel(0, -60); await d.page.keyboard.up('Control'); await d.page.waitForTimeout(200);
    check(await z() > 2.5, 'pinch should zoom: ' + await z());
    await d.page.mouse.down(); await d.page.mouse.move(x + 120, y + 40, { steps: 6 }); await d.page.mouse.up(); await d.page.waitForTimeout(300);
    check(!(await d.page.$(G + '.cgx-cust')), 'a drag should not open a customer');
    await shot(d.page, 'zoomed');
    await d.page.click(G + '[data-cgx-zoom-reset]'); check(await z() === 1 && !(await d.page.$(G + '[data-cgx-zoom-reset]')), 'Show all should go back');
    await d.done();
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
