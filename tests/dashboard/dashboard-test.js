// Home dashboard cards (js/today.js, js/dashboard.js, js/dash-desk.js) against a faked database.
// Run: BASE=http://127.0.0.1:8805/ node tests/dashboard/dashboard-test.js [case,...]
// Covers: weekly truck inspections (Done Mon / Late / Needs review or Out of service / Missed / Due Mon / Not due), Team today
// (working with start times, off, not started), manager vs field, phone 390 + desktop 1440, light + dark.
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
// Phones (under 1024px) show the new phone dashboard instead of these cards; tests/mobdash covers it.
const VP = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 1000 } };

const STAFF = [
  { user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true, email: 'tim@hero-hub.test' },
  { user_id: 'u2', display_name: 'Dana Ortiz', role: 'field', active: true, email: 'dana@hero-hub.test' },
  { user_id: 'u3', display_name: 'Marcus Lee', role: 'field', active: true, email: 'marcus@hero-hub.test' },
  { user_id: 'u4', display_name: 'Ari Patel', role: 'field', active: true, email: 'ari@hero-hub.test' },
  { user_id: 'u5', display_name: 'Kevin Ross', role: 'field', active: true, email: 'kevin@hero-hub.test' },
  { user_id: 'u6', display_name: 'James Schott', role: 'sales', active: true, email: 'james@hero-hub.test' },
  { user_id: 'u7', display_name: 'Old Timer', role: 'field', active: false, email: 'old@hero-hub.test' }
];
// Local timestamp for a day key + clock time.
function ts(day, hm) { const [y, m, d] = day.split('-').map(Number); const [h, mi] = hm.split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); }
// A week: Mon Nov 30 2026 … Sun Dec 6. TODAY is the app's day key (assetToday is faked).
function weekFx(TODAY) {
  const insp = {
    i1: { truck: 'Truck 1', date: '2026-11-30', ts: ts('2026-11-30', '07:10'), status: 'Complete', employee: 'Dana Ortiz', staff_id: 'u2' },
    i2: { truck: 'Truck 2', date: '2026-12-01', ts: ts('2026-12-01', '07:20'), status: 'Complete', employee: 'Marcus Lee', staff_id: 'u3' },
    i3: { truck: 'Truck 3', date: '2026-11-30', ts: ts('2026-11-30', '07:30'), status: 'Needs Review', employee: 'James Schott', staff_id: 'u6', failedItems: ['Brake lights'] },
    old: { truck: 'Truck 5', date: '2026-11-23', ts: ts('2026-11-23', '07:00'), status: 'Complete', employee: 'Kevin Ross' }
  };
  const pw = {
    p1: { type: 'Start', truck: 'Truck 4', date: '2026-12-01', ts: ts('2026-12-01', '07:40'), employee: 'Kevin Ross', staff_id: 'u5' },
    p2: { type: 'End', truck: 'Truck 4', date: '2026-12-01', ts: ts('2026-12-01', '15:40'), employee: 'Kevin Ross', staff_id: 'u5' }
  };
  // Who started today (team card): Dana 7:42, Marcus 7:55, James 8:10 (James ended already).
  [['u2', 'Dana Ortiz', '07:42', 'Truck 1'], ['u3', 'Marcus Lee', '07:55', 'Truck 2'], ['u6', 'James Schott', '08:10', 'Truck 3']].forEach(([id, n, hm, t], i) => {
    pw['t' + i] = { type: 'Start', truck: t, date: TODAY, ts: ts(TODAY, hm), employee: n, staff_id: id };
  });
  pw.tEnd = { type: 'End', truck: 'Truck 3', date: TODAY, ts: ts(TODAY, '11:00'), employee: 'James Schott', staff_id: 'u6' };
  return { insp, pw };
}
const OFF = [{ id: 'to1', status: 'approved', data: { staff_id: 'u4', employee: 'Ari Patel', dates: [] } }];

async function setup(browser, { role = 'admin', viewport = VP.desktop, theme = 'light', today = '2026-12-02', empty = false } = {}) {
  const fx = empty ? { insp: {}, pw: {} } : weekFx(today);
  const off = empty ? [] : OFF.map(o => ({ ...o, data: { ...o.data, dates: [today] } }));
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { staff: empty ? STAFF.slice(0, 1) : STAFF, tables: {},
    rpc: { hub_team_time_off: { data: off.map(o => ({ kind: 'off', ref: o.id, staff_id: o.data.staff_id, name: o.data.employee, dates: o.data.dates })) } } } });
  await s.page.evaluate(({ fx, off, today }) => {
    window.assetToday = () => today;
    HubDB.getMap = async (t) => (t === 'hub_truck_inspections' ? JSON.parse(JSON.stringify(fx.insp)) : t === 'hub_pw_logs' ? JSON.parse(JSON.stringify(fx.pw)) : {});
    const orig = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (t !== 'hub_time_off_requests') return orig(t);
      const q = {}; ['select', 'eq', 'in', 'order'].forEach(k => { q[k] = () => q; });
      q.then = (r) => r({ data: JSON.parse(JSON.stringify(off)), error: null });
      return q;
    };
    if (window.goHome) try { goHome(); } catch (e) {}
  }, { fx, off, today });
  await s.page.evaluate(() => window.hqTodayRender());
  await wait(s.page, 1400);
  return s;
}
const weekState = (p) => p.$$eval('#hq-today-week .hq-tw-truck', bs => bs.map(b => ({ t: b.querySelector('.hq-tw-n').textContent.trim(), s: b.querySelector('.hq-tw-s').textContent.trim(), k: b.getAttribute('data-week'), who: b.querySelector('.hq-av').textContent })));
async function hoverAv(p) { const b = await p.$eval('#hq-team-card .hq-tm-stack .hq-av', a => { const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await p.mouse.move(b.x, b.y); }
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

const CASES = {
  // Pure rules, straight through window.hqTruckWeek.compute.
  async rules(browser) {
    const s = await signedInPage(browser, { role: 'admin', viewport: VP.desktop, fixtures: { staff: STAFF, tables: {}, rpc: {} } });
    const r = await s.page.evaluate(() => {
      const T = [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }, { name: 'E' }, { name: 'F', active: false }];
      const insp = [
        { truck: 'A', date: '2026-11-30', ts: 1, status: 'Complete' },
        { truck: 'B', date: '2026-12-03', ts: 2, status: 'Complete' },
        { truck: 'C', date: '2026-11-30', ts: 3, status: 'Complete' }, { truck: 'C', date: '2026-12-01', ts: 4, status: 'Out of Service' },
        { truck: 'E', date: '2026-11-29', ts: 0, status: 'Needs Review' } // last week: not this week's status
      ];
      const pw = [{ type: 'Start', truck: 'd', date: '2026-12-01', ts: 5 }, { type: 'Start', truck: 'E', date: '2026-11-29', ts: 0 }];
      const f = (t) => window.hqTruckWeek.compute(T, insp, pw, t).map(x => x.truck + ':' + x.label);
      return { fri: f('2026-12-04'), mon: f('2026-11-30'), sun: f('2026-12-06'), wk: window.hqTruckWeek.weekOf('2026-12-06') };
    });
    check(JSON.stringify(r.fri) === JSON.stringify(['A:Done Mon', 'B:Late · Thu', 'C:Out of service', 'D:Missed', 'E:Not due']), 'friday ' + r.fri);
    check(JSON.stringify(r.mon) === JSON.stringify(['A:Done Mon', 'B:Due Mon', 'C:Done Mon', 'D:Due Mon', 'E:Due Mon']), 'monday ' + r.mon);
    check(r.sun[1] === 'B:Late · Thu' && r.wk.mon === '2026-11-30' && r.wk.sun === '2026-12-06', 'sunday belongs to the same week ' + JSON.stringify(r));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },

  async manager_week(browser) {
    for (const vp of ['desktop']) for (const theme of ['light', 'dark']) {
      const s = await setup(browser, { viewport: VP[vp], theme });
      const p = s.page;
      const w = await weekState(p);
      const by = Object.fromEntries(w.map(x => [x.t, x]));
      check(by['Truck 1'].s === 'Done Mon' && by['Truck 1'].who === 'DO', 'T1 ' + JSON.stringify(by['Truck 1']));
      check(by['Truck 2'].s === 'Late · Tue', 'T2 ' + JSON.stringify(by['Truck 2']));
      check(/^needs review$/i.test(by['Truck 3'].s), 'T3 ' + JSON.stringify(by['Truck 3']));
      check(by['Truck 4'].s === 'Missed' && by['Truck 4'].who === 'KR', 'T4 ' + JSON.stringify(by['Truck 4']));
      check(by['Truck 5'].s === 'Not due' && by['Truck 5'].who === '—', 'T5 ' + JSON.stringify(by['Truck 5']));
      const head = await p.$eval('#hq-today-week .hq-tw-head', e => e.innerText);
      check(/Inspections this week/.test(head) && /3 of 4 inspected/.test(head), 'head ' + head);
      const text = await p.$eval('#employee-dashboard', e => e.innerText);
      check(!/not inspected today|inspections today/i.test(text), 'daily inspection wording left: ' + (text.match(/.*inspect.*today.*/i) || [])[0]);
      check(!/log a win/i.test(text), 'Log a win on the dashboard');
      // Manager overview tile now weekly
      const ov = await p.evaluate(() => { const t = document.querySelector('.hq-insp-tile'); return t ? { v: t.querySelector('#hq-insp-week').textContent, lab: t.innerText } : null; });
      check(ov && ov.v === '3/4' && /Inspections this week/.test(ov.lab), 'overview tile ' + JSON.stringify(ov));
      check(await noHScroll(p), vp + ' horizontal scroll');
      // Tiles fit: no clipped labels.
      const clipped = await p.$$eval('#hq-today-week .hq-tw-s', ss => ss.filter(x => x.scrollWidth > x.clientWidth + 1).map(x => x.textContent));
      check(!clipped.length, 'clipped status ' + clipped);
      await p.$eval('#hq-today-card', e => e.scrollIntoView({ block: 'center' })); await wait(p, 300);
      await (await p.$('#hq-today-card')).screenshot({ path: path.join(SHOTS, `today-manager-${vp}-${theme}.png`) });
      if (vp === 'desktop' && theme === 'light') {
        await p.setViewportSize({ width: 1440, height: 2600 }); await p.evaluate(() => { window.scrollTo(0, 0); const h = document.getElementById('home'); if (h) h.scrollTop = 0; }); await wait(p, 1200);
        await p.screenshot({ path: path.join(SHOTS, 'dashboard-manager-desktop-light.png') });
        await p.setViewportSize(VP[vp]);
      }
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },

  async monday(browser) {
    const s = await setup(browser, { today: '2026-11-30' });
    const w = await weekState(s.page), by = Object.fromEntries(w.map(x => [x.t, x.s]));
    check(by['Truck 1'] === 'Done Mon' && by['Truck 2'] === 'Due Mon' && /^needs review$/i.test(by['Truck 3']) && by['Truck 4'] === 'Due Mon' && by['Truck 5'] === 'Due Mon', 'monday ' + JSON.stringify(by));
    const due = await s.page.$eval('[data-week="due"]', b => getComputedStyle(b.querySelector('.hq-tw-dot')).backgroundColor);
    check(due && due !== 'rgba(0, 0, 0, 0)', 'due dot colour');
    // Clicking a truck opens truck inspections.
    await s.page.click('#hq-today-week .hq-tw-truck'); await wait(s.page, 400);
    check(await s.page.evaluate(() => document.getElementById('truckinspect') && document.getElementById('truckinspect').classList.contains('active')), 'tile did not open truck inspections');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },

  async team_today(browser) {
    for (const vp of ['desktop']) for (const theme of ['light', 'dark']) {
      const s = await setup(browser, { viewport: VP[vp], theme });
      const p = s.page;
      const info = await p.evaluate(() => {
        const c = document.getElementById('hq-team-card');
        return { shown: !!c && !c.hidden && c.offsetParent !== null, sub: document.getElementById('hq-team-sub').textContent,
          legend: [...c.querySelectorAll('.hq-tm-legend span')].map(x => x.innerText.replace(/\s+/g, ' ').trim()),
          stack: [...c.querySelectorAll('.hq-tm-stack .hq-av')].map(a => a.textContent + '|' + a.getAttribute('data-tip')),
          people: [...c.querySelectorAll('.hq-tm-people li')].map(l => l.innerText.replace(/\s+/g, ' ').trim()),
          first: (c.querySelector('.hq-tm-first') || {}).textContent, text: c.innerText,
          oldRing: (() => { const r = document.getElementById('m-team-today'); return r ? getComputedStyle(r).display : 'none'; })() };
      });
      check(info.shown, 'team card hidden');
      check(info.sub === '5 people', 'count ' + info.sub); // Dana, Marcus, Ari, Kevin, James (not the admin, not inactive)
      check(info.legend.join(';') === 'Working 3;Off 1;Not started 1', 'legend ' + info.legend);
      check(info.stack.length === 3 && /^DO\|Dana Ortiz · started 7:42 AM$/.test(info.stack[0]) && /James Schott · started 8:10 AM, done for the day/.test(info.stack[2]), 'stack ' + info.stack);
      check(info.people.join(';') === 'AP Ari Patel Off;KR Kevin Ross Not started', 'people ' + info.people);
      check(info.first === 'First in 7:42', 'first in ' + info.first);
      check(!/job/i.test(info.text), 'team card mentions jobs');
      check(info.oldRing === 'none', 'old Team today ring still showing');
      // Hover shows the start time.
      if (vp === 'desktop') {
        await p.$eval('#hq-team-card', e => e.scrollIntoView({ block: 'center' })); await wait(p, 200);
        await hoverAv(p); await wait(p, 700);
        const tip = await p.evaluate(() => { const t = document.getElementById('hq-tip'); return t ? { on: t.classList.contains('is-on'), c: t.textContent } : null; });
        check(tip && tip.on && /Dana Ortiz · started 7:42 AM/.test(tip.c), 'tooltip ' + JSON.stringify(tip));
      }
      check(await noHScroll(p), 'horizontal scroll');
      await p.$eval('#hq-team-card', e => e.scrollIntoView({ block: 'center' })); await wait(p, 1200);
      if (vp === 'desktop') { await hoverAv(p); await wait(p, 700); }
      await (await p.$('#hq-team-card')).screenshot({ path: path.join(SHOTS, `team-${vp}-${theme}.png`) });
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },

  async field(browser) {
    for (const vp of ['desktop']) for (const theme of ['light', 'dark']) {
      const s = await setup(browser, { role: 'field', viewport: VP[vp], theme });
      const p = s.page;
      const info = await p.evaluate(() => ({
        week: document.querySelectorAll('#hq-today-week .hq-tw-truck').length,
        team: (() => { const c = document.getElementById('hq-team-card'); return !!c && !c.hidden && c.offsetParent !== null; })(),
        rows: [...document.querySelectorAll('#hq-today-list .hq-td-main strong')].map(x => x.textContent),
        text: document.getElementById('employee-dashboard').innerText,
        logWin: [...document.querySelectorAll('#employee-dashboard button, #employee-dashboard a')].filter(b => /log a win/i.test(b.textContent) && b.offsetParent !== null).length
      }));
      check(info.week === 0 && !info.team, 'field sees manager cards ' + JSON.stringify({ w: info.week, t: info.team }));
      check(info.rows[0] === '1 person off today', 'field rows ' + info.rows);
      check(info.logWin === 0 && !/log a win/i.test(info.text), 'Log a win for field staff');
      check(await noHScroll(p), 'horizontal scroll');
      await p.$eval('#hq-today-card', e => e.scrollIntoView({ block: 'center' })); await wait(p, 300);
      if (theme === 'light') await (await p.$('#hq-today-card')).screenshot({ path: path.join(SHOTS, `today-field-${vp}.png`) });
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },

  async empty(browser) {
    const s = await setup(browser, { empty: true, today: '2026-12-04' });
    const p = s.page;
    const w = await weekState(p);
    check(w.length === 5 && w.every(x => x.s === 'Not due'), 'empty week ' + JSON.stringify(w));
    const head = await p.$eval('#hq-today-week .hq-tw-head', e => e.innerText);
    check(/Due Monday/.test(head), 'empty head ' + head);
    const team = await p.$eval('#hq-team-card', e => e.innerText);
    check(/No crew yet/.test(team), 'team empty ' + team);
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },

  // High priority card: the settings button has a name (and a visible word on desktop); the line under the title
  // is plain English built from the saved filters.
  async prio_card(browser) {
    const SC = process.env.SHOTDIR || SHOTS;
    for (const [vp, tag] of [[VP.desktop, 'desktop']]) {
      const s = await setup(browser, { viewport: vp });
      const p = s.page;
      await p.waitForSelector('#hq-prio-card:not([hidden])');
      const g = await p.$eval('#hq-prio-gear', b => ({ label: b.getAttribute('aria-label'), title: b.title, word: getComputedStyle(b.querySelector('.hq-prio-gear-t')).display !== 'none', vis: !b.hidden }));
      check(g.vis && g.label === 'High priority settings' && g.title === 'High priority settings', tag + ' gear name ' + JSON.stringify(g));
      check(g.word === (tag === 'desktop'), tag + ' gear word ' + JSON.stringify(g));
      const sub = await p.$eval('#hq-prio-sub', e => e.textContent);
      check(sub === 'Showing urgent and high items, plus anything overdue, from all boards', tag + ' sub ' + sub);
      const head = await p.$eval('.hq-prio-head', e => { const r = e.getBoundingClientRect(), g = e.querySelector('#hq-prio-gear').getBoundingClientRect(); return g.right <= r.right + 0.5 && g.left >= r.left; });
      check(head, tag + ' gear outside the header');
      if (tag === 'desktop') {
        const out = await p.evaluate(() => {
          const S = window.hqDashDesk.prioSummary, B = 'all';
          return [
            S({ pri: ['high', 'urgent'], overdue: false, boards: B }),
            S({ pri: ['urgent'], overdue: false, boards: B }),
            S({ pri: ['urgent', 'high', 'medium'], soon: true, stuck: true, boards: B }),
            S({ pri: ['urgent', 'high', 'medium', 'low'], boards: B }),
            S({ pri: [], overdue: true, boards: B }),
            S({ pri: [], overdue: true, soon: true, stuck: true, boards: B }),
            S({ pri: [], boards: B }),
            S({ pri: ['low'], boards: ['x1', 'x2'] }),
            S({ pri: ['low'], boards: ['x1'] })
          ];
        });
        const want = [
          'Showing urgent and high items from all boards',
          'Showing urgent items from all boards',
          'Showing urgent, high and medium items, plus anything due in the next 3 days or stuck, from all boards',
          'Showing items of every priority from all boards',
          'Showing anything overdue from all boards',
          'Showing anything overdue, due in the next 3 days or stuck from all boards',
          'No filters set. Open Settings to choose what shows here.',
          'Showing low items from 2 boards',
          'Showing low items from 1 board'
        ];
        out.forEach((o, i) => check(o === want[i], 'summary ' + i + ': ' + o));
      }
      check(await noHScroll(p), tag + ' sideways scroll');
      await p.$eval('#hq-prio-card', e => { e.scrollIntoView(); window.scrollBy(0, -120); });
      await (await p.$('#hq-prio-card')).screenshot({ path: path.join(SC, 'prio-card-' + tag + '.png') });
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },

  async widgets(browser) {
    // The Team today widget is in the layout (manager default) and in "+ Add widget" naming; field can't have it.
    const s = await setup(browser, { viewport: VP.desktop });
    const order = await s.page.$$eval('#hq-dash > .hq-w:not(.is-off):not([hidden])', ws => ws.map(w => w.getAttribute('data-w')));
    check(order.indexOf('team') === order.indexOf('today') + 1, 'team not after today ' + order);
    // A layout saved before the card existed gets it right after Today (dashboard.js clean() on the next load).
    await s.page.evaluate(() => {
      const orig = HubDB.client.from;
      HubDB.client.from = (t) => {
        if (t !== 'hub_user_prefs') return orig(t);
        const q = {}; ['select', 'eq', 'upsert'].forEach(k => { q[k] = () => q; });
        q.maybeSingle = async () => ({ data: { data: { dash: { _v: 2, order: ['prio', 'today', 'calendar'], hidden: [], size: { today: 'm' } } } }, error: null });
        q.then = (r) => r({ data: null, error: null });
        return q;
      };
      hhAfterSignIn();
    });
    await wait(s.page, 1200);
    const o2 = await s.page.$$eval('#hq-dash > .hq-w', ws => ws.map(w => w.getAttribute('data-w') + ':' + [...w.classList].filter(c => /^sz-/.test(c)).join('')));
    check(o2.slice(0, 4).join(',') === 'prio:sz-l,today:sz-m,team:sz-l,calendar:sz-l', 'old layout ' + o2.slice(0, 5));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  }
};

(async () => {
  const want = (process.argv[2] || 'all').split(',');
  const browser = await chromium.launch();
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (want[0] !== 'all' && want.indexOf(name) < 0) continue;
    try { await fn(browser); console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
  }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
