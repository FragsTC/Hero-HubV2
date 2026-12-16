// Weekly summary (js/digest.js), against a faked database.
// Run: BASE=http://127.0.0.1:8802/ node tests/digest/digest-test.js [case,...]
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
const VP = { phone: { width: 390, height: 844 }, small: { width: 375, height: 812 }, tablet: { width: 768, height: 1024 }, laptop: { width: 1024, height: 800 }, mid: { width: 1280, height: 900 }, desktop: { width: 1440, height: 1000 } };
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function monday(off) { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + off); return key(d); }
const add = (k, n) => { const p = k.split('-').map(Number); return key(new Date(p[0], p[1] - 1, p[2] + n, 12)); };
const WS = monday(-7), NS = monday(0);

function digest(over = {}) {
  return Object.assign({
    week_start: WS, week_end: add(WS, 6), next_start: NS, next_end: add(NS, 6),
    upsells: { approved: 9, amount: 1240, pending: 2 },
    inspections: { due_day: 'Monday', done: 4, needed: 5, failed: 1, late: 1, missed: 1, out_of_service: 0,
      missed_list: [{ truck: 'Truck 5', date: WS }],
      trucks: [
        { truck: 'Truck 1', status: 'passed', date: WS, by: 'James Schott', history: ['passed', 'passed', 'failed', 'passed', 'passed', 'passed', 'passed', 'passed'] },
        { truck: 'Truck 2', status: 'late', date: add(WS, 2), by: 'Dana Ortiz', history: ['passed', 'passed', 'passed', 'late', 'passed', 'passed', 'missed', 'passed'] },
        { truck: 'Truck 3', status: 'failed', date: WS, by: 'Sam Cole', history: ['idle', 'passed', 'passed', 'passed', 'failed', 'passed', 'passed', 'passed'] },
        { truck: 'Truck 4', status: 'passed', date: WS, by: 'Marcus Lee', history: ['passed', 'passed', 'passed', 'passed', 'passed', 'passed', 'passed', 'passed'] },
        { truck: 'Truck 5', status: 'missed', date: null, by: null, history: ['idle', 'idle', 'passed', 'missed', 'passed', 'passed', 'late', 'passed'] },
        { truck: 'Truck 6', status: 'idle', date: null, by: null, history: ['idle', 'idle', 'idle', 'idle', 'passed', 'idle', 'idle', 'idle'] }
      ] },
    repairs: { open: 2 }, pw: { hours: 61.5, truck_days: 9 }, washers: { overdue: 1, due_soon: 1, unset: 1 },
    time_off: [{ name: 'Dana Ortiz', dates: [add(NS, 1), add(NS, 2)] }, { name: 'Marcus Lee', dates: [add(NS, 4)] }, { name: 'Ari Patel', dates: [add(NS, 5), add(NS, 6)] }],
    tools: { overdue: 2, list: [{ tag: 'P-30', asset: 'Water-fed pole, 30 ft', employee: 'Sam Cole', since: add(NS, -9) }, { tag: 'L-3', asset: 'Extension ladder', employee: 'Marcus Lee', since: add(NS, -3) }] }
  }, over);
}
const PW = [
  { truck: 'Truck 1', key: 'TRUCK 1', meter: 1284, interval: 50, serviced_on: '2026-10-28', serviced_meter: 1240, since: 44, has_service: true },
  { truck: 'Truck 2', key: 'TRUCK 2', meter: 972, interval: 40, serviced_on: '2026-11-06', serviced_meter: 941, since: 31, has_service: true },
  { truck: 'Truck 3', key: 'TRUCK 3', meter: 1519, interval: 60, serviced_on: '2026-10-21', serviced_meter: 1456, since: 63, has_service: true },
  { truck: 'Truck 4', key: 'TRUCK 4', meter: 406, interval: null, serviced_on: null, serviced_meter: null, since: 406, has_service: false },
  { truck: 'Truck 5', key: 'TRUCK 5', meter: null, interval: 50, serviced_on: null, serviced_meter: null, since: null, has_service: false }
];
const pwWith = (truck, patch) => PW.map(w => w.truck === truck ? Object.assign({}, w, patch) : w);

async function open(browser, { viewport = VP.desktop, theme = null, rpc = {}, reduce = false } = {}) {
  const fx = { staff: [], tables: {}, rpc: Object.assign({ hub_weekly_digest: { data: digest() }, hub_pw_service_status: { data: PW } }, rpc) };
  const s = await signedInPage(browser, { role: 'admin', viewport, theme, fixtures: fx, init: reduce ? null : null });
  if (reduce) await s.page.emulateMedia({ reducedMotion: 'reduce' });
  await s.page.evaluate(() => goTo('digest'));
  // Phones open on the mockup's hero, tiles and Tech of the week (.pgm, checked in phone_light); the cards below sit
  // behind the "More this week" row. These cases drive those cards, so show them on phones.
  if (viewport.width < 1024) await s.page.addStyleTag({ content: '#digest-root > .dg-head { display: flex !important; } #digest-root > .dg-g { display: grid !important; } #digest-root > .dg-msg { display: flex !important; } #digest-root > .pgm { display: none !important; }' });
  await wait(s.page, 1300);
  return s;
}
const rpcs = (p, name) => p.evaluate((n) => window.__bdCalls.filter(c => c.kind === 'rpc' && c.name === n).map(c => c.args), name);
// Full-page shots: grow the viewport first (Playwright's fullPage capture replays the screen's entrance animation).
async function shot(p, name) {
  const vp = p.viewportSize(), h = await p.evaluate(() => document.documentElement.scrollHeight);
  await p.setViewportSize({ width: vp.width, height: Math.max(vp.height, h) }); await wait(p, 900);
  await p.screenshot({ path: path.join(SHOTS, name) }); await p.setViewportSize(vp);
}
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const txt = (p, sel) => p.$eval(sel, e => e.innerText.replace(/\s+/g, ' ')).catch(() => '');

const CASES = {
  async desktop_light(browser) {
    const s = await open(browser); const p = s.page;
    const info = await p.evaluate(() => ({
      kpis: [...document.querySelectorAll('.dg-kpi')].map(k => k.innerText.replace(/\s+/g, ' ')),
      rows: document.querySelectorAll('.dg-tst').length,
      chips: [...document.querySelectorAll('.dg-tst')].map(k => k.innerText.replace(/\s+/g, ' ')),
      sq: [...document.querySelectorAll('.dg-h8')].map(h => h.children.length),
      hist: getComputedStyle(document.querySelector('.dg-h8')).display,
      pw: document.querySelectorAll('.dg-pw').length,
      svc: [...document.querySelectorAll('[data-dg=svc]')].map(b => b.dataset.k),
      gantt: getComputedStyle(document.querySelector('.dg-gantt')).display,
      bars: document.querySelectorAll('.dg-bar').length,
      tools: document.querySelectorAll('#digest-root .dg-c5 .dg-list li').length
    }));
    check(info.kpis.length === 4, 'kpis ' + info.kpis.length);
    check(/\$1,240/.test(info.kpis[0]) && /2 waiting/.test(info.kpis[0]), 'upsell kpi ' + info.kpis[0]);
    check(/Trucks inspected 4 1 left of 5 trucks · Truck 5 not done/.test(info.kpis[1]), 'insp kpi ' + info.kpis[1]);
    check(/Open truck repairs/.test(info.kpis[2]) && /\b2\b/.test(info.kpis[2]), 'repairs kpi ' + info.kpis[2]);
    check(/Washer oil changes due 2 1 overdue 1 overdue · 1 due soon/.test(info.kpis[3]), 'washer kpi ' + info.kpis[3]);
    check(!/Pressure washer hours/.test(info.kpis.join()), 'old PW hours KPI still there');
    check(info.rows === 6 && info.sq.every(n => n === 8) && info.hist !== 'none', 'rows ' + JSON.stringify(info));
    check(/Passed Mon · James Schott/.test(info.chips[0]) && /Late Wed, was due Monday · Dana Ortiz/.test(info.chips[1]) && /Failed/.test(info.chips[2]) && /Missed/.test(info.chips[4]) && /Didn’t run/.test(info.chips[5]), 'chips ' + info.chips.join('|'));
    check(/4 of 5 done/.test(await txt(p, '.dg-c7 .dg-ch')), 'done count');
    check(info.pw === 5 && info.svc.join() === 'Truck 1,Truck 3', 'pw ' + JSON.stringify(info));
    const cells = await p.$$eval('.dg-pw', c => c.map(x => x.innerText.replace(/\s+/g, ' ')));
    check(/3 h over/.test(cells[2]) && /6 h to service/.test(cells[0]) && /Every 50 h/.test(cells[0]), 'cells ' + cells.join('|'));
    check(/Set interval/.test(cells[3]) && /no interval/.test(cells[3]), 'unset cell ' + cells[3]);
    check(/No hours logged yet/.test(cells[4]) && /no hours/.test(cells[4]), 'no readings cell ' + cells[4]);
    const note = await txt(p, '#dg-pw-note');
    check(/1 overdue/.test(note) && /1 due soon/.test(note) && /Truck 3 and Truck 1 need an oil change/.test(note) && /Truck 4 has no oil change interval yet/.test(note), 'note ' + note);
    check(info.gantt !== 'none' && info.bars === 3 && info.tools === 2, 'off/tools ' + JSON.stringify(info));
    check(/Off this week/.test(await txt(p, '#digest-root')), 'off title');
    check(await noHScroll(p), 'horizontal scroll');
    await shot(p, 'desktop-1440-light.png');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async widths(browser) {
    for (const vp of ['small', 'phone', 'tablet', 'laptop', 'mid']) {
      const s = await open(browser, { viewport: VP[vp] }); const p = s.page;
      check(await noHScroll(p), vp + ' horizontal scroll');
      const clip = await p.evaluate(() => [...document.querySelectorAll('.dg-pill, .dg-pwi, .dg-ch h3, .dg-tn, .dg-ring-in b')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.innerText));
      check(!clip.length, vp + ' clipped ' + clip.join('|'));
      const out = await p.evaluate(() => [...document.querySelectorAll('.dg-card *')].filter(e => { const c = e.closest('.dg-card').getBoundingClientRect(), r = e.getBoundingClientRect(); return r.width && (r.right > c.right - 4 || r.left < c.left + 4); }).map(e => e.className.baseVal === undefined ? e.className : 'svg'));
      check(!out.length, vp + ' sticks out of its card ' + out.slice(0, 5).join('|'));
      if (vp === 'tablet' || vp === 'laptop') await shot(p, vp + '-light.png');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async phone_light(browser) {
    const s = await open(browser, { viewport: VP.phone }); const p = s.page;
    const info = await p.evaluate(() => ({
      hist: getComputedStyle(document.querySelector('.dg-h8')).display,
      gantt: getComputedStyle(document.querySelector('.dg-gantt')).display,
      list: getComputedStyle(document.querySelector('.dg-offl')).display,
      offl: [...document.querySelectorAll('.dg-offl li')].map(l => l.innerText.replace(/\s+/g, ' '))
    }));
    check(info.hist === 'none' && info.gantt === 'none' && info.list !== 'none', 'phone layout ' + JSON.stringify(info));
    // The phone blocks: the week's upsells in the hero, week chips, three tiles.
    const pm = await p.evaluate(() => ({ hero: document.querySelector('#digest .pgh').textContent.replace(/\s+/g, ' '), chips: [...document.querySelectorAll('#digest-root .pgm-chips button')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')),
      head: (document.querySelector('#digest-root .dg-pc-wk .pc-h') || {}).textContent, legend: [...document.querySelectorAll('#digest-root .dg-pc-wk .pc-lg > span')].map(c => c.textContent), bars: document.querySelectorAll('#digest .pgm-hb .hq-daynums > *, #digest .hq-daynums.pgm-hb > *').length }));
    check(/sent Mondays 8:00/i.test(pm.hero) && /\$1,240/.test(pm.hero) && pm.bars === 5, 'phone hero ' + JSON.stringify(pm));
    check(JSON.stringify(pm.chips) === JSON.stringify(['Last week*', 'Week before']) && pm.head === '4 of 5 trucks inspected' && JSON.stringify(pm.legend) === JSON.stringify(['1 left to inspect', '2 open repairs', '1 oil change overdue, 1 due soon']), 'phone week card ' + JSON.stringify(pm));
    check(/Dana Ortiz Tue – Wed 2 days/.test(info.offl[0]) && /Marcus Lee Fri 1 day/.test(info.offl[1]), 'off list ' + info.offl.join('|'));
    check(await noHScroll(p), 'horizontal scroll');
    await shot(p, 'phone-390-light.png');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async dark(browser) {
    for (const vp of ['phone', 'desktop']) {
      const s = await open(browser, { viewport: VP[vp], theme: 'dark' }); const p = s.page;
      check(await p.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'not dark');
      check(await noHScroll(p), 'horizontal scroll');
      await shot(p, (vp === 'phone' ? 'phone-390' : 'desktop-1440') + '-dark.png');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async no_trucks(browser) {
    const d = digest({ repairs: null, inspections: { due_day: 'Monday', done: 0, needed: 0, failed: 0, late: 0, missed: 0, out_of_service: 0, missed_list: [], trucks: [] }, time_off: [], tools: { overdue: 0, list: [] } });
    const s = await open(browser, { rpc: { hub_weekly_digest: { data: d }, hub_pw_service_status: { data: [] } } }); const p = s.page;
    const t = await txt(p, '#digest-root');
    check(await p.$$eval('.dg-kpi', k => k.length) === 3, 'repairs KPI should be left out');
    check(/No trucks to show/.test(t) && /No washers yet/.test(t) && /Nobody’s off/.test(t) && /Every tool is back/.test(t), 'empty states ' + t);
    check(/No trucks ran/.test(await txt(p, '.dg-kpi:nth-child(2)')), 'insp kpi empty');
    check(/No washers/.test(await txt(p, '.dg-kpi:nth-child(3)')), 'washer kpi empty');
    await shot(p, 'empty-desktop.png');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async edit_interval(browser) {
    const s = await open(browser, { rpc: { hub_pw_service_save: { seq: [{ data: pwWith('Truck 4', { interval: 450 }) }, { data: PW }] } } }); const p = s.page;
    await p.click('[data-dg=iv][data-k="Truck 4"]'); await wait(p, 100);
    check(await p.evaluate(() => document.activeElement && document.activeElement.matches('.dg-pwin input')), 'input not focused');
    await p.fill('.dg-pwin input', '450'); await p.keyboard.press('Enter'); await wait(p, 400);
    const a = await rpcs(p, 'hub_pw_service_save');
    check(a.length === 1 && a[0].p_truck === 'Truck 4' && a[0].p_interval === 450 && a[0].p_set_interval === true && a[0].p_set_service === false && a[0].p_log_service === false, 'save args ' + JSON.stringify(a));
    const cell = await txt(p, '.dg-pw[data-k="Truck 4"]');
    check(/Every 450 h/.test(cell) && /44 h to service/.test(cell), 'cell after save ' + cell);
    check(/oil change set to every 450 h/.test(await txt(p, '.m3-snack')), 'snack');
    await p.screenshot({ path: path.join(SHOTS, 'interval-saved.png') });
    await p.click('.m3-snack-a'); await wait(p, 400);
    const b = await rpcs(p, 'hub_pw_service_save');
    check(b.length === 2 && b[1].p_truck === 'Truck 4' && b[1].p_interval === null && b[1].p_set_interval === true, 'undo args ' + JSON.stringify(b[1]));
    check(/Set interval/.test(await txt(p, '.dg-pw[data-k="Truck 4"]')), 'undo did not restore');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async invalid_interval(browser) {
    const s = await open(browser, { viewport: VP.phone }); const p = s.page;
    await p.click('[data-dg=iv][data-k="Truck 1"]'); await wait(p, 100);
    check(await p.inputValue('.dg-pwin input') === '50', 'prefill');
    await p.fill('.dg-pwin input', ''); await p.click('[data-dg=iv-save]'); await wait(p, 150);
    check(await p.$('.dg-pwin input.bad') && /Enter the hours/.test(await txt(p, '.dg-pwerr')), 'blank not rejected');
    await p.fill('.dg-pwin input', '0'); await p.keyboard.press('Enter'); await wait(p, 150);
    check(await p.$('.dg-pwin input.bad') && /between 1 and 9999/.test(await txt(p, '.dg-pwerr')), 'zero not rejected');
    await p.screenshot({ path: path.join(SHOTS, 'interval-invalid-phone.png') });
    check((await rpcs(p, 'hub_pw_service_save')).length === 0, 'invalid input saved');
    await p.keyboard.press('Escape'); await wait(p, 150);
    check(!(await p.$('.dg-pwin')) && /Every 50 h/.test(await txt(p, '.dg-pw[data-k="Truck 1"]')), 'escape did not cancel');
    check(await p.evaluate(() => document.activeElement && document.activeElement.matches('.dg-pwi')), 'focus not returned');
    // A save the database refuses keeps the editor open with an error snackbar.
    await p.evaluate(() => { window.__bdFx.rpc.hub_pw_service_save = { error: { message: 'Only managers can change washer service.' } }; });
    await p.click('[data-dg=iv][data-k="Truck 1"]'); await p.fill('.dg-pwin input', '55'); await p.keyboard.press('Enter'); await wait(p, 300);
    check(await p.$('.dg-pwin') && /Only managers/.test(await txt(p, '.m3-snack')), 'save error not shown');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async log_service(browser) {
    const s = await open(browser, { rpc: { hub_pw_service_save: { seq: [{ data: pwWith('Truck 3', { serviced_on: '2026-12-04', serviced_meter: 1519, since: 0 }) }, { data: PW }] } } }); const p = s.page;
    await p.click('[data-dg=svc][data-k="Truck 3"]'); await wait(p, 400);
    const a = await rpcs(p, 'hub_pw_service_save');
    check(a.length === 1 && a[0].p_truck === 'Truck 3' && a[0].p_log_service === true && a[0].p_set_interval === false, 'log args ' + JSON.stringify(a));
    const cell = await txt(p, '.dg-pw[data-k="Truck 3"]');
    check(/60 h to service/.test(cell) && !/Log service/.test(cell), 'cell after log ' + cell);
    check(/0 overdue|1 due soon/.test(await txt(p, '#dg-pw-note')) && !/overdue/.test(await txt(p, '#dg-pw-note')), 'note after log ' + await txt(p, '#dg-pw-note'));
    check(/washer service logged/.test(await txt(p, '.m3-snack')), 'snack');
    await p.click('.m3-snack-a'); await wait(p, 400);
    const b = await rpcs(p, 'hub_pw_service_save');
    check(b[1].p_truck === 'Truck 3' && b[1].p_set_service === true && b[1].p_serviced_on === '2026-10-21' && b[1].p_serviced_meter === 1456 && b[1].p_log_service === false, 'undo args ' + JSON.stringify(b[1]));
    check(/3 h over/.test(await txt(p, '.dg-pw[data-k="Truck 3"]')), 'undo did not restore');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async loading_error_week(browser) {
    const s = await open(browser, { rpc: { hub_weekly_digest: { seq: [{ data: digest(), delay: 0 }, { data: digest(), delay: 900 }, { error: { message: 'The weekly summary is for managers.' } }, { data: digest() }] } } }); const p = s.page;
    await p.click('[data-dg=wk][data-d="-1"]'); await wait(p, 200);
    check(await p.$('.dg-g[aria-busy="true"] .dg-skel'), 'no loading skeleton');
    const a = await rpcs(p, 'hub_weekly_digest');
    check(a[a.length - 1].p_week_start === add(WS, -7), 'earlier week arg ' + JSON.stringify(a));
    await wait(p, 1100);
    check(/2 weeks ago/.test(await txt(p, '.dg-week-t')), 'week label');
    await p.click('[data-dg=wk][data-d="1"]'); await wait(p, 300);
    check(/Couldn’t load the summary/.test(await txt(p, '#digest-root')) && /for managers/.test(await txt(p, '#digest-root')), 'error state');
    await p.screenshot({ path: path.join(SHOTS, 'error-desktop.png') });
    await p.click('[data-dg=retry]'); await wait(p, 900);
    check(await p.$$eval('.dg-kpi', k => k.length) === 4, 'retry did not load');
    check(await p.$eval('[data-dg=wk][data-d="1"]', b => !b.disabled), 'later arrow on last week');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async washer_error(browser) {
    const s = await open(browser, { reduce: true, rpc: { hub_pw_service_status: { error: { message: 'Sign in first.' } } } }); const p = s.page;
    check(/Couldn’t load washer service/.test(await txt(p, '#dg-pw-card')), 'washer error');
    check(/Washer oil changes due/.test(await txt(p, '#digest-root')), 'washer KPI falls back to digest');
    await p.evaluate(() => { window.__bdFx.rpc.hub_pw_service_status = { data: [] }; });
    await p.click('[data-dg=pw-retry]'); await wait(p, 300);
    check(/No washers yet/.test(await txt(p, '#dg-pw-card')), 'retry washer');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  }
};
if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + e.message.split('\n')[0]); failed++; }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
