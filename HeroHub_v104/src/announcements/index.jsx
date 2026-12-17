// Puts the React Announcements page inside the legacy screen (#announcements > .tool-body), the way Home sits inside
// #employee-dashboard. It is not a routed page, so goTo('announcements'), the menu, the bell, screen restore and the
// '#announcements' notification links behave exactly as before. The "New announcement" button stays in the screen's
// top bar; it and the phone's floating button open the React composer through window.annOpenComposer.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { AnnouncementsPage } from './AnnouncementsPage.jsx';
import { installBridge, removeBridge } from './store.js';
import '../home/home.css';
import '../checks/checks.css';
import './announcements.css';

let root = null;

function App() {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <AnnouncementsPage />
      </MotionConfig>
    </LazyMotion>
  );
}

export function mountAnnouncements() {
  if (root) return true;
  const screen = document.getElementById('announcements');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  try {
    installBridge();
    const el = document.createElement('div'); el.id = 'hq-ann-root';
    body.insertBefore(el, body.firstChild);
    root = createRoot(el);
    root.render(<AuthProvider><App /></AuthProvider>);
    return true;
  } catch (e) {
    removeBridge();
    throw e;
  }
}
