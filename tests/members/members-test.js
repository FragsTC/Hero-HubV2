// The Hero Club Members page (HeroHub_v104/src/members), on the built app in demo mode: nine made-up members and
// seven made-up customers from js/demo/seed-money.js, nothing from the network.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/members/members-test.js [case,...]   SHOTS=1 saves screenshots.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8897);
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
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: opts.motion || 'reduce', deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Members page (did not load|stopped)|member list could not load|React shell did not start|rpc hero_club\w+ threw/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser && typeof window.goTo === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(1200);
  if (opts.dark) await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  if (!opts.stay) { await page.evaluate(() => window.goTo('hcmembers')); await page.waitForSelector('#hq-members-root [data-rmb-ready]', { timeout: 8000 }); await page.waitForTimeout(500); }
  const done = async () => { await ctx.close(); check(!errors.length, errors.join(' | ')); };
  return { ctx, page, errors, done };
}
const shot = (p, name) => (process.env.SHOTS ? p.screenshot({ path: path.join(__dirname, 'shots', name + '.png'), fullPage: true }) : null);
const R = '#hq-members-root ';
const kinds = p => p.evaluate(() => [...document.querySelectorAll('#hq-members-root [data-rmb-row]')].map(r => r.dataset.rmbKind));
const active = p => p.evaluate(() => +document.querySelector('#hq-members-root [data-rmb-active]').dataset.rmbActive);
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

const CASES = {
  // A manager on a computer: the page opens from the menu's screen id, the totals add up, requests come first.
  async page(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(() => ({
      on: document.getElementById('hcmembers').classList.contains('active'), menu: !!document.querySelector('.m-nav-item[data-item="hcmembers"]'),
      h: document.querySelector('#hq-members-root .rmb-h').textContent, live: document.querySelector('#hq-members-root .rmb-live').textContent,
      trio: [...document.querySelectorAll('#hq-members-root [data-rmb-tier] dd')].map(x => x.textContent).join(), need: !!document.querySelector('#hq-members-root [data-rmb-need]'),
      bar: getComputedStyle(document.querySelector('#hcmembers > .tool-topbar')).display, rail: !!document.querySelector('#hq-members-root .rmb-rail')
    }));
    check(r.on && r.h === 'Members', 'page did not open: ' + JSON.stringify(r));
    check(r.menu, 'no menu row for the page');
    check(/3 to confirm/.test(r.live), 'live line: ' + r.live);
    check(await active(d.page) === 5 && r.trio === '1,2,2', 'totals wrong: ' + (await active(d.page)) + ' / ' + r.trio);
    check(r.need && r.rail && r.bar === 'none', 'layout parts missing: ' + JSON.stringify(r));
    const k = await kinds(d.page);
    check(k.length === 9 && k.slice(0, 3).every(x => x === 'request' || x === 'hold') && k[8] === 'ended', 'row order: ' + k);
    check(k.includes('renewing'), 'no renewing member in the demo: ' + k);
    check(await fits(d.page), 'page is wider than the window');
    await shot(d.page, 'desk-light'); await d.done();
  },
  // The holo cards: everyone but ended members, the first request in the middle; the arrow, a row and the faces all
  // move the same pick, and the middle card tilts under the mouse.
  async cards(browser, base) {
    const d = await open(browser, base + '?demo', { motion: 'no-preference' });
    const mid = () => d.page.getAttribute(R + '[data-rmb-deck]', 'data-rmb-deck'), railId = () => d.page.getAttribute(R + '[data-rmb-rail]', 'data-rmb-rail');
    check(await d.page.locator(R + '.rpf-railb').count() === 8, 'expected 8 faces, one per request and member');
    const first = await mid(); check(first === await d.page.getAttribute(R + '[data-rmb-row]', 'data-rmb-row'), 'the first card is not the first row');
    await d.page.click(R + '.rpf-nav.is-next'); await d.page.waitForTimeout(700);
    const second = await mid(); check(second !== first && await railId() === second, 'the arrow did not move the card and the details together');
    const row = R + '[data-rmb-kind="active"]', id = await d.page.getAttribute(row, 'data-rmb-row');
    await d.page.click(row + ' .rmb-row-main'); await d.page.waitForTimeout(700);
    check(await mid() === id, 'picking a row did not bring its card to the middle');
    await d.page.click(R + '[data-rmb-kind="ended"] .rmb-row-main'); await d.page.waitForTimeout(500);
    check(await mid() === id && await railId() !== id, 'an ended member should show in the details and leave the cards alone');
    await d.page.evaluate(() => window.scrollTo(0, 0)); await d.page.waitForTimeout(200);
    const c = d.page.locator(R + '.rpf-slot.is-on .rpf-holo'), b = await c.boundingBox();
    await d.page.mouse.move(b.x + 40, b.y + 60); await d.page.mouse.move(b.x + 50, b.y + 70); await d.page.waitForTimeout(500);
    check(/rotate/.test(await c.getAttribute('style') || ''), 'the middle card does not tilt'); await shot(d.page, 'cards-tilt');
    await d.done();
  },
  // Dark theme, a row picked: the rail shows the plan year and the customer.
  async rail(browser, base) {
    const d = await open(browser, base + '?demo', { dark: true });
    await d.page.click(R + '[data-rmb-kind="active"] .rmb-row-main'); await d.page.waitForTimeout(400);
    const r = await d.page.evaluate(() => ({ rail: !!document.querySelector('#hq-members-root [data-rmb-rail]'), year: !!document.querySelector('#hq-members-root .rmb-year'),
      linked: !!document.querySelector('#hq-members-root [data-rmb-rail] .rmb-cust.is-linked'), bg: getComputedStyle(document.querySelector('#hq-members-root .rmb')).backgroundColor }));
    check(r.rail && r.year && r.linked, 'rail: ' + JSON.stringify(r));
    check(r.bg === 'rgba(0, 0, 0, 0)', 'the page is a tile again (css/on-page.css): ' + r.bg);
    await shot(d.page, 'desk-dark-rail'); await d.done();
  },
  // The filter and the search narrow the list.
  async filters(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click(R + '.rh-pill:has-text("Requests")'); await d.page.waitForTimeout(300);
    let k = await kinds(d.page); check(k.length === 3 && k.every(x => x === 'request' || x === 'hold'), 'Requests filter: ' + k);
    await d.page.click(R + '.rh-pill:has-text("Ended")'); await d.page.waitForTimeout(300);
    k = await kinds(d.page); check(k.join() === 'ended', 'Ended filter: ' + k);
    await d.page.click(R + '.rh-pill:has-text("All")');
    await d.page.fill(R + '.rmb-search input', 'specimen'); await d.page.waitForTimeout(300);
    check((await kinds(d.page)).length === 1, 'search by street did not narrow to one');
    await d.page.fill(R + '.rmb-search input', 'zzzz'); await d.page.waitForTimeout(300);
    check(/Nobody matches/.test(await d.page.textContent(R + '.rmb-none')), 'no empty line for a search with no match');
    await d.done();
  },
  // Link the suggested customer, then confirm the request: it becomes an active member with a plan year and a price.
  async confirm(browser, base) {
    const d = await open(browser, base + '?demo');
    const id = await d.page.getAttribute(R + '[data-rmb-need]', 'data-rmb-need');
    check(/Is this the customer/.test(await d.page.textContent(R + '[data-rmb-need] .rmb-cust')), 'no customer suggestion on the request');
    await d.page.click(R + '[data-rmb-need] [data-rmb-link]'); await d.page.waitForTimeout(500);
    check(await d.page.locator(R + '[data-rmb-need] .rmb-cust.is-linked').count() === 1, 'link did not stick');
    await d.page.click(R + '[data-rmb-need] [data-rmb-confirm]'); await d.page.waitForSelector('[data-rmb-confirm-form]');
    await shot(d.page, 'confirm-sheet');
    await d.page.fill('#rmb-cf-year', ''); await d.page.click('.rmb-sheet .rc-sheet footer button:last-child, .rmb-sheet [data-sp-save]');
    await d.page.waitForTimeout(300);
    check(await d.page.locator('[data-rmb-confirm-form]').count() === 1, 'sheet closed without a price');
    await d.page.fill('#rmb-cf-year', '900'); await d.page.press('#rmb-cf-year', 'Enter'); await d.page.waitForTimeout(900);
    check(await d.page.locator('[data-rmb-confirm-form]').count() === 0, 'confirm sheet did not close');
    check(await active(d.page) === 6, 'active count did not go to 6');
    const row = await d.page.evaluate(i => { const r = document.querySelector('#hq-members-root [data-rmb-row="' + i + '"]'); return r ? r.dataset.rmbKind + '|' + r.textContent : ''; }, id);
    check(/^active\|/.test(row) && /\$900 a year/.test(row), 'row after confirm: ' + row);
    check(/2 to confirm/.test(await d.page.textContent(R + '.rmb-live')), 'live line did not drop to 2');
    await d.done();
  },
  // Add someone by hand with a customer picked from the search; the standard price fills in.
  async add(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click(R + '[data-rmb-add]'); await d.page.waitForSelector('[data-rmb-member-form]');
    await d.page.fill('#rmb-mf-q', 'jamie'); await d.page.waitForSelector('[data-rmb-hit]');
    await d.page.click('[data-rmb-hit]'); await d.page.waitForTimeout(200);
    check(await d.page.inputValue('#rmb-mf-name') === 'Jamie Specimen', 'name not filled from the customer');
    await d.page.click('[data-rmb-member-form] button:has-text("Gold")');
    await d.page.click('[data-rmb-member-form] button:has-text("Up to 2,500")'); await d.page.waitForTimeout(200);
    const monthly = await d.page.inputValue('#rmb-mf-monthly');
    check(+monthly > 0, 'standard monthly price did not fill in: "' + monthly + '"');
    await shot(d.page, 'add-sheet');
    await d.page.press('#rmb-mf-name', 'Enter'); await d.page.waitForTimeout(900);
    check(await d.page.locator('[data-rmb-member-form]').count() === 0, 'add sheet did not close');
    check(await active(d.page) === 6, 'active count did not go to 6');
    check(await d.page.locator(R + '[data-rmb-rail] .rmb-cust.is-linked').count() === 1, 'new member is not selected and linked');
    // The same customer cannot be added twice.
    await d.page.click(R + '[data-rmb-add]'); await d.page.waitForSelector('[data-rmb-member-form]');
    await d.page.fill('#rmb-mf-q', 'jamie'); await d.page.waitForSelector('[data-rmb-hit]');
    check(await d.page.isDisabled('[data-rmb-hit]'), 'a customer who is already a member can be picked again');
    await d.done();
  },
  // End a membership, then renew another for a year.
  async end_renew(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click(R + '[data-rmb-kind="active"] .rmb-row-main'); await d.page.waitForTimeout(300);
    await d.page.click(R + '[data-rmb-end]'); await d.page.waitForTimeout(800);
    check(await active(d.page) === 4, 'ending did not drop the active count');
    await d.page.click(R + '[data-rmb-kind="renewing"] .rmb-row-main'); await d.page.waitForTimeout(300);
    const rid = await d.page.getAttribute(R + '[data-rmb-rail]', 'data-rmb-rail');
    await d.page.click(R + '[data-rmb-renew]'); await d.page.waitForTimeout(800);
    check(await d.page.getAttribute(R + '[data-rmb-row="' + rid + '"]', 'data-rmb-kind') === 'active', 'renewing member is not active after Renew');
    await d.done();
  },
  // A phone: the flat header replaces the app's top bar, four tabs fit, nothing runs off the side, the member opens in a sheet.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, dark: true });
    const r = await d.page.evaluate(() => ({
      top: (() => { const t = document.getElementById('m-topbar'); return t ? getComputedStyle(t).display : 'none'; })(),
      tabs: document.querySelectorAll('#hq-members-root .rh-pill').length, rail: !!document.querySelector('#hq-members-root .rmb-rail'),
      icons: document.querySelectorAll('#hq-members-root .rmb-top [data-pgh]').length,
      small: [...document.querySelectorAll('#hq-members-root *')].filter(e => e.children.length === 0 && e.textContent.trim() && e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 11).length
    }));
    check(r.top === 'none' && r.icons === 2, 'phone header: ' + JSON.stringify(r));
    check(r.tabs === 4 && !r.rail, 'phone list: ' + JSON.stringify(r));
    check(r.small === 0, r.small + ' pieces of text under 11px');
    check(await fits(d.page), 'page is wider than the phone');
    await shot(d.page, 'phone-dark');
    await d.page.click(R + '[data-rmb-kind="active"] .rmb-row-main'); await d.page.waitForSelector('.rmb-rail-sheet [data-rmb-rail]');
    await d.page.waitForTimeout(400); await shot(d.page, 'phone-member-sheet');
    await d.done();
  },
  // A field tech has no menu row for the page.
  async tech(browser, base) {
    const d = await open(browser, base + '?demo=tech', { stay: true });
    const r = await d.page.evaluate(() => ({ tiles: (window.authUser.tiles || []).includes('hcmembers'), shown: [...document.querySelectorAll('.m-nav-item[data-item="hcmembers"]')].some(e => e.offsetParent) }));
    check(!r.tiles && !r.shown, 'a tech can see Members: ' + JSON.stringify(r));
    await d.done();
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
