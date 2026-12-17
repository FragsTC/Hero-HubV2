// Which app chrome this device shows: the top bar, the phone tab bar and + button, search (Ctrl K), the bell's list,
// the snackbar, sheets and small menus. React (src/chrome) is the default; one switch per device brings back the
// previous drawing (js/layout.js, js/m3.js, js/notify.js, js/hq-ui.js) for one release: add ?chrome=old to the address
// (?chrome=new turns React back on), or call hqShell.chrome.set('old' | 'new').
//
// This file is imported by src/main.jsx, which runs before the deferred legacy scripts, so window.hqChromeReact and
// html.hq-rchrome are set by the time they start. While they are set, the legacy files keep their data and rules and
// draw none of these parts. The foldable iPhone's side dock is the one exception: js/m3.js still draws it.
const KEY = 'hq-chrome';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('chrome');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}
// The React chrome could not load: hand everything back to the legacy files (they redraw within a second).
export function giveBack() {
  try { window.hqChromeReact = false; document.documentElement.classList.remove('hq-rchrome'); } catch (e) { /* nothing to undo */ }
  try { if (window.hhLayoutTick) window.hhLayoutTick(); if (window.hhM3Apply) window.hhM3Apply(); } catch (e) { /* they repaint on their own timers */ }
}

try {
  const on = reactOn();
  window.hqChromeReact = on;
  document.documentElement.classList.toggle('hq-rchrome', on);
} catch (e) { /* no DOM: nothing to mark */ }
