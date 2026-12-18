// Started by src/main.jsx once the shell is up. The page loads as its own file; if it cannot load, the previous page
// (js/uniforms.js and the two admin files) draws after all.
import { reactOn, mode, setMode } from './mode.js';

export function fallBack(e) {
  if (e) console.warn('Hero HQ: the new Uniforms page did not load; the previous page is showing', e);
  document.documentElement.classList.remove('hq-runiforms');
  try {
    window.hqUniformsUI = null;
    if (window.hqUniforms && window.hqUniforms.render) window.hqUniforms.render();
    if (window.hqUniformAdmin && window.hqUniformAdmin.render) window.hqUniformAdmin.render();
  } catch (x) { /* it draws the next time the screen opens */ }
}
export function startUniforms(shell) {
  shell.uniforms = { on: reactOn, mode, set: setMode };
  if (!reactOn()) return;
  import('./index.jsx').then(t => { if (!t.mountUniforms()) throw new Error('no #uniforms screen'); }).catch(fallBack);
}
