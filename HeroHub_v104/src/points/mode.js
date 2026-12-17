// Which Leaderboard and Points pages this device shows. The React pages are the default; one switch per device brings
// back the previous pages (js/page-leaderboard.js, js/page-points.js and the Tech of the Month card in
// js/tech-month.js): add ?points=old to the address (?points=new turns the React pages back on), or call
// hqShell.points.set('old' | 'new').
//
// This file is imported by src/main.jsx, which runs before the deferred legacy scripts, so html.hq-rpoints is set by
// the time they start. While it is set, the legacy pages draw nothing (window.hqPointsReact() is true) and every call
// they make to lbRender() becomes the hq:points-changed event, which the React pages read again on.
const KEY = 'hq-points';
export const CLS = 'hq-rpoints';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('points');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  // The two versions hold their own listeners; a reload is the clean way to swap them.
  location.reload();
}

try {
  document.documentElement.classList.toggle(CLS, reactOn());
  // The legacy files ask this before they draw.
  window.hqPointsReact = () => document.documentElement.classList.contains(CLS);
} catch (e) { /* no DOM: nothing to mark */ }
