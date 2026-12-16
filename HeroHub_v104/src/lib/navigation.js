// Moving between screens while some are legacy and some are React.
//
// Legacy screens are shown by window.goTo('<id>') (js/app.js, wrapped by a dozen other files). That keeps working
// untouched. When a screen has a React page (src/shell/router.jsx SCREENS), goTo('<id>') must open that instead:
// installGoToBridge() puts one more wrapper around goTo that sends those ids to the router and passes every other
// id straight through. With no React pages (Step 1) the bridge is not installed at all.
import { canOpen, getUser } from './auth-store.js';
import { clearHash } from './deep-links.js';
import { getRouter, isReactScreen, currentReactScreen } from '../shell/router.jsx';

const ROOT_ID = 'hq-react-root';
let installed = false;

function root() { return document.getElementById(ROOT_ID); }
function hideLegacyScreens() {
  document.querySelectorAll('.screen').forEach(s => { s.classList.remove('active'); s.style.display = 'none'; });
}
function showReact(on) { const r = root(); if (r) r.hidden = !on; document.documentElement.classList.toggle('hq-react-screen', !!on); }

// Opens a screen by its legacy id, whichever side it lives on. React code calls this instead of window.goTo.
export function openScreen(id) {
  if (isReactScreen(id)) return openReact(id);
  leaveReact();
  if (typeof window.goTo === 'function') return window.goTo(id);
}
function openReact(id) {
  if (!canOpen(getUser(), id)) return;   // the same tile check goTo makes
  hideLegacyScreens();
  showReact(true);
  window.scrollTo(0, 0);
  return getRouter().navigate('/' + id);
}
// Back to legacy: the address loses its "#/..." so a refresh and the legacy deep links behave as they always did.
export function leaveReact() {
  if (!currentReactScreen()) { showReact(false); return; }
  showReact(false);
  Promise.resolve(getRouter().navigate('/', { replace: true })).then(clearHash, clearHash);
}

export function installGoToBridge() {
  if (installed || typeof window.goTo !== 'function') return installed;
  const prior = window.goTo;
  const bridged = function (id) {
    if (isReactScreen(id)) return openReact(id);
    leaveReact();
    return prior.apply(this, arguments);
  };
  // Other wrappers mark the function they installed (goTo.__hqBoards, goTo.__ml ...) and check for the mark later.
  for (const k in prior) if (Object.prototype.hasOwnProperty.call(prior, k)) bridged[k] = prior[k];
  bridged.__hqShell = true;
  window.goTo = bridged;
  installed = true;
  return true;
}
export function goToBridgeInstalled() { return installed; }
