// Regression checks for the follow-up QA pass (8.76.74): weather manual retry, Team Directory "working today",
// the tech demo's notifications, the Shop TV win and champion cards, Title Case labels, Edit home / Edit dashboard,
// time off filed for someone else, the labor rate of 0, desktop Sign out, and hhSheet's Cancel during a hung save.
// All in demo mode against the demo store; nothing reaches Supabase.
// Run: PORT=8962 node tests/qa-fixes/followup-test.js [case,...]   (PORT defaults to 8962)
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('../demo/lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8962);
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };
const sleep = (p, ms) => p.waitForTimeout(ms);
const num = (s) => +(String(s || '').match(/\d+/) || [0])[0];
async function spySnacks(p) {
  await p.evaluate(() => {
    if (window.__snacks) return; window.__snacks = [];
    const o = window.hhSnack; window.hhSnack = function (m, opts) { window.__snacks.push({ m: String(m), k: (opts || {}).kind }); return o.apply(this, arguments); };
  });
}
const lastSnack = (p) => p.evaluate(() => (window.__snacks.slice(-1)[0] || {}).m || '');
async function done(d) { const r = d.requests, e = d.errors; await d.close(); check(!supabaseHits(r).length, 'supabase requests'); check(!e.length, 'errors ' + e.join(' | ')); }
async function newDemo(browser, base, o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || DESK, serviceWorkers: 'block' });
  if (o.route) await o.route(ctx);
  const page = await ctx.newPage();
  const d = await openDemo(browser, { base, path: o.path || '/?demo', context: { newPage: async () => page }, wait: o.wait || 2500 });
  const close = d.close; d.close = async () => { await close(); await ctx.close(); };
  d.ctx = ctx; return d;
}

const CASES = {
  // N1: Refresh during the failure rest really asks once (a manual retry); when that fails too, a snack says when the
  // next automatic try is. A second tap within 10 s makes no request.
  async weather_manual_retry(browser, base) {
    let n = 0;
    const d = await newDemo(browser, base, { wait: 6000, route: async (ctx) => {
      ctx.on('request', (r) => { if (/open-meteo|weather\.gov/.test(r.url())) n++; });
      await ctx.route(/open-meteo\.com/, (r) => r.fulfill({ status: 429, body: '{}' }));
      await ctx.route(/weather\.gov/, (r) => r.fulfill({ status: 503, body: '' }));
    } });
    const p = d.page; await spySnacks(p);
    const n0 = n;
    check(n0 >= 1, 'no weather request on load');
    const rb = p.locator('#ops-weather-card [data-hqw=refresh]').first();
    await rb.scrollIntoViewIfNeeded(); await rb.click(); await sleep(p, 2500);
    check(n > n0, 'Refresh during the rest made no request');
    check(/couldn.t reach the weather service/i.test(await lastSnack(p)) && /Next automatic try at \d/.test(await lastSnack(p)), 'snack: ' + await lastSnack(p));
    const n1 = n;
    await rb.click(); await sleep(p, 2000);
    check(n === n1, 'a second tap within 10 s asked again (' + (n - n1) + ')');
    check(await p.evaluate(() => document.querySelectorAll('.m3-snack').length) >= 1, 'second tap said nothing');
    // The failure card's button is sentence case (design review, 2026-12-15).
    check(await p.evaluate(() => !/Try Again/.test(document.body.innerText)), '"Try Again" on the page');
    await done(d);
  },

  // N2: Team Directory "working today" is Home's Team today count (crew minus off today) on desktop and phone.
  async directory_working_today(browser, base) {
    for (const viewport of [DESK, PHONE]) {
      const d = await openDemo(browser, { base, viewport, wait: 4000 });
      const p = d.page;
      const home = await p.evaluate(() => { const t = window.hqTodayData && window.hqTodayData.team; return t ? t.total - (t.off || []).length : -1; });
      check(home > 0, 'no Team today count on Home');
      await p.evaluate(() => goTo('profiles')); await sleep(p, 1500);
      const dir = await p.evaluate(() => { const b = document.querySelector('#pgx-team-hero .pgx-tm-big span'); return b ? +b.textContent : -1; });
      check(dir === home, viewport.width + ': directory says ' + dir + ' working today, Home ' + home);
      await done(d);
    }
  },

  // N3: the tech demo has no weekly digest notification (techs can't open the digest); the manager demo keeps it.
  async digest_notification_roles(browser, base) {
    for (const [path, want] of [['/?demo=tech', 0], ['/?demo', 1]]) {
      const d = await openDemo(browser, { base, path, wait: 3000 });
      const n = await d.page.evaluate(() => (HQDemo.store.hub_notifications || []).filter((x) => x.kind === 'digest').length);
      check(n === want, path + ': ' + n + ' digest notifications');
      await done(d);
    }
  },

  // N4: the win card sits on a solid card (its points never print over the shop goal), and the champion card fits
  // the screen at 1080p and 4K (tv.html?demo=<beat> starts the demo at that moment).
  async tv_win_and_champion(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(base + 'tv.html?demo=big');
    await p.waitForSelector('#win.on', { timeout: 20000 }); await sleep(p, 1500);
    const r = await p.evaluate(() => {
      const wi = document.getElementById('wi'), b = wi.querySelector('.pl b'), c = getComputedStyle(wi, '::before'), w = wi.getBoundingClientRect(), q = b && b.getBoundingClientRect();
      return { bg: c.backgroundImage, content: c.content, inside: !!q && q.left >= w.left && q.right <= w.right && q.top >= w.top && q.bottom <= w.bottom };
    });
    check(/gradient/.test(r.bg) && r.content !== 'none', 'win card has no solid card: ' + JSON.stringify(r));
    check(r.inside, 'the points are outside the win card');
    await ctx.close();
    for (const vp of [{ width: 1920, height: 1080 }, { width: 3840, height: 2160 }]) {
      const c2 = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
      const q = await c2.newPage(); q.on('pageerror', (e) => errs.push(e.message));
      await q.goto(base + 'tv.html?demo=champ');
      await q.waitForFunction(() => { const e = document.getElementById('cw'); return e && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > .95 && e.querySelector('.cw-s'); }, null, { timeout: 30000 });
      await sleep(q, 2200);
      const s = await q.evaluate(() => {
        const o = document.getElementById('cw'), R = o.getBoundingClientRect(), bad = [];
        o.querySelectorAll('.cw-k, .cw-av, .cw-n, .cw-s').forEach((e) => { const x = e.getBoundingClientRect(); if (x.left < R.left - 1 || x.right > R.right + 1 || x.top < R.top - 1 || x.bottom > R.bottom + 1) bad.push(e.className); if (e.scrollWidth > e.clientWidth + 2) bad.push('clip ' + e.className); });
        return { bad, inView: R.left >= 0 && R.top >= 0 && R.right <= innerWidth && R.bottom <= innerHeight };
      });
      check(!s.bad.length && s.inView, vp.width + ': champion card ' + JSON.stringify(s));
      await c2.close();
    }
    check(!errs.length, 'errors ' + errs.join(' | '));
  },

  // N5, revised 2026-12-15 (design review): labels are sentence case; the page-wide Title Case observer is off.
  // hqTitleCase stays for the few places that still call it, and still handles "On/Off".
  async title_case_labels(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 3000 });
    const p = d.page;
    check(await p.evaluate(() => window.hqTitleCase('Turn notifications on/off')) === 'Turn Notifications On/Off', 'On/Off');
    const txt = async (id) => { await p.evaluate((i) => goTo(i), id); await sleep(p, 1500); return p.evaluate(() => document.querySelector('.screen.active').innerText); };
    const want = { settings: ['In the app', 'Number on the icon', 'Job title'], upsells: ['All upsells'], pwlog: ['Start of day', 'End of day', 'This week'], profiles: ['Hire date'], truckinspect: [] };
    for (const id of Object.keys(want)) { const t = await txt(id); want[id].forEach((s) => check(t.includes(s), id + ': no "' + s + '"')); }
    const all = await p.evaluate(() => document.body.innerHTML);
    check(!/>Field tech</.test(all), '"Field tech" on the page');
    await d.close();
    const ph = await openDemo(browser, { base, viewport: PHONE, wait: 3500 });
    const q = ph.page;
    check((await q.evaluate(() => document.getElementById('mdash').innerText)).includes('Checks to collect'), 'Home: no "Checks to collect"');
    for (const [id, s] of [['checks', 'All checks'], ['upsells', 'All upsells'], ['digest', 'More this week']]) {
      await q.evaluate((i) => goTo(i), id); await sleep(q, 1500);
      check((await q.evaluate(() => document.querySelector('.screen.active').innerText)).includes(s), id + ': no "' + s + '"');
    }
    // Upsells hero: "10% + product pay" stays on one line.
    await q.evaluate(() => goTo('upsells')); await sleep(q, 1200);
    const lines = await q.evaluate(() => { const u = document.querySelector('#upsells .pgx-tight u'); return u ? u.getClientRects().length : -1; });
    check(lines === 1, 'Upsells hero unit split over ' + lines + ' lines');
    // The seeded announcement names the button it means.
    check(await q.evaluate(() => (HQDemo.store.hub_announcements || []).some((a) => /tap \\?"Got It\\?"/.test(JSON.stringify(a)))), 'announcement does not say "Got It"');
    await done(ph);
  },

  // The account menu item and the sheet it opens share one name: Edit home on phones, Edit dashboard on wide screens.
  async edit_home_name(browser, base) {
    const d = await openDemo(browser, { base, viewport: PHONE, wait: 3500 });
    const p = d.page;
    const label = await p.evaluate(() => { const b = document.getElementById('m-account-btn') || document.querySelector('[data-md="account"]'); if (b) b.click(); const s = document.querySelector('#m-menu-dash strong'); return s && s.textContent; });
    check(label === 'Edit home', 'phone menu says ' + label);
    await p.evaluate(() => document.getElementById('m-menu-dash').click()); await sleep(p, 700);
    check(await p.locator('[role=dialog]').filter({ hasText: 'Edit home' }).count() > 0, 'sheet is not Edit home');
    await d.close();
    const w = await openDemo(browser, { base, viewport: DESK, wait: 3000 });
    const l2 = await w.page.evaluate(() => { document.getElementById('m-account-btn').click(); return document.querySelector('#m-menu-dash strong').textContent; });
    check(l2 === 'Edit dashboard', 'desktop menu says ' + l2);
    await done(w);
  },

  // A manager filing time off for someone else isn't told they'll get a notification when a manager decides.
  async timeoff_for_someone_else(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 2000 });
    const p = d.page;
    await p.evaluate(() => goTo('timeoff')); await sleep(p, 1200);
    await p.evaluate(() => { window.__toasts = []; const o = window.showToast; window.showToast = function (m) { window.__toasts.push(String(m)); return o && o.apply(this, arguments); }; });
    await p.evaluate(() => hqOpenTimeoffRequest()); await sleep(p, 600);
    const other = await p.evaluate(() => { const s = document.getElementById('emp-select'); const o = [...s.options].find((x) => !/\(you\)/.test(x.textContent)); s.value = o.value; s.dispatchEvent(new Event('change')); window.onEmployeeChange && window.onEmployeeChange(); return o.textContent; });
    await p.evaluate(() => { changeMonth(1); changeMonth(1); });
    const dk = await p.$eval('#cal-grid .to-d[data-dk]:not([aria-disabled])', (b) => b.dataset.dk);
    await p.click('#cal-grid .to-d[data-dk="' + dk + '"]');
    await p.evaluate(() => submitRequest()); await sleep(p, 1200);
    const dlg = await p.$('.hq-dlg'); if (dlg) { await p.click('.hq-dlg-ok'); await sleep(p, 1000); }
    const t = await p.evaluate(() => window.__toasts.join(' | ') + ' | ' + [...document.querySelectorAll('.m3-snack, .toast, #toast')].map((e) => e.textContent).join(' | '));
    check(!/You.ll get a notification when a manager decides/.test(t), 'manager-for-other toast: ' + t);
    // The demo's manager persona is an admin: what an admin files is approved at once (tests/timeoff covers managers).
    check(/Time Off Approved for/.test(t) && t.includes(other.split(' ')[0]), 'toast does not name ' + other + ': ' + t);
    await done(d);
  },

  // A labor rate of 0 means "not set": it is refused with a message and the sheet stays open.
  async labor_rate_zero(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('touchups')); await sleep(p, 1800); await spySnacks(p);
    await p.click('#touchups-root [data-tu-rate] >> visible=true'); await sleep(p, 500);
    await p.fill('#tu-rate', '0');
    await p.locator('.m3-sheet-f button', { hasText: /^Save$/ }).click(); await sleep(p, 400);
    check(/can.t be 0/i.test(await lastSnack(p)), 'zero rate snack: ' + await lastSnack(p));
    check(await p.isVisible('#tu-rate'), 'the sheet closed on a 0 rate');
    check(/\$/.test(await p.textContent('#touchups-root [data-tu-rate] >> visible=true')), 'rate button lost its rate');
    await done(d);
  },

  // Desktop Settings has a visible Exit demo (Sign out) row, not under the demo banner.
  async desktop_sign_out_row(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 2500 });
    const p = d.page;
    await p.evaluate(() => goTo('settings')); await sleep(p, 1500);
    const r = await p.evaluate(() => {
      const b = [...document.querySelectorAll('#hq-settings [data-st-signout]')].find((e) => e.getClientRects().length); if (!b) return null;
      b.scrollIntoView({ block: 'center' }); const q = b.getBoundingClientRect(); const top = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
      return { t: b.textContent.trim(), hit: b.contains(top) };
    });
    check(r && r.t === 'Exit demo' && r.hit, 'desktop sign out row: ' + JSON.stringify(r));
    await done(d);
  },

  // hhSheet: while a save hangs, Cancel stays enabled and closes the sheet; the save finishing later applies once.
  async sheet_cancel_while_busy(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 1500 });
    const p = d.page;
    const r = await p.evaluate(async () => {
      let resolve, runs = 0, applied = 0;
      const api = window.hhSheet({ title: 'Test', body: '<p>x</p>', actions: [{ label: 'Cancel', kind: 'text', run: function () {} },
        { label: 'Save', kind: 'filled', run: function () { runs++; return new Promise((r) => { resolve = r; }).then(() => { applied++; return true; }); } }] });
      const [cancel, save] = api.el.querySelectorAll('.m3-sheet-f button');
      save.click(); save.click();
      const busy = { save: save.disabled, cancel: cancel.disabled };
      cancel.click();
      await new Promise((r) => setTimeout(r, 300));
      const gone = !document.body.contains(api.el);
      resolve(); await new Promise((r) => setTimeout(r, 50));
      return { busy, gone, runs, applied, cancelled: api.cancelled };
    });
    check(r.busy.save && !r.busy.cancel, 'buttons while busy ' + JSON.stringify(r.busy));
    check(r.gone && r.cancelled, 'Cancel did not close the busy sheet ' + JSON.stringify(r));
    check(r.runs === 1 && r.applied === 1, 'save ran ' + r.runs + ' / applied ' + r.applied);
    await done(d);
  }
};

(async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let failed = 0;
  try {
    for (const n of names) {
      try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
      catch (e) { console.log('FAIL ' + n + ': ' + String(e.message).split('\n')[0]); failed++; }
    }
  } finally { await browser.close(); srv.stop(); }
  process.exit(failed ? 1 : 0);
})();
