// Turns the rows public.hub_customer_galaxy() returns into dots, and places them. No React and no DOM in here, so
// the rules can be read (and tested) on their own.
//
// Where a dot sits means something:
//   distance from the middle = months since the last finished job (0 in the core, 36+ on the rim);
//   the arm                  = the town (Durham, Chapel Hill area, Cary area, Raleigh area, and Other when needed);
//   size                     = what the customer has spent with us (finished jobs).
// Colour is the group: a Hero Club tier when the customer has one, otherwise Active, Due or Lapsed.
export const DUE_MONTHS = 11;      // nothing booked and the last job was this long ago: time to call
export const LAPSED_MONTHS = 14;   // nothing booked and the last job was this long ago: lapsed
export const MAX_MONTHS = 36;
export const R_IN = 30, R_OUT = 430;   // radius of the core and the rim, in stage units (the stage is 940 x 660)

// Colours are for the dark stage only (the stage is navy in both themes). They differ in lightness as well as hue.
export const GROUPS = [
  { key: 'gold', label: 'Gold', color: '#F5C542', club: true },
  { key: 'silver', label: 'Silver', color: '#DCE4EE', club: true },
  { key: 'bronze', label: 'Bronze', color: '#D98C5F', club: true },
  { key: 'active', label: 'Active', color: '#2A9FE0' },
  { key: 'due', label: 'Due', color: '#4FE3C4' },
  { key: 'lapsed', label: 'Lapsed', color: '#F0676B' }
];
export const GROUP = Object.fromEntries(GROUPS.map(g => [g.key, g]));

const ARMS = [
  ['Durham', ['durham', 'bahama', 'rougemont']],
  ['Chapel Hill', ['chapel hill', 'carrboro', 'hillsborough', 'pittsboro', 'mebane', 'efland']],
  ['Cary', ['cary', 'apex', 'morrisville', 'holly springs', 'fuquay-varina', 'fuquay varina', 'new hill']],
  ['Raleigh', ['raleigh', 'wake forest', 'garner', 'clayton', 'knightdale', 'wendell', 'zebulon', 'rolesville', 'youngsville']]
];
export function armOf(city) {
  const c = String(city || '').trim().toLowerCase();
  for (let i = 0; i < ARMS.length; i++) if (ARMS[i][1].indexOf(c) >= 0) return i;
  return ARMS.length;   // Other
}

// A steady 0..1 number from a customer's id, so a dot is in the same place every time the page opens.
function rnd(seed) {
  let s = seed | 0;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const day = iso => { const p = String(iso).slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); };
export function monthsBetween(iso, now) { return Math.max(0, (now - day(iso)) / (864e5 * 30.4375)); }
export function radiusFor(months) { return R_IN + Math.pow(Math.min(months, MAX_MONTHS) / MAX_MONTHS, 0.8) * (R_OUT - R_IN); }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function monthYear(iso) { const d = day(iso); return MON[d.getMonth()] + ' ' + d.getFullYear(); }
export function shortDate(iso) { const d = day(iso); return MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); }
export function ago(months) { const m = Math.round(months); return m < 1 ? 'this month' : m === 1 ? '1 month ago' : m < 24 ? m + ' months ago' : 'over ' + Math.floor(m / 12) + ' years ago'; }
export const money = n => '$' + Math.round(n || 0).toLocaleString('en-US');

export function groupOf(months, booked, tier) {
  if (tier && GROUP[tier] && GROUP[tier].club) return tier;
  if (booked || months < DUE_MONTHS) return 'active';
  return months < LAPSED_MONTHS ? 'due' : 'lapsed';
}

// rows: [[acct, contact_id, name, city, last_done, jobs, spend, next_booked, commercial, tier], ...]
export function build(rows, now = new Date()) {
  const list = [];
  (Array.isArray(rows) ? rows : []).forEach(r => {
    if (!Array.isArray(r) || !r[4]) return;
    const months = monthsBetween(r[4], now), spend = +r[6] || 0, arm = armOf(r[3]);
    list.push({ acct: r[0] === 'c' ? 'c' : 'd', id: r[1], name: String(r[2] || 'No name'), city: String(r[3] || ''), last: r[4], jobs: +r[5] || 0, spend,
      next: r[7] || null, commercial: !!r[8], months, arm, group: groupOf(months, !!r[7], r[9]) });
  });
  const arms = ARMS.map(a => a[0]);
  if (list.some(d => d.arm === ARMS.length)) arms.push('Other');
  const step = Math.PI * 2 / arms.length;
  list.forEach((d, i) => {
    const R = rnd((+d.id || i) * 31 + (d.acct === 'c' ? 7 : 3)), g = () => (R() + R() + R() - 1.5) / 1.5;
    d.i = i;
    d.r = radiusFor(d.months) + g() * 9;
    // Arms sweep as they go out; the spread narrows toward the rim so the arms stay apart.
    d.ang = d.arm * step + d.r * 0.0048 + g() * (step * 0.36 - d.r * 0.0004);
    d.size = 1.2 + Math.min(1, Math.log(Math.max(d.spend, 150) / 150) / 4.2) * 3.6;
    d.x = 0; d.y = 0;
  });
  return { list, arms, step };
}

export function counts(list, pass) {
  const out = {}; GROUPS.forEach(g => { out[g.key] = 0; });
  list.forEach(d => { if (!pass || pass(d)) out[d.group]++; });
  return out;
}
// The customers most worth a call in one group: biggest spenders first.
export function top(list, group, n, pass) {
  return list.filter(d => d.group === group && (!pass || pass(d))).sort((a, b) => b.spend - a.spend).slice(0, n);
}
// ServiceMinder's page for a customer. Durham is office 2665, Cary 2667.
export function smLink(d) { return 'https://serviceminder.com/o/' + (d.acct === 'c' ? '2667' : '2665') + '/contacts/details/' + encodeURIComponent(d.id); }
