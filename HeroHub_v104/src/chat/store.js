// The link to the chat engine (js/app.js). The engine calls bridge.paint() when anything changed and bridge.input()
// when only the message box or the photo tray did; the page then reads the engine again.
import { useSyncExternalStore } from 'react';

function counter() {
  let v = 0, due = 0; const subs = new Set();
  const now = () => { due = 0; v++; subs.forEach(f => f()); };
  return {
    bump: now,
    // Several calls in one go (opening a conversation makes about ten) become one redraw.
    soon() { if (!due) due = setTimeout(now, 0); },
    use: () => useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => v)
  };
}
const page = counter(), box = counter(), panel = counter();
export const usePage = page.use, useBox = box.use;

// What is open on top of the chat. One popover at a time: { kind: 'more' | 'react' | 'emoji' | 'pins', id, at }.
const ui = { pop: null, sheet: null, view: null, find: null };
export function setUi(patch) { Object.assign(ui, patch); panel.bump(); }
export function useUi() { panel.use(); return ui; }
export const getUi = () => ui;

export const screen = () => document.getElementById('teamchat');
export const reading = () => { const s = screen(); return !!(s && s.classList.contains('m-chat-reading')); };
export function toList() { const s = screen(); if (s) s.classList.remove('m-chat-reading'); setUi({ pop: null, find: null }); page.bump(); }
export function openConv(id) {
  setUi({ pop: null, sheet: null, find: null });
  const s = screen(); if (s) s.classList.add('m-chat-reading');
  window._tcSetCh(id); page.bump();
  if (window.matchMedia('(min-width: 1024px)').matches) setTimeout(focusBox, 60);
}
export const input = () => document.getElementById('tc-input');
export function focusBox() { const i = input(); if (i && !i.disabled) i.focus({ preventScroll: true }); }

export const bridge = {
  paint: () => page.soon(),
  input: () => box.soon(),
  // js/layout.js: "New message" in the sidebar and the command palette.
  pick: mode => setUi({ pop: null, sheet: { kind: 'pick', mode } })
};
