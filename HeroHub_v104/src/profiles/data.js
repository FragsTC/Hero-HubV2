// What the Team Directory reads: js/app.js keeps the profiles (window.hqProfiles), js/team-admin.js the logins and
// access (window.hqTeamData). Nothing is copied here; the page reads them again on 'hq:profiles-changed'.
export const P = () => window.hqProfiles || null;
export const T = () => window.hqTeamData || null;
export const me = () => window.authUser || {};

export const TITLES = ['Field Tech', 'Crew Lead', 'Sales', 'Office', 'Manager', 'Owner', 'Team Member'];
export const SKILLS = ['Window cleaning', 'Pressure washing', 'Gutter cleaning', 'Gutter guards', 'Drone pilot', 'Sales'];
export const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];
export const RELS = ['Spouse', 'Partner', 'Parent', 'Child', 'Sibling', 'Relative', 'Friend', 'Roommate', 'Other'];
// Tag tone -> legend dot (same as the previous page's card).
export const DOT = { 'Field Tech': 'is-g', 'Sales': 'is-y', 'Manager': 'is-b', 'Office': 'is-p', 'Admin': 'is-n', 'Team': 'is-m' };
export const FILTERS = [['all', 'All'], ['field', 'Field'], ['mgr', 'Managers'], ['admin', 'Admins'], ['never', 'Hasn’t signed in'], ['off', 'Access off']];

export function ini(n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?'; }
export function isMine(x) {
  const u = me(); if (!u.uid || !x) return false;
  return x.id === 'login-' + u.uid || x.staffId === u.uid || x.userId === u.uid;
}
export function legendWord(r, n) {
  if (r === 'Field Tech') return n === 1 ? 'field tech' : 'field techs';
  if (r === 'Manager') return n === 1 ? 'manager' : 'managers';
  if (r === 'Admin') return n === 1 ? 'admin' : 'admins';
  if (r === 'Sales') return 'in sales';
  if (r === 'Office') return 'in the office';
  return r.toLowerCase();
}
export function matches(x, q) {
  if (!q) return true;
  return [x.name, x.role, x.location, x.phone, x.email, x.notes, x.truck].join(' ').toLowerCase().indexOf(q) > -1;
}
export function errText(e) { return (e && e.message) || 'Something went wrong. Try again.'; }
export function snack(msg, kind) { if (window.hhSnack) window.hhSnack(msg, { kind: kind || 'ok' }); }
