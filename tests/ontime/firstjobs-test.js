// On-Time step 2 in demo mode: Tue/Thu first-job check-ins, the First Jobs tab, CSV upload, Fix Location, Test Mode
// first jobs, and the Today board's first-job cards (js/ontime-checkin.js, js/ontime.js, js/demo/seed-ontime.js).
// Run: PORT=8863 node tests/ontime/firstjobs-test.js [case,...]   Screenshots: tests/ontime/shots/ (fj-*).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { startServer, supabaseHits, ERR_RE } = require('../demo/lib.js');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PORT = +(process.env.PORT || 8863);
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const TUE = '2027-04-13', WED = '2027-04-14', THU = '2027-04-15', MON = '2027-04-12';
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };

const GEO_STUB = `(() => {
  window.__geo = null;
  const g = { getCurrentPosition(ok, bad) { setTimeout(() => window.__geo ? ok({ coords: window.__geo, timestamp: Date.now() }) : bad({ code: 1, message: 'denied' }), 50); },
    watchPosition() { window.__watched = true; return 1; }, clearWatch() {} };
  Object.defineProperty(navigator, 'geolocation', { value: g, configurable: true });
})();`;

async function open(browser, base, { query = '?demo=tech', viewport = PHONE, theme = 'light', now = null } = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', colorScheme: theme });
  const requests = [], errors = [];
  ctx.on('request', r => requests.push(r.url()));
  await ctx.addInitScript(GEO_STUB);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (ERR_RE.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(base.replace(/\/$/, '') + '/' + query);
  await wait(page, 2200);
  await page.evaluate(({ now, theme }) => {
    if (now) { HQDemo.ontimeNow = now; HQDemo.ontime.reseed(); }
    if (window.hhSetThemeMode) hhSetThemeMode(theme);
  }, { now, theme });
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
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
// My first job's target (the demo's own answer) and a point north of it by m meters.
async function myJob(page, day) { return page.evaluate(d => HQDemo.ontime.firstJob(HQDemo.me.user_id, d), day); }
async function setGeo(page, job, m, acc = 12) { await page.evaluate(({ lat, lng, acc }) => { window.__geo = { latitude: lat, longitude: lng, accuracy: acc }; }, { lat: job.lat + m / 111320, lng: job.lng, acc }); }
// A manager's client in the demo store (for setting up state a tech can't).
async function asManager(page, fn, args) {
  return page.evaluate(async ({ fn, args }) => {
    const boss = HQDemo.store.hub_staff.find(s => s.role === 'admin');
    const c = HQDemo.makeClient(HQDemo.store, boss);
    const r = await c.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data;
  }, { fn, args });
}
async function openJobsTab(p) { await p.evaluate(() => goTo('ontime')); await wait(p, 1100); await p.click('[data-ot-tab="jobs"]'); await wait(p, 900); }

const CASES = {
  // Tuesday at the first job (150 m inside 200 m): the ask shows the job's street address; green "On Time, 7:54 at
  // First Job" with the address; Continue opens the stepper. 390 and 1440, light and dark.
  async tue_at_first_job(browser, base) {
    for (const [vp, w] of [[PHONE, 390], [DESK, 1440]]) {
      for (const theme of ['light', 'dark']) {
        const d = await open(browser, base, { viewport: vp, theme, now: TUE + 'T07:54' });
        const p = d.page;
        const job = await myJob(p, TUE);
        check(job && job.lat != null && job.source === 'serviceminder', 'demo first job: ' + JSON.stringify(job));
        await setGeo(p, job, 150);
        await startDay(p);
        const t = await rootText(p);
        check(/report to your first job by 8:00 AM/i.test(t) && t.includes(job.address), w + ' ' + theme + ' ask: ' + t);
        check(await noHScroll(p), w + ' hscroll ask');
        await shot(p, 'fj-checkin-ask-' + w + '-' + theme);
        await tapCheckIn(p);
        const r = await rootText(p);
        check(await p.$eval('[data-ot-result]', el => el.getAttribute('data-ot-result')) === 'on_time', 'not on time: ' + r);
        check(/On Time, 7:54 at First Job/.test(r) && r.includes(job.address) && /1[45]\d m from the first job/.test(r), 'result: ' + r);
        await shot(p, 'fj-checkin-ontime-' + w + '-' + theme);
        await p.click('[data-ot-continue]'); await wait(p, 900);
        check(await p.$('#fo-myday-root .md-steps'), 'stepper not shown after Continue');
        clean(d, 'tue ' + w + ' ' + theme); await d.close();
      }
    }
  },

  // Thursday 500 m from the job: Wrong Location (job radius 200 m), and late after 8:00.
  async thu_away_and_late(browser, base) {
    let d = await open(browser, base, { now: THU + 'T07:50' });
    let job = await myJob(d.page, THU);
    await setGeo(d.page, job, 500);
    await startDay(d.page); await tapCheckIn(d.page);
    let t = await rootText(d.page);
    check(/Wrong Location, 7:50/.test(t) && /(49\d|50\d) m from the first job/.test(t), 'away: ' + t);
    await shot(d.page, 'fj-checkin-wrong-390-light');
    clean(d, 'thu away'); await d.close();
    d = await open(browser, base, { now: THU + 'T08:07' });
    job = await myJob(d.page, THU);
    await setGeo(d.page, job, 20);
    await startDay(d.page); await tapCheckIn(d.page);
    t = await rootText(d.page);
    check(/Late, 8:07/.test(t) && /7 min after 8:00 AM at the first job/.test(t), 'late: ' + t);
    clean(d, 'thu late'); await d.close();
  },

  // A tech with no first job isn't expected (reason no_first_job): no check-in screen, straight to the stepper; the
  // board lists them under Not Expected.
  async no_first_job(browser, base) {
    const d = await open(browser, base, { now: TUE + 'T07:50' });
    const p = d.page;
    const r = await p.evaluate(async (day) => {
      const t = HQDemo.store.hub_staff.filter(s => s.role === 'field')[2];
      const c = HQDemo.makeClient(HQDemo.store, t);
      return (await c.rpc('hub_ontime_today', {})).data;
    }, TUE);
    check(r && r.expected === false && r.reason === 'no_first_job', 'no first job: ' + JSON.stringify(r));
    clean(d, 'no first job'); await d.close();
    const m = await open(browser, base, { query: '?demo', now: TUE + 'T08:20' });
    await m.page.evaluate(() => goTo('ontime')); await wait(m.page, 1300);
    const txt = await m.page.innerText('#ontime-root');
    check(/Not Expected/.test(txt) && /No first job this day/.test(txt), 'board not expected: ' + txt.slice(0, 500));
    clean(m, 'board no first job'); await m.close();
  },

  // An address the map can't find: the ask says so, the tap is saved as Needs Review (amber), never Wrong Location.
  async needs_review(browser, base) {
    const d = await open(browser, base, { now: TUE + 'T07:52' });
    const p = d.page;
    const me = await p.evaluate(() => HQDemo.me.user_id);
    await asManager(p, 'hub_ontime_first_job_set', { p_staff: me, p_day: TUE, p_address: '2 Nowhere Test Way, Durham', p_start: '08:00' });
    await p.evaluate(() => HQDemo.fns['hub-geocode']({}, HQDemo.makeClient(HQDemo.store, HQDemo.store.hub_staff.find(s => s.role === 'admin')).ctx));
    await p.evaluate(() => { window.__geo = { latitude: 35.99, longitude: -78.9, accuracy: 300 }; });
    await startDay(p);
    let t = await rootText(p);
    check(/2 Nowhere Test Way/.test(t) && /couldn’t be found on the map/.test(t), 'ask unknown: ' + t);
    await shot(p, 'fj-checkin-unknown-ask-390-light');
    await tapCheckIn(p);
    t = await rootText(p);
    check(await p.$eval('[data-ot-result]', el => el.getAttribute('data-ot-result')) === 'needs_review' && /Saved for Review, 7:52/.test(t), 'needs review: ' + t);
    await shot(p, 'fj-checkin-review-390-light');
    clean(d, 'needs review'); await d.close();
  },

  // The First Jobs tab (manager): source chips, the flagged address, No First Job, Edit (override, then clear), Fix
  // Location. 390 and 1440, light and dark.
  async first_jobs_tab(browser, base) {
    for (const [vp, w] of [[PHONE, 390], [DESK, 1440]]) {
      for (const theme of ['light', 'dark']) {
        const d = await open(browser, base, { query: '?demo', viewport: vp, theme, now: TUE + 'T07:30' });
        const p = d.page;
        await openJobsTab(p);
        const txt = await p.innerText('#ontime-root');
        check(/Today, Tue, Apr 13/.test(txt), 'default day (morning = today): ' + txt.slice(0, 300));
        const srcs = await p.$$eval('.ot-fj', els => els.map(e => e.getAttribute('data-ot-src')));
        check(srcs.length >= 5 && srcs.every(s => s === 'serviceminder'), 'sources: ' + srcs);
        check(await p.$('.ot-fj[data-ot-geo="not_found"] [data-ot-fjfix]') && await p.$('[data-ot-fjflag]'), 'flagged address not shown');
        check(/No First Job/.test(txt) && /ServiceMinder/.test(txt) && /Location OK/.test(txt) && /Not Found/.test(txt), 'tab text: ' + txt.slice(0, 600));
        check(await noHScroll(p), w + ' hscroll jobs');
        await shot(p, 'fj-tab-' + w + '-' + theme);
        if (w === 390 && theme === 'light') {
          await p.evaluate(() => window.scrollTo(0, 99999)); await wait(p, 200);
          await p.screenshot({ path: path.join(SHOTS, 'fj-tab-390-light-bottom.png') });
          // Edit: a manual override on the first card.
          const uid = await p.$eval('.ot-fj', el => el.getAttribute('data-ot-fj'));
          await p.click(`.ot-fj[data-ot-fj="${uid}"] [data-ot-fjedit]`); await wait(p, 500);
          check(/ServiceMinder:/.test(await p.innerText('.m3-sheet')), 'edit sheet shows the ServiceMinder answer');
          await p.fill('#ot-fj-addr', '1500 Override Test Rd, Durham, 27703');
          await p.fill('#ot-fj-start', '07:45');
          await shot(p, 'fj-edit-390-light');
          await p.click('.m3-sheet .m3-btn.is-filled'); await wait(p, 1200);
          check(await p.$eval(`.ot-fj[data-ot-fj="${uid}"]`, el => el.getAttribute('data-ot-src')) === 'manual', 'override not applied');
          check(await p.$eval(`.ot-fj[data-ot-fj="${uid}"]`, el => el.getAttribute('data-ot-geo')) === 'ok', 'override not geocoded');
          await p.click(`.ot-fj[data-ot-fj="${uid}"] [data-ot-fjedit]`); await wait(p, 500);
          await p.click('.m3-sheet .m3-btn.is-danger'); await wait(p, 1200);
          check(await p.$eval(`.ot-fj[data-ot-fj="${uid}"]`, el => el.getAttribute('data-ot-src')) === 'serviceminder', 'clear override');
          // Fix Location for the flagged address.
          const fx = await p.$eval('.ot-fj[data-ot-geo="not_found"]', el => el.getAttribute('data-ot-fj'));
          await p.click(`.ot-fj[data-ot-fj="${fx}"] [data-ot-fjfix]`); await wait(p, 500);
          await p.fill('#ot-fx-lat', '35.9601'); await p.fill('#ot-fx-lng', '-78.8402');
          await shot(p, 'fj-fix-390-light');
          await p.click('.m3-sheet .m3-btn.is-filled'); await wait(p, 1000);
          check(await p.$eval(`.ot-fj[data-ot-fj="${fx}"]`, el => el.getAttribute('data-ot-geo')) === 'manual', 'fix location');
          check(!(await p.$('[data-ot-fjflag]')), 'flag alert still there after the fix');
        }
        clean(d, 'jobs tab ' + w + ' ' + theme); await d.close();
      }
    }
  },

  // The default day: from noon it is tomorrow; an office day moves on to the next first-job day.
  async default_day(browser, base) {
    let d = await open(browser, base, { query: '?demo', now: MON + 'T14:00' });
    await openJobsTab(d.page);
    check(/Tomorrow, Tue, Apr 13/.test(await d.page.innerText('#ontime-root')), 'eve default: ' + (await d.page.innerText('#ontime-root')).slice(0, 200));
    clean(d, 'eve'); await d.close();
    d = await open(browser, base, { query: '?demo', now: WED + 'T08:00' });
    await openJobsTab(d.page);
    check(/Thu, Apr 15/.test(await d.page.innerText('#ontime-root')), 'office day moves on: ' + (await d.page.innerText('#ontime-root')).slice(0, 200));
    await d.page.click('[data-ot-fjday="-1"]'); await wait(d.page, 800);
    check(await d.page.$('[data-ot-fjnext]'), 'office day note');
    clean(d, 'wed'); await d.close();
  },

  // CSV upload: loose headers, a preview with each row's state (first job, later job, problem), then save.
  async csv_upload(browser, base) {
    for (const theme of ['light', 'dark']) {
      const d = await open(browser, base, { query: '?demo', theme, now: MON + 'T15:00' });
      const p = d.page;
      await openJobsTab(p);
      const techs = await p.evaluate(() => HQDemo.store.hub_staff.filter(s => s.role === 'field').map(s => ({ name: s.display_name, email: s.email })));
      const csv = '﻿Technician,E-mail,Job Date,Arrival Time,Service Address,City,Zip\r\n' +
        `${techs[0].name},,4/13/2027,9:30 AM,"12 Late Job Test Ct",Durham,27703\r\n` +
        `${techs[0].name},,4/13/2027,7:45 AM,"300 Csv First Test Rd",Durham,27703\r\n` +
        `,${techs[1].email},2027-04-13,08:15,"44 Upload Test Ave",Raleigh,27612\r\n` +
        `Nobody Test Person,,4/13/2027,8:00,"9 Missing Test Ln",Cary,27519\r\n` +
        `${techs[3].name},,13th of never,8:00,"1 Bad Date Test St",Durham,27703\r\n`;
      await p.setInputFiles('[data-ot-fjfile]', { name: 'tomorrow.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
      await wait(p, 900);
      const sum = await p.innerText('[data-ot-prevsum]');
      check(/5 rows · 2 first jobs · 1 later job · 2 problems/.test(sum), 'preview summary: ' + sum);
      const sheet = await p.innerText('.m3-sheet');
      check(/No tech matches "Nobody Test Person"/.test(sheet) && /Date not understood/.test(sheet) && /Later Job/.test(sheet), 'preview rows: ' + sheet.slice(0, 600));
      await shot(p, 'fj-csv-preview-390-' + theme);
      if (theme === 'light') {
        await p.click('.m3-sheet .m3-btn.is-filled'); await wait(p, 1200);
        const srcs = await p.$$eval('.ot-fj', els => els.map(e => e.getAttribute('data-ot-src')));
        check(srcs.filter(s => s === 'csv').length === 2, 'saved csv sources: ' + srcs);
        const t = await p.innerText('#ontime-root');
        check(/300 Csv First Test Rd/.test(t) && !/12 Late Job Test Ct/.test(t), 'first row picked: ' + t.slice(0, 500));
        await shot(p, 'fj-tab-after-csv-390-light');
      }
      clean(d, 'csv ' + theme); await d.close();
    }
  },

  // Test Mode first-job days: the admin's own test first job; At the First Job is On Time, 500 m Away is Wrong
  // Location; with no test job the screen says so. Never the real Start My Day steps.
  async test_mode_first_job(browser, base) {
    const d = await open(browser, base, { query: '?demo', now: MON + 'T09:00' });
    const p = d.page;
    await p.evaluate(() => goTo('ontime')); await wait(p, 1100);
    await p.click('[data-ot-tab="test"]'); await wait(p, 600);
    await p.check('[data-ot-t="on"]', { force: true }); await wait(p, 200);
    await p.fill('#ot-t-date', TUE); await p.dispatchEvent('#ot-t-date', 'change');
    await p.fill('#ot-t-time', '07:55'); await p.dispatchEvent('#ot-t-time', 'change');
    // No test job yet.
    await p.click('[data-ot-try]'); await wait(p, 1300);
    check(/haven’t set a test first job/.test(await rootText(p)) && !(await p.$('#fo-myday-root .md-steps')), 'no test job: ' + await rootText(p));
    await p.click('[data-ot-continue]'); await wait(p, 900);
    check(await p.evaluate(() => document.getElementById('ontime').classList.contains('active')), 'back to On-Time');
    await p.click('[data-ot-tab="test"]'); await wait(p, 600);
    await p.fill('#ot-tj-lat', '35.9702'); await p.fill('#ot-tj-lng', '-78.8701');
    await p.click('[data-ot-tjsave]'); await wait(p, 600);
    await p.click('[data-ot-preset="job"]'); await wait(p, 300);
    await shot(p, 'fj-testmode-390-light');
    await p.click('[data-ot-try]'); await wait(p, 1300);
    check(/your first job/i.test(await rootText(p)) && /Test Mode\./.test(await rootText(p)), 'test ask: ' + await rootText(p));
    await tapCheckIn(p);
    let t = await rootText(p);
    check(/On Time, 7:55 at First Job/.test(t) && /Back to Test Mode/.test(t), 'test at job: ' + t);
    await shot(p, 'fj-testmode-result-390-light');
    await p.click('[data-ot-continue]'); await wait(p, 900);
    check(!(await p.$('#fo-myday-root .md-steps')) || !(await p.evaluate(() => document.getElementById('fieldops') && document.getElementById('fieldops').classList.contains('active'))), 'stepper opened in Test Mode');
    // 500 m away on Thursday.
    await p.click('[data-ot-tab="test"]'); await wait(p, 500);
    await p.fill('#ot-t-date', THU); await p.dispatchEvent('#ot-t-date', 'change');
    await p.click('[data-ot-preset="jobaway"]'); await wait(p, 300);
    await p.click('[data-ot-try]'); await wait(p, 1300);
    await tapCheckIn(p);
    t = await rootText(p);
    check(/Wrong Location, 7:55/.test(t) && /(49\d|50\d) m from the first job/.test(t), 'test away: ' + t);
    clean(d, 'test mode'); await d.close();
  },

  // The Today board on a Tuesday: cards not yet checked in show their first job's address.
  async board_first_job(browser, base) {
    for (const theme of ['light', 'dark']) {
      const d = await open(browser, base, { query: '?demo', theme, now: TUE + 'T08:20' });
      const p = d.page;
      await p.evaluate(() => goTo('ontime')); await wait(p, 1300);
      const txt = await p.innerText('#ontime-root');
      check(await p.$('.ot-pc .ot-paddr') && /412 Oak Hollow Dr/.test(txt), 'board address: ' + txt.slice(0, 500));
      check(/First job by 8:00 AM/i.test(txt) || /First Job/.test(txt), 'first job day words');
      check(await noHScroll(p), 'board hscroll');
      await shot(p, 'fj-board-390-' + theme);
      clean(d, 'board ' + theme); await d.close();
    }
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
