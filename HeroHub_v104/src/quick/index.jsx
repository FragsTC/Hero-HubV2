// The Quick button (QuickButton.jsx) and its Settings card (QuickSettings.jsx).
// The button draws once, on its own root on document.body. The Settings card draws into one element that this file
// keeps: js/settings.js redraws its page with innerHTML, so it calls window.hqQuick.placeSettings(root) after each
// redraw to put that same element back, and the React card inside it carries on untouched.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { QuickButton } from './QuickButton.jsx';
import { QuickSettings } from './QuickSettings.jsx';
import './quick.css';

let host = null, tries = 0, started = false;

function settingsHost() {
  if (host) return host;
  host = document.createElement('div'); host.id = 'hq-quick-settings';
  // Not strict: the reorder list (motion's Reorder) uses its own motion components.
  createRoot(host).render(
    <AuthProvider><LazyMotion features={domMax}><MotionConfig reducedMotion="user"><QuickSettings /></MotionConfig></LazyMotion></AuthProvider>
  );
  return host;
}
// Puts the card in the Settings page: the first column on laptops, after Appearance on phones.
function placeSettings(root) {
  // The React Settings page (src/settings) draws this card itself from its section list.
  if (!root || document.documentElement.classList.contains('hq-rsettings')) return;
  const col = root.querySelector('.st-grid .st-col') || root.querySelector('.st-list');
  if (!col) return;
  const el = settingsHost();
  const after = col.querySelector('#st-look');
  if (after && after.nextSibling !== el) after.after(el);
  else if (!after && el.parentNode !== col) col.appendChild(el);
}

// ?quick=off (or ?quick=on) per device: off brings back the old + button instead of the Quick button.
function quickOff() {
  try {
    const v = new URLSearchParams(location.search).get('quick');
    if (v === 'off' || v === 'on') localStorage.setItem('hq-quick', v);
    return localStorage.getItem('hq-quick') === 'off';
  } catch (e) { return false; }
}

function mount() {
  if (started) return;
  if (quickOff()) return;
  if (!window.hqNav) { if (tries++ < 80) setTimeout(mount, 250); return; }
  started = true;
  const el = document.createElement('div'); el.id = 'hq-quick-root';
  document.body.appendChild(el);
  createRoot(el).render(
    <AuthProvider>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user"><QuickButton /></MotionConfig>
      </LazyMotion>
    </AuthProvider>
  );
  const s = document.getElementById('hq-settings');
  if (s && s.childElementCount) placeSettings(s);
}

export function startQuick() {
  window.hqQuick = { placeSettings };
  mount();
  return { placeSettings };
}
