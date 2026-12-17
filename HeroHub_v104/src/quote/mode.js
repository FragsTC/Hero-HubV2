// Which Residential Quote page this device shows. The React page is the default; one switch per device brings back the previous
// page (js/page-quote.js) for one release: add ?pricing=old to the address (?pricing=new turns the React page back on), or call
// hqShell.quote.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-rquote is set before js/page-quote.js loads.
// While it is set, js/page-quote.js draws nothing and only keeps the data and the saves (window.hqQuote).
const KEY = 'hq-pricing';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('pricing');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rquote', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
