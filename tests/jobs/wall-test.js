// The Jobs page's clipboard wall (HeroHub_v104/src/jobs/wall), on the built app in demo mode with stand-in ServiceMinder
// answers and a stand-in hub_job_checks table (nothing reaches a server). Every name here is made up.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/jobs/wall-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist'), PORT = +(process.env.PORT || 8879);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', map: 'application/json' };
const check = (c, m) => { if (!c) throw new Error(m); };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (!/\.[^/]*$/.test(p)) p = '/index.html';
  const f = path.join(DIST, p); if (!f.startsWith(DIST) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
// o.jobs: 'some' (default), 'busy' or 'none'. o.table: 'ok' (default), 'missing' or 'fails' (saves are refused).
// o.view: 'all' or 'mine'. The clock is pinned to 2:10 PM Eastern on Monday 2027-03-15.
async function open(browser, o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 1440, height: 900 }, deviceScaleFactor: +(process.env.DPR || 1), serviceWorkers: 'block', timezoneId: 'America/New_York', colorScheme: o.dark ? 'dark' : 'light', reducedMotion: o.motion ? 'no-preference' : 'reduce' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/clipboard wall did not draw|did not load|did not start|Minified React error/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => { const real = Date.now.bind(Date), off = Date.UTC(2027, 2, 15, 18, 10) - real(); Date.now = () => real() + off; });
  // The demo swaps in its own storage first thing, so the saved choices go in right after that.
  await page.route('**/js/demo/demo-boot.js*', async r => { const f = await r.fetch(); r.fulfill({ response: f, body: await f.text() + ';(' + (s => Object.keys(s).forEach(k => localStorage.setItem(k, s[k]))) + ')(' + JSON.stringify(o.store || {}) + ');' }); });
  await page.goto('http://127.0.0.1:' + PORT + '/?demo' + (o.query || ''));
  await page.waitForFunction(() => window.hqShell && window.hqShell.jobs && window.hqSm && window.HubDB && window.HubDB.client, null, { timeout: 15000 });
  await page.evaluate(o => {
    const c = window.HubDB.client, rpc = c.rpc.bind(c), from = c.from.bind(c);
    const tr = n => ({ kind: 'truck', truck: 'Truck ' + n, name: 'COMBO TRUCK ' + n, linked: true }), man = n => ({ kind: 'person', name: n, user_id: n, linked: true });
    const at = (h, m) => new Date(Date.UTC(2027, 2, 15, h + 4, m || 0)).toISOString();
    let id = 1000;
    const job = (h, m, dur, status, name, city, line, price, agents, more) => Object.assign({ id: ++id, start: at(h, m), dur, status, service: '*Residential Appointment', total: price, lines: [{ name: line, price }], cust: { name, city, street: '1 Main St', zip: '27701', phone: '(919) 555-0101' }, agents, look: [], acct: 'durham', int_notes: [] }, more);
    const A = [tr(1), man('TARIQ ZZ'), man('WES ZZ')], B = [tr(3), man('ABEL ZZ')];
    let jobs = [
      job(8, 0, 120, 3, 'Ellen Brandt', 'Chapel Hill', 'Window Exterior Only', 345, A), job(10, 30, 90, 1, 'Paul Okafor', 'Pittsboro', 'House Washing', 430, A, { int_notes: ['Two skylights over the kitchen need the pole.'] }),
      job(14, 0, 90, 1, 'Dana Whitfield', 'Pittsboro', 'Gutter Leaf Removal', 180, A, { lines: [{ name: 'Gutter Leaf Removal', price: 150, desc: 'Back **left** corner first\nLadder only' }, { name: 'Gutter Guard Brush-off', price: 60 }, { name: 'Discount', price: -30 }], cust_notes: 'Gate code **4412**\nDog in the yard until noon, so ring the bell before anyone goes around back.', acct: 'cary' }),
      job(9, 0, 60, 3, 'Greg Lindqvist', 'Durham', 'Window Cleaning Interior & Exterior', 500, B), job(12, 0, 60, 4, 'Canceled Carl', 'Durham', 'House Washing', 900, B),
      job(15, 0, 60, 1, 'Priya Raman', 'Durham', 'Pressure Washing', 250, [tr(3)], { look: ['no_person'] }),
      job(10, 0, 30, 1, 'Carl Yancey', 'Creedmoor', 'x', 0, [{ kind: 'truck', name: 'QUOTES', truck: null, linked: false }], { lines: [], service: '*Residential Onsite Estimate', look: ['no_person', 'unlinked'] }),
      job(11, 0, 60, 1, 'Nora Loose', 'Apex', 'House Washing', 300, [], { look: ['no_person', 'no_truck'] })
    ];
    if (o.jobs === 'none') jobs = [];
    if (o.jobs === 'busy') { jobs = []; for (let t = 1; t <= 5; t++) for (let k = 0; k < (t === 2 ? 9 : 6); k++) jobs.push(job(8 + k, 0, 55, k < 2 ? 3 : 1, 'Customer ' + t + String.fromCharCode(65 + k), 'Hillsborough', k % 2 ? 'Gutter Leaf Removal' : 'Window Cleaning Interior & Exterior', 200 + k, [tr(t), man('PERSON' + t + ' ZZ')])); jobs.push(job(9, 0, 30, 1, 'Quote Quinn', 'Garner', 'x', 0, [{ kind: 'truck', name: 'QUOTES' }], { lines: [], service: '*Residential Onsite Estimate' })); }
    window.__rows = {}; window.__log = []; window.__day = [];
    c.rpc = (n, a) => n === 'hub_sm_me' ? Promise.resolve({ data: { can: true, view: o.view || 'all', owner: false, admin: false, linked: true, truck: 'Truck 1', last_ok: new Date(Date.now()).toISOString() }, error: null })
      : n === 'hub_sm_jobs' ? (window.__day.push(a.p_from), Promise.resolve({ data: jobs.filter(j => { const d = j.start.slice(0, 10); return d >= a.p_from && d <= a.p_to; }), error: null })) : rpc(n, a);
    c.from = t => {
      if (t !== 'hub_job_checks') return from(t);
      const no = { data: null, error: { message: o.table === 'missing' ? 'relation "hub_job_checks" does not exist' : 'no signal' } };
      return {
        select: () => ({ in: (k, ids) => Promise.resolve(o.table === 'missing' ? no : { data: ids.filter(i => window.__rows[i]).map(i => ({ job_id: +i })), error: null }) }),
        upsert: r => { window.__log.push('+' + r.job_id); if (o.table === 'fails') return Promise.resolve(no); window.__rows[r.job_id] = 1; return Promise.resolve({ error: null }); },
        delete: () => ({ eq: (k, i) => { window.__log.push('-' + i); delete window.__rows[i]; return Promise.resolve({ error: null }); } })
      };
    };
    window.goTo('smjobs');
  }, { jobs: o.jobs, table: o.table, view: o.view });
  await page.evaluate(() => window.hqSm.refresh()); await page.waitForTimeout(o.motion ? 1600 : 700);
  return { page, errors, async done() { check(!errors.length, errors.join(' | ')); await ctx.close(); } };
}
const shot = (p, n) => { fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true }); return p.screenshot({ path: path.join(__dirname, 'shots', n + '.png') }); };
const n = (p, s) => p.locator(s).count(), txt = (p, s) => p.locator(s).first().textContent(), sum = p => txt(p, '[data-sj-done]');
const T1 = '[data-jw="truck:Truck 1"]', CASES = {
  async wall(b) {
    const { page: p, done } = await open(b, { motion: true }); await shot(p, 'wall');
    check((await p.locator('[data-jw]').evaluateAll(e => e.map(x => x.dataset.jw))).join() === 'truck:Truck 1,truck:Truck 3,est:Estimates,none:No truck yet', 'one clipboard per truck, then estimates, then jobs with no truck');
    const t = await txt(p, T1); check(/1 of 3 done/.test(t) && /Tariq and Wes/.test(t) && /Windows out, Chapel Hill/.test(t) && /Gutters \+ 1, Pittsboro/.test(t), 'crew, work and count: ' + t);
    check(await txt(p, T1 + ' .is-now .jw-nm') === 'Dana Whitfield', 'the 2 PM stop is the highlighted one at 2:10 PM');
    const t3 = await txt(p, '[data-jw="truck:Truck 3"]'); check(!/Canceled Carl/.test(t3) && /No tech\./.test(t3) && /1 of 2 done/.test(t3), 'canceled hidden, a job with no tech stays on its truck and says so: ' + t3);
    check(await sum(p) === '2 of 7 stops done', 'summary: ' + await sum(p)); await done();
  },
  async take_down_and_check(b) {
    const { page: p, done } = await open(b, { motion: true });
    await p.click(T1); await p.waitForTimeout(700); await shot(p, 'down');
    check(await p.evaluate(() => document.querySelector('.jw-dlg').open && document.activeElement.className === 'jw-hang'), 'a dialog with the keyboard in it');
    check(await p.isDisabled('.jw-dlg [data-jw-stop="1001"] .jw-tick'), 'a stop ServiceMinder finished cannot be unchecked');
    await p.click('.jw-dlg [data-jw-stop="1002"] .jw-tick'); await p.waitForTimeout(250);
    check(await sum(p) === '3 of 7 stops done' && (await p.evaluate(() => window.__log.join())) === '+1002', 'checked and saved');
    await p.click('.jw-dlg [data-jw-stop="1003"] .jw-go'); await p.waitForTimeout(150); await shot(p, 'turn'); await p.waitForTimeout(550); await shot(p, 'order');
    const o = await txt(p, '.jw-sheet.is-order'); check(/Dana Whitfield/.test(o) && /2:00 PM, 1 hr 30 min, Cary/.test(o) && /\$180\.00/.test(o) && /Gate code 4412/.test(o) && !/\*\*/.test(o), 'work order: ' + o);
    await p.click('.jw-dlg .is-main'); await p.waitForTimeout(900);
    check(await n(p, '.jw-dlg .jw-sheet') === 1 && /3 of 3 done/.test(await txt(p, '.jw-dlg .jw-hd')), 'Mark done turns back to the list');
    await p.click('.jw-dlg [data-jw-stop="1003"] .jw-tick'); await p.waitForTimeout(250); check(await sum(p) === '3 of 7 stops done', 'unchecked again');
    await p.click('.jw-dlg [data-jw-stop="1002"] .jw-go'); await p.waitForTimeout(600); await shot(p, 'order-note');
    await p.keyboard.press('Escape'); await p.waitForTimeout(600); check(await n(p, '.jw-dlg .jw-list') === 1, 'Escape turns back to the list');
    await p.evaluate(() => window.hqSm.refresh()); await p.waitForTimeout(400); check(await p.evaluate(() => document.querySelector('.jw-dlg').matches(':modal')), 'a refresh leaves the clipboard down');
    await p.keyboard.press('Escape'); await p.waitForTimeout(700);
    check(await n(p, '.jw-dlg') === 0 && await p.evaluate(() => document.activeElement.dataset.jw) === 'truck:Truck 1' && await p.locator(T1).isVisible(), 'hung back up, focus on its clipboard');
    await p.click(T1); await p.waitForTimeout(600); await p.mouse.click(60, 400); await p.waitForTimeout(700); check(await n(p, '.jw-dlg') === 0, 'a click on the wall hangs it up'); await done();
  },
  async no_table_yet(b) {
    const { page: p, done } = await open(b, { table: 'missing' }); check(await sum(p) === '2 of 7 stops done', 'ServiceMinder checks still show');
    await p.click(T1); await p.waitForTimeout(300); check(await p.isDisabled('.jw-dlg [data-jw-stop="1002"] .jw-tick'), 'boxes are locked'); await done();
  },
  async save_fails(b) {
    const { page: p, done } = await open(b, { table: 'fails' }); await p.click(T1); await p.waitForTimeout(300); await p.click('.jw-dlg [data-jw-stop="1002"] .jw-tick'); await p.waitForTimeout(300);
    check(await sum(p) === '2 of 7 stops done' && /didn’t save/.test(await txt(p, '.jw-err')), 'put back, and says so'); await done();
  },
  async busy_and_long(b) {
    const { page: p, done } = await open(b, { jobs: 'busy' }); await shot(p, 'busy');
    check(await n(p, '[data-jw]') === 6 && /and 4 more/.test(await txt(p, '[data-jw="truck:Truck 2"]')), 'nine stops: five and the rest counted');
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    await p.click('[data-jw="truck:Truck 2"]'); await p.waitForTimeout(300); check(await n(p, '.jw-dlg [data-jw-stop]') === 9, 'all nine once it is down'); await shot(p, 'busy-down'); await done();
  },
  async empty_and_future(b) {
    const { page: p, done } = await open(b); await p.click('#smjobs-root [data-sj-nav="1"]'); await p.waitForTimeout(600); await shot(p, 'empty');
    check(/Nothing bookedfor Tuesday/.test(await txt(p, '.jw')), 'one empty clipboard'); await done();
  },
  async sizes(b) {
    for (const [w, h] of [[920, 1100], [1180, 820], [1920, 1000]]) { const { page: p, done } = await open(b, { viewport: { width: w, height: h }, dark: w === 1920 }); await shot(p, 'w' + w); check(await n(p, '[data-jw]') === 4 && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits at ' + w); await done(); }
  },
  async who_sees_it(b) {
    let s = await open(b, { viewport: { width: 390, height: 844 } }); check(await n(s.page, '.jw') === 0 && await n(s.page, '.smj-grp') > 0, 'a manager on a phone keeps the list'); await shot(s.page, 'phone'); await s.done();
    s = await open(b, { view: 'mine' }); check(await n(s.page, '.jw') === 0 && await n(s.page, '[data-sj-day]') === 15, 'a tech keeps their own page'); await s.done();
  },
  async view_choice(b) {
    let s = await open(b, { store: { 'hh-smjobs-view': 'day' } }); check(await n(s.page, '.jw') === 1, 'someone who had Day picked is shown the wall once');
    await s.page.click('#smjobs-root [data-sj-view="day"]'); await s.page.waitForTimeout(300); check(await n(s.page, '.jw') === 0 && await s.page.evaluate(() => localStorage.getItem('hh-smjobs-view')) === 'day', 'Day is one click away and remembered'); await s.done();
    s = await open(b, { store: { 'hh-smjobs-view': 'day', 'hq-jobs-wall-seen': '1' } }); check(await n(s.page, '.jw') === 0, 'their pick stands after that'); await s.done();
    s = await open(b, { query: '&jobs=old' }); check(await n(s.page, '.jw') === 0 && await n(s.page, '[data-sj-view="wall"]') === 0 && await n(s.page, '.smj-tg-in') === 1, '?jobs=old has no wall'); await s.done();
  }
};
(async () => {
  const want = (process.argv[2] || '').split(',').filter(Boolean); await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await chromium.launch(); let failed = 0;
  for (const name of Object.keys(CASES)) { if (want.length && !want.includes(name)) continue; try { await CASES[name](browser); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); } }
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})();
