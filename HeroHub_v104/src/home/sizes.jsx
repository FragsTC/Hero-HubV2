// Small / Medium / Large for each Home card. The person's choices are saved with their other preferences
// (hub_user_prefs, key "home", through the one owner in src/lib/prefs.js) so they follow them to every device.
import React, { createContext, useContext, useMemo, useState } from 'react';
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
const Ctx = createContext({ size: () => 'm', setSize: () => {}, edit: false, setEdit: () => {}, reset: () => {}, changed: false });

export function SizeProvider({ role, children }) {
  const [saved, save] = usePref('home');
  const [edit, setEdit] = useState(false);
  // Shown straight away; the save follows. If the save fails the choice still holds until the page is closed.
  const [local, setLocal] = useState(null);
  const value = useMemo(() => {
    const base = DEFAULTS[role] || DEFAULTS.manager;
    const mine = local || (saved && saved.sizes) || {};
    const put = next => {
      setLocal(next);
      Promise.resolve(save(Object.assign({}, saved || {}, { sizes: next }))).catch(() => snack('Couldn\u2019t save your card sizes. They\u2019ll stay until you close the app.', { kind: 'error' }));
    };
    return {
      edit, setEdit,
      size: area => (SIZES.indexOf(mine[area]) >= 0 ? mine[area] : base[area] || 'm'),
      setSize: (area, s) => put(Object.assign({}, mine, { [area]: s })),
      reset: () => put({}),
      changed: Object.keys(mine).length > 0
    };
  }, [role, saved, local, edit, save]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useSizes() { return useContext(Ctx); }
// const size = useSize('needs')  ->  's' | 'm' | 'l'
export function useSize(area) { return useContext(Ctx).size(area); }
