// Puts the React Workspace page inside its legacy screen, the way Home sits inside #employee-dashboard:
//   #boards > .tool-body   #hq-boards-root, before the hidden legacy #ws-root and #boards-root
// It is not a routed page, so goTo('boards'), the menu, screen restore, '#boards?item=<id>' links and the
// notifications behave as before.
//
// js/workspace.js and js/boards.js keep running: they load, follow the live channel and make every save. While this
// page is on they draw nothing and hand their sheets, the item panel, "Add to" and Board settings here
// (window.hqBoardsUI). Per-device fallback for one release: ?boards=old (src/boards/mode.js).
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { BoardsPage } from './BoardsPage.jsx';
import { ui } from './bridge.js';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './boards.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) {
    console.warn('Hero HQ: the new Workspace page hit an error; the previous page is showing', e);
    fallBack();
  }
  render() { return this.state.failed ? null : this.props.children; }
}

export function mountBoards() {
  if (root) return true;
  const screen = document.getElementById('boards');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  const el = document.createElement('div'); el.id = 'hq-boards-root';
  body.insertBefore(el, body.firstChild);
  window.hqBoardsUI = ui;
  root = createRoot(el);
  root.render(
    <AuthProvider>
      <Guard>
        <LazyMotion features={domMax} strict>
          <MotionConfig reducedMotion="user"><BoardsPage /></MotionConfig>
        </LazyMotion>
      </Guard>
    </AuthProvider>
  );
  // The legacy files drew from the data they had; now that this page is on, draw what is there.
  try { document.dispatchEvent(new CustomEvent('hq:ws-changed')); } catch (e) { /* first draw comes with the data */ }
  return true;
}
