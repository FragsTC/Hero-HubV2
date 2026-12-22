// What the truck board shows, worked out from the same records the rest of the app uses (js/truck-maint.js,
// js/truck-repairs.js, js/field-data.js, js/today.js). One model per truck: its cells, its maintenance items matched to
// the board's columns by name, and anything else on its schedule. Also "Needs attention" and the board's saves.
import { F, MT, norm, tag, truckStatus, plural, miles, pos, today, checkName } from './data.js';

const SOON_MILES = 500;
const named = re => r => re.test(String(r.name || ''));
// key = the starter item in HQMaint.DEFAULTS this column fills in when a truck has none yet.
export const ITEMS = [
  { k: 'oil', key: 'oil', label: 'Oil change', is: named(/\boil\b/i) },
  { k: 'tires', key: 'tires', label: 'Tire rotation', is: named(/\btires?\b|\brotat/i) },
  { k: 'reg', key: 'reg', label: 'Registration', is: named(/regist/i) },
  { k: 'ins', key: 'ins', label: 'Insurance', is: named(/insur/i) },
  { k: 'si', key: 'insp', label: 'State inspection', is: r => /inspect/i.test(String(r.name || '')) && !/regist|tire/i.test(String(r.name || '')) }
];
export const COLS = [{ k: 'mi', label: 'Mileage' }, { k: 'last', label: 'Last inspection' }, { k: 'reps', label: 'Open repairs' }].concat(ITEMS);
export const colOf = k => COLS.find(c => c.k === k);
const starter = c => ((MT() && MT().DEFAULTS) || []).find(d => d.key === c.key) || { name: c.label, kind: 'date' };

const at = s => new Date(s + 'T12:00:00');
const daysTo = d => Math.round((at(d) - at(today())) / 864e5);
// "May 31", with the year once it is most of a year away either side.
export const day = d => at(d).toLocaleDateString('en-US', Object.assign({ month: 'short', day: 'numeric' }, Math.abs(daysTo(d)) > 330 ? { year: 'numeric' } : {}));
const away = n => (n > 75 ? 'in ' + Math.round(n / 30.4) + ' mo' : 'in ' + plural(n, 'day'));

// One maintenance item as a cell: what is left in bold, when it is due under it. st: bad | warn | ''.
export function dueCell(x) {
  if (!x) return { none: true };
  const { s } = x, d = s.daysLeft, m = s.milesLeft;
  if (s.state === 'none') return s.dueMiles != null ? { b: 'At ' + miles(s.dueMiles), s: 'add mileage', quiet: true } : { none: true };
  const st = s.state === 'overdue' ? 'bad' : s.state === 'soon' ? 'warn' : '';
  const byMiles = m != null && (st === 'bad' ? m <= 0 : st === 'warn' ? m <= SOON_MILES : true);
  if (byMiles) return m <= 0 ? { b: miles(-m) + ' mi over', s: 'at ' + miles(s.dueMiles), st } : { b: miles(m) + ' mi', s: 'at ' + miles(s.dueMiles), st, left: true };
  if (d < 0) return { b: plural(-d, 'day') + ' late', s: 'was ' + day(s.dueDate), st };
  if (st) return d === 0 ? { b: 'Today', s: 'due ' + day(s.dueDate), st } : { b: plural(d, 'day'), s: 'due ' + day(s.dueDate), st, left: true };
  return { b: day(s.dueDate), s: away(d), st };
}
function lastCell(st, wk) {
  const x = st.last, key = wk && wk.key;
  if (key === 'missed' && !st.shop) return { b: 'Missed Monday', s: x ? 'last ' + day(x.date) : 'none before', st: 'bad' };
  if (!x) return { none: true };
  const when = x.date === today() ? 'today' : day(x.date), s = st.oos ? 'Out of Service' : x.status || 'Complete';
  if (s === 'Out of Service') return { b: 'Failed', s: when, st: 'bad' };
  if (s === 'Needs Review') return { b: 'Needs review', s: when, st: 'warn' };
  if (key === 'due' && !st.shop) return { b: 'Due today', s: 'last ' + when, st: 'warn' };
  return { b: s === 'Resolved' ? 'Fixed' : 'Passed', s: when };
}
export const repairName = r => (r.label ? checkName(r.label) : r.note || 'Note on inspection');

// reps = open repairs on the truck; seen = the ones this person may open (a tech sees those on trucks they drive).
export function truckModel(d, st, wk, reps, seen, insp) {
  const M = MT(); let rows = [], cur = null;
  try { if (M) { rows = M.rows(d.name, insp); cur = M.current(d.name, insp); } } catch (e) { rows = []; }
  const used = {}, items = {};
  ITEMS.forEach(c => { const x = rows.find(r => !used[r.r.id] && c.is(r.r)) || null; if (x) used[x.r.id] = 1; items[c.k] = x; });
  const cells = {
    mi: cur ? { b: miles(cur.miles), s: cur.date ? 'read ' + (cur.date === today() ? 'today' : day(cur.date)) : cur.src === 'service' ? 'at last service' : '' } : { none: true },
    last: lastCell(st, wk),
    reps: reps.length ? { b: plural(reps.length, 'repair'), s: seen.length ? repairName(seen[0]) : '', st: reps.some(r => r.must) ? 'bad' : 'warn' } : { b: 'None', s: '', quiet: true }
  };
  ITEMS.forEach(c => { cells[c.k] = dueCell(items[c.k]); });
  return { d, name: d.name, st, wk, status: truckStatus(st, wk), cur, rows, items, extra: rows.filter(x => !used[x.r.id]), reps, seen, cells };
}

// Everything broken, late or due on any truck, worst first: out of service, overdue, missed inspection, other
// repairs, due soon. go = the part of the truck's details it opens.
export function attention(models) {
  const out = [];
  models.forEach(m => {
    const add = (sv, key, text, tag_, tone, go) => out.push({ k: m.name + ':' + key, truck: m.name, sv, text, tag: tag_, tone, go });
    const must = m.seen.filter(r => r.must);
    if (m.st.oos && !must.length) add(0, 'oos', (m.st.issues[0] && (m.st.issues[0].note || m.st.issues[0].label)) || 'Failed its last inspection', 'Out of service', 'bad', 'insp');
    m.seen.forEach(r => add(r.must ? 0 : 3, 'r' + r.id, r.note || repairName(r), r.must ? 'Out of service' : 'Repair', r.must ? 'bad' : 'warn', 'rep'));
    if (m.st.inactive && !m.st.oos) add(3, 'shop', 'Turned off in the truck list', 'In the shop', 'warn', 'rep');
    if (m.wk && m.wk.key === 'missed' && !m.st.shop) add(2, 'missed', 'No inspection yet this week', 'Missed Monday', 'bad', 'insp');
    if (m.wk && m.wk.key === 'due' && !m.st.shop) add(4, 'due', 'Weekly inspection', 'Due today', 'warn', 'insp');
    m.rows.forEach(x => {
      const c = dueCell(x); if (!c.st) return;
      add(c.st === 'bad' ? 1 : 4, 'm' + x.r.id, x.r.name, c.b === 'Today' ? 'Due today' : c.b + (c.left ? ' left' : ''), c.st, 'mt');
    });
  });
  return out.map((x, i) => [x, i]).sort((a, b) => (a[0].sv - b[0].sv) || (a[1] - b[1])).map(x => x[0]);
}
export const isBlank = models => models.every(m => !m.cur && !m.rows.length);

// ---------- filling in ----------
// How a column is typed: miles (an odometer figure), due (a due date), done (the date it was last done, for an item that
// only counts months).
export function fieldKind(m, k) {
  if (k === 'mi') return 'miles';
  const x = m.items[k], r = x ? x.r : starter(colOf(k));
  return r.kind === 'date' ? 'due' : pos(r.everyMiles) ? 'miles' : 'done';
}
export const fieldLabel = (m, k) => (k === 'mi' ? 'Now at' : { miles: 'Last done at', due: 'Due', done: 'Last done' }[fieldKind(m, k)]);
export function fieldValue(m, k) {
  if (k === 'mi') return m.cur ? miles(m.cur.miles) : '';
  const x = m.items[k]; if (!x) return '';
  const kind = fieldKind(m, k);
  return kind === 'due' ? x.r.dueDate || '' : kind === 'done' ? x.r.lastDate || '' : pos(x.r.lastMiles) ? miles(pos(x.r.lastMiles)) : '';
}
function plain(t) { const e = new Error(t); e.plain = true; return e; }
// What is wrong with a typed value, in words, or ''.
export function badValue(m, k, v) {
  const label = colOf(k).label.toLowerCase(), kind = fieldKind(m, k), s = String(v || '').trim();
  if (!s) return k === 'mi' || kind === 'due' ? m.name + ' already has a ' + (k === 'mi' ? 'mileage' : label + ' date') + '. Change it, or put the old one back.' : '';
  if (kind === 'miles') { const n = Number(s.replace(/[,\s]/g, '')); return isFinite(n) && n > 0 && n < 1e7 ? '' : m.name + ' ' + label + ' should be a number of miles.'; }
  return /^20\d{2}-\d{2}-\d{2}$/.test(s) && (kind !== 'done' || s <= today()) ? '' : 'Check the ' + label + ' date on ' + m.name + '.';
}
export const isLower = (m, k, v) => k === 'mi' && !!m.cur && Number(String(v).replace(/[,\s]/g, '')) < m.cur.miles;
// Saves one figure and gives back what HQMaint.undo needs. A lower mileage has been confirmed by the time it gets here.
export async function saveField(m, k, v, insp) {
  const M = MT(), bad = badValue(m, k, v); if (!M) throw plain('Maintenance isn’t available on this device.');
  if (bad) throw plain(bad);
  if (k === 'mi') return M.setMiles(m.name, { miles: v, force: true }, insp);
  const x = m.items[k], r = x ? M.rec(x.r.id) || x.r : starter(colOf(k)), kind = fieldKind(m, k);
  return M.saveItem(x ? x.r.id : '', m.name, {
    name: r.name, kind: r.kind, everyMiles: r.everyMiles || '', everyMonths: r.everyMonths || '', repeatMonths: r.everyMonths || '',
    dueDate: kind === 'due' ? v : r.dueDate || '', lastDate: kind === 'done' ? v : r.lastDate || '', lastMiles: kind === 'miles' ? v : r.lastMiles || ''
  });
}

