// Which Boards page this device shows. The React page (src/boards) is the default; one switch per device brings back
// the previous page for one release: add ?boards=old to the address (?boards=new turns the React page back on), or call
// hqShell.boards.set('old' | 'new').
//
// This file is imported by src/main.jsx, which runs before the deferred legacy scripts, so html.hq-rboards is set by
// the time js/workspace.js, js/boards.js, js/boards-item.js and js/boards-admin.js start. While it is set they still
// load the data and do every save, but draw nothing; the React page owns the screen, the item panel and every dialog.
const KEY = 'hq-boards';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('boards');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

try { document.documentElement.classList.toggle('hq-rboards', reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
