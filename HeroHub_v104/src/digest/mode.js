// Which Weekly summary page this device shows. The React page is the default; one switch per device brings back the
// previous page (js/digest.js) for one release: add ?digest=old to the address (?digest=new turns the React page back
// on), or call hqShell.digest.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-rdigest is set before js/digest.js loads.
// While it is set (and the React page has mounted), js/digest.js draws nothing and only keeps the data and the saves
// (window.hqDigest).
const KEY = 'hq-digest';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('digest');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rdigest', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
