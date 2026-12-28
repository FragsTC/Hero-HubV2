// Turns the rows public.hub_customer_galaxy() returns into dots, and places them. No React and no DOM in here, so
// the rules can be read (and tested) on their own.
//
// Where a dot sits means something:
//   distance from the middle = months since the last finished job (0 in the core, 36+ on the rim);
//   the arm                  = the town (Durham, Chapel Hill area, Cary area, Raleigh area, and Other when needed);
//   the arm's width          = how many customers the town has, so every arm is about as full as the next;
//   size                     = what the customer has spent with us (a dot's area follows the dollars).
// Colour is the group: a Hero Club tier when the customer has one, otherwise Active, Due or Lapsed. Inside Active and
// Lapsed the shade follows the last job: the longer ago, the deeper (shadeOf). Dots are then nudged apart (spread) so
// thousands of them read as thousands, not as one blob.
export const DUE_MONTHS = 11;      // nothing booked and the last job was this long ago: time to call
export const LAPSED_MONTHS = 14;   // nothing booked and the last job was this long ago: lapsed
export const MAX_MONTHS = 36;
export const R_IN = 44, R_OUT = 430;   // radius of the core and the rim, in stage units
export const SWIRL = 0.0092;           // how far an arm turns per unit of radius

// Colours are for the dark stage only (the stage is navy in both themes). They differ in lightness as well as hue.
export const GROUPS = [
  { key: 'gold', label: 'Gold', color: '#F5C542', club: true },
  { key: 'silver', label: 'Silver', color: '#DCE4EE', club: true },
  { key: 'bronze', label: 'Bronze', color: '#D98C5F', club: true },
  { key: 'active', label: 'Active', color: '#2A9FE0', shades: ['#A6E3FF', '#6CC8FA', '#3BABF0', '#2A8FE6'], from: 0, to: DUE_MONTHS },
  { key: 'due', label: 'Due', color: '#4FE3C4' },
  { key: 'lapsed', label: 'Lapsed', color: '#F0676B', shades: ['#FF9C8F', '#FA7683', '#EA5F8C', '#C9579F', '#9C58B4'], from: LAPSED_MONTHS, to: 32 }
];
export const GROUP = Object.fromEntries(GROUPS.map(g => [g.key, g]));

// The colour of one dot. Groups with shades go from bright (just happened) to deep (long ago).
export function shadeOf(d) {
  const g = GROUP[d.group]; if (!g.shades) return g.color;
  const t = Math.max(0, Math.min(0.999, (d.months - g.from) / (g.to - g.from)));
  return g.shades[Math.floor(t * g.shades.length)];
}
export function sizeFor(spend) { return Math.max(1.15, Math.min(7, 0.062 * Math.sqrt(Math.max(0, spend)))); }
export const BIG_SPEND = 2500;     // dots from here up get a glow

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
export function rnd(seed) {
  let s = seed | 0;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const day = iso => { const p = String(iso).slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); };
export function monthsBetween(iso, now) { return Math.max(0, (now - day(iso)) / (864e5 * 30.4375)); }
export function radiusFor(months) { return R_IN + Math.pow(Math.min(months, MAX_MONTHS) / MAX_MONTHS, 0.74) * (R_OUT - R_IN); }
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

// Archived customers: a manager said we do no more work for them. The row keeps the last finished job of that day, so
// a customer who books, or has a job after it, shows again by themselves.
export const keyOf = d => d.acct + ':' + d.id;
export function stillArchived(d, row) { return !!row && !d.next && String(d.last).slice(0, 10) <= String(row.last_done).slice(0, 10); }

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
  // Each town gets a share of the circle that follows its customers, with a floor so a small one still has a place.
  const n = arms.map((a, i) => list.reduce((c, d) => c + (d.arm === i ? 1 : 0), 0)), floor = list.length * 0.05;
  const share = n.map(c => Math.max(c, floor)), all = share.reduce((a, b) => a + b, 0) || 1;
  let from = 0;
  const lanes = share.map(c => { const w = c / all * Math.PI * 2, lane = { mid: from + w / 2, half: w / 2 * 0.8 }; from += w; return lane; });
  list.forEach((d, i) => {
    const R = rnd((+d.id || i) * 31 + (d.acct === 'c' ? 7 : 3)), lane = lanes[d.arm];
    d.i = i;
    d.r = radiusFor(d.months);
    // Fuller along the spine of the arm, thinner at its edges.
    d.off = (R() * 2 - 1) * (0.45 + 0.55 * R()) * lane.half;
    d.size = sizeFor(d.spend); d.color = shadeOf(d); d.big = d.spend >= BIG_SPEND;
    d.x = 0; d.y = 0;
  });
  spread(list, lanes);
  list.forEach(d => { d.ang = lanes[d.arm].mid + d.r * SWIRL + d.off; });
  return { list, arms, lanes, share: share.map(c => c / all) };
}

// Pushes touching dots apart. A dot may slide along its arm's width freely, but only a little in or out, because the
// distance from the middle is the date of the last job. Same input, same result: nothing random in here.
const GAP = 1.5, SQUASH = 0.76, SLIP = 7, CELL = 21, ROUNDS = 60;
function spread(list, lanes) {
  const n = list.length, px = new Float64Array(n), py = new Float64Array(n), home = list.map(d => d.r), side = Math.ceil(1000 / CELL);
  const head = new Int32Array(side * side), next = new Int32Array(n);
  const put = i => { const d = list[i], a = lanes[d.arm].mid + d.r * SWIRL + d.off; px[i] = Math.cos(a) * d.r; py[i] = Math.sin(a) * d.r; };
  for (let i = 0; i < n; i++) put(i);
  for (let round = 0; round < ROUNDS; round++) {
    let moved = 0;
    head.fill(-1);
    for (let i = 0; i < n; i++) { const c = Math.floor((px[i] + 500) / CELL) + side * Math.floor((py[i] + 500) / CELL); next[i] = head[c]; head[c] = i; }
    for (let i = 0; i < n; i++) {
      const gx = Math.floor((px[i] + 500) / CELL), gy = Math.floor((py[i] + 500) / CELL);
      for (let y = Math.max(0, gy - 1); y <= Math.min(side - 1, gy + 1); y++) for (let x = Math.max(0, gx - 1); x <= Math.min(side - 1, gx + 1); x++) {
        for (let j = head[y * side + x]; j >= 0; j = next[j]) {
          if (j <= i) continue;
          // The stage is wider than it is tall, so a gap needs extra room to survive being squashed.
          const want = (list[i].size + list[j].size + GAP) / SQUASH;
          let dx = px[j] - px[i], dy = py[j] - py[i], q = dx * dx + dy * dy;
          if (q >= want * want) continue;
          if (q < 1e-6) { dx = Math.cos(i); dy = Math.sin(i); q = 1; }
          const dist = Math.sqrt(q), push = (want - Math.min(dist, want)) / 2 / dist;
          px[i] -= dx * push; py[i] -= dy * push; px[j] += dx * push; py[j] += dy * push; moved++;
        }
      }
    }
    if (!moved) break;
    for (let i = 0; i < n; i++) {
      const d = list[i], lane = lanes[d.arm], r = Math.max(home[i] - SLIP, Math.min(home[i] + SLIP, Math.hypot(px[i], py[i])));
      let off = Math.atan2(py[i], px[i]) - lane.mid - r * SWIRL;
      off -= Math.round(off / (Math.PI * 2)) * Math.PI * 2;
      d.r = r; d.off = Math.max(-lane.half, Math.min(lane.half, off));
      put(i);
    }
  }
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
