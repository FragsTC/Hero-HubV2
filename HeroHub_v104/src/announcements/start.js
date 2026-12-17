// Which Announcements page this device shows, and loading the React one. Imported by src/main.jsx, so it runs before
// the deferred legacy scripts and html.hq-rann is set before anything draws.
//
// The React page is the default. One switch per device brings back the previous page (js/page-announcements.js) for
// one release: add ?announce=old to the address (?announce=new turns the React page back on), or call
// hqShell.announcements.set('old' | 'new'). If the React page fails to load, the previous page shows instead.
const KEY = 'hq-announce';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('announce');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  // Both pages hook the same legacy functions; a reload is the clean way to swap them.
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rann', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }

export function startAnnouncements(shell) {
  shell.announcements = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(a => { if (!a.mountAnnouncements()) throw new Error('no #announcements screen'); })
    .catch(e => {
      console.warn('Hero HQ: the new Announcements page did not load; the previous page is showing', e);
      document.documentElement.classList.remove('hq-rann');
      try { if (typeof window.annRender === 'function') window.annRender(); } catch (x) { /* it draws on its next update */ }
    });
}
