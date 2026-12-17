// What the Quick button shows and where it sits, for the person signed in.
// Saved in their own settings row (src/lib/prefs.js, key "quick"), so it follows them from phone to desktop:
//   { pages: ['boards', ...] (up to 5), side: 'left' | 'right', y: 0..1 (how far down its lane), hidden: bool }
import { prefs } from '../lib/prefs.js';

export const KEY = 'quick';
export const MAX = 5;
export const DEFAULT_PAGES = ['boards', 'calendar', 'upsells', 'timeoff', 'truckinspect'];
export const DEFAULTS = { pages: DEFAULT_PAGES, side: 'right', y: 0.82, hidden: false };

export function read(v) {
  const o = v && typeof v === 'object' ? v : {};
  return {
    pages: Array.isArray(o.pages) ? o.pages.filter(x => typeof x === 'string').slice(0, MAX) : DEFAULT_PAGES,
    side: o.side === 'left' ? 'left' : 'right',
    y: typeof o.y === 'number' && o.y >= 0 && o.y <= 1 ? o.y : DEFAULTS.y,
    hidden: !!o.hidden
  };
}
// Saves only the parts given; the rest of the row is left as it is.
export function save(patch) {
  const next = { ...read(prefs.peek(KEY)), ...patch };
  return prefs.set(KEY, next);
}

function nav() { return window.hqNav || null; }
// Every page this person may open, as the menu lists them: [{ id, label, icon, group }].
export function allPages() { const n = nav(); try { return n && n.pages ? n.pages() : []; } catch (e) { return []; } }
export function canSee(id) { const n = nav(); return n && n.canSee ? !!n.canSee(id) : false; }
export function current() { const n = nav(); try { return n && n.current ? n.current() : ''; } catch (e) { return ''; } }
export function go(id) {
  const n = nav();
  if (n && n.go) n.go(id); else if (typeof window.goTo === 'function') window.goTo(id);
}
// The open page's main action: the same one its phone "+" button runs (js/m3.js hhFab), or null.
export function pageAction() {
  try { return typeof window.hhFabCurrent === 'function' ? window.hhFabCurrent() : null; } catch (e) { return null; }
}
