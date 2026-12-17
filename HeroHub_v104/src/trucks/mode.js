// Which Trucks page this device shows. The React page is the default; one switch per device brings back the previous
// page (js/field-inspect.js and friends) for one release: add ?trucks=old to the address (?trucks=new turns the React
// page back on), or call hqShell.trucks.set('old' | 'new').
//
// This file is imported by src/main.jsx, which runs before the deferred legacy scripts, so html.hq-rtrucks is set by
// the time js/field-inspect.js starts. While it is set, field-inspect.js draws nothing; the React page owns #truckinspect.
const KEY = 'hq-trucks';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('trucks');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rtrucks', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
