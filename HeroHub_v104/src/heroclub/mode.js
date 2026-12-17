// Which Hero Club page this device shows. The React page is the default; one switch per device brings back the previous
// page (the Hero Club code in js/app.js and js/hc-quotes.js) for one release: add ?heroclub=old to the address (?heroclub=new turns the React page back on), or call
// hqShell.heroclub.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-rheroclub is set before js/app.js runs.
// While it is set, that code keeps the plans, the picks and the saves and draws only into its hidden page (window.hqHeroClub, window.hqHcQuotes).
const KEY = 'hq-heroclub';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('heroclub');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rheroclub', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
