// On-Time step 4 in demo mode: automatic No Check-In rows and the bonus flag (js/ontime.js, js/ontime-checkin.js,
// js/demo/seed-ontime.js). Shadow mode on: no flag, the "Shadow, Not Counting" label, Not Counting in the Bonus
// column. Shadow mode off: Loses Bonus for each tech whose late starts recorded with shadow off reach the limit (worked
// out independently from the demo store), in the table, on phone cards, in the tech's month and in Export CSV. Test
// Mode's Run No Check-In Check (test rows only), and a tech checking in after an auto mark (the tap takes it over).
// Phone 390 and desktop 1440, light and dark, no horizontal overflow. Demo mode makes no Supabase requests.
// Run: PORT=8866 node tests/ontime/autocheck-test.js [case,...]   Screenshots: tests/ontime/shots/ (ac-*).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { startServer, supabaseHits, ERR_RE } = require('../demo/lib.js');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PORT = +(process.env.PORT || 8866);
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const WED = '2027-04-14', MON = '2027-04-12', NOW = WED + 'T08:20';
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };
const OFFICE = { lat: 35.932084, lng: -78.817660 };
const AT_OFFICE = { latitude: OFFICE.lat + 0.0003, longitude: OFFICE.lng, accuracy: 12 };
const GEO_STUB = `(() => {
  window.__geo = null;
  const g = { getCurrentPosition(ok, bad) { setTimeout(() => window.__geo ? ok({ coords: window.__geo, timestamp: Date.now() }) : bad({ code: 1, message: 'denied' }), 50); },
    watchPosition() { window.__watched = true; return 1; }, clearWatch() {} };
  Object.defineProperty(navigator, 'geolocation', { value: g, configurable: true });
})();`;

async function open(browser, base, { viewport = DESK, theme = 'light', now = NOW, query = '?demo', geo = null, ontime = true } = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', colorScheme: theme, acceptDownloads: true });
  const requests = [], errors = [];
  ctx.on('request', r => requests.push(r.url()));
  await ctx.addInitScript(GEO_STUB);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (ERR_RE.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(base.replace(/\/$/, '') + '/' + query);
  await wait(page, 2200);
  await page.evaluate(({ now, theme, geo }) => {
    HQDemo.ontimeNow = now; HQDemo.ontime.reseed(); window.__geo = geo;
    if (window.hhSetThemeMode) hhSetThemeMode(theme);
  }, { now, theme, geo });
  if (ontime) { await page.evaluate(() => goTo('ontime')); await wait(page, 1300); }
  return { ctx, page, requests, errors, close: () => ctx.close() };
}
async function shot(page, name) { await wait(page, 250); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }
function clean(d, tag) {
  check(!supabaseHits(d.requests).length, tag + ': Supabase requests ' + supabaseHits(d.requests).slice(0, 3).join(' '));
  check(!d.errors.length, tag + ': errors ' + d.errors.join(' | '));
}
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
async function scoreTab(p) { await p.click('[data-ot-tab="score"]'); await wait(p, 900); }
async function setShadow(p, on) {
  await p.evaluate(async (on) => { const c = HQDemo.makeClient(HQDemo.store, HQDemo.store.hub_staff.find(s => s.role === 'admin')); await c.rpc('hub_ontime_settings_set', { p: { shadow_mode: on } }); hqOnTimeBoard.reloadScore(); }, on);
  await wait(p, 800);
}
// Who should lose the bonus, from the store: late starts (not excused, real rows) recorded with shadow off >= limit,
// and only while shadow mode is off now.
async function flagged(p, month) {
  return p.evaluate((m) => {
    const s = HQDemo.store.hub_ontime_settings[0], n = {};
    HQDemo.store.hub_ontime_days.filter(d => !d.is_test && d.day.slice(0, 7) === m && !d.shadow).forEach(d => {
      const r = d.review_result || d.result;
      const f = d.excuse_reason ? 'excused' : (r === 'needs_review' || r === 'low_accuracy') ? 'review' : r;
      if (['late', 'wrong_location', 'no_checkin'].includes(f)) n[d.staff_id] = (n[d.staff_id] || 0) + 1;
    });
    return s.shadow_mode ? [] : Object.keys(n).filter(id => n[id] >= s.late_limit).sort();
  }, month);
}
const shownFlags = (p) => p.$$eval('[data-ot-tech]:not(.ot-sclink)', els => els.filter(e => e.querySelector('[data-ot-bonus="lost"]')).map(e => e.getAttribute('data-ot-tech')).sort());
async function csvLines(p) {
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-ot-csv="score"]')]);
  return fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '').trim().split(/\r\n/);
}

const CASES = {
  // Shadow on: no flag anywhere, the label stays; shadow off: Loses Bonus exactly for the techs at the limit.
  async flag_rule(browser, base) {
    const d = await open(browser, base);
    const p = d.page;
    await scoreTab(p);
    const autos = await p.evaluate(() => HQDemo.store.hub_ontime_days.filter(x => x.source === 'auto' && !x.is_test && x.day.startsWith('2027-04')).length);
    check(autos >= 2, 'demo has no auto No Check-In rows: ' + autos);
    check(await p.$('[data-ot-shadow]') && /Shadow, Not Counting/.test(await p.innerText('#ontime-root')), 'shadow label missing');
    check(!(await p.$('[data-ot-bonus="lost"]')) && !(await p.$('[data-ot-bonusalert]')), 'flag shown while shadow mode is on');
    const notCounting = await p.$$eval('[data-ot-bonus]', els => els.map(e => e.getAttribute('data-ot-bonus')));
    check(notCounting.length > 0 && notCounting.every(x => x === 'shadow'), 'Bonus column with shadow on: ' + notCounting.join(','));
    const over = await p.evaluate(() => { const s = HQDemo.store.hub_ontime_settings[0]; return HQDemo.store.hub_staff.some(st => HQDemo.store.hub_ontime_days.filter(x => x.staff_id === st.user_id && !x.is_test && x.day.startsWith('2027-04') && ['late', 'wrong_location', 'no_checkin'].includes(x.result) && !x.excuse_reason).length >= s.late_limit); });
    check(over, 'nobody over the limit in the demo month');
    let lines = await csvLines(p);
    check(lines[0].split(',')[10] === 'Loses Bonus', 'CSV header: ' + lines[0]);
    check(lines.slice(1).every(l => l.split(',')[10] === 'No'), 'CSV says Yes while shadow mode is on');
    await shot(p, 'ac-shadow-on-1440-light');
    // Shadow off.
    await setShadow(p, false);
    check(!(await p.$('[data-ot-shadow]')), 'shadow label still shown');
    const want = await flagged(p, '2027-04');
    check(want.length >= 1, 'demo has nobody at the limit with shadow off');
    check(JSON.stringify(await shownFlags(p)) === JSON.stringify(want), 'flags shown ' + JSON.stringify(await shownFlags(p)) + ' want ' + JSON.stringify(want));
    check(await p.$('[data-ot-bonusalert]'), 'bonus alert missing');
    check((await p.$$('[data-ot-bonus="ok"]')).length >= 1, 'no On Track cells');
    check(!/—/.test(await p.innerText('#ontime-root')), 'em dash on the scorecard');
    await shot(p, 'ac-shadow-off-1440-light');
    // CSV: the Loses Bonus column.
    const names = await p.evaluate(() => Object.fromEntries(HQDemo.store.hub_staff.map(s => [s.user_id, s.display_name])));
    lines = await csvLines(p);
    const yes = lines.slice(1).filter(l => l.split(',')[10] === 'Yes').map(l => l.split(',')[0]).sort();
    check(JSON.stringify(yes) === JSON.stringify(want.map(id => names[id]).sort()), 'CSV Yes rows ' + JSON.stringify(yes));
    check(lines.slice(1).every(l => /,No$/.test(l)), 'Shadow Mode column with shadow off');
    // The tech's month: Loses Bonus line and the auto day.
    await p.click(`tr[data-ot-tech="${want[0]}"] .ot-sclink`); await wait(p, 900);
    const sheet = [...await p.$$('.m3-sheet:not(.is-out)')].pop();
    check(await sheet.$('[data-ot-ddbonus="lost"]'), 'detail Loses Bonus line');
    const auto = await sheet.$('[data-ot-src="auto"]');
    check(auto && /Marked Automatically/.test(await auto.innerText()), 'auto day in the month');
    await shot(p, 'ac-detail-1440-light');
    await p.keyboard.press('Escape'); await wait(p, 500);
    // A day recorded under shadow mode never counts: mark every row shadow and the flag goes away.
    await p.evaluate(() => { HQDemo.store.hub_ontime_days.forEach(x => { x.shadow = true; }); hqOnTimeBoard.reloadScore(); }); await wait(p, 800);
    check(!(await p.$('[data-ot-bonus="lost"]')), 'shadow-recorded rows still flag');
    // Excusing an auto row takes it off the count.
    await p.evaluate(() => { HQDemo.store.hub_ontime_days.forEach(x => { x.shadow = false; }); hqOnTimeBoard.reloadScore(); }); await wait(p, 800);
    const before = await flagged(p, '2027-04');
    await p.evaluate((ids) => { HQDemo.store.hub_ontime_days.filter(x => ids.includes(x.staff_id) && !x.is_test && x.source === 'auto').forEach(x => { x.excuse_reason = 'weather'; x.excuse_note = 'test'; }); hqOnTimeBoard.reloadScore(); }, before);
    await wait(p, 800);
    const after = await flagged(p, '2027-04');
    check(JSON.stringify(await shownFlags(p)) === JSON.stringify(after), 'after excuse: shown ' + JSON.stringify(await shownFlags(p)) + ' want ' + JSON.stringify(after));
    clean(d, 'flag rule'); await d.close();
  },

  // Layouts with the flag showing: phone cards and the desktop table, light and dark.
  async layouts(browser, base) {
    for (const [vp, w] of [[PHONE, 390], [DESK, 1440]]) {
      for (const theme of ['light', 'dark']) {
        const d = await open(browser, base, { viewport: vp, theme });
        const p = d.page;
        await scoreTab(p);
        await setShadow(p, false);
        check(await p.$(w === 390 ? '.ot-scc.is-flag [data-ot-bonus="lost"]' : 'table.ot-sct [data-ot-bonus="lost"]'), w + ' flag element');
        check(await noHScroll(p), w + ' ' + theme + ' hscroll');
        await p.evaluate(() => window.scrollTo(0, 0));
        await shot(p, 'ac-scorecard-' + w + '-' + theme);
        const id = await p.$eval(w === 390 ? '.ot-scc.is-flag' : 'tr[data-ot-tech]', el => el.getAttribute('data-ot-tech'));
        await p.click(w === 390 ? `.ot-scc[data-ot-tech="${id}"]` : `tr[data-ot-tech="${id}"] .ot-sclink`); await wait(p, 900);
        check(await noHScroll(p), w + ' ' + theme + ' hscroll detail');
        const over = await p.evaluate(() => { const s = [...document.querySelectorAll('.m3-sheet:not(.is-out)')].pop(); return s.scrollWidth > s.clientWidth + 1; });
        check(!over, w + ' ' + theme + ' detail sheet overflows');
        await shot(p, 'ac-detail-' + w + '-' + theme);
        clean(d, 'layout ' + w + ' ' + theme); await d.close();
      }
    }
  },

  // Test Mode: Run No Check-In Check for the fake time, on the admin's own test day only; a test check-in then takes
  // the auto row over.
  async test_mode_run(browser, base) {
    for (const [vp, w] of [[PHONE, 390], [DESK, 1440]]) {
      const d = await open(browser, base, { viewport: vp });
      const p = d.page;
      await p.click('[data-ot-tab="test"]'); await wait(p, 400);
      const real0 = await p.evaluate(() => JSON.stringify(HQDemo.store.hub_ontime_days.filter(x => !x.is_test)));
      await p.check('[data-ot-t="on"]', { force: true }); await wait(p, 200);
      await p.fill('#ot-t-date', MON); await p.dispatchEvent('#ot-t-date', 'change');
      await p.fill('#ot-t-time', '08:30'); await p.dispatchEvent('#ot-t-time', 'change');
      await p.click('[data-ot-preset="office"]'); await wait(p, 200);
      await p.click('[data-ot-autorun]'); await wait(p, 700);
      let txt = await p.$eval('[data-ot-autores]', el => el.getAttribute('data-ot-autores') + ' ' + el.textContent);
      check(/^not_yet .*9:00 AM/.test(txt), 'not yet: ' + txt);
      check(await p.evaluate((day) => !HQDemo.store.hub_ontime_days.some(x => x.is_test && x.day === day), MON), 'marked before due');
      await p.fill('#ot-t-time', '09:05'); await p.dispatchEvent('#ot-t-time', 'change');
      await p.click('[data-ot-autorun]'); await wait(p, 700);
      txt = await p.$eval('[data-ot-autores]', el => el.getAttribute('data-ot-autores') + ' ' + el.textContent);
      check(/^marked /.test(txt), 'marked: ' + txt);
      const row = await p.evaluate((day) => HQDemo.store.hub_ontime_days.find(x => x.is_test && x.day === day && x.staff_id === HQDemo.me.user_id), MON);
      check(row && row.source === 'auto' && row.result === 'no_checkin', 'test auto row: ' + JSON.stringify(row));
      check(await noHScroll(p), w + ' hscroll test mode');
      await shot(p, 'ac-testmode-' + w + '-light');
      await p.click('[data-ot-autorun]'); await wait(p, 600);
      check(/^already/.test(await p.$eval('[data-ot-autores]', el => el.getAttribute('data-ot-autores'))), 'run again: already');
      check(await p.evaluate((r) => JSON.stringify(HQDemo.store.hub_ontime_days.filter(x => !x.is_test)) === r, real0), 'real rows changed');
      // Try the Check-In at 9:12 at the office: Late, taking over the test auto row.
      await p.fill('#ot-t-time', '09:12'); await p.dispatchEvent('#ot-t-time', 'change');
      await p.click('[data-ot-try]'); await wait(p, 1300);
      check(await p.$('[data-ot-autonote]'), 'auto note on the check-in screen');
      await p.click('[data-ot-checkin]'); await wait(p, 900);
      const t = await p.$eval('#fo-myday-root', el => el.innerText);
      check(/Late, 9:12/.test(t), 'late result: ' + t);
      const row2 = await p.evaluate((day) => HQDemo.store.hub_ontime_days.find(x => x.is_test && x.day === day && x.staff_id === HQDemo.me.user_id), MON);
      check(row2.source === 'tap' && row2.result === 'late' && row2.minutes_late === 72, 'takeover: ' + JSON.stringify(row2));
      clean(d, 'test mode ' + w); await d.close();
    }
  },

  // A tech marked No Check-In (auto) still gets the check-in on Start My Day; the tap records the late time.
  async tech_takeover(browser, base) {
    const d = await open(browser, base, { query: '?demo=tech', viewport: PHONE, now: MON + 'T09:30', geo: AT_OFFICE, ontime: false });
    const p = d.page;
    await p.evaluate((day) => {
      HQDemo.store.hub_ontime_days.push({ id: 99001, staff_id: HQDemo.me.user_id, day, is_test: false, result: 'no_checkin', source: 'auto', tap_id: null, target_type: 'office', target_label: 'Office', start_time: '08:00', grace_min: 0, shadow: true });
    }, MON);
    await p.evaluate(() => foOpenMyDay('start')); await wait(p, 1200);
    check(await p.$('[data-ot-autonote]'), 'auto note missing: ' + await p.$eval('#fo-myday-root', el => el.innerText));
    check(await noHScroll(p), 'hscroll check-in');
    await shot(p, 'ac-tech-auto-390-light');
    await p.click('[data-ot-checkin]'); await wait(p, 900);
    check(/Late, 9:30/.test(await p.$eval('#fo-myday-root', el => el.innerText)), 'late result');
    const row = await p.evaluate((day) => HQDemo.store.hub_ontime_days.find(x => x.staff_id === HQDemo.me.user_id && x.day === day && !x.is_test), MON);
    check(row.source === 'tap' && row.result === 'late' && row.minutes_late === 90 && row.tap_id, 'row: ' + JSON.stringify(row));
    clean(d, 'tech takeover'); await d.close();
  }
};

(async () => {
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  const only = (process.argv[2] || '').split(',').filter(Boolean);
  let fail = 0, pass = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (only.length && !only.includes(name)) continue;
    try { await fn(browser, srv.base); console.log('PASS ' + name); pass++; }
    catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); }
  }
  console.log(pass + ' passed, ' + fail + ' failed');
  await browser.close(); srv.stop();
  process.exit(fail ? 1 : 0);
})();
