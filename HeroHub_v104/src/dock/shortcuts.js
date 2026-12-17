// One small keydown listener on the document: W / C / U / T / K open Workspace, Calendar, Upsells, Time Off, Trucks.
// It stays out of the way of typing (inputs, text areas, selects, anything contentEditable), of every key combination
// (Ctrl / Cmd / Alt, so copy and paste are untouched), of held-down repeats, and of open dialogs and sheets.
import { DOCK_PAGES, go } from './items.jsx';

const KEYS = Object.fromEntries(DOCK_PAGES.map(p => [p.key.toLowerCase(), p.screen]));

function typing(t) {
  if (!t || t.nodeType !== 1) return false;
  const tag = t.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
}
// A dialog or sheet is open: the keys belong to it, not to page switching.
// Many legacy dialogs stay in the page while closed, so only one that is actually showing counts.
function shown(el) {
  if (!el.getClientRects().length) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.opacity !== '0';
}
function modalOpen() {
  return [...document.querySelectorAll('[aria-modal="true"], [role="dialog"], .hq-dlg-scrim, dialog[open]')].some(shown);
}

export function onKey(e) {
  if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const screen = KEYS[String(e.key || '').toLowerCase()];
  if (!screen || typing(e.target) || typing(document.activeElement) || modalOpen()) return;
  if (go(screen)) e.preventDefault();
}

let on = false;
export function installShortcuts() { if (!on) { document.addEventListener('keydown', onKey); on = true; } }
export function removeShortcuts() { if (on) { document.removeEventListener('keydown', onKey); on = false; } }
