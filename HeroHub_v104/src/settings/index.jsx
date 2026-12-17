// Puts the React Settings page inside the legacy screen (#settings > .tool-body > #hq-settings), where js/settings.js
// drew it. It is not a routed page: goTo('settings'), the menu, the account button and screen restore behave as
// before. js/settings.js keeps the data and the saves (window.hqSettings) and draws nothing while html.hq-rsettings is
// set. The page keeps the previous page's class names, so css/page-settings.css still styles it.
//
// Per-device fallback for one release: ?settings=old shows the previous page, ?settings=new turns this one back on.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { SettingsPage } from './SettingsPage.jsx';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import '../quick/quick.css';
import './settings.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { fallBack(e); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function mountSettings(shell) {
  if (root) return true;
  const host = document.getElementById('hq-settings');
  if (!host) return false;
  // The field styles (css/page-field.css) hang off .fd, which js/settings.js used to add when it drew.
  try { if (window.HQField) window.HQField.watch(host); else host.classList.add('fd'); } catch (e) { host.classList.add('fd'); }
  // Not strict: the Quick button's reorder list (motion's Reorder) uses its own motion components.
  root = createRoot(host);
  root.render(
    <AuthProvider>
      <Guard>
        <LazyMotion features={domMax}>
          <MotionConfig reducedMotion="user"><SettingsPage /></MotionConfig>
        </LazyMotion>
      </Guard>
    </AuthProvider>
  );
  if (shell && shell.settings) shell.settings.mounted = true;
  return true;
}
// Used by fallBack: the previous page draws into the same element.
export function unmountSettings() { if (root) { try { root.unmount(); } catch (e) { /* already gone */ } root = null; } }
