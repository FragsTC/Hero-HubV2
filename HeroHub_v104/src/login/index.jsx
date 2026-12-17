// Puts the React sign-in screen inside the legacy #login screen, the way Home sits inside #employee-dashboard.
// #login itself is still what js/auth.js shows and hides (hhShowLoginScreen, authEnterHub), so signing in, signing
// out, an expired session and a password reset link open and close it exactly as before.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { LoginScreen } from './LoginScreen.jsx';

let root = null;

export function mountLogin() {
  if (root) return true;
  const screen = document.getElementById('login');
  if (!screen) return false;
  const el = document.createElement('div'); el.id = 'hq-login-root';
  screen.appendChild(el);
  root = createRoot(el);
  root.render(
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <LoginScreen />
      </MotionConfig>
    </LazyMotion>
  );
  return true;
}
