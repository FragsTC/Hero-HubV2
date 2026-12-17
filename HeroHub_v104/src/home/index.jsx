// Puts the React Home inside the Home screen (#home > #employee-dashboard). It is not a routed page, so
// goTo('home'), the menu, the dock, screen restore and every deep link behave exactly as before.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { Home } from './Home.jsx';
import './home.css';

const PHONE = '(max-width: 1023px)';
let root = null;

// Phones and the Duo: Home has its own header, so the top bar steps aside while Home is the open screen
// (see home.css). body.rh-phone = signed in on a phone-sized screen; body.rh-at-home = Home is showing.
function frame() {
  const b = document.body, home = document.getElementById('home');
  let phone = false;
  try { phone = window.matchMedia(PHONE).matches; } catch (e) { /* no media queries: desktop frame */ }
  b.classList.toggle('rh-phone', phone && !!window.authUser && b.classList.contains('hub-authenticated'));
  b.classList.toggle('rh-at-home', !!(home && getComputedStyle(home).display !== 'none'));
}
function watchFrame() {
  const home = document.getElementById('home');
  let queued = false;
  const soon = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; frame(); }); };
  if (home) new MutationObserver(soon).observe(home, { attributes: true, attributeFilter: ['class', 'style'] });
  new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  try { window.matchMedia(PHONE).addEventListener('change', soon); } catch (e) { /* older Safari: the observers cover it */ }
  frame();
}

export function mountHome() {
  // One release let a device switch back to the previous Home (?home=old). That Home is gone; clear the old switch.
  try { localStorage.removeItem('hq-home'); } catch (e) { /* nothing saved */ }
  if (root) return;
  const host = document.getElementById('employee-dashboard'); if (!host) return;
  const el = document.createElement('div'); el.id = 'hq-home-root';
  host.insertBefore(el, host.firstChild);
  root = createRoot(el);
  root.render(<AuthProvider><Home /></AuthProvider>);
  watchFrame();
}
