// Time off rules, as plain functions. They are the same rules js/timeoff.js uses (and the database enforces:
// hub_private.time_off_rules, migration 20261213120000_timeoff_approval_rules), moved here so the React page and its
// tests share one copy. Nothing in this file touches the page or the database.
//
// S, the state every function reads: { requests, staff, balances, events, me: { uid, role, name } }
//   requests: [{ id, status ('pending' | 'approved' | 'denied' | 'sick'), staff_id, employee, dates, hours, note, kind,
//               flags, usePto, managerNote, teamOnly, submittedTs }]
//   staff:    [{ id, name, active, role }]   balances: { key: record }   events: [{ id, title, date, type, scope }]

export const HOURS_PER_DAY = 8;
export const DEFAULT_ANNUAL = 40; // handbook: 5 days a year
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const CHIP = { pending: 'Pending', approved: 'Approved', denied: 'Declined', sick: 'Sick' };
export const KINDS = [['vacation', 'Vacation', 'sun'], ['personal', 'Personal', 'user'], ['appointment', 'Appointment', 'calendar-event']];
export const KIND_WORDS = { vacation: 'Vacation', personal: 'Personal', appointment: 'Appointment' };
export const FLAG_TEXT = { short_notice: 'Short notice', before_90_days: 'Before 90 days' };

// ---------- dates ----------
const pad = n => String(n).padStart(2, '0');
export function dateKey(y, m, d) { return y + '-' + pad(m + 1) + '-' + pad(d); }
export function keyOf(dt) { return dateKey(dt.getFullYear(), dt.getMonth(), dt.getDate()); }
export function todayKey(now) { return keyOf(now || new Date()); }
export function parts(dk) { const [y, m, d] = String(dk).split('-').map(Number); return { y, m: m - 1, d, wd: new Date(y, m - 1, d).getDay() }; }
export function addDays(dk, n) { const d = new Date(dk + 'T12:00:00'); d.setDate(d.getDate() + n); return keyOf(d); }
export function daysBetween(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5); }
export function isWeekend(dk) { return parts(dk).wd % 6 === 0; }
export function weekdaysBetween(from, to) {
  const out = [];
  for (let k = from, i = 0; k <= to && i < 400; i++) { if (!isWeekend(k)) out.push(k); k = addDays(k, 1); }
  return out;
}
const fmt = (dk, o) => { const p = parts(dk); return new Date(p.y, p.m, p.d).toLocaleDateString('en-US', o); };
export const fmtDate = dk => fmt(dk, { weekday: 'short', month: 'short', day: 'numeric' });
export const fmtFull = dk => fmt(dk, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
// Runs of days in a row: ['2026-12-21', '2026-12-22', '2026-12-28'] -> [[21, 22], [28]].
export function runs(dates) {
  const out = [];
  [...new Set(dates)].sort().forEach(dk => { const r = out[out.length - 1]; if (r && addDays(r[r.length - 1], 1) === dk) r.push(dk); else out.push([dk]); });
  return out;
}
export function runTitle(run) {
  const a = parts(run[0]), b = parts(run[run.length - 1]);
  if (run.length === 1) return MON[a.m] + ' ' + a.d;
  return a.m === b.m && a.y === b.y ? MON[a.m] + ' ' + a.d + ' – ' + b.d : MON[a.m] + ' ' + a.d + ' – ' + MON[b.m] + ' ' + b.d;
}
export const datesTitle = dates => runs(dates).map(runTitle).join(', ');
export function daysText(dates) {
  const r = runs(dates);
  if (dates.length === 1) return WD[parts(dates[0]).wd];
  if (r.length === 1 && dates.length < 7) return WD[parts(r[0][0]).wd] + ' – ' + WD[parts(r[0][r[0].length - 1]).wd];
  return dates.length + ' days';
}
// Monday to Friday of this week; from Friday on, the week ahead (as the legacy Team card does).
export function weekDays(now) {
  const d = new Date((now || new Date()).getFullYear(), (now || new Date()).getMonth(), (now || new Date()).getDate()), wd = d.getDay();
  d.setDate(d.getDate() + (wd >= 5 || wd === 0 ? (wd === 0 ? 1 : 8 - wd) : 1 - wd));
  return [0, 1, 2, 3, 4].map(i => { const x = new Date(d); x.setDate(d.getDate() + i); return keyOf(x); });
}

// ---------- people and roles ----------
export const roleOf = S => String((S.me && S.me.role) || '').toLowerCase();
export const isManager = S => ['admin', 'manager'].includes(roleOf(S));
export const isAdmin = S => roleOf(S) === 'admin';
export const staffById = (S, id) => (id ? S.staff.find(x => x.id === id) || null : null);
export const staffName = (S, id, fallback) => { const s = staffById(S, id); return (s && s.name) || fallback || ''; };
export const staffRole = (S, id) => { const s = staffById(S, id); return s ? s.role || '' : ''; };
export const activeStaff = S => S.staff.filter(x => x.active).sort((a, b) => a.name.localeCompare(b.name));
export function staffIdByName(staff, name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return '';
  const hits = staff.filter(x => x.name.trim().toLowerCase() === n);
  return hits.length === 1 ? hits[0].id : '';
}
export const isSick = r => !!r && r.status === 'sick';
// An admin decides anyone's request; a manager decides field techs' (and sales') requests, never their own or another
// manager's or admin's. Sick days are a manager's mark, not a request.
export function canDecide(S, r) {
  if (!r || r.teamOnly || isSick(r)) return false;
  const me = roleOf(S);
  if (me === 'admin') return true;
  if (me !== 'manager') return false;
  if (r.staff_id && r.staff_id === S.me.uid) return false;
  return !['admin', 'manager'].includes(staffRole(S, r.staff_id));
}
export const adminDecidesText = (S, r) => (r && r.staff_id && r.staff_id === S.me.uid ? 'Waiting on an admin' : 'An admin decides');

// ---------- requests ----------
// A database row -> the request the page reads. Sick days carry status "sick"; a sick mark taken back (status denied)
// is dropped. Older requests have only a name: it is matched to the staff list when exactly one person has it.
export function fromRow(row, staff) {
  const d = row.data || {};
  const sid = d.staff_id || staffIdByName(staff, d.employee);
  const status = d.type === 'sick' ? (row.status === 'approved' ? 'sick' : '') : row.status;
  const s = sid ? staff.find(x => x.id === sid) : null;
  return { ...d, staff_id: sid || '', employee: (s && s.name) || d.employee || '', id: row.id, status, submittedTs: Date.parse(row.created_at) };
}
export const datesOf = r => (Array.isArray(r.dates) ? r.dates : r.date ? [r.date] : []);
export const hoursOf = r => Number(r.hours || (datesOf(r).length || 1) * HOURS_PER_DAY);
export const kindWord = r => (r && KIND_WORDS[r.kind]) || '';
// `hidden`: ids of cancels still waiting out their Undo time; they no longer count anywhere.
export function live(S) { const h = S.hidden; return h && h.size ? S.requests.filter(r => !h.has(r.id)) : S.requests; }

function balanceRecord(S, staffId, fallbackName) {
  const nameKey = String(staffName(S, staffId, fallbackName) || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unknown';
  const rows = Object.keys(S.balances || {}).filter(k => {
    const b = S.balances[k] || {};
    if (staffId) return k === staffId || b.staff_id === staffId || (!b.staff_id && k === nameKey);
    return !b.staff_id && k === nameKey;
  }).map(k => S.balances[k]);
  rows.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  return rows[0] || {};
}
export function annualHours(S, staffId, fallbackName) {
  const rec = balanceRecord(S, staffId, fallbackName);
  return Number(rec.annualHours != null && rec.annualHours !== '' ? rec.annualHours : DEFAULT_ANNUAL);
}
// { annual, used, pending, available }: approved (and sick days taken from PTO) are used; pending are held.
export function balance(S, staffId, fallbackName) {
  const annual = annualHours(S, staffId, fallbackName);
  const mine = live(S).filter(r => (staffId ? r.staff_id === staffId : !r.staff_id && r.employee === fallbackName));
  const used = mine.filter(r => r.status === 'approved' || (r.status === 'sick' && r.usePto)).reduce((n, r) => n + hoursOf(r), 0);
  const pending = mine.filter(r => r.status === 'pending').reduce((n, r) => n + hoursOf(r), 0);
  return { annual, used, pending, available: Math.max(0, annual - used - pending) };
}
export function sickDaysThisYear(S, staffId, now) {
  const y = String((now || new Date()).getFullYear());
  return S.requests.filter(r => isSick(r) && r.staff_id === staffId).reduce((n, r) => n + datesOf(r).filter(dk => dk.slice(0, 4) === y).length, 0);
}
export const waitingOnMe = S => live(S).filter(r => r.status === 'pending' && canDecide(S, r));
// Pending requests only an admin can decide (a manager's own, another manager's): listed with no buttons.
export const adminOnly = S => live(S).filter(r => r.status === 'pending' && !r.teamOnly && !isSick(r) && !canDecide(S, r));

// ---------- the request picker ----------
export const holidayOn = (S, dk) => S.events.find(e => e.date === dk && String(e.type || '').toLowerCase() === 'holiday') || null;
export const eventsOn = (S, dk) => S.events.filter(e => e.date === dk);
export function requestsOn(S, staffId, dk) {
  return staffId ? live(S).filter(r => r.staff_id === staffId && r.status !== 'denied' && datesOf(r).includes(dk)) : [];
}
// 'appr', 'sick', 'pend', 'hol' or '' for the person the request is for.
export function dayState(S, staffId, dk) {
  const mine = requestsOn(S, staffId, dk);
  if (mine.some(r => r.status === 'approved')) return 'appr';
  if (mine.some(r => r.status === 'sick')) return 'sick';
  if (mine.some(r => r.status === 'pending')) return 'pend';
  return holidayOn(S, dk) ? 'hol' : '';
}
export const STATE_WORDS = { appr: 'Approved time off', sick: 'Out sick', pend: 'Pending request', hol: 'Company holiday' };
export const dayBlocked = (S, staffId, dk, tk) => dk < tk || isWeekend(dk) || !!dayState(S, staffId, dk);

// Handbook rules: 2 weeks' notice, and PTO from 90 days after hire. They warn; a manager can still approve (override).
export function hireDate(staffId) {
  const list = (typeof window !== 'undefined' && window.empProfileData) || [];
  const p = list.find(x => x && (x.staffId === staffId || x.userId === staffId || x.id === 'login-' + staffId) && /^\d{4}-\d{2}-\d{2}$/.test(x.hireDate || ''));
  return p ? p.hireDate : '';
}
export function flagsFor(staffId, dates, tk, hire) {
  const first = [...dates].sort()[0]; if (!first) return [];
  const out = [];
  if (first < addDays(tk, 14)) out.push('short_notice');
  if (hire && first < addDays(hire, 90)) out.push('before_90_days');
  return out;
}
// The lines under the picked days in the request sheet.
export function warnings(S, staffId, name, dates, tk, hire) {
  if (!staffId) return [];
  const flags = flagsFor(staffId, dates, tk, hire), admin = isAdmin(S), lines = [];
  const tail = ' You can still send it, and a manager decides.';
  if (flags.includes('short_notice')) lines.push('Less than 2 weeks’ notice. The handbook asks for 2 weeks.' + (admin ? '' : tail));
  if (flags.includes('before_90_days')) lines.push('PTO starts after 90 days (from ' + fmtDate(addDays(hire, 90)) + ').' + (admin ? '' : tail));
  const over = overBy(S, staffId, dates.length);
  const who = staffId === S.me.uid ? 'you have' : name + ' has';
  if (over > 0) lines.push('This is ' + over + ' hrs more than ' + who + ' left.' + (admin ? '' : ' You can still send it, and a manager decides whether to allow it.'));
  if (dates.length && admin) lines.push('You’re an admin, so this is approved as soon as you add it.');
  else if (dates.length && roleOf(S) === 'manager' && ['admin', 'manager'].includes(staffRole(S, staffId)))
    lines.push('An admin approves ' + (staffId === S.me.uid ? 'your' : name + '’s') + ' time off. Managers can’t approve their own.');
  return lines;
}
export function overBy(S, staffId, days) {
  if (!staffId || !days) return 0;
  return Math.max(0, days * HOURS_PER_DAY - balance(S, staffId).available);
}

// ---------- coverage (what a manager sees before approving) ----------
export function onDate(S, dk, statuses) {
  const want = statuses && statuses.includes('approved') && !statuses.includes('sick') ? statuses.concat('sick') : statuses;
  return live(S).filter(r => datesOf(r).includes(dk) && (!want || want.includes(r.status)));
}
export function coverage(S, dates, ignoreId) {
  const days = (dates || []).map(dk => {
    const reqs = onDate(S, dk, ['approved', 'pending']).filter(r => r.id !== ignoreId);
    // As before: a sick day is out, but only approved and pending requests count toward the risk.
    const total = reqs.filter(r => r.status === 'approved' || r.status === 'pending').length;
    const eventCount = eventsOn(S, dk).length;
    let risk = 'low';
    if (total >= 3 || (total >= 2 && eventCount)) risk = 'high';
    else if (total >= 2 || eventCount) risk = 'medium';
    return { dk, reqs, total, eventCount, risk };
  });
  return { risk: days.some(d => d.risk === 'high') ? 'high' : days.some(d => d.risk === 'medium') ? 'medium' : 'low', days };
}
// The confirm text for a risky approval, or '' when coverage is clear.
export function coverageQuestion(S, r) {
  const cov = coverage(S, datesOf(r), r.id);
  if (cov.risk === 'low') return '';
  const risky = cov.days.filter(d => d.risk !== 'low');
  const offN = risky.some(d => d.total), evN = risky.some(d => d.eventCount);
  const why = offN && evN ? 'Some days already have people off and a company event.' : evN ? 'Some days have a company event on the calendar.' : 'Some days already have people off.';
  const lines = risky.map(d => {
    const bits = [];
    if (d.total) bits.push(d.total + ' ' + (d.total === 1 ? 'person' : 'people') + ' off');
    if (d.eventCount) bits.push(eventsOn(S, d.dk).map(e => e.title || 'Event').join(', '));
    return fmtDate(d.dk) + ': ' + bits.join(', ');
  }).slice(0, 4).join('\n');
  return (cov.risk === 'high' ? 'High' : 'Medium') + ' coverage risk for this approval.\n\n' + why + '\n' + lines + '\n\nApprove anyway?';
}
export function coverageLine(S, r) {
  const cov = coverage(S, datesOf(r), r.id);
  if (cov.risk === 'low') return { risk: 'low', text: 'Coverage clear' };
  const text = cov.days.filter(d => d.risk !== 'low').map(d => fmtDate(d.dk) + ': ' + (d.reqs.map(x => x.employee + (x.status === 'pending' ? ' (pending)' : '')).join(', ') || 'company event')).join('; ');
  return { risk: cov.risk, text };
}

// ---------- the team (who is off) ----------
// The same rows the database function hub_team_time_off returns, from what this page already has. Used when the
// function is not there, and for managers, who can read every request.
export function localTeamRows(S, from, to) {
  const mgr = isManager(S), out = [];
  live(S).forEach(r => {
    if (!(r.status === 'approved' || r.status === 'sick' || (mgr && r.status === 'pending'))) return;
    const dates = datesOf(r).filter(dk => dk >= from && dk <= to);
    if (dates.length) out.push({ ref: r.id, staff_id: r.staff_id || null, name: r.employee || 'Someone', kind: 'off', status: r.status === 'pending' ? 'pending' : 'approved', dates });
  });
  S.events.forEach(e => {
    if (String(e.type || '').toLowerCase() === 'holiday' && e.date >= from && e.date <= to) out.push({ ref: e.id, staff_id: null, name: e.title || 'Company holiday', kind: 'holiday', status: 'approved', dates: [e.date] });
  });
  return out;
}
// Merge rows by kind and ref: [{ ref, staff_id, name, kind, status, dates: Set }].
export function mergeTeam(rows) {
  const map = new Map();
  rows.forEach(r => {
    const key = (r.kind || 'off') + ':' + r.ref;
    const cur = map.get(key) || { ref: r.ref, staff_id: r.staff_id || null, name: r.name || 'Someone', kind: r.kind || 'off', status: r.status === 'pending' ? 'pending' : 'approved', dates: new Set() };
    (r.dates || []).forEach(d => cur.dates.add(String(d).slice(0, 10)));
    map.set(key, cur);
  });
  return [...map.values()];
}
// Who is off on a day: { people: [{ name, status }], holiday }.
export function teamOn(team, dk) {
  const people = new Map(); let holiday = null;
  team.forEach(r => {
    if (!r.dates.has(dk)) return;
    if (r.kind === 'holiday') { holiday = holiday || r.name; return; }
    const key = r.staff_id || r.name, cur = people.get(key);
    if (!cur || (cur.status === 'pending' && r.status !== 'pending')) people.set(key, { name: r.name, status: r.status, staff_id: r.staff_id });
  });
  return { people: [...people.values()].sort((a, b) => (a.status === 'pending') - (b.status === 'pending') || a.name.localeCompare(b.name)), holiday };
}
// First names, with a last initial when two people share one.
export function shortNames(team) {
  const full = new Set(team.filter(r => r.kind === 'off').map(r => r.name)), firsts = {};
  full.forEach(n => { const f = n.trim().split(/\s+/)[0]; (firsts[f] = firsts[f] || new Set()).add(n); });
  const out = {};
  full.forEach(n => { const p = n.trim().split(/\s+/); out[n] = firsts[p[0]].size > 1 && p[1] ? p[0] + ' ' + p[1][0] + '.' : p[0]; });
  return out;
}
export function compactRun(run) {
  const a = parts(run[0]), b = parts(run[run.length - 1]);
  if (run.length === 1) return MON[a.m] + ' ' + a.d;
  return a.m === b.m ? MON[a.m] + ' ' + a.d + '–' + b.d : MON[a.m] + ' ' + a.d + '–' + MON[b.m] + ' ' + b.d;
}
export function whenText(ds) { return runs(ds).map(r => (r.length === 1 ? WD[parts(r[0]).wd] : WD[parts(r[0]).wd] + ' – ' + WD[parts(r[r.length - 1]).wd])).join(', '); }
// Who is off Monday to Friday, one entry per person; pending only when none of their days this week is approved.
export function weekPeople(team, days) {
  const people = new Map(), hols = new Map();
  days.forEach(dk => {
    const on = teamOn(team, dk);
    if (on.holiday && !hols.has(dk)) hols.set(dk, on.holiday);
    on.people.forEach(p => {
      const k = String(p.staff_id || p.name).toLowerCase(), cur = people.get(k) || { name: p.name, days: [], pending: true };
      cur.days.push(dk); if (p.status !== 'pending') cur.pending = false; people.set(k, cur);
    });
  });
  const list = [...people.values()].sort((x, y) => x.days[0].localeCompare(y.days[0]) || x.name.localeCompare(y.name));
  return { list, hols: [...hols.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([dk, name]) => ({ dk, name })) };
}
// "Also off" for the picked days: everyone else off on any of them, with their days and whether only pending.
export function alsoOff(team, dates, staffId) {
  const sel = new Set(dates), people = new Map();
  team.forEach(r => {
    if (r.kind !== 'off' || (staffId && r.staff_id === staffId)) return;
    const hit = [...r.dates].filter(d => sel.has(d)); if (!hit.length) return;
    const key = r.staff_id || r.name, cur = people.get(key) || { name: r.name, dates: new Set(), pending: true };
    hit.forEach(d => cur.dates.add(d));
    if (r.status !== 'pending') cur.pending = false;
    people.set(key, cur);
  });
  return [...people.values()].map(p => ({ ...p, dates: [...p.dates].sort() })).sort((a, b) => a.dates[0].localeCompare(b.dates[0]) || a.name.localeCompare(b.name));
}
export const initials = n => String(n || '').trim().split(/\s+/).map(p => p.charAt(0)).join('').slice(0, 2).toUpperCase() || '?';
