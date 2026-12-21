// Puts the Hero Club Members page inside its screen (#hcmembers in index.html), the way the other React pages sit
// inside theirs: goTo('hcmembers'), the menu and the role rules (js/auth.js ROLE_TILES: admin and manager) work as
// for any page. domMax, not domAnimation: the filter's sliding thumb and the selected-row mark use layoutId.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { MembersPage } from './MembersPage.jsx';
import '../profiles/profiles.css';   // the holo card and its carousel
import './members.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { console.warn('Hero HQ: the Members page stopped', e); }
  render() {
    return this.state.failed
      ? <div className="rh rmb"><div className="rmb-note" role="alert"><h2>Something went wrong</h2><p>Reload Hero HQ to try the member list again.</p></div></div>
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
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <MembersPage open={open} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountMembers() {
  if (root) return true;
  const screen = document.getElementById('hcmembers'), host = document.getElementById('hq-members-root');
  if (!screen || !host) return false;
  root = createRoot(host);
  root.render(<App screen={screen} />);
  return true;
}
