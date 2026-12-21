// Form parts the pricing pages' sheets share (Bids, Residential Quote, Hero Club): an error line, a labelled field,
// one-of-a-few square buttons, a ticking checkbox and the Cancel / Save footer. Styles in ./sheet-parts.css.
// Motion: only the error line, the tick and a press move (transform and opacity).
import React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SPRING } from '../home/ui/index.jsx';
import './sheet-parts.css';

export function Err({ text }) {
  return (
    <AnimatePresence initial={false}>
      {text && <m.p key={text} className="rc-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}><Icon name="alert-triangle" size={16} />{text}</m.p>}
    </AnimatePresence>
  );
}
export function Field({ label, req, htmlFor, hint, children, className }) {
  return (
    <div className={'rc-field sp-field' + (className ? ' ' + className : '')}>
      <label className="sp-fl" htmlFor={htmlFor}>{label}{req && <i className="sp-req" aria-hidden="true"> *</i>}</label>
      {children}
      {hint && <small className="sp-hint">{hint}</small>}
    </div>
  );
}
// One choice out of a few, as square buttons.
export function Choice({ id, label, list, value, onChange }) {
  return (
    <div className="rc-field sp-field">
      <span className="sp-fl" id={id + '-lab'}>{label}</span>
      <div className="sp-opts" role="radiogroup" aria-labelledby={id + '-lab'} data-sp-choice={id}>
        {list.map(x => (
          <m.button key={x[0]} type="button" role="radio" aria-checked={value === x[0]} data-v={x[0]} className={'sp-opt' + (value === x[0] ? ' is-on' : '')}
            onClick={() => onChange(x[0])} whileTap={{ scale: 0.97 }} transition={SPRING}>
            {x[2] && <Icon name={x[2]} size={16} />}<span>{x[1]}</span>
          </m.button>
        ))}
      </div>
    </div>
  );
}
export function Check({ id, checked, onChange, children }) {
  return (
    <label className="sp-check" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="sp-box" aria-hidden="true">
        <AnimatePresence initial={false}>{checked && <m.span key="t" className="sp-tick" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={SPRING}><Icon name="check" size={14} /></m.span>}</AnimatePresence>
      </span>
      <span>{children}</span>
    </label>
  );
}
export function Foot({ onClose, busy, label, onSave, left }) {
  return (
    <div className="rc-acts">
      {left}
      <Button kind="ghost" onClick={onClose}>Cancel</Button>
      <Button busy={busy} onClick={onSave}>{busy ? 'Saving…' : label}</Button>
    </div>
  );
}
