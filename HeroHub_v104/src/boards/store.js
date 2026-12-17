// The legacy files keep the data: js/workspace.js (window.hqWs.state) and js/boards.js (window.hqBoards.state).
// They send hq:ws-changed / hq:boards-changed whenever it changes; this turns those into a version number React can
// follow, so the page draws from the same objects the saves change.
import { useSyncExternalStore } from 'react';

let v = 0;
const subs = new Set();
function bump() { v++; subs.forEach(f => f()); }
document.addEventListener('hq:ws-changed', bump);
document.addEventListener('hq:boards-changed', bump);

export function useVersion() {
  return useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => v);
}
export const W = () => window.hqWs || null;
export const B = () => window.hqBoards || null;
export const BD = () => (window.hqBoards && window.hqBoards.data) || null;
export const BI = () => window.hqBoardsItem || null;
export const BA = () => (window.hqBoardsAdmin && window.hqBoardsAdmin.data) || null;
export const snack = (msg, o) => (typeof window.hhSnack === 'function' ? window.hhSnack(msg, o || {}) : (window.hhToast ? window.hhToast(msg) : null));
export const okColor = c => /^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : '';
