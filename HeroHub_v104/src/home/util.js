// Small formatting helpers for the React Home.
export function ymd(d) {
  const x = d || new Date();
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}
export function addDays(n, from) { const d = from ? new Date(from) : new Date(); d.setDate(d.getDate() + n); return d; }
export function fromYmd(s) { return new Date(String(s).slice(0, 10) + 'T12:00:00'); }
export function money(n, cents) {
  return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}
export function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
export function dayPart() { const h = new Date().getHours(); return h < 12 ? 'this morning' : h < 17 ? 'this afternoon' : 'this evening'; }
export function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
export function firstName(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
export function initials(n) { return String(n || '').trim().split(/\s+/).map(p => p.charAt(0)).join('').slice(0, 2).toUpperCase() || '?'; }
export function daysBetween(a, b) { return Math.round((fromYmd(b) - fromYmd(a)) / 86400000); }
// "Today", "Tomorrow", "Fri", "Dec 22"
export function dueWord(d) {
  if (!d) return '';
  const t = ymd();
  if (d < t) return 'Overdue';
  if (d === t) return 'Today';
  if (d === ymd(addDays(1))) return 'Tomorrow';
  const x = fromYmd(d);
  if (d <= ymd(addDays(6))) return x.toLocaleDateString('en-US', { weekday: 'short' });
  return x.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
export function shortDate(d) { return d ? fromYmd(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''; }
// "7:30 AM" from "07:30"
export function clock(hm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hm || '')); if (!m) return '';
  const h = Number(m[1]); return ((h + 11) % 12 + 1) + ':' + m[2] + (h < 12 ? ' AM' : ' PM');
}
export function errText(e) { return (e && (e.message || e.error_description)) || 'Check your signal and try again.'; }
