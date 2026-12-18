// Plain rules for the Announcements page: no React, no DOM, so tests can run them in Node.
// The posts themselves, who has read them, and every save stay in the legacy files (js/preload.js); this only works
// out what to show.

export const PRIORITY = { urgent: 'Urgent', important: 'Important', normal: 'Update' };

export function userKey(name) { return String(name || 'Team').replace(/[^A-Za-z0-9_-]/g, '_'); }
export function sameName(a, b) { return !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
export function initials(n) { return String(n || 'T').trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase(); }
export function isExpired(a, now = Date.now()) { return !!(a && a.expiresTs && a.expiresTs < now); }

// "just now", "5m ago", "3h ago", "Tue 4:05 PM" this week, else "Nov 30".
export function when(ts, now = Date.now()) {
  const d = new Date(ts || now), diff = (now - d) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  if (diff < 7 * 86400) return d.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
export function shortDate(ts) { return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
// yyyy-mm-dd in local time, for a date input.
export function ymd(ts) { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
// The end of that day, local time: a post set to hide after the 12th still shows all of the 12th.
export function endOfDay(v) { return v ? new Date(v + 'T23:59:59').getTime() : null; }

// Admins and managers see hidden (expired) posts too; everyone else sees only live ones. Pinned first, then newest.
export function visible(items, admin, now = Date.now()) {
  return (items || []).filter(a => a && (admin || !isExpired(a, now))).slice().sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
    return (b.ts || 0) - (a.ts || 0);
  });
}
// A post's version goes up when a manager edits it and asks everyone to confirm again; a confirmation only counts for
// the version it was given on (ack.v, missing = 1).
export function version(a) { return Math.max(1, +(a && a.version) || 1); }
export function ackOf(a, name) { const k = a && a.acks && a.acks[userKey(name)]; return k && (k.v || 1) >= version(a) ? k : null; }
export function acked(a, me) { return !!ackOf(a, me); }
// Whoever posted it doesn't confirm their own post.
export function isAuthor(a, me) { return !!a && (sameName(a.author, me) || sameName(a.createdBy, me)); }
export function needsMe(a, me, now = Date.now()) { return !!(a && a.requireAck && !isAuthor(a, me) && !acked(a, me) && !isExpired(a, now)); }
export function isNew(a, lastSeen) { return (a.ts || 0) > (lastSeen || 0); }

// Who has seen a post, leaving out whoever posted it (they obviously have).
export function seenOf(a, expected) {
  const poster = String(a.author || a.createdBy || '').toLowerCase(), not = n => String(n).toLowerCase() !== poster;
  const names = map => Object.keys(map || {}).map(k => (map[k] && map[k].name) || k).filter(not);
  const exp = (expected || []).filter(not), read = names(a.reads), ack = names(a.acks).filter(n => ackOf(a, n));
  return { expected: exp, read, ack, unread: exp.filter(n => read.indexOf(n) < 0), unacked: a.requireAck ? exp.filter(n => ack.indexOf(n) < 0) : [] };
}

// The filter switch: what each choice keeps, and how many it would show.
export function filters(list, me, admin, now = Date.now()) {
  const live = list.filter(a => !isExpired(a, now));
  const out = [
    { id: 'all', label: 'All', keep: a => admin ? true : !isExpired(a, now) },
    { id: 'confirm', label: 'To confirm', keep: a => needsMe(a, me, now) },
    { id: 'urgent', label: 'Urgent', keep: a => a.priority === 'urgent' && !isExpired(a, now) }
  ];
  if (admin && list.some(a => isExpired(a, now))) out.push({ id: 'hidden', label: 'Hidden', keep: a => isExpired(a, now) });
  return out.map(f => Object.assign(f, { n: f.id === 'all' ? live.length : list.filter(f.keep).length }));
}

// The line at the top: what needs you first, then what's new, then how many posts there are.
export function headline(list, me, lastSeen, now = Date.now()) {
  const confirm = list.filter(a => needsMe(a, me, now)).length;
  if (confirm) return confirm + (confirm === 1 ? ' post needs you to confirm you read it' : ' posts need you to confirm you read them');
  const fresh = list.filter(a => !isExpired(a, now) && isNew(a, lastSeen)).length;
  if (fresh) return fresh + ' new since you last looked';
  const live = list.filter(a => !isExpired(a, now)).length;
  return live ? 'You’re caught up' : '';
}

// Reactions in the Team Chat order, then any others; each with who and whether one is yours.
export function reactionList(a, set, isMe) {
  const by = (a && a.reactions) || {};
  const keys = (set || []).filter(e => (by[e] || []).length);
  Object.keys(by).forEach(e => { if (keys.indexOf(e) < 0 && (by[e] || []).length) keys.push(e); });
  return keys.map(em => ({ em, who: by[em], names: by[em].map(w => w.name), mine: by[em].some(isMe) }));
}

// What changed in an edit, so an untouched hide date keeps its exact time and nobody is notified about nothing.
export function editPatch(a, f) {
  const p = {};
  if (f.title.trim() !== (a.title || '')) p.title = f.title.trim();
  if (f.body.trim() !== String(a.body || '').trim()) p.body = f.body.trim();
  if ((f.priority || 'normal') !== (a.priority || 'normal')) p.priority = f.priority || 'normal';
  if (!!f.pinned !== !!a.pinned) p.pinned = !!f.pinned;
  if (!!f.requireAck !== !!a.requireAck) p.requireAck = !!f.requireAck;
  if ((f.expires || '') !== (a.expiresTs ? ymd(a.expiresTs) : '')) p.expiresTs = endOfDay(f.expires);
  // Ask everyone to confirm again: only for a post that asks for confirmations and only when the words changed.
  if (f.reconfirm && f.requireAck && (p.title != null || p.body != null)) p.reconfirm = true;
  return p;
}
export function blankForm() { return { title: '', body: '', priority: 'normal', pinned: false, requireAck: false, expires: '', reconfirm: false }; }
export function formOf(a) {
  return { title: a.title || '', body: a.body || '', priority: a.priority || 'normal', pinned: !!a.pinned, requireAck: !!a.requireAck, expires: a.expiresTs ? ymd(a.expiresTs) : '', reconfirm: false };
}
export function isLong(body) { const b = String(body || ''); return b.length > 280 || b.split('\n').length > 5; }

// The accountability rail for one post: everyone expected (active staff, not the poster), split three ways.
//   confirmed: confirmed this version, with when;   seen: opened it but hasn't confirmed (or, when the post doesn't ask
//   for a confirmation, everyone who has seen it);   pending: hasn't seen it / hasn't confirmed, with when they were
//   last nudged. staff is [{ name, role, title }] (names alone work too).
export function railOf(a, staff, me) {
  const poster = String((a && (a.author || a.createdBy)) || '').trim().toLowerCase();
  const people = (staff || []).map(p => (typeof p === 'string' ? { name: p } : p)).filter(p => p && p.name && String(p.name).trim().toLowerCase() !== poster);
  const at = (map, n) => { const r = map && map[userKey(n)]; return r && r.ts ? r.ts : null; };
  const out = { confirmed: [], seen: [], pending: [], ask: !!(a && a.requireAck), total: people.length };
  people.forEach(p => {
    const ack = a.requireAck ? ackOf(a, p.name) : null, seenTs = at(a.reads, p.name), nudged = at(a.nudges, p.name);
    const row = Object.assign({}, p, { initials: initials(p.name) });
    if (ack) out.confirmed.push(Object.assign(row, { ts: ack.ts }));
    else if (seenTs && a.requireAck) out.seen.push(Object.assign(row, { ts: seenTs, nudged }));
    else if (seenTs) out.seen.push(Object.assign(row, { ts: seenTs }));
    else out.pending.push(Object.assign(row, { nudged }));
  });
  const byTs = (x, y) => (x.ts || 0) - (y.ts || 0);
  out.confirmed.sort(byTs); out.seen.sort(byTs); out.pending.sort((x, y) => String(x.name).localeCompare(String(y.name)));
  // Who a nudge would reach: on a post that asks, everyone who hasn't confirmed; otherwise everyone who hasn't seen it.
  const notMe = p => !sameName(p.name, me);
  out.toNudge = (a.requireAck ? out.seen.concat(out.pending) : out.pending).filter(notMe).length;
  out.done = a.requireAck ? out.confirmed.length : out.seen.length;
  out.lastNudge = Object.keys(a.nudges || {}).reduce((m, k) => Math.max(m, (a.nudges[k] && a.nudges[k].ts) || 0), 0) || null;
  return out;
}
// "8:43 AM" today, "Tue 8:43 AM" this week, else "Dec 12, 8:43 AM". Exact times for the rail.
export function stamp(ts, now = Date.now()) {
  if (!ts) return '';
  const d = new Date(ts), t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  if (d >= today) return t;
  if (now - d < 6 * 86400e3) return d.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + t;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + t;
}
