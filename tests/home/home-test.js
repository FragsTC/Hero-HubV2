// The React Home (HeroHub_v104/src/home), on the built app in demo mode. Step 2 of the React move.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/home/home-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8872);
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
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.reduce ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Hero HQ: the new Home did not load|React shell did not start|Hero HQ demo: blocked/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.home, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(opts.wait || 3000);
  return { ctx, page, errors, close: () => ctx.close() };
}
const cards = page => page.evaluate(() => [...document.querySelectorAll('#hq-home-root [data-rh-card]')].filter(c => c.offsetParent !== null).map(c => c.getAttribute('data-rh-card')));
const rowsIn = (page, card) => page.locator('[data-rh-card="' + card + '"] [data-rh-row]').count();
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') });

const CASES = {
  // A manager gets the five cards, the legacy cards underneath are hidden, and nothing breaks.
  async manager_cards(browser, base) {
    const d = await open(browser, base + '?demo');
    const got = await cards(d.page);
    const legacy = await d.page.evaluate(() => [...document.querySelectorAll('#employee-dashboard > :not(#hq-home-root)')].filter(e => e.offsetParent !== null).length);
    await shot(d.page, 'manager');
    await d.close();
    check(got.join() === 'needs,ups,checks,sched,weather', 'cards: ' + got.join());
    check(legacy === 0, legacy + ' legacy cards still showing');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech gets My Day first, no manager buttons, and only their own checks.
  async tech_cards(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const got = await cards(d.page);
    const myday = await d.page.locator('[data-rh-card="myday"]').innerText();
    await d.page.locator('[data-rh-card="checks"] [data-rh-row] .rh-row-top').first().click();
    await d.page.waitForTimeout(600);
    const acts = await d.page.locator('[data-rh-card="checks"] .rh-acts').innerText();
    await shot(d.page, 'tech');
    await d.close();
    check(got[0] === 'myday' && got.indexOf('needs') > 0, 'cards: ' + got.join());
    check(/End my day|Start my day|Start again/.test(myday), 'My Day has no button: ' + myday);
    check(!/Mark received/.test(acts) && /Open check/.test(acts), 'tech check actions: ' + acts);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Open a waiting upsell in place, approve it: it leaves the list and the count drops by one.
  async approve_upsell(browser, base) {
    const d = await open(browser, base + '?demo');
    const count = () => d.page.locator('[data-rh-card="ups"] .rh-count').innerText().then(Number).catch(() => 0);
    const before = await count();
    const first = d.page.locator('[data-rh-card="ups"] [data-rh-row]').first(), id = await first.getAttribute('data-rh-row');
    await first.locator('.rh-row-top').click();
    await d.page.waitForTimeout(500);
    await first.getByRole('button', { name: /^Approve/ }).click();
    await d.page.waitForTimeout(1500);
    const after = await count(), still = await d.page.locator('[data-rh-card="ups"] [data-rh-row="' + id + '"]').count();
    await d.close();
    check(before > 0 && after === before - 1, 'count ' + before + ' -> ' + after);
    check(still === 0, 'the approved upsell is still listed');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Mark a check received from Home: it leaves the card and the total drops.
  async receive_check(browser, base) {
    const d = await open(browser, base + '?demo');
    const dots = () => d.page.locator('[data-rh-card="checks"] .rh-checkdot').count();
    const before = await dots();
    const first = d.page.locator('[data-rh-card="checks"] [data-rh-row]').first();
    await first.locator('.rh-row-top').click();
    await d.page.waitForTimeout(500);
    await first.getByRole('button', { name: 'Mark received' }).click();
    await d.page.waitForTimeout(1500);
    const after = await dots();
    await d.close();
    check(before > 1 && after === before - 1, 'checks out ' + before + ' -> ' + after);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Everyone / Mine narrows the list and is remembered; picking a day moves the highlight and changes the agenda.
  async pills_and_days(browser, base) {
    const d = await open(browser, base + '?demo');
    const n = () => d.page.locator('[data-rh-card="needs"] .rh-count').innerText().then(Number);
    const all = await n();
    await d.page.locator('[data-rh-card="needs"] .rh-pill', { hasText: 'Mine' }).click();
    await d.page.waitForTimeout(700);
    const mine = await n(), saved = await d.page.evaluate(() => localStorage.getItem('hq-prio-who'));
    const days = d.page.locator('[data-rh-card="sched"] .rh-day');
    const was = await d.page.locator('[data-rh-card="sched"] .rh-day.is-on b').innerText();
    await days.nth(4).click();
    await d.page.waitForTimeout(700);
    const now = await d.page.locator('[data-rh-card="sched"] .rh-day.is-on b').innerText(), bg = await d.page.locator('[data-rh-card="sched"] .rh-day-bg').count();
    await d.close();
    check(mine < all && saved === 'me', 'needs ' + all + ' -> ' + mine + ', saved ' + saved);
    check(bg === 1 && (now !== was || (await days.count()) === 5), 'day highlight ' + was + ' -> ' + now + ', ' + bg + ' highlights');
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?home=old shows the previous Home on this device; the switch brings the new one back without a reload.
  async previous_home(browser, base) {
    const d = await open(browser, base + '?demo&home=old');
    const off = await d.page.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rhome'), mode: window.hqShell.home.mode(), root: !!document.getElementById('hq-home-root'),
      legacy: [...document.querySelectorAll('#employee-dashboard > *')].filter(e => e.offsetParent !== null).length }));
    await d.page.evaluate(() => window.hqShell.home.set('new'));
    await d.page.waitForTimeout(2500);
    const on = await cards(d.page);
    await d.close();
    check(!off.cls && off.mode === 'old' && !off.root && off.legacy > 0, 'old mode ' + JSON.stringify(off));
    check(on.length >= 5, 'new Home did not come back: ' + on.join());
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A phone-width screen: one column, nothing wider than the screen. With "reduce motion" numbers land at once.
  async phone_reduced_motion(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, reduce: true, wait: 1200 });
    const r = await d.page.evaluate(() => ({ over: document.documentElement.scrollWidth - window.innerWidth,
      wide: [...document.querySelectorAll('#hq-home-root .rh-card')].filter(c => c.getBoundingClientRect().right > window.innerWidth + 1).length,
      big: (document.querySelector('[data-rh-card="checks"] .rh-big') || {}).textContent, n: document.querySelectorAll('#hq-home-root .rh-card').length }));
    await d.page.screenshot({ path: path.join(__dirname, 'shots', 'phone.png'), fullPage: true });
    await d.close();
    check(r.n >= 5 && r.over <= 0 && r.wide === 0, 'layout ' + JSON.stringify(r));
    check(/^\$[1-9]/.test(r.big || ''), 'the total is still counting with reduce motion on: ' + r.big);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // No signal: an End My Day saved with the phone offline sits in the outbox. Home reads the pump log through
  // HubDB.getMap, which includes saves still waiting, so My Day says "Day ended" before anything reaches the server.
  async myday_reads_outbox(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    const before = await d.page.locator('[data-rh-card="myday"]').innerText();
    await d.ctx.setOffline(true);
    const queued = await d.page.evaluate(async () => {
      const u = window.authUser, t = new Date(), ymd = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
      const n0 = window.HQOutbox.count();
      await window.HubDB.put('hub_pw_logs', 'queued-end-' + Date.now(), { type: 'End', staff_id: u.uid, employee: u.username, date: ymd, ts: Date.now(), truck: 'Truck 1' });
      return window.HQOutbox.count() - n0;
    });
    await d.page.waitForTimeout(2500);
    const after = await d.page.locator('[data-rh-card="myday"]').innerText();
    await d.close();
    check(/On the clock/.test(before), 'the demo tech should start on the clock: ' + before);
    check(queued === 1, 'the save was not queued (' + queued + ')');
    check(/Day ended/.test(after), 'the queued End did not show: ' + after);
  },
  // Week Pulse only exists once the server says this person's Jobs access covers the whole company. The demo has no
  // ServiceMinder access, so the two calls are acted out here. Booked leaves out canceled jobs and estimate visits.
  async week_pulse(browser, base) {
    const d = await open(browser, base + '?demo');
    const hidden = (await cards(d.page)).indexOf('pulse') < 0;
    await d.page.evaluate(() => {
      const c = window.HubDB.client, real = c.rpc.bind(c), n = new Date(); n.setHours(15, 0, 0, 0);
      const dow = n.getDay(); if (dow === 0) n.setDate(n.getDate() + 1); if (dow === 6) n.setDate(n.getDate() + 2);
      const job = (id, total, status, agent) => ({ id, start: n.toISOString(), status, service: 'Window cleaning', total, cust: { city: 'Durham' }, agents: [agent] });
      const truck = { kind: 'truck', truck: 'Truck 1' };
      const jobs = [job('a', 1000, 3, truck), job('b', 500, 1, truck), job('c', 900, 4, truck), job('d', 700, 1, { kind: 'calendar', name: 'QUOTES' })];
      c.rpc = (name, args) => name === 'hub_sm_me' ? Promise.resolve({ data: { can: true, view: 'all' }, error: null })
        : name === 'hub_sm_jobs' ? Promise.resolve({ data: jobs, error: null }) : real(name, args);
      window.hqShell.refreshHome();
    });
    await d.page.waitForTimeout(3500);
    const card = d.page.locator('[data-rh-card="pulse"]');
    const booked = await card.locator('.rh-big').innerText();
    await card.locator('.rh-pill', { hasText: 'Done' }).click();
    await d.page.waitForTimeout(2500);
    const done = await card.locator('.rh-big').innerText();
    const kept = await d.page.evaluate(() => Object.keys(localStorage).filter(k => /week-jobs/.test(k)).length);
    await shot(d.page, 'pulse');
    await d.close();
    check(hidden, 'Week Pulse showed before the server said yes');
    check(booked === '$1,500' && done === '$1,000', 'booked ' + booked + ', done ' + done);
    check(kept === 0, 'job totals were stored on the device');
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
