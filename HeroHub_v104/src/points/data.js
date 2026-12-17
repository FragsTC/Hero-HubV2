// Leaderboard and Points data. The rules are ported from js/page-leaderboard.js, js/page-points.js and
// js/tech-month.js; the numbers come from the same places, unchanged:
//   window.hqPointKinds (js/preload.js)  the ways to score and what each is worth (the database's hub_private.points_rows
//                                        holds the same values; neither is changed here);
//   window.hqPoints(from, to)            the database's hub_points() totals, the same ones Home and the shop TV use;
//   window.hqPointRange(period, back)    New York weeks (Monday to Sunday) and months.
// Saves stay in the legacy files: Log a win (lbAddEntry), Remove (lbDeleteEntry), Tech of the Month (hqTechOfMonth).
import { hubdb } from '../lib/hubdb.js';

export const CHANGED = 'hq:points-changed';   // the legacy lbRender() fires this while the React pages are on
export const TOM_CHANGED = 'hq:tom-changed';  // js/tech-month.js fires this after a save

export const PERIODS = [{ id: 'week', label: 'Weekly' }, { id: 'month', label: 'Monthly' }, { id: 'all', label: 'All time' }];
export const CATS = [{ id: 'overall', label: 'Overall' }, { id: 'star5', label: '5★' }, { id: 'upsell', label: 'Upsells' }, { id: 'asked', label: 'Asked for' }];
export const WHEN = { week: 'this week', month: 'this month', all: 'all time' };
export const WAYS = 'Points come from approved upsells, five-star reviews, customers asking for you, clean weeks, photos and compliments.';
// The parts of a total, upsell dollars counted with upsells.
export const SHORT = { upsell: 'Upsells', star5: '5★ reviews', asked: 'Asked for', clean: 'Clean weeks', photo: 'Photos', compliment: 'Compliments' };

export function kinds() { return (typeof window !== 'undefined' && window.hqPointKinds) || []; }
export function kind(k) { return kinds().find(x => x[0] === k) || [k, k, 0, '--m-text-3']; }
export const n = v => Number(v || 0).toLocaleString('en-US');
export const pts = v => n(v) + ' point' + (Number(v) === 1 ? '' : 's');

// hub_points rows as the board's people: { key, name, p: points per part, t: total }. Nobody at 0.
export function toRows(list) {
  const w = k => kind(k)[2];
  return (list || []).map(r => ({
    key: 'id:' + r.staff_id, id: r.staff_id, name: r.name,
    p: { upsell: r.upsells * w('upsell') + r.dollar_pts * w('dollar'), star5: r.reviews * w('star5'), asked: r.asked * w('asked'),
      clean: r.clean_weeks * w('clean'), photo: r.photos * w('photo'), compliment: r.compliments * w('compliment') },
    t: r.total
  })).filter(r => r.t > 0);
}
export const val = (p, c) => (c === 'overall' ? p.t : p.p[c] || 0);
export function rank(rows, c) {
  return rows.slice().sort((a, b) => val(b, c) - val(a, c) || b.t - a.t || String(a.name).localeCompare(String(b.name)));
}
// Only people with points in the chosen category are listed when ranking by one (an Upsells ranking of people with no
// upsells says nothing).
export function ranked(rows, c) { return rank(c === 'overall' ? rows : rows.filter(r => val(r, c) > 0), c); }
export function findMe(rows, user) {
  const id = String((user && user.uid) || '').toLowerCase(), name = (user && user.username) || '';
  return rows.findIndex(r => (id ? r.key === 'id:' + id : !!name && r.name === name));
}
// Places moved since the period before: a number (up is positive), 'new', or null when there is nothing to compare.
export function moveOf(p, i, prevRank) {
  if (!prevRank) return null;
  const was = prevRank[p.key];
  return was ? was - (i + 1) : 'new';
}
export function prevRanks(prev, c) {
  if (!prev) return null;
  const out = {};
  ranked(prev, c).forEach((p, k) => { out[p.key] = k + 1; });
  return out;
}

// "Week ends in 3d 04h 12m" for the countdown, from the period's end.
export function leftText(period, end, now = Date.now()) {
  if (period === 'all') return 'Since Hero HQ started';
  const m = Math.max(0, Math.floor((end - now) / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mi = m % 60;
  const z = x => String(x).padStart(2, '0');
  return (period === 'week' ? 'Week' : 'Month') + ' ends in ' + d + 'd ' + z(h) + 'h ' + z(mi) + 'm';
}

// What the "You" card says: where you stand and what it takes to move up.
export function standing(rows, c, i, period) {
  if (i < 0) return { head: 'No points ' + (period === 'all' ? 'yet' : WHEN[period]), sub: rows.length ? 'Your first win puts you on the board.' : WAYS };
  const me = val(rows[i], c);
  if (i === 0) return { head: 'You’re in first', sub: rows[1] ? pts(me - val(rows[1], c)) + ' ahead of ' + rows[1].name : 'Nobody else on the board yet' };
  if (i < 3) return { head: 'You’re on the podium', sub: pts(val(rows[i - 1], c) - me + 1) + ' to pass ' + rows[i - 1].name + ' for #' + i };
  const gap = Math.max(1, val(rows[2], c) - me + 1);
  return { head: 'You’re #' + (i + 1) + ' of ' + rows.length, sub: pts(gap) + ' more gets you on the podium.' };
}

// The parts of one person's total, biggest first, without the empty ones.
export function partsOf(p) {
  return kinds().filter(k => k[0] !== 'dollar' && p && p.p[k[0]]).map(k => ({ key: k[0], name: SHORT[k[0]] || k[1], color: 'var(' + k[3] + ')', v: p.p[k[0]] }))
    .sort((a, b) => b.v - a.v);
}

// ---------- the How to earn points guide (the approved TV mockup's wording) ----------
// [hqPointKinds key, icon, what it takes], in the mockup's order.
export const RULES = [
  ['upsell', 'dollar', 'Log it in Hero HQ. When a manager approves it you get 3, plus 1 for every $100 of work.'],
  ['asked', 'user', 'A customer asks for you when they book.'],
  ['star5', 'star', 'A customer names you in a five-star review.'],
  ['clean', 'shield-check', 'None of your jobs needed a touch-up. Needs 3 or more days worked.'],
  ['photo', 'camera', 'Your before-and-after shots get posted on our socials.'],
  ['compliment', 'chat', 'A customer calls or writes in to thank you.']
];
export const GUIDE_SUB = 'The weekly board resets Monday. The monthly race adds up every point from the 1st.';
export const FINE = ['If an approved upsell is later rejected, its points come off.', 'A shared job’s points go to whoever logged it.', 'Dollar amounts never show on the TV.'];
// The worked example, from the current point values (3 + 1 per $100 on a $650 job, then a five-star review).
export function example() {
  const up = kind('upsell')[2], per = kind('dollar')[2], star = kind('star5')[2], extra = Math.floor(650 / 100) * per, first = up + extra;
  return { first, total: first + star, text: 'A $650 gutter cleaning is approved: ' + up + ' + ' + extra + ' = ' + first + ' points. The customer then names you in a five-star review: ' + (first + star) + ' points.' };
}

// ---------- ledger rows (Recent wins, Manage entries) ----------
export const WIN_KIND = { upsells: 'upsell', '5star': 'star5', star5: 'star5', asked: 'asked', photo: 'photo', compliment: 'compliment' };
export function agoShort(ts, now = Date.now()) {
  const m = Math.max(0, Math.round((now - ts) / 60000));
  if (m < 1) return 'just now'; if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60); if (h < 24) return h + 'h ago';
  return Math.round(h / 24) + 'd ago';
}
export function entryLabel(e) { return typeof window.lbEntryLabel === 'function' ? window.lbEntryLabel(e) : String(e.category || 'entry'); }
export function dayLabel(d) { return d ? (typeof window.hqDayLabel === 'function' ? window.hqDayLabel(d) : d) : 'No date'; }

// ---------- loaders (src/home/data/resource.js) ----------
const range = (p, back) => window.hqPointRange(p, back);
async function points(from, to) { return toRows(await window.hqPoints(from, to)); }

const boards = {};
// One period's board: this period, the one before (for movement) and all time (for the all-time rank).
export function board(period) {
  if (boards[period]) return boards[period];
  return (boards[period] = {
    key: 'points:' + period, tables: ['hub_leaderboard', 'hub_upsells'], events: [CHANGED], maxAge: 30000,
    async load() {
      const cur = range(period, 0), all = range('all', 0), prev = period === 'all' ? null : range(period, 1);
      const got = await Promise.all([points(cur.from, cur.to), prev ? points(prev.from, prev.to) : null, period === 'all' ? null : points(all.from, all.to)]);
      return { period, start: cur.from.getTime(), end: cur.to.getTime(), rows: got[0], prev: got[1], all: got[2] || got[0] };
    }
  });
}

// The win ledger (hub_leaderboard) with names, for Recent wins and, for managers, Manage entries. Notes stay off the
// device (keep: false).
export const ledger = {
  key: 'points:ledger', keep: false, tables: ['hub_leaderboard', 'hub_upsells'], events: [CHANGED], maxAge: 30000,
  async load() {
    const db = hubdb();
    const [map, staff] = await Promise.all([
      db.getMap('hub_leaderboard').catch(() => ({})),
      db.staffDirectory().catch(() => []),
      window.hqCheers ? window.hqCheers.ready().catch(() => null) : null
    ]);
    const names = {};
    (staff || []).forEach(s => { names[s.user_id] = s.display_name; });
    return { entries: Object.values(map || {}).filter(Boolean), names };
  }
};

// Tech of the Month picks (hub_recognition, kind tech_of_month), newest month first.
export const techOfMonth = {
  key: 'points:tom', tables: ['hub_recognition'], events: [TOM_CHANGED], maxAge: 60000,
  async load() {
    const map = await hubdb().getMap('hub_recognition');
    return Object.values(map || {}).filter(r => r && r.kind === 'tech_of_month')
      .sort((a, b) => String(b.month || '').localeCompare(String(a.month || '')) || (b.ts || 0) - (a.ts || 0))
      .slice(0, 1).map(r => ({ month: r.month, to: r.to, to_id: r.to_id, reason: r.reason || '' }));
  }
};
export function monthName(k) {
  const p = String(k || '').split('-');
  return p.length === 2 ? new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : '';
}
export function lastMonthKey() {
  const t = window.hqEtToday ? window.hqEtToday() : (d => ({ y: d.getFullYear(), m: d.getMonth() + 1 }))(new Date());
  const d = new Date(t.y, t.m - 2, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
