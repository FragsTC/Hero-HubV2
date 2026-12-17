// The React Checks page (HeroHub_v104/src/checks), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/rchecks/rchecks-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8874);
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
  page.on('console', m => { if (/new Checks page did not load|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  if (!opts.stay) {
    await page.evaluate(() => window.goTo('checks'));
    await page.waitForFunction(() => document.querySelector('#hq-checks-root [data-rc-row], #hq-checks-root .rc-empty, #checks-root .ck-grid'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(600);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
const ROWS = '#hq-checks-root [data-rc-row]';

const CASES = {
  // A manager gets the React page; the legacy page draws nothing; figures, list, holders and weeks show.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo');
    const s = await d.page.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-rchecks'),
      legacy: document.getElementById('checks-root').innerHTML.length,
      legacyShown: document.getElementById('checks-root').offsetParent !== null,
      rows: document.querySelectorAll('#hq-checks-root [data-rc-row]').length,
      figs: document.querySelectorAll('#hq-checks-root [data-rc-fig]').length,
      hold: !!document.querySelector('#hq-checks-root .rc-hold'), weeks: !!document.querySelector('#hq-checks-root .rc-weeks'),
      surfaces: new Set([...document.querySelectorAll('#hq-checks-root .rc-card')].map(c => getComputedStyle(c).backgroundColor)).size,
      blur: [...document.querySelectorAll('#hq-checks-root *')].some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
      looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-checks-root') && a.effect.getComputedTiming().iterations === Infinity).length
    }));
    await shot(d.page, 'manager-desktop');
    await d.close();
    check(s.on && s.legacy === 0 && !s.legacyShown, 'legacy page still drew: ' + JSON.stringify(s));
    check(s.rows > 0 && s.figs > 0 && s.hold && s.weeks, 'page parts: ' + JSON.stringify(s));
    check(s.surfaces === 1, 'cards do not share one surface (' + s.surfaces + ')');
    check(!s.blur && !s.looping, 'blur or looping animation on the page');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Pick a check that is out, mark it received: the inspector shows it as received, Home hears about it.
  async receive(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.evaluate(() => { window.__ev = 0; document.addEventListener('hq:checks-changed', () => window.__ev++); });
    await d.page.locator('#hq-checks-root .rh-pill', { hasText: 'Still out' }).click();
    await d.page.waitForTimeout(400);
    const row = d.page.locator(ROWS).first(), id = await row.getAttribute('data-rc-row');
    const outBefore = await d.page.locator(ROWS).count();
    await row.click();
    await d.page.waitForTimeout(400);
    await shot(d.page, 'inspector');
    await d.page.locator('#hq-checks-root .rc-insp').getByRole('button', { name: /Mark received/ }).click();
    await d.page.waitForTimeout(1500);
    const st = await d.page.evaluate(id => (window.HubDB.__demo ? null : null) || [...document.querySelectorAll('#hq-checks-root [data-rc-row]')].map(e => e.getAttribute('data-rc-row')).indexOf(id), id);
    const outAfter = await d.page.locator(ROWS).count();
    const ev = await d.page.evaluate(() => window.__ev);
    await d.close();
    check(st === -1 && outAfter === outBefore - 1, 'received check still listed under Still out (' + outBefore + ' -> ' + outAfter + ')');
    check(ev >= 1, 'no hq:checks-changed event');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Log a check: an empty save says what is missing; a filled one lands in the list.
  async log_check(browser, base) {
    const d = await open(browser, base + '?demo');
    const before = await d.page.locator(ROWS).count();
    await d.page.locator('#hq-checks-root .rc-top').getByRole('button', { name: /Log a Check/ }).click();
    await d.page.waitForTimeout(500);
    const sheet = d.page.locator('.rc-sheet');
    await sheet.getByRole('button', { name: /^Save check/ }).click();
    const why = await sheet.locator('.rc-err').innerText();
    await sheet.locator('#rc-customer').fill('Test Customer Zed');
    await sheet.locator('#rc-amount').fill('1,250.5x');
    await sheet.locator('#rc-no').fill('4411');
    await sheet.getByRole('button', { name: /^Save check/ }).click();
    const why2 = await sheet.locator('.rc-err').innerText();
    await sheet.locator('#rc-amount').fill('1,250.50');
    await shot(d.page, 'form');
    await sheet.getByRole('button', { name: /^Save check/ }).click();
    await d.page.waitForTimeout(1500);
    const after = await d.page.locator(ROWS).count();
    const found = await d.page.locator(ROWS, { hasText: 'Test Customer Zed' }).count();
    const open_ = await d.page.locator('.rc-sheet').count();
    await d.close();
    check(/customer/i.test(why), 'empty save said: ' + why);
    check(/dollars and cents/.test(why2), 'bad amount said: ' + why2);
    check(found === 1 && after === before + 1 && open_ === 0, 'new check not listed (' + before + ' -> ' + after + ', sheet open ' + open_ + ')');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech sees only their own checks and no manager actions.
  async tech_page(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const s = await d.page.evaluate(() => {
      const me = window.authUser.uid || window.authUser.id;
      const mine = (window.hqChecks.rows() || []).filter(r => r.created_by === me).map(r => r.id);
      const shown = [...document.querySelectorAll('#hq-checks-root [data-rc-row]')].map(e => e.getAttribute('data-rc-row'));
      return { shown: shown.length, foreign: shown.filter(id => mine.indexOf(id) < 0).length, summary: !!document.querySelector('#hq-checks-root .rc-hold') };
    });
    let acts = '';
    if (s.shown) { await d.page.locator(ROWS).first().click(); await d.page.waitForTimeout(400); acts = await d.page.locator('#hq-checks-root .rc-insp').innerText(); }
    await shot(d.page, 'tech-desktop');
    await d.close();
    check(s.foreign === 0, s.foreign + ' checks from other people shown to a tech');
    check(!s.summary, 'tech sees Who\u2019s holding checks');
    check(!/Mark received/.test(acts), 'tech has Mark received');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phone: the blue page header, a check opens in a bottom sheet, the FAB opens the form.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, mobile: true });
    const hero = await d.page.locator('#hq-checks-root .pgh').count();
    await shot(d.page, 'manager-phone');
    await d.page.locator(ROWS).first().click();
    await d.page.waitForTimeout(700);
    const sheet = await d.page.locator('.rc-layer.is-phone .rc-detail').count();
    await shot(d.page, 'phone-sheet');
    await d.page.keyboard.press('Escape');
    await d.page.waitForTimeout(500);
    const closed = await d.page.locator('.rc-sheet').count();
    await d.page.evaluate(() => window.hqLogCheck());
    await d.page.waitForTimeout(600);
    const form = await d.page.locator('.rc-sheet #rc-customer').count();
    await d.close();
    check(hero === 1, 'no phone page header');
    check(sheet === 1 && closed === 0, 'check sheet: open ' + sheet + ', after Escape ' + closed);
    check(form === 1, 'hqLogCheck did not open the form');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A notification link ('#checks:<id>') opens that check.
  async open_link(browser, base) {
    const d = await open(browser, base + '?demo');
    const id = await d.page.evaluate(() => window.hqChecks.rows().filter(r => r.status === 'out')[1].id);
    await d.page.evaluate(id => window.hqChecks.open(id), id);
    await d.page.waitForTimeout(600);
    const got = await d.page.locator('#hq-checks-root .rc-insp [data-rc-detail]').getAttribute('data-rc-detail').catch(() => '');
    await d.close();
    check(got === id, 'opened ' + got + ', wanted ' + id);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Delete with Undo: the check leaves the list at once and comes back on Undo; nothing is deleted.
  async delete_undo(browser, base) {
    const d = await open(browser, base + '?demo');
    const row = d.page.locator(ROWS).first(), id = await row.getAttribute('data-rc-row');
    await row.click(); await d.page.waitForTimeout(400);
    await d.page.locator('#hq-checks-root .rc-insp').getByRole('button', { name: /^Delete/ }).click();
    await d.page.waitForTimeout(500);
    const hidden = await d.page.locator(ROWS + '[data-rc-row="' + id + '"]').count();
    await d.page.getByRole('button', { name: /^Undo/ }).first().click();
    await d.page.waitForTimeout(7500);
    const back = await d.page.locator(ROWS + '[data-rc-row="' + id + '"]').count();
    await d.close();
    check(hidden === 0 && back === 1, 'hidden ' + hidden + ', back ' + back);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?checks=old brings back the previous page on this device; ?checks=new turns React back on.
  async fallback(browser, base) {
    const d = await open(browser, base + '?demo&checks=old');
    const old = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rchecks'), react: !!document.getElementById('hq-checks-root'), legacy: !!document.querySelector('#checks-root .ck-grid'), mode: window.hqShell.checks.mode() }));
    await d.page.goto(base + '?demo&checks=new');
    await d.page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 });
    await d.page.waitForTimeout(1200);
    const now = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rchecks'), react: !!document.getElementById('hq-checks-root'), mode: window.hqShell.checks.mode() }));
    await d.close();
    check(!old.cls && !old.react && old.legacy && old.mode === 'old', 'old: ' + JSON.stringify(old));
    check(now.cls && now.react && now.mode === 'new', 'new: ' + JSON.stringify(now));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Home's Checks card still counts and still follows a receive made on the Checks page.
  async home_follows(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.locator('#hq-checks-root .rh-pill', { hasText: 'Still out' }).click();
    await d.page.waitForTimeout(500);
    const out = await d.page.locator(ROWS).count();
    await d.page.locator(ROWS).first().click(); await d.page.waitForTimeout(300);
    await d.page.locator('#hq-checks-root .rc-insp').getByRole('button', { name: /Mark received/ }).click();
    await d.page.waitForTimeout(2000);
    const homeRows = await d.page.evaluate(() => { const c = document.querySelector('[data-rh-card="checks"] [data-rh-out]'); return c ? +c.getAttribute('data-rh-out') : -1; });
    await d.close();
    check(homeRows === out - 1, 'Home shows ' + homeRows + ' out, page had ' + out + ' before one was received');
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
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
