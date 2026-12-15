// On-Time step 3 in demo mode: Excuse (reason and note required), Remove Excuse, Set Result on a review day,
// excusing a day with nothing recorded, the Scorecard tab (counts by the counting rule, excused and test rows left
// out, the shadow label), one tech's month, CSV export, and phone / desktop layouts (js/ontime.js,
// js/demo/seed-ontime.js). Run: PORT=8864 node tests/ontime/scorecard-test.js [case,...]
// Screenshots: tests/ontime/shots/ (sc-*).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { startServer, supabaseHits, ERR_RE } = require('../demo/lib.js');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PORT = +(process.env.PORT || 8864);
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const WED = '2027-04-14', NOW = WED + 'T08:20';
const PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 900 };

async function open(browser, base, { viewport = DESK, theme = 'light', now = NOW } = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', colorScheme: theme, acceptDownloads: true });
  const requests = [], errors = [];
  ctx.on('request', r => requests.push(r.url()));
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (ERR_RE.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(base.replace(/\/$/, '') + '/?demo');
  await wait(page, 2200);
  await page.evaluate(({ now, theme }) => {
    HQDemo.ontimeNow = now; HQDemo.ontime.reseed();
    if (window.hhSetThemeMode) hhSetThemeMode(theme);
  }, { now, theme });
  await page.evaluate(() => goTo('ontime')); await wait(page, 1300);
  return { ctx, page, requests, errors, close: () => ctx.close() };
}
async function shot(page, name) { await wait(page, 250); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }
function clean(d, tag) {
  check(!supabaseHits(d.requests).length, tag + ': Supabase requests ' + supabaseHits(d.requests).slice(0, 3).join(' '));
  check(!d.errors.length, tag + ': errors ' + d.errors.join(' | '));
}
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const sheetOpen = (p) => p.evaluate(() => !!document.querySelector('.m3-sheet:not(.is-out)'));
async function topSheet(p) { const s = await p.$$('.m3-sheet:not(.is-out)'); return s[s.length - 1]; }
async function sheetSave(p) { const s = await topSheet(p); await (await s.$('.m3-btn.is-filled')).click(); await wait(p, 700); }
async function scoreTab(p) { await p.click('[data-ot-tab="score"]'); await wait(p, 900); }
// The counting rule, worked out independently from the demo store.
async function expected(p, month) {
  return p.evaluate((m) => {
    const out = {};
    HQDemo.store.hub_staff.filter(s => s.role === 'field' && s.active !== false).forEach(s => { out[s.user_id] = { on_time: 0, late: 0, wrong_location: 0, no_checkin: 0, review: 0, excused: 0 }; });
    HQDemo.store.hub_ontime_days.filter(d => !d.is_test && d.day.slice(0, 7) === m).forEach(d => {
      const c = out[d.staff_id] || (out[d.staff_id] = { on_time: 0, late: 0, wrong_location: 0, no_checkin: 0, review: 0, excused: 0 });
      const r = d.review_result || d.result;
      const f = d.excuse_reason ? 'excused' : (r === 'needs_review' || r === 'low_accuracy') ? 'review' : r;
      c[f]++;
    });
    Object.values(out).forEach(c => { c.late_starts = c.late + c.wrong_location + c.no_checkin; });
    return out;
  }, month);
}
async function shown(p) {
  return p.$$eval('tr[data-ot-tech], .ot-scc[data-ot-tech]', rows => Object.fromEntries(rows.map(r => {
    const o = {}; r.querySelectorAll('[data-ot-n]').forEach(c => { o[c.getAttribute('data-ot-n')] = +(c.querySelector('b') || c).textContent; });
    o.late_starts = +r.querySelector('[data-ot-late]').getAttribute('data-ot-late');
    return [r.getAttribute('data-ot-tech'), o];
  })));
}
function sameCounts(exp, got, tag) {
  const ids = Object.keys(exp);
  check(ids.length === Object.keys(got).length, tag + ': people ' + ids.length + ' vs ' + Object.keys(got).length);
  ids.forEach(id => ['on_time', 'late', 'wrong_location', 'no_checkin', 'review', 'excused', 'late_starts'].forEach(k => {
    check(got[id] && got[id][k] === exp[id][k], tag + ': ' + id + ' ' + k + ' expected ' + exp[id][k] + ' got ' + JSON.stringify(got[id]));
  }));
}

const CASES = {
  // Today board: Excuse a Late card (empty note refused), Remove Excuse, excuse a card with nothing yet, Set Result on
  // the Low GPS card.
  async board_excuse(browser, base) {
    const d = await open(browser, base, { viewport: PHONE });
    const p = d.page;
    const late = await p.$eval('.ot-pc[data-ot-tone="bad"]', el => el.getAttribute('data-ot-person'));
    await p.click(`.ot-pc[data-ot-person="${late}"] [data-ot-act="excuse"]`); await wait(p, 500);
    check(/Excuse This Day/.test(await (await topSheet(p)).innerText()), 'excuse sheet');
    await p.click('[data-ot-reason="weather"]');
    await sheetSave(p);
    check(await sheetOpen(p), 'saved with an empty note');
    check(await p.$eval('#ot-ex-note', el => el.getAttribute('aria-invalid')) === 'true', 'empty note not marked');
    check(await p.evaluate(u => !HQDemo.store.hub_ontime_days.find(x => x.staff_id === u && x.day === '2027-04-14').excuse_reason, late), 'excused without a note');
    await shot(p, 'sc-excuse-sheet-390-light');
    await p.fill('#ot-ex-note', 'Ice on the roads, office opened late');
    await sheetSave(p);
    check(!(await sheetOpen(p)), 'sheet still open after save');
    await wait(p, 500);
    const card = `.ot-pc[data-ot-person="${late}"]`;
    check(await p.$eval(card, el => el.getAttribute('data-ot-tone')) === 'exc', 'card not excused');
    check(/Excused: Weather Day · Ice on the roads/.test(await p.innerText(card)), 'excuse line: ' + await p.innerText(card));
    const row = await p.evaluate(u => HQDemo.store.hub_ontime_days.find(x => x.staff_id === u && x.day === '2027-04-14'), late);
    check(row.excuse_reason === 'weather' && row.excused_by && row.excused_at && /late|wrong_location/.test(row.result), 'stored excuse: ' + JSON.stringify(row));
    await shot(p, 'sc-board-excused-390-light');
    // Remove Excuse.
    await p.click(`${card} [data-ot-act="unexcuse"]`); await wait(p, 400);
    await p.click('.hq-dlg-ok'); await wait(p, 900);
    check(await p.$eval(card, el => el.getAttribute('data-ot-tone')) === 'bad', 'not back to late after Remove Excuse');
    check(await p.evaluate(u => HQDemo.store.hub_ontime_day_log.filter(x => x.staff_id === u).map(x => x.action).join(','), late) === 'excuse,unexcuse', 'log');
    // A card with nothing yet: excuse ahead (Approved Appointment).
    const idle = await p.$eval('.ot-pc[data-ot-tone="idle"]', el => el.getAttribute('data-ot-person'));
    await p.click(`.ot-pc[data-ot-person="${idle}"] [data-ot-act="excuse"]`); await wait(p, 500);
    check(/Nothing recorded yet/.test(await (await topSheet(p)).innerText()), 'no-row sheet text');
    await p.click('[data-ot-reason="appointment"]'); await p.fill('#ot-ex-note', 'Doctor visit, approved Monday');
    await sheetSave(p); await wait(p, 500);
    const r2 = await p.evaluate(u => HQDemo.store.hub_ontime_days.find(x => x.staff_id === u && x.day === '2027-04-14'), idle);
    check(r2 && r2.source === 'manual' && r2.result === 'no_checkin' && r2.excuse_reason === 'appointment', 'manual row: ' + JSON.stringify(r2));
    check(await p.$eval(`.ot-pc[data-ot-person="${idle}"]`, el => el.getAttribute('data-ot-tone')) === 'exc', 'no-row card not excused');
    // Set Result on the Low GPS card: Late, with a note (empty note refused first).
    const warn = await p.$eval('.ot-pc[data-ot-tone="warn"]', el => el.getAttribute('data-ot-person'));
    await p.click(`.ot-pc[data-ot-person="${warn}"] [data-ot-act="review"]`); await wait(p, 500);
    await p.click('[data-ot-res="late"]'); await sheetSave(p);
    check(await sheetOpen(p), 'review saved without a note');
    await p.fill('#ot-rv-note', 'Truck GPS shows 8:25 arrival');
    await sheetSave(p); await wait(p, 500);
    const r3 = await p.evaluate(u => HQDemo.store.hub_ontime_days.find(x => x.staff_id === u && x.day === '2027-04-14'), warn);
    check(r3.review_result === 'late' && r3.result === 'low_accuracy' && r3.reviewed_by, 'review stored: ' + JSON.stringify(r3));
    check(/Late, Reviewed/.test(await p.innerText(`.ot-pc[data-ot-person="${warn}"]`)), 'review badge');
    check(await noHScroll(p), 'board hscroll');
    await shot(p, 'sc-board-390-light');
    clean(d, 'board excuse'); await d.close();
  },

  // Scorecard: counts match the counting rule (excused and test rows out); the shadow label; excusing a day from a
  // tech's month changes the counts; shadow off hides the label.
  async scorecard_counts(browser, base) {
    const d = await open(browser, base);
    const p = d.page;
    await scoreTab(p);
    const txt = await p.innerText('#ontime-root');
    check(/April 2027/.test(txt), 'month label: ' + txt.slice(0, 300));
    check(await p.$('[data-ot-shadow]') && /Shadow, Not Counting/.test(txt), 'shadow label missing');
    const testRows = await p.evaluate(() => HQDemo.store.hub_ontime_days.filter(x => x.is_test && x.day.startsWith('2027-04')).map(x => x.staff_id));
    check(testRows.length >= 1, 'demo has no test row this month');
    let exp = await expected(p, '2027-04');
    check(Object.values(exp).some(c => c.excused > 0) && Object.values(exp).some(c => c.late_starts > 0), 'demo month too thin: ' + JSON.stringify(exp));
    sameCounts(exp, await shown(p), 'desktop');
    const listed = await p.$$eval('tr[data-ot-tech]', r => r.map(x => x.getAttribute('data-ot-tech')));
    testRows.forEach(id => check(!listed.includes(id), 'test-only person listed: ' + id));
    check(await noHScroll(p), 'desktop hscroll');
    await shot(p, 'sc-scorecard-1440-light');
    // A tech's month: excuse a late day there.
    const tech = await p.evaluate(() => {
      const d = HQDemo.store.hub_ontime_days.find(x => !x.is_test && x.result === 'late' && !x.excuse_reason && x.day < '2027-04-14' && x.day >= '2027-04-01');
      return d && { id: d.staff_id, day: d.day };
    });
    check(tech, 'no late day to excuse');
    await p.click(`tr[data-ot-tech="${tech.id}"] .ot-sclink`); await wait(p, 900);
    const sheet = await topSheet(p);
    const st = await sheet.innerText();
    check(/April 2027/.test(st) && /Excused: Weather Day/.test(st) && /Ice on the roads/.test(st) && /by /.test(st), 'detail sheet: ' + st.slice(0, 500));
    await shot(p, 'sc-detail-1440-light');
    await p.click(`[data-ot-dd="${tech.day}"] [data-ot-act="excuse"]`); await wait(p, 500);
    await p.click('[data-ot-reason="job_changed"]'); await p.fill('#ot-ex-note', 'First job moved to the afternoon');
    await sheetSave(p); await wait(p, 900);
    check(await p.$eval(`[data-ot-dd="${tech.day}"]`, el => el.getAttribute('data-ot-final')) === 'excused', 'detail day not excused');
    check(/First Job Canceled or Moved/.test(await p.innerText(`[data-ot-dd="${tech.day}"]`)), 'detail excuse text');
    await p.keyboard.press('Escape'); await wait(p, 600);
    exp = await expected(p, '2027-04');
    sameCounts(exp, await shown(p), 'after excuse');
    // Previous month: nothing recorded.
    await p.click('[data-ot-mon="-1"]'); await wait(p, 800);
    check(/March 2027/.test(await p.innerText('#ontime-root')), 'previous month');
    await p.click('[data-ot-mon="0"]'); await wait(p, 800);
    check(/April 2027/.test(await p.innerText('[data-ot-monl]')), 'this month');
    // Shadow off: no label.
    await p.evaluate(async () => { const c = HQDemo.makeClient(HQDemo.store, HQDemo.store.hub_staff.find(s => s.role === 'admin')); await c.rpc('hub_ontime_settings_set', { p: { shadow_mode: false } }); hqOnTimeBoard.reloadScore(); });
    await wait(p, 800);
    check(!(await p.$('[data-ot-shadow]')), 'shadow label still shown with shadow off');
    clean(d, 'scorecard'); await d.close();
  },

  // CSV export: Export CSV downloads one row per tech with Title Case headers; Export Days one row per recorded day.
  async csv_export(browser, base) {
    const d = await open(browser, base);
    const p = d.page;
    await scoreTab(p);
    let [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-ot-csv="score"]')]);
    check(dl.suggestedFilename() === 'on-time-scorecard-2027-04.csv', 'file name ' + dl.suggestedFilename());
    let text = fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '');
    let lines = text.trim().split(/\r\n/);
    check(lines[0] === 'Tech,Month,On Time,Late,Wrong Location,No Check-In,Needs Review,Excused,Late Starts,Late Start Limit,Loses Bonus,Days Recorded,Shadow Mode', 'header: ' + lines[0]);
    const exp = await expected(p, '2027-04');
    const names = await p.evaluate(() => Object.fromEntries(HQDemo.store.hub_staff.map(s => [s.user_id, s.display_name])));
    check(lines.length - 1 === Object.keys(exp).length, 'rows ' + (lines.length - 1));
    Object.entries(exp).forEach(([id, c]) => {
      const want = [names[id], 'April 2027', c.on_time, c.late, c.wrong_location, c.no_checkin, c.review, c.excused, c.late_starts, 2].join(',');
      check(lines.some(l => l.startsWith(want + ',')), 'csv row for ' + names[id] + ': want ' + want + '\n' + text);
    });
    check(lines.slice(1).every(l => l.endsWith(',Yes, Not Counting') || l.endsWith(',"Yes, Not Counting"')), 'shadow column');
    [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-ot-csv="days"]')]);
    check(dl.suggestedFilename() === 'on-time-days-2027-04.csv', 'days file name');
    text = fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '');
    lines = text.trim().split(/\r\n/);
    check(/^Tech,Date,Recorded Result,Counts As,Late Start,Check-In Time,Place/.test(lines[0]), 'days header: ' + lines[0]);
    const nDays = await p.evaluate(() => HQDemo.store.hub_ontime_days.filter(x => !x.is_test && x.day.startsWith('2027-04')).length);
    check(lines.length - 1 === nDays, 'days rows ' + (lines.length - 1) + ' vs ' + nDays);
    check(lines.some(l => /,Excused,No,/.test(l) && /Weather Day,"?Ice on the roads/.test(l)), 'excused day in the days CSV: ' + lines.filter(l => /Weather/.test(l)).slice(0, 2).join(' / '));
    check(!/—/.test(text), 'em dash in CSV');
    clean(d, 'csv'); await d.close();
  },

  // Layouts: phone 390 (cards) and desktop 1440 (table), light and dark: no horizontal overflow on the scorecard,
  // the detail sheet and the excuse sheet.
  async layouts(browser, base) {
    for (const [vp, w] of [[PHONE, 390], [DESK, 1440]]) {
      for (const theme of ['light', 'dark']) {
        const d = await open(browser, base, { viewport: vp, theme });
        const p = d.page;
        await scoreTab(p);
        check(await p.$(w === 390 ? '.ot-scc' : 'table.ot-sct'), w + ' layout element');
        check(await noHScroll(p), w + ' ' + theme + ' hscroll scorecard');
        await p.evaluate(() => window.scrollTo(0, 0));
        await shot(p, 'sc-scorecard-' + w + '-' + theme);
        const first = await p.$eval('[data-ot-tech]', el => el.getAttribute('data-ot-tech'));
        await p.click(w === 390 ? `.ot-scc[data-ot-tech="${first}"]` : `tr[data-ot-tech="${first}"] .ot-sclink`); await wait(p, 900);
        check(await p.$('.ot-ddl'), 'detail list');
        check(await noHScroll(p), w + ' ' + theme + ' hscroll detail');
        const over = await p.evaluate(() => { const s = [...document.querySelectorAll('.m3-sheet:not(.is-out)')].pop(); return s.scrollWidth > s.clientWidth + 1; });
        check(!over, w + ' ' + theme + ' detail sheet overflows');
        await shot(p, 'sc-detail-' + w + '-' + theme);
        await p.click('.ot-dd [data-ot-act="excuse"]'); await wait(p, 600);
        check(await noHScroll(p), w + ' ' + theme + ' hscroll excuse sheet');
        await shot(p, 'sc-excuse-' + w + '-' + theme);
        clean(d, 'layout ' + w + ' ' + theme); await d.close();
      }
    }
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
