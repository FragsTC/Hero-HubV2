// The floating toolbar dock and the W / C / U / T / K page keys (HeroHub_v104/src/dock), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/dock/dock-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8875);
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
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.reduce ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Hero HQ: the toolbar dock did not load|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.dock, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(opts.wait || 3000);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
const cur = page => page.evaluate(() => window.hqNav.current());
const home = async page => { await page.evaluate(() => window.hqNav.go('home')); await page.waitForTimeout(600); };
const press = async (page, key) => { await page.keyboard.press(key); await page.waitForTimeout(900); return cur(page); };

const CASES = {
  // Desktop: the dock floats at the bottom of the page area with Tim's six buttons, the open page marked.
  async desktop(browser, base) {
    const d = await open(browser, base + '?demo&dock=new'), p = d.page;
    const s = await p.evaluate(() => {
      const r = document.querySelector('.tdk-pill').getBoundingClientRect();
      return { ids: [...document.querySelectorAll('[data-dock]')].map(b => b.getAttribute('data-dock')), top: r.top, h: innerHeight, left: r.left, w: r.width,
        strip: document.querySelector('.tdk-strip').getBoundingClientRect().width };
    });
    check(s.ids.join() === 'workspace,calendar,upsells,time-off,trucks,menu', 'six buttons in order: ' + s.ids);
    check(s.top > s.h - 90 && s.left > 270, 'floats at the bottom, right of the sidebar: ' + JSON.stringify(s));
    check(s.strip > 200, 'the icon strip is open (measured after the dock shows): ' + s.strip);
    await p.click('[data-dock="calendar"]'); await p.waitForTimeout(900);
    check(await cur(p) === 'calendar', 'Calendar button opens Calendar');
    check(await p.evaluate(() => document.querySelector('[data-dock="calendar"]').getAttribute('aria-current') === 'page'), 'the open page is marked');
    await p.hover('[data-dock="upsells"]'); await p.waitForTimeout(500);
    const tip = await p.evaluate(() => ({ o: getComputedStyle(document.querySelector('.tdk-rail')).opacity, text: document.querySelector('.tdk-rail').textContent }));
    check(+tip.o > 0.9 && /UpsellsU/.test(tip.text), 'hover shows the label rail with the key: ' + JSON.stringify(tip));
    await shot(p, 'desktop');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // The five keys jump to their pages from anywhere.
  async keys(browser, base) {
    const d = await open(browser, base + '?demo&dock=new'), p = d.page;
    for (const [k, id] of [['w', 'boards'], ['c', 'calendar'], ['u', 'upsells'], ['t', 'timeoff'], ['k', 'truckinspect'], ['Shift+W', 'boards']]) {
      await home(p); check(await press(p, k) === id, k + ' opens ' + id + ', got ' + await cur(p));
    }
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Typing, key combinations and open dialogs keep their keys.
  async ignores(browser, base) {
    const d = await open(browser, base + '?demo&dock=new'), p = d.page;
    await p.evaluate(() => window.hqNav.go('teamchat')); await p.waitForTimeout(900);
    await p.click('#tc-input'); await p.keyboard.type('wcutk');
    check(await cur(p) === 'teamchat' && /wcutk/.test(await p.evaluate(() => document.getElementById('tc-input').value || document.getElementById('tc-input').textContent)), 'typing in the chat box stays in chat');
    await p.evaluate(() => { document.activeElement.blur(); const t = document.createElement('textarea'); t.id = 'x-ta'; document.body.appendChild(t); const s = document.createElement('select'); s.id = 'x-sel'; s.innerHTML = '<option>a</option>'; document.body.appendChild(s);
      const c = document.createElement('div'); c.id = 'x-ce'; c.contentEditable = 'true'; document.body.appendChild(c); });
    for (const sel of ['#x-ta', '#x-sel', '#x-ce']) { await p.focus(sel); check(await press(p, 'c') === 'teamchat', 'C ignored in ' + sel); }
    await p.evaluate(() => document.activeElement.blur());
    for (const k of ['Control+c', 'Meta+c', 'Alt+u']) check(await press(p, k) === 'teamchat', k + ' does not switch pages');
    await p.evaluate(() => { const m = document.createElement('div'); m.id = 'x-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.style.cssText = 'position:fixed;top:0;left:0;width:10px;height:10px'; document.body.appendChild(m); });
    check(await press(p, 'u') === 'teamchat', 'U does nothing while a dialog is open');
    await p.evaluate(() => document.getElementById('x-modal').remove());
    check(await press(p, 'u') === 'upsells', 'and works again once it closes');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Quick Nav fans out the circular menu; an item opens its page; Escape and a click outside close it.
  async quicknav(browser, base) {
    const d = await open(browser, base + '?demo&dock=new'), p = d.page;
    await p.click('[data-dock="menu"]'); await p.waitForTimeout(700);
    const ids = await p.evaluate(() => [...document.querySelectorAll('[data-dock-menu]')].map(b => b.getAttribute('data-dock-menu')));
    const ok = await p.evaluate(l => l.every(id => window.hqNav.canSee(id)), ids);
    check(ids.length >= 3 && ok, 'menu lists pages this person can open: ' + ids);
    const above = await p.evaluate(() => { const a = document.querySelector('[data-dock="menu"]').getBoundingClientRect(); return [...document.querySelectorAll('.ccm-item')].every(i => i.getBoundingClientRect().bottom < a.top + 4); });
    check(above, 'the arc sits above the dock');
    await p.hover('[data-dock-menu="checks"]'); await p.waitForTimeout(300); await shot(p, 'quicknav');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    check(await p.evaluate(() => !document.querySelector('.ccm-item')), 'Escape closes it');
    await p.click('[data-dock="menu"]'); await p.waitForTimeout(500); await p.mouse.click(700, 300); await p.waitForTimeout(400);
    check(await p.evaluate(() => !document.querySelector('.ccm-item')), 'a click outside closes it');
    await p.click('[data-dock="menu"]'); await p.waitForTimeout(600); await p.click('[data-dock-menu="checks"]'); await p.waitForTimeout(900);
    check(await cur(p) === 'checks', 'Checks opens from the menu: ' + await cur(p));
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Phones keep their own tab bar: no floating dock under the desktop layout. The keys still work.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo&dock=new', { viewport: { width: 390, height: 844 } }), p = d.page;
    check(await p.evaluate(() => { const e = document.querySelector('.tdk-dock'); return !e || getComputedStyle(e).display === 'none'; }), 'no dock on phones');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // The dock and the keys are off unless a device turns them on with ?dock=new (off for everyone since v8.89.0).
  async off(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    check(await p.evaluate(() => getComputedStyle(document.querySelector('.tdk-dock') || document.body).display === 'none' || !document.querySelector('.tdk-dock')), 'dock hidden by default');
    check(await press(p, 'c') === 'home', 'keys off by default');
    await p.evaluate(() => window.hqShell.dock.set('new')); await p.waitForTimeout(800);
    check(await press(p, 'c') === 'calendar', 'back on after set(new)');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Dark theme and reduced motion: still works, the menu items just appear.
  async dark(browser, base) {
    const d = await open(browser, base + '?demo&dock=new', { reduce: true }), p = d.page;
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await p.waitForTimeout(300);
    await p.click('[data-dock="menu"]'); await p.waitForTimeout(300);
    check(await p.evaluate(() => document.querySelectorAll('.ccm-item').length >= 3), 'menu opens with reduced motion');
    await shot(p, 'dark'); await p.keyboard.press('Escape');
    check(await press(p, 't') === 'timeoff', 'T opens Time off');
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
