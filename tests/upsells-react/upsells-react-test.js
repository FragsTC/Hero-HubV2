// The React Upsells page (HeroHub_v104/src/upsells), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/upsells-react/upsells-react-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8873);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
const PHONE = { width: 390, height: 844 };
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
// Opens the app in demo mode and goes to Upsells the way the menu does (goTo).
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Upsells page did not load|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser && typeof window.goTo === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.goTo('upsells'));
  await page.waitForTimeout(opts.wait || 2500);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png'), fullPage: true });
const count = (page, id) => page.locator('[data-rh-toggle="ru-filter"] [data-rh-opt="' + id + '"] i').innerText().then(Number).catch(() => 0);
const pick = (page, id) => page.locator('[data-rh-toggle="ru-filter"] [data-rh-opt="' + id + '"]').click();

const CASES = {
  // A manager gets the summary, What's selling, the list and payroll on one light surface; the legacy page draws nothing.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(() => {
      const root = document.getElementById('hq-up-root');
      return { cards: [...root.querySelectorAll('.ru-card')].map(c => c.className.match(/ru-(sum|sell|all|pay)\b/)[1]),
        surfaces: new Set([...root.querySelectorAll('.ru-card')].map(c => getComputedStyle(c).backgroundColor)).size,
        legacy: document.querySelectorAll('#up-body .up-grid, #up-body .pgm, #up-body .pgh').length,
        h1: root.querySelector('.ru-month h1').textContent, items: root.querySelectorAll('[data-ru-item]').length,
        big: root.querySelector('.ru-big').textContent };
    });
    await shot(d.page, 'manager-desktop');
    await d.close();
    check(r.cards.join() === 'sum,sell,all,pay', 'cards: ' + r.cards.join());
    check(r.surfaces === 1, 'cards do not share one surface (' + r.surfaces + ')');
    check(r.legacy === 0, 'the legacy page drew too');
    check(r.h1 === new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), 'month: ' + r.h1);
    check(r.items === 25 && /^\$[\d,]+\.\d\d$/.test(r.big), JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech sees their own upsells only: no payroll, no Approve or Decline, no Edit on the goal.
  async tech_page(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const r = await d.page.evaluate(() => {
      const root = document.getElementById('hq-up-root'), me = window.authUser.uid;
      return { pay: root.querySelectorAll('.ru-pay').length, approve: root.querySelectorAll('[data-ru-approve]').length, edit: root.querySelectorAll('[data-ru-goal-edit]').length,
        title: root.querySelector('.ru-all h2').textContent, label: root.querySelector('.ru-sum .ru-lbl').textContent, me };
    });
    await shot(d.page, 'tech-desktop');
    await d.close();
    check(r.pay === 0 && r.approve === 0 && r.edit === 0, JSON.stringify(r));
    check(r.title === 'Your upsells' && /earned/.test(r.label), JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Approve one in a tap: it leaves Waiting, Approved goes up by one, and Undo puts it back.
  async approve_and_undo(browser, base) {
    const d = await open(browser, base + '?demo');
    await pick(d.page, 'submitted'); await d.page.waitForTimeout(500);
    const w0 = await count(d.page, 'submitted'), a0 = await count(d.page, 'approved');
    const first = d.page.locator('[data-ru-item]').first(), id = await first.getAttribute('data-ru-item');
    await first.locator('[data-ru-approve]').click();
    await d.page.waitForTimeout(1800);
    const w1 = await count(d.page, 'submitted'), a1 = await count(d.page, 'approved'), gone = await d.page.locator('[data-ru-item="' + id + '"]').count();
    const stored = await d.page.evaluate(id => window.HubDB.client.from('hub_upsells').select('data').eq('id', id).then(r => r.data[0].data.status), id);
    await pick(d.page, 'approved'); await d.page.waitForTimeout(400);
    const row = d.page.locator('[data-ru-item="' + id + '"]');
    await row.locator('.ru-item-top').click(); await d.page.waitForTimeout(400);
    await row.locator('[data-ru-undo]').click(); await d.page.waitForTimeout(1800);
    const w2 = await count(d.page, 'submitted');
    const back = await d.page.evaluate(id => window.HubDB.client.from('hub_upsells').select('data').eq('id', id).then(r => r.data[0].data.status), id);
    await d.close();
    check(w0 > 0 && w1 === w0 - 1 && a1 === a0 + 1 && gone === 0, 'waiting ' + w0 + '->' + w1 + ', approved ' + a0 + '->' + a1 + ', gone ' + gone);
    check(stored === 'approved' && back === 'submitted' && w2 === w0, 'stored ' + stored + ', undo ' + back + ', waiting ' + w2);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Decline asks why in the row itself (no browser prompt) and the tech sees the note.
  async decline_with_note(browser, base) {
    const d = await open(browser, base + '?demo');
    await pick(d.page, 'submitted'); await d.page.waitForTimeout(500);
    const first = d.page.locator('[data-ru-item]').first(), id = await first.getAttribute('data-ru-item');
    let dialog = false; d.page.on('dialog', g => { dialog = true; g.dismiss(); });
    await first.locator('[data-ru-decline]').click(); await d.page.waitForTimeout(400);
    await first.locator('textarea').fill('Already on the invoice.');
    await first.locator('[data-ru-decline-confirm]').click(); await d.page.waitForTimeout(1800);
    const data = await d.page.evaluate(id => window.HubDB.client.from('hub_upsells').select('data').eq('id', id).then(r => r.data[0].data), id);
    await pick(d.page, 'declined'); await d.page.waitForTimeout(400);
    const row = d.page.locator('[data-ru-item="' + id + '"]');
    await row.locator('.ru-item-top').click(); await d.page.waitForTimeout(400);
    const note = await row.locator('.ru-notes.is-mgr').innerText().catch(() => '');
    await d.close();
    check(!dialog, 'a browser prompt opened');
    check(data.status === 'declined' && data.managerNote === 'Already on the invoice.', JSON.stringify(data));
    check(/Already on the invoice/.test(note), 'note on the row: ' + note);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // By month: 6 columns ending with the month on view, the best one marked, goal dashes; a column opens its month.
  async by_month(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.locator('[data-rh-toggle="ru-view"] [data-rh-opt="month"]').click();
    await d.page.waitForTimeout(1500);
    const r = await d.page.evaluate(() => ({ cols: document.querySelectorAll('.ru-mc').length, best: document.querySelectorAll('.ru-mc.is-best').length, ticks: document.querySelectorAll('.ru-mc .ru-tick').length, saved: localStorage.getItem('hq-up-view') }));
    await shot(d.page, 'by-month');
    await d.page.locator('.ru-mc').nth(4).click(); await d.page.waitForTimeout(600);
    const h1 = await d.page.locator('.ru-month h1').innerText();
    const t = new Date(), prev = new Date(t.getFullYear(), t.getMonth() - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const next = await d.page.locator('.ru-month button[aria-label="Next month"]').isDisabled();
    await d.close();
    check(r.cols === 6 && r.best === 1 && r.ticks >= 1 && r.saved === 'month', JSON.stringify(r));
    check(h1 === prev && !next, 'opened ' + h1 + ' (wanted ' + prev + '), next disabled ' + next);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Managers set the team goal from the page; the goal block shows it.
  async edit_goal(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.locator('[data-ru-goal-edit]').first().click(); await d.page.waitForTimeout(500);
    await d.page.locator('#ru-goal-amt').fill('12345');
    await d.page.locator('.m3-sheet-f button', { hasText: 'Save goal' }).click(); await d.page.waitForTimeout(1500);
    const txt = await d.page.locator('[data-ru-goal] .ru-goal-n').innerText();
    await d.close();
    check(/of \$12,345/.test(txt), 'goal: ' + txt);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The log dialog (legacy) still opens from the top bar; a new upsell shows on the React page in its month.
  async log_upsell(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const w0 = await count(d.page, 'submitted');
    await d.page.locator('button:visible', { hasText: 'Log an upsell' }).first().click(); await d.page.waitForTimeout(800);
    await d.page.selectOption('#up-svc', 'Gutter cleaning');
    await d.page.fill('#up-amt', '275');
    await d.page.fill('#up-cust', 'Test Customer');
    await d.page.fill('#up-addr', '1 Main St, Durham');
    await d.page.locator('#up-dialog [data-save]').click(); await d.page.waitForTimeout(2000);
    const w1 = await count(d.page, 'submitted');
    const shown = await d.page.locator('#hq-up-root [data-ru-item]', { hasText: 'Gutter cleaning' }).filter({ hasText: 'Test Customer' }).count();
    await d.close();
    check(w1 === w0 + 1 && shown === 1, 'waiting ' + w0 + '->' + w1 + ', shown ' + shown);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: one column, summary first, then the list; nothing wider than the screen.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE });
    const r = await d.page.evaluate(() => {
      const cards = [...document.querySelectorAll('#hq-up-root .ru-card')].map(c => ({ k: c.className.match(/ru-(sum|sell|all|pay)\b/)[1], top: c.getBoundingClientRect().top, w: c.getBoundingClientRect().width }));
      return { order: cards.sort((a, b) => a.top - b.top).map(c => c.k).join(), wide: document.documentElement.scrollWidth > window.innerWidth + 1 };
    });
    await shot(d.page, 'manager-phone');
    await d.close();
    check(r.order === 'sum,all,sell,pay', 'phone order: ' + r.order);
    check(!r.wide, 'the page scrolls sideways on a phone');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?upsells=old brings back the legacy page on this device, and ?upsells=new turns the React page on again.
  async fallback_old(browser, base) {
    const d = await open(browser, base + '?demo&upsells=old');
    const old = await d.page.evaluate(() => ({ react: !!document.getElementById('hq-up-root'), legacy: document.querySelectorAll('#up-body .up-grid, #up-body .pgm').length, saved: localStorage.getItem('hq-upsells') }));
    await d.close();
    check(!old.react && old.legacy > 0 && old.saved === 'old', JSON.stringify(old));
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
