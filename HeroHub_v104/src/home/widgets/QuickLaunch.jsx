// Quick launch: the person's own shortcuts into the pages they open most.
//  - The choices come from the menu (window.hqNavPages in js/layout.js), so names, icons and role rules always match.
//  - Until someone chooses, a short default set for their role shows. "Edit" turns every page into a tick box;
//    the picks are saved with the other Home choices (usePref('home').launch) and follow the person to every device.
import React, { useMemo, useState } from 'react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { usePref } from '../../shell/hooks.js';
import { go, snack } from '../data/legacy.js';
import { Calm, Card, Icon, SPRING } from '../ui/index.jsx';

const MAX = 8;
const DEFAULTS = {
  mgr: ['smjobs', 'boards', 'calendar', 'pricing', 'calc', 'upsells', 'timeoff', 'truckinspect'],
  tech: ['myday', 'truckinspect', 'assets', 'upsells', 'timeoff', 'teamchat', 'uniforms', 'calendar']
};
function pages() { try { return typeof window.hqNavPages === 'function' ? window.hqNavPages() : []; } catch (e) { return []; } }

export function QuickLaunch({ area }) {
  const { isManager } = useAuth();
  const [saved, save] = usePref('home');
  const [local, setLocal] = useState(null);
  const [edit, setEdit] = useState(false);
  const all = useMemo(pages, [edit, saved]);
  const byId = useMemo(() => { const o = {}; all.forEach(p => { o[p.id] = p; }); return o; }, [all]);
  const chosen = local || (saved && Array.isArray(saved.launch) ? saved.launch : null);
  // Pages the person can no longer open drop out on their own.
  const ids = (chosen || DEFAULTS[isManager ? 'mgr' : 'tech']).filter(id => byId[id]).slice(0, MAX);
  const put = next => {
    setLocal(next);
    Promise.resolve(save(Object.assign({}, saved || {}, { launch: next }))).catch(() => snack('Couldn\u2019t save your shortcuts. They\u2019ll stay until you close the app.', { kind: 'error' }));
  };
  const toggle = id => {
    if (ids.indexOf(id) >= 0) return put(ids.filter(x => x !== id));
    if (ids.length >= MAX) return snack('Up to ' + MAX + ' shortcuts. Take one off first.');
    put(ids.concat(id));
  };
  return (
    <Card area={area} title="Quick launch" icon="apps"
      action={<button type="button" className="rh-link" data-rh-launch-edit aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Edit'}</button>}>
      {edit ? (
        <>
          <p className="rh-dim rh-launch-hint">Pick up to {MAX}. {ids.length} picked.</p>
          <ul className="rh-launch-pick">
            {all.map(p => {
              const on = ids.indexOf(p.id) >= 0;
              return (
                <li key={p.id}>
                  <button type="button" role="checkbox" aria-checked={on} className={'rh-launch-opt' + (on ? ' is-on' : '')} onClick={() => toggle(p.id)}>
                    <Icon name={p.icon} size={16} /><span>{p.label}</span><i aria-hidden="true">{on && <Icon name="check" size={12} />}</i>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : !ids.length ? <Calm sub="Tap Edit to pick the pages you open most.">No shortcuts yet</Calm> : (
        <ul className="rh-launch" data-rh-launch>
          {ids.map(id => (
            <m.li key={id} layout="position" transition={SPRING}>
              <button type="button" className="rh-launch-go" data-rh-go={id} onClick={() => go(id)}>
                <Icon name={byId[id].icon} size={18} /><span>{byId[id].label}</span><Icon name="chevron-right" size={14} className="rh-launch-arrow" />
              </button>
            </m.li>
          ))}
        </ul>
      )}
    </Card>
  );
}
