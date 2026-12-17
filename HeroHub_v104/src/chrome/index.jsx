// The React app chrome: one root for the top bar, the phone tab bar and + button, search, the bell's list, the
// snackbar, sheets and small menus. It takes over the window.* calls every page already uses (hhSnack, hhSheet,
// hhToolbar, hqMenu) so no caller changes, and tells js/layout.js, js/m3.js and js/notify.js where to send the rest
// (window.hqChrome). Routing is untouched: every button here calls window.goTo / hqNav.go / hqTabs.go as before.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { takeOver } from './store.js';
import { Toasts, snack } from './Toasts.jsx';
import { Sheets, openSheet } from './Sheets.jsx';
import { ActionMenu, Toolbar, openMenu, setToolbar } from './Menus.jsx';
import { TabBar, toggleDial, closeDial } from './TabBar.jsx';
import { TopBar, account } from './TopBar.jsx';
import { Palette, palette } from './Palette.jsx';
import { Notify, notify } from './Notify.jsx';
import '../checks/checks.css';
import './chrome.css';

function Chrome() {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <TopBar />
        <TabBar />
        <Palette />
        <Notify />
        <ActionMenu />
        <Toolbar />
        <Sheets />
        <Toasts />
      </MotionConfig>
    </LazyMotion>
  );
}

// Each takeover falls back to the legacy function if drawing fails.
function guarded(name, draw) {
  takeOver(name, legacy => function () {
    try { return draw.apply(this, arguments); }
    catch (e) { console.warn('Hero HQ: ' + name + ' could not draw; using the previous one', e); if (typeof legacy === 'function') return legacy.apply(this, arguments); return undefined; }
  });
}

let mounted = false;
export function mountChrome() {
  if (mounted) return true;
  window.hqChrome = { account, palette, notify, dial: { toggle: toggleDial, close: closeDial } };
  const el = document.createElement('div'); el.id = 'hq-chrome-root';
  document.body.appendChild(el);
  createRoot(el).render(<Chrome />);
  mounted = true;
  guarded('hhSnack', snack);
  guarded('hhSheet', openSheet);
  guarded('hhToolbar', setToolbar);
  guarded('hqMenu', openMenu);
  // The legacy files drew their own versions before this loaded: tell them to look again.
  try { if (window.hhLayoutTick) window.hhLayoutTick(); if (window.hhM3Apply) window.hhM3Apply(); } catch (e) { /* they repaint on their timers */ }
  return true;
}
