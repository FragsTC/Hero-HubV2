// Which On-Time page this device shows. The React page is the default; one switch per device brings back the previous
// page (js/ontime.js) for one release: add ?ontime=old to the address (?ontime=new turns the React page back on), or
// call hqShell.ontime.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-rontime is set before js/ontime.js loads.
// While it is set, js/ontime.js draws nothing and only serves its data calls (window.hqOnTimeApi).
const KEY = 'hq-ontime';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('ontime');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rontime', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
