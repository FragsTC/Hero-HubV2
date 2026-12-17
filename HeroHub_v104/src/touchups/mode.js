// Which Touch-Ups pages this device shows: the Touch-Ups hub (#touchups) and the Touch-Up Quote (#touchup). The React
// pages are the default; one switch per device brings back the previous pages for one release: add ?touchups=old to the
// address (?touchups=new turns the React pages back on), or call hqShell.touchups.set('old' | 'new').
//
// This file is imported by src/main.jsx, which runs before the deferred legacy scripts, so html.hq-rtouchups is set by
// the time js/touchups.js starts. While it is set, js/touchups.js still loads the data and does the saves, but draws
// nothing; the React pages own both screens.
const KEY = 'hq-touchups';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('touchups');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rtouchups', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
