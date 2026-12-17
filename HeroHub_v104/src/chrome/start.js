// Started by src/main.jsx once the shell is up. Importing this file imports mode.js, which runs before the deferred
// legacy scripts. The chrome itself loads as its own file; if it cannot load, the legacy files draw it after all.
import { reactOn, mode, setMode, giveBack } from './mode.js';

export function startChrome(shell) {
  shell.chrome = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(c => { c.mountChrome(); })
    .catch(e => { console.warn('Hero HQ: the new app chrome did not load; the previous one is showing', e); giveBack(); });
}
