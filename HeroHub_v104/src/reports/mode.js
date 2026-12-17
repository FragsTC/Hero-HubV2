// Which Field Reports page this device shows. The React page is the default; one switch per device brings back the
// previous page (js/reports.js) for one release: add ?reports=old to the address (?reports=new turns the React page
// back on), or call hqShell.reports.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-rreports is set before js/reports.js
// loads. While it is set, js/reports.js draws nothing and only keeps the data and the saves (window.hqReports).
const KEY = 'hq-reports';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('reports');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rreports', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
