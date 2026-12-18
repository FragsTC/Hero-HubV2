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
const OUT_ROWS = '#hq-checks-root [data-rc-group="out"] [data-rc-row], #hq-checks-root [data-rc-group="overdue"] [data-rc-row]';

const CASES = {
  // A manager gets the React page; the legacy page draws nothing; figures, list, holders and weeks show.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo');
    const s = await d.page.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-rchecks'),
      legacy: document.getElementById('checks-root').innerHTML.length,
      legacyShown: document.getElementById('checks-root').offsetParent !== null,
      rows: document.querySelectorAll('#hq-checks-root [data-rc-row]').length,
      groups: [...document.querySelectorAll('#hq-checks-root [data-rc-group]')].map(g => g.getAttribute('data-rc-group')).join(','),
      drawer: !!document.querySelector('#hq-checks-root .rc-drawer'),
      surfaces: new Set([...document.querySelectorAll('#hq-checks-root .rc-card')].map(c => getComputedStyle(c).backgroundColor)).size,
      blur: [...document.querySelectorAll('#hq-checks-root *')].some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
      looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-checks-root') && a.effect.getComputedTiming().iterations === Infinity).length
    }));
    await shot(d.page, 'manager-desktop');
    await d.close();
    check(s.on && s.legacy === 0 && !s.legacyShown, 'legacy page still drew: ' + JSON.stringify(s));
    check(s.rows > 0 && s.groups === 'overdue,out,received' && !s.drawer, 'page parts: ' + JSON.stringify(s));
    check(s.surfaces === 1, 'cards do not share one surface (' + s.surfaces + ')');
    check(!s.blur && !s.looping, 'blur or looping animation on the page');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Pick a check that is out, mark it received: the inspector shows it as received, Home hears about it.
  async receive(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.evaluate(() => { window.__ev = 0; document.addEventListener('hq:checks-changed', () => window.__ev++); });
    const row = d.page.locator(OUT_ROWS).first(), id = await row.getAttribute('data-rc-row');
    const outBefore = await d.page.locator(OUT_ROWS).count();
    await row.click();
    await d.page.waitForTimeout(500);
    await shot(d.page, 'drawer');
    await d.page.locator('#hq-checks-root .rc-drawer .rc-rem-foot').getByRole('button', { name: /Mark received/ }).click();
    await d.page.waitForTimeout(1500);
    const where = await d.page.evaluate(id => { const e = document.querySelector('#hq-checks-root [data-rc-row="' + id + '"]'); return e ? e.closest('[data-rc-group]').getAttribute('data-rc-group') : ''; }, id);
    const outAfter = await d.page.locator(OUT_ROWS).count();
    const ev = await d.page.evaluate(() => window.__ev);
    await d.close();
    check(where === 'received' && outAfter === outBefore - 1, 'received check now in ' + where + ' (' + outBefore + ' -> ' + outAfter + ' out)');
    check(ev >= 1, 'no hq:checks-changed event');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Log a check: an empty save says what is missing; a filled one lands in the list.
  async log_check(browser, base) {
    const d = await open(browser, base + '?demo');
    const before = await d.page.locator(ROWS).count();
    await d.page.locator('#hq-checks-root .rc-top').getByRole('button', { name: /Log a check/ }).click();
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
      return { shown: shown.length, foreign: shown.filter(id => mine.indexOf(id) < 0).length, summary: !!document.querySelector('#hq-checks-root select[aria-label="Collected by"]') || /Monday summary/.test(document.querySelector('#hq-checks-root .rc-top').innerText) };
    });
    let acts = '';
    if (s.shown) { await d.page.locator(ROWS).first().click(); await d.page.waitForTimeout(400); acts = await d.page.locator('#hq-checks-root .rc-drawer').innerHTML(); }
    await shot(d.page, 'tech-desktop');
    await d.close();
    check(s.foreign === 0, s.foreign + ' checks from other people shown to a tech');
    check(!s.summary, 'tech sees the tech picker or Monday summary');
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
    const got = await d.page.locator('#hq-checks-root .rc-drawer [data-rc-detail]').getAttribute('data-rc-detail').catch(() => '');
    await d.close();
    check(got === id, 'opened ' + got + ', wanted ' + id);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Delete with Undo: the check leaves the list at once and comes back on Undo; nothing is deleted.
  async delete_undo(browser, base) {
    const d = await open(browser, base + '?demo');
    const row = d.page.locator(ROWS).first(), id = await row.getAttribute('data-rc-row');
    await row.click(); await d.page.waitForTimeout(400);
    await d.page.locator('#hq-checks-root .rc-drawer').getByRole('button', { name: /^Delete/ }).click();
    await d.page.waitForTimeout(500);
    const hidden = await d.page.locator(ROWS + '[data-rc-row="' + id + '"]').count();
    await d.page.getByRole('button', { name: /^Undo/ }).first().click();
    await d.page.waitForTimeout(7500);
    const back = await d.page.locator(ROWS + '[data-rc-row="' + id + '"]').count();
    await d.close();
    check(hidden === 0 && back === 1, 'hidden ' + hidden + ', back ' + back);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Who's holding checks: one entry per tech with checks out, totals add up, a click narrows the list to that tech.
  async holders(browser, base) {
    const d = await open(browser, base + '?demo');
    const s = await d.page.evaluate(() => {
      const outs = window.hqChecks.rows().filter(r => r.status === 'out');
      const techs = new Set(outs.map(r => r.created_by || r.created_by_name));
      const sum = outs.reduce((a, r) => a + Number(r.amount || 0), 0);
      const shown = [...document.querySelectorAll('#hq-checks-root [data-rc-holder] strong')].map(e => +e.textContent.replace(/[$,]/g, ''));
      return { techs: techs.size, n: shown.length, sum, shownSum: shown.reduce((a, b) => a + b, 0) };
    });
    await shot(d.page, 'holders');
    const h = d.page.locator('#hq-checks-root [data-rc-holder]').first(), k = await h.getAttribute('data-rc-holder');
    await h.click(); await d.page.waitForTimeout(500);
    const only = await d.page.evaluate(k => { const rows = window.hqChecks.rows(); return [...document.querySelectorAll('#hq-checks-root [data-rc-group="out"] [data-rc-row], #hq-checks-root [data-rc-group="overdue"] [data-rc-row]')]
      .map(e => rows.find(r => r.id === e.getAttribute('data-rc-row'))).every(r => (r.created_by || r.created_by_name) === k); }, k);
    await d.close();
    check(s.n === s.techs && Math.abs(s.sum - s.shownSum) < 0.01, 'holders: ' + JSON.stringify(s));
    check(only, 'clicking a tech did not narrow the list');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The drawer: it pushes the list narrower (not over it), keeps tabs for checks opened lately, folds groups, and closes on Escape.
  async drawer(browser, base) {
    const d = await open(browser, base + '?demo');
    const list = d.page.locator('#hq-checks-root .rc-list');
    const w0 = (await list.boundingBox()).width;
    await d.page.locator(ROWS).nth(0).click(); await d.page.waitForTimeout(500);
    await d.page.locator(ROWS).nth(2).click(); await d.page.waitForTimeout(500);
    const w1 = (await list.boundingBox()).width, dr = await d.page.locator('#hq-checks-root .rc-drawer').boundingBox();
    const tabs = await d.page.locator('#hq-checks-root .rc-tab').count();
    const overlap = dr.x < (await list.boundingBox()).x + w1;
    await shot(d.page, 'drawer-tabs');
    await d.page.locator('#hq-checks-root .rc-tab button[role="tab"]').nth(1).click(); await d.page.waitForTimeout(300);
    const first = await d.page.locator(ROWS).nth(0).getAttribute('data-rc-row');
    const showing = await d.page.locator('#hq-checks-root .rc-drawer').getAttribute('data-rc-drawer');
    await d.page.locator('#hq-checks-root [data-rc-group="received"] .rc-gh').click(); await d.page.waitForTimeout(300);
    const recvRows = await d.page.locator('#hq-checks-root [data-rc-group="received"] [data-rc-row]').count();
    await d.page.keyboard.press('Escape'); await d.page.waitForTimeout(500);
    const gone = await d.page.locator('#hq-checks-root .rc-drawer').count();
    await d.close();
    check(w1 < w0 - 300 && !overlap, 'list did not make room: ' + w0 + ' -> ' + w1);
    check(tabs === 2 && showing === first, 'tabs ' + tabs + ', showing ' + showing + ' wanted ' + first);
    check(recvRows === 0, 'Received did not fold');
    check(gone === 0, 'Escape did not close the drawer');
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
    const out = await d.page.locator(OUT_ROWS).count();
    await d.page.locator(OUT_ROWS).first().click(); await d.page.waitForTimeout(400);
    await d.page.locator('#hq-checks-root .rc-drawer .rc-rem-foot').getByRole('button', { name: /Mark received/ }).click();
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
    catch (e) { failed++; console.log("FAIL " + name + ": " + e.message.split("\n").filter(l => /intercepts|waiting for|FAIL|Timeout/.test(l)).slice(-3).join(" | ")); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
