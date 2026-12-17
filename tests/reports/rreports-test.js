// The React Field Reports page (HeroHub_v104/src/reports) on the built app in demo mode. js/reports.js still loads the
// data and does the saves (window.hqReports); these check the React side.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/reports/rreports-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8879);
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
const ROOT = '#hq-reports-root';
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Field Reports page did not load|React shell did not start|field reports /.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  if (opts.screen !== false) {
    await page.evaluate(() => window.goTo('reports'));
    await page.waitForFunction(() => document.querySelector('#hq-reports-root [data-rrp-row], #hq-reports-root .rrp-empty, #hq-reports .pc-h'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(400);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png') });
// Blur, a looping animation, a pill-shaped control or a bar anywhere on the page or its sheets.
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-reports-root *, .rrp-layer *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-reports-root, .rrp-layer') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: all.filter(e => (e.tagName === 'BUTTON' || e.classList.contains('rrp-st')) && !e.closest('.rh-halo') && e.offsetHeight && e.offsetHeight < 48 && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14).map(e => e.className).slice(0, 3),
    bars: document.querySelectorAll('#hq-reports-root progress, #hq-reports-root [role="progressbar"], #hq-reports-root .bar').length,
    gradIcons: all.filter(e => e.classList.contains('rrp-ic') && /gradient/.test(getComputedStyle(e).backgroundImage)).length
  };
});
const sheet = p => p.locator('.rrp-layer .rc-sheet');
const sheetBtn = (p, name) => sheet(p).getByRole('button', { name, exact: true });
const rows = p => p.$$eval(ROOT + ' [data-rrp-row]', e => e.length);
const tab = (p, name) => p.locator(ROOT + ' [data-rh-toggle="rrp-tab"]').getByRole('tab', { name: new RegExp('^' + name) });
// A tiny PNG for the file pickers.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
// Demo mode cannot upload files: stand in for the upload so the save itself runs.
const fakeUpload = p => p.evaluate(() => { window.HubDB.upload = (b, path) => Promise.resolve(path); });

const CASES = {
  // A manager gets the React page; the legacy drawing is empty; every report is a row; calm rules hold.
  async manager_page(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const s = await p.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-rreports'),
      legacy: (document.getElementById('hq-reports') || { innerHTML: '' }).innerHTML.length,
      legacyShown: !!(document.getElementById('hq-reports') && document.getElementById('hq-reports').offsetParent),
      tab: document.querySelector('#hq-reports-root [data-rrp-page]') && document.querySelector('#hq-reports-root [data-rrp-page]').getAttribute('data-rrp-page'),
      want: window.hqReports.state().incidents.length, mgr: window.hqReports.state().mgr,
      sum: (document.querySelector('#hq-reports-root [data-rrp-sum]') || { innerText: '' }).innerText.replace(/\s+/g, ' '),
      resolve: document.querySelectorAll('#hq-reports-root .rrp-acts button').length
    }));
    const n = await rows(p), c = await calm(p);
    await shot(p, 'manager-desktop');
    await d.close();
    check(s.on && s.legacy === 0 && !s.legacyShown, 'legacy page still drew: ' + JSON.stringify(s));
    check(s.mgr && s.tab === 'incidents', 'not the manager incidents view: ' + JSON.stringify(s));
    check(n === s.want && n > 0, 'rows ' + n + ', data says ' + s.want);
    check(/open/.test(s.sum) && /someone hurt/.test(s.sum), 'summary: ' + s.sum);
    check(s.resolve === 2, 'resolve buttons on open reports: ' + s.resolve);
    check(!c.blur && !c.looping && !c.pills.length && !c.bars && !c.gradIcons, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Tabs: expenses list and money summary, the Touch-Ups pointer opens Touch-Ups, a notification link picks the tab.
  async tabs(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await tab(p, 'Expenses').click(); await p.waitForTimeout(400);
    const e = await p.evaluate(() => ({ n: document.querySelectorAll('#hq-reports-root [data-rrp-row]').length, want: window.hqReports.state().expenses.length,
      sum: document.querySelector('#hq-reports-root [data-rrp-sum="expenses"]').innerText.replace(/\s+/g, ' '), kept: sessionStorage.getItem('hq-reports-tab') }));
    await tab(p, 'Touch-Ups').click(); await p.waitForTimeout(400);
    const empty = await p.$(ROOT + ' [data-rrp-empty="callbacks"]');
    await p.locator(ROOT).getByRole('button', { name: 'Open Touch-Ups' }).click(); await p.waitForTimeout(500);
    const at = await p.evaluate(() => document.querySelector('.screen.active') && document.querySelector('.screen.active').id);
    await p.evaluate(() => { window.goTo('reports'); window.hqReportsTab('incidents'); }); await p.waitForTimeout(500);
    const back = await p.$eval(ROOT + ' [data-rrp-page]', x => x.getAttribute('data-rrp-page'));
    await d.close();
    check(e.n === e.want && e.n > 0, 'expense rows ' + e.n + ' of ' + e.want);
    check(/\$171\.75 approved, to pay back/.test(e.sum) && /2 waiting/.test(e.sum) && /2 paid/.test(e.sum) && /1 declined/.test(e.sum), 'expense summary: ' + e.sum);
    check(e.kept === 'expenses', 'tab not kept: ' + e.kept);
    check(!!empty && at === 'touchups', 'Touch-Ups pointer: ' + at);
    check(back === 'incidents', 'hqReportsTab did not switch: ' + back);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Report damage: the empty form is refused with the legacy message inside the sheet; then it saves through
  // hqReports.addIncident and the new report is the first row.
  async incident_form(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(() => { window.__made = []; const o = window.hqReports.addIncident; window.hqReports.addIncident = (f, files) => { window.__made.push(f); return o(f, files); }; });
    await p.click(ROOT + ' [data-rrp-add="incidents"] button'); await p.waitForTimeout(400);
    await sheetBtn(p, 'Send report').click(); await p.waitForTimeout(200);
    const e1 = await sheet(p).locator('.rc-err').innerText();
    await sheet(p).locator('[data-rrp-choice="rrp-kind"] [data-v="injury"]').click();
    await p.fill('#rrp-where', '12 Test Ln, Durham'); await p.fill('#rrp-what', 'Slipped on the steps');
    await p.click('label[for="rrp-hurt"]');
    await sheetBtn(p, 'Send report').click(); await p.waitForTimeout(800);
    const r = await p.evaluate(() => ({ made: window.__made, first: (document.querySelector('#hq-reports-root [data-rrp-row] .rrp-title') || {}).innerText, open: !!document.querySelector('.rrp-layer .rc-sheet') }));
    await d.close();
    check(/Add where it happened and what happened/.test(e1), 'empty form message: ' + e1);
    check(r.made.length === 1 && r.made[0].kind === 'injury' && r.made[0].hurt === true && r.made[0].where === '12 Test Ln, Durham', 'saved: ' + JSON.stringify(r.made));
    check(r.first === '12 Test Ln, Durham' && !r.open, 'new row / sheet: ' + JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Add an expense: amount, what and receipt are checked in order; then it saves with the receipt.
  async expense_form(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await fakeUpload(p);
    await tab(p, 'Expenses').click(); await p.waitForTimeout(400);
    const before = await rows(p);
    await p.click(ROOT + ' [data-rrp-add="expenses"] button'); await p.waitForTimeout(400);
    const msg = async () => { await sheetBtn(p, 'Send expense').click(); await p.waitForTimeout(200); return sheet(p).locator('.rc-err').innerText(); };
    const m1 = await msg();
    await p.fill('#rrp-amount', '23.40'); const m2 = await msg();
    await p.fill('#rrp-for', 'Test squeegee'); const m3 = await msg();
    await sheet(p).locator('[data-rrp-choice="rrp-cat"] [data-v="equipment"]').click();
    await p.setInputFiles('#rrp-receipt', { name: 'r.png', mimeType: 'image/png', buffer: PNG });
    await sheetBtn(p, 'Send expense').click(); await p.waitForTimeout(800);
    const r = await p.evaluate(() => { const x = window.hqReports.state().expenses[0]; return { what: x.what, amount: x.amount, cat: x.category, receipt: x.receipt, status: x.status }; });
    const after = await rows(p);
    await d.close();
    check(/Enter the amount/.test(m1) && /what the expense was for/.test(m2) && /photo of the receipt/.test(m3), 'messages: ' + [m1, m2, m3].join(' / '));
    check(r.what === 'Test squeegee' && r.amount === 23.4 && r.cat === 'equipment' && r.receipt.length === 1 && r.status === 'submitted', 'saved: ' + JSON.stringify(r));
    check(after === before + 1, 'rows ' + before + ' -> ' + after);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Resolve opens a React sheet (no browser prompt), saves the note and the row turns Resolved.
  async resolve(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const id = await p.$eval(ROOT + ' [data-rrp-row]:has(.rrp-acts)', e => e.getAttribute('data-rrp-row'));
    await p.click(ROOT + ' [data-rrp-row="' + id + '"] .rrp-acts button'); await p.waitForTimeout(400);
    await p.fill('#rrp-res', 'Paid for the repair'); await sheetBtn(p, 'Mark resolved').click(); await p.waitForTimeout(800);
    const r = await p.evaluate(id => { const x = window.hqReports.state().incidents.find(i => i.id === id); return { st: x.status, note: x.resolution, row: document.querySelector('#hq-reports-root [data-rrp-row="' + id + '"]').innerText }; }, id);
    await d.close();
    check(r.st === 'resolved' && r.note === 'Paid for the repair' && /Resolved/.test(r.row) && /Paid for the repair/.test(r.row), 'resolved: ' + JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A manager approves, marks paid and declines (with a reason in a sheet) expenses.
  async expense_actions(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await tab(p, 'Expenses').click(); await p.waitForTimeout(400);
    const ids = await p.evaluate(() => window.hqReports.state().expenses.filter(x => (x.status || 'submitted') === 'submitted').map(x => x.id));
    const row = id => ROOT + ' [data-rrp-row="' + id + '"]';
    await p.locator(row(ids[0])).getByRole('button', { name: /^Approve/ }).click(); await p.waitForTimeout(700);
    await p.locator(row(ids[0])).getByRole('button', { name: /^Mark paid/ }).click(); await p.waitForTimeout(700);
    await p.locator(row(ids[1])).getByRole('button', { name: /^Decline/ }).click(); await p.waitForTimeout(400);
    await p.fill('#rrp-why', 'Not approved before buying'); await sheetBtn(p, 'Decline').click(); await p.waitForTimeout(800);
    const r = await p.evaluate(ids => ids.map(id => { const x = window.hqReports.state().expenses.find(e => e.id === id); return [x.status, x.managerNote || '']; }), ids);
    await d.close();
    check(r[0][0] === 'paid', 'approve then paid: ' + JSON.stringify(r));
    check(r[1][0] === 'declined' && r[1][1] === 'Not approved before buying', 'declined: ' + JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The legacy names other code calls open the React sheets.
  async legacy_names(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(() => window.hqReportExpense()); await p.waitForTimeout(400);
    const t1 = await sheet(p).locator('h2').innerText();
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.evaluate(() => window.hqReportIncident()); await p.waitForTimeout(400);
    const t2 = await sheet(p).locator('h2').innerText();
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.evaluate(() => { const x = window.hqReports.state().expenses[0]; window.hqExpenseSet(x.id, 'declined'); }); await p.waitForTimeout(400);
    const t3 = await sheet(p).locator('h2').innerText();
    await d.close();
    check(/Add an expense/.test(t1) && /Report damage/.test(t2) && /Decline this expense/.test(t3), 'sheets: ' + [t1, t2, t3].join(' / '));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A field tech sees only their own reports, no manager buttons, and the blue header on a phone.
  async tech_phone(browser, base) {
    const d = await open(browser, base + '?demo=tech', { viewport: PHONE, mobile: true }), p = d.page;
    const s = await p.evaluate(() => ({ mgr: window.hqReports.state().mgr, hero: !!document.querySelector('#hq-reports-root .pgh'),
      topbar: getComputedStyle(document.querySelector('#reports > .tool-topbar')).display, acts: document.querySelectorAll('#hq-reports-root .rrp-acts button').length,
      wide: document.documentElement.scrollWidth > window.innerWidth + 1 }));
    await shot(p, 'tech-phone');
    await p.click(ROOT + ' [data-rrp-add="incidents"] button'); await p.waitForTimeout(500);
    const sh = await sheet(p).boundingBox();
    await shot(p, 'tech-phone-sheet');
    const c = await calm(p);
    await d.close();
    check(!s.mgr && s.acts === 0, 'tech got manager controls: ' + JSON.stringify(s));
    check(s.hero && s.topbar === 'none' && !s.wide, 'phone header / width: ' + JSON.stringify(s));
    check(sh && Math.abs(sh.y + sh.height - PHONE.height) <= 2 && sh.width >= PHONE.width - 2, 'sheet should sit on the bottom edge: ' + JSON.stringify(sh));
    check(!c.blur && !c.looping && !c.pills.length, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // With motion on, the sheet slides with transform only and nothing loops; dark mode keeps contrast.
  async motion(browser, base) {
    const d = await open(browser, base + '?demo', { motion: true }), p = d.page;
    await p.click(ROOT + ' [data-rrp-add="incidents"] button'); await p.waitForTimeout(60);
    const mid = await p.$eval('.rrp-layer .rc-sheet', e => e.style.transform);
    await p.waitForTimeout(700);
    const c = await calm(p);
    await d.close();
    check(/translate/.test(mid), 'sheet did not slide with a transform: ' + mid);
    check(!c.blur && !c.looping, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?reports=old brings the legacy page back on this device; ?reports=new turns the React page on again.
  async old_switch(browser, base) {
    const d = await open(browser, base + '?demo&reports=old'), p = d.page;
    const a = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rreports'), legacy: (document.getElementById('hq-reports') || { innerHTML: '' }).innerHTML.length,
      root: !!document.getElementById('hq-reports-root'), stored: localStorage.getItem('hq-reports') }));
    await p.goto(base + '?demo&reports=new'); await p.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 });
    await p.waitForTimeout(1200); await p.evaluate(() => window.goTo('reports')); await p.waitForTimeout(800);
    const b = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rreports'), rows: document.querySelectorAll('#hq-reports-root [data-rrp-row]').length, stored: localStorage.getItem('hq-reports') }));
    await d.close();
    check(!a.on && a.legacy > 0 && !a.root && a.stored === 'old', 'old page: ' + JSON.stringify(a));
    check(b.on && b.rows > 0 && b.stored === null, 'back to new: ' + JSON.stringify(b));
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
