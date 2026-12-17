// Which Checks page this device shows. The React page is the default; one switch per device brings back the previous
// page (js/checks.js) for one release: add ?checks=old to the address (?checks=new turns the React page back on), or
// call hqShell.checks.set('old' | 'new').
//
// This file is imported by src/main.jsx, which runs before the deferred legacy scripts, so html.hq-rchecks is set by
// the time js/checks.js starts. While it is set, js/checks.js loads nothing and draws nothing; the React page owns
// #checks.
const KEY = 'hq-checks';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('checks');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  // The two pages hold their own data and listeners; a reload is the clean way to swap them.
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rchecks', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
