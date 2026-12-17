// Puts the React Products page inside the legacy screen: it draws straight into #products-root, so the page keeps the
// class names (pr-*, pc) and css/products.css. It is not a routed page: goTo('products') and the menu behave as before.
// js/products.js still loads at start-up and keeps the data and the saves (window.hqProducts). The page draws only
// while the screen is open; its sheets stay mounted so a sheet asked for from elsewhere can open.
//
// Per-device fallback for one release: ?products=old shows the previous page, ?products=new turns this one back on.
import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { ProductsPage } from './ProductsPage.jsx';
import { ui } from './bridge.js';
import { fallBack, setUnmount } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './products.css';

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
          <ProductsPage open={open} />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

export function mountProducts() {
  if (root) return true;
  const screen = document.getElementById('products');
  let host = document.getElementById('products-root');
  if (!screen) return false;
  if (!host) { host = document.createElement('div'); host.id = 'products-root'; (screen.querySelector('.tool-body') || screen).appendChild(host); }
  window.hqProductsUI = ui;
  host.innerHTML = '';
  host.classList.add('rpr');
  root = createRoot(host);
  root.render(<AuthProvider><App screen={screen} /></AuthProvider>);
  setUnmount(() => { root.unmount(); root = null; host.classList.remove('rpr'); });
  return true;
}
