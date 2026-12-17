// Which Bids page this device shows. The React page is the default; one switch per device brings back the previous
// page (js/bids.js) for one release: add ?bids=old to the address (?bids=new turns the React page back on), or call
// hqShell.bids.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-rbids is set before js/bids.js loads.
// While it is set, js/bids.js draws nothing and only keeps the data and the saves (window.hqBids).
const KEY = 'hq-bids';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('bids');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rbids', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
