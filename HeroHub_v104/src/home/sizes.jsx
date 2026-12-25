// Small / Medium / Large for each Home card, and which cards are hidden. The person's choices are saved with their other preferences
// (hub_user_prefs, key "home", through the one owner in src/lib/prefs.js) so they follow them to every device.
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../shell/AuthContext.jsx';
import { usePref } from '../shell/hooks.js';
import { snack } from './data/legacy.js';

export const SIZES = ['s', 'm', 'l'];
export const SIZE_NAME = { s: 'Small', m: 'Medium', l: 'Large' };
// What each card is when nobody has chosen. Rows of the 12-column grid come out full: 8 + 4.
const DEFAULTS = {
  manager: { holiday: 'l', pulse: 'm', weather: 's', score: 'l', needs: 'm', ups: 's', pipe: 'm', launch: 's', sched: 'l', jobs: 'l', checks: 'l' },
  // Checks is a list beside an inspector, so it gets a full row by default.
  // A manager without Jobs access has no Week Pulse card: Upsells sits beside the calendar instead.
  'manager-lite': { holiday: 'l', score: 'l', needs: 'm', weather: 's', ups: 's', pipe: 'm', launch: 's', sched: 'l', jobs: 'l', checks: 'l' },
  tech: { myday: 'm', needs: 's', launch: 'l', sched: 'm', jobs: 'm', weather: 's', ups: 'm', checks: 's' }
};
// My day holds Start my day and End my day, so it always shows.
export const KEEP = ['myday'];
const Ctx = createContext({ size: () => 'm', setSize: () => {}, isHidden: () => false, hide: () => {}, show: () => {}, edit: false, setEdit: () => {}, reset: () => {}, changed: false });

// This device remembers what was hidden, so a hidden card does not flash up while the saved choices load.
const snapKey = uid => 'hq-rhome-hidden:' + uid;
function readSnap(uid) { try { const a = JSON.parse(localStorage.getItem(snapKey(uid))); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function writeSnap(uid, list) { try { localStorage.setItem(snapKey(uid), JSON.stringify(list)); } catch (e) { /* it only costs a flash */ } }

export function SizeProvider({ role, children }) {
  const { user } = useAuth();
  const uid = (user && user.uid) || '';
  const [saved, save] = usePref('home');
  const [edit, setEdit] = useState(false);
  // Shown straight away; the save follows. If the save fails the choice still holds until the page is closed.
  const [local, setLocal] = useState({});
  const snap = useMemo(() => readSnap(uid), [uid]);
  const savedHidden = saved && Array.isArray(saved.hidden) ? saved.hidden : null;
  const hidden = local.hidden || savedHidden || snap;
  useEffect(() => { if (local.hidden || saved) writeSnap(uid, local.hidden || savedHidden || []); }, [uid, local.hidden, saved]);
  const value = useMemo(() => {
    const base = DEFAULTS[role] || DEFAULTS.manager;
    const mine = local.sizes || (saved && saved.sizes) || {};
    const put = next => {
      setLocal(l => Object.assign({}, l, next));
      Promise.resolve(save(cur => Object.assign({}, cur, next))).catch(() => snack('Couldn\u2019t save your Home. It\u2019ll stay this way until you close the app.', { kind: 'error' }));
    };
    return {
      edit, setEdit,
      size: area => (SIZES.indexOf(mine[area]) >= 0 ? mine[area] : base[area] || 'm'),
      setSize: (area, s) => put({ sizes: Object.assign({}, mine, { [area]: s }) }),
      isHidden: area => KEEP.indexOf(area) < 0 && hidden.indexOf(area) >= 0,
      hide: area => put({ hidden: hidden.filter(a => a !== area).concat(area) }),
      show: area => put({ hidden: hidden.filter(a => a !== area) }),
      reset: () => put({ sizes: {}, hidden: [] }),
      changed: Object.keys(mine).length > 0 || hidden.length > 0
    };
  }, [role, saved, local, hidden, edit, save]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useSizes() { return useContext(Ctx); }
// const size = useSize('needs')  ->  's' | 'm' | 'l'
export function useSize(area) { return useContext(Ctx).size(area); }
