// Puts the React Leaderboard and How to earn points pages inside their legacy screens (#leaderboard > .tool-body and
// #points > .tool-body), the way Upsells sits in #upsells. They are not routed pages: goTo('leaderboard'),
// goTo('points'), the menu, the top bar, the phone's Log a win button, the #points link the shop TV's QR code opens,
// and screen restore all behave as before.
//
// The legacy files keep the data and the saves: js/preload.js (hqPoints, hqPointKinds, Log a win, Remove),
// js/tech-month.js (naming Tech of the Month) and js/shop-tv.js (cheers). While html.hq-rpoints is set they draw
// nothing, and their calls to lbRender() arrive here as hq:points-changed.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { CLS } from './mode.js';
import { Leaderboard } from './Leaderboard.jsx';
import { PointsGuide } from './PointsGuide.jsx';
import '../home/home.css';
import './points.css';

const roots = {};

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) {
    console.warn('Hero HQ: the new Leaderboard or Points page hit an error; the previous page is showing', e);
    document.documentElement.classList.remove(CLS);
    try {
      if (typeof window.lbRender === 'function') window.lbRender();
      if (window.hqPointsGuide) window.hqPointsGuide.render();
    } catch (x) { /* they draw on their next open */ }
  }
  render() { return this.state.failed ? null : this.props.children; }
}

// A page only starts reading once its screen has been opened, and stays mounted after that.
const isOpen = id => { const s = document.getElementById(id); return !!s && s.classList.contains('active'); };
function WhenOpen({ screen, children }) {
  const [seen, setSeen] = useState(() => isOpen(screen));
  useEffect(() => {
    if (seen) return undefined;
    const s = document.getElementById(screen); if (!s) return undefined;
    const mo = new MutationObserver(() => { if (isOpen(screen)) setSeen(true); });
    mo.observe(s, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, [seen]);
  return seen ? children : null;
}

function mount(screenId, rootId, Page) {
  if (roots[screenId]) return true;
  const body = document.querySelector('#' + screenId + ' > .tool-body');
  if (!body) return false;
  const el = document.createElement('div'); el.id = rootId;
  body.insertBefore(el, body.firstChild);
  roots[screenId] = createRoot(el);
  roots[screenId].render(
    <Guard>
      <AuthProvider>
        <LazyMotion features={domMax} strict>
          <MotionConfig reducedMotion="user">
            <WhenOpen screen={screenId}><Page /></WhenOpen>
          </MotionConfig>
        </LazyMotion>
      </AuthProvider>
    </Guard>
  );
  return true;
}

export function mountPoints() {
  const a = mount('leaderboard', 'hq-lb-root', Leaderboard);
  const b = mount('points', 'hq-pp-root', PointsGuide);
  return a && b;
}
