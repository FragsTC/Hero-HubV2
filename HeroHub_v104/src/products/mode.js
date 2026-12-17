// Which Products page this device shows. The React page is the default; one switch per device brings back the
// previous page (js/products.js) for one release: add ?products=old to the address (?products=new turns the React page back
// on), or call hqShell.products.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-rproducts is set before js/products.js loads.
// While it is set (and the React page has mounted), js/products.js draws nothing and only keeps the data and the saves
// (window.hqProducts).
const KEY = 'hq-products';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('products');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rproducts', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
