// The floating Quick button and its Settings card (HeroHub_v104/src/quick), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/quick/quick-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8876);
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
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, hasTouch: !!opts.hasTouch, isMobile: !!opts.isMobile, serviceWorkers: 'block', reducedMotion: opts.reduce ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Hero HQ: the Quick button did not load|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.quick, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(opts.wait || 3000);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
const cur = page => page.evaluate(() => window.hqNav.current());
const box = page => page.evaluate(() => { const b = document.querySelector('.qb'); return b ? b.getBoundingClientRect().toJSON() : null; });
const items = page => page.evaluate(() => [...document.querySelectorAll('[data-qb]')].map(e => e.getAttribute('data-qb')));
const clean = page => page.evaluate(() => document.querySelectorAll('.hh-notify-card').forEach(e => e.remove()));
async function drag(page, toX, toY) {
  const r = await box(page);
  await page.mouse.move(r.x + 28, r.y + 28); await page.mouse.down();
  await page.mouse.move((r.x + toX) / 2, (r.y + toY) / 2, { steps: 6 }); await page.mouse.move(toX, toY, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(800);
}
const PHONE = { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true };

const CASES = {
  // Desktop: one round button, no dock bar; the arc has this page's action first, then the five default pages.
  async desktop(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page; await clean(p);
    const r = await box(p);
    check(r && r.x > 1300 && r.y > 500, 'the button sits bottom right by default: ' + JSON.stringify(r));
    check(await p.evaluate(() => !document.querySelector('.tdk-dock, .tdk')), 'no dock bar');
    await p.click('.qb'); await p.waitForTimeout(700);
    check((await items(p)).join() === 'boards,calendar,upsells,timeoff,truckinspect', 'Home has no action, just the five pages: ' + await items(p));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.evaluate(() => window.hqNav.go('checks')); await p.waitForTimeout(1200);
    await p.click('.qb'); await p.waitForTimeout(700);
    const it = await items(p);
    check(it[0] === '__action' && it.length === 6, 'Checks puts its action first: ' + it);
    const onScreen = await p.evaluate(() => [...document.querySelectorAll('.ccm-item')].every(e => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; }));
    check(onScreen, 'every arc item is on screen');
    await p.hover('[data-qb="__action"]'); await p.waitForTimeout(300);
    check(/Log a check/i.test(await p.evaluate(() => document.querySelector('[data-qb="__action"] .ccm-label') ? document.querySelector('[data-qb="__action"] .ccm-label').textContent : '')), 'hover shows the action name');
    await shot(p, 'desktop-checks');
    await p.click('[data-qb="__action"]'); await p.waitForTimeout(900);
    check(await p.evaluate(() => !!document.querySelector('[role="dialog"], .hq-sheet, .rk-sheet, .ck-sheet')), 'Log a check opens its form');
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    await p.click('.qb'); await p.waitForTimeout(600); await p.click('[data-qb="calendar"]'); await p.waitForTimeout(900);
    check(await cur(p) === 'calendar', 'a page item opens that page');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Drag: it settles against the nearer side at that height, is saved, and comes back there on the next visit.
  async drag(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page; await clean(p);
    await drag(p, 500, 300);
    const r = await box(p), pref = await p.evaluate(() => window.hqPrefs.peek('quick'));
    check(r.x < 400 && Math.abs(r.y - 272) < 30, 'snapped to the left side, right of the sidebar, at that height: ' + JSON.stringify(r));
    check(pref && pref.side === 'left' && pref.y > 0 && pref.y < 1, 'saved: ' + JSON.stringify(pref));
    check(await p.evaluate(() => !document.querySelector('.ccm-item')), 'a drag does not open the arc');
    await p.click('.qb'); await p.waitForTimeout(600);
    check((await items(p)).length >= 5, 'a tap still opens it after a drag');
    await p.keyboard.press('Escape');
    // Demo data resets on reload, so check the other half instead: a saved spot (as another device would leave it) moves it.
    await p.evaluate(() => window.hqPrefs.set('quick', { ...window.hqPrefs.peek('quick'), side: 'right', y: 0 })); await p.waitForTimeout(900);
    const r2 = await box(p);
    check(r2 && r2.x > 1300 && r2.y < 120, 'a saved spot puts it there: ' + JSON.stringify(r2));
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Phones: the button floats above the tab bar and the items stack with every label showing.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', PHONE), p = d.page; await clean(p);
    await p.evaluate(() => window.hqNav.go('checks')); await p.waitForTimeout(1200);
    const r = await box(p), tab = await p.evaluate(() => { let t = innerHeight; document.querySelectorAll('.m3-nav').forEach(n => { const b = n.getBoundingClientRect(); if (b.height && b.top > innerHeight / 2) t = Math.min(t, b.top); }); return t; });
    check(r && r.y + r.height <= tab, 'above the tab bar: ' + JSON.stringify(r) + ' tab ' + tab);
    await p.tap('.qb'); await p.waitForTimeout(700);
    const labels = await p.evaluate(() => [...document.querySelectorAll('.ccm-label')].map(l => l.textContent));
    check(labels.length === 6 && /Log a check/i.test(labels[0]), 'all six labels show: ' + labels);
    const overlap = await p.evaluate(() => { const b = [...document.querySelectorAll('.ccm-label')].map(l => l.getBoundingClientRect()); return b.some((a, i) => b.some((c, j) => i !== j && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom)); });
    check(!overlap, 'no two labels overlap');
    check(await p.evaluate(() => { const f = document.querySelector('.m3-fab'); return !f || f.hidden || !f.getClientRects().length; }), 'no + button while the Quick button shows');
    await shot(p, 'phone-checks');
    await p.tap('[data-qb="upsells"]'); await p.waitForTimeout(900);
    check(await cur(p) === 'upsells', 'a tap on Upsells opens it');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // QA Dec 18: on a phone the last row of a long page scrolls clear of the button (the last cheer on the Leaderboard).
  async scroll_clear(browser, base) {
    const d = await open(browser, base + '?demo=tech', PHONE), p = d.page; await clean(p);
    await p.evaluate(() => window.hqNav.go('leaderboard')); await p.waitForTimeout(1500);
    await p.evaluate(() => window.scrollTo(0, 1e6)); await p.waitForTimeout(800);
    const r = await p.evaluate(() => {
      const qb = document.querySelector('.qb').getBoundingClientRect();
      const hit = [...document.querySelectorAll('#leaderboard button')].filter(e => e.offsetParent !== null).filter(e => { const b = e.getBoundingClientRect(); return b.left < qb.right && b.right > qb.left && b.top < qb.bottom && b.bottom > qb.top; });
      return { hit: hit.map(e => e.getAttribute('aria-label') || e.textContent.trim()), y: scrollY, max: document.documentElement.scrollHeight - innerHeight };
    });
    await shot(p, 'phone-scroll-clear');
    check(!r.hit.length, 'still under the button at the bottom: ' + r.hit.join(', '));
    check(r.max - r.y < 2, 'the page did not stay scrolled to the end: ' + JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // The + comes back when the Quick button is hidden in Settings, or per device with ?quick=off.
  async plus(browser, base) {
    const d = await open(browser, base + '?demo', PHONE), p = d.page; await clean(p);
    await p.evaluate(() => window.hqNav.go('checks')); await p.waitForTimeout(1200);
    const fab = () => p.evaluate(() => { const f = document.querySelector('.m3-fab'); return !!(f && !f.hidden && f.getClientRects().length); });
    const dk = () => p.evaluate(() => { const b = document.querySelector('[data-dk-act="add"]'); return !!(b && b.getClientRects().length); });
    check(!(await fab()) && !(await dk()), 'no + while the Quick button shows');
    await p.evaluate(() => window.hqPrefs.set('quick', Object.assign({}, window.hqPrefs.peek('quick') || {}, { hidden: true }))); await p.waitForTimeout(800);
    check(!(await box(p)) && await fab(), 'hiding the Quick button brings the + back');
    await d.close();
    const o = await open(browser, base + '?demo&quick=off', PHONE), q = o.page; await clean(q);
    await q.evaluate(() => window.hqNav.go('checks')); await q.waitForTimeout(1200);
    check(!(await box(q)) && await q.evaluate(() => { const f = document.querySelector('.m3-fab'); return !!(f && !f.hidden); }), '?quick=off shows the + instead');
    check(!o.errors.length, o.errors.join(' | ')); await o.close();
  },
  // Settings: remove, add, reorder (drag the grip), reset, and hide; the button follows each change.
  async settings(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page; await clean(p);
    await p.evaluate(() => window.hqNav.go('settings')); await p.waitForTimeout(1500);
    check(await p.evaluate(() => !!document.querySelector('#hq-settings #st-quick')), 'the Quick button card is in Settings');
    await p.click('[data-qs-page="upsells"] .qs-x'); await p.waitForTimeout(800);
    check((await p.evaluate(() => window.hqPrefs.peek('quick').pages)).join() === 'boards,calendar,timeoff,truckinspect', 'remove saves');
    await p.selectOption('[data-qs-add]', 'checks'); await p.waitForTimeout(800);
    check((await p.evaluate(() => window.hqPrefs.peek('quick').pages)).join() === 'boards,calendar,timeoff,truckinspect,checks', 'add saves');
    check(await p.evaluate(() => document.querySelector('[data-qs-add]').disabled), 'add is off at five pages');
    const g = await p.evaluate(() => { const a = document.querySelector('[data-qs-page="checks"] .qs-grip').getBoundingClientRect(), b = document.querySelector('[data-qs-page="boards"]').getBoundingClientRect(); return { x: a.x + a.width / 2, y: a.y + a.height / 2, ty: b.y + 4 }; });
    await p.mouse.move(g.x, g.y); await p.mouse.down(); await p.mouse.move(g.x, g.y - 40, { steps: 5 }); await p.mouse.move(g.x, g.ty, { steps: 20 }); await p.waitForTimeout(300); await p.mouse.up(); await p.waitForTimeout(900);
    const after = (await p.evaluate(() => window.hqPrefs.peek('quick').pages));
    check(after[0] === 'checks', 'drag the grip to reorder: ' + after);
    await shot(p, 'settings');
    await p.click('.qb'); await p.waitForTimeout(600);
    check((await items(p))[0] === 'checks', 'the button uses the new order: ' + await items(p));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('[data-qs-reset]'); await p.waitForTimeout(800);
    check((await p.evaluate(() => window.hqPrefs.peek('quick').pages)).join() === 'boards,calendar,upsells,timeoff,truckinspect', 'reset');
    await p.click('[data-qs-show]'); await p.waitForTimeout(800);
    check(await p.evaluate(() => !document.querySelector('.qb') && window.hqPrefs.peek('quick').hidden === true), 'the switch hides it');
    await p.evaluate(() => window.hqNav.go('home')); await p.waitForTimeout(600); await p.evaluate(() => window.hqNav.go('settings')); await p.waitForTimeout(1200);
    check(await p.evaluate(() => !!document.querySelector('#st-quick')), 'the card survives Settings redrawing');
    await p.click('[data-qs-show]'); await p.waitForTimeout(800);
    check(await p.evaluate(() => !!document.querySelector('.qb')), 'and shows it again');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // A tech sees only pages they may open; dark mode and reduced motion still work.
  async tech_dark(browser, base) {
    const d = await open(browser, base + '?demo', { reduce: true }), p = d.page; await clean(p);
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await p.click('.qb'); await p.waitForTimeout(300);
    const ok = await p.evaluate(ids => ids.every(id => id === '__action' || window.hqNav.canSee(id)), await items(p));
    check(ok, 'only pages this person may open');
    await shot(p, 'dark');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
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
    try { await CASES[name](browser, base); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
