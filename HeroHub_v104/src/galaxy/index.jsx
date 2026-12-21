// Puts the Customer galaxy inside its screen (#galaxy in index.html), the way the other React pages sit inside
// theirs: goTo('galaxy'), the menu and the role rules (js/auth.js ROLE_TILES: admin and manager) work as for any page.
// The page draws, and the galaxy turns, only while the screen is open.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { GalaxyPage } from './GalaxyPage.jsx';
import './galaxy.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { console.warn('Hero HQ: the customer galaxy stopped', e); }
  render() {
    return this.state.failed
      ? <div className="cgx"><div className="cgx-note" role="alert"><h2>Something went wrong</h2><p>Reload Hero HQ to try the customer galaxy again.</p></div></div>
      : this.props.children;
  }
}
function useOpen(el) {
  return useSyncExternalStore(fn => {
    const mo = new MutationObserver(fn); mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, () => el.classList.contains('active'));
}
function App({ screen }) {
  const open = useOpen(screen);
  return (
    <Guard>
      <LazyMotion features={domAnimation} strict>
        <MotionConfig reducedMotion="user">
          <GalaxyPage open={open} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountGalaxy() {
  if (root) return true;
  const screen = document.getElementById('galaxy'), host = document.getElementById('galaxy-root');
  if (!screen || !host) return false;
  root = createRoot(host);
  root.render(<App screen={screen} />);
  return true;
}
