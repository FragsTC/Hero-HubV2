// Puts the React Equipment page inside the legacy Equipment screen (#assets > .tool-body), the way Trucks sits inside
// #truckinspect. It is not a routed page, so goTo('assets'), the menu, the dock, screen restore, the command palette
// and '#assets:<id>' links behave exactly as before. A scanned sticker (#asset=TAG) is still read by js/fieldops.js,
// which signs in, opens the screen and hands the tag to window.hqAssetsQr below.
//
// The legacy files that hold the data and the saves keep running: js/app.js (events, inventory, saves, uploads),
// js/field-tools.js, js/asset-trucks.js, js/asset-labels.js, js/asset-scan.js, js/equip-requests.js, js/supplies.js.
// Only their drawing stands aside while this page is on.
//
// Per-device fallback for one release: ?assets=old shows the previous page, ?assets=new turns this one back on
// (src/assets/mode.js). If this file fails to load or the page hits an error, the previous page draws instead.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { AssetsPage } from './AssetsPage.jsx';
import { bridge } from './bridge.js';
import { up } from './data.js';
import { fallBack } from './start.js';
import '../home/home.css';
import '../checks/checks.css';
import './assets.css';

let root = null;

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { fallBack('hit an error (' + (e && e.message) + ')'); }
  render() { return this.state.failed ? null : this.props.children; }
}

function App() {
  return (
    <Guard>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <AssetsPage />
        </MotionConfig>
      </LazyMotion>
    </Guard>
  );
}

const on = () => document.documentElement.classList.contains('hq-rassets');

// What other code calls. The legacy files defined these first; while the React page is on, they lead here.
function wireGlobals() {
  const take = (obj, name, fn) => {
    const prior = obj[name];
    const w = function () { return on() ? fn.apply(this, arguments) : prior && prior.apply(this, arguments); };
    if (prior) w.legacy = prior;
    obj[name] = w;
    return w;
  };
  // assetTab: mark it so js/field-tools.js and js/equip-requests.js, which wrap it once on load, leave it alone.
  const tab = take(window, 'assetTab', t => bridge.ask('tab', t));
  tab.__gx = 1; tab.__eq = true;

  const tool = (tag, mode) => bridge.ask('open', up(tag), mode || 'auto');
  const dlg = kind => tag => bridge.ask('dialog', kind, { tag: up(tag) });
  take(window, 'fdToolsOpen', tool);
  take(window, 'fdToolsReturn', tag => tool(tag, 'return'));
  take(window, 'assetQuickReturn', tag => tool(tag, 'return'));
  take(window, 'assetLogMaintenanceFor', tag => bridge.ask('dialog', 'maint', { tag: tag ? up(tag) : '' }));
  take(window, 'assetOpenTruckPanel', dlg('truck'));
  take(window, 'assetOpenEditPanel', dlg('edit'));
  take(window, 'assetOpenAssignPanel', dlg('assign'));
  take(window, 'fdToolsLocation', dlg('location'));
  take(window, 'assetShowQr', tag => {
    const inv = (typeof window.assetBuildInventory === 'function' && window.assetBuildInventory()) || {};
    bridge.ask('dialog', 'labels', { items: [inv[up(tag)] || { tag: up(tag) }] });
  });
  take(window, 'hqSupplyEdit', k => bridge.ask('dialog', 'supply', { key: k || '' }));
  take(window, 'assetConsumableEdit', k => bridge.ask('dialog', 'supply', { key: k || '' }));
  take(window, 'hqSupplyRestock', k => bridge.ask('dialog', 'restock', { key: k || '' }));
  take(window, 'hqSupplyReorderList', () => bridge.ask('dialog', 'reorder', {}));
  take(window, 'hqEquipRequest', () => bridge.ask('dialog', 'requestForm', {}));
  if (window.HHLabels) {
    take(window.HHLabels, 'open', items => bridge.ask('dialog', 'labels', { items: items || [] }));
    take(window.HHLabels, 'openBatch', () => bridge.ask('dialog', 'batch', {}));
  }
  if (window.HHScan) take(window.HHScan, 'open', mode => bridge.ask('dialog', 'scan', { mode: mode || 'sheet' }));

  if (typeof window.hhFab === 'function') {
    window.hhFab('assets', { label: 'Scan tool', icon: 'qr-code', show: on, run: () => bridge.ask('dialog', 'scan', { mode: 'sheet' }) });
  }
}

export function mountAssets() {
  if (root) return true;
  const screen = document.getElementById('assets');
  const body = screen && (screen.querySelector('.tool-body') || screen);
  if (!body) return false;
  const el = document.createElement('div'); el.id = 'hq-assets-root';
  body.insertBefore(el, body.firstChild);
  // A scanned sticker (#asset=TAG, js/fieldops.js) and the "tag not found" search. Set now: a sticker can be read
  // before the legacy scripts finish.
  window.hqAssetsQr = tag => bridge.ask('open', up(tag), 'auto');
  window.hqAssetsSearch = s => bridge.ask('search', s);
  root = createRoot(el);
  root.render(<AuthProvider><App /></AuthProvider>);
  // The legacy scripts are deferred; wait for them so there is something to lead here.
  if (document.readyState === 'complete') wireGlobals(); else window.addEventListener('load', wireGlobals, { once: true });
  return true;
}
