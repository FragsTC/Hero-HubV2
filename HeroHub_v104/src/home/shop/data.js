// Each room's live records, read through the same modules as the page the room leads to, so the shop and that page can
// never disagree. Every hook returns the room's list, a `sign` for its door ({ tone, text }) and a `line` for the top.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useResource } from '../data/resource.js';
import { jobsWeek, pipeline, teamWeek, thisMonday, shiftWeek, weekGoal, weekJobs } from '../data/loaders.js';
import { go, snack, useToday } from '../data/legacy.js';
import { money, ymd } from '../util.js';
import { useTick } from '../../lib/use-tick.js';
import * as EQ from '../../assets/data.js';
import * as PR from '../../products/data.js';
import * as TR from '../../trucks/data.js';
import { board as boardRes, kind, ledger, monthName, prevRanks, pts, techOfMonth, WIN_KIND, agoShort } from '../../points/data.js';
import { useAnn } from '../../announcements/store.js';
import { needsMe, seenOf, visible } from '../../announcements/model.js';
import { drums } from '../../assets/shelf.js';
import { first, listNames, lockerList, plural, quoteCards, shortNames, supplyItems, supplyOrder, truckSigns, weekOf } from './model.js';

const PROFILES = 'hq:profiles-changed';
const WAIT = { tone: 'idle', text: '' };

export function useOffice(pulse) {
  const jobs = useResource(pulse ? weekJobs : null), goal = useResource(pulse ? weekGoal : null), today = useToday();
  const now = new Date(), day = now.toLocaleDateString('en-US', { weekday: 'long' }), date = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  const days = jobs.data && jobs.data.can ? jobs.data.days : null, off = (today && today.off) || [], team = today && today.team;
  // The money waits for the goal: a week against the wrong goal would be wrong on the wall.
  const week = pulse && days && goal.data ? weekOf(days, goal.data.amount) : null;
  const next = !!(week && days[0] && days[0].date > ymd());
  return {
    week, label: week ? (next ? 'Next week' : 'This week') : 'Today', big: day, sub: date,
    rows: today ? [['Off today', off.length ? off.length : 'Nobody']].concat(team ? [['Working now', (team.working || []).filter(w => !w.ended).length]] : []) : null,
    line: (!today ? '' : off.length ? listNames(shortNames(off)) + (off.length === 1 ? ' is' : ' are') + ' off today.' : 'Nobody is off today.')
  };
}

export function useSupplies(mgr) {
  const v = EQ.useVersion(), pv = PR.useVersion();
  EQ.useLive(true);
  const order = useRef([]);
  const items = useMemo(() => {
    let sup = [], prod = [];
    try { sup = EQ.SUP() ? EQ.SUP().list() : []; } catch (e) { sup = []; }
    const F = PR.F();
    try { prod = F && PR.snapshot().loaded ? F.active() : []; } catch (e) { prod = []; }
    const a = supplyItems(sup, prod, F);
    // Drums stand side by side on the floor: only as many as the count says are shown.
    a.forEach(i => { if (i.kind === 'drum') i.drumW = Math.min(540, 108 * Math.min(5, drums(i.s, i.qty).filter(g => g > 0).length)); });
    return a;
  }, [v, pv]);
  order.current = supplyOrder(items, order.current);
  const ready = EQ.loaded(), low = items.filter(i => i.low), none = ready && !items.length;
  const text = 'Window Hero supply order ' + new Date().toLocaleDateString('en-US') + '\n' + low.map(i => '• ' + i.name + ': ' + (i.buy || 'reorder') + ' (have ' + i.have + ')').join('\n');
  return {
    items, order: order.current, ready, none, low, text,
    sign: !ready ? WAIT : none ? { tone: 'idle', text: 'Empty shelves' } : low.length ? { tone: 'bad', text: low.length + ' to reorder' } : { tone: 'ok', text: 'Stocked' },
    line: !ready ? '' : none ? 'Nothing has been added yet.' : (low.length ? low.length + ' of ' + items.length + ' to reorder.' : 'Nothing to reorder.') + ' Click a shelf to log what you took.',
    openPage: () => go('assets', () => window.assetTab && window.assetTab('supplies')),
    async copy() { try { await navigator.clipboard.writeText(text); snack('Reorder list copied.'); } catch (e) { snack('Couldn’t copy. Use Text it instead.', { kind: 'error' }); } },
    // Read the count again right before saving, so a change made on another device is not overwritten.
    async step(it, d) {
      const s = EQ.SUP().find(it.id); if (!s) return;
      const qty = Math.max(0, s.qty + d); if (qty === s.qty) return;
      try { await EQ.SUP().save(s, { qty }, { note: d < 0 ? 'Taken from the supply room' : 'Put back' }); EQ.changed(); } catch (e) { snack(EQ.errText(e), { kind: 'error' }); }
    }
  };
}

function usePeople() {
  useTick([PROFILES]);
  const rows = (window.hqProfiles && window.hqProfiles.rows()) || [];
  useEffect(() => { if (!rows.length && window.hqProfiles) Promise.resolve(window.hqProfiles.load()).catch(() => {}); }, []);
  return rows;
}

export function useTrucks(mgr) {
  const res = useResource(TR.trucksRes), ver = TR.useLegacyVersion(), people = usePeople(), d = res.data;
  const list = useMemo(() => {
    const f = TR.F(); if (!d || !f) return [];
    const fleet = f.trucks(d.insp), states = {};
    fleet.forEach(t => { states[TR.norm(t.name)] = f.state(t.name, d.pw, d.insp); });
    return truckSigns({ list: fleet, states, weeks: TR.weekRows(fleet, d.insp, d.pw), people, status: TR.truckStatus, mgr });
  }, [d, ver, people, mgr]);
  const need = list.filter(t => t.need), stop = need.some(t => t.stop || t.tone === 'bad'), ready = !!d;
  const at = fn => go('truckinspect', fn);
  return {
    list, ready,
    sign: !ready ? WAIT : !list.length ? { tone: 'idle', text: 'No trucks yet' } : need.length ? { tone: stop ? 'bad' : 'warn', text: need.length + ' to check' } : { tone: 'ok', text: 'Nothing due' },
    line: !ready ? '' : need.length ? need.length + ' of ' + list.length + (need.length === 1 ? ' needs a look.' : ' need a look.') : list.length ? 'Nothing needs a look today.' : '',
    show: name => at(() => window.fiRepairsFor && window.fiRepairsFor(name)),
    act: x => at(() => (x.act[0] === 'repair' ? window.fiReview && x.st.oos ? window.fiReview(x.st.oos.id) : window.fiRepairsFor(x.name)
      : x.act[0] === 'see' ? window.fiView(x.st.last.id) : window.fiInspect(x.name)))
  };
}

export function useCrew() {
  const people = usePeople(), today = useToday(), jobs = useResource(jobsWeek(thisMonday()));
  const day = jobs.data && jobs.data.can ? jobs.data.days.find(d => d.date === ymd()) : null;
  const list = lockerList({ people, today, jobs: day ? day.jobs : null, uidOf: window.hqProfiles && window.hqProfiles.staffIdOf });
  const off = list.filter(p => p.off).length, on = list.filter(p => p.tone === 'ok').length;
  return {
    list,
    sign: !today ? WAIT : off ? { tone: 'warn', text: off + ' off today' } : { tone: 'info', text: 'Nobody off' },
    line: !list.length ? '' : (today && today.team ? on + ' working now, ' : '') + (today ? (off || 'nobody') + ' off today. ' : '') + 'Open a locker to see who has what.',
    show(name) {
      go('profiles', () => {
        const q = document.getElementById('emp-profile-search'); if (!q) return;
        q.value = name; document.dispatchEvent(new CustomEvent(PROFILES));
      });
    }
  };
}

// The Leaderboard page's own board, ledger and picks. The period you pick is the one that page opens on too.
const PERIOD_KEY = 'hq-lb-period';
export function useBoard() {
  const [period, setP] = useState(() => { let p = ''; try { p = localStorage.getItem(PERIOD_KEY); } catch (e) { /* week */ } return p === 'month' || p === 'all' ? p : 'week'; });
  const setPeriod = p => { setP(p); try { localStorage.setItem(PERIOD_KEY, p); } catch (e) { /* this visit only */ } };
  const res = useResource(boardRes(period)), led = useResource(ledger), tom = useResource(techOfMonth);
  const d = res.data, rows = useMemo(() => (d ? d.rows.slice().sort((a, b) => b.t - a.t || String(a.name).localeCompare(String(b.name))) : []), [d]);
  const short = shortNames(rows.map(r => r.name)), was = d ? prevRanks(d.prev, 'overall') : null;
  const list = rows.map((r, i) => {
    const o = Math.max(0, r.t - (r.p.upsell || 0) - (r.p.star5 || 0) - (r.p.asked || 0)), w = was && was[r.key];
    return { ...r, short: short[i], place: i + 1, cats: [r.p.upsell || 0, r.p.star5 || 0, r.p.asked || 0, o, r.t], move: w ? w - (i + 1) : 0 };
  });
  const names = (led.data && led.data.names) || {}, C = window.hqCheers;
  const wins = ((led.data && led.data.entries) || []).filter(e => e.staff_id && WIN_KIND[e.category] && C && C.target(e)).sort((a, b) => (b.ts || 0) - (a.ts || 0))
    .map(e => ({ t: C.target(e), owner: e.staff_id, ts: e.ts || 0, who: first(names[e.staff_id] || e.employee || 'A teammate'), what: e.source === 'upsell' || e.category === 'upsells' ? 'Approved upsell' : kind(WIN_KIND[e.category])[1], ago: agoShort(e.ts || 0) }));
  const pick = tom.data && tom.data[0], top = list[0];
  return {
    period, setPeriod, list, ready: !!d, error: res.error, start: d ? d.start : 0, end: d ? d.end : 0, wins,
    tom: { ready: !!tom.data, name: pick ? first(pick.to) : '', month: pick ? monthName(pick.month).split(' ')[0] : '' },
    sign: !d ? WAIT : top ? { tone: 'info', text: top.short + ' leads' } : { tone: 'idle', text: 'No points yet' },
    line: !d ? '' : top ? top.short + ' leads ' + { week: 'this week', month: 'this month', all: 'all time' }[period] + ' with ' + pts(top.t) + '.' : 'No points ' + { week: 'this week', month: 'this month', all: 'yet' }[period] + (period === 'all' ? '' : ' yet') + '.'
  };
}

// Team notes (Announcements) that are still up, and the days off everyone may see: approved ones only.
export function useNotes() {
  const ann = useAnn(), [week, setWeek] = useState(0), mon = shiftWeek(thisMonday(), week), wk = useResource(teamWeek(mon));
  const list = visible(ann.items, false).map(a => {
    const left = a.requireAck ? seenOf(a, ann.users).unacked : [], mine = needsMe(a, ann.me), urgent = a.priority === 'urgent';
    const st = mine ? ['bad', 'Please confirm'] : a.requireAck && ann.admin ? (left.length ? ['warn', left.length + ' to confirm'] : ['ok', 'All confirmed']) : a.requireAck ? ['ok', 'Confirmed'] : urgent ? ['bad', 'Urgent'] : ['', ''];
    return { a, id: a.id, title: a.title || 'Note', by: first(a.author || a.createdBy || ''), left, mine, urgent, tone: st[0], state: st[1] };
  });
  const mine = list.filter(x => x.mine).length;
  const days = wk.data ? wk.data.days.slice(0, 5).map(d => {
    const hol = d.items.find(i => i.kind === 'holiday'), who = d.off.filter(o => !o.pending).map(o => o.name);
    return { date: d.date, hol: hol ? hol.title : '', who, short: shortNames(who) };
  }) : null;
  return { ann, list, week, setWeek, days, error: wk.error, mon, sign: mine ? { tone: 'bad', text: mine === 1 ? 'Read a note' : 'Read ' + mine + ' notes' } : null };
}

export function useQuotes(mgr) {
  const res = useResource(mgr ? pipeline : null), quotes = res.data && res.data.quotes, cards = useMemo(() => quoteCards(quotes), [quotes]);
  const due = cards.filter(c => c.g < 2), sum = due.reduce((a, c) => a + c.q.total, 0);
  return {
    cards, ready: !!res.data, error: res.error,
    sign: !res.data ? WAIT : due.length ? { tone: due.some(c => c.tone === 'bad') ? 'bad' : 'warn', text: due.length + ' waiting' } : { tone: cards.length ? 'ok' : 'idle', text: cards.length ? 'All caught up' : 'No quotes out' },
    line: !res.data ? '' : due.length ? plural(due.length, 'quote') + ' to follow up, worth ' + money(sum) + '.' : cards.length ? 'Every quote is less than 8 days old.' : 'No quotes out right now.',
    open(q) {
      if (q.kind === 'r') return go('pricing');
      if (typeof window.hqCalcOpen === 'function') return window.hqCalcOpen('/quotes/' + encodeURIComponent(q.ref));
      return go('calc');
    }
  };
}
