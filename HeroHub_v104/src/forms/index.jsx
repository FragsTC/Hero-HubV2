// Puts the React Forms page inside the legacy screen: it draws straight into #forms-root, so the page keeps the class
// names (fm-*, fx-*, gx-*, pc) and css/page-forms.css, css/pgx-gear.css (phones) and the print rules. It is not a
// routed page: goTo('forms'), the menu's forms and hqForms.start(id) behave as before. js/lazy.js still loads
// js/forms.js the first time the page opens, and that file keeps the data and the saves (window.hqForms). The page
// draws only while the screen is open; the customer view and the dialogs are portals over the whole app.
//
// Per-device fallback for one release: ?forms=old shows the previous page, ?forms=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { FormsPage } from './FormsPage.jsx';
import { fallBack, setUnmount } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './forms.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { fallBack(e); }
  render() { return this.state.failed ? null : this.props.children; }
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
          <FormsPage open={open} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountForms() {
  if (root) return true;
  const screen = document.getElementById('forms'), host = document.getElementById('forms-root');
  if (!screen || !host) return false;
  window.hqFormsUI = { on: true, voidForm() {} };
  host.innerHTML = '';
  host.classList.add('rfm');
  root = createRoot(host);
  root.render(<App screen={screen} />);
  setUnmount(() => { root.unmount(); root = null; host.classList.remove('rfm'); });
  return true;
}
