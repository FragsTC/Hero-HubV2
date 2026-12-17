// Which sign-in screen this device shows, and drawing the React one. Imported by src/main.jsx, so it runs before the
// deferred legacy scripts.
//
// The React screen is the default. One switch per device brings back the previous one (the markup in index.html's
// #login) for one release: add ?login=old to the address (?login=new turns the React screen back on), or call
// hqShell.login.set('old' | 'new'). If the React screen fails to load, the previous one shows instead.
//
// js/auth.js stays the source of truth for signing in, the session and password resets; this only draws the screen
// and calls window.hqAuth / window.hqPasskey. login.css hides the legacy form unless html has .hq-login-old, and it
// is part of the main stylesheet, so the old form never flashes first. index.html's first script sets .hq-login-old
// early for the switch, and as a backstop if this screen hasn't drawn after a few seconds.
import { mountLogin } from './index.jsx';
import './login.css';

const KEY = 'hq-login';

export function mode() {
  try {
    const q = new URLSearchParams(location.search).get('login');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}
export function reactOn() { return mode() === 'new'; }
export function setMode(m) {
  try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
  location.reload();
}

function fallBack(e) {
  console.warn('Hero HQ: the new sign-in screen did not load; the previous one is showing', e);
  try { document.documentElement.classList.add('hq-login-old'); } catch (x) { /* nothing to show */ }
}

// The whole page has been read by the time a module runs, so #login is there: draw now, before the legacy scripts,
// so the sign-in screen is up as early as the old one was.
let mounted = false;
function draw() {
  if (mounted) return;
  try {
    const on = reactOn();
    document.documentElement.classList.toggle('hq-login-old', !on);
    if (!on) return;
    if (!mountLogin()) throw new Error('no #login screen');
    mounted = true;
  } catch (e) { fallBack(e); }
}
try { draw(); } catch (e) { /* no DOM: nothing to draw */ }

export function startLogin(shell) {
  shell.login = { on: reactOn, mode, set: setMode, mounted: () => mounted };
  draw();
}
