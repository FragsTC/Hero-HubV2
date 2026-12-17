// The React Admin page (HeroHub_v104/src/admin) on the built app in demo mode.
// js/app.js (adminDashboardLoad), js/team-admin.js (hqAdminAttention) and js/content.js (hqWording) keep the data and saves.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/admin/radmin-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8883);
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
const PHONE = { width: 390, height: 844 };
const ROOT = '#hq-admin-root';
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Admin page did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  if (opts.screen !== false) {
    await page.evaluate(() => window.goTo('admin'));
    await page.waitForFunction(() => document.querySelector('#hq-admin-root [data-rad-glance]') && window.hqAdminDash, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1000);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png'), fullPage: true });
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-admin-root *, .rad-layer *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-admin-root, .rad-layer') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: all.filter(e => e.tagName === 'BUTTON' && !e.closest('.pgh') && e.offsetHeight && e.offsetHeight < 48 && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14).map(e => e.className).slice(0, 3),
    bars: document.querySelectorAll('#hq-admin-root progress, #hq-admin-root [role="progressbar"]').length
  };
});
const sheet = p => p.locator('.rad-layer .rc-sheet');

const CASES = {
  // The numbers match js/app.js's, counts at 0 are left out, the legacy dashboard is not drawn, calm rules hold.
  async desktop_page(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const s = await p.evaluate(() => {
      const dash = window.hqAdminDash, n = k => Array.isArray(dash[k]) ? dash[k].length : dash[k];
      return { on: document.documentElement.classList.contains('hq-radmin'), legacyShown: !!document.getElementById('admin-dashboard-section').offsetParent,
        want: ['checked', 'repair', 'unread', 'pending'].filter(k => n(k) == null || n(k) > 0), got: [...document.querySelectorAll('#hq-admin-root [data-rad-stat]')].map(b => b.getAttribute('data-rad-stat')),
        vals: Object.fromEntries([...document.querySelectorAll('#hq-admin-root [data-rad-stat]')].map(b => [b.getAttribute('data-rad-stat'), b.querySelector('b').textContent.trim()])),
        nums: { checked: n('checked'), repair: n('repair'), unread: n('unread'), pending: n('pending') },
        words: document.querySelectorAll('#hq-admin-root [data-rad-word]').length, wantWords: window.hqWording.labels().length };
    });
    const c = await calm(p);
    await shot(p, 'desktop');
    await d.close();
    check(s.on && !s.legacyShown, 'legacy page showing: ' + JSON.stringify(s));
    check(s.got.join() === s.want.join(), 'stats shown ' + s.got + ', want ' + s.want);
    check(s.got.every(k => s.nums[k] == null ? s.vals[k] === '–' : s.vals[k] === String(s.nums[k])), 'numbers: ' + JSON.stringify(s));
    check(s.words === s.wantWords && s.words > 0, 'wording rows ' + s.words + ' of ' + s.wantWords);
    check(!c.blur && !c.looping && !c.pills.length && !c.bars, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A stat opens its page; Open Team Directory opens the directory.
  async actions(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const first = await p.locator(ROOT + ' [data-rad-stat]').first().getAttribute('data-rad-stat');
    await p.locator(ROOT + ' [data-rad-stat]').first().click(); await p.waitForTimeout(700);
    const at = await p.evaluate(() => document.querySelector('.screen.active') && document.querySelector('.screen.active').id);
    await p.evaluate(() => window.goTo('admin')); await p.waitForTimeout(800);
    await p.locator(ROOT).getByRole('button', { name: 'Open Team Directory' }).click(); await p.waitForTimeout(700);
    const at2 = await p.evaluate(() => document.querySelector('.screen.active').id);
    await d.close();
    const want = { checked: 'assets', repair: 'assets', unread: 'announcements', pending: 'timeoff' }[first];
    check(at === want, first + ' opened ' + at + ', want ' + want);
    check(at2 === 'profiles', 'team directory: ' + at2);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Wording: Edit opens the React sheet with a live preview; Save goes through js/content.js; the page shows "edited".
  async wording(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const key = await p.evaluate(() => window.hqWording.labels().find(l => !l.custom).key);
    await p.locator(ROOT + ' [data-rad-word="' + key + '"]').getByRole('button', { name: 'Edit' }).click(); await p.waitForTimeout(500);
    const legacy = await p.evaluate(() => !!document.querySelector('#hq-text-dlg:not([hidden])'));
    await p.fill('#rad-text', 'First line\n- a **bold** point'); await p.waitForTimeout(200);
    const pv = await p.evaluate(() => document.querySelector('.rad-pv').innerHTML);
    await sheet(p).getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForTimeout(800);
    const s = await p.evaluate(k => ({ custom: window.hqWording.custom(k), row: document.querySelector('#hq-admin-root [data-rad-word="' + k + '"]').innerText, open: !!document.querySelector('.rad-layer .rc-sheet') }), key);
    await d.close();
    check(!legacy, 'legacy wording dialog opened');
    check(/<strong>bold<\/strong>/.test(pv) && /<li>/.test(pv), 'preview: ' + pv);
    check(s.custom && /edited/.test(s.row) && !s.open, 'save: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The edit-mode switch turns on the Edit buttons on the pages; one of those opens the same React sheet.
  async wording_mode(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.locator(ROOT + ' #rad-wording [role="switch"]').click(); await p.waitForTimeout(400);
    const on = await p.evaluate(() => ({ mode: window.hqWording.editMode(), btns: document.querySelectorAll('.hq-text-edit').length }));
    await p.evaluate(() => { const k = window.hqWording.labels()[0].key; window.hhEditWording(k); }); await p.waitForTimeout(500);
    const sh = await sheet(p).count();
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.locator(ROOT + ' #rad-wording [role="switch"]').click(); await p.waitForTimeout(300);
    const off = await p.evaluate(() => window.hqWording.editMode());
    await d.close();
    check(on.mode && on.btns > 0, 'edit mode: ' + JSON.stringify(on));
    check(sh === 1, 'page Edit button did not open the React sheet');
    check(!off, 'edit mode stayed on');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: the blue hero, the same sections, nothing wider than the screen.
  async phone_page(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE, mobile: true }), p = d.page;
    const s = await p.evaluate(() => ({ hero: !!document.querySelector('#hq-admin-root .pgh'), wide: document.documentElement.scrollWidth > innerWidth + 1, glance: !!document.querySelector('#hq-admin-root [data-rad-glance]') }));
    await shot(p, 'phone');
    await d.close();
    check(s.hero && s.glance && !s.wide, 'phone: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?admin=old brings back the previous page on this device; ?admin=new turns React back on.
  async old_switch(browser, base) {
    const d = await open(browser, base + '?demo&admin=old'), p = d.page;
    await p.waitForTimeout(800);
    const a = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-radmin'), legacy: (document.getElementById('ad-assets-out') || {}).textContent, wording: !!document.getElementById('hq-wording'), root: !!document.getElementById('hq-admin-root'), stored: localStorage.getItem('hq-admin') }));
    await p.goto(base + '?demo&admin=new'); await p.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 });
    await p.waitForTimeout(1200); await p.evaluate(() => window.goTo('admin')); await p.waitForTimeout(1200);
    const b = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-radmin'), glance: !!document.querySelector('#hq-admin-root [data-rad-glance]'), stored: localStorage.getItem('hq-admin') }));
    await d.close();
    check(!a.on && /\d/.test(a.legacy || '') && a.wording && !a.root && a.stored === 'old', 'old page: ' + JSON.stringify(a));
    check(b.on && b.glance && b.stored === null, 'back to new: ' + JSON.stringify(b));
    check(!d.errors.length, d.errors.join(' | '));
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
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 3).join(' | ')); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
