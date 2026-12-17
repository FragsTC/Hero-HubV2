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
export function acked(a, me) { return !!(a && a.acks && a.acks[userKey(me)]); }
export function needsMe(a, me, now = Date.now()) { return !!(a && a.requireAck && !acked(a, me) && !isExpired(a, now)); }
export function isNew(a, lastSeen) { return (a.ts || 0) > (lastSeen || 0); }

// Who has seen a post, leaving out whoever posted it (they obviously have).
export function seenOf(a, expected) {
  const poster = String(a.author || a.createdBy || '').toLowerCase(), not = n => String(n).toLowerCase() !== poster;
  const names = map => Object.keys(map || {}).map(k => (map[k] && map[k].name) || k).filter(not);
  const exp = (expected || []).filter(not), read = names(a.reads), ack = names(a.acks);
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
  return p;
}
export function blankForm() { return { title: '', body: '', priority: 'normal', pinned: false, requireAck: false, expires: '' }; }
export function formOf(a) {
  return { title: a.title || '', body: a.body || '', priority: a.priority || 'normal', pinned: !!a.pinned, requireAck: !!a.requireAck, expires: a.expiresTs ? ymd(a.expiresTs) : '' };
}
export function isLong(body) { const b = String(body || ''); return b.length > 280 || b.split('\n').length > 5; }
