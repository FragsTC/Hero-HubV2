// Everything the Touch-Ups page reads, and the numbers it shows. The data and every save stay in js/touchups.js
// (window.hqTouchups), which also follows the live channel and keeps the menu count: so the old page, Home and the
// reports can never disagree with this one. It says hq:touchups-changed whenever it has something new to draw.
//
// The numbers below are the legacy page's own rules, ported as they were: Reported -> Scheduled -> Fixed, overdue at
// 2 days with no date, only "Our miss" (or no verdict yet) costs the crew the +5 no touch-ups bonus, cost = minutes /
// 60 x people x labor rate + refund, per $10k on crew_days revenue.
import { useSyncExternalStore } from 'react';

export const CHANGED = 'hq:touchups-changed';
export const T = () => window.hqTouchups || null;

let ver = 0;
const subs = new Set();
function bump() { ver++; subs.forEach(fn => { try { fn(); } catch (e) { /* keep going */ } }); }
let wired = false;
function wire() {
  if (wired) return; wired = true;
  document.addEventListener(CHANGED, bump);
  // "Reported 2 days ago" and overdue move on at midnight without a database change.
  setInterval(bump, 600000);
}
// A number that moves whenever js/touchups.js has something new. Read T().state() against it.
export function useVersion() {
  wire();
  return useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => ver);
}
export function snapshot() {
  const t = T(), s = t && t.state ? t.state() : null;
  return s || { rows: [], loaded: false, loading: true, loadErr: '', crews: [], revenue: [], problems: [], laborRate: 0, extras: false };
}

export const MISS = [['streaks', 'Streaks'], ['missed', 'Missed windows'], ['screens', 'Screens'], ['back', 'Back windows'], ['sills', 'Sills and tracks'], ['gutters', 'Gutters'], ['pw', 'Pressure washing'], ['other', 'Other']];
export const SRC = [['cc', 'Call center', 'users'], ['call', 'Customer call', 'chat'], ['text', 'Text', 'messages'], ['mail', 'Email', 'mail']];
export const VERDICT = [['our', 'Our miss'], ['not', 'Not our fault'], ['good', 'Goodwill']];
export const RANGES = [[30, '30 days'], [90, '90 days'], [365, '12 months']];
export const PSTAT = { investigating: ['Investigating', 'warn'], measuring: ['Measuring', 'pri'], worked: ['Worked', 'ok'], didnt_work: ['Didn’t work', 'bad'] };

// ---------- small helpers ----------
export function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
export function today() { return key(new Date()); }
export function addDays(k, n) { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return key(d); }
export function daysAgo(k) { return Math.round((new Date(today() + 'T12:00:00') - new Date(k + 'T12:00:00')) / 864e5); }
export function fmtDate(k) {
  if (!k) return ''; const t = today();
  if (k === t) return 'Today'; if (k === addDays(t, 1)) return 'Tomorrow'; if (k === addDays(t, -1)) return 'Yesterday';
  return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
export function fmtLong(k) { return k ? new Date(k + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : ''; }
export function shortDate(k) { return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
export function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
export function first(n) { return String(n || '').split(' ')[0]; }
export function name(list, k) { const x = list.find(i => i[0] === k); return x ? x[1] : ''; }
export function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
export function num(n, d) { return (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
export function errText(e) { const m = (e && (e.message || e.error_description)) || String(e || ''); return m.replace(/^.*?:\s*(?=[A-Z])/, ''); }
const lc = s => String(s || '').toLowerCase();
function mondayOf(k) { const d = new Date(k + 'T12:00:00'), w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return key(d); }
function days(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5); }
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
function topKey(obj) { let best = '', n = 0; Object.keys(obj).forEach(k => { if (obj[k] > n) { n = obj[k]; best = k; } }); return best; }
function causeCount(list) { const m = {}; list.forEach(r => (r.miss || []).forEach(k => { m[k] = (m[k] || 0) + 1; })); return m; }
export function normAddr(a) {
  const s = lc(a).replace(/[.,#]/g, ' ').replace(/\s+/g, ' ').trim();
  const ab = { street: 'st', drive: 'dr', road: 'rd', avenue: 'ave', av: 'ave', parkway: 'pkwy', lane: 'ln', court: 'ct', boulevard: 'blvd', circle: 'cir', place: 'pl', terrace: 'ter', highway: 'hwy', north: 'n', south: 's', east: 'e', west: 'w' };
  return s.split(' ').map(w => ab[w] || w).join(' ');
}

// ---------- one touch-up ----------
export function st(r) { return r.status === 'fixed' ? 'fixed' : r.status === 'scheduled' ? 'scheduled' : 'open'; }
export function reportedOn(r) { return /^\d{4}-\d{2}-\d{2}$/.test(r.reported || '') ? r.reported : key(new Date(r.at)); }
export function late(r) { return st(r) === 'open' && daysAgo(reportedOn(r)) >= 2; }
export function counts(r) { return r.verdict !== 'not' && r.verdict !== 'good'; }
function rank(r) { const s = st(r); return s === 'fixed' ? 3 : late(r) ? 0 : s === 'open' ? 1 : 2; }
export function sorted(list) {
  return list.slice().sort((a, b) => rank(a) - rank(b) || (st(a) === 'scheduled' ? String(a.schedDate || '').localeCompare(String(b.schedDate || '')) : 0) ||
    (st(a) === 'fixed' ? String(b.fixedOn || '').localeCompare(String(a.fixedOn || '')) : reportedOn(a).localeCompare(reportedOn(b))));
}
export function ago(k) { const d = daysAgo(k); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d + ' days ago'; }
// The status line under a touch-up: "Overdue. Reported 3 days ago", "Thu, Dec 19, Dylan", "Fixed Yesterday by Ryan".
export function whenLine(r) {
  const s = st(r), d = daysAgo(reportedOn(r));
  if (s === 'fixed') return { tone: 'ok', lead: 'Fixed', text: (r.fixedOn ? ' ' + fmtDate(r.fixedOn) : '') + (r.fixedBy ? ' by ' + first(r.fixedBy) : '') };
  if (s === 'scheduled') return { tone: 'pri', lead: r.schedDate ? fmtDate(r.schedDate) : 'Scheduled', text: r.schedWho ? ', ' + first(r.schedWho) : '' };
  return { tone: late(r) ? 'bad' : '', lead: late(r) ? 'Overdue.' : '', text: (late(r) ? ' ' : '') + 'Reported ' + (d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago') };
}
export function statusOf(r) { const s = st(r); return s === 'fixed' ? ['Fixed', 'ok'] : late(r) ? ['Overdue', 'bad'] : s === 'open' ? ['Needs a date', 'warn'] : ['Scheduled', 'pri']; }
export function verdictOf(r) { return r.verdict === 'our' ? ['Our miss', 'pri'] : r.verdict === 'not' ? ['Not our fault', ''] : r.verdict === 'good' ? ['Goodwill', 'ok'] : ['Needs verdict', 'warn']; }

// ---------- the managers' hub ----------
// hub: { range, crew, our, measure, techBy, probF, filter }. Every number on the page comes from this one object.
export function makeCalc(S, hub, me) {
  const rows = S.rows || [], crews = S.crews || [], revenue = S.revenue || [], problems = S.problems || [], laborRate = S.laborRate || 0;
  const rangeLab = () => (RANGES.find(x => x[0] === hub.range) || RANGES[1])[1];
  const period = () => { const b = today(), a = addDays(b, -(hub.range - 1)); return { a, b, pa: addDays(a, -hub.range), pb: addDays(a, -1) }; };
  const between = (r, a, b) => { const k = reportedOn(r); return k >= a && k <= b; };
  const scoped = () => rows.filter(r => (!hub.crew || r.crewId === hub.crew) && (!hub.our || r.verdict === 'our'));
  const costOf = r => { const m = +r.costMin || 0, p = +r.costPeople || (m ? 1 : 0), f = +r.costRefund || 0; return m / 60 * p * laborRate + f; };
  const hoursOf = r => { const m = +r.costMin || 0, p = +r.costPeople || (m ? 1 : 0); return m / 60 * p; };
  const hasCost = r => (+r.costMin || 0) > 0 || (+r.costRefund || 0) > 0;
  const rev = (a, b, crew) => { let t = 0; revenue.forEach(x => { if (x.date >= a && x.date <= b && (!crew || x.crew === crew)) t += x.rev; }); return t; };
  const crewName = id => { const c = crews.find(x => x.id === id); return c ? c.name : ''; };
  const verdictKey = r => (r.verdict === 'our' || r.verdict === 'not' || r.verdict === 'good' ? r.verdict : 'pend');
  const weeksBack = n => { const w0 = mondayOf(today()), out = []; for (let i = n - 1; i >= 0; i--) { const a = addDays(w0, -7 * i); out.push({ a, b: addDays(a, 6) }); } return out; };
  const people = list => {
    const m = {};
    list.forEach(r => (r.crew || []).forEach((id, i) => { const n = (r.crewNames || [])[i] || ''; if (!m[id]) m[id] = { id, name: n, rows: [] }; if (n && !m[id].name) m[id].name = n; m[id].rows.push(r); }));
    return m;
  };
  const trend = (cur, prev) => { if (!prev) return ''; const d = Math.round((cur - prev) / prev * 100); return d === 0 ? 'Same as the ' + rangeLab() + ' before' : (d < 0 ? 'Down ' : 'Up ') + Math.abs(d) + '% in ' + rangeLab(); };

  function kpis() {
    const list = scoped(), P = period();
    const op = list.filter(r => st(r) !== 'fixed'), lt = list.filter(late);
    const fx = list.filter(r => st(r) === 'fixed' && r.fixedOn && r.fixedOn >= P.a && r.fixedOn <= P.b).map(r => Math.max(0, days(reportedOn(r), r.fixedOn)));
    const inP = list.filter(r => between(r, P.a, P.b)), inPrev = list.filter(r => between(r, P.pa, P.pb));
    const withCost = inP.filter(hasCost), cost = withCost.reduce((t, r) => t + costOf(r), 0), hrs = withCost.reduce((t, r) => t + hoursOf(r), 0);
    const R = rev(P.a, P.b, hub.crew), Rp = rev(P.pa, P.pb, hub.crew);
    return { open: op.length, late: lt.length, sched: op.filter(r => st(r) === 'scheduled').length, fix: fx.length ? avg(fx) : null, n: inP.length, prev: inPrev.length,
      our: inP.filter(r => r.verdict === 'our').length, cost, hrs, costN: withCost.length,
      per: R > 0 ? inP.length / R * 1e4 : null, perPrev: Rp > 0 ? inPrev.length / Rp * 1e4 : null };
  }

  // Weekly series for the line chart: the total and the "our miss" part, per week, in the chosen measure.
  function weekData(n) {
    const list = scoped(), R = hub.measure === 'per';
    return weeksBack(n).map(w => {
      let seg = { our: 0, pend: 0, not: 0, good: 0 }, c = 0;
      list.forEach(r => { if (between(r, w.a, w.b)) { c++; seg[verdictKey(r)] += hub.measure === 'cost' ? costOf(r) : 1; } });
      if (R) { const rv = rev(w.a, w.b, hub.crew); if (rv > 0) Object.keys(seg).forEach(k => { seg[k] = seg[k] / rv * 1e4; }); else seg = null; }
      return { w, seg, c, tot: seg ? seg.our + seg.pend + seg.not + seg.good : 0 };
    });
  }
  function fixMarks(ws) {
    const a = ws[0].w.a, b = ws[ws.length - 1].w.b, m = {};
    problems.forEach(p => { const d = String(p.fix_date || '').slice(0, 10); if (d && d >= a && d <= b) { const i = ws.findIndex(x => d >= x.w.a && d <= x.w.b); if (i >= 0 && !m[i]) m[i] = p; } });
    return m;
  }
  // The line under the chart: before and after the latest fix, or the total.
  function chartFoot(data, marks) {
    const mi = Object.keys(marks).map(Number).sort((a, b) => b - a)[0];
    if (mi != null && hub.measure === 'count') {
      const before = data.slice(Math.max(0, mi - 8), mi).map(d => d.c), since = data.slice(mi).map(d => d.c);
      if (before.length) return { lead: num(avg(before), 1) + ' a week before ' + shortDate(String(marks[mi].fix_date).slice(0, 10)) + ', ', bold: num(avg(since), 1) + ' since' };
    }
    const tot = data.reduce((t, d) => t + d.tot, 0);
    if (hub.measure === 'cost') return { bold: money(tot), lead: '', tail: ' in these ' + data.length + ' weeks' };
    if (hub.measure === 'per') return data.some(d => d.seg) ? null : { lead: 'Per $10k needs produced revenue from crew days.' };
    return { bold: plural(tot, 'touch-up', 'touch-ups'), lead: '', tail: ' in these ' + data.length + ' weeks' };
  }

  function causeData() {
    const list = scoped(), P = period(), cur = causeCount(list.filter(r => between(r, P.a, P.b))), prev = causeCount(list.filter(r => between(r, P.pa, P.pb)));
    return MISS.map(m => m[0]).filter(k => cur[k] || prev[k]).map(k => ({ k, name: name(MISS, k), n: cur[k] || 0, p: prev[k] || 0 })).sort((a, b) => b.n - a.n || b.p - a.p);
  }
  function causeSay(cs) {
    const up = cs.filter(c => c.n > c.p), drop = cs.slice().sort((a, b) => (a.n - a.p) - (b.n - b.p))[0];
    return (up.length === 0 ? 'No cause is going up.' : up.length === 1 ? up[0].name + ' is the only cause going up.' : up.slice(0, 2).map(c => c.name).join(' and ') + (up.length > 2 ? ' and others are' : ' are') + ' going up.') +
      (drop && drop.p - drop.n >= 2 ? ' ' + drop.name + ' fell from ' + drop.p + ' to ' + drop.n + '.' : '');
  }

  function techData() {
    const P = period(), list = scoped().filter(r => between(r, P.a, P.b)), ws = weeksBack(13), all = scoped();
    const groups = {};
    if (hub.techBy === 'crew') list.forEach(r => { const k = r.crewId || ''; (groups[k] = groups[k] || { id: k, name: k ? crewName(k) || k : 'No crew set', rows: [] }).rows.push(r); });
    else { const pm = people(list); Object.keys(pm).forEach(k => { groups[k] = pm[k]; }); }
    const out = Object.keys(groups).map(k => {
      const g = groups[k], cc = causeCount(g.rows), crewsOf = {};
      g.rows.forEach(r => { if (r.crewId) crewsOf[r.crewId] = (crewsOf[r.crewId] || 0) + 1; });
      const crew = hub.techBy === 'crew' ? g.id : topKey(crewsOf), R = crew ? rev(P.a, P.b, crew) : 0;
      const his = r => (hub.techBy === 'crew' ? (r.crewId || '') === g.id : (r.crew || []).indexOf(g.id) >= 0);
      return { id: g.id || '-', name: g.name || 'Unknown', crew: hub.techBy === 'crew' ? '' : crewName(crew), n: g.rows.length, our: g.rows.filter(r => r.verdict === 'our').length,
        rate: R > 0 ? g.rows.length / R * 1e4 : null, top: name(MISS, topKey(cc)) || '', spark: ws.map(w => all.filter(r => his(r) && between(r, w.a, w.b)).length) };
    }).sort((a, b) => (b.rate || 0) - (a.rate || 0) || b.n - a.n || a.name.localeCompare(b.name));
    const rated = out.filter(t => t.rate != null), avgR = avg(rated.map(t => t.rate));
    out.forEach(t => { t.high = t.rate != null && out.length > 1 && t.rate > avgR * 1.3; });
    return out;
  }

  function clusterData() {
    const P = period(), list = scoped().filter(r => between(r, P.a, P.b) && counts(r));
    const byCrew = list.some(r => r.crewId);
    let cols;
    if (byCrew) {
      const ids = {}; list.forEach(r => { ids[r.crewId || ''] = 1; });
      cols = crews.filter(c => ids[c.id]).map(c => ({ id: c.id, name: c.name, kind: 'crew' }));
      Object.keys(ids).forEach(k => { if (k && !cols.some(c => c.id === k)) cols.push({ id: k, name: k, kind: 'crew' }); });
      if (ids['']) cols.push({ id: '', name: 'No crew', kind: 'crew' });
    } else {
      const pm = people(list);
      cols = Object.keys(pm).map(k => ({ id: k, name: first(pm[k].name), full: pm[k].name, kind: 'tech', n: pm[k].rows.length })).sort((a, b) => b.n - a.n).slice(0, 5);
    }
    const hit = (r, c) => (c.kind === 'crew' ? (r.crewId || '') === c.id : (r.crew || []).indexOf(c.id) >= 0);
    const causes = MISS.map(m => m[0]).filter(k => list.some(r => (r.miss || []).indexOf(k) >= 0));
    let max = 0, best = null;
    const out = causes.map(k => {
      const his = list.filter(r => (r.miss || []).indexOf(k) >= 0);
      const cells = cols.map(c => { const ids = his.filter(r => hit(r, c)).map(r => r.id); if (ids.length > max) max = ids.length; return { c, n: ids.length, ids }; });
      cells.forEach(x => { if (!best || x.n > best.x.n) best = { k, x, tot: his.length }; });
      return { k, cells };
    });
    return { cols, rows: out, max, best: best && best.x.n >= 2 ? best : null, byCrew };
  }

  function openList() {
    const P = period(), f = hub.filter;
    return sorted(scoped().filter(r => { const s = st(r); return f === 'open' ? s !== 'fixed' : f === 'date' ? s === 'open' : f === 'fixed' ? s === 'fixed' && (!r.fixedOn || r.fixedOn >= P.a) : s === f; }));
  }

  function repeatData() {
    const since = addDays(today(), -364), g = {};
    scoped().filter(r => reportedOn(r) >= since && r.address).forEach(r => { const k = normAddr(r.address); if (k) (g[k] = g[k] || []).push(r); });
    return Object.keys(g).filter(k => g[k].length > 1).map(k => {
      const l = g[k], cc = causeCount(l), same = Object.keys(cc).filter(c => cc[c] > 1);
      const cs = Object.keys(cc).sort((a, b) => cc[b] - cc[a]).map(c => lc(name(MISS, c)) + (cc[c] > 1 ? ' twice' : ''));
      const cw = {}; l.forEach(r => { const n = r.crewId ? crewName(r.crewId) : ''; if (n) cw[n] = 1; });
      const cn = Object.keys(cw), crewTx = cn.length ? (cn.length > 1 ? 'Crews ' + cn.join(' and ') : cn[0]) : '';
      let tx = cs.join(', '); tx = tx.charAt(0).toUpperCase() + tx.slice(1);
      return { key: k, addr: l.slice().sort((a, b) => reportedOn(b).localeCompare(reportedOn(a)))[0].address, n: l.length, same, causes: tx, crew: crewTx, rows: l, open: l.some(r => st(r) !== 'fixed') };
    }).sort((a, b) => b.n - a.n || (b.same.length - a.same.length));
  }

  const openProblemFor = (cause, crew, tech) => problems.some(p => (p.status === 'investigating' || p.status === 'measuring') && (p.cause || '') === (cause || '') && (p.scope_crew || '') === (crew || '') && (p.scope_tech || '') === (tech || ''));
  function patterns(gone) {
    const out = [], t0 = today(), a6 = addDays(t0, -41), p6a = addDays(t0, -83), p6b = addDays(t0, -42), list = rows.filter(counts);
    const recent = list.filter(r => reportedOn(r) >= a6), before = list.filter(r => { const k = reportedOn(r); return k >= p6a && k <= p6b; });
    const hasMiss = k => r => (r.miss || []).indexOf(k) >= 0;
    const scopes = crews.length && rows.some(r => r.crewId) ? crews.map(c => ({ id: c.id, name: c.name })) : [{ id: '', name: '' }];
    scopes.forEach(sc => MISS.forEach(m => {
      const inS = r => !sc.id || r.crewId === sc.id;
      const L = recent.filter(inS).filter(hasMiss(m[0])), Pn = before.filter(inS).filter(hasMiss(m[0])).length;
      if (L.length >= 3 && L.length >= 2 * Pn + 1 && !openProblemFor(m[0], sc.id, '')) {
        const pm = people(L), all = Object.keys(pm).filter(k => pm[k].rows.length === L.length).map(k => first(pm[k].name));
        out.push({ key: 'up:' + m[0] + ':' + sc.id, tone: 'bad', title: m[1] + (sc.id ? ' up on ' + sc.name : ' going up'),
          body: L.length + ' in the last 6 weeks, from ' + Pn + ' in the 6 before.' + (all.length && all.length <= 3 ? ' ' + all.join(' and ') + (all.length > 1 ? ' were' : ' was') + ' on all ' + L.length + '.' : ''),
          pre: { title: m[1] + (sc.id ? ' on ' + sc.name : ''), cause: m[0], scope_crew: sc.id, link: L.map(r => r.id) }, score: L.length - Pn + 10 });
      }
    }));
    repeatData().forEach(h => {
      if (h.n >= 3 || (h.open && h.same.length)) {
        const nodate = h.rows.some(r => st(r) === 'open'), sameN = h.same.length ? h.rows.filter(hasMiss(h.same[0])).length : 0;
        out.push({ key: 'home:' + normAddr(h.addr), tone: 'warn', title: h.addr + ' keeps coming back',
          body: h.n + ' visits in 12 months' + (h.same.length ? ', ' + lc(name(MISS, h.same[0])) + ' ' + (sameN === 2 ? 'twice' : sameN + ' times') : '') + '.' + (h.open ? ' Open now' + (nodate ? ' with no date.' : '.') : ''),
          pre: { title: 'Repeat visits at ' + h.addr, cause: h.same[0] || '', link: h.rows.map(r => r.id) }, score: h.n + 5 });
      }
    });
    const pr = people(recent), pb = people(before);
    Object.keys(pr).forEach(id => {
      const L = pr[id].rows.length, Pn = pb[id] ? pb[id].rows.length : 0;
      if (L >= 3 && L >= 2 * Pn + 1 && !openProblemFor('', '', id)) {
        const top = topKey(causeCount(pr[id].rows));
        out.push({ key: 'tech:' + id, tone: 'bad', title: first(pr[id].name) + ' has more touch-ups lately', body: L + ' in the last 6 weeks, from ' + Pn + ' in the 6 before.' + (top ? ' Most often ' + lc(name(MISS, top)) + '.' : ''),
          pre: { title: 'Touch-Ups on ' + first(pr[id].name) + '’s jobs', cause: '', scope_tech: id, link: pr[id].rows.map(r => r.id) }, score: L - Pn + 4 });
      }
    });
    const since = addDays(t0, -89), DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    MISS.forEach(m => {
      const L = list.filter(r => reportedOn(r) >= since).filter(hasMiss(m[0]));
      if (L.length < 5) return;
      const wd = {}; L.forEach(r => { const k = /^\d{4}-\d{2}-\d{2}$/.test(r.jobDate || '') ? r.jobDate : reportedOn(r); const d = new Date(k + 'T12:00:00').getDay(); (wd[d] = wd[d] || []).push(r); });
      const d = topKey(Object.keys(wd).reduce((o, k) => { o[k] = wd[k].length; return o; }, {}));
      if (d !== '' && wd[d].length / L.length >= 0.5) {
        out.push({ key: 'day:' + m[0] + ':' + d, tone: 'warn', title: m[1] + ' cluster on ' + DAYS[d] + ' jobs', body: wd[d].length + ' of ' + L.length + ' ' + lc(m[1]) + ' in 90 days were on ' + DAYS[d] + ' jobs.',
          pre: { title: m[1] + ' on ' + DAYS[d] + ' jobs', cause: m[0], link: wd[d].map(r => r.id) }, score: wd[d].length });
      }
    });
    return out.filter(p => (gone || []).indexOf(p.key) < 0).sort((a, b) => b.score - a.score);
  }

  const matches = (p, r) => (!p.cause || (r.miss || []).indexOf(p.cause) >= 0) && (!p.scope_crew || r.crewId === p.scope_crew) && (!p.scope_tech || (r.crew || []).indexOf(p.scope_tech) >= 0);
  function probStats(p) {
    const t0 = today(), fd = String(p.fix_date || '').slice(0, 10), m = rows.filter(r => matches(p, r));
    const cnt = (a, b) => m.filter(r => between(r, a, b)).length;
    let b, a, al;
    if (fd && fd <= t0) { b = cnt(addDays(fd, -56), addDays(fd, -1)) / 8; a = cnt(fd, t0) / Math.max(1, days(fd, t0) / 7); al = 'after'; }
    else { b = cnt(addDays(t0, -111), addDays(t0, -56)) / 8; a = cnt(addDays(t0, -55), t0) / 8; al = 'now'; }
    const linked = rows.filter(r => r.problemId === p.id).length;
    const d = b > 0 ? Math.round((a - b) / b * 100) : null;
    const dt = d == null ? (a > 0 ? 'New' : 'None yet') : d === 0 ? 'No change' : (d < 0 ? 'Down ' : 'Up ') + Math.abs(d) + '%';
    const since = fd ? days(fd, t0) : 0;
    const note = p.status === 'investigating' ? (fd ? 'Fix starts ' + shortDate(fd) : 'No fix yet') : p.status === 'measuring' ? (p.review_date ? 'Review ' + shortDate(String(p.review_date).slice(0, 10)) : fd ? Math.min(6, Math.max(0, Math.floor(since / 7))) + ' of 6 weeks' : 'Set a fix date') :
      (p.result_note || (p.review_date ? 'Reviewed ' + shortDate(String(p.review_date).slice(0, 10)) : ''));
    return { b, a, al, d, dt, linked: linked || m.length, note };
  }
  const probList = () => problems.filter(p => (hub.probF === 'all' ? true : hub.probF === 'done' ? (p.status === 'worked' || p.status === 'didnt_work') : p.status === hub.probF));
  const probScope = p => [p.cause ? name(MISS, p.cause) : '', p.scope_crew ? crewName(p.scope_crew) || p.scope_crew : '', p.scope_tech ? (people(rows)[p.scope_tech] || {}).name || '' : ''].filter(Boolean);

  return { rangeLab, scoped, kpis, trend, weekData, fixMarks, chartFoot, causeData, causeSay, techData, clusterData, openList, repeatData, patterns, probStats, probList, probScope,
    costOf, hasCost, crewName, laborRate, crews, problems, rows };
}

// A tech's touch-ups this week that cost the +5 bonus (the phone header).
export function weekMine(rows, me) { const w0 = mondayOf(today()); return rows.filter(r => (r.crew || []).indexOf(me) >= 0 && counts(r) && r.jobDate && r.jobDate >= w0); }
