// Which Pressure washer hours page this device shows. The React page is the default; one switch per device brings back
// the previous page (js/app.js pwRender and its dialog) for one release: add ?pwlog=old to the address (?pwlog=new turns
// the React page back on), or call hqShell.pwlog.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-rpwlog is set before js/app.js runs.
// While it is set, js/app.js draws nothing on #pwlog and only keeps the data and the save (window.hqPw).
const KEY = 'hq-pwlog';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('pwlog');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rpwlog', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
