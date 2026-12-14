// On-Time step 1 in demo mode (js/ontime-checkin.js, js/ontime.js, js/demo/seed-ontime.js).
// Run: PORT=8862 node tests/ontime/ontime-test.js [case,...]   Screenshots: tests/ontime/shots/.
// The location comes from a stub of navigator.geolocation (window.__geo), so the browser's own location permission
// stays off (the weather card would otherwise reach a blocked host). The demo clock is HQDemo.ontimeNow.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { startServer, supabaseHits, ERR_RE } = require('../demo/lib.js');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PORT = +(process.env.PORT || 8862);
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const OFFICE = { lat: 35.932084, lng: -78.817660 };
const AT_OFFICE = { latitude: OFFICE.lat + 0.0003, longitude: OFFICE.lng, accuracy: 12 };
const AWAY = { latitude: OFFICE.lat + 0.0045, longitude: OFFICE.lng, accuracy: 12 };
const POOR = { latitude: OFFICE.lat, longitude: OFFICE.lng, accuracy: 260 };
// Office days and a first-job day, one in a 9:00 month and some in 8:00 months.
const JAN_MON = '2027-01-11', APR_MON = '2027-04-12', APR_TUE = '2027-04-13', APR_WED = '2027-04-14', APR_FRI = '2027-04-16';

const GEO_STUB = `(() => {
  window.__geo = null;
  const g = { getCurrentPosition(ok, bad) { setTimeout(() => window.__geo ? ok({ coords: window.__geo, timestamp: Date.now() }) : bad({ code: 1, message: 'denied' }), 50); },
    watchPosition() { window.__watched = true; return 1; }, clearWatch() {} };
  Object.defineProperty(navigator, 'geolocation', { value: g, configurable: true });
})();`;

async function open(browser, base, { query = '?demo=tech', viewport = { width: 390, height: 844 }, theme = 'light', now = null, geo = null } = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', colorScheme: theme });
  const requests = [], errors = [];
  ctx.on('request', r => requests.push(r.url()));
  await ctx.addInitScript(GEO_STUB);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (ERR_RE.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(base.replace(/\/$/, '') + '/' + query);
  await wait(page, 2200);
  await page.evaluate(({ now, geo, theme }) => {
    if (now) { HQDemo.ontimeNow = now; HQDemo.ontime.reseed(); }
    window.__geo = geo;
    if (window.hhSetThemeMode) hhSetThemeMode(theme);
  }, { now, geo, theme });
  await wait(page, 200);
  return { ctx, page, requests, errors, close: () => ctx.close() };
}
async function shot(page, name) { await page.evaluate(() => window.scrollTo(0, 0)); await wait(page, 250); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }
async function startDay(page) { await page.evaluate(() => foOpenMyDay('start')); await wait(page, 1200); }
const rootText = (page) => page.$eval('#fo-myday-root', el => el.innerText);
async function tapCheckIn(page) { await page.click('[data-ot-checkin]'); await wait(page, 900); }
function clean(d, tag) {
  check(!supabaseHits(d.requests).length, tag + ': Supabase requests ' + supabaseHits(d.requests).slice(0, 3).join(' '));
  check(!d.errors.length, tag + ': errors ' + d.errors.join(' | '));
}

const CASES = {
  // 8:00 month, Monday, at the office before 8: privacy line, one location read, green result, then the stepper unchanged.
  async on_time_then_stepper(browser, base) {
    for (const theme of ['light', 'dark']) {
      const d = await open(browser, base, { now: APR_MON + 'T07:54', geo: AT_OFFICE, theme });
      const p = d.page;
      await startDay(p);
      const t = await rootText(p);
      check(/reads your location once, only when you tap Check In/.test(t), 'privacy line missing: ' + t);
      check(/report to the office by 8:00 AM/i.test(t), 'target line: ' + t);
      check(await p.evaluate(() => !window.__watched), 'watchPosition used');
      await shot(p, 'checkin-ask-390-' + theme);
      await tapCheckIn(p);
      check(await p.$eval('[data-ot-result]', el => el.getAttribute('data-ot-result')) === 'on_time', 'not on time: ' + await rootText(p));
      check(/On Time, 7:54 at Office/.test(await rootText(p)), 'headline: ' + await rootText(p));
      await shot(p, 'checkin-ontime-390-' + theme);
      await p.click('[data-ot-continue]'); await wait(p, 900);
      check(await p.$('#fo-myday-root .md-steps'), 'stepper not shown after Continue');
      check(/On Time, 7:54 at Office/.test(await p.innerText('#ot-today-chip')), 'result chip missing');
      await shot(p, 'checkin-stepper-390-' + theme);
      // Start my day again: already checked in, straight to the stepper with the small result.
      await p.evaluate(() => goHome()); await wait(p, 400);
      await startDay(p);
      check(!(await p.$('[data-ot-checkin]')) && await p.$('#fo-myday-root .md-steps'), 'second Start My Day asked again');
      check(/On Time/.test(await p.innerText('#ot-today-chip')), 'chip missing on reopen');
      clean(d, 'on_time ' + theme); await d.close();
    }
  },

  // 9:00 month: 8:55 is on time, 9:12 is late by 12 (each on its own Monday).
  async nine_oclock_month(browser, base) {
    let d = await open(browser, base, { now: JAN_MON + 'T08:55', geo: AT_OFFICE });
    await startDay(d.page);
    check(/by 9:00 AM/.test(await rootText(d.page)), 'January start not 9:00');
    await tapCheckIn(d.page);
    check(/On Time, 8:55 at Office/.test(await rootText(d.page)), 'Jan 8:55: ' + await rootText(d.page));
    clean(d, 'jan on time'); await d.close();
    d = await open(browser, base, { now: '2027-01-18T09:12', geo: AT_OFFICE });
    await startDay(d.page); await tapCheckIn(d.page);
    const t = await rootText(d.page);
    check(/Late, 9:12/.test(t) && /12 min after 9:00 AM/.test(t), 'Jan late: ' + t);
    await shot(d.page, 'checkin-late-390-light');
    clean(d, 'jan late'); await d.close();
    // and 8:12 in April is late
    d = await open(browser, base, { now: APR_FRI + 'T08:12', geo: AT_OFFICE });
    await startDay(d.page); await tapCheckIn(d.page);
    check(/Late, 8:12/.test(await rootText(d.page)), 'Apr late: ' + await rootText(d.page));
    clean(d, 'apr late'); await d.close();
  },

  // Wednesday 500 m away: red Wrong Location; a second tap from the office doesn't change it.
  async wrong_location_and_second_tap(browser, base) {
    const d = await open(browser, base, { now: APR_WED + 'T07:50', geo: AWAY });
    const p = d.page;
    await startDay(p); await tapCheckIn(p);
    let t = await rootText(p);
    check(/Wrong Location, 7:50/.test(t) && /(49\d|50\d) m from the office/.test(t), 'outside: ' + t);
    await shot(p, 'checkin-wrong-390-light');
    // A second tap the same day (fresh check-in screen forced through the gate): logged, result unchanged.
    await p.evaluate(() => { window.__geo = { latitude: 35.9323, longitude: -78.81766, accuracy: 10 }; });
    const r = await p.evaluate(async () => (await HubDB.client.rpc('hub_ontime_check_in', { p_lat: 35.9323, p_lng: -78.81766, p_accuracy: 10 })).data);
    check(r.state === 'already' && r.counted.result === 'wrong_location', 'second tap: ' + JSON.stringify(r));
    const n = await p.evaluate(d => HQDemo.store.hub_ontime_taps.filter(x => x.day === d && x.staff_id === HQDemo.me.user_id).length, APR_WED);
    check(n === 2, 'taps logged ' + n);
    clean(d, 'wrong location'); await d.close();
  },

  // Poor GPS: first try asks to try again (nothing saved), second saves Low Accuracy (amber).
  async low_accuracy_twice(browser, base) {
    const d = await open(browser, base, { now: APR_MON + 'T07:58', geo: POOR });
    const p = d.page;
    await startDay(p); await tapCheckIn(p);
    let t = await rootText(p);
    check(/only accurate to 260 m/.test(t) && await p.$('[data-ot-checkin]'), 'first poor try: ' + t);
    check(await p.evaluate(d => !HQDemo.store.hub_ontime_days.some(x => x.day === d && x.staff_id === HQDemo.me.user_id), APR_MON), 'first try saved a result');
    await shot(p, 'checkin-tryagain-390-light');
    await tapCheckIn(p);
    t = await rootText(p);
    check(/Saved for Review, 7:58/.test(t) && await p.$('.ot-result.is-warn'), 'second poor try: ' + t);
    await shot(p, 'checkin-lowgps-390-light');
    clean(d, 'low accuracy'); await d.close();
  },

  // No report-to target (Saturday) and location off: never in the way. (Tuesday first-job days are covered by
  // tests/ontime/firstjobs-test.js since step 2: the demo tech has a first job there.)
  async skips_and_errors(browser, base) {
    for (const day of ['2027-04-17T07:50']) {
      const d = await open(browser, base, { now: day, geo: AT_OFFICE });
      await startDay(d.page);
      check(!(await d.page.$('[data-ot-checkin]')) && await d.page.$('#fo-myday-root .md-steps'), day + ': check-in shown');
      clean(d, 'skip ' + day); await d.close();
    }
    const d = await open(browser, base, { now: APR_MON + 'T07:50', geo: null });
    await startDay(d.page); await tapCheckIn(d.page);
    check(/Location is off for Hero HQ/.test(await rootText(d.page)), 'denied message');
    await d.page.click('[data-ot-skip]'); await wait(d.page, 700);
    check(await d.page.$('#fo-myday-root .md-steps'), 'Skip for Now did not continue');
    // End My Day never checks in.
    await d.page.evaluate(() => foOpenMyDay('end')); await wait(d.page, 1000);
    check(!(await d.page.$('[data-ot-checkin]')) && await d.page.$('#fo-myday-root .md-steps'), 'End My Day blocked');
    clean(d, 'errors'); await d.close();
  },

  // Managers and admins (not field) go straight to the stepper and can still file for someone else.
  async manager_start_unchanged(browser, base) {
    const d = await open(browser, base, { query: '?demo', now: APR_MON + 'T07:50', geo: AT_OFFICE });
    await startDay(d.page);
    check(!(await d.page.$('[data-ot-checkin]')) && await d.page.$('#fo-myday-root .md-steps'), 'manager asked to check in');
    clean(d, 'manager start'); await d.close();
  },

  // The Today board at phone and desktop, light and dark: a card per expected tech, coloured by result.
  async board(browser, base) {
    for (const [vp, w] of [[{ width: 390, height: 844 }, 390], [{ width: 1440, height: 900 }, 1440]]) {
      for (const theme of ['light', 'dark']) {
        const d = await open(browser, base, { query: '?demo', viewport: vp, theme, now: APR_MON + 'T08:20' });
        const p = d.page;
        await p.evaluate(() => goTo('ontime')); await wait(p, 1300);
        const tones = await p.$$eval('#ontime-root .ot-pc', els => els.map(e => e.getAttribute('data-ot-tone')));
        check(tones.includes('ok') && tones.includes('bad') && tones.includes('warn') && tones.includes('idle'), w + ' ' + theme + ' tones: ' + tones);
        const txt = await p.innerText('#ontime-root');
        check(/Wrong Location/.test(txt) && /min late/.test(txt) && /Not Yet/.test(txt), 'board text: ' + txt.slice(0, 300));
        check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), w + ' horizontal scroll');
        await shot(p, 'board-' + w + '-' + theme);
        if (w === 390 && theme === 'light') { await p.evaluate(() => window.scrollTo(0, 99999)); await wait(p, 200); await p.screenshot({ path: path.join(SHOTS, 'board-390-light-bottom.png') }); }
        await p.click('[data-ot-tab="settings"]'); await wait(p, 400);
        await shot(p, 'settings-' + w + '-' + theme);
        clean(d, 'board ' + w + ' ' + theme); await d.close();
      }
    }
  },

  // Admin Test Mode: fake date, time and place on this device; banner; stored is_test; hidden from the board unless
  // Show Test Check-Ins; Clear My Test Check-Ins removes them. A tech can't fake the time.
  async test_mode(browser, base) {
    const d = await open(browser, base, { query: '?demo', now: APR_MON + 'T08:20' });
    const p = d.page;
    await p.evaluate(() => goTo('ontime')); await wait(p, 1200);
    await p.click('[data-ot-tab="test"]'); await wait(p, 300);
    await p.check('[data-ot-t="on"]', { force: true }); await wait(p, 200);
    await p.fill('#ot-t-date', JAN_MON); await p.dispatchEvent('#ot-t-date', 'change');
    await p.fill('#ot-t-time', '09:04'); await p.dispatchEvent('#ot-t-time', 'change');
    await p.click('[data-ot-preset="away"]'); await wait(p, 200);
    await shot(p, 'testmode-settings-390-light');
    await p.click('[data-ot-try]'); await wait(p, 1300);
    check(/Test Mode\./.test(await rootText(p)), 'test banner missing');
    await shot(p, 'testmode-ask-390-light');
    await tapCheckIn(p);
    const t = await rootText(p);
    check(/Wrong Location, 9:04/.test(t) && /Test Mode/.test(t), 'test result: ' + t);
    check(await p.evaluate(d => HQDemo.store.hub_ontime_days.some(x => x.day === d && x.is_test && x.staff_id === HQDemo.me.user_id), JAN_MON), 'not stored is_test');
    // Board for that day: hidden, then shown with the toggle.
    await p.evaluate(() => goTo('ontime')); await wait(p, 1000);
    await p.click('[data-ot-tab="today"]'); await wait(p, 300);
    await p.evaluate(d => { hqOnTimeBoard.state().day = d; hqOnTimeBoard.reload(); }, JAN_MON); await wait(p, 600);
    check(!(await p.$('.ot-pc.is-test')), 'test row shown without the toggle');
    await p.check('[data-ot-showtest]', { force: true }); await wait(p, 700);
    check(await p.$('.ot-pc.is-test'), 'test row missing with Show Test Check-Ins');
    await shot(p, 'testmode-board-390-light');
    await p.click('[data-ot-tab="test"]'); await wait(p, 300);
    await p.click('[data-ot-clear]'); await wait(p, 500);
    const okBtn = await p.$('.hq-dlg-ok');
    if (okBtn) await okBtn.click(); else await p.keyboard.press('Enter');
    await wait(p, 700);
    check(await p.evaluate(() => !HQDemo.store.hub_ontime_days.some(x => x.is_test)), 'test rows not cleared');
    // The server rule in the demo too: a non-admin can't send a fake time.
    const err = await p.evaluate(async () => { HQDemo.me.role = 'field'; const c = HQDemo.makeClient(HQDemo.store, HQDemo.me); const r = await c.rpc('hub_ontime_check_in', { p_lat: 35.93, p_lng: -78.81, p_accuracy: 10, p_test: false, p_fake_at: '2027-04-12T07:00:00' }); HQDemo.me.role = 'admin'; return r.error && r.error.message; });
    check(/Test Mode only/.test(err || ''), 'fake time accepted from a tech: ' + err);
    clean(d, 'test mode'); await d.close();
  },

  // Managers see the settings read only; no Test Mode for them.
  async manager_read_only(browser, base) {
    const d = await open(browser, base, { query: '?demo', viewport: { width: 1440, height: 900 }, now: APR_MON + 'T08:20' });
    const p = d.page;
    await p.evaluate(() => { hh50PersistUser(Object.assign({}, authUser, { role: 'manager' })); goTo('ontime'); }); await wait(p, 1200);
    await p.click('[data-ot-tab="settings"]'); await wait(p, 300);
    check(/Only an admin can change these settings/.test(await p.innerText('#ontime-root')), 'read-only note');
    check(await p.$$eval('#ontime-root [data-ot-f], #ontime-root [data-ot-month]', els => els.every(e => e.disabled)), 'inputs not disabled');
    check(!(await p.$('[data-ot-save]')) && !(await p.$('[data-ot-tab="test"]')), 'manager sees Save or Test Mode');
    await shot(p, 'settings-manager-1440-light');
    clean(d, 'manager ro'); await d.close();
  }
};

(async () => {
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  const only = (process.argv[2] || '').split(',').filter(Boolean);
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (only.length && !only.includes(name)) continue;
    try { await fn(browser, srv.base); console.log('PASS ' + name); }
    catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); }
  }
  await browser.close(); srv.stop();
  process.exit(fail ? 1 : 0);
})();
