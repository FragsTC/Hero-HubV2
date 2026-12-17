// The time off rules in src/timeoff/model.js, without a browser.  Run: node tests/rtimeoff/model-test.mjs
import * as M from '../../HeroHub_v104/src/timeoff/model.js';
let fail = 0;
const t = (name, ok) => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) fail++; };
const staff = [{ id: 'adm', name: 'Ann Admin', active: true, role: 'admin' }, { id: 'mgr', name: 'Max Manager', active: true, role: 'manager' },
  { id: 'mg2', name: 'Mia Manager', active: true, role: 'manager' }, { id: 'tec', name: 'Tom Tech', active: true, role: 'field' }, { id: 'te2', name: 'Tom Two', active: true, role: 'field' }];
const S = (role, uid, requests = [], extra = {}) => ({ staff, requests, balances: {}, events: [], team: [], hidden: new Set(), me: { uid, role, name: '' }, ...extra });
const req = (id, staff_id, status, dates, more) => ({ id, staff_id, employee: staff.find(s => s.id === staff_id).name, status, dates, ...more });

// who decides
const r = { tech: req('1', 'tec', 'pending', ['2027-03-01']), mgr: req('2', 'mgr', 'pending', ['2027-03-02']), mg2: req('3', 'mg2', 'pending', ['2027-03-03']) };
t('admin decides everyone', ['tech', 'mgr', 'mg2'].every(k => M.canDecide(S('admin', 'adm'), r[k])));
t('manager decides techs only', M.canDecide(S('manager', 'mgr'), r.tech) && !M.canDecide(S('manager', 'mgr'), r.mgr) && !M.canDecide(S('manager', 'mgr'), r.mg2));
t('tech decides nothing', !M.canDecide(S('field', 'tec'), r.te2 || r.tech));
t('sick days are not decided', !M.canDecide(S('admin', 'adm'), req('4', 'tec', 'sick', ['2027-03-01'])));
t('own request says waiting on an admin', M.adminDecidesText(S('manager', 'mgr'), r.mgr) === 'Waiting on an admin' && M.adminDecidesText(S('manager', 'mgr'), r.mg2) === 'An admin decides');

// rows from the database
const row = M.fromRow({ id: 'x', status: 'approved', created_at: '2026-12-01T00:00:00Z', data: { type: 'sick', employee: 'Tom Tech', dates: ['2026-12-02'] } }, staff);
t('sick row maps to status sick and finds the person by name', row.status === 'sick' && row.staff_id === 'tec');
t('sick taken back is dropped', M.fromRow({ id: 'y', status: 'denied', data: { type: 'sick' } }, staff).status === '');

// balance
const B = S('field', 'tec', [req('a', 'tec', 'approved', ['2027-01-04', '2027-01-05']), req('b', 'tec', 'pending', ['2027-02-01']), req('c', 'tec', 'denied', ['2027-02-02']),
  req('d', 'tec', 'sick', ['2027-01-06'], { usePto: true }), req('e', 'tec', 'sick', ['2027-01-07'], { usePto: false })], { balances: { tec: { staff_id: 'tec', annualHours: 80, updatedAt: 1 } } });
const b = M.balance(B, 'tec');
t('balance: used counts approved + sick on PTO, pending held', b.annual === 80 && b.used === 24 && b.pending === 8 && b.available === 48);
t('a hidden (cancelling) request no longer counts', M.balance({ ...B, hidden: new Set(['b']) }, 'tec').pending === 0);
t('default annual is 40', M.balance(S('field', 'te2'), 'te2').annual === 40);
t('over by', M.overBy(B, 'tec', 7) === 8 && M.overBy(B, 'tec', 6) === 0);

// picker and handbook flags
t('weekends', M.isWeekend('2027-03-06') && M.isWeekend('2027-03-07') && !M.isWeekend('2027-03-08'));
t('day states', M.dayState(B, 'tec', '2027-01-04') === 'appr' && M.dayState(B, 'tec', '2027-02-01') === 'pend' && M.dayState(B, 'tec', '2027-01-06') === 'sick' && M.dayState(B, 'tec', '2027-02-02') === '');
t('short notice and 90 days', M.flagsFor('tec', ['2027-01-05'], '2027-01-01', '2026-12-01').join() === 'short_notice,before_90_days' && !M.flagsFor('tec', ['2027-06-01'], '2027-01-01', '2026-01-01').length);
t('weekdays between skips weekends', M.weekdaysBetween('2027-03-05', '2027-03-09').join() === '2027-03-05,2027-03-08,2027-03-09');
t('run titles', M.datesTitle(['2027-03-01', '2027-03-02', '2027-03-04']) === 'Mar 1 – 2, Mar 4');

// coverage
const C = S('admin', 'adm', [req('p1', 'tec', 'pending', ['2027-04-05']), req('a1', 'te2', 'approved', ['2027-04-05']), req('a2', 'mg2', 'approved', ['2027-04-05']), req('s1', 'mgr', 'sick', ['2027-04-05'])]);
t('coverage: 2 others off = medium', M.coverage(C, ['2027-04-05'], 'p1').risk === 'medium');
t('coverage: sick days do not add to the risk', M.coverage(C, ['2027-04-05'], 'p1').days[0].total === 2);
t('coverage: plus an event = high', M.coverage({ ...C, events: [{ id: 'e', date: '2027-04-05', title: 'Safety' }] }, ['2027-04-05'], 'p1').risk === 'high');
t('coverage question names the day', /Mon, Apr 5: 2 people off/.test(M.coverageQuestion(C, C.requests[0])));

// team
const team = M.mergeTeam([{ ref: '1', staff_id: 'tec', name: 'Tom Tech', kind: 'off', status: 'approved', dates: ['2027-04-05'] }, { ref: '2', staff_id: 'te2', name: 'Tom Two', kind: 'off', status: 'pending', dates: ['2027-04-05', '2027-04-06'] },
  { ref: 'h', staff_id: null, name: 'Closed', kind: 'holiday', status: 'approved', dates: ['2027-04-07'] }]);
const on = M.teamOn(team, '2027-04-05');
t('team on a day: approved first', on.people.map(p => p.name).join() === 'Tom Tech,Tom Two' && !on.holiday && M.teamOn(team, '2027-04-07').holiday === 'Closed');
t('short names add an initial when first names clash', M.shortNames(team)['Tom Two'] === 'Tom T.');
t('also off leaves out the person asking', M.alsoOff(team, ['2027-04-05', '2027-04-06'], 'tec').map(p => p.name + ':' + p.dates.length + ':' + p.pending).join() === 'Tom Two:2:true');
const wk = M.weekPeople(team, ['2027-04-05', '2027-04-06', '2027-04-07', '2027-04-08', '2027-04-09']);
t('week people', wk.list.length === 2 && wk.hols.length === 1);
t('week days: Friday shows next week', M.weekDays(new Date(2027, 3, 9))[0] === '2027-04-12' && M.weekDays(new Date(2027, 3, 7))[0] === '2027-04-05');

console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
