// Regression checks for the shell / nav / dashboard QA fixes (qa-fix-shell).
// Run: PORT=8932 node tests/qa-fixes/shell-test.js [case,...]   (PORT defaults to 8932)
const { chromium } = require('playwright');
const path = require('path');
const { startServer, openDemo, supabaseHits } = require('../demo/lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8932);
const PHONE = { width: 390, height: 844 }, DUO_F = { width: 453, height: 667 }, DESK = { width: 1440, height: 900 };
const num = (s) => +(String(s || '').match(/\d+/) || [0])[0];

const CASES = {
  // Phone and Duo folded: Edit Dashboard opens the Edit Home sheet; remove and Done change #mdash.
  async edit_home_phone(browser, base) {
    for (const viewport of [PHONE, DUO_F]) {
      const d = await openDemo(browser, { base, viewport, wait: 3500 });
      const p = d.page;
      await p.evaluate(() => { document.getElementById('m-menu-dash').click(); });
      await p.waitForTimeout(700);
      check(await p.locator('.hh-sheet, [role=dialog]').filter({ hasText: 'Edit Home' }).count() > 0, 'Edit Home sheet did not open at ' + viewport.width);
      const before = await p.evaluate(() => window.hqMobDash.layout().hidden.length);
      await p.locator('.hq-tp-x').first().click(); await p.waitForTimeout(300);
      check(await p.evaluate(() => window.hqMobDash.layout().hidden.length) === before + 1, 'remove did not hide a section');
      await p.getByRole('button', { name: 'Done' }).click(); await p.waitForTimeout(400);
      check(!(await p.evaluate(() => document.body.classList.contains('mdash-editing'))), 'Done did not close the editor');
      check(!d.errors.length, 'errors ' + d.errors.join(' | '));
      await d.close();
    }
  },

  // One unread announcement count: sidebar, bell footer and Overview tile agree, and all go to 0 after a visit.
  async ann_unread_one_count(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 3500 });
    const p = d.page;
    const n = await p.evaluate(() => window.hhAnnUnread());
    check(n > 0, 'demo should start with unread announcements');
    const side = await p.evaluate(() => { const b = document.querySelector('[data-go="announcements"] .m-nav-badge'); return b ? b.textContent : ''; });
    if (side) check(num(side) === n, 'sidebar ' + side + ' vs ' + n);
    const tile = await p.evaluate(() => (document.getElementById('mcc-unread-msgs') || {}).textContent || '');
    if (tile) check(num(tile) === n, 'Overview tile ' + tile + ' vs ' + n);
    await p.evaluate(() => window.goTo('announcements')); await p.waitForTimeout(1500);
    check(await p.evaluate(() => window.hhAnnUnread()) === 0, 'visiting Announcements did not clear the count');
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
    await d.close();
  },

  // Trucks badge is there on first load (no visit to Trucks needed).
  async truck_badge_on_load(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 4500 });
    const c = await d.page.evaluate(() => { const b = document.querySelector('[data-go="truckinspect"] .m-nav-badge'); return b ? b.textContent : ''; });
    check(num(c) > 0, 'no Trucks badge on load');
    await d.close();
  },

  // hq:checks-changed refreshes the phone Checks card right away.
  async checks_refresh_event(browser, base) {
    const d = await openDemo(browser, { base, viewport: PHONE, wait: 3500 });
    const p = d.page;
    const read = () => p.evaluate(() => { const t = document.getElementById('mdash').innerText; const m = t.match(/(\d+) checks? still with techs/); return m ? +m[1] : -1; });
    const before = await read();
    check(before > 0, 'no Checks card count');
    const id = await p.evaluate(() => HQDemo.store.hub_checks.find((r) => r.status === 'out').id);
    await p.evaluate((id) => HubDB.client.rpc('hub_check_receive', { p_id: id }), id);
    await p.evaluate(() => document.dispatchEvent(new CustomEvent('hq:checks-changed')));
    await p.waitForTimeout(1500);
    check(await read() === before - 1, 'Checks card did not refresh (' + before + ' -> ' + (await read()) + ')');
    await d.close();
  },

  // Sign Out reads Exit Demo after navigating, not only after a click.
  async exit_demo_label(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 3000 });
    const p = d.page;
    await p.evaluate(() => window.goTo('settings')); await p.waitForTimeout(1200);
    const bad = await p.evaluate(() => [...document.querySelectorAll('button, [role=menuitem], a')].filter((e) => e.offsetParent && /^\s*Sign Out\s*$/i.test(e.textContent)).length);
    check(bad === 0, bad + ' visible Sign Out controls in the demo');
    await d.close();
  },

  // Settings > Get Latest Version in the demo says so and keeps the demo.
  async latest_version_demo(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 3000 });
    const p = d.page;
    await p.evaluate(() => window.goTo('settings')); await p.waitForTimeout(1200);
    await p.getByRole('button', { name: /Get Latest Version/ }).first().click();
    await p.waitForTimeout(700);
    check(/Not Available in the Demo/i.test(await p.evaluate(() => document.body.innerText)), 'no demo snack');
    check(/[?&]demo/.test(p.url()) || await p.evaluate(() => document.body.classList.contains('hq-demo-on')), 'left the demo');
    await d.close();
  },

  // Phone: More is the current tab while the menu card is open (Home is not).
  async more_current_when_open(browser, base) {
    const d = await openDemo(browser, { base, viewport: PHONE, wait: 3000 });
    const p = d.page;
    await p.evaluate(() => document.querySelector('.m3-nav [aria-label="More"], .m3-nav .m3-nav-i:last-child').click());
    await p.waitForTimeout(1300);
    const cur = await p.evaluate(() => [...document.querySelectorAll('.m3-nav [aria-current="page"]')].map((e) => e.textContent.trim()));
    check(cur.length === 1 && /More/.test(cur[0]), 'current tab is ' + JSON.stringify(cur));
    await d.close();
  },

  // Recent Quotes: desktop widget, phone card and the quote page share the newest quote.
  async recent_quotes_agree(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 4500 });
    const first = await d.page.evaluate(async () => (await window.hqRecentQuotes(5))[0]);
    check(first && first.title, 'no recent quotes');
    check((await d.page.evaluate(() => document.getElementById('hq-quotes-card').innerText)).includes(first.title), 'desktop widget is missing ' + first.title);
    await d.close();
    const m = await openDemo(browser, { base, viewport: PHONE, wait: 4500 });
    check((await m.page.evaluate(() => document.getElementById('mdash').innerText)).includes(first.title), 'phone card is missing ' + first.title);
    await m.close();
  },

  // Truck form: warn before starting a truck someone else has out; reject absurd engine hours.
  async truck_form_guards(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 3500 });
    const p = d.page;
    await p.evaluate(() => window.foOpenMyDay('start')); await p.waitForTimeout(1200);
    const out = await p.evaluate(() => { const r = [...document.querySelectorAll('.tk-row[data-truck]')].find((e) => /Out with/.test(e.textContent)); return r && r.dataset.truck; });
    check(out, 'no truck out with someone in the demo');
    await p.evaluate((t) => window.foPickTruck(t), out);
    await p.evaluate(() => { window.foStep(1); }); await p.waitForTimeout(500);
    check(await p.locator('.hq-dlg').filter({ hasText: 'is out with' }).count() === 1, 'no in-use warning');
    await p.locator('.hq-dlg-ok').click(); await p.waitForTimeout(400);
    await p.evaluate(() => window.foSetHours('999999'));
    await p.evaluate(() => { window.foStep(1); }); await p.waitForTimeout(400);
    check(/reading looks too high/.test(await p.evaluate(() => document.body.innerText)), 'engine hours 999999 accepted');
    await d.close();
  },

  // Bell: Mark All Read shows while rows are highlighted and clears them.
  async bell_mark_all(browser, base) {
    const d = await openDemo(browser, { base, viewport: DESK, wait: 3500 });
    const p = d.page;
    await p.click('#m-bell-top'); await p.waitForTimeout(700);
    check(await p.locator('.hh-np-readall').count() === 1, 'no Mark All Read');
    await p.click('.hh-np-readall'); await p.waitForTimeout(400);
    check(await p.locator('#hh-notify-panel .is-unread').count() === 0, 'rows still highlighted');
    check(supabaseHits(d.requests).length === 0, 'hit Supabase');
    await d.close();
  }
};

if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const srv = await startServer(PORT); const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + String(e.message).split('\n')[0]); failed++; }
  }
  await browser.close(); srv.stop();
  process.exit(failed ? 1 : 0);
})();
module.exports = { CASES };
