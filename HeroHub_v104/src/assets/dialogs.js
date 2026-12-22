// Which Equipment sheet is open. One at a time: { kind, ...what it needs }, or null.
//   tool { tag, mode } · add · edit { tag } · assign { tag } · truck { tag } · location { tag } · maint { tag }
//   find { mode } · labels { items } · batch · scan { mode } · request { id } · requestForm { id } · supply { key, preset }
//   restock { key } · reorder · take { key }
import { useSyncExternalStore } from 'react';

let cur = null;
const subs = new Set();
function set(v) { cur = v; subs.forEach(fn => { try { fn(); } catch (e) { /* keep going */ } }); }
export function openDialog(kind, props) { set(Object.assign({ kind, at: Date.now() }, props || {})); }
export function closeDialog() { if (cur) set(null); }
export function currentDialog() { return cur; }
export function useDialog() { return useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => cur); }
