// Puts the React chat page inside the legacy screen (#teamchat). js/app.js keeps the messages, the live connection and
// every save; js/chat-media.js keeps the photos. The previous page's markup is set aside while this one is up, and goes
// back in if this one fails.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { ChatPage } from './ChatPage.jsx';
import { bridge } from './store.js';
import { oldPage } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './chat.css';

let root = null, aside = [];

function giveUp() {
  const screen = document.getElementById('teamchat'), el = document.getElementById('hq-chat-root');
  if (el) el.remove();
  aside.forEach(n => screen.appendChild(n)); aside = [];
  oldPage();
}
class Guard extends React.Component {
  constructor(p) { super(p); this.state = { bad: false }; }
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e) { console.warn('Hero HQ: the new Chat page did not draw; the previous page is showing', e); setTimeout(giveUp, 0); }
  render() { return this.state.bad ? null : this.props.children; }
}

export function mountChat() {
  if (root) return true;
  const screen = document.getElementById('teamchat'); if (!screen) return false;
  // The title row stays: the top bar reads the page's name from it.
  aside = Array.from(screen.children).filter(n => !n.classList.contains('tool-topbar'));
  aside.forEach(n => n.remove());
  const el = document.createElement('div'); el.id = 'hq-chat-root'; el.className = 'cht';
  screen.appendChild(el);
  window.hqChatUI = bridge;
  root = createRoot(el);
  root.render(
    <Guard><AuthProvider><LazyMotion features={domMax} strict><MotionConfig reducedMotion="user"><ChatPage /></MotionConfig></LazyMotion></AuthProvider></Guard>
  );
  return true;
}
