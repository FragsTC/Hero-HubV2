// The React Residential Quote page (HeroHub_v104/src/quote) on the built app in demo mode. js/page-quote.js still
// holds the quote, the prices and the saves (window.hqQuote); these check the React side, and that every price it
// shows is the price the previous page (?pricing=old) shows for the same quote.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/pricing/rquote-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8881);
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
const ROOT = '#hq-quote-root';
// Every service, with odd quantities so cents and thousands both show.
const ITEMS = { intex: 23, ext: 7, screen: 11, sill: 4, grid: 37, storm: 2, sky: 3, solar: 19, porch: 1, gutter: 2150, guard: 1815, hw: 2650, pw: 1234, roof: 2875 };
const draft = items => ({ id: null, name: 'Pat Lee', address: '12 Oak St, Durham', phone: '9195551234', email: '', date: '2026-12-17', notes: '', items, on: {}, savedAt: 0, dirty: true });

async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Quote page did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.goTo('pricing'));
  await page.waitForFunction(() => window.hqQuote && (document.querySelector('#hq-quote-root [data-rqr-page]') || document.getElementById('rq-stage')), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(700);
  // Demo mode starts with empty storage, so the quote is put in through the page's own data functions.
  if (opts.draft) {
    await page.evaluate(({ d, step }) => {
      const A = window.hqQuote;
      for (const k of ['name', 'address', 'phone', 'email', 'date', 'notes']) A.setField(k, d[k]);
      for (const s of A.SVCS) if (A.state().Q.items[s.k]) A.remove(s.k);
      for (const [k, v] of Object.entries(d.items)) A.setQty(k, v);
      A.go(step);
    }, { d: opts.draft, step: opts.step || 2 });
    await page.waitForTimeout(500);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png') });
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-quote-root *, .rc-layer *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-quote-root') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: all.filter(e => e.tagName === 'BUTTON' && !e.closest('.rh-halo') && !e.closest('.hq-rhero') && !e.classList.contains('rqr-round') && e.offsetHeight && e.offsetHeight < 48 && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14).map(e => e.className).slice(0, 3),
    bars: document.querySelectorAll('#hq-quote-root progress, #hq-quote-root [role="progressbar"]').length
  };
});
// The receipt as each page draws it: [[name, quantity text, amount]], and the total.
const oldReceipt = p => p.evaluate(() => ({
  lines: [...document.querySelectorAll('#rq-r-lines li')].map(li => [li.querySelector('span').firstChild.textContent.trim(), li.querySelector('em').textContent.trim(), li.querySelector('b').textContent.trim()]),
  total: document.getElementById('rq-r-total').textContent.trim(),
  amts: Object.fromEntries([...document.querySelectorAll('#rq-grid [data-k]')].map(c => [c.getAttribute('data-k'), ((c.querySelector('.rq-amt, [data-amt], .rq-card-amt') || {}).textContent || '').trim()]))
}));
const newReceipt = p => p.evaluate(() => ({
  lines: [...document.querySelectorAll('#hq-quote-root [data-rqr-receipt] .rqr-r-lines li:not(.rqr-r-empty)')].map(li => [li.querySelector('span').firstChild.textContent.trim(), li.querySelector('em').textContent.trim(), li.querySelector('b').textContent.trim()]),
  total: document.querySelector('#hq-quote-root [data-rqr-total="side"]').textContent.trim(),
  amts: Object.fromEntries([...document.querySelectorAll('#hq-quote-root .rqr-svc[data-k]')].map(c => [c.getAttribute('data-k'), c.querySelector('[data-amt]').textContent.trim()]))
}));
// Every group's tiles, page by page (the page shows one group at a time).
async function allReceipts(p, isNew) {
  const out = { lines: null, total: null, amts: {} };
  for (const g of ['win', 'gut', 'ext']) {
    await p.evaluate(g => window.hqQuote.setGroup(g), g); await p.waitForTimeout(250);
    const r = isNew ? await newReceipt(p) : await oldReceipt(p);
    out.lines = r.lines; out.total = r.total; Object.assign(out.amts, r.amts);
  }
  return out;
}

const CASES = {
  // The same quote on both pages: every receipt line, every tile's amount and the total match exactly.
  async price_match(browser, base) {
    const o = await open(browser, base + '?demo&pricing=old', { draft: draft(ITEMS) }), op = o.page;
    const oldOn = await op.evaluate(() => document.documentElement.classList.contains('hq-rquote'));
    const want = await allReceipts(op, false);
    const math = await op.evaluate(items => window.hqQuote.SVCS.filter(s => items[s.k]).map(s => [s.k, Math.round(items[s.k] * s.rate * 100) / 100]), ITEMS);
    await o.close();
    const n = await open(browser, base + '?demo&pricing=new', { draft: draft(ITEMS) }), np = n.page;
    const got = await allReceipts(np, true);
    const review = await (async () => { await np.evaluate(() => window.hqQuote.go(3)); await np.waitForTimeout(400);
      return np.evaluate(() => ({ total: document.querySelector('#hq-quote-root [data-rqr-total="review"]').textContent.trim(),
        lines: [...document.querySelectorAll('#hq-quote-root [data-rqr-line]')].map(li => [li.getAttribute('data-rqr-line'), li.querySelector(':scope > b').textContent.trim()]) })); })();
    const c = await calm(np);
    await shot(np, 'review-desktop');
    await n.close();
    check(!oldOn, 'old page still had the React class');
    check(want.lines.length === Object.keys(ITEMS).length, 'old receipt lines ' + want.lines.length);
    check(JSON.stringify(got.lines) === JSON.stringify(want.lines), 'receipt lines differ:\nold ' + JSON.stringify(want.lines) + '\nnew ' + JSON.stringify(got.lines));
    check(got.total === want.total, 'total old ' + want.total + ' new ' + got.total);
    for (const [k, amt] of math) {
      const money = '$' + amt.toLocaleString('en-US', { minimumFractionDigits: amt % 1 ? 2 : 0, maximumFractionDigits: 2 });
      check(got.amts[k] === money, k + ' tile shows ' + got.amts[k] + ', quantity × rate is ' + money);
      check((review.lines.find(l => l[0] === k) || [])[1] === money, k + ' review line ' + JSON.stringify(review.lines.find(l => l[0] === k)));
    }
    check(review.total === want.total, 'review total ' + review.total + ' vs ' + want.total);
    check(!c.blur && !c.looping && !c.pills.length && !c.bars, 'calm rules: ' + JSON.stringify(c));
    check(!o.errors.length && !n.errors.length, o.errors.concat(n.errors).join(' | '));
  },
  // Typing on the React page (quantity boxes, steppers, chips) gives the quote the previous page prices the same.
  async typing_match(browser, base) {
    const n = await open(browser, base + '?demo', { draft: draft({}), step: 2 }), p = n.page;
    await p.click(ROOT + ' [data-addsvc="intex"]'); await p.waitForTimeout(250);
    await p.fill(ROOT + ' [data-qty="intex"]', '17'); await p.keyboard.press('Enter');
    await p.click(ROOT + ' .rqr-svc[data-k="intex"] [data-step="1"]');
    await p.click(ROOT + ' [data-addsvc="grid"]'); await p.waitForTimeout(250);
    await p.locator(ROOT + ' .rqr-svc[data-k="grid"] .rqr-chip', { hasText: '+25' }).click();
    await p.locator(ROOT + ' .rqr-svc[data-k="grid"] .rqr-chip', { hasText: '+10' }).click();
    await p.evaluate(() => window.hqQuote.setGroup('ext')); await p.waitForTimeout(250);
    await p.click(ROOT + ' [data-addsvc="hw"]'); await p.waitForTimeout(250);
    await p.locator(ROOT + ' .rqr-svc[data-k="hw"] .rqr-chip', { hasText: '2,000' }).click();
    await p.fill(ROOT + ' [data-qty="pw"]', '').catch(() => {});
    await p.click(ROOT + ' [data-addsvc="pw"]'); await p.waitForTimeout(250);
    await p.fill(ROOT + ' [data-qty="pw"]', '1333'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
    const mine = await p.evaluate(() => ({ items: window.hqQuote.state().Q.items, total: document.querySelector('#hq-quote-root [data-rqr-total="side"]').textContent.trim() }));
    await n.close();
    const o = await open(browser, base + '?demo&pricing=old', { draft: draft(mine.items) });
    const old = await oldReceipt(o.page);
    await o.close();
    check(mine.items.intex === 18 && mine.items.grid === 36 && mine.items.hw === 2000 && mine.items.pw === 1333, 'quantities ' + JSON.stringify(mine.items));
    check(mine.total === old.total && mine.total === '$886.27', 'React total ' + mine.total + ', previous page ' + old.total);
    check(!n.errors.length && !o.errors.length, n.errors.concat(o.errors).join(' | '));
  },
  // The React page is the one showing; the legacy page drew nothing; customer fields save to the quote.
  async page_and_customer(browser, base) {
    const n = await open(browser, base + '?demo', { draft: draft({}), step: 1 }), p = n.page;
    const s = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rquote'), legacy: document.getElementById('rq-stage').innerHTML.length, page: document.querySelector('#hq-quote-root [data-rqr-page]').getAttribute('data-rqr-page') }));
    await p.fill('#rq-name', 'Sam Ortiz'); await p.fill('#rq-phone', '9195550000'); await p.locator('#rq-phone').blur(); await p.waitForTimeout(300);
    const q = await p.evaluate(() => ({ name: window.hqQuote.state().Q.name, phone: window.hqQuote.state().Q.phone, shown: document.getElementById('rq-phone').value }));
    const saved = await p.$$eval(ROOT + ' [data-rqr-saved] [data-open]', e => e.length);
    const c = await calm(p);
    await shot(p, 'customer-desktop');
    await n.close();
    check(s.on && !s.legacy && s.page === '1', 'not the React step 1: ' + JSON.stringify(s));
    check(q.name === 'Sam Ortiz' && /919/.test(q.phone), 'customer not kept: ' + JSON.stringify(q));
    check(saved > 0, 'no saved quotes listed');
    check(!c.blur && !c.looping && !c.pills.length && !c.bars, 'calm rules: ' + JSON.stringify(c));
    check(!n.errors.length, n.errors.join(' | '));
  },
  // Save puts the quote first in the saved list; delete asks in Hero HQ's own dialog and a no keeps it.
  async save_open_delete(browser, base) {
    const n = await open(browser, base + '?demo', { draft: draft({ intex: 20, gutter: 1500 }), step: 3 }), p = n.page;
    const before = await p.evaluate(() => window.hqQuote.state().saved.length);
    await p.click(ROOT + ' [data-act="save"]'); await p.waitForTimeout(900);
    const del = p.locator(ROOT).getByRole('button', { name: 'Delete this quote' });
    await del.click(); await p.waitForTimeout(400);
    const asked = await p.evaluate(() => (document.querySelector('.hq-confirm, [role="alertdialog"], .rc-layer') || {}).innerText || '');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.evaluate(() => window.hqQuote.go(1)); await p.waitForTimeout(500);
    const after = await p.evaluate(() => ({ n: document.querySelectorAll('#hq-quote-root [data-rqr-saved] [data-open]').length, first: document.querySelector('#hq-quote-root [data-rqr-saved] [data-open] b').textContent, id: window.hqQuote.state().Q.id, amt: document.querySelector('#hq-quote-root [data-rqr-saved] [data-open] .rqr-samt').textContent }));
    const stays = await p.$$eval(ROOT + ' [data-rqr-saved] [data-open]', e => e.length);
    await n.close();
    check(after.n === before + 1 && after.first === 'Pat Lee' && after.id && after.amt === '$405', 'save: ' + JSON.stringify(after) + ' before ' + before);
    check(/Delete the quote for Pat Lee/.test(asked), 'delete did not ask: ' + asked);
    check(stays === after.n, 'deleted without a yes');
    check(!n.errors.length, n.errors.join(' | '));
  },
  // Phones: the blue header shows the total; the bottom bar shows it too; both match the previous page.
  async phone(browser, base) {
    const n = await open(browser, base + '?demo', { draft: draft(ITEMS), step: 2, viewport: PHONE, mobile: true }), p = n.page;
    const s = await p.evaluate(() => ({ hero: (document.querySelector('#hq-quote-root [data-rqr-total="hero"]') || {}).textContent, bar: (document.querySelector('[data-rqr-bar] [data-rqr-total="bar"]') || {}).textContent }));
    const c = await calm(p);
    await shot(p, 'services-phone');
    await n.close();
    const o = await open(browser, base + '?demo&pricing=old', { draft: draft(ITEMS), step: 2 });
    const old = await oldReceipt(o.page); await o.close();
    check(s.hero === old.total && s.bar === old.total, 'phone totals ' + JSON.stringify(s) + ' vs ' + old.total);
    check(!c.blur && !c.looping && !c.pills.length, 'calm rules: ' + JSON.stringify(c));
    check(!n.errors.length, n.errors.join(' | '));
  },
  // The per-device switch: ?pricing=old brings back the previous page and keeps it; ?pricing=new turns React back on.
  async fallback_switch(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const look = async url => { await p.goto(url); await p.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 }); await p.waitForTimeout(800);
      await p.evaluate(() => window.goTo('pricing')); await p.waitForTimeout(1500);
      return p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rquote'), react: !!document.querySelector('#hq-quote-root [data-rqr-page]'),
        legacy: document.getElementById('rq-stage').innerHTML.length, stored: localStorage.getItem('hq-pricing') })); };
    const a = await look(base + '?demo&pricing=old'), c = await look(base + '?demo&pricing=new');
    await ctx.close();
    check(!a.on && !a.react && a.legacy > 0 && a.stored === 'old', 'old: ' + JSON.stringify(a));
    check(c.on && c.react && !c.legacy && c.stored === null, 'new: ' + JSON.stringify(c));
  }
};

(async () => {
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
