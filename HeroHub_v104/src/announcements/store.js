// The link between the legacy announcements code and the React page.
//
// js/preload.js still loads the posts, keeps them live and does every save (annCreate, annSaveEdit, annAcknowledge,
// annTogglePin, annDelete, annReact). It calls window.annRender() whenever something changes; while the React page
// is on, that call lands here and the page redraws from a fresh snapshot. The composer is opened the same way:
// window.annOpenComposer(post?) from the top bar button, the phone's floating button and the command palette.
import { useSyncExternalStore } from 'react';

const subs = new Set();
let status = 'wait';                 // 'live' | 'wait' | 'off'
let composer = { open: false, post: null, n: 0 };
let focusId = null;                  // a post to scroll to and open (a notification link)
let snap = read();

function read() {
  const w = window;
  let dismissed = false;
  try { dismissed = localStorage.getItem('hq-ann-notify-dismissed') === '1' || localStorage.getItem('hh-push-wanted') === '1'; } catch (e) { /* private mode */ }
  const perm = ('Notification' in w) ? w.Notification.permission : 'unsupported';
  return {
    items: Array.isArray(w.annItems) ? w.annItems.slice() : [],
    loaded: !!w.annLoaded,
    lastSeen: +w.annLastSeen || 0,
    users: typeof w.annExpectedUsers === 'function' ? safe(() => w.annExpectedUsers(), []) : [],
    staff: Array.isArray(w.annStaff) && w.annStaff.length ? w.annStaff.slice() : (typeof w.annExpectedUsers === 'function' ? safe(() => w.annExpectedUsers(), []) : []),
    me: typeof w.annCurrentUser === 'function' ? safe(() => w.annCurrentUser(), 'Team') : 'Team',
    admin: typeof w.annIsAdmin === 'function' ? safe(() => w.annIsAdmin(), false) : false,
    banner: !dismissed && perm === 'default',
    status, composer, focusId
  };
}
function safe(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }

export function bump() { snap = read(); subs.forEach(f => f()); }
export function useAnn() {
  return useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => snap);
}

export function openComposer(post) { composer = { open: true, post: post && post.id ? post : null, n: composer.n + 1 }; bump(); }
export function closeComposer() { composer = Object.assign({}, composer, { open: false }); bump(); }
export function focusPost(id) { focusId = id || null; bump(); }

export function dismissBanner() { try { localStorage.setItem('hq-ann-notify-dismissed', '1'); } catch (e) { /* this visit only */ } bump(); }
export function enableNotifications() {
  const fn = window.annEnableNotifications;
  return Promise.resolve(typeof fn === 'function' ? fn() : null).then(bump, bump);
}

// Takes over the legacy entry points. The legacy ones are kept, so the fallback can hand them back.
let legacy = null;
export function installBridge() {
  if (legacy) return;
  const w = window;
  legacy = { annRender: w.annRender, annOpenComposer: w.annOpenComposer, annCloseComposer: w.annCloseComposer, annSetStatus: w.annSetStatus, annNotifyBanner: w.annNotifyBanner };
  w.annRender = function () {
    const btn = document.getElementById('ann-new-btn');
    if (btn) btn.hidden = !safe(() => w.annIsAdmin(), false);
    bump();
  };
  w.annSetStatus = function (txt, ok) { status = ok ? 'live' : (/disconnect/i.test(txt || '') ? 'off' : 'wait'); bump(); };
  w.annOpenComposer = post => openComposer(post);
  w.annCloseComposer = () => closeComposer();
  w.annNotifyBanner = () => bump();
  w.hqAnn = { react: true, open: id => focusPost(id), compose: post => openComposer(post) };
  w.annRender();
}
export function removeBridge() {
  if (!legacy) return;
  Object.assign(window, legacy); legacy = null;
  try { delete window.hqAnn; } catch (e) { window.hqAnn = undefined; }
}

const snack = (msg, o) => (typeof window.hhSnack === 'function' ? window.hhSnack(msg, o || {}) : null);
// The saves. Each one is the legacy function; the live reload that follows redraws the page.
export const act = {
  create: f => window.annCreate(f),
  edit: (id, patch) => window.annSaveEdit(id, patch),
  ack: id => window.annAcknowledge(id),
  seen: id => (typeof window.annMarkRead === 'function' ? window.annMarkRead(id) : Promise.resolve(false)),
  nudge: id => window.annNudge(id),
  pin: id => window.annTogglePin(id),
  remove: id => window.annDelete(id),
  react: (id, em) => window.annReact(id, em),
  emojis: () => (typeof window.annReactEmojis === 'function' ? window.annReactEmojis() : []),
  isMe: who => {
    const u = window.authUser;
    if (!who) return false;
    if (u && u.uid && who.uid) return who.uid === u.uid;
    return String(who.name || '').trim().toLowerCase() === String(snap.me || '').trim().toLowerCase();
  },
  canEdit: post => typeof window.annCanEdit === 'function' && !!safe(() => window.annCanEdit(post), false),
  snack
};
