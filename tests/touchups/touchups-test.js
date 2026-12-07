// Touch-ups UI (js/touchups.js), against a faked hub_callbacks table. Run: BASE=http://127.0.0.1:8821/ node tests/touchups/touchups-test.js [case,...]
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage, VP } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const T2 = '22222222-0000-0000-0000-000000000002', T3 = '33333333-0000-0000-0000-000000000003';
const STAFF = [
  { user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true, email: 'tim@hero-hub.test' },
  { user_id: T2, display_name: 'Dylan Harris', role: 'field', active: true, email: 'dylan@hero-hub.test' },
  { user_id: T3, display_name: 'Ryan Sheridan', role: 'field', active: true, email: 'ryan@hero-hub.test' }
];
function day(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
const A = 'a0000000-0000-0000-0000-000000000001', B = 'a0000000-0000-0000-0000-000000000002', C = 'a0000000-0000-0000-0000-000000000003', D = 'a0000000-0000-0000-0000-000000000004';
function rowsFx() {
  const mk = (id, data, ago) => ({ id, created_by: 'u1', created_by_name: 'Tim Cook', created_at: new Date(Date.now() - ago * 864e5).toISOString(), data });
  return [
    mk(A, { customer: 'Linda Johnson', miss: ['streaks'], missNames: ['Streaks'], issue: 'Back sliders streaky', source: 'cc', jobDate: day(0), reported: day(-3), crew: [T2], crewNames: ['Dylan Harris'], status: 'open', verdict: '', photos: [] }, 3),
    mk(B, { customer: 'Oak Ridge Church', miss: ['screens'], missNames: ['Screens'], issue: '', source: 'call', jobDate: day(-2), reported: day(0), crew: [T3], crewNames: ['Ryan Sheridan'], status: 'open', verdict: '', photos: [] }, 0),
    mk(C, { customer: 'Main St Offices', miss: ['sills', 'missed'], missNames: ['Sills', 'Missed windows'], issue: '', source: 'text', jobDate: day(-6), reported: day(-5), crew: [T2, T3], crewNames: ['Dylan Harris', 'Ryan Sheridan'], status: 'scheduled', schedDate: day(2), schedWho: 'Dylan Harris', verdict: 'our', photos: [] }, 5),
    mk(D, { customer: 'Hillcrest Apts', miss: ['gutters'], missNames: ['Gutters'], issue: '', source: 'mail', jobDate: day(-10), reported: day(-9), crew: [T3], crewNames: ['Ryan Sheridan'], status: 'fixed', fixedOn: day(-7), verdict: 'not', photos: [] }, 9)
  ];
}
async function setup(browser, { role = 'admin', uid = 'u1', name = 'Tim Cook', viewport = VP.phone, theme = null, rows = null } = {}) {
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { staff: STAFF, tables: {}, rpc: {} } });
  await s.page.evaluate(({ rows, uid, name, role }) => {
    window.__tuRows = rows; window.__tuCalls = [];
    const orig = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (t !== 'hub_callbacks') return orig(t);
      const q = { _op: 'select' };
      ['select', 'order', 'limit'].forEach(k => { q[k] = () => q; });
      q.update = (v) => { q._op = 'update'; q._v = v; return q; };
      q.delete = () => { q._op = 'delete'; return q; };
      q.insert = (v) => { window.__tuCalls.push({ op: 'insert', v: JSON.parse(JSON.stringify(v)) }); window.__tuRows.unshift({ id: v.id, created_by: uid, created_by_name: name, created_at: new Date().toISOString(), data: v.data }); return Promise.resolve({ data: null, error: null }); };
      q.eq = (k, id) => { q._id = id; return q; };
      q.then = (r, j) => {
        if (q._op === 'update') { window.__tuCalls.push({ op: 'update', id: q._id, v: JSON.parse(JSON.stringify(q._v)) }); const x = window.__tuRows.find(y => y.id === q._id); if (x) x.data = q._v.data; }
        if (q._op === 'delete') { window.__tuCalls.push({ op: 'delete', id: q._id }); window.__tuRows = window.__tuRows.filter(y => y.id !== q._id); }
        return Promise.resolve({ data: q._op === 'select' ? JSON.parse(JSON.stringify(window.__tuRows)) : null, error: null }).then(r, j);
      };
      return q;
    };
    hh50PersistUser({ uid, username: name, email: 'x@hero-hub.test', role });
  }, { rows: rows || rowsFx(), uid, name, role });
  await s.page.evaluate(() => { goTo('touchups'); return window.hqTouchups.reload(); });
  await wait(s.page, 600);
  return s;
}
const calls = (p) => p.evaluate(() => window.__tuCalls);
const VPX = { ...VP, duoF: { width: 453, height: 667 }, duoU: { width: 1000, height: 703 }, ipad: { width: 820, height: 1180 }, wide: { width: 1440, height: 900 } };
async function pickDay(p, id, k) {
  await p.click('#' + id + '-show'); await wait(p, 200);
  if (!(await p.$('#' + id + '-cal [data-hdp="' + k + '"]'))) { await p.click('#' + id + '-cal [data-hdp-step="1"]'); await wait(p, 150); }
  await p.click('#' + id + '-cal [data-hdp="' + k + '"]'); await wait(p, 200);
  check((await p.$eval('#' + id, e => e.value)) === k, id + ' value not set');
  check(await p.$eval('#' + id + '-cal', e => e.hidden), id + ' calendar did not close');
}
const sheetBtn = (p, label) => p.locator('.hh-sheet button, [role="dialog"] button').filter({ hasText: new RegExp('^' + label + '$') }).last();

const CASES = {
  async manager_list(browser) {
    const s = await setup(browser, { viewport: VPX.wide });
    const t = await s.page.evaluate(() => document.querySelector('#touchups-root').innerText);
    check(/Linda Johnson/.test(t) && /Oak Ridge Church/.test(t), 'open rows missing');
    check(!/Hillcrest Apts/.test(t.split('Last 30 days')[0]), 'fixed row shows in the open tab');
    check(/Last 30 days/.test(t), 'patterns missing');
    const n = await s.page.evaluate(() => (document.querySelector('[data-go="touchups"] .m-nav-badge') || {}).textContent || '');
    check(/^\s*2\s*$/.test(n), 'nav badge should be 2 open, got "' + n + '"');
    await s.page.screenshot({ path: path.join(SHOTS, 'mgr-desktop.png') });
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async log_one(browser) {
    const s = await setup(browser, { viewport: VPX.phone });
    await s.page.evaluate(() => window.hqTouchups.add()); await wait(s.page, 600);
    await s.page.fill('#tu-customer', 'Test Customer');
    await sheetBtn(s.page, 'Log touch-up').click(); await wait(s.page, 300);
    check(!(await calls(s.page)).length, 'logged without a miss');
    await s.page.click('#tu-miss [data-v="screens"]');
    await sheetBtn(s.page, 'Log touch-up').click(); await wait(s.page, 300);
    check(!(await calls(s.page)).length, 'logged without an address');
    await s.page.fill('#tu-address', '412 Oak St, Raleigh');
    await s.page.click('#tu-job-show'); await wait(s.page, 300);
    await s.page.screenshot({ path: path.join(SHOTS, 'log-calendar.png') });
    await s.page.click('#tu-job-show'); await wait(s.page, 100);
    await pickDay(s.page, 'tu-job', day(0));
    const bg = await s.page.evaluate(() => [getComputedStyle(document.querySelector('#tu-miss [data-v="screens"]')).backgroundColor, getComputedStyle(document.querySelector('#tu-miss [data-v="streaks"]')).backgroundColor]);
    check(bg[0] !== bg[1], 'picked chip does not look picked ' + bg.join(' vs '));
    await s.page.click('#tu-src [data-v="cc"]');
    await s.page.waitForSelector('#tu-crew [data-v="' + T2 + '"]');
    await s.page.click('#tu-crew [data-v="' + T2 + '"]');
    await s.page.screenshot({ path: path.join(SHOTS, 'log-phone.png') });
    await sheetBtn(s.page, 'Log touch-up').click(); await wait(s.page, 800);
    const c = (await calls(s.page)).find(x => x.op === 'insert');
    check(c && c.v.data.customer === 'Test Customer' && c.v.data.address === '412 Oak St, Raleigh' && c.v.data.jobDate === day(0) && c.v.data.miss[0] === 'screens' && c.v.data.crew[0] === T2 && c.v.data.status === 'open' && c.v.data.source === 'cc', 'insert wrong ' + JSON.stringify(c));
    check(/Test Customer/.test(await s.page.innerText('#touchups-root')), 'new row not shown');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async schedule_verdict_fix(browser) {
    const s = await setup(browser, { viewport: VPX.duoU });
    await s.page.click('[data-tu-open="' + A + '"]'); await wait(s.page, 600);
    await s.page.screenshot({ path: path.join(SHOTS, 'detail-duo-unfolded.png') });
    await s.page.click('[data-tu-v="not"]');
    await pickDay(s.page, 'tu-sched', day(3));
    check(await s.page.$eval('#tu-sched-show', e => e.value.length > 5), 'return visit not shown');
    await sheetBtn(s.page, 'Save').click(); await wait(s.page, 600);
    let u = (await calls(s.page)).filter(x => x.op === 'update').pop();
    check(u && u.id === A && u.v.data.status === 'scheduled' && u.v.data.verdict === 'not' && u.v.data.schedDate === day(3), 'schedule wrong ' + JSON.stringify(u));
    await s.page.evaluate(() => window.hqTouchups.reload()); await wait(s.page, 300);
    await s.page.evaluate((id) => window.hqTouchups.open(id), A); await wait(s.page, 600);
    await sheetBtn(s.page, 'Mark fixed').click(); await wait(s.page, 600);
    u = (await calls(s.page)).filter(x => x.op === 'update').pop();
    check(u.v.data.status === 'fixed' && u.v.data.fixedOn === day(0), 'fix wrong ' + JSON.stringify(u.v.data));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async tech_view(browser) {
    const s = await setup(browser, { role: 'field', uid: T2, name: 'Dylan Harris', rows: rowsFx().filter(r => r.data.crew.includes(T2)) });
    const t = await s.page.innerText('#touchups-root');
    check(/bonus is off/.test(t), 'tech hero should say bonus off: ' + t.slice(0, 200));
    check(!/Log a touch-up/.test(t), 'tech sees Log button');
    check(!(await s.page.$('#touchups-root .tu-head [data-tu-filter]')), 'tech sees manager tabs');
    await s.page.screenshot({ path: path.join(SHOTS, 'tech-phone.png') });
    await s.page.click('[data-tu-open="' + A + '"]'); await wait(s.page, 500);
    check(!(await s.page.$('[data-tu-v]')), 'tech can set verdict');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async layouts(browser) {
    for (const [w, vp] of Object.entries({ phone: VPX.phone, duoF: VPX.duoF, duoU: VPX.duoU, ipad: VPX.ipad, wide: VPX.wide })) {
      const s = await setup(browser, { viewport: vp });
      await s.page.screenshot({ path: path.join(SHOTS, 'mgr-' + w + '.png') });
      const bad = await s.page.evaluate(() => {
        if (document.documentElement.scrollWidth > innerWidth + 1) return 'page scrolls sideways';
        const r = document.querySelector('#touchups-root').getBoundingClientRect();
        if (r.right > innerWidth + 1) return 'root overflows';
        const clipped = [...document.querySelectorAll('#touchups-root .tu-tag, #touchups-root .tu-ch h3, #touchups-root .m3-tab')].filter(e => e.scrollWidth > e.clientWidth + 1);
        return clipped.length ? 'clipped: ' + clipped.map(e => e.innerText).join('|') : '';
      });
      check(!bad, w + ': ' + bad);
      check(!s.errors.length, w + ' errors ' + s.errors.join('|')); await s.close();
    }
  },
  async dark(browser) {
    const s = await setup(browser, { viewport: VPX.phone, theme: 'dark' });
    await s.page.screenshot({ path: path.join(SHOTS, 'mgr-phone-dark.png') });
    await s.page.evaluate(() => window.hqTouchups.add()); await wait(s.page, 600);
    await s.page.click('#tu-job-show'); await wait(s.page, 400);
    await s.page.locator('#tu-job-cal').screenshot({ path: path.join(SHOTS, 'calendar-dark.png') });
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  }
};
module.exports = { CASES, setup };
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
