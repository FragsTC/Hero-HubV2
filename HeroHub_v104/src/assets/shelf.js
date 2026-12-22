// What the supply room draws, worked out from the counts. Nothing here touches the page or saves anything.
// Sizes are drawing units, 10 to an inch, from standard containers: a 55 gal drum is 23 x 34.5 in, a 5 gal carboy
// 11 x 14 in, a 1 gal jug 5.5 x 12 in.
export const DRUM = 55;
export const KINDS = [['drum', '55 gal drums'], ['carboy', '5 gal carboys'], ['pail', '5 gal pails'], ['jug', '1 gal jugs'], ['sack', 'Sacks'],
  ['box', 'Boxes'], ['bin', 'Parts bin'], ['roll', 'Hose coils'], ['gloves', 'Glove boxes'], ['towels', 'Folded towels']];

// How a supply is kept: what the manager picked, else a guess from its name and unit.
export function kindOf(s) {
  if (s.container && KINDS.some(k => k[0] === s.container)) return s.container;
  const n = String(s.item || '').toLowerCase(), u = s.unit;
  if (u === 'gal' && s.par >= DRUM) return 'drum';
  if (/glove/.test(n)) return 'gloves';
  if (/towel|microfiber|\brags?\b/.test(n)) return 'towels';
  if (u === 'roll' || u === 'ft' || /\bhose\b/.test(n)) return 'roll';
  if (/soap|detergent/.test(n)) return 'jug';
  if (u === 'gal') return 'carboy';
  if (/acid|brightener/.test(n)) return u === 'bag' ? 'sack' : 'pail';
  if (/bleach|hypo|surfactant|degreaser/.test(n)) return 'carboy';
  if (u === 'box' || u === 'case') return 'box';
  return 'bin';
}

// each: how much one container holds in gallons (only when the supply is counted in gallons). cap: the most drawn.
// w: room for one across. col: how many stack in a column. h: one container's height. weight: heavy goes on the bottom.
const SPEC = {
  carboy: { each: 5, cap: 4, w: 118, h: 144, col: 1, weight: 5 }, pail: { each: 5, cap: 3, w: 134, h: 140, col: 1, weight: 5 },
  sack: { cap: 9, w: 122, h: 32, col: 3, weight: 4 }, jug: { each: 1, cap: 8, w: 57, h: 120, col: 1, weight: 3 },
  box: { cap: 6, w: 92, h: 52, col: 2, weight: 3 }, product: { cap: 1, w: 122, h: 96, col: 1, weight: 2 },
  bin: { cap: 12, w: 128, h: 70, col: 12, weight: 2 }, roll: { cap: 6, w: 126, h: 30, col: 3, weight: 2 },
  gloves: { cap: 8, w: 101, h: 26, col: 4, weight: 1 }, towels: { cap: 12, w: 116, h: 30, col: 4, weight: 1 }
};
const MIN_W = 122, GAP = 12;
export const SHELF_W = 682;

// How many containers a supply takes when full, and how many (the last one part full) are there now.
export function fill(kind, s, qty) {
  const sp = SPEC[kind], per = sp.each && s.unit === 'gal' ? sp.each : 1;
  const full = Math.max(1, Math.ceil(Math.max(s.par || 0, 1) / per)), slots = Math.min(full, sp.cap);
  // A big count is drawn to scale: half the stock left is half the jugs.
  const level = Math.max(0, Math.min(slots, full > sp.cap ? qty / s.par * slots : qty / per));
  return { slots, level };
}
export function drums(s, qty) {
  const n = Math.max(1, Math.min(8, Math.ceil(Math.max(s.par, qty) / DRUM)));
  return Array.from({ length: n }, (_, i) => Math.max(0, Math.min(DRUM, Math.round((qty - i * DRUM) * 10) / 10)));
}
export function drumCount(s, qty) {
  const d = drums(s, qty), full = d.filter(g => g === DRUM).length, open = d.some(g => g > 0 && g < DRUM), empty = d.length - full - (open ? 1 : 0);
  return [full + ' full', open && '1 in use', empty && empty + ' empty'].filter(Boolean).join(', ');
}

export function stateOf(s, qty) { return s.threshold > 0 && qty <= s.threshold ? 'low' : s.threshold > 0 && qty <= s.threshold * 1.5 ? 'warn' : 'ok'; }

// "2 boxes", "1 box", "6" (counted one by one), "40 gal".
const MANY = { box: 'boxes', case: 'cases', roll: 'rolls', bag: 'bags', pair: 'pairs' };
export function unitWord(n, u) { return u === 'each' ? '' : n === 1 ? u : MANY[u] || u; }
export function amount(n, u) { return ((Math.round(n * 10) / 10) + ' ' + unitWord(n, u)).trim(); }

// What to buy to get back to full. Drums come whole.
export function buyLine(s, qty) {
  if (kindOf(s) === 'drum') { const n = Math.max(1, Math.floor((s.par - qty) / DRUM + 0.001)); return n + (n === 1 ? ' drum' : ' drums'); }
  return amount(Math.max(1, Math.ceil(s.par - qty)), s.unit);
}

// Puts every item on a shelf: heavy at the bottom, light at the top, left to right, on the lowest shelf with room.
// items: [{ id, kind, slots }]. Returns shelves from the top down: { y (its top surface), items: [{ ...item, x, w }] }.
export function pack(items) {
  const row = () => ({ items: [], used: 0, h: 0 });
  const rows = [row()];
  items.slice().sort((a, b) => SPEC[b.kind].weight - SPEC[a.kind].weight).forEach(it => {
    const sp = SPEC[it.kind], cols = it.kind === 'bin' ? 1 : Math.ceil(it.slots / sp.col);
    const w = Math.max(MIN_W, cols * sp.w), h = it.kind === 'bin' ? sp.h : sp.h * Math.min(sp.col, it.slots);
    let r = rows.find(x => !x.items.length || x.used + GAP + w <= SHELF_W);
    if (!r) { r = row(); rows.push(r); }
    r.items.push(Object.assign({}, it, { x: r.used ? r.used + GAP : 0, w, h })); r.used += (r.used ? GAP : 0) + w; r.h = Math.max(r.h, h);
  });
  while (rows.length < 3) rows.push(row());
  let y = 12;
  return rows.reverse().map((r, i) => {
    y += Math.max(r.h, 84) + (i ? 62 : 22);
    return { y, items: r.items };
  });
}
export function shelfName(i, n) { return i === 0 ? 'Top shelf' : i === n - 1 ? 'Bottom shelf' : 'Shelf ' + (i + 1) + ' of ' + n; }

// The amounts offered on "What did you take?".
export function amounts(kind, qty) {
  const a = (kind === 'drum' ? [5, 10, 15, 20] : [1, 2, 3, 4]).filter(n => n <= qty);
  return a.length || qty <= 0 ? a : [qty];
}
