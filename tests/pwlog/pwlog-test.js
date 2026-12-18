// The React Pressure washer hours page (HeroHub_v104/src/pwlog) on the built app in demo mode. js/app.js still reads
// the entries and does the saves (window.hqPw); these check the React side.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/pwlog/pwlog-test.js [case,...]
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
const ROOT = '#hq-pwlog-root';
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Pressure washer hours page did not load|React shell did not start|pressure washer hours /.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  if (opts.screen !== false) {
    await page.evaluate(() => window.goTo('pwlog'));
    await page.waitForFunction(() => document.querySelector('#hq-pwlog-root [data-rpw-row], #hq-pwlog-root .rpw-empty, #pw-entries tbody tr'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(400);
  }
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'pw-' + name + '.png') });
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-pwlog-root *, .rpw-layer *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-pwlog-root, .rpw-layer') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: all.filter(e => (e.tagName === 'BUTTON' || e.classList.contains('rpw-st')) && !e.closest('.rh-halo') && e.offsetHeight && e.offsetHeight < 48 && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14).map(e => e.className).slice(0, 3),
    bars: document.querySelectorAll('#hq-pwlog-root progress, #hq-pwlog-root [role="progressbar"]').length
  };
});
const sheet = p => p.locator('.rpw-layer .rc-sheet');
const sheetBtn = (p, name) => sheet(p).getByRole('button', { name, exact: true });
const rows = p => p.$$eval(ROOT + ' [data-rpw-row]', e => e.length);
const err = p => sheet(p).locator('.rc-err').innerText().catch(() => '');
// Today's open starts (the trucks on the road) and every truck's latest reading, from the same data the page reads.
const facts = p => p.evaluate(() => {
  const list = window.hqPw.entries() || [], t = window.hqPw.today();
  const open = {};
  list.slice().sort((a, b) => a.ts - b.ts).forEach(x => { const k = x.truck + '|' + x.date; if (x.type === 'Start') open[k] = x; else delete open[k]; });
  const road = Object.values(open).filter(x => x.date === t);
  const trucks = window.hqPw.trucks().map(x => x.name);
  const free = trucks.filter(n => !road.some(r => r.truck === n));
  const last = n => { const r = window.hqPw.lastReading(n, t); return r ? parseFloat(r.type === 'End' ? r.end : r.start) : 0; };
  return { n: list.length, road: road.map(r => ({ truck: r.truck, start: parseFloat(r.start) })), free: free.map(n => ({ truck: n, last: last(n) })), today: t };
});

const CASES = {
  // The React page draws; the legacy page draws nothing; the summary, the trucks on the road and the rows match the
  // data; calm rules hold; Show more pages through the rest.
  async page(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const f = await facts(p);
    const s = await p.evaluate(() => ({
      on: document.documentElement.classList.contains('hq-rpwlog'),
      legacyRows: document.querySelectorAll('#pw-entries tbody tr').length,
      legacyShown: !!(document.querySelector('#pwlog .tool-body > .sa-card') || {}).offsetParent,
      sum: (document.querySelector('#hq-pwlog-root [data-rpw-sum]') || { innerText: '' }).innerText.replace(/\s+/g, ' '),
      road: [...document.querySelectorAll('#hq-pwlog-root [data-rpw-road-row]')].map(e => e.getAttribute('data-rpw-road-row'))
    }));
    const n = await rows(p), c = await calm(p);
    await shot(p, 'desktop');
    let n2 = n;
    if (f.n > 60) { await p.locator(ROOT + ' .rpw-more button').click(); await p.waitForTimeout(400); n2 = await rows(p); }
    await d.close();
    check(s.on && s.legacyRows === 0 && !s.legacyShown, 'legacy page still drew: ' + JSON.stringify(s));
    check(f.n > 0 && n === Math.min(60, f.n), 'rows ' + n + ' of ' + f.n);
    check(f.n <= 60 || n2 === Math.min(120, f.n), 'show more: ' + n2);
    check(/hrs this week/.test(s.sum) && /this month/.test(s.sum), 'summary: ' + s.sum);
    check(s.road.length === f.road.length && f.road.every(r => s.road.includes(r.truck)), 'road ' + JSON.stringify(s.road) + ' vs ' + JSON.stringify(f.road));
    check(f.road.length ? /on the road/.test(s.sum) : /All trucks in/.test(s.sum), 'road summary: ' + s.sum);
    check(!c.blur && !c.looping && !c.pills.length && !c.bars, 'calm rules: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Filters and search narrow the rows; a search that matches nothing says so.
  async filter_search(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const tab = name => p.locator(ROOT + ' [data-rh-toggle="rpw-filter"]').getByRole('tab', { name });
    await tab('End of day').click(); await p.waitForTimeout(400);
    const ends = await p.$$eval(ROOT + ' [data-rpw-row] .rpw-st', e => e.map(x => x.innerText.trim()));
    await tab('All').click(); await p.waitForTimeout(300);
    await p.fill(ROOT + ' .rpw-search input', 'Truck 3'); await p.waitForTimeout(400);
    const t3 = await p.$$eval(ROOT + ' [data-rpw-row] .rpw-title', e => e.map(x => x.innerText.trim()));
    await p.fill(ROOT + ' .rpw-search input', 'zzzz nothing'); await p.waitForTimeout(400);
    const none = await p.$(ROOT + ' [data-rpw-empty="match"]');
    await d.close();
    check(ends.length > 0 && ends.every(x => x === 'End'), 'End filter: ' + ends.slice(0, 5));
    check(t3.length > 0 && t3.every(x => x === 'Truck 3'), 'search: ' + t3.slice(0, 5));
    check(!!none, 'no "No entries match"');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Log start of day: the empty form and a reading below the truck's last one are refused inside the sheet with the
  // legacy messages; a good reading saves through HubDB.put and shows as the first row and on the road.
  async log_start(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const f = await facts(p);
    const t = f.free[0];
    check(!!t, 'no truck free to start: ' + JSON.stringify(f));
    await p.locator(ROOT + ' [data-rpw-acts]').getByRole('button', { name: 'Log start of day' }).click(); await p.waitForTimeout(400);
    const kind = await sheet(p).locator('[data-rpw-form]').getAttribute('data-rpw-form');
    await sheetBtn(p, 'Log starting hours').click(); await p.waitForTimeout(200);
    const e1 = await err(p);
    await p.selectOption('#rpw-truck', t.truck); await p.waitForTimeout(150);
    const hint = await sheet(p).locator('[data-rpw-hint]').innerText().catch(() => '');
    await p.fill('#rpw-hours', String(Math.max(0, t.last - 10)));
    await sheetBtn(p, 'Log starting hours').click(); await p.waitForTimeout(300);
    const e2 = await err(p);
    const v = Math.round((t.last + 1.5) * 10) / 10;
    await p.fill('#rpw-hours', String(v)); await p.fill('#rpw-notes', 'Test start');
    await sheetBtn(p, 'Log starting hours').click(); await p.waitForTimeout(900);
    const r = await p.evaluate(async () => ({ puts: (await window.hqPw.load()).filter(x => x.notes === 'Test start'), open: !!document.querySelector('.rpw-layer .rc-sheet'),
      first: (document.querySelector('#hq-pwlog-root [data-rpw-row] .rpw-title') || {}).innerText, firstH: (document.querySelector('#hq-pwlog-root [data-rpw-row] .rpw-h') || {}).innerText,
      road: [...document.querySelectorAll('#hq-pwlog-root [data-rpw-road-row]')].map(e => e.getAttribute('data-rpw-road-row')) }));
    await d.close();
    check(kind === 'Start', 'sheet kind: ' + kind);
    check(/Fill in the truck, your name and the starting hours/.test(e1), 'empty message: ' + e1);
    check(!t.last || /Last reading/.test(hint), 'last reading hint: ' + hint);
    check(!t.last || /lower than .*last reading/.test(e2), 'meter-down message: ' + e2);
    check(r.puts.length === 1 && r.puts[0].type === 'Start' && r.puts[0].truck === t.truck && r.puts[0].start === v && r.puts[0].notes === 'Test start' && r.puts[0].date === f.today, 'saved: ' + JSON.stringify(r.puts));
    check(!r.open && r.first === t.truck && r.firstH === v.toFixed(1) + ' h', 'after save: ' + JSON.stringify(r));
    check(r.road.includes(t.truck), 'not on the road: ' + r.road);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A second start the same day is refused; "Log end" on a truck on the road opens the end form for that truck; an end
  // below today's start is refused; a good end takes the truck off the road and shows the hours used.
  async log_end(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    let f = await facts(p);
    if (!f.road.length) {
      // A weekend: put one truck on the road first.
      const t = f.free[0];
      await p.evaluate(t => window.hqPw.save('Start', { truck: t.truck, employee: window.hqPw.me() || 'Demo', hours: t.last + 1, date: window.hqPw.today() }), t);
      await p.waitForTimeout(900); f = await facts(p);
    }
    const r0 = f.road[0];
    await p.locator(ROOT + ' [data-rpw-acts]').getByRole('button', { name: 'Log start of day' }).click(); await p.waitForTimeout(300);
    await p.selectOption('#rpw-truck', r0.truck); await p.fill('#rpw-hours', String(r0.start + 1));
    await sheetBtn(p, 'Log starting hours').click(); await p.waitForTimeout(300);
    const e0 = await err(p);
    await sheetBtn(p, 'Cancel').click(); await p.waitForTimeout(400);
    await p.locator(ROOT + ' [data-rpw-road-row="' + r0.truck + '"]').getByRole('button').click(); await p.waitForTimeout(400);
    const s = await p.evaluate(() => ({ kind: document.querySelector('.rpw-layer [data-rpw-form]').getAttribute('data-rpw-form'), truck: document.getElementById('rpw-truck').value }));
    await p.fill('#rpw-hours', String(Math.max(0, r0.start - 1)));
    await sheetBtn(p, 'Log ending hours').click(); await p.waitForTimeout(300);
    const e1 = await err(p);
    await p.fill('#rpw-hours', String(Math.round((r0.start + 4.2) * 10) / 10));
    await sheetBtn(p, 'Log ending hours').click(); await p.waitForTimeout(900);
    const r = await p.evaluate(t => ({ road: !!document.querySelector('#hq-pwlog-root [data-rpw-road-row="' + t + '"]'),
      used: (document.querySelector('#hq-pwlog-root [data-rpw-row] .rpw-used') || {}).innerText, open: !!document.querySelector('.rpw-layer .rc-sheet') }), r0.truck);
    await shot(p, 'after-end');
    await d.close();
    check(/already has starting hours/.test(e0), 'second start message: ' + e0);
    check(s.kind === 'End' && s.truck === r0.truck, 'road button opened: ' + JSON.stringify(s));
    check(/lower than this truck.s starting hours today/.test(e1), 'end-below-start message: ' + e1);
    check(!r.road && !r.open && r.used === '4.2 hrs used', 'after end: ' + JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A refusal from the database (a P0001 guard) shows as its own sentence in the sheet, like the legacy dialog.
  async db_refusal(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const f = await facts(p);
    await p.evaluate(() => { window.HubDB.put = () => Promise.reject(Object.assign(new Error('x'), { cause: { code: 'P0001', message: 'That reading is more than 99,999 hours.' } })); });
    await p.evaluate(() => window.pwTab('start')); await p.waitForTimeout(400);
    await p.selectOption('#rpw-truck', f.free[0].truck); await p.fill('#rpw-hours', String(f.free[0].last + 2));
    await sheetBtn(p, 'Log starting hours').click(); await p.waitForTimeout(500);
    const e = await err(p);
    await d.close();
    check(e.trim() === 'That reading is more than 99,999 hours.', 'refusal: ' + e);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The old names lead to the React sheet: pwTab('end') opens the end form, pwTab('log') closes it, the search's
  // "Log start of day" action opens the start form, and the + button picks the next reading.
  async legacy_names(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(() => window.pwTab('end')); await p.waitForTimeout(400);
    const a = await p.evaluate(() => (document.querySelector('.rpw-layer [data-rpw-form]') || { getAttribute: () => '' }).getAttribute('data-rpw-form'));
    await p.evaluate(() => window.pwTab('log')); await p.waitForTimeout(400);
    const b = await p.evaluate(() => !!document.querySelector('.rpw-layer .rc-sheet'));
    const legacyDlg = await p.evaluate(() => !document.getElementById('pw-dialog').hidden);
    await d.close();
    check(a === 'End', 'pwTab(end): ' + a);
    check(!b && !legacyDlg, 'pwTab(log) closed: ' + b + ' legacy dialog open: ' + legacyDlg);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Entries are read through HubDB.getMap, which the offline outbox overlays: a reading saved with no signal waits in
  // the outbox and still shows straight away, on the road and as the first row.
  async offline_save(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const f = await facts(p), t = f.free[0];
    await d.ctx.setOffline(true);
    await p.evaluate(() => window.pwTab('start')); await p.waitForTimeout(400);
    await p.selectOption('#rpw-truck', t.truck); await p.fill('#rpw-hours', String(Math.round((t.last + 0.7) * 10) / 10));
    await sheetBtn(p, 'Log starting hours').click(); await p.waitForTimeout(1200);
    const r = await p.evaluate(t => ({ waiting: window.HQOutbox.count ? window.HQOutbox.count() : (window.HQOutbox.items ? window.HQOutbox.items().length : -1),
      first: (document.querySelector('#hq-pwlog-root [data-rpw-row] .rpw-title') || {}).innerText, open: !!document.querySelector('.rpw-layer .rc-sheet'),
      road: !!document.querySelector('#hq-pwlog-root [data-rpw-road-row="' + t + '"]') }), t.truck);
    await d.ctx.setOffline(false);
    await d.close();
    check(!r.open && r.first === t.truck && r.road, 'queued reading not shown: ' + JSON.stringify(r));
    check(r.waiting !== 0, 'nothing waiting in the outbox: ' + JSON.stringify(r));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech on a phone: the blue header, no top bar, the employee locked to them, the sheet from the bottom.
  async tech_phone(browser, base) {
    const d = await open(browser, base + '?demo=tech', { viewport: PHONE, mobile: true }), p = d.page;
    const s = await p.evaluate(() => ({ hero: !!document.querySelector('#hq-pwlog-root .pgh'), top: !!(document.querySelector('#pwlog > .tool-topbar') || {}).offsetParent, rows: document.querySelectorAll('#hq-pwlog-root [data-rpw-row]').length }));
    await shot(p, 'tech-phone');
    await p.locator(ROOT + ' [data-rpw-acts]').getByRole('button', { name: 'Log start of day' }).click(); await p.waitForTimeout(500);
    const f = await p.evaluate(() => ({ phone: !!document.querySelector('.rpw-layer.is-phone'), ro: document.getElementById('rpw-emp').readOnly, emp: document.getElementById('rpw-emp').value, me: window.hqPw.me() }));
    await shot(p, 'tech-phone-sheet');
    await d.close();
    check(s.hero && !s.top && s.rows > 0, 'phone page: ' + JSON.stringify(s));
    check(f.phone && f.ro && f.emp === f.me && !!f.me, 'tech sheet: ' + JSON.stringify(f));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?pwlog=old brings the legacy page back on this device; ?pwlog=new turns the React page on again.
  async old_switch(browser, base) {
    const d = await open(browser, base + '?demo&pwlog=old'), p = d.page;
    const a = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rpwlog'), legacy: document.querySelectorAll('#pw-entries tbody tr').length,
      root: !!document.getElementById('hq-pwlog-root'), stored: localStorage.getItem('hq-pwlog') }));
    await p.goto(base + '?demo&pwlog=new'); await p.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 });
    await p.waitForTimeout(1200); await p.evaluate(() => window.goTo('pwlog')); await p.waitForTimeout(900);
    const b = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rpwlog'), rows: document.querySelectorAll('#hq-pwlog-root [data-rpw-row]').length, stored: localStorage.getItem('hq-pwlog') }));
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
