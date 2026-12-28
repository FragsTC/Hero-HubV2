// The Jobs page's Day view on the React grid (HeroHub_v104/src/jobs), on the built app in demo mode with stand-in
// ServiceMinder answers (hub_sm_me / hub_sm_jobs are faked in the page; nothing reaches a server).
// Run:  (cd HeroHub_v104 && npm run build) && node tests/jobs/jobs-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8877);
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
// Opens Jobs as someone with the all-trucks view and four jobs today (the page's own Eastern "today").
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', timezoneId: 'America/New_York', reducedMotion: opts.reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/new Jobs day grid did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.jobs && window.hqSm && window.HubDB && window.HubDB.client, null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => {
    const c = window.HubDB.client, real = c.rpc.bind(c);
    const at = (h, m) => { const d = new Date(); d.setHours(h, m || 0, 0, 0); return d.toISOString(); };
    const job = (id, h, dur, total, status, agent, name, city) => ({ id, start: at(h), dur, status, service: 'Window cleaning', total, lines: [], cust: { name, city, street: '1 Main St', zip: '27701' }, agents: [agent] });
    const t1 = { kind: 'truck', truck: 'Truck 1', name: 'Truck 1' }, t2 = { kind: 'truck', truck: 'Truck 2', name: 'Truck 2' };
    const rich = { lines: [{ name: 'Windows, outside', price: 600, desc: 'All **first floor** panes\nSkip the sunroom' }, { name: 'Gutters', price: 350, notes: 'Bring the tall ladder' }],
      cust_notes: 'Gate code **4412**', int_notes: ['Pays by check'], cust: { name: 'Cole HOA', city: 'Chapel Hill', street: '9 Oak Ln', zip: '27514', phone: '(919) 555-0101' } };
    window.__jobs = [job('j1', 8, 120, 480, 3, t1, 'Avery Home', 'Durham'), job('j2', 11, 90, 320, 1, t1, 'Baker Dental', 'Cary'), Object.assign(job('j3', 9, 180, 950, 1, t2, 'Cole HOA', 'Chapel Hill'), rich, { acct: 'cary' }), job('j4', 13, 60, 200, 4, t2, 'Dunn Residence', 'Raleigh')];
    c.rpc = (name, args) => name === 'hub_sm_me' ? Promise.resolve({ data: { can: true, view: 'all', owner: false, admin: true, linked: true, last_ok: new Date().toISOString() }, error: null })
      : name === 'hub_sm_jobs' ? Promise.resolve({ data: window.__jobs, error: null }) : real(name, args);
    try { localStorage.setItem('hh-smjobs-view', 'day'); } catch (e) {}
    window.goTo('smjobs');
  });
  await page.evaluate(() => window.hqSm.refresh());
  if (!opts.old) await page.click('#smjobs-root [data-sj-view="day"]').catch(() => {});
  await page.waitForSelector(opts.old ? '#smjobs-root .smj-tg-in' : '#smjobs-root .rh-sv-col', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(600);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => { fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true }); return page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') }); };
const count = (page, sel) => page.evaluate(s => document.querySelectorAll(s).length, sel);
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : ''; }, sel);

const CASES = {
  // Day view: one column per truck on the shared grid, with the legacy bar still above it.
  async day(browser, base) {
    const d = await open(browser, base + '?demo');
    check(await count(d.page, '#smjobs-root .sj .rh-sv-col') === 2 && await count(d.page, '#smjobs-root .smj-tg-in') === 0, 'two truck columns on the React grid, no legacy grid');
    check(await count(d.page, '#smjobs-root .smj-bar') === 1 && await count(d.page, '#smjobs-root .rh-sv-bar') === 0, 'the page keeps its own bar; the grid adds none');
    const heads = await d.page.evaluate(() => [...document.querySelectorAll('#smjobs-root .rh-sv-head')].map(h => h.textContent));
    check(/Truck 1/.test(heads[0]) && /2 jobs, \$800\.00/.test(heads[0]) && /Truck 2/.test(heads[1]) && /1 job, \$950\.00/.test(heads[1]), 'column heads carry the truck, its jobs and its booked total: ' + heads.join(' | '));
    check(await count(d.page, '#smjobs-root [data-rh-ev]') === 3, 'three jobs show (the canceled one is hidden until asked for)');
    check(/\$480\.00/.test(await text(d.page, '#smjobs-root [data-rh-ev="j1"]')) && await count(d.page, '#smjobs-root [data-rh-ev="j1"].is-done') === 1, 'a finished job steps back and still shows its total');
    await shot(d.page, 'day');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // A job opens the same job sheet as before.
  async opens_sheet(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('#smjobs-root [data-rh-ev="j3"]');
    await d.page.waitForFunction(() => /Cole HOA/.test(document.body.innerText) && !!document.querySelector('.smj-sheet, .sa-dialog:not([hidden]), [role="dialog"]'), null, { timeout: 4000 });
    check(await count(d.page, '#smjobs-root .rh-sv-pop') === 0, 'no second pop-out from the grid');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // The React sheet carries the whole job: lines with **bold** kept, notes, chips, crew, Map and Call. Escape closes it.
  async sheet_content(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('#smjobs-root [data-rh-ev="j3"]');
    await d.page.waitForSelector('.sjs-layer [data-sjs-job="j3"]', { timeout: 4000 });
    check(await count(d.page, '.smj-sheet, .hh-sheet') === 0, 'no legacy sheet');
    const t = await text(d.page, '.sjs-layer .rc-sheet');
    check(/Cole HOA/.test(t) && /9 Oak Ln, Chapel Hill/.test(t) && /Windows, outside/.test(t) && /\$600\.00/.test(t) && /Total\$950\.00/.test(t), 'name, address, lines and total: ' + t.slice(0, 200));
    check(await text(d.page, '.sjs-layer .sjs-ld strong') === 'first floor' && !/\*\*/.test(t), 'bold kept, no stray stars');
    check(/Bring the tall ladder/.test(t) && /Gate code 4412/.test(t) && /Pays by check/.test(t), 'line note, customer and internal notes');
    check(/Cary/.test(await text(d.page, '.sjs-layer .sjs-chips')) && /On the job: Truck 2/.test(t), 'Cary chip and crew');
    check(await d.page.getAttribute('.sjs-layer [data-sjs="call"]', 'href') === 'tel:9195550101' && /maps\.google\.com/.test(await d.page.getAttribute('.sjs-layer [data-sjs="map"]', 'href')), 'Call and Map links');
    check(await d.page.waitForFunction(() => document.activeElement && !!document.activeElement.closest('.rc-sheet'), null, { timeout: 2000 }).then(() => true, () => false), 'focus moved into the sheet');
    await d.page.waitForTimeout(700); await shot(d.page, 'sheet');
    await d.page.keyboard.press('Escape');
    await d.page.waitForSelector('.sjs-layer', { state: 'detached', timeout: 4000 });
    // Opening another job after closing works (the legacy side forgot the closed sheet).
    await d.page.click('#smjobs-root [data-rh-ev="j1"]');
    await d.page.waitForSelector('.sjs-layer [data-sjs-job="j1"]', { timeout: 4000 });
    check(/Done/.test(await text(d.page, '.sjs-layer .sjs-chips')), 'done chip on a finished job');
    await d.page.click('.sjs-layer .rc-scrim');
    await d.page.waitForSelector('.sjs-layer', { state: 'detached', timeout: 4000 });
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // A Week row opens the React sheet too, and a new range closes it.
  async week_sheet(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('#smjobs-root [data-sj-view="week"]');
    await d.page.waitForSelector('#smjobs-root [data-sj-open="j2"]', { timeout: 4000 });
    await d.page.click('#smjobs-root [data-sj-open="j2"]');
    await d.page.waitForSelector('.sjs-layer [data-sjs-job="j2"]', { timeout: 4000 });
    check(/Baker Dental/.test(await text(d.page, '.sjs-layer .rc-sheet')), 'Week row job in the React sheet');
    await d.page.evaluate(() => { const b = document.querySelector('#smjobs-root [data-sj-nav="1"]'); if (b) b.click(); });
    await d.page.waitForSelector('.sjs-layer', { state: 'detached', timeout: 4000 });
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Reduced motion: the sheet still opens and closes.
  async reduced_motion(browser, base) {
    const d = await open(browser, base + '?demo', { reduced: true });
    await d.page.click('#smjobs-root [data-rh-ev="j3"]');
    await d.page.waitForSelector('.sjs-layer [data-sjs-job="j3"]', { timeout: 4000 });
    await d.page.click('.sjs-layer .rc-sheet-foot .rh-btn.is-ghost:not(a)');
    await d.page.waitForSelector('.sjs-layer', { state: 'detached', timeout: 4000 });
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Show Canceled brings the canceled job in, struck through; the grid follows the page's redraw.
  async canceled(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('#smjobs-root [data-sj="cancel"]');
    await d.page.waitForSelector('#smjobs-root [data-rh-ev="j4"].is-cancel', { timeout: 4000 });
    check(await count(d.page, '#smjobs-root [data-rh-ev]') === 4, 'four jobs with canceled shown');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Week and Month stay the page's own tables, and coming back to Day brings the grid back.
  async other_views(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('#smjobs-root [data-sj-view="week"]');
    await d.page.waitForSelector('#smjobs-root .smj-wk-in', { timeout: 4000 });
    check(await count(d.page, '#smjobs-root .rh-sv-col') === 0, 'no day grid in Week');
    await d.page.click('#smjobs-root [data-sj-view="day"]');
    await d.page.waitForSelector('#smjobs-root .sj .rh-sv-col', { timeout: 4000 });
    check(await count(d.page, '#smjobs-root [data-rh-ev]') === 3, 'the day grid is back with its jobs');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // ?jobs=old gives the day back to the legacy grid.
  async old_switch(browser, base) {
    const d = await open(browser, base + '?demo&jobs=old', { old: true });
    check(await count(d.page, '#smjobs-root .smj-tg-in') === 1 && await count(d.page, '#smjobs-root .rh-sv-col') === 0, 'legacy day grid, no React grid');
    await d.page.click('#smjobs-root [data-sj-open="j3"]');
    await d.page.waitForFunction(() => /Cole HOA/.test(document.body.innerText) && !!document.querySelector('[role="dialog"]'), null, { timeout: 4000 });
    check(await count(d.page, '.sjs-layer') === 0, 'old switch keeps the legacy job sheet');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  }
};

(async () => {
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
