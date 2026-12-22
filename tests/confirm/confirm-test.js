// The shared React confirm (HeroHub_v104/src/shell/confirm.jsx), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/confirm/confirm-test.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8879);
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
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  return { page, errors, close: () => ctx.close() };
}
const BOX = '[data-hq-confirm] [role="alertdialog"]';
const ask = (p, msg, o) => p.evaluate(([msg, o]) => { window.__ans = 'pending'; window.hqConfirm(msg, o).then(v => { window.__ans = v; }); }, [msg, o || null]);
const ans = p => p.evaluate(() => window.__ans);

const CASES = {
  // hqConfirm is the React one; title and body split like the old dialog; OK answers true.
  async takes_over(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const is = await p.evaluate(() => ({ react: !!window.hqConfirm.react, legacy: typeof window.hqConfirmLegacy }));
    await ask(p, 'Send it anyway? This request is 4 hrs over the PTO left.', { ok: 'Send anyway', danger: false });
    await p.waitForSelector(BOX); await p.waitForTimeout(250);
    const s = await p.evaluate(B => ({ t: document.querySelector(B + ' h2').innerText, b: (document.querySelector(B + ' p') || {}).innerText, ok: document.querySelector('[data-hq-confirm-ok]').innerText, old: !!document.querySelector('.hq-dlg-ic'), focus: document.activeElement.hasAttribute('data-hq-confirm-ok'),
      blur: [...document.querySelectorAll('[data-hq-confirm] *')].some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)) }), BOX);
    await p.screenshot({ path: path.join(__dirname, 'shots', 'confirm.png') });
    await p.locator('[data-hq-confirm-ok]').click(); await p.waitForTimeout(400);
    const a = await ans(p), gone = await p.locator(BOX).count();
    await d.close();
    check(is.react && is.legacy === 'function', 'not taken over: ' + JSON.stringify(is));
    check(s.t === 'Send it anyway?' && /4 hrs over/.test(s.b) && s.ok === 'Send anyway' && !s.old && s.focus && !s.blur, 'dialog: ' + JSON.stringify(s));
    check(a === true && gone === 0, 'answer ' + a + ', still open ' + gone);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A delete is red, focuses Cancel, and Escape, the scrim and Cancel all answer false.
  async danger_and_cancel(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await ask(p, 'Delete this upsell?');
    await p.waitForSelector(BOX); await p.waitForTimeout(250);
    const s = await p.evaluate(B => ({ danger: document.querySelector(B).classList.contains('is-danger'), ok: document.querySelector('[data-hq-confirm-ok]').innerText, focusNo: document.activeElement.hasAttribute('data-hq-confirm-no') }), BOX);
    await p.keyboard.press('Escape'); await p.waitForTimeout(350);
    const a1 = await ans(p);
    await ask(p, 'Remove this truck?'); await p.waitForSelector(BOX);
    await p.mouse.click(10, 10); await p.waitForTimeout(350);
    const a2 = await ans(p);
    await ask(p, 'Archive it?'); await p.waitForSelector(BOX);
    await p.locator('[data-hq-confirm-no]').click(); await p.waitForTimeout(350);
    const a3 = await ans(p);
    await d.close();
    check(s.danger && s.ok === 'Delete' && s.focusNo, 'danger: ' + JSON.stringify(s));
    check(a1 === false && a2 === false && a3 === false, 'cancel answers: ' + [a1, a2, a3]);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Over an open sheet, Escape closes only the confirm. Two asks in a row are answered in order.
  async over_a_sheet_and_queue(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(() => window.goTo('truckinspect')); await p.waitForTimeout(1200);
    await p.locator('[data-rk-edit-fleet]').first().click();
    await p.locator('[data-tb-fleet]').click();
    await p.waitForSelector('[data-rk-dialog="fleet"]');
    await ask(p, 'Delete it?'); await p.waitForSelector(BOX);
    await p.keyboard.press('Escape'); await p.waitForTimeout(450);
    const s = await p.evaluate(B => ({ confirm: !!document.querySelector(B), sheet: !!document.querySelector('[data-rk-dialog="fleet"]') }), BOX);
    await p.evaluate(() => { window.__q = []; window.hqConfirm('First question?').then(v => window.__q.push('1:' + v)); window.hqConfirm('Second question?').then(v => window.__q.push('2:' + v)); });
    await p.waitForSelector(BOX);
    const t1 = await p.locator(BOX + ' h2').innerText();
    await p.locator('[data-hq-confirm-ok]').click(); await p.waitForTimeout(450);
    const t2 = await p.locator(BOX + ' h2').innerText();
    await p.locator('[data-hq-confirm-no]').click(); await p.waitForTimeout(450);
    const q = await p.evaluate(() => window.__q.join(','));
    await d.close();
    check(!s.confirm && s.sheet, 'escape: ' + JSON.stringify(s));
    check(t1 === 'First question?' && t2 === 'Second question?' && q === '1:true,2:false', 'queue: ' + [t1, t2, q]);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phone: a sheet from the bottom with full-width buttons.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, mobile: true }), p = d.page;
    await ask(p, 'Delete this event? It comes off everyone’s calendar.');
    await p.waitForSelector(BOX); await p.waitForTimeout(300);
    const r = await p.evaluate(B => { const b = document.querySelector(B).getBoundingClientRect(), k = document.querySelector('[data-hq-confirm-ok]').getBoundingClientRect(); return { bottom: Math.round(innerHeight - b.bottom), w: Math.round(b.width), bh: Math.round(k.height) }; }, BOX);
    await p.screenshot({ path: path.join(__dirname, 'shots', 'confirm-phone.png') });
    await d.close();
    check(r.bottom <= 1 && r.w >= 388 && r.bh >= 44, 'phone sheet: ' + JSON.stringify(r));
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
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 9).join(' | ')); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
