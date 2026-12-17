// Which Commercial & Drone Quote page this device shows. The React page is the default; one switch per device brings
// back the previous page (js/calc.js draws its own cover and buttons) for one release: add ?calc=old to the address
// (?calc=new turns the React page back on), or call hqShell.calc.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-rcalc is set before js/calc.js loads.
// The calculator itself is its own app in an iframe (its prices are worked out there); this switch only changes the
// Hero HQ parts around it.
const KEY = 'hq-calc';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('calc');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rcalc', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
