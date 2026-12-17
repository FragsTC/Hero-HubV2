// Which My Day page this device shows. The React page is the default; one switch per device brings back the previous
// page (js/fieldops.js drawing) for one release: add ?myday=old to the address (?myday=new turns the React page back
// on), or call hqShell.myday.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the deferred legacy scripts, so html.hq-rmyday is set by the time
// js/fieldops.js starts. While it is set, fieldops.js draws nothing; it only keeps the data and the saves (window.foApi).
const KEY = 'hq-myday';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('myday');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rmyday', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
