// The React router, in hash mode. It only ever owns addresses that start with "#/". Every other hash is a legacy
// deep link (src/lib/deep-links.js) and is left exactly as it is for the legacy screens to handle.
//
// A screen moves to React by being added to SCREENS below. Until then goTo('<id>') opens the legacy screen as always.
import React from 'react';
import { createHashRouter, Outlet } from 'react-router';
import { classifyHash, clearHash } from '../lib/deep-links.js';
import { ShellStatus } from './ShellStatus.jsx';

// Legacy screen id -> React page. Empty in Step 1: nothing has moved yet. Step 2 adds `home`.
export const SCREENS = {};

let router = null;
const extra = [];   // screens registered at run time (tests, and lazy-loaded React pages later)

function Frame() { return <Outlet />; }

function routes() {
  const pages = Object.keys(SCREENS).map(id => ({ path: id, element: React.createElement(SCREENS[id]), handle: { screen: id } }));
  return [{
    path: '/', element: <Frame />,
    children: [
      { index: true, element: null },
      ...pages,
      ...extra,
      { path: '__shell', element: <ShellStatus />, handle: { screen: '__shell' } },
      // Anything else, including every legacy deep link the hash history reads as a path, draws nothing.
      { path: '*', element: null }
    ]
  }];
}

// The pre-router step: runs before the router reads the address.
// A "#/..." hash that is not a React page (a stale bookmark, a typo) is dropped so the app opens normally.
export function preRoute() {
  const c = classifyHash(window.location.hash);
  if (c.kind === 'react' && !isReactPath(c.path)) { clearHash(); return { kind: 'none' }; }
  return c;
}
export function isReactPath(path) {
  const id = String(path || '').replace(/^\//, '').split(/[/?]/)[0];
  return id === '__shell' || !!SCREENS[id] || extra.some(r => r.path === id);
}
export function isReactScreen(id) { return !!SCREENS[id] || extra.some(r => r.path === id); }

export function getRouter() {
  if (!router) { preRoute(); router = createHashRouter(routes()); }
  return router;
}
// Adds a React page for a legacy screen id after start-up.
export function registerScreen(id, Component) {
  const route = { path: id, element: React.createElement(Component), handle: { screen: id } };
  extra.push(route);
  if (router) router.patchRoutes('0', [route]);
  return route;
}
// Which React page is showing, or '' when a legacy screen is.
export function currentReactScreen() {
  const c = classifyHash(window.location.hash);
  return c.kind === 'react' && isReactPath(c.path) ? c.path.replace(/^\//, '').split(/[/?]/)[0] : '';
}
