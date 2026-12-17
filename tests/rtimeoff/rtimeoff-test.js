// The React Time off page (HeroHub_v104/src/timeoff), on the built app in demo mode. ?demo is Jordan (admin),
// ?demo=tech a field tech; becomeManager() switches the running demo to Casey (manager). Nothing reaches Supabase.
// The database rules the demo client mirrors are tested against the live schema by tests/timeoff/db-test.sql.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/rtimeoff/rtimeoff-test.js [case,...]   SHOTS=1 saves screenshots.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8874);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
const DESK = { width: 1440, height: 1000 }, PHONE = { width: 390, height: 844 };
function check(c, m) { if (!c) throw new Error(m); }
const sleep = (p, ms) => p.waitForTimeout(ms);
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
  const ctx = await browser.newContext({ viewport: opts.viewport || DESK, serviceWorkers: 'block' });
  const page = await ctx.newPage(), errors = [], requests = [];
  page.on('request', r => requests.push(r.url()));
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/new Time off page|React shell did not start|Hero HQ demo: blocked|time off did not load/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.HQDemo, null, { timeout: 15000 }).catch(() => {});
  await sleep(page, 2500);
  // Approvals with a coverage risk and over-balance requests ask first; say yes.
  await page.evaluate(() => {
    window.hqConfirm = async () => true;
    window.__snacks = [];
    const o = window.hhSnack; window.hhSnack = function (m) { window.__snacks.push(String(m)); return o && o.apply(this, arguments); };
  });
  if (opts.go !== false) { await page.evaluate(() => goTo('timeoff')); await sleep(page, 1200); }
  const done = async () => {
    await ctx.close();
    check(!requests.some(u => /supabase\.co/i.test(u)), 'requests went to Supabase');
    check(!errors.length, errors.join(' | '));
  };
  return { ctx, page, errors, done };
}
const snacks = p => p.evaluate(() => window.__snacks.join(' | '));
const shot = (p, name) => (process.env.SHOTS ? p.screenshot({ path: path.join(__dirname, 'shots', name + '.png'), fullPage: true }) : null);
const tab = (p, name) => p.locator('#hq-timeoff-root .rt-tabs .rh-pill', { hasText: name });
async function becomeManager(p) {
  const who = await p.evaluate(() => {
    const c = HQDemo.store.hub_staff.find(s => s.role === 'manager');
    Object.assign(HQDemo.me, c);
    Object.assign(window.authUser, { uid: c.user_id, username: c.display_name, role: 'manager', email: c.email });
    HQDemo.emit('hub_time_off_requests', 'UPDATE', {}, {});
    return c;
  });
  await sleep(p, 1200);
  return who;
}
// Open the request sheet and page two months ahead (clear of the 2-week notice). Returns the days shown.
async function openSheet(p) {
  await p.locator('[data-rt-new]').click(); await sleep(p, 500);
  const next = p.locator('[data-rt-sheet="rt-req"] .rt-nav[aria-label="Next month"]');
  await next.click(); await next.click(); await sleep(p, 300);
  return p.$$eval('[data-rt-sheet="rt-req"] .rt-grid [data-dk]', b => b.map(x => ({ dk: x.dataset.dk, off: !!x.getAttribute('aria-disabled') })));
}
const wd = dk => { const [y, m, d] = dk.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
const center = (p, dk) => p.$eval('[data-rt-sheet="rt-req"] [data-dk="' + dk + '"]', e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });

const CASES = {
  // The React page replaces the old one, which stays loaded but hidden; one card surface; tabs by role.
  async renders(browser, base) {
    const d = await open(browser, base + '?demo');
    const r = await d.page.evaluate(() => ({
      root: !!document.querySelector('#timeoff #hq-timeoff-root .rt'), legacy: document.getElementById('timeoff-app').offsetParent !== null,
      oldBtns: [...document.querySelectorAll('.timeoff-manager-shortcut, #to-request-btn')].filter(b => b.offsetParent).length,
      tabs: [...document.querySelectorAll('#hq-timeoff-root .rt-tabs .rh-pill')].map(b => b.textContent),
      cards: [...document.querySelectorAll('#hq-timeoff-root [data-rt-card]')].map(c => c.dataset.rtCard),
      surfaces: new Set([...document.querySelectorAll('#hq-timeoff-root .rh-card')].map(c => getComputedStyle(c).backgroundColor)).size,
      legacyStill: typeof window.whTimeOffStats === 'function' && window.whTimeOffStats().total > 0 }));
    await shot(d.page, 'admin-mine');
    check(r.root && !r.legacy && !r.oldBtns, 'page swap ' + JSON.stringify(r));
    check(r.tabs.join() === 'My requests,Team,Review5' || /^My requests,Team,Review\d+$/.test(r.tabs.join()), 'tabs ' + r.tabs.join());
    check(r.cards.join() === 'balance,mine', 'cards ' + r.cards.join());
    check(r.surfaces === 1, r.surfaces + ' card surfaces');
    check(r.legacyStill, 'the legacy time off data is gone (whTimeOffStats)');
    const t = await open(browser, base + '?demo=tech');
    const tt = await t.page.$$eval('#hq-timeoff-root .rt-tabs .rh-pill', b => b.map(x => x.textContent));
    check(tt.join() === 'My requests,Team', 'tech tabs ' + tt.join());
    await t.done();
    await d.done();
  },

  // A tech: weekends can't be picked; a drag Friday -> Monday picks 2 days; Submit sends a pending request with the
  // type and note, it shows as Pending, the balance holds the hours, and the legacy page has it too.
  async tech_request(browser, base) {
    const d = await open(browser, base + '?demo=tech'), p = d.page;
    const before = Number(await p.getAttribute('[data-rt-left]', 'data-rt-left'));
    const days = await openSheet(p);
    const weekend = days.filter(x => wd(x.dk) % 6 === 0);
    check(weekend.length >= 8 && weekend.every(x => x.off), 'weekends not all off');
    const fri = days.find(x => wd(x.dk) === 5 && !x.off && days.find(y => y.dk > x.dk && wd(y.dk) === 1 && !y.off));
    const sat = days.find(x => x.dk > fri.dk && wd(x.dk) === 6), sun = days.find(x => x.dk > fri.dk && wd(x.dk) === 0), mon = days.find(x => x.dk > fri.dk && wd(x.dk) === 1);
    const a = await center(p, fri.dk), b1 = await center(p, sat.dk), b2 = await center(p, sun.dk), c = await center(p, mon.dk);
    await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b1.x, b1.y); await p.mouse.move(b2.x, b2.y); await p.mouse.move(c.x, c.y); await p.mouse.up();
    await sleep(p, 200);
    const total = await p.textContent('[data-rt-total]');
    const picked = await p.$$eval('[data-rt-picked] li > span', s => s.map(x => x.textContent));
    check(/^2 days, 16 hrs$/.test(total) && picked.length === 2 && !picked.some(t => /Sat|Sun/.test(t)), 'drag picked ' + total + ' ' + picked.join());
    await p.locator('.rt-opt', { hasText: 'Appointment' }).click();
    await p.fill('[data-rt-note]', 'Dentist');
    await shot(p, 'tech-sheet');
    await p.click('[data-rt-submit]'); await sleep(p, 1500);
    const row = await p.evaluate(dk => HQDemo.store.hub_time_off_requests.find(r => (r.data.dates || []).includes(dk) && r.data.staff_id === authUser.uid), fri.dk);
    check(row && row.status === 'pending' && row.data.kind === 'appointment' && row.data.note === 'Dentist' && row.data.hours === 16, 'saved ' + JSON.stringify(row));
    check(/Request for 2 days sent/.test(await snacks(p)), 'snack ' + await snacks(p));
    check(!(await p.$('[data-rt-sheet="rt-req"]')), 'sheet still open');
    const after = Number(await p.getAttribute('[data-rt-left]', 'data-rt-left'));
    check(after === before - 16, 'hours left ' + before + ' -> ' + after);
    check(await p.locator('[data-rt-row="' + row.id + '"]', { hasText: 'Pending' }).count() === 1, 'row not listed as Pending');
    check(await p.evaluate(id => window.whTimeOffRequests().some(r => r.id === id), row.id), 'legacy page did not pick it up');
    await d.done();
  },

  // Cancel hides the request at once; Undo brings it back; letting it run out removes it.
  async cancel_undo(browser, base) {
    const d = await open(browser, base + '?demo=tech'), p = d.page;
    const id = await p.getAttribute('[data-rt-cancel]', 'data-rt-cancel');
    check(id, 'no cancellable request in the demo');
    await p.click('[data-rt-cancel="' + id + '"]'); await sleep(p, 500);
    check(!(await p.$('[data-rt-row="' + id + '"]')), 'row still showing after Cancel');
    await p.click('.m3-snack button'); await sleep(p, 500);
    check(await p.$('[data-rt-row="' + id + '"]'), 'Undo did not bring it back');
    await p.click('[data-rt-cancel="' + id + '"]'); await sleep(p, 7500);
    check(!(await p.evaluate(id => HQDemo.store.hub_time_off_requests.some(r => r.id === id), id)), 'request not removed after the Undo time');
    await d.done();
  },

  // An admin's own request is approved at once.
  async admin_own_approved(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await tab(p, 'My requests').click(); await sleep(p, 300);
    const days = await openSheet(p);
    const dk = days.find(x => !x.off).dk;
    await p.click('[data-rt-sheet="rt-req"] [data-dk="' + dk + '"]'); await sleep(p, 200);
    const warn = await p.textContent('.rt-warn');
    check(/approved as soon as you add it/.test(warn), 'admin note ' + warn);
    check(/Add Time Off/.test(await p.textContent('[data-rt-submit]')), 'submit label');
    await p.click('[data-rt-submit]'); await sleep(p, 1500);
    const row = await p.evaluate(dk => HQDemo.store.hub_time_off_requests.find(r => (r.data.dates || []).includes(dk) && r.data.staff_id === authUser.uid), dk);
    check(row && row.status === 'approved', 'row ' + JSON.stringify(row));
    check(/Time Off Approved, 1 day/.test(await snacks(p)), 'snack ' + await snacks(p));
    await d.done();
  },

  // A manager: Review lists techs' requests with Decline / Approve and their own as "Waiting on an admin". Approving
  // with a note saves it, the row leaves, and Undo puts it back to pending.
  async manager_review(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const casey = await becomeManager(p);
    await tab(p, 'Review').click(); await sleep(p, 800);
    const own = await p.$$eval('[data-rt-admin]', r => r.map(x => x.innerText));
    check(own.some(t => t.includes(casey.display_name) && /Waiting on an admin/.test(t)), 'own request: ' + own.join(' | '));
    const first = p.locator('[data-rt-req]').first(), id = await first.getAttribute('data-rt-req');
    const n0 = await p.locator('[data-rt-req]').count();
    if ((await first.getAttribute('class')).indexOf('is-open') < 0) await first.locator('.rt-row-btn').click();
    await sleep(p, 400);
    await first.locator('[data-rt-dnote]').fill('Enjoy it');
    await shot(p, 'manager-review');
    await first.locator('[data-rt-approve]').click(); await sleep(p, 1500);
    const row = await p.evaluate(id => HQDemo.store.hub_time_off_requests.find(r => r.id === id), id);
    check(row.status === 'approved' && row.data.managerNote === 'Enjoy it' && row.data.decidedBy === casey.display_name, 'saved ' + JSON.stringify(row));
    check(await p.locator('[data-rt-req]').count() === n0 - 1, 'row did not leave');
    check(/Approved .*request/.test(await snacks(p)), 'snack');
    await p.click('.m3-snack button'); await sleep(p, 1500);
    check(await p.evaluate(id => HQDemo.store.hub_time_off_requests.find(r => r.id === id).status, id) === 'pending', 'Undo did not put it back');
    await d.done();
  },

  // Mark out sick: saved approved as type sick, not PTO by default; it shows under Sick days and can be taken back.
  async sick_day(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await tab(p, 'Review').click(); await sleep(p, 600);
    await p.click('[data-rt-sick-open]'); await sleep(p, 500);
    const who = await p.evaluate(() => { const s = document.querySelector('[data-rt-sick-who]'); return s.options[1].value; });
    await p.selectOption('[data-rt-sick-who]', who);
    // pick a weekday this week or next
    const dk = await p.$eval('[data-rt-sheet="rt-sick"] [data-dk]:not([aria-disabled])', b => b.dataset.dk);
    await p.click('[data-rt-sheet="rt-sick"] [data-dk="' + dk + '"]');
    await p.click('[data-rt-sick-save]'); await sleep(p, 1500);
    const row = await p.evaluate(who => HQDemo.store.hub_time_off_requests.filter(r => r.data.type === 'sick' && r.data.staff_id === who).pop(), who);
    check(row && row.status === 'approved' && row.data.usePto === false && row.data.hours === 0, 'sick row ' + JSON.stringify(row));
    await p.locator('[data-rt-card="all"] .rh-pill', { hasText: 'Sick days' }).click(); await sleep(p, 400);
    check(await p.$('[data-rt-takeback="' + row.id + '"]'), 'sick day not listed');
    await p.click('[data-rt-takeback="' + row.id + '"]'); await sleep(p, 1200);
    check(await p.evaluate(id => HQDemo.store.hub_time_off_requests.find(r => r.id === id).status, row.id) === 'denied', 'not taken back');
    await d.done();
  },

  // Team: who's off this week, the month with names, and the next 60 days.
  async team(browser, base) {
    const d = await open(browser, base + '?demo=tech'), p = d.page;
    await tab(p, 'Team').click(); await sleep(p, 1500);
    const r = await p.evaluate(() => ({ cards: [...document.querySelectorAll('#hq-timeoff-root [data-rt-card]')].map(c => c.dataset.rtCard),
      days: document.querySelectorAll('.rt-tc[role="gridcell"]').length, names: document.querySelectorAll('.rt-tp').length, soon: document.querySelectorAll('[data-rt-soon]').length,
      pend: document.querySelectorAll('.rt-tp.is-pend').length }));
    await shot(p, 'tech-team');
    check(r.cards.join() === 'week,month,soon', 'cards ' + r.cards.join());
    check(r.days >= 28 && r.soon > 0, 'team ' + JSON.stringify(r));
    check(r.pend === 0, 'a tech sees pending requests');
    const next = p.locator('[data-rt-card="month"] .rt-nav[aria-label="Next month"]');
    const m0 = await p.textContent('#rt-team-month'); await next.click(); await sleep(p, 800);
    check(await p.textContent('#rt-team-month') !== m0, 'month did not change');
    check(await p.locator('[data-rt-card="month"] .rt-today').count() === 1, 'no Today button');
    await d.done();
  },

  // The old entry points open the new page: the + button / "Request time off", and the review link from a notification.
  async bridges(browser, base) {
    const d = await open(browser, base + '?demo', { go: false }), p = d.page;
    await p.evaluate(() => hqOpenTimeoffReview()); await sleep(p, 1200);
    check(await p.evaluate(() => document.getElementById('timeoff').style.display !== 'none'), 'review link did not open Time off');
    check(await p.getAttribute('#hq-timeoff-root .rt', 'data-rt-pane') === 'review', 'not on Review');
    await p.evaluate(() => hqOpenTimeoffRequest()); await sleep(p, 600);
    check(await p.$('[data-rt-sheet="rt-req"]'), 'request sheet did not open');
    check(await p.evaluate(() => document.getElementById('to-req-dlg').hidden), 'the old dialog opened');
    await p.keyboard.press('Escape'); await sleep(p, 400);
    check(!(await p.$('[data-rt-sheet="rt-req"]')), 'Esc did not close the sheet');
    await d.done();
  },

  // ?timeoff=old brings back the previous page on this device and keeps it; ?timeoff=new turns the React page on.
  async fallback(browser, base) {
    const d = await open(browser, base + '?demo&timeoff=old'), p = d.page;
    const r = await p.evaluate(() => ({ root: !!document.getElementById('hq-timeoff-root'), legacy: document.getElementById('timeoff-app').offsetParent !== null, saved: localStorage.getItem('hq-timeoff') }));
    check(!r.root && r.legacy && r.saved === 'old', 'old ' + JSON.stringify(r));
    // (Demo mode clears this device's storage on every load, so keeping the choice across visits can't be shown here.)
    await p.goto(base + '?demo&timeoff=new'); await sleep(p, 2500); await p.evaluate(() => goTo('timeoff')); await sleep(p, 800);
    check(await p.$('#hq-timeoff-root .rt'), 'timeoff=new did not bring it back');
    await d.done();
  },

  // Phone: nothing wider than the screen, the page's + button is the one way to start a request, the sheet is a sheet.
  async phone(browser, base) {
    for (const q of ['?demo=tech', '?demo']) {
      const d = await open(browser, base + q, { viewport: PHONE }), p = d.page;
      for (const t of ['My requests', 'Team', 'Review']) {
        if (!(await tab(p, t).count())) continue;
        await tab(p, t).click(); await sleep(p, 900);
        const wide = await p.evaluate(() => [...document.querySelectorAll('#hq-timeoff-root *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.className).slice(0, 4));
        check(!wide.length, q + ' ' + t + ' wider than the phone: ' + wide.join(' / '));
        await shot(p, 'phone-' + q.slice(1) + '-' + t.replace(' ', '-'));
      }
      check(!(await p.isVisible('[data-rt-new]')), 'header button showing on a phone');
      await tab(p, 'My requests').click(); await sleep(p, 400);
      await p.evaluate(() => hqOpenTimeoffRequest()); await sleep(p, 600);
      const box = await p.$eval('[data-rt-sheet="rt-req"]', e => { const r = e.getBoundingClientRect(); return { bottom: r.bottom, w: r.width }; });
      check(Math.abs(box.bottom - PHONE.height) < 2 && box.w === PHONE.width, 'not a bottom sheet ' + JSON.stringify(box));
      await d.done();
    }
  }
};

(async () => {
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  if (process.env.SHOTS) fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (want.length && !want.includes(name)) continue;
    try { await fn(browser, base); console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  console.log(fail ? fail + ' failed' : 'all passed');
  process.exit(fail ? 1 : 0);
})();
