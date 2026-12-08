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
// A busy half year for the hub: 2 crews, 4 techs, ~70 touch-ups over 26 weeks, revenue per crew day, two problems.
const TECHS = [[T2, 'Dylan Harris', 'durham'], [T3, 'Ryan Sheridan', 'durham'], ['44444444-0000-0000-0000-000000000004', 'Maria Lopez', 'cary'], ['55555555-0000-0000-0000-000000000005', 'Sam Okafor', 'cary']];
function busyFx() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const causes = ['streaks', 'missed', 'screens', 'back', 'sills', 'gutters', 'pw', 'other'];
  const homes = ['88 Oak Hollow Dr, Cary', '412 Brier Creek Pkwy, Raleigh', '57 Sunset Lake Rd, Holly Springs', '1120 Ridge Rd, Wake Forest'];
  const names = ['Hannah Cole', 'Greg Lawson', 'Priya Nair', 'Tom Becker', 'Ellen Marsh', 'Rob Finley', 'Nina Vargas', 'Owen Pratt', 'Lucy Hale', 'Ken Ito'];
  const out = [];
  for (let i = 0; i < 72; i++) {
    const ago = Math.floor(rnd() * 180), crewId = rnd() < 0.55 ? 'durham' : 'cary';
    const team = TECHS.filter(t => t[2] === crewId);
    let cause = causes[Math.floor(rnd() * rnd() * 8)];
    if (crewId === 'durham' && ago < 40 && rnd() < 0.6) cause = 'sills';
    const v = rnd(), verdict = v < 0.6 ? 'our' : v < 0.75 ? 'not' : v < 0.85 ? 'good' : '';
    const status = ago > 12 ? 'fixed' : ago > 5 ? 'scheduled' : 'open';
    const addr = i % 9 === 0 ? homes[(i / 9) % 4] : (100 + i * 7) + ' Elm St, Raleigh';
    out.push({ id: 'b' + String(i).padStart(3, '0'), created_by: 'u1', created_by_name: 'Tim Cook', created_at: new Date(Date.now() - ago * 864e5).toISOString(), data: {
      customer: names[i % names.length], address: addr, miss: [cause], missNames: [cause], source: ['cc', 'call', 'text', 'mail'][i % 4], reported: day(-ago), jobDate: day(-ago - 1),
      crew: team.map(t => t[0]), crewNames: team.map(t => t[1]), crewId, status, schedDate: status === 'scheduled' ? day(2 + (i % 5)) : '', fixedOn: status === 'fixed' ? day(-ago + 2 + (i % 4)) : '',
      verdict, photos: [], costMin: i % 3 ? 60 + (i % 4) * 15 : '', costPeople: i % 3 ? 2 : '', costRefund: i % 11 === 0 ? 75 : '' } });
  }
  const crewDays = [];
  for (let d = 0; d < 400; d++) { if (new Date(day(-d) + 'T12:00:00').getDay() % 6 === 0) continue; crewDays.push({ date: day(-d), crew_id: 'durham', revenue: 2600 }, { date: day(-d), crew_id: 'cary', revenue: 2300 }); }
  const problems = [
    { id: 'p1', title: 'Screens left off or bent', cause: 'screens', scope_crew: '', scope_tech: '', why: 'Screens get stacked in the garage and nobody checks them before the truck leaves.', fix: 'A screens line on the end-of-job check.', owner: 'u1', owner_name: 'Tim Cook', status: 'worked', fix_date: day(-90), review_date: day(-40), result_note: '', created_at: new Date(Date.now() - 100 * 864e5).toISOString() },
    { id: 'p2', title: 'Back windows missed on two-story homes', cause: 'back', scope_crew: 'cary', scope_tech: '', why: 'The crew splits up and nobody owns the back of the house.', fix: 'The lead walks the back before loading the truck.', owner: T2, owner_name: 'Dylan Harris', status: 'measuring', fix_date: day(-30), review_date: day(12), result_note: '', created_at: new Date(Date.now() - 35 * 864e5).toISOString() }
  ];
  return { rows: out, crews: [{ id: 'durham', name: 'Durham', sort: 1 }, { id: 'cary', name: 'Cary', sort: 2 }], crewDays, problems, rate: 35 };
}
async function setup(browser, { role = 'admin', uid = 'u1', name = 'Tim Cook', viewport = VP.phone, theme = null, rows = null, extra = null, init = null } = {}) {
  const staff = STAFF.concat(TECHS.slice(2).map(t => ({ user_id: t[0], display_name: t[1], role: 'field', active: true, email: 'x' + t[1][0] + '@hero-hub.test' })));
  const s = await signedInPage(browser, { role, viewport, theme, init, fixtures: { staff, tables: {}, rpc: {} } });
  await s.page.evaluate(({ rows, uid, name, role, extra }) => {
    window.__tuRows = rows; window.__tuCalls = [];
    const X = extra || {}; window.__tuProbs = X.problems || [];
    const tables = { crews: X.crews || [], crew_days: X.crewDays || [], app_settings: X.rate ? [{ key: 'touchup_labor_rate', value: { rate: X.rate } }] : [] };
    const orig = HubDB.client.from;
    HubDB.client.rpc = async (fn, args) => {
      window.__tuCalls.push({ op: 'rpc', fn, args: JSON.parse(JSON.stringify(args)) });
      if (fn === 'hub_touchup_problem_save') {
        const id = args.p_id || 'p-new-' + window.__tuProbs.length, p = Object.assign({}, args.p, { id, owner_name: 'Tim Cook', created_at: new Date().toISOString() }); delete p.link;
        window.__tuProbs = window.__tuProbs.filter(x => x.id !== id).concat([p]);
        (args.p.link || []).forEach(rid => { const r = window.__tuRows.find(y => y.id === rid); if (r) r.data = Object.assign({}, r.data, { problemId: id }); });
        return { data: id, error: null };
      }
      if (fn === 'hub_touchup_problem_delete') { window.__tuProbs = window.__tuProbs.filter(x => x.id !== args.p_id); return { data: null, error: null }; }
      return { data: null, error: null };
    };
    HubDB.client.from = (t) => {
      if (t === 'hub_touchup_problems' || tables[t]) {
        const q = { _ops: [] }; ['select', 'order', 'limit', 'gte', 'eq'].forEach(k => { q[k] = (...a) => { q._ops.push([k].concat(a)); return q; }; });
        const data = () => { let d = t === 'hub_touchup_problems' ? window.__tuProbs : tables[t]; q._ops.filter(o => o[0] === 'eq').forEach(o => { d = d.filter(x => x[o[1]] === o[2]); }); return JSON.parse(JSON.stringify(d)); };
        q.upsert = (v) => { window.__tuCalls.push({ op: 'upsert', table: t, v: JSON.parse(JSON.stringify(v)) }); tables[t] = (tables[t] || []).filter(x => x.key !== v.key).concat([v]); return Promise.resolve({ data: null, error: null }); };
        q.maybeSingle = () => Promise.resolve({ data: data()[0] || null, error: null });
        q.then = (r, j) => Promise.resolve({ data: data(), error: null }).then(r, j);
        return q;
      }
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
  }, { rows: rows || rowsFx(), uid, name, role, extra });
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
const sheetBtn = (p, label) => p.locator('.hh-sheet button, [role="dialog"] button').filter({ hasText: new RegExp('^' + label + '$', 'i') }).last();

const CASES = {
  async manager_list(browser) {
    const s = await setup(browser, { viewport: VPX.wide });
    const t = await s.page.evaluate(() => document.querySelector('#touchups-root').innerText);
    check(/Linda Johnson/.test(t) && /Oak Ridge Church/.test(t), 'open rows missing');
    const openTxt = await s.page.innerText('#touchups-root .tu-a-open');
    check(!/Hillcrest Apts/.test(openTxt), 'fixed row shows in the open tab');
    check(/Touch-Ups by Week/i.test(t) && /Problems and Fixes/i.test(t), 'hub sections missing');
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
    await s.page.click('[data-tu-pane-b="open"]'); await wait(s.page, 200);
    await s.page.click('[data-tu-open="' + A + '"]:visible'); await wait(s.page, 600);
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
    await s.page.click('[data-tu-open="' + A + '"]:visible'); await wait(s.page, 500);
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
  // ---------- the hub ----------
  async hub_desktop(browser) {
    const fx = busyFx();
    const s = await setup(browser, { viewport: VPX.wide, rows: fx.rows, extra: fx });
    const t = await s.page.innerText('#touchups-root');
    ['Touch-Ups by Week', 'By Cause', 'Open Touch-Ups', 'By Tech', 'Where Misses Cluster', 'Repeat Homes', 'Problems and Fixes'].forEach(h => check(new RegExp(h, 'i').test(t), 'missing ' + h));
    check(await s.page.$$eval('.tu-only-desk .tu-col', l => l.length) === 26, 'chart should have 26 weeks');
    check(/open/.test(await s.page.innerText('.tu-thin')), 'thin counts missing');
    check(/Cost: \$[\d,]+, about \d+ hrs/.test(t), 'cost line missing: ' + (t.match(/Cost[^\n]*/) || [''])[0]);
    check(/88 Oak Hollow Dr, Cary/.test(await s.page.innerText('.tu-a-rep')), 'repeat home missing');
    check(/Screens left off/.test(t) && /Worked/.test(t), 'problems missing');
    check(await s.page.$$eval('.tu-fix', l => l.length) >= 1, 'no fix marker on the weekly chart');
    // crew chip filters the open list; Per $10k needs revenue and shows bars
    const before = await s.page.$$eval('.tu-open-tbl .tu-tr', l => l.length);
    await s.page.click('[data-tu-crew="cary"]'); await wait(s.page, 200);
    const after = await s.page.$$eval('.tu-open-tbl .tu-tr', l => l.length);
    check(after < before, 'crew chip did not filter ' + before + ' -> ' + after);
    await s.page.click('[data-tu-crew=""]'); await s.page.click('[data-tu-measure="per"]'); await wait(s.page, 200);
    check(await s.page.$$eval('.tu-only-desk .tu-stack', l => l.length) > 5, 'per $10k bars missing');
    await s.page.click('[data-tu-measure="count"]'); await s.page.click('[data-tu-range="30"]'); await wait(s.page, 200);
    check(/In 30 days/.test(await s.page.innerText('.tu-a-week .tu-gs')), 'range did not change');
    await s.page.click('[data-tu-range="90"]'); await wait(s.page, 200);
    await s.page.evaluate(() => scrollTo(0, 0));
    await s.page.screenshot({ path: path.join(SHOTS, 'hub-1440-light.png'), fullPage: true });
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async hub_problem(browser) {
    const fx = busyFx();
    const s = await setup(browser, { viewport: VPX.wide, rows: fx.rows, extra: fx });
    const pats = await s.page.$$eval('[data-tu-pat]', l => l.length);
    check(pats >= 1, 'no patterns computed');
    const title = await s.page.innerText('.tu-pat b');
    await s.page.click('[data-tu-pat="0"]'); await wait(s.page, 600);
    check((await s.page.$eval('#tp-title', e => e.value)).length > 3, 'pattern did not prefill the title');
    await s.page.fill('#tp-fix', 'Sills line on the end-of-job check');
    await sheetBtn(s.page, 'Log Problem').click(); await wait(s.page, 800);
    const c = (await calls(s.page)).find(x => x.op === 'rpc' && x.fn === 'hub_touchup_problem_save');
    check(c && c.args.p_id === null && c.args.p.fix === 'Sills line on the end-of-job check' && c.args.p.link.length >= 2 && c.args.p.status === 'investigating', 'save rpc wrong ' + JSON.stringify(c && c.args));
    check(!(await s.page.innerText('.tu-pats').catch(() => '')).includes(title), 'pattern still shows after opening a problem');
    // edit: mark worked
    await s.page.click('[data-tu-prob="p2"]'); await wait(s.page, 600);
    await s.page.click('#tp-st [data-v="worked"]');
    await sheetBtn(s.page, 'Save').click(); await wait(s.page, 600);
    const e = (await calls(s.page)).filter(x => x.op === 'rpc' && x.fn === 'hub_touchup_problem_save').pop();
    check(e.args.p_id === 'p2' && e.args.p.status === 'worked' && e.args.p.scope_crew === 'cary', 'edit rpc wrong ' + JSON.stringify(e.args));
    // dismiss a pattern: stays gone after a reload (per viewer)
    const n0 = await s.page.$$eval('[data-tu-dismiss]', l => l.length);
    if (n0) { const k = await s.page.getAttribute('[data-tu-dismiss]', 'data-tu-dismiss'); await s.page.click('[data-tu-dismiss]'); await wait(s.page, 200);
      check(!(await s.page.$('[data-tu-dismiss="' + k + '"]')), 'dismissed pattern still shown'); }
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async hub_cost(browser) {
    const fx = busyFx();
    const s = await setup(browser, { viewport: VPX.wide, rows: fx.rows, extra: Object.assign({}, fx, { rate: 0 }) });
    check(/Set Labor Rate/i.test(await s.page.innerText('.tu-tools')), 'no rate prompt');
    await s.page.click('[data-tu-rate]'); await wait(s.page, 500);
    await s.page.fill('#tu-rate', '40');
    await sheetBtn(s.page, 'Save').click(); await wait(s.page, 500);
    const u = (await calls(s.page)).find(x => x.op === 'upsert');
    check(u && u.v.key === 'touchup_labor_rate' && u.v.value.rate === 40, 'rate upsert wrong ' + JSON.stringify(u));
    check(/Labor \$40\/hr/.test(await s.page.innerText('.tu-tools')), 'rate not shown');
    await s.page.click('.tu-open-tbl [data-tu-open]'); await wait(s.page, 600);
    await s.page.fill('#tu-cmin', '90'); await s.page.fill('#tu-cppl', '2'); await s.page.fill('#tu-cref', '25');
    await s.page.selectOption('#tu-crewid', 'cary');
    await s.page.selectOption('#tu-prob', 'p2');
    await sheetBtn(s.page, 'Save').click(); await wait(s.page, 600);
    const w = (await calls(s.page)).filter(x => x.op === 'update').pop();
    check(w && w.v.data.costMin === 90 && w.v.data.costPeople === 2 && w.v.data.costRefund === 25 && w.v.data.crewId === 'cary' && w.v.data.problemId === 'p2', 'cost save wrong ' + JSON.stringify(w && w.v.data));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async hub_empty(browser) {
    for (const [w, vp] of [['wide', VPX.wide], ['phone', VPX.phone]]) {
      const s = await setup(browser, { viewport: vp, rows: [] });
      const t = await s.page.innerText('#touchups-root');
      check(/Every return visit, in one place/i.test(t), w + ': teach card missing');
      check(!/NaN|undefined|Infinity/.test(t), w + ': bad numbers in empty state');
      check(!(await s.page.$('.tu-a-week')), w + ': charts drawn with no data');
      await s.page.screenshot({ path: path.join(SHOTS, 'hub-empty-' + w + '.png'), fullPage: w === 'wide' });
      check(!s.errors.length, w + ' errors ' + s.errors.join('|')); await s.close();
    }
  },
  async hub_phone_tabs(browser) {
    const fx = busyFx();
    const s = await setup(browser, { viewport: VPX.phone, rows: fx.rows, extra: fx, init: () => { try { localStorage.removeItem('hh-tu-pane'); } catch (e) {} } });
    const vis = (sel) => s.page.$eval(sel, e => !!e.getClientRects().length).catch(() => false);
    check(await vis('.tu-kpis') && await vis('.tu-a-week') && !(await vis('.tu-a-open')) && !(await vis('.tu-a-clu')), 'overview pane wrong');
    await s.page.screenshot({ path: path.join(SHOTS, 'hub-390-overview.png'), fullPage: true });
    await s.page.click('[data-tu-pane-b="open"]'); await wait(s.page, 200);
    check(await vis('.tu-a-open') && !(await vis('.tu-a-week')), 'open pane wrong');
    check(await s.page.$$eval('.tu-plist-open .tu-row', l => l.filter(e => e.getClientRects().length).length) > 0, 'open rows not shown on phone');
    await s.page.click('[data-tu-pane-b="problems"]'); await wait(s.page, 200);
    check(await vis('.tu-a-prob') && await vis('.tu-pcard'), 'problems pane wrong');
    await s.page.screenshot({ path: path.join(SHOTS, 'hub-390-problems.png'), fullPage: true });
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async hub_layouts(browser) {
    const fx = busyFx();
    const shop = () => { try { localStorage.setItem('hh-theme-mode', 'shop'); localStorage.setItem('hh-theme', 'dark'); } catch (e) {} };
    const runs = [];
    for (const [w, vp] of Object.entries({ phone: VPX.phone, duoF: VPX.duoF, duoU: VPX.duoU, ipad: VPX.ipad, wide: VPX.wide, laptop: { width: 1100, height: 800 } }))
      for (const th of ['light', 'dark', 'shop']) runs.push([w, vp, th]);
    for (const [w, vp, th] of runs) {
      const s = await setup(browser, { viewport: vp, rows: fx.rows, extra: fx, theme: th === 'light' ? null : 'dark', init: th === 'shop' ? shop : null });
      const inset = w === 'duoU' ? 84 : 0;   // the Duo's inner screen: the status strip down the right side
      if (inset) { const cdp = await s.page.context().newCDPSession(s.page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: inset, bottom: 0, left: 0 } }); await s.page.evaluate(() => dispatchEvent(new Event('resize'))); await wait(s.page, 400); }
      for (const pane of (vp.width < 1024 ? ['overview', 'open', 'problems'] : ['all'])) {
        if (pane !== 'all') { await s.page.click('[data-tu-pane-b="' + pane + '"]'); await wait(s.page, 150); }
        const bad = await s.page.evaluate((inset) => {
          if (document.documentElement.scrollWidth > innerWidth + 1) return 'page scrolls sideways';
          const root = document.querySelector('#touchups-root').getBoundingClientRect();
          if (root.right > innerWidth - inset + 1) return 'content runs under the side strip (' + Math.round(root.right) + ')';
          const out = [...document.querySelectorAll('#touchups-root .tu-grp, #touchups-root .tu-kpis, #touchups-root .tu-hhead')].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > root.right + 1);
          if (out.length) return 'overflows: ' + out.map(e => e.className).join('|');
          const clipped = [...document.querySelectorAll('#touchups-root .tu-gn, #touchups-root .tu-pill, #touchups-root .tu-seg button, #touchups-root .tu-vchip, #touchups-root .tu-ptabs button, #touchups-root .tu-sbtn, #touchups-root .tu-title')].filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1);
          return clipped.length ? 'clipped: ' + clipped.map(e => e.innerText).join('|') : '';
        }, inset);
        check(!bad, w + ' ' + th + ' ' + pane + ': ' + bad);
      }
      if (th === 'shop' || w === 'duoU' || w === 'duoF') await s.page.screenshot({ path: path.join(SHOTS, 'hub-' + w + '-' + th + '.png') });
      check(!s.errors.length, w + ' ' + th + ' errors ' + s.errors.join('|')); await s.close();
    }
  },
  async hub_dark(browser) {
    const fx = busyFx();
    const s = await setup(browser, { viewport: VPX.wide, rows: fx.rows, extra: fx, theme: 'dark' });
    await s.page.screenshot({ path: path.join(SHOTS, 'hub-1440-dark.png'), fullPage: true });
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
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
