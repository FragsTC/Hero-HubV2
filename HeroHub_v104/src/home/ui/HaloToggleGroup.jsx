// HaloToggleGroup: the one segmented switch on Home (filters, periods, places, Everyone / Mine, card sizes).
//
//   <HaloToggleGroup id="ups" label="Period" options={[{ id, label, n }]} value={id} onChange={fn} />
//
// A soft translucent track with a hairline edge; the thumb is one element shared by `layoutId`, so it springs from
// the old choice to the new one with a transform (no width or left is animated). The thumb carries a hairline and a
// faint halo. Arrow keys move the choice. MotionConfig reducedMotion="user" above this makes the thumb jump instead
// of slide when the person asks for less motion. `id` must be unique on the page: it names the shared thumb.
import React, { useRef } from 'react';
import * as m from 'motion/react-m';

const THUMB = { type: 'spring', stiffness: 520, damping: 38, mass: 0.7 };

export function HaloToggleGroup({ id, options, value, onChange, label }) {
  const box = useRef(null);
  const key = e => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const at = options.findIndex(o => o.id === value), next = options[(at + dir + options.length) % options.length];
    onChange(next.id);
    const btn = box.current && box.current.querySelector('[data-rh-opt="' + next.id + '"]');
    if (btn) btn.focus();
  };
  return (
    <div ref={box} className="rh-pills rh-halo" role="tablist" aria-label={label} onKeyDown={key} data-rh-toggle={id}>
      {options.map(o => {
        const on = value === o.id;
        return (
          <button key={o.id} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} data-rh-opt={o.id} className={'rh-pill' + (on ? ' is-on' : '')} onClick={() => onChange(o.id)}>
            {on && <m.span layoutId={'rh-pill-' + id} className="rh-pill-bg" transition={THUMB} />}
            <span className="rh-pill-t">{o.label}{o.n > 0 && <i>{o.n}</i>}</span>
          </button>
        );
      })}
    </div>
  );
}
