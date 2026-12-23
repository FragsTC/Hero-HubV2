// What the walk-in shop shows, worked out from the records. No React, no page, no saving, so tests can run it in Node.
import { amount, buyLine, kindOf, stateOf } from '../../assets/shelf.js';

const norm = v => String(v || '').trim().toLowerCase();
export const first = v => String(v || '').trim().split(/\s+/)[0] || '';
export const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b || a + 's');
export const ordinal = n => { const t = n % 100; return n + (t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); };
export const listNames = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
// Pages of a list: { page, pages, items }. A page past the end shows the last one.
export function paged(list, size, page) {
  const pages = Math.max(1, Math.ceil(list.length / size)), at = Math.max(0, Math.min(page || 0, pages - 1));
  return { page: at, pages, items: list.slice(at * size, at * size + size) };
}
// First names, with the last initial when two people share one.
export function shortNames(names) {
  const n = {}; names.forEach(x => { const f = norm(first(x)); n[f] = (n[f] || 0) + 1; });
  return names.map(x => { const p = String(x || '').trim().split(/\s+/); return n[norm(p[0])] > 1 && p[1] ? p[0] + ' ' + p[p.length - 1].charAt(0) : p[0] || ''; });
}

// The middle of each door in the front office, in picture units.
export const DOORS = { supply: 688.6, garage: 818, lockers: 947.4, breakroom: 1076.8, sales: 1206.2 };

// ---------- light ----------
// Sunset and sunrise in the Triangle, near enough for a lamp to come on (within about 15 minutes).
export function isDark(now = new Date()) {
  const doy = Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - Date.UTC(now.getUTCFullYear(), 0, 0)) / 864e5);
  const dec = -23.44 * Math.cos(2 * Math.PI * (doy + 10) / 365) * Math.PI / 180, lat = 35.9 * Math.PI / 180;
  const half = Math.acos(-Math.tan(lat) * Math.tan(dec)) * 12 / Math.PI;          // half the day's length, in hours
  const from = (now.getUTCHours() + now.getUTCMinutes() / 60 - 17.26 + 36) % 24 - 12;  // hours from solar noon (17:16 UTC)
  return Math.abs(from) > half;
}
export const isWet = code => { const c = Number(code); return (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95; };
export const skyOf = (dark, code) => (dark ? 'E' : isWet(code) ? 'R' : 'D');

// ---------- the week ----------
export function weekOf(days, goal) {
  const sum = k => (days || []).reduce((a, d) => a + (Number(d[k]) || 0), 0);
  const all = sum('usd'), done = sum('doneUsd'), g = Number(goal) || 0;
  return { all, done, booked: Math.max(0, all - done), goal: g, open: Math.max(0, g - all), over: Math.max(0, all - g), met: g > 0 && done >= g };
}

// ---------- supply room ----------
// Fifteen bays and a floor bay three wide for the drums. Heavy things stand on the floor when there is room there.
export const BAYS = 15;
const HEAVY = { carboy: 1, pail: 1, sack: 1 };
export const SHELF = { top: [226, 362, 590], from: [118, 268, 403] };
const SLOTS = [0, 1].flatMap(r => [0, 1, 2, 3, 4, 5].map(b => [r, b, 1]));
const FLOOR = [3, 4, 5].map(b => [2, b, 1]);
export const slotX = b => 100 + 180 * b;
// How much is standing there: 0 full, 1 about half, 2 a little, null nothing.
export function levelOf(kind, qty, par, low) {
  if (!(qty > 0)) return null;
  if (kind === 'product') return qty >= 6 ? 0 : qty >= 3 ? 1 : 2;
  const f = par > 0 ? qty / par : 1;
  return low || f < 0.3 ? 2 : f >= 0.7 ? 0 : 1;
}
export function supplyItems(supplies, products, F) {
  const a = (supplies || []).map(s => {
    const kind = kindOf(s), low = stateOf(s, s.qty) === 'low';
    return { id: s.key, s, name: s.item, kind, qty: s.qty, low, level: levelOf(kind, s.qty, s.par, low), have: amount(s.qty, s.unit),
      line: s.qty > 0 ? (Math.round(s.qty * 10) / 10) + ' of ' + (s.unit === 'gal' ? s.par + ' gal' : s.par + ' left') : 'Out', buy: low ? buyLine(s, s.qty) : '' };
  });
  const b = F ? (products || []).map(p => {
    const qty = F.qty(p.id, 'shop'), low = !!F.shopLow(p);
    return { id: 'product-' + p.id, p, name: p.name, kind: 'product', qty, low, level: levelOf('product', qty, 0, low), have: qty + ' in the shop', line: qty > 0 ? qty + ' in the shop' : 'None in the shop', buy: '' };
  }) : [];
  return a.concat(b);
}
// The order things stand in: what needs buying first, then by name. Taken once when you walk in, so a tag never moves
// under your hand; anything new goes at the end.
export function supplyOrder(items, was) {
  const have = new Set(items.map(i => i.id)), kept = (was || []).filter(id => have.has(id)), seen = new Set(kept);
  const fresh = items.filter(i => !seen.has(i.id)).sort((a, b) => (b.low - a.low) || a.name.localeCompare(b.name)).map(i => i.id);
  return kept.concat(fresh);
}
export function shelve(items, order, page) {
  const by = {}; items.forEach(i => { by[i.id] = i; });
  const all = order.map(id => by[id]).filter(Boolean), drums = all.filter(i => i.kind === 'drum'), rest = all.filter(i => i.kind !== 'drum');
  const pages = Math.max(1, Math.ceil(rest.length / BAYS), drums.length), at = Math.max(0, Math.min(page || 0, pages - 1));
  const here = rest.slice(at * BAYS, at * BAYS + BAYS), up = SLOTS.slice(), down = FLOOR.slice(), out = [];
  here.filter(i => HEAVY[i.kind]).forEach(i => { if (down.length) out.push({ it: i, slot: down.shift() }); });
  const placed = new Set(out.map(o => o.it.id));
  here.forEach(i => { if (!placed.has(i.id)) out.push({ it: i, slot: up.length ? up.shift() : down.shift() }); });
  if (drums[at]) out.push({ it: drums[at], slot: [2, 0, 3] });
  out.sort((a, b) => a.slot[0] - b.slot[0] || a.slot[1] - b.slot[1]);   // read left to right, top to bottom
  return { page: at, pages, placed: out };
}

// ---------- garage ----------
export function truckSigns({ list, states, weeks, people, status, mgr }) {
  return (list || []).map(d => {
    const k = norm(d.name), st = states[k] || {}, wk = weeks[k], s = status(st, wk);
    const crew = (people || []).filter(p => p && p.name && !p.inactive && norm(p.truck) === k).map(p => p.name);
    const driver = st.inUse && st.inUse.employee, names = shortNames(driver ? [driver] : crew);
    const act = st.oos && mgr ? ['repair', 'Review repair'] : (st.oos || (wk && wk.key === 'failed')) && st.last ? ['see', 'See inspection']
      : wk && !st.shop && (wk.key === 'missed' || wk.key === 'due') ? ['inspect', 'Inspect'] : null;
    return { name: d.name, who: names.length > 2 ? names[0] + ' +' + (names.length - 1) : names.join(', '), tone: s.tone, text: s.text, act, st, need: s.tone === 'bad' || s.tone === 'warn', stop: !!(st.oos || st.inactive) };
  });
}

// ---------- lockers ----------
export function lockerList({ people, today, jobs, uidOf }) {
  const all = (people || []).filter(p => p && p.name && !p.inactive).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const short = shortNames(all.map(p => p.name)), off = new Set(((today && today.off) || []).map(norm)), team = (today && today.team) || null;
  const find = p => { const id = uidOf ? uidOf(p) : ''; return team ? (team.working || []).find(w => (id && w.id === id) || norm(w.name) === norm(p.name)) : null; };
  return all.map((p, i) => {
    const w = find(p), away = !w && off.has(norm(p.name));
    const n = jobs && p.truck ? jobs.filter(j => !j.est && norm(j.crew) === norm(p.truck)).length : null;
    return { id: p.id || p.name, name: p.name, short: short[i], off: away, tone: away ? 'warn' : w && !w.ended ? 'ok' : 'idle',
      state: away ? 'Off today' : w ? (w.ended ? 'Done for the day' : 'Working') : p.role || 'Team', truck: p.truck || '', jobs: n };
  });
}

// ---------- sales ----------
// The Pipeline card's three groups, in the order to work them: not texted yet, then a week or more old, then new.
export function quoteCards(quotes, now = Date.now()) {
  const day = 864e5;
  return (quotes || []).map(q => {
    const d = Math.max(0, Math.floor((now - q.at) / day)), g = q.sent === false ? 0 : q.at < now - 7 * day ? 1 : 2;
    return { q, g, d, label: g === 0 ? 'Not sent yet' : g === 1 ? 'Follow up' : 'New this week', tone: g === 0 || (g === 1 && d > 21) ? 'bad' : g === 1 ? 'warn' : 'pri', age: d === 0 ? 'today' : plural(d, 'day') + ' ago' };
  }).sort((a, b) => a.g - b.g || (a.g === 2 ? b.q.at - a.q.at : a.q.at - b.q.at));
}
