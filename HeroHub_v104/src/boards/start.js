// Started by src/main.jsx once the shell is up. Importing this file also imports mode.js, which runs before the
// deferred legacy scripts and tells the Boards files to stand aside while the React page is on. The page loads as its
// own file; if it cannot load, the legacy page draws after all.
import { reactOn, mode, setMode } from './mode.js';

export function startBoards(shell) {
  shell.boards = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(b => { if (!b.mountBoards()) throw new Error('no #boards screen'); })
    .catch(e => {
      console.warn('Hero HQ: the new Boards page did not load; the previous page is showing', e);
      fallBack();
    });
}
// Hands the screen back to the legacy drawing: the legacy files draw again on their next render.
export function fallBack() {
  document.documentElement.classList.remove('hq-rboards');
  try {
    window.hqBoardsUI = null;
    const host = document.getElementById('hq-boards-root'); if (host) host.hidden = true;
    if (window.hqWs && window.hqWs.repaint) window.hqWs.repaint();
    if (window.hqBoards && window.hqBoards.render) window.hqBoards.render();
  } catch (e) { /* it draws on the next open */ }
}
