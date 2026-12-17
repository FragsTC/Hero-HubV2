// Which Equipment page this device shows. The React page is the default; one switch per device brings back the
// previous page (js/field-tools.js, js/asset-simple.js and friends) for one release: add ?assets=old to the address
// (?assets=new turns the React page back on), or call hqShell.assets.set('old' | 'new').
//
// This file is imported by src/main.jsx, which runs before the deferred legacy scripts, so html.hq-rassets is set by
// the time they start. While it is set, the legacy files keep the data and the saves and draw nothing on #assets.
const KEY = 'hq-assets';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('assets');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rassets', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
