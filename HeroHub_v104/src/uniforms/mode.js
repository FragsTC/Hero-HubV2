// Which Uniforms page this device shows. The React page is the default; one switch per device brings back the previous
// page (js/uniforms.js, js/uniforms-admin.js, js/uniforms-admin-ops.js) for one release: add ?uniforms=old to the
// address (?uniforms=new turns the React page back on), or call hqShell.uniforms.set('old' | 'new').
//
// Imported by src/main.jsx, which runs before the legacy scripts, so html.hq-runiforms is set before those files load.
// While it is set, they draw nothing and only keep the data, the cart and the saves.
const KEY = 'hq-uniforms';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('uniforms');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-runiforms', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
