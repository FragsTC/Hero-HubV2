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
  // A manager gets the deck: summary, What's selling, the list and payroll on one surface; the legacy page draws nothing.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(() => {
      const root = document.getElementById('hq-up-root');
      return { cards: [...root.querySelectorAll('.ru-card')].map(c => c.className.match(/ru-(sum|sell|flow|all|pay)\b/)[1]),
        ring: root.querySelectorAll('.ru-sum [data-ru-goal] .ru-gring').length, crumb: (root.querySelector('.ru-crumb') || {}).textContent,
        surfaces: new Set([...root.querySelectorAll('.ru-card')].map(c => getComputedStyle(c).backgroundColor)).size,
        legacy: document.querySelectorAll('#up-body .up-grid, #up-body .pgm, #up-body .pgh:not([data-hq-hero])').length,
        h1: root.querySelector('[data-ru-month]').textContent, items: root.querySelectorAll('[data-ru-item]').length,
        big: root.querySelector('.ru-big').textContent };
    });
    await shot(d.page, 'manager-desktop');
    await d.close();
    check(r.cards.join() === 'sum,sell,flow,all,pay', 'cards: ' + r.cards.join());
    check(r.ring === 1, 'goal ring: ' + r.ring);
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
    const h1 = await d.page.locator('[data-ru-month]').innerText();
    const t = new Date(), prev = new Date(t.getFullYear(), t.getMonth() - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const next = await d.page.locator('.ru-month button[aria-label="Next month"]').isDisabled();
    await d.close();
    check(r.cols === 6 && r.best === 1 && r.ticks >= 1 && r.saved === 'month', JSON.stringify(r));
    check(h1 === prev && !next, 'opened ' + h1 + ' (wanted ' + prev + '), next disabled ' + next);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Managers set the team goal in a React sheet (no legacy sheet); the goal block shows it. A bad amount is refused in
  // the sheet itself.
  async edit_goal(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.locator('[data-ru-goal-edit]').first().click(); await d.page.waitForTimeout(600);
    const sheet = d.page.locator('.rc-layer.ru-goal-sheet');
    const r0 = await d.page.evaluate(() => ({ legacy: document.querySelectorAll('.m3-sheet-f').length, focus: document.activeElement && document.activeElement.id }));
    await d.page.locator('#ru-goal-amt').fill('abc');
    await sheet.locator('button', { hasText: 'Save goal' }).click(); await d.page.waitForTimeout(300);
    const bad = await sheet.locator('.rc-err').innerText().catch(() => '');
    await d.page.locator('#ru-goal-amt').fill('12345');
    await sheet.locator('button', { hasText: 'Save goal' }).click(); await d.page.waitForTimeout(1500);
    const txt = await d.page.locator('[data-ru-goal] .ru-goal-n').innerText();
    const gone = await d.page.locator('.rc-layer.ru-goal-sheet').count();
    await d.close();
    check(r0.legacy === 0 && r0.focus === 'ru-goal-amt', JSON.stringify(r0));
    check(/dollars, like 3000/.test(bad), 'bad amount message: ' + bad);
    check(/of \$12,345/.test(txt) && gone === 0, 'goal: ' + txt + ', sheet still open ' + gone);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech logs an upsell from the top bar in the React sheet (the legacy dialog stays closed); it shows on the page in
  // its month as waiting, and the stored record has the same fields the legacy dialog wrote.
  async log_upsell(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const w0 = await count(d.page, 'submitted');
    await d.page.locator('button:visible', { hasText: 'Log an upsell' }).first().click(); await d.page.waitForTimeout(700);
    const legacy = await d.page.evaluate(() => { const x = document.getElementById('up-dialog'); return !!(x && !x.hidden); });
    const sheet = d.page.locator('.rc-layer.ru-log');
    check(await sheet.count() === 1 && !legacy, 'React log sheet open ' + await sheet.count() + ', legacy ' + legacy);
    // Required fields are checked in order, in the sheet.
    await sheet.locator('button', { hasText: 'Send for approval' }).click(); await d.page.waitForTimeout(200);
    const e1 = await sheet.locator('[data-ru-log-err]').innerText();
    await d.page.selectOption('#ru-log-svc', 'Gutter cleaning');
    await d.page.fill('#ru-log-amt', '27x');
    await sheet.locator('button', { hasText: 'Send for approval' }).click(); await d.page.waitForTimeout(200);
    const e2 = await sheet.locator('[data-ru-log-err]').innerText();
    await d.page.fill('#ru-log-amt', '275');
    const pv = await sheet.locator('[data-ru-preview]').innerText();
    await d.page.fill('#ru-log-cust', 'Test Customer');
    await d.page.fill('#ru-log-addr', '1 Main St, Durham');
    await sheet.locator('button', { hasText: 'Send for approval' }).click(); await d.page.waitForTimeout(2000);
    const w1 = await count(d.page, 'submitted');
    const row = d.page.locator('#hq-up-root [data-ru-item]', { hasText: 'Gutter cleaning' }).filter({ hasText: 'Test Customer' });
    const shown = await row.count(), id = shown ? await row.first().getAttribute('data-ru-item') : '';
    const data = id ? await d.page.evaluate(id => window.HubDB.client.from('hub_upsells').select('data').eq('id', id).then(r => r.data[0].data), id) : {};
    const closed = await d.page.locator('.rc-layer.ru-log').count();
    await d.close();
    check(/Pick what you sold/.test(e1) && /dollars and cents/.test(e2), 'errors: ' + e1 + ' / ' + e2);
    check(/You earn \$27\.50 \(10%\) once a manager approves it/.test(pv), 'preview: ' + pv);
    check(w1 === w0 + 1 && shown === 1 && closed === 0, 'waiting ' + w0 + '->' + w1 + ', shown ' + shown + ', sheet open ' + closed);
    check(data.status === 'submitted' && data.amount === 275 && data.service === 'Gutter cleaning' && data.address === '1 Main St, Durham' && data.rate === 0.1 && data.staff_id, JSON.stringify(data));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A manager logs for someone else: "Who sold it?" lists the team, and it's saved approved for that person.
  async log_for_someone(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.evaluate(() => window.hqUpsellLog()); await d.page.waitForTimeout(900);
    const sheet = d.page.locator('.rc-layer.ru-log');
    const opts = await d.page.locator('#ru-log-staff option').allInnerTexts();
    const other = await d.page.locator('#ru-log-staff option').evaluateAll(o => { const x = o.find(e => !/\(you\)/.test(e.textContent)); return x ? { v: x.value, t: x.textContent } : null; });
    check(opts.length > 1 && other, 'staff options: ' + opts.join(', '));
    await d.page.selectOption('#ru-log-staff', other.v);
    await d.page.selectOption('#ru-log-svc', 'House washing');
    await d.page.fill('#ru-log-amt', '400');
    const pv = await sheet.locator('[data-ru-preview]').innerText();
    await d.page.fill('#ru-log-cust', 'Mgr Customer');
    await d.page.fill('#ru-log-addr', '2 Oak Ave, Cary');
    await sheet.locator('button', { hasText: 'Save upsell' }).click(); await d.page.waitForTimeout(2000);
    const row = d.page.locator('#hq-up-root [data-ru-item]', { hasText: 'Mgr Customer' });
    const id = await row.first().getAttribute('data-ru-item');
    const data = await d.page.evaluate(id => window.HubDB.client.from('hub_upsells').select('data').eq('id', id).then(r => r.data[0].data), id);
    await d.close();
    check(/They earn \$40\.00/.test(pv), 'preview: ' + pv);
    check(data.status === 'approved' && data.staff_id === other.v && data.employee === other.t && data.amount === 400, JSON.stringify(data));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The log sheet opens from another screen too (the quick action and the Leaderboard call window.hqUpsellLog), and
  // Escape closes it.
  async log_from_home(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    await d.page.evaluate(() => window.goTo('dashboard')); await d.page.waitForTimeout(800);
    await d.page.evaluate(() => window.hqUpsellLog()); await d.page.waitForTimeout(700);
    const open1 = await d.page.locator('.rc-layer.ru-log').count();
    const focus = await d.page.evaluate(() => document.activeElement && document.activeElement.id);
    await d.page.keyboard.press('Escape'); await d.page.waitForTimeout(600);
    const open2 = await d.page.locator('.rc-layer.ru-log').count();
    await d.close();
    check(open1 === 1 && open2 === 0, 'open ' + open1 + ', after Escape ' + open2);
    check(focus === 'ru-log-svc', 'focus went to ' + focus);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Products: the stepper adds units, the preview adds them to the total, and "None, products only" hides the amount.
  async log_products(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    await d.page.evaluate(() => window.hqUpsellLog()); await d.page.waitForTimeout(1200);
    const n = await d.page.locator('.rc-layer.ru-log .ru-p').count();
    if (!n) { await d.close(); console.log('     (demo has no products; skipped)'); return; }
    await d.page.selectOption('#ru-log-svc', '__none');
    const amtGone = await d.page.locator('#ru-log-amt').count();
    const p = d.page.locator('.rc-layer.ru-log .ru-p').first();
    await p.locator('[data-ru-inc]').click(); await p.locator('[data-ru-inc]').click(); await d.page.waitForTimeout(300);
    const r = await p.evaluate(li => ({ on: li.classList.contains('is-on'), n: li.querySelector('.ru-step-n').textContent.trim() }));
    const pv = await d.page.locator('[data-ru-preview]').innerText();
    await d.close();
    check(amtGone === 0 && r.on && r.n === '2' && /Total \$/.test(pv), JSON.stringify({ amtGone, r, pv }));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // When the clipboard is refused, "Copy for payroll" shows the text in a React sheet, selected, with no browser prompt.
  async copy_fallback(browser, base) {
    const d = await open(browser, base + '?demo');
    let dialog = false; d.page.on('dialog', g => { dialog = true; g.dismiss(); });
    await d.page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) }, configurable: true }); });
    await d.page.locator('[data-ru-copy]').click(); await d.page.waitForTimeout(700);
    const r = await d.page.evaluate(() => { const t = document.getElementById('ru-copy-text'); return t ? { text: t.value, sel: t.selectionEnd - t.selectionStart, len: t.value.length } : null; });
    await d.page.locator('.rc-layer.ru-copy-sheet button', { hasText: 'Done' }).click(); await d.page.waitForTimeout(500);
    const gone = await d.page.locator('.rc-layer.ru-copy-sheet').count();
    await d.close();
    check(!dialog, 'a browser prompt opened');
    check(r && /^Upsell commission, /.test(r.text) && /Total: \$/.test(r.text) && r.sel === r.len, JSON.stringify(r));
    check(gone === 0, 'copy sheet did not close');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: one column, summary first, then the list; nothing wider than the screen.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: PHONE });
    const r = await d.page.evaluate(() => {
      const cards = [...document.querySelectorAll('#hq-up-root .ru-card')].map(c => ({ k: c.className.match(/ru-(sum|sell|flow|all|pay)\b/)[1], top: c.getBoundingClientRect().top, w: c.getBoundingClientRect().width }));
      const pills = document.querySelector('#hq-up-root .ru-all .rh-pills'), tabs = [...pills.querySelectorAll('.rh-pill')];
      const pr = pills.getBoundingClientRect(), vis = (el) => !!el && el.offsetParent !== null;
      return { order: cards.sort((a, b) => a.top - b.top).map(c => c.k).join(), wide: document.documentElement.scrollWidth > window.innerWidth + 1,
        head: vis(document.querySelector('[data-ru-mhead]')), topbar: vis(document.getElementById('m-topbar')), hero: document.querySelectorAll('#hq-up-root .pgh').length,
        ring: document.querySelectorAll('#hq-up-root .ru-mhero .ru-gring').length, tabs: tabs.length,
        clipped: tabs.some(t => { const b = t.getBoundingClientRect(); return b.left < pr.left - 1 || b.right > pr.right + 1 || t.scrollWidth > t.clientWidth + 1; }),
        oneRow: new Set(tabs.map(t => Math.round(t.getBoundingClientRect().top))).size === 1 };
    });
    await shot(d.page, 'manager-phone');
    await d.close();
    check(r.order === 'sum,all,flow,sell,pay', 'phone order: ' + r.order);
    check(r.head && !r.topbar && r.hero === 0 && r.ring === 1, 'phone header: ' + JSON.stringify(r));
    check(r.tabs === 4 && !r.clipped && r.oneRow, 'phone tabs: ' + JSON.stringify(r));
    check(!r.wide, 'the page scrolls sideways on a phone');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // What's selling by type: a bubble filters the list to that service (counts follow), tapping it again clears it.
  async bubble_filter(browser, base) {
    const d = await open(browser, base + '?demo');
    const all0 = await count(d.page, 'all');
    const bub = d.page.locator('[data-ru-bub]').nth(1), name = await bub.getAttribute('data-ru-bub');
    await bub.click(); await d.page.waitForTimeout(700);
    const r = await d.page.evaluate(name => ({
      titles: [...document.querySelectorAll('#hq-up-root [data-ru-item] .ru-item-h b')].map(b => b.textContent),
      pressed: document.querySelector('[data-ru-bub="' + name + '"]').getAttribute('aria-pressed'),
      chip: !!document.querySelector('[data-ru-clear]') }), name);
    const all1 = await count(d.page, 'all');
    await bub.click(); await d.page.waitForTimeout(700);
    const all2 = await count(d.page, 'all');
    await d.close();
    check(name && r.titles.length > 0 && r.titles.every(t => t.toLowerCase() === name.toLowerCase()), name + ': ' + r.titles.join(', '));
    check(r.pressed === 'true' && r.chip, JSON.stringify(r));
    check(all1 > 0 && all1 < all0 && all2 === all0, 'all ' + all0 + ' -> ' + all1 + ' -> ' + all2);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The deck: no cards, no bar tracks; the payroll rail shows a ring per tech, and Copy for payroll says Copied.
  async deck_and_copy(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });
    const r = await d.page.evaluate(() => { const root = document.getElementById('hq-up-root'); return {
      cards: root.querySelectorAll('.rh-card').length, bars: root.querySelectorAll('.rh-race-track, .ru-goal-bar, .ru-mbar').length,
      rings: root.querySelectorAll('.ru-pay .ru-ring').length, techs: root.querySelectorAll('.ru-pay-row').length,
      topbarLog: [...document.querySelectorAll('.up-log-top')].filter(b => b.offsetParent).length,
      ribbonLog: [...root.querySelectorAll('.ru-ribbon .ru-logbtn')].filter(b => b.offsetParent).length }; });
    await d.page.locator('[data-ru-copy]').click(); await d.page.waitForTimeout(500);
    const label = await d.page.locator('[data-ru-copy]').innerText(), text = await d.page.evaluate(() => window.__copied || '');
    await d.close();
    check(r.cards === 0 && r.bars === 0, JSON.stringify(r));
    check(r.rings > 0 && r.rings === r.techs, JSON.stringify(r));
    check(r.topbarLog === 0 && r.ribbonLog === 1, 'Log buttons: ' + JSON.stringify(r));
    check(/Copied/.test(label) && /^Upsell commission, /.test(text), label + ' / ' + text.slice(0, 40));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?upsells=old brings back the legacy page on this device, and its legacy log dialog (no React sheet).
  async fallback_old(browser, base) {
    const d = await open(browser, base + '?demo&upsells=old');
    const old = await d.page.evaluate(() => ({ react: !!document.getElementById('hq-up-root'), legacy: document.querySelectorAll('#up-body .up-grid, #up-body .pgm').length, saved: localStorage.getItem('hq-upsells') }));
    await d.page.evaluate(() => window.hqUpsellLog()); await d.page.waitForTimeout(900);
    const dlg = await d.page.evaluate(() => { const x = document.getElementById('up-dialog'); return { legacy: !!(x && !x.hidden), sheet: document.querySelectorAll('.rc-layer.ru-log').length }; });
    await d.close();
    check(!old.react && old.legacy > 0 && old.saved === 'old', JSON.stringify(old));
    check(dlg.legacy && !dlg.sheet, 'log dialog: ' + JSON.stringify(dlg));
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
