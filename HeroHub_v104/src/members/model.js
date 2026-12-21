// The Hero Club member list, as plain data: what each member's status is today, the page's totals and its filters.
// No React and no network here, so every rule can be read (and tested) on its own.
//
// A row comes from public.hero_club_members_list() (docs/migrations/20261221200000_hero_club_members.sql):
// the member's own fields plus done / last / next (their ServiceMinder jobs) and maybe (customers that may be them).

export const PLANS = [['bronze', 'Bronze'], ['silver', 'Silver'], ['gold', 'Gold']];
export const RENEW_DAYS = 60;   // an active member is "renewing" when the plan year ends within this many days

const pad = n => String(n).padStart(2, '0');
export const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const today = () => iso(new Date());
const at = s => { const p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : null; };
export function daysBetween(a, b) { const x = at(a), y = at(b); return x && y ? Math.round((y - x) / 86400000) : null; }
export function addYear(s) { const d = at(s); if (!d) return null; d.setFullYear(d.getFullYear() + 1); return iso(d); }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Feb 9", with the year when it is not this one.
export function day(s, now) {
  const d = at(s); if (!d) return '';
  const y = (at(now || today()) || new Date()).getFullYear();
  return MON[d.getMonth()] + ' ' + d.getDate() + (d.getFullYear() !== y ? ', ' + d.getFullYear() : '');
}
export const money = n => '$' + Math.round(+n || 0).toLocaleString('en-US');
// "919-555-0102" from however it was typed; anything that is not a US number stays as it is.
export function phoneText(s) {
  const d = String(s || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : String(s || '');
}
export const planName = p => (PLANS.find(x => x[0] === p) || [0, ''])[1];

// What the member pays in a year. Monthly plans are a down payment plus 12 months.
export function yearValue(m) {
  if (m.year_price > 0) return +m.year_price;
  if (m.monthly > 0) return (+m.down || 0) + 12 * +m.monthly;
  return 0;
}
// "$93 a month" or "$815 a year"; empty when no price is set yet.
export function priceLine(m) {
  if (m.pay === 'monthly' && m.monthly > 0) return money(m.monthly) + ' a month';
  if (yearValue(m) > 0) return money(yearValue(m)) + ' a year';
  return '';
}
export const SOURCE = { manual: 'Added by hand', site: 'Site signup', quote: 'Personal quote page', gift: 'Gift', holiday: 'Holiday offer' };
export function sourceLine(m, now) {
  const base = m.source === 'gift' && m.gift_from ? 'Gift from ' + m.gift_from : (SOURCE[m.source] || '');
  const when = m.created_at ? day(String(m.created_at).slice(0, 10), now) : '';
  return base + (base && when && m.status === 'request' ? ', ' + when : '');
}

// One of: hold (a gift nobody should call about yet), request, renewing, active, ended.
export function kindOf(m, now) {
  const t = now || today();
  if (m.status === 'ended') return 'ended';
  if (m.status === 'request') return m.hold_until && m.hold_until > t ? 'hold' : 'request';
  const left = m.ends_on ? daysBetween(t, m.ends_on) : null;
  return left != null && left <= RENEW_DAYS ? 'renewing' : 'active';
}
export function tagOf(m, now) {
  const k = kindOf(m, now), t = now || today();
  if (k === 'hold') return 'Hold until ' + day(m.hold_until, t);
  if (k === 'request') return 'Request';
  if (k === 'ended') return 'Ended';
  if (k === 'renewing') {
    const left = daysBetween(t, m.ends_on);
    return left < 0 ? 'Plan year ended' : left === 0 ? 'Renews today' : 'Renews in ' + left + (left === 1 ? ' day' : ' days');
  }
  return 'Active';
}
// How far through the plan year, 0 to 1, and the days behind it.
export function yearProgress(m, now) {
  if (!m.start_on || !m.ends_on) return null;
  const total = daysBetween(m.start_on, m.ends_on), gone = Math.max(0, Math.min(total, daysBetween(m.start_on, now || today())));
  return { total, gone, pct: total > 0 ? gone / total : 0 };
}

// Requests first (oldest first, they have waited longest), then members by how soon their year ends, then ended.
const RANK = { request: 0, hold: 1, renewing: 2, active: 3, ended: 4 };
export function build(rows, now) {
  const t = now || today();
  const list = (Array.isArray(rows) ? rows : []).map(r => Object.assign({}, r, { kind: kindOf(r, t), maybe: Array.isArray(r.maybe) ? r.maybe : [], done: +r.done || 0 }));
  list.sort((a, b) => RANK[a.kind] - RANK[b.kind]
    || (a.kind === 'request' || a.kind === 'hold' ? String(a.created_at).localeCompare(String(b.created_at))
      : a.kind === 'ended' ? String(b.ended_on || '').localeCompare(String(a.ended_on || ''))
        : String(a.ends_on || '9').localeCompare(String(b.ends_on || '9')))
    || String(a.name).localeCompare(String(b.name)));
  return list;
}

export function summary(list) {
  const on = list.filter(m => m.status === 'active');
  const tiers = { gold: 0, silver: 0, bronze: 0 };
  on.forEach(m => { tiers[m.plan] = (tiers[m.plan] || 0) + 1; });
  return {
    active: on.length, tiers,
    value: on.reduce((s, m) => s + yearValue(m), 0),
    booked: on.filter(m => !!m.next).length,
    linked: on.filter(m => m.sm_contact_id != null).length,
    requests: list.filter(m => m.status === 'request').length,
    renewing: list.filter(m => m.kind === 'renewing').length,
    ended: list.filter(m => m.status === 'ended').length
  };
}

export function filters(list) {
  const s = summary(list);
  return [
    { id: 'all', label: 'All', n: list.length, keep: () => true },
    { id: 'requests', label: 'Requests', short: 'New', n: s.requests, keep: m => m.status === 'request' },
    { id: 'active', label: 'Active', n: s.active, keep: m => m.status === 'active' },
    { id: 'renewing', label: 'Renewing', n: s.renewing, keep: m => m.kind === 'renewing' },
    { id: 'ended', label: 'Ended', n: s.ended, keep: m => m.status === 'ended' }
  ];
}
export function matches(m, q) {
  const s = String(q || '').trim().toLowerCase(); if (!s) return true;
  const digits = s.replace(/\D/g, '');
  return [m.name, m.address, m.city, m.email, m.gift_from, m.sm_name].some(v => v && String(v).toLowerCase().indexOf(s) >= 0)
    || (digits.length >= 4 && String(m.phone || '').replace(/\D/g, '').indexOf(digits) >= 0);
}
