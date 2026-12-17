// Timeline: a quiet rail of entries, one of which can be open at a time.
//
//   <Timeline groups={[{ id, name, note, total, entries }]} expanded={id | null} onExpandedChange={fn}
//             pinned={[ids]} onPinnedChange={fn} />
//
// An entry is plain data: { id, date, dateTone, tag, title, meta: [[label, value]], actions: [{ label, run, wait }],
// openLabel, onOpen }. The parent owns `expanded` and `pinned`, so it decides what happens when a row is tapped and
// where pins are saved. Left to right a row is: a monospace date or age, the rail with one small muted dot, a flat
// category tag, a one-line title. Only the open row lights its dot and its stretch of rail, and its details sit
// inline under it on a faint tint (no box inside the card).
// Motion: rows below an opening row slide with a transform (layout="position"); the details fade in. No height is
// animated, nothing loops, and MotionConfig reducedMotion="user" above this turns the slides off when asked.
import React, { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SPRING } from './index.jsx';

function Entry({ e, open, pinned, onToggle, onPin, onError }) {
  const [busy, setBusy] = useState(false);
  const run = a => {
    if (!a.wait) return a.run();
    setBusy(true);
    return Promise.resolve().then(a.run).catch(err => { if (onError) onError(err); }).then(() => setBusy(false));
  };
  const acts = e.actions && e.actions.length ? e.actions : [{ label: e.openLabel, run: e.onOpen }];
  return (
    <m.li className={'rh-nrow' + (open ? ' is-open' : '') + (pinned ? ' is-pinned' : '')} layout="position" transition={SPRING} data-rh-row={e.id}
      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }}>
      <span className={'rh-nrow-age' + (e.dateTone ? ' is-' + e.dateTone : '')}>{e.date}</span>
      <i className="rh-tl-dot" aria-hidden="true" />
      <div className="rh-nrow-top">
        <button type="button" className="rh-nrow-main" onClick={onToggle} aria-expanded={open}>
          {e.tag && <span className="rh-tag">{e.tag}</span>}
          <span className="rh-nrow-text"><b>{e.title}</b></span>
          {pinned && <span className="rh-pin-mark" title="Pinned"><Icon name="pin" size={13} /><span className="rh-sr">Pinned</span></span>}
        </button>
        {e.onOpen && <button type="button" className="rh-go" onClick={e.onOpen} aria-label={e.openLabel + ': ' + e.title} title={e.openLabel}><Icon name="chevron-right" size={16} /></button>}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <m.div className="rh-drawer" data-rh-drawer initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.18, ease: 'easeOut' }}>
            {e.meta && e.meta.length > 0 && <dl className="rh-kv">{e.meta.map(d => <div key={d[0]}><dt>{d[0]}</dt><dd>{d[1]}</dd></div>)}</dl>}
            <div className="rh-acts">
              {acts.map(a => <Button key={a.label} kind={a.wait ? 'primary' : 'link'} busy={busy} onClick={() => run(a)}>{a.label}</Button>)}
              {onPin && <button type="button" className="rh-pin" data-rh-pin aria-pressed={!!pinned} onClick={onPin}><Icon name="pin" size={14} /><span>{pinned ? 'Unpin' : 'Pin to top'}</span></button>}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </m.li>
  );
}

export function Timeline({ groups, expanded, onExpandedChange, pinned, onPinnedChange, onError }) {
  const pins = pinned || [];
  const toggle = id => onExpandedChange(expanded === id ? null : id);
  const pin = id => onPinnedChange(pins.indexOf(id) >= 0 ? pins.filter(p => p !== id) : pins.concat(id));
  return (
    <div className="rh-groups rh-tl" data-rh-timeline>
      {groups.map(g => (
        <m.section key={g.id} layout="position" transition={SPRING} className={'rh-group is-' + g.id} aria-label={g.name}>
          <h3 className="rh-group-h"><i />{g.name}<span>{g.total == null ? g.entries.length : g.total}</span>{g.note && <em>{g.note}</em>}</h3>
          <ul className="rh-list">
            <AnimatePresence initial={false} mode="popLayout">
              {g.entries.map(e => <Entry key={e.id} e={e} open={expanded === e.id} pinned={pins.indexOf(e.id) >= 0} onToggle={() => toggle(e.id)}
                onPin={onPinnedChange ? () => pin(e.id) : null} onError={onError} />)}
            </AnimatePresence>
          </ul>
        </m.section>
      ))}
    </div>
  );
}
