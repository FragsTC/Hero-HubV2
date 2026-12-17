// A signed-in page with a small, fixed set of data (board items, upsells, quotes, checks, time off, points) for the
// phone and Duo tests. This lived in the old phone Home test (tests/mobdash/mobdash-test.js); the old Home is gone and
// the other suites still open their pages through it.
const { signedInPage } = require('../boards/ui-test.js');
const PHONE = { width: 390, height: 844 };

function fixtures() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const key = (dt) => dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  const T = key(now), at = (dd, h, mi) => new Date(y, m, d + dd, h, mi).getTime();
  const mon = new Date(y, m, d - ((now.getDay() + 6) % 7));
  const tomorrow = key(new Date(y, m, d + 1));
  const iso = (dd) => new Date(y, m, d + dd, 0, 1).toISOString();
  const hhmm = (dh) => { const t = new Date(Date.now() + dh * 3600000); return t.getDate() !== d ? (dh < 0 ? '00:00' : '23:59') : String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
  return {
    T, tomorrow, monIso: mon.toISOString(),
    cal: [{ id: 'e1', title: 'Shop meetup', date: T, startTime: hhmm(-2), note: 'Load Truck 3, pick up ladders' },
          { id: 'e2', title: 'Safety huddle', date: T, startTime: hhmm(1), note: 'At the shop' },
          { id: 'e3', title: 'Rain day call', date: key(new Date(y, m, d + 1)), type: 'weather', scope: 'full' }],
    off: [{ kind: 'off', staff_id: 'u4', name: 'Jordan Lee', dates: [T] }],
    lb: { a: { staff_id: 'u3', employee: 'Marcus Lee', category: 'upsells', value: 10, ts: at(0, 8, 0) },
          b: { staff_id: 'u1', employee: 'Tim Cook', category: 'upsells', value: 6, ts: at(0, 8, 0) },
          c: { staff_id: 'u5', employee: 'Kevin Ross', category: 'upsells', value: 2, ts: at(0, 8, 0) } },
    ups: [{ id: 'x1', created_by: 'u1', created_at: iso(0), data: { staff_id: 'u1', status: 'approved', amount: 420, date: T } },
          { id: 'x2', created_by: 'u1', created_at: iso(-2), data: { staff_id: 'u1', status: 'approved', amount: 960, date: key(new Date(y, m, Math.max(1, d - 2))) } }],
    recog: { r1: { to: 'Tim Cook', to_id: 'u1', from: 'Dana', reason: 'Great job', ts: at(0, 7, 0) }, r2: { to: 'Tim Cook', to_id: 'u1', from: 'Kevin', reason: 'Thanks', ts: at(0, 6, 0) } },
    checks: [{ id: 'k1', status: 'out', created_by: 'u1', created_by_name: 'Tim Cook', amount: 400, created_at: iso(-3) },
             { id: 'k2', status: 'out', created_by: 'u1', created_by_name: 'Tim Cook', amount: 300, created_at: iso(-1) },
             { id: 'k3', status: 'out', created_by: 'u3', created_by_name: 'Marcus Lee', amount: 1450, created_at: iso(-8) },
             { id: 'k4', status: 'out', created_by: 'u2', created_by_name: 'Ana Kim', amount: 1090, created_at: iso(-2) },
             { id: 'k5', status: 'received', created_by: 'u2', created_by_name: 'Ana Kim', amount: 50, created_at: iso(-9) }],
    equip: [{ id: 'q1', status: 'waiting', reminded_at: iso(0), job_date: tomorrow, assignee: 'u5', assignee_name: 'Devon Vale', job: 'Maple Ridge job', items: [{ name: 'Pressure washer' }] },
            { id: 'q2', status: 'waiting', job_date: tomorrow, assignee: 'u3', assignee_name: 'Marcus Lee', job: 'Oak St job', items: [{ name: '40 ft ladder' }] },
            { id: 'q3', status: 'seen', job_date: tomorrow, assignee: 'u2', assignee_name: 'Ana Kim', items: [{ name: 'Squeegee kit' }] }],
    quotes: [{ id: 'cq1', name: 'Oakridge Plaza', price: 4950, created_by_email: 'tim@hero-hub.test', updated_at: iso(-1) }],
    resq: [{ id: 'rq1', name: 'Whitfield', address: '3 Lake Dr', total: 1480, seller: 'Jordan Lee', savedAt: at(0, 9, 0) }],
    goal: { goal: 8000, sold: 4860 },
    pwOn: { s1: { type: 'Start', truck: 'Truck 3', start: 1284, date: T, ts: Date.now() - (3 * 3600 + 12 * 60) * 1000, staff_id: 'u1', employee: 'Tim Cook' } },
    board: {
      hub_boards: [{ id: 'b1', name: 'Tim', archived: false }],
      hub_board_columns: [
        { id: 'st', board_id: 'b1', builtin: 'status', type: 'status', pos: 1, settings: { labels: [{ id: 'd', name: 'Done', done: true }, { id: 'w', name: 'Working on it' }, { id: 's', name: 'Stuck' }] } },
        { id: 'pr', board_id: 'b1', builtin: 'priority', type: 'status', pos: 2, settings: { labels: [{ id: 'u', name: 'Urgent' }, { id: 'h', name: 'High' }] } },
        { id: 'du', board_id: 'b1', builtin: 'due', type: 'date', pos: 3 },
        { id: 'pe', board_id: 'b1', type: 'person', pos: 0 }],
      hub_board_items: [
        { id: 'i1', board_id: 'b1', title: 'Order squeegee rubber', vals: { pe: 'u1', st: 'w', pr: 'u', du: key(new Date(y, m, d - 2)) }, done_at: null },
        { id: 'i2', board_id: 'b1', title: 'Call back Oak St quote', vals: { pe: 'u1', st: 's', pr: 'h' }, done_at: null },
        { id: 'i3', board_id: 'b1', title: 'Schedule Truck 4 inspection', vals: { pe: 'u1' }, done_at: null },
        { id: 'i4', board_id: 'b1', title: 'Order ladders', vals: { pe: 'u1', st: 'd' }, done_at: iso(0) },
        { id: 'i5', board_id: 'b1', title: 'Someone else', vals: { pe: 'u9', st: 'w' }, done_at: null }]
    }
  };
}

async function open(browser, role, { onClock = false, theme = null, viewport = PHONE, noEquip = false } = {}) {
  const F = fixtures();
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { tables: JSON.parse(JSON.stringify(F.board)), rpc: {} } });
  const page = s.page || s;
  await page.evaluate(({ F, onClock, noEquip }) => {
    const maps = { hub_pw_logs: onClock ? F.pwOn : {}, hub_truck_inspections: {}, hub_leaderboard: F.lb, hub_recognition: F.recog };
    HubDB.getMap = async (t) => JSON.parse(JSON.stringify(maps[t] || {}));
    HubDB.list = async (t) => JSON.parse(JSON.stringify(t === 'hub_calendar_events' ? F.cal : t === 'hub_res_quotes' ? F.resq : []));
    const of = HubDB.client.from.bind(HubDB.client);
    const rows = { hub_upsells: F.ups, quotes: F.quotes };
    HubDB.client.from = (t) => {
      if (!rows[t]) return of(t);
      const q = {}; ['select', 'order', 'limit', 'eq', 'neq', 'in', 'is', 'gte', 'lte'].forEach(k => { q[k] = () => q; });
      q.then = (r) => r({ data: JSON.parse(JSON.stringify(rows[t])), error: null }); return q;
    };
    window.__mdRcv = [];
    HubDB.client.rpc = async (n, a) => {
      if (n === 'hub_team_time_off') return { data: F.off, error: null };
      if (n === 'hub_upsell_goal') return { data: F.goal, error: null };
      // This month's points (Marcus 30, Tim 18, Kevin 6), as hub_points() would work them out from F.lb.
      if (n === 'hub_points') return { data: Object.values(F.lb).map(e => ({ staff_id: e.staff_id, name: e.employee, upsells: e.value, dollar_pts: 0, reviews: 0, asked: 0, photos: 0, compliments: 0, clean_weeks: 0, total: e.value * 3 })).sort((a, b) => b.total - a.total), error: null };
      if (n === 'hub_check_receive') { window.__mdRcv.push(a); const c = F.checks.find(x => x.id === a.p_id); if (c) c.status = a.p_undo ? 'out' : 'received'; return { data: null, error: null }; }
      return { data: null, error: null };
    };
    window.hqChecks = window.hqChecks || {};
    window.hqChecks.rows = () => F.checks; window.hqChecks.reload = async () => {};
    window.hqEquip = window.hqEquip || {};
    window.hqEquip.rows = () => noEquip ? [] : F.equip;
    window.hhMyTruck = () => ({ truck: 'Truck 3' });
    localStorage.setItem('wh-ops-weather-cache', JSON.stringify({ current: { temperature_2m: 43, weather_code: 3 }, locationLabel: 'Durham, NC' }));
  }, { F, onClock, noEquip });
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('hq:home-refresh')));
  await page.waitForTimeout(700);
  return { s, page, errors: s.errors || [] };
}

module.exports = { open, fixtures };
