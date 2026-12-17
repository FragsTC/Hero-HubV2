// Which Forms page this device shows. The React page is the default; one switch per device brings back the
// previous page (js/forms.js) for one release: add ?forms=old to the address (?forms=new turns the React page back
// on), or call hqShell.forms.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-rforms is set before js/forms.js loads.
// While it is set (and the React page has mounted), js/forms.js draws nothing and only keeps the data and the saves
// (window.hqForms).
const KEY = 'hq-forms';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('forms');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rforms', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
