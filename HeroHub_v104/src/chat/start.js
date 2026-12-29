// Team Chat in React. Imported by src/main.jsx, so html.hq-rchat is set before the legacy scripts run and js/layout.js
// leaves the screen alone. ?chat=old brings the previous page back on this device; if this page cannot load or draw,
// the previous page shows instead.
import { pageMode } from '../lib/page-mode.js';

const page = pageMode('chat', 'hq-rchat');

export function startChat(shell) {
  shell.chat = { on: page.reactOn, mode: page.mode, set: page.setMode };
  if (!page.reactOn()) return;
  import('./index.jsx').then(c => { if (!c.mountChat()) throw new Error('no #teamchat screen'); })
    .catch(e => { console.warn('Hero HQ: the new Chat page did not load; the previous page is showing', e); oldPage(); });
}
export function oldPage() {
  window.hqChatUI = null;
  document.documentElement.classList.remove('hq-rchat');
  try { if (window.hhLayoutTick) window.hhLayoutTick(); if (window._tcSetCh) window._tcSetCh(window.tcCurrentChannel || 'general'); } catch (e) { /* it draws on its next update */ }
}
