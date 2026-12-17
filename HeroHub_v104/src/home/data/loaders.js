// What each Home widget reads. Every loader goes through the one HubDB client (src/lib/hubdb.js), so sign-in, row
// level security and demo mode behave exactly as they do for the legacy screens. The three tables the offline outbox
// overlays (hub_pw_logs, hub_truck_inspections, hub_asset_events) are only ever read with HubDB.getMap().
import { hubdb, supabase } from '../../lib/hubdb.js';
import { ymd, addDays } from '../util.js';

function rows(r) { if (r && r.error) throw r.error; return (r && r.data) || []; }
function one(r) { if (r && r.error) throw r.error; return r ? r.data : null; }
const isMgr = u => { const r = String((u && u.role) || '').toLowerCase(); return r === 'admin' || r === 'manager'; };

// ---------- Upsells ----------
// Same read as js/upsells.js. status missing = submitted (waiting for a manager).
export const upsells = {
  key: 'upsells', tables: ['hub_upsells'],
  async load() {
    const list = rows(await supabase().from('hub_upsells').select('id, data, created_by, created_by_name, created_at')
      .order('created_at', { ascending: false }).limit(600));
    return list.map(r => {
      const d = r.data || {};
      return {
        id: r.id, staffId: d.staff_id || r.created_by || '', who: d.employee || r.created_by_name || '', service: d.service || '',
        amount: Number(d.amount || 0), customer: d.customer || '', address: d.address || '', notes: d.notes || '',
        date: String(d.date || r.created_at || '').slice(0, 10), status: d.status || 'submitted',
        products: Array.isArray(d.products) ? d.products.map(p => ({ name: p.name, qty: p.qty })) : []
      };
    });
  }
};
// { goal, sold } for the month, worked out on the server ($500 x active field techs unless a goal is set).
export const upsellGoal = {
  key: 'upsell-goal', tables: ['hub_upsells'],
  async load() {
    const g = one(await supabase().rpc('hub_upsell_goal', { p_month: ymd().slice(0, 7) })) || {};
    const v = Array.isArray(g) ? g[0] || {} : g;
    return { goal: Number(v.goal || 0), sold: Number(v.sold || 0) };
  }
};
export async function setUpsellStatus(id, status) {
  one(await supabase().rpc('hub_upsell_status', { p_id: id, p_status: status, p_note: null }));
}

// ---------- Checks ----------
export const checksOut = {
  key: 'checks-out', tables: ['hub_checks'], events: ['hq:checks-changed'],
  async load() {
    const list = rows(await supabase().from('hub_checks')
      .select('id, created_by, created_by_name, customer, amount, check_no, check_date, note, status, remind_on, created_at')
      .eq('status', 'out').order('created_at', { ascending: true }).limit(300));
    return list.map(r => ({
      id: r.id, by: r.created_by, byName: r.created_by_name || '', customer: r.customer || '', amount: Number(r.amount || 0),
      no: r.check_no || '', date: String(r.check_date || r.created_at || '').slice(0, 10), note: r.note || '', remindOn: r.remind_on || ''
    }));
  }
};
export async function receiveCheck(id, undo) {
  one(await supabase().rpc('hub_check_receive', undo ? { p_id: id, p_undo: true } : { p_id: id }));
  try { document.dispatchEvent(new CustomEvent('hq:checks-changed')); } catch (e) { /* the menu count catches up on its own */ }
}

// ---------- Needs you ----------
export const timeOffPending = {
  key: 'timeoff-pending', tables: ['hub_time_off_requests'],
  async load(user) {
    if (!isMgr(user)) return [];
    const list = rows(await supabase().from('hub_time_off_requests').select('id, data, created_by_name, created_at, status').eq('status', 'pending').limit(100));
    return list.map(r => {
      const d = r.data || {}, dates = Array.isArray(d.dates) && d.dates.length ? d.dates.slice().sort() : (d.date ? [d.date] : []);
      return { id: r.id, who: d.employee || r.created_by_name || '', from: dates[0] || '', to: dates[dates.length - 1] || '', days: dates.length, kind: d.kind || '' };
    });
  }
};
export const equipWaiting = {
  key: 'equip-waiting', tables: ['hub_equipment_requests'],
  async load(user) {
    const list = rows(await supabase().from('hub_equipment_requests')
      .select('id, assignee, assignee_name, created_by_name, items, job, job_date, status').eq('status', 'waiting').limit(100));
    return list.filter(r => isMgr(user) || r.assignee === user.uid).map(r => ({
      id: r.id, who: r.assignee_name || '', from: r.created_by_name || '', job: r.job || '', date: r.job_date || '',
      items: Array.isArray(r.items) ? r.items.map(i => i.name || i.asset).filter(Boolean) : []
    }));
  }
};
// What the High priority card shows, set once for everyone by a manager (hub_content 'dash.priority').
const PRIO_DEFAULT = { title: 'High priority', boards: 'all', pri: ['urgent', 'high'], overdue: true, soon: false, stuck: false, max: 5 };
const PRI_ORDER = ['urgent', 'high', 'medium', 'low'];
const priRank = p => { const i = PRI_ORDER.indexOf(String(p || '').toLowerCase()); return i < 0 ? 4 : i; };
// Open board items that match the shared High priority rules. Managers and admins only (as on the legacy dashboard).
export const boardPriority = {
  key: 'board-priority', tables: ['hub_board_items'],
  async load(user) {
    if (!isMgr(user)) return { items: [], settings: PRIO_DEFAULT, lateAll: 0 };
    const c = supabase();
    const res = await Promise.all([
      c.from('hub_boards').select('id, name, archived'),
      c.from('hub_board_columns').select('id, board_id, builtin, type, settings, pos'),
      c.from('hub_board_groups').select('id, name, board_id'),
      c.from('hub_board_items').select('id, board_id, group_id, title, vals, done_at, updated_at').is('done_at', null).limit(3000),
      c.from('hub_staff').select('user_id, display_name'),
      c.from('hub_content').select('data').eq('id', 'dash.priority').maybeSingle()
    ]);
    res.slice(0, 5).forEach(r => { if (r.error) throw r.error; });
    let settings = PRIO_DEFAULT;
    try { const b = res[5].data && res[5].data.data && res[5].data.data.body; if (b) settings = Object.assign({}, PRIO_DEFAULT, JSON.parse(b)); } catch (e) { /* keep the default */ }
    const names = {}; (res[4].data || []).forEach(s => { names[s.user_id] = s.display_name; });
    const boards = {}; (res[0].data || []).forEach(b => { if (!b.archived) boards[b.id] = { id: b.id, name: b.name, cols: [] }; });
    (res[1].data || []).forEach(col => { const b = boards[col.board_id]; if (b) b.cols.push(col); });
    const groups = {}; (res[2].data || []).forEach(g => { groups[g.id] = g; });
    Object.keys(boards).forEach(id => {
      const b = boards[id], by = k => b.cols.filter(x => x.builtin === k)[0] || null;
      b.st = by('status'); b.pr = by('priority'); b.du = by('due');
      b.person = b.cols.filter(x => x.type === 'person').sort((x, y) => (x.pos || 0) - (y.pos || 0))[0] || null;
    });
    const label = (col, v) => ((col && col.settings && col.settings.labels) || []).filter(l => l.id === v)[0] || null;
    const t = ymd(), soon = ymd(addDays(3)), want = (settings.pri || []).map(x => String(x).toLowerCase());
    const items = [];
    // lateAll: every open item past its due date on any board, whatever the card's own rules. The menu's Workspace count.
    let lateAll = 0;
    (res[3].data || []).forEach(it => {
      const b = boards[it.board_id]; if (!b) return;
      const v = it.vals || {}, st = label(b.st, b.st && v[b.st.id]);
      if (st && st.done) return;
      const pr = label(b.pr, b.pr && v[b.pr.id]);
      let due = b.du ? v[b.du.id] : null;
      if (due && typeof due === 'object') due = due.date || due.value || null;
      due = typeof due === 'string' ? due.slice(0, 10) : null;
      if (due && due < t) lateAll++;
      if (settings.boards !== 'all' && Array.isArray(settings.boards) && settings.boards.indexOf(b.id) < 0) return;
      let who = b.person ? v[b.person.id] : null; if (Array.isArray(who)) who = who[0];
      who = typeof who === 'string' ? who : null;
      const pri = pr ? String(pr.name || '') : '', status = st ? String(st.name || '') : '', late = !!(due && due < t);
      const hit = want.indexOf(pri.toLowerCase()) >= 0 || (settings.overdue && late) || (settings.soon && due && due >= t && due <= soon) || (settings.stuck && /stuck/i.test(status));
      if (!hit) return;
      const g = groups[it.group_id];
      items.push({ id: it.id, title: it.title || 'Untitled', boardName: b.name, group: g ? g.name : '', pri, priColor: pr && pr.color, status, stColor: st && st.color,
        due, late, who, whoName: who ? names[who] || '' : '' });
    });
    items.sort((x, y) => priRank(x.pri) - priRank(y.pri) || (y.late - x.late) || String(x.due || '9999').localeCompare(String(y.due || '9999')) || String(x.title).localeCompare(String(y.title)));
    return { items, settings, lateAll };
  }
};

// ---------- Schedule ----------
// The work week on show: this one, or next week once it is the weekend (as the company calendar does).
export function workWeek() {
  const d = new Date(); const dow = d.getDay();
  const mon = addDays(dow === 0 ? 1 : dow === 6 ? 2 : 1 - dow, d);
  return [0, 1, 2, 3, 4].map(i => ymd(addDays(i, mon)));
}
// The Monday of the week the Schedule card opens on, and the Monday `n` weeks either side of one.
export function thisMonday() { return workWeek()[0]; }
export function shiftWeek(mon, n) { return ymd(addDays(n * 7, new Date(mon + 'T12:00:00'))); }
const TYPE_LABEL = { meeting: 'Meeting', training: 'Training', holiday: 'Holiday', event: 'Company event', other: 'Other', weather: 'Weather', outlook: 'Outlook meeting' };
// The team calendar for one week (Monday to Sunday), the same four sources the Calendar page reads:
//   hub_calendar_events (company events, training, holidays, weather calls), hub_calendar_settings (what each colour
//   means), hub_meetings (a manager's own Outlook meetings, managers only) and time off (managers read the requests,
//   everyone else gets approved time off by name through the hub_team_time_off rpc). No ServiceMinder jobs here.
// Each item: { id, kind, type, label, title, date, s, e (minutes, null = all day), note, place, ck (colour key) }.
const weeks = new Map();
export function teamWeek(mon) {
  if (weeks.has(mon)) return weeks.get(mon);
  const current = mon === thisMonday();
  const res = {
    key: 'team-week-' + mon, tables: ['hub_calendar_events', 'hub_time_off_requests', 'hub_meetings'], keep: current, maxAge: 120000,
    async load(user) {
      const days = [0, 1, 2, 3, 4, 5, 6].map(i => ymd(addDays(i, new Date(mon + 'T12:00:00')))), from = days[0], to = days[6];
      const M = window.hqCalModel, mgr = isMgr(user);
      const ck = e => { try { return M.colorKey(e); } catch (x) { return 'blue'; } };
      const mins = v => { try { return M.toMin(v); } catch (x) { return null; } };
      const items = [];
      ((await hubdb().list('hub_calendar_events')) || []).forEach(e => {
        if (!e || !e.date || e.date < from || e.date > to) return;
        const wx = e.type === 'weather', hol = e.type === 'holiday';
        let s = e.allDay ? null : mins(e.start), en = e.allDay ? null : mins(e.end);
        if (wx && e.scope === 'delay' && e.startTime) { s = null; en = null; }
        if (s != null && (en == null || en <= s)) en = s + 60;
        items.push({
          id: 'ev-' + e.id, kind: wx ? 'weather' : hol ? 'holiday' : 'event', type: e.type || 'event', label: TYPE_LABEL[e.type] || 'Company event',
          title: wx ? (e.scope === 'delay' ? 'Late start' + (mins(e.startTime) != null ? ', ' + minClock(mins(e.startTime)) : '') : e.scope === 'half' ? 'Weather, rest of day' : 'Weather day') + (e.reasonLabel ? ': ' + e.reasonLabel : '') : (e.title || TYPE_LABEL[e.type] || 'Event'),
          date: e.date, s, e: en, note: e.note || '', place: '', ck: wx ? 'wx' : hol ? 'hol' : ck(e), people: Array.isArray(e.people) ? e.people.length : 0
        });
      });
      // What each colour means, as set on the Calendar page. Missing = the built-in names.
      let names = {};
      try { const r = await supabase().from('hub_calendar_settings').select('color_names').eq('id', 1).maybeSingle(); if (r && !r.error && r.data && r.data.color_names) names = r.data.color_names; } catch (x) { /* built-in names */ }
      if (mgr) {
        // A manager's own Outlook meetings. Until that table exists (or if it errors) the card simply has none.
        try {
          const cols = 'id, owner, title, starts_at, ends_at, all_day, place, people, outlook_id, deleted';
          const q = c => supabase().from('hub_meetings').select(c).eq('deleted', false).gte('starts_at', from + 'T00:00:00').lte('starts_at', to + 'T23:59:59');
          let r = await q(cols + ', color');
          if (r && r.error && /color/.test(r.error.message || '')) r = await q(cols);
          ((r && !r.error && r.data) || []).forEach(x => {
            if (!x || !x.starts_at) return;
            const a = new Date(x.starts_at), b = new Date(x.ends_at || x.starts_at), s = a.getHours() * 60 + a.getMinutes();
            const e = ymd(b) === ymd(a) ? b.getHours() * 60 + b.getMinutes() : 24 * 60 - 1;
            items.push({ id: 'mt-' + x.id, kind: 'meeting', type: 'outlook', label: 'Outlook meeting', title: x.title || 'Meeting', date: ymd(a), s: x.all_day ? null : s, e: x.all_day ? null : Math.max(e, s + 15),
              note: '', place: x.place || '', ck: x.color && M.PAL[x.color] ? x.color : 'sky', people: Array.isArray(x.people) ? x.people.length : 0 });
          });
        } catch (x) { /* no meetings table yet */ }
      }
      let off = [];
      if (mgr) {
        const r = rows(await supabase().from('hub_time_off_requests').select('id, status, data').in('status', ['approved', 'pending']));
        off = r.map(x => { const d = x.data || {}; return { name: d.employee || '', pending: x.status === 'pending', sick: d.type === 'sick', dates: Array.isArray(d.dates) ? d.dates : (d.date ? [d.date] : []) }; })
          .filter(x => !(x.sick && x.pending));
      } else {
        const r = rows(await supabase().rpc('hub_team_time_off', { p_from: from, p_to: to }));
        off = r.filter(x => x.kind === 'off').map(x => ({ name: x.name || '', pending: false, dates: (x.dates || []).map(String) }));
      }
      const order = (a, b) => (a.s == null ? -1 : a.s) - (b.s == null ? -1 : b.s) || a.title.localeCompare(b.title);
      if (current) { // one week is kept on the device; drop copies of weeks gone by
        try { Object.keys(localStorage).filter(k => /^hq-rhome:.*:team-week-/.test(k) && k.slice(-10) !== mon).forEach(k => localStorage.removeItem(k)); } catch (x) { /* nothing kept */ }
      }
      return {
        mon, names,
        days: days.map(date => ({
          date, items: items.filter(i => i.date === date).sort(order),
          off: off.filter(o => o.dates.indexOf(date) >= 0).map(o => ({ name: o.name, pending: o.pending })).sort((a, b) => a.name.localeCompare(b.name))
        }))
      };
    }
  };
  weeks.set(mon, res);
  return res;
}
// "9:00 AM" from minutes after midnight, and "9 – 10:30 AM" for a span.
export function minClock(n) { const h = Math.floor(n / 60), m = n % 60; return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h >= 12 ? ' PM' : ' AM'); }
export function minRange(a, b) { try { return window.hqCalModel.range(a, b); } catch (x) { return minClock(a) + ' \u2013 ' + minClock(b); } }

// ---------- ServiceMinder jobs (pilot list only) ----------
// hub_sm_me is the gate, checked on the server; anyone not on the list gets { can: false } and no jobs call is made.
// keep:false: job totals and customer details are never stored on the device by Home (the rule in js/smjobs.js).
const ET_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const ET_TIME = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
const agents = j => (Array.isArray(j.agents) ? j.agents.filter(Boolean) : []);
function groupOf(j) {
  const a = agents(j);
  const t = a.filter(x => x.kind === 'truck' && String(x.truck || '').trim())[0]; if (t) return { name: String(t.truck).trim(), cal: false };
  const c = a.filter(x => x.kind === 'calendar' && String(x.name || '').trim())[0]; if (c) return { name: String(c.name).trim(), cal: true };
  return null;
}
const isEstimate = j => agents(j).some(a => { const n = String(a.name || '').trim(); return /^quotes$/i.test(n) || /\(q\/l\)/i.test(n); });
// "Booked" dollars, counted the way the Jobs page and the phone widgets count them (Tim, 2026-12-15): every job that
// is not canceled and not an estimate visit; calendar groups carry no dollar total.
function booked(j) { const g = groupOf(j); return j.status !== 4 && !isEstimate(j) && !(g && g.cal) ? Number(j.total || 0) || 0 : 0; }
export const weekJobs = {
  key: 'week-jobs', keep: false, maxAge: 300000,
  async load() {
    const me = one(await supabase().rpc('hub_sm_me'));
    if (!me || me.can !== true) return { can: false };
    const days = workWeek();
    const list = rows(await supabase().rpc('hub_sm_jobs', { p_from: days[0], p_to: days[4], p_as: null }));
    const by = {}; days.forEach(d => { by[d] = { date: d, n: 0, est: 0, done: 0, usd: 0, doneUsd: 0, jobs: [] }; });
    (Array.isArray(list) ? list : []).forEach(j => {
      const t = Date.parse(j.start); if (!isFinite(t) || j.status === 4) return;
      const d = by[ET_DAY.format(new Date(t))]; if (!d) return;
      const est = isEstimate(j), usd = booked(j), g = groupOf(j);
      d.n++; if (est) d.est++; d.usd += usd; if (j.status === 3) { if (!est) d.done++; d.doneUsd += usd; }
      d.jobs.push({ id: j.id, at: t, time: ET_TIME.format(new Date(t)), service: j.service || (est ? 'Estimate visit' : 'Job'), city: (j.cust && j.cust.city) || '', who: g ? g.name : '', est, done: j.status === 3, onSite: j.status === 2 });
    });
    days.forEach(d => by[d].jobs.sort((a, b) => a.at - b.at));
    return { can: true, all: me.view === 'all' || me.admin === true || me.owner === true, days: days.map(d => by[d]) };
  }
};

// One week of jobs for the Jobs calendar: Monday to Sunday, each job with the minutes it starts and ends (Eastern), who
// it is for, where, which crew and its status. Whoever is asking gets the jobs their own Jobs access covers (p_as
// null), so a tech sees their own and a manager sees the company. keep:false: customer details stay off the device.
const ET_HM = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false });
const plain = v => String((Array.isArray(v) ? v[0] : v) || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const jobWeeks = new Map();
export function jobsWeek(mon) {
  if (jobWeeks.has(mon)) return jobWeeks.get(mon);
  const res = {
    key: 'jobs-week-' + mon, keep: false, maxAge: 300000,
    async load() {
      const me = one(await supabase().rpc('hub_sm_me'));
      if (!me || me.can !== true) return { can: false, mon };
      const days = [0, 1, 2, 3, 4, 5, 6].map(i => ymd(addDays(i, new Date(mon + 'T12:00:00'))));
      const list = rows(await supabase().rpc('hub_sm_jobs', { p_from: days[0], p_to: days[6], p_as: null }));
      const all = me.view === 'all' || me.admin === true || me.owner === true;
      const jobs = [];
      (Array.isArray(list) ? list : []).forEach(j => {
        const t = Date.parse(j.start); if (!isFinite(t) || j.status === 4) return;
        const date = ET_DAY.format(new Date(t)); if (days.indexOf(date) < 0) return;
        const hm = ET_HM.format(new Date(t)).split(':'), s = (Number(hm[0]) % 24) * 60 + Number(hm[1]), len = Math.max(15, Number(j.dur) || 60);
        const c = j.cust || {}, g = groupOf(j), est = isEstimate(j);
        const note = plain(j.int_notes) || plain(j.cust_notes);
        jobs.push({ id: String(j.id), date, s, e: Math.min(1439, s + len), len, name: String(c.name || '').trim(), service: String(j.service || '').replace(/^\*/, '').trim() || (est ? 'Estimate visit' : 'Job'),
          city: String(c.city || '').trim(), street: String(c.street || '').trim(), zip: String(c.zip || '').trim(), crew: g ? g.name : '', est, status: j.status,
          total: all && !est && j.total != null && isFinite(Number(j.total)) ? Number(j.total) : null, cary: j.acct === 'cary', note: note.length > 180 ? note.slice(0, 177) + '\u2026' : note });
      });
      jobs.sort((a, b) => a.s - b.s || a.name.localeCompare(b.name));
      return { can: true, all, mon, days: days.map(date => ({ date, jobs: jobs.filter(x => x.date === date) })) };
    }
  };
  jobWeeks.set(mon, res);
  return res;
}

// The month's jobs for the Revenue card, added up by week (Monday to Sunday, cut off at the ends of the month).
// Same gate and the same "booked" rule as weekJobs; only read when someone picks Month. Nothing is kept on the device.
export const monthJobs = {
  key: 'month-jobs', keep: false, maxAge: 300000,
  async load() {
    const me = one(await supabase().rpc('hub_sm_me'));
    if (!me || me.can !== true) return { can: false };
    const now = new Date(), y = now.getFullYear(), mo = now.getMonth();
    const first = new Date(y, mo, 1, 12), last = new Date(y, mo + 1, 0, 12);
    const weeks = []; let workDays = 0;
    for (let d = new Date(first); d <= last; d = addDays(1, d)) {
      const dow = d.getDay(); if (dow >= 1 && dow <= 5) workDays++;
      if (!weeks.length || dow === 1) weeks.push({ from: ymd(d), to: ymd(d), n: 0, est: 0, done: 0, usd: 0, doneUsd: 0, workDays: 0 });
      const w = weeks[weeks.length - 1]; w.to = ymd(d); if (dow >= 1 && dow <= 5) w.workDays++;
    }
    const list = rows(await supabase().rpc('hub_sm_jobs', { p_from: ymd(first), p_to: ymd(last), p_as: null }));
    (Array.isArray(list) ? list : []).forEach(j => {
      const t = Date.parse(j.start); if (!isFinite(t) || j.status === 4) return;
      const day = ET_DAY.format(new Date(t)), w = weeks.filter(x => day >= x.from && day <= x.to)[0]; if (!w) return;
      const est = isEstimate(j), usd = booked(j);
      w.n++; if (est) w.est++; w.usd += usd; if (j.status === 3) { if (!est) w.done++; w.doneUsd += usd; }
    });
    // A week with no work days in this month (a lone weekend) folds into its neighbour so the rows read W1..W5.
    const out = [];
    weeks.forEach(w => { const prev = out[out.length - 1]; if (!w.workDays && prev) { prev.to = w.to; ['n', 'est', 'done', 'usd', 'doneUsd'].forEach(k => { prev[k] += w[k]; }); } else out.push(w); });
    if (out.length > 1 && !out[0].workDays) { const a = out.shift(); out[0].from = a.from; ['n', 'est', 'done', 'usd', 'doneUsd'].forEach(k => { out[0][k] += a[k]; }); }
    return { can: true, all: me.view === 'all' || me.admin === true || me.owner === true, weeks: out, workDays, month: first.toLocaleDateString('en-US', { month: 'long' }) };
  }
};

// ---------- Pipeline (sales) ----------
// Saved quotes from the last 60 days: commercial and drone quotes (quotes) and residential quotes (hub_res_quotes),
// read the same way as the legacy "Recent quotes" list in js/calc.js. Quotes carry no won or lost status, so the
// card sorts them by age and by whether a residential quote was texted to the customer. Estimate visits for the
// next two weeks come from ServiceMinder for people on the Jobs list.
// keep:false: customer names and dollar totals are never stored on the device by Home.
export const pipeline = {
  key: 'pipeline', keep: false, maxAge: 300000,
  async load() {
    const since = Date.now() - 60 * 86400000, out = [];
    const c = await supabase().from('quotes').select('id,name,customer,city,st,price,annual,updated_by_email,created_by_email,updated_at').order('updated_at', { ascending: false }).limit(100).then(r => r, e => ({ error: e }));
    let res = null, resErr = null;
    try { res = await hubdb().list('hub_res_quotes', { limit: 200 }); } catch (e) { resErr = e; }
    if (c && c.error && resErr) throw c.error;
    const who = e => { const n = String(e || '').split('@')[0]; return n ? n.charAt(0).toUpperCase() + n.slice(1) : ''; };
    ((c && !c.error && c.data) || []).forEach(r => {
      const at = Date.parse(r.updated_at) || 0; if (at < since) return;
      out.push({ id: 'c-' + r.id, ref: r.id, kind: 'c', title: r.name || r.customer || 'Commercial quote', place: [r.city, r.st].filter(Boolean).join(', '), total: Number(r.price || 0), annual: Number(r.annual || 0), who: who(r.updated_by_email || r.created_by_email), at, sent: null });
    });
    (Array.isArray(res) ? res : res ? Object.keys(res).map(k => { const x = res[k]; if (x && !x.id) x.id = k; return x; }) : []).forEach(r => {
      if (!r) return;
      const at = Number(r.savedAt || r.ts || 0) || Date.parse(r.savedAt) || 0; if (at < since) return;
      out.push({ id: 'r-' + r.id, ref: r.id, kind: 'r', title: r.name || 'Residential quote', place: r.address || '', total: Number(r.total || 0), annual: 0, who: r.seller || r.createdBy || '', at, sent: !!r.textedAt });
    });
    out.sort((a, b) => b.at - a.at);
    // Estimate visits ahead, only for people the server lets see Jobs.
    let visits = null;
    try {
      const me = one(await supabase().rpc('hub_sm_me'));
      if (me && me.can === true) {
        const list = rows(await supabase().rpc('hub_sm_jobs', { p_from: ymd(), p_to: ymd(addDays(13)), p_as: null }));
        visits = (Array.isArray(list) ? list : []).filter(j => j.status !== 4 && isEstimate(j) && isFinite(Date.parse(j.start)))
          .map(j => ({ id: j.id, at: Date.parse(j.start), day: ET_DAY.format(new Date(Date.parse(j.start))), time: ET_TIME.format(new Date(Date.parse(j.start))), city: (j.cust && j.cust.city) || '', service: j.service || 'Estimate visit' }))
          .sort((a, b) => a.at - b.at);
      }
    } catch (e) { visits = null; }
    return { quotes: out, visits };
  }
};

// ---------- My Day ----------
const norm = s => String(s || '').trim().toLowerCase();
function listOf(map) { return map ? Object.keys(map).map(k => { const r = map[k]; if (r && !r.id) r.id = k; return r; }).filter(Boolean) : []; }
// Reads one of the offline-outbox tables. With signal this is HubDB.getMap, which already adds saves still waiting to
// send. After a cold start with no signal getMap has nothing to fall back on, so the copy Home kept is used and the
// waiting saves are added here the same way.
async function outboxRows(table, opts, kept) {
  try { return listOf(await hubdb().getMap(table, opts)); } catch (e) {
    const ob = window.HQOutbox;
    if (!ob || !ob.isNetworkError(e) || !Array.isArray(kept)) throw e;
    const by = {}; kept.forEach(r => { by[r.id] = r; });
    ob.items().forEach(it => { if ((it.kind === 'put' || it.kind === 'insert') && it.table === table) by[it.id] = Object.assign({ id: it.id }, it.record); });
    return Object.keys(by).map(k => by[k]);
  }
}
// The signed-in person's shift today, from the pump and mileage log: the newest Start today with no End after it on
// the same truck (the rule the old phone Home used). Also their truck and whether it has been inspected this week.
export const myDay = {
  key: 'my-day', tables: ['hub_pw_logs', 'hub_truck_inspections'], events: ['hh-outbox-changed'],
  async load(user, prev) {
    const t = ymd(), mine = r => (r.staff_id && r.staff_id === user.uid) || (!r.staff_id && norm(r.employee) === norm(user.username));
    const pwAll = await outboxRows('hub_pw_logs', { limit: 120 }, prev && prev.pw);
    const pw = pwAll.filter(r => r && mine(r)).sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 20)
      .map(r => ({ id: r.id, type: r.type, truck: r.truck || '', date: r.date, ts: r.ts || 0, staff_id: r.staff_id || '', employee: r.employee || '', start: r.start }));
    let truck = '';
    try { const mt = typeof window.hhMyTruck === 'function' ? window.hhMyTruck(user.uid, user.username) : null; if (mt && mt.truck) truck = mt.truck; } catch (e) { /* fall back to the log */ }
    if (!truck) truck = (pw.filter(r => r.truck)[0] || {}).truck || '';
    const inspAll = await outboxRows('hub_truck_inspections', { limit: 200 }, prev && prev.insp).catch(() => (prev && prev.insp) || []);
    const insp = inspAll.filter(r => r && r.truck === truck).sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 12);
    let inspected = false;
    try { const w = window.hqTruckWeek.compute([{ name: truck }], insp, pwAll, t)[0]; inspected = !!w && ['done', 'late', 'failed'].indexOf(w.key) >= 0; } catch (e) { /* unknown = not yet */ }
    const today = pw.filter(r => r.date === t);
    const start = today.filter(r => r.type === 'Start')[0] || null;
    const end = start ? today.filter(r => r.type === 'End' && r.ts > start.ts && (!r.truck || !start.truck || r.truck === start.truck))[0] || null : null;
    return { pw, insp, truck, inspected, state: !start ? 'none' : end ? 'ended' : 'on', startTs: start ? start.ts : 0, endTs: end ? end.ts : 0, startTruck: start ? start.truck : '' };
  }
};

// ---------- Week Pulse ----------
// The weekly revenue goal, set by a manager from the card (app_settings 'home_week_goal', managers only by row level
// security). Until someone sets one it is the figure Tim gave on 2026-12-15: $27,000 a week, Durham and Cary together.
export const WEEK_GOAL_DEFAULT = 27000;
export const weekGoal = {
  key: 'week-goal',
  async load(user) {
    if (!isMgr(user)) return { amount: WEEK_GOAL_DEFAULT, set: false };
    const r = one(await supabase().from('app_settings').select('value').eq('key', 'home_week_goal').maybeSingle());
    const n = Number(r && r.value && r.value.amount);
    return n > 0 ? { amount: n, set: true } : { amount: WEEK_GOAL_DEFAULT, set: false };
  }
};
export async function saveWeekGoal(amount) {
  const r = await supabase().from('app_settings').upsert({ key: 'home_week_goal', value: { amount }, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (r.error) throw r.error;
}

// ---------- Hero Club Holiday Rush (temporary, managers only, until HOLIDAY_END) ----------
// Gift orders from the Hero Club site (heroclub-membership, form "hero-club-gift") already land as items on Tim's board,
// sent by "Hero Club site", titled "Gift: ..." or "Holiday plan: ..." with the order written into the notes. The card
// reads those items and parses the notes. The four steps are the item's own checklist, saved with hub_board_set like
// the Boards page does, so the board shows the same progress; who ticked each step and when comes from the item's
// history (hub_board_activity, written by the server). The server lets only the board's owner tick them.
// keep:false: buyer names, addresses and dollars are never stored on the device by Home.
export const HOLIDAY_START = '2026-12-01';
export const HOLIDAY_END = '2027-01-05';
export const HOLIDAY_STEPS = ['Verified', 'Invoice sent', 'Paid', 'Certificate sent'];
const HOLIDAY_IDS = ['hr-verified', 'hr-invoice', 'hr-paid', 'hr-cert'];
function pick(text, re) { const m = re.exec(text); return m ? m[1].trim() : ''; }
export function parseHolidayItem(it) {
  const vals = it.vals || {}, strs = Object.keys(vals).map(k => vals[k]).filter(v => typeof v === 'string');
  const notes = strs.filter(v => /\nNext:|GIFT ORDER|HOLIDAY OFFER/i.test(v))[0] || '';
  const contact = strs.filter(v => v !== notes && /@|\d{3}/.test(v) && v.indexOf(',') > 0)[0] || '';
  const title = String(it.title || '');
  const gift = /^gift:/i.test(title) || /^GIFT ORDER/i.test(notes);
  const amt = Number(pick(notes, /invoice for \$([\d,]+(?:\.\d+)?)/i).replace(/,/g, '')) || 0;
  const plan = pick(notes, /Plan:\s*(Bronze|Silver|Gold)/i) || pick(title, /(Bronze|Silver|Gold)/i) || 'Plan';
  const home = pick(notes, /(?:Their home|Home):\s*([^\n]+)/i);
  const city = (home.split(',')[1] || '').trim();
  const buyer = contact.split(',')[0].trim() || pick(title, /\(from ([^)]+)\)/i);
  const to = gift ? (pick(notes, /For:\s*([^\n(]+)/i) || pick(title, /for (.+?) \(/i)) : (buyer || pick(title, /for (.+?) \(/i));
  const giveOn = gift ? pick(notes, /Deliver on:\s*(\d{4}-\d{2}-\d{2})/i) : '';
  const steps = gift ? HOLIDAY_STEPS : HOLIDAY_STEPS.slice(0, 3);
  const list = Array.isArray(it.checklist) ? it.checklist : [];
  const done = steps.map((name, i) => list.some(s => s && s.done === true && (s.id === HOLIDAY_IDS[i] || s.t === name)));
  return {
    id: it.id, boardId: it.board_id, gift, plan: plan.charAt(0).toUpperCase() + plan.slice(1).toLowerCase(), to: to || 'Hero Club order',
    from: gift ? (buyer ? 'from ' + buyer : '') : 'for their own home', city, home, amt, giveOn, at: Date.parse(it.created_at) || 0,
    steps, done, checklist: list
  };
}
export const holidayRush = {
  key: 'holiday-rush', keep: false, tables: ['hub_board_items', 'hub_board_activity'],
  async load(user) {
    if (!isMgr(user)) return { orders: [] };
    const c = supabase();
    const items = rows(await c.from('hub_board_items').select('id, board_id, title, vals, checklist, created_at, done_at, created_by_name')
      .eq('created_by_name', 'Hero Club site').gte('created_at', HOLIDAY_START + 'T00:00:00Z').order('created_at', { ascending: false }).limit(200))
      // Test orders ("TEST" in caps, "please ignore", "connection check") are left out.
      .filter(it => /^(gift|holiday plan):/i.test(String(it.title || '')) && !/\bTEST\b|please ignore|connection check/.test(String(it.title || '')));
    if (!items.length) return { orders: [] };
    const ids = items.map(it => it.id), boards = [...new Set(items.map(it => it.board_id))];
    const [owners, acts] = await Promise.all([
      c.from('hub_boards').select('id, owner, owner_name').in('id', boards).then(rows, () => []),
      c.from('hub_board_activity').select('item_id, actor, actor_name, kind, data, created_at').in('item_id', ids).in('kind', ['step_done', 'step_undone'])
        .order('created_at', { ascending: true }).limit(2000).then(rows, () => [])
    ]);
    const owner = {}; owners.forEach(b => { owner[b.id] = { uid: b.owner, name: b.owner_name || '' }; });
    // The newest tick of each step wins; an untick clears it.
    const who = {};
    acts.forEach(a => {
      const k = a.item_id + '|' + String((a.data && a.data.step) || '');
      if (a.kind === 'step_done') who[k] = { name: a.actor_name || '', at: Date.parse(a.created_at) || 0 }; else delete who[k];
    });
    return {
      orders: items.map(it => {
        const o = parseHolidayItem(it), b = owner[it.board_id] || {};
        return Object.assign(o, { owner: b.uid || '', ownerName: b.name || '', by: o.steps.map((s, i) => (o.done[i] ? who[it.id + '|' + s] || null : null)) });
      })
    };
  }
};
// Ticks step i (and every step before it) or, when it is already ticked, unticks it and every step after it.
// Writes the whole checklist back, keeping any steps someone added on the board by hand.
export async function setHolidayStep(order, i) {
  const ticking = !order.done[i];
  const done = order.steps.map((s, k) => (ticking ? k <= i || order.done[k] : k < i && order.done[k]));
  const mine = order.steps.map((t, k) => ({ id: HOLIDAY_IDS[k], t, done: done[k] }));
  const names = new Set(order.steps), keys = new Set(HOLIDAY_IDS);
  const others = (order.checklist || []).filter(s => s && !keys.has(s.id) && !names.has(s.t)).map(s => ({ id: String(s.id), t: String(s.t), done: s.done === true }));
  // The server's history only records a tick for a step that already existed, so a fresh order gets its steps first.
  const have = new Set((order.checklist || []).filter(Boolean).map(s => s.id));
  if (HOLIDAY_IDS.slice(0, order.steps.length).some(id => !have.has(id))) {
    const blank = order.steps.map((t, k) => ({ id: HOLIDAY_IDS[k], t, done: !!order.done[k] }));
    one(await supabase().rpc('hub_board_set', { p_item: order.id, p_field: 'checklist', p_value: blank.concat(others).slice(0, 30) }));
  }
  one(await supabase().rpc('hub_board_set', { p_item: order.id, p_field: 'checklist', p_value: mine.concat(others).slice(0, 30) }));
  return done;
}
