// Small parts the Uniforms page and its sheets share. Square-cornered (6 to 10px), no pills, no blur; motion only on
// something that just happened, and only transform and opacity.
import React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SPRING } from '../home/ui/index.jsx';

export function Tag({ tone, children }) {
  return <span className={'ru-st' + (tone ? ' is-' + tone : '')}><i aria-hidden="true" />{children}</span>;
}
export function Err({ text, id }) {
  return (
    <AnimatePresence initial={false}>
      {text && <m.p key={text} id={id} className="rc-err ru-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}><Icon name="alert-triangle" size={16} />{text}</m.p>}
    </AnimatePresence>
  );
}
export function Field({ label, htmlFor, hint, error, children, id }) {
  return (
    <div className="rc-field ru-field" data-ru-field={id}>
      <label className="ru-fl" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <small className="ru-hint" id={htmlFor + '-hint'}>{hint}</small>}
      <Err text={error} id={htmlFor + '-err'} />
    </div>
  );
}
export function Check({ id, checked, onChange, disabled, children }) {
  return (
    <label className={'ru-check' + (disabled ? ' is-off' : '')} htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <span className="ru-box" aria-hidden="true">
        <AnimatePresence initial={false}>{checked && <m.span key="t" className="ru-tick" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={SPRING}><Icon name="check" size={14} /></m.span>}</AnimatePresence>
      </span>
      <span>{children}</span>
    </label>
  );
}
// A square icon button (move up / down, remove, quantity).
export function IconBtn({ icon, text, label, onClick, disabled, className, ...rest }) {
  return (
    <m.button type="button" className={'ru-ib' + (className ? ' ' + className : '')} aria-label={label} title={label} onClick={onClick} disabled={disabled} whileTap={disabled ? undefined : { scale: 0.92 }} transition={SPRING} {...rest}>
      {icon ? <Icon name={icon} size={18} /> : <span aria-hidden="true">{text}</span>}
    </m.button>
  );
}
export function Foot({ onClose, busy, label, onSave, back, danger, disabled }) {
  return (
    <div className="rc-acts ru-foot">
      <Button kind="ghost" onClick={onClose}>{back || 'Cancel'}</Button>
      <span className={danger ? 'ru-danger' : ''}><Button busy={busy || disabled} onClick={onSave}>{busy ? 'Saving…' : label}</Button></span>
    </div>
  );
}
// A number that rolls to its new value: the old one slides up and out, the new one in. Transform and opacity only.
export function Roll({ value, className }) {
  return (
    <span className={'ru-roll' + (className ? ' ' + className : '')}>
      <AnimatePresence initial={false} mode="popLayout">
        <m.span key={value} initial={{ y: '60%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-60%', opacity: 0 }} transition={SPRING}>{value}</m.span>
      </AnimatePresence>
    </span>
  );
}
export const rowIn = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.12 } } };
