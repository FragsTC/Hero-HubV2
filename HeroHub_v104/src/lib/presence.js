// Who is online right now, for React. Team Chat (js/app.js) owns the live presence channel ("hub-chat-presence") and
// fires "hq-online" whenever the list changes; this only follows it. Chat starts presence itself about a second
// after sign-in (hhAfterSignIn -> hhChatBackground), with or without the Chat screen open.
import { ONLINE, on } from './events.js';

let list = [];
const listeners = new Set();

function read() {
  let raw = [];
  try { raw = typeof window.tcOnlineList === 'function' ? window.tcOnlineList() : []; } catch (e) { raw = []; }
  const sig = l => l.map(o => o.uid + ':' + o.name).sort().join('|');
  if (sig(raw) !== sig(list)) { list = raw; listeners.forEach(fn => { try { fn(); } catch (e) { /* keep going */ } }); }
}
on(ONLINE, read);

export function getOnline() { return list; }
export function subscribe(fn) { listeners.add(fn); read(); return () => listeners.delete(fn); }
// If presence has not started (for example chat's own start failed on a weak signal), ask chat to start it.
// Safe to call any time: chat ignores it when it is already running or nobody is signed in.
export function ensurePresence() {
  try { if (window.authUser && typeof window.hhChatBackground === 'function') window.hhChatBackground(); } catch (e) { /* chat not loaded */ }
  read();
}
