// Started by src/main.jsx once the shell is up. Importing this file also imports mode.js, which runs before the
// deferred legacy scripts and tells them to stand aside while the React pages are on. The pages load as their own
// file; if that file cannot load, the class comes off and the legacy pages draw on their next open.
import { reactOn, mode, setMode, CLS } from './mode.js';

export function startPoints(shell) {
  shell.points = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(p => { if (!p.mountPoints()) throw new Error('no #leaderboard or #points screen'); })
    .catch(e => {
      console.warn('Hero HQ: the new Leaderboard and Points pages did not load; the previous pages are showing', e);
      document.documentElement.classList.remove(CLS);
      try {
        const lb = document.getElementById('leaderboard'), pp = document.getElementById('points');
        if (lb && lb.classList.contains('active') && typeof window.lbRender === 'function') window.lbRender();
        if (pp && pp.classList.contains('active') && window.hqPointsGuide) window.hqPointsGuide.render();
      } catch (x) { /* they draw on their next open */ }
    });
}
