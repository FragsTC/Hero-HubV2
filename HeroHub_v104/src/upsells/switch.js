// Whether this device uses the React Upsells page, and loading it. Kept tiny and loaded with the shell, so the legacy
// page (js/upsells.js) knows straight away that it must not draw; the page itself loads as its own file.
//
// One switch per device turns it off: add ?upsells=old to the address (?upsells=new turns it back on), or
// window.hqUpsells.set('old'). If the React page fails to load, the legacy page draws instead.
import { emit } from '../lib/events.js';

const KEY = 'hq-upsells';
export const FALLBACK = 'hq:upsells-fallback';   // js/upsells.js listens: the React page is off, draw the legacy one

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('upsells');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}

export function startUpsells() {
  let on = mode() === 'new', failed = false;
  const api = window.hqUpsells = {
    on: () => on && !failed,
    mode,
    // Switches this device and reloads, so exactly one of the two pages is ever wired up.
    set(m) { try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ } location.reload(); }
  };
  if (!on) return api;
  import('./index.jsx').then(page => page.mountUpsells())
    .catch(e => { failed = true; console.warn('Hero HQ: the new Upsells page did not load; showing the previous one', e); emit(FALLBACK); });
  return api;
}
