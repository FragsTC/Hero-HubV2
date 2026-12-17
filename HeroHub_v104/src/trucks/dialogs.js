// Which Trucks dialog is open. One at a time: { kind, ...what it needs }, or null.
//   repair { id } · resolve { id } · log { id } · item { id, truck } · setup { truck } · miles { truck } · fleet · checklist
// Anything on the page can open one (openDialog); <Dialogs /> in TrucksPage draws it.
import { useSyncExternalStore } from 'react';

let cur = null;
const subs = new Set();
function set(v) { cur = v; subs.forEach(fn => { try { fn(); } catch (e) { /* keep going */ } }); }
export function openDialog(kind, props) { set(Object.assign({ kind }, props || {})); }
export function closeDialog() { if (cur) set(null); }
export function useDialog() { return useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => cur); }
