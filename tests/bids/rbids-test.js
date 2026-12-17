// The React Bids page (HeroHub_v104/src/bids) on the built app in demo mode. js/bids.js still loads the bids and does
// the saves (window.hqBids); these check the React side. tests/bids/bids-test.js tests the previous page (?bids=old).
// Run:  (cd HeroHub_v104 && npm run build) && node tests/bids/rbids-test.js [case,...]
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
const ROOT = '#hq-bids-root';

async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Bids page did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.goTo('bids'));
  await page.waitForFunction(() => document.querySelector('#hq-bids-root [data-rbq-row], #hq-bids-root [data-rbq-empty], #bids [data-bq-open]'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png') });
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-bids-root *, .rbq-layer *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-bids-root, .rbq-layer') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: all.filter(e => e.tagName === 'BUTTON' && !e.closest('.rh-halo') && !e.closest('.hq-rhero') && e.offsetHeight && e.offsetHeight < 48 && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14).map(e => e.className).slice(0, 3),
    bars: document.querySelectorAll('#hq-bids-root progress, #hq-bids-root [role="progressbar"]').length
  };
});
const rows = p => p.$$eval(ROOT + ' [data-rbq-row]', e => e.map(x => x.getAttribute('data-rbq-row')));
const tab = (p, name) => p.locator(ROOT + ' [data-rh-toggle="rbq-tab"]').getByRole('tab', { name: new RegExp('^' + name) });
const sheet = p => p.locator('.rbq-layer .rc-sheet');
const sheetBtn = (p, name) => sheet(p).getByRole('button', { name, exact: true });
const errText = p => sheet(p).locator('.rc-err, .sp-err').first().innerText().catch(() => '');

const CASES = {
  // A manager gets the React page with every open bid as a row; the previous page drew nothing; calm rules hold.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const s = await p.evaluate(() => {
      const st = window.hqBids.state(), open = st.rows.filter(r => ['new', 'reviewing', 'bidding', 'submitted'].includes(r.status));
      return { on: document.documentElement.classList.contains('hq-rbids'), legacy: document.querySelectorAll('#bids [data-bq-open]').length, mgr: st.mgr, want: open.length,
        sum: document.querySelector('#hq-bids-root [data-rbq-sum]').innerText.replace(/\s+/g, ' ') };
    });
    const n = (await rows(p)).length, c = await calm(p);
    await shot(p, 'manager-desktop');
    await d.close();
    check(s.on && !s.legacy && s.mgr, 'not the React manager page: ' + JSON.stringify(s));
    check(n === s.want && n > 0, 'rows ' + n + ', open bids ' + s.want);
    check(/new to review/.test(s.sum) && /won this year/.test(s.sum), 'summary: ' + s.sum);
    check(!c.blur && !c.looping && !c.pills.length && !c.bars, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Tabs: New shows only new bids, Closed only won, lost and passed; the pick goes to the data file.
  async tabs(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await tab(p, 'New').click(); await p.waitForTimeout(400);
    const a = await p.evaluate(() => { const ids = [...document.querySelectorAll('#hq-bids-root [data-rbq-row]')].map(x => x.getAttribute('data-rbq-row')); const st = window.hqBids.state();
      return { filter: st.filter, n: ids.length, all: ids.every(id => st.rows.find(r => r.id === id).status === 'new'), want: st.rows.filter(r => r.status === 'new').length }; });
    await tab(p, 'Closed').click(); await p.waitForTimeout(400);
    const b = await p.evaluate(() => { const ids = [...document.querySelectorAll('#hq-bids-root [data-rbq-row]')].map(x => x.getAttribute('data-rbq-row')); const st = window.hqBids.state();
      return { n: ids.length, all: ids.every(id => ['won', 'lost', 'passed'].includes(st.rows.find(r => r.id === id).status)) }; });
    await d.close();
    check(a.filter === 'new' && a.n === a.want && a.all, 'New tab: ' + JSON.stringify(a));
    check(b.n > 0 && b.all, 'Closed tab: ' + JSON.stringify(b));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A bid's sheet: a bad amount is refused with the previous page's message; a good one saves the status and amount.
  async status_save(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const id = await p.evaluate(() => window.hqBids.state().rows.find(r => r.status === 'reviewing').id);
    await p.click(ROOT + ' [data-rbq-row="' + id + '"] .rbq-rowbtn'); await p.waitForTimeout(400);
    await sheet(p).locator('[data-sp-choice="rbq-st"] [data-v="submitted"]').click();
    await p.fill('#rbq-amount', 'twelve'); await sheetBtn(p, 'Save').click(); await p.waitForTimeout(300);
    const e1 = await errText(p);
    await p.fill('#rbq-amount', '12500'); await p.fill('#rbq-notes', 'Sent Tuesday'); await sheetBtn(p, 'Save').click(); await p.waitForTimeout(900);
    const r = await p.evaluate(id => { const x = window.hqBids.state().rows.find(r => r.id === id); const row = document.querySelector('#hq-bids-root [data-rbq-row="' + id + '"]');
      return { status: x.status, amount: x.amount, notes: x.notes, row: row && row.innerText.replace(/\s+/g, ' '), open: !!document.querySelector('.rbq-layer .rc-sheet') }; }, id);
    await d.close();
    check(/amount doesn.t look right/.test(e1), 'bad amount message: ' + e1);
    check(r.status === 'submitted' && +r.amount === 12500 && r.notes === 'Sent Tuesday' && !r.open, 'saved: ' + JSON.stringify(r));
    check(/\$12,500/.test(r.row) && /Submitted/.test(r.row), 'row: ' + r.row);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Add a bid: no title and a bad link are refused with the previous page's messages; then it saves as a new row.
  async add_form(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const before = await p.evaluate(() => window.hqBids.state().rows.length);
    await p.locator(ROOT).getByRole('button', { name: 'Add a bid' }).click(); await p.waitForTimeout(400);
    await sheetBtn(p, 'Add bid').click(); await p.waitForTimeout(200);
    const e1 = await errText(p);
    await p.fill('#rbq-title', 'Test windows, town hall'); await p.fill('#rbq-agency', 'Town of Test'); await p.fill('#rbq-url', 'example.gov/bid');
    await sheetBtn(p, 'Add bid').click(); await p.waitForTimeout(200);
    const e2 = await errText(p);
    await p.fill('#rbq-url', 'https://example.gov/bid'); await p.click('label[for="rbq-svc-windows"]').catch(() => p.check('#rbq-svc-windows'));
    await sheetBtn(p, 'Add bid').click(); await p.waitForTimeout(900);
    const r = await p.evaluate(() => { const st = window.hqBids.state(), x = st.rows.find(r => r.title === 'Test windows, town hall');
      return { n: st.rows.length, x: x && { status: x.status, agency: x.agency, services: x.services }, row: !!(x && document.querySelector('#hq-bids-root [data-rbq-row="' + x.id + '"]')), open: !!document.querySelector('.rbq-layer .rc-sheet') }; });
    await d.close();
    check(/Say what the work is/.test(e1), 'empty message: ' + e1);
    check(/must start with http/.test(e2), 'link message: ' + e2);
    check(r.n === before + 1 && r.x && r.x.status === 'reviewing' && r.x.agency === 'Town of Test' && r.row && !r.open, 'added: ' + JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Delete asks in Hero HQ's own dialog; No keeps the bid, Delete removes it.
  async delete_asks(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const id = (await rows(p))[0];
    await p.click(ROOT + ' [data-rbq-row="' + id + '"] .rbq-rowbtn'); await p.waitForTimeout(400);
    await sheet(p).getByRole('button', { name: 'Delete this bid' }).click(); await p.waitForTimeout(400);
    const asked = await p.evaluate(() => (document.querySelector('[data-hq-confirm]') || {}).innerText || '');
    await p.click('[data-hq-confirm-no]'); await p.waitForTimeout(400);
    const kept = await p.evaluate(id => !!window.hqBids.state().rows.find(r => r.id === id), id);
    await sheet(p).getByRole('button', { name: 'Delete this bid' }).click(); await p.waitForTimeout(400);
    await p.click('[data-hq-confirm-ok]'); await p.waitForTimeout(900);
    const gone = await p.evaluate(id => ({ data: !window.hqBids.state().rows.find(r => r.id === id), row: !document.querySelector('#hq-bids-root [data-rbq-row="' + id + '"]') }), id);
    await d.close();
    check(/Delete this bid/.test(asked), 'no Hero HQ dialog: ' + asked);
    check(kept, 'No still deleted');
    check(gone.data && gone.row, 'Delete did not remove: ' + JSON.stringify(gone));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: the blue header shows the next due bid and the counts; rows fit the screen.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE, mobile: true }), p = d.page;
    const s = await p.evaluate(() => ({ hero: (document.querySelector('#hq-bids-root .hq-rhero') || { innerText: '' }).innerText.replace(/\s+/g, ' '),
      wide: [...document.querySelectorAll('#hq-bids-root [data-rbq-row]')].filter(r => r.getBoundingClientRect().right > innerWidth + 1).length }));
    const c = await calm(p);
    await shot(p, 'phone');
    await d.close();
    check(/Next due/.test(s.hero) && /open bids/.test(s.hero), 'phone header: ' + s.hero);
    check(!s.wide, 'rows wider than the screen: ' + s.wide);
    check(!c.blur && !c.looping && !c.pills.length, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?bids=old brings back the previous page on this device; ?bids=new turns React back on.
  async fallback_switch(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const look = async url => { await p.goto(url); await p.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 }); await p.waitForTimeout(800);
      await p.evaluate(() => window.goTo('bids')); await p.waitForTimeout(1500);
      return p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rbids'), react: document.querySelectorAll('#hq-bids-root [data-rbq-row]').length,
        legacy: document.querySelectorAll('#bids [data-bq-open]').length, stored: localStorage.getItem('hq-bids') })); };
    const a = await look(base + '?demo&bids=old'), c = await look(base + '?demo&bids=new');
    await ctx.close();
    check(!a.on && !a.react && a.legacy > 0 && a.stored === 'old', 'old: ' + JSON.stringify(a));
    check(c.on && c.react > 0 && !c.legacy && c.stored === null, 'new: ' + JSON.stringify(c));
  }
};

(async () => {
  check(fs.existsSync(path.join(DIST, 'index.html')), 'build first: cd HeroHub_v104 && npm run build');
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  const pick = (process.argv[2] || '').split(',').filter(Boolean);
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (pick.length && !pick.includes(name)) continue;
    try { await fn(browser, base); console.log('ok   ' + name); }
    catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); }
  }
  await browser.close(); server.close();
  process.exit(fail ? 1 : 0);
})();
