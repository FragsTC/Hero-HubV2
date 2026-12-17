// Small parts the On-Time page is built from. Motion: transform and opacity only, springs, nothing on a loop, no blur;
// MotionConfig reducedMotion="user" (index.jsx) gives people who ask for less motion the end state straight away.
// No pills: tags, chips and buttons are 6 to 8 px rectangles.
import React, { useEffect, useRef, useState } from 'react';
import * as m from 'motion/react-m';
import { Icon, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';

export { Icon, SPRING };
const TAP = { scale: 0.97 };

// A status tag: one small square dot and words.
export function Tag({ tone, children, ...rest }) {
  return <span className={'ro-tag' + (tone ? ' is-' + tone : '')} {...rest}><i aria-hidden="true" />{children}</span>;
}
export function Btn({ kind = 'ghost', icon, children, onClick, disabled, busy, className, ...rest }) {
  return (
    <m.button type="button" className={'rh-btn ro-btn is-' + kind + (className ? ' ' + className : '')} onClick={onClick} disabled={disabled || busy}
      whileTap={disabled || busy ? undefined : TAP} transition={SPRING} aria-busy={busy || undefined} {...rest}>
      {icon && <Icon name={icon} size={16} />}<span>{children}</span>
    </m.button>
  );
}
// Tabs along a hairline; the underline is one element that slides to the chosen tab.
export function Tabs({ tabs, value, onChange, label }) {
  const box = useRef(null);
  const key = e => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!dir) return;
    e.preventDefault();
    const i = tabs.findIndex(t => t.id === value), n = tabs[(i + dir + tabs.length) % tabs.length];
    onChange(n.id);
    const b = box.current && box.current.querySelector('[data-ro-tab="' + n.id + '"]'); if (b) b.focus();
  };
  return (
    <div ref={box} className="ro-tabs" role="tablist" aria-label={label} onKeyDown={key}>
      {tabs.map(t => {
        const on = t.id === value;
        return (
          <button key={t.id} type="button" role="tab" id={'ro-tab-' + t.id} aria-selected={on} aria-controls="ro-panel" tabIndex={on ? 0 : -1}
            className={'ro-tab' + (on ? ' is-on' : '')} data-ro-tab={t.id} onClick={() => onChange(t.id)}>
            {t.label}
            {on && <m.span layoutId="ro-tab-line" className="ro-tab-line" transition={SPRING} />}
          </button>
        );
      })}
    </div>
  );
}
// Back / label / forward, plus a way home ("Today", "This month").
export function StepNav({ label, onStep, home, onHome, what, children }) {
  return (
    <div className="ro-bar">
      <div className="ro-nav" role="group" aria-label={what}>
        <m.button type="button" className="ro-ib" onClick={() => onStep(-1)} aria-label={'Previous ' + what.toLowerCase()} whileTap={TAP} transition={SPRING}><Icon name="chevron-left" size={18} /></m.button>
        <span className="ro-navl" aria-live="polite" data-ro-navl>{label}</span>
        <m.button type="button" className="ro-ib" onClick={() => onStep(1)} aria-label={'Next ' + what.toLowerCase()} whileTap={TAP} transition={SPRING}><Icon name="chevron-right" size={18} /></m.button>
        {home && <Btn kind="text" onClick={onHome}>{home}</Btn>}
      </div>
      {children && <div className="ro-bar-end">{children}</div>}
    </div>
  );
}
// An on/off switch: a real checkbox underneath, a square-cornered track, the knob slides with a transform.
export function Switch({ checked, onChange, disabled, children, ...rest }) {
  return (
    <label className={'ro-switch' + (checked ? ' is-on' : '') + (disabled ? ' is-off' : '')}>
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={e => onChange(e.target.checked)} {...rest} />
      <span className="ro-sw" aria-hidden="true"><m.i animate={{ x: checked ? 16 : 0 }} transition={SPRING} /></span>
      <span>{children}</span>
    </label>
  );
}
// Pick one: rectangles in a row (radio group).
export function Choice({ options, value, onChange, label, name }) {
  return (
    <div className="rc-chips ro-choice" role="radiogroup" aria-label={label}>
      {options.map(([id, text]) => (
        <m.button key={id} type="button" role="radio" aria-checked={value === id} aria-pressed={value === id} className="rc-chip" data-ro-pick={name + ':' + id}
          onClick={() => onChange(id)} whileTap={TAP} transition={SPRING}>{text}</m.button>
      ))}
    </div>
  );
}
export function Field({ label, hint, children, id }) {
  return <label className="rc-field ro-field" htmlFor={id}><span>{label}</span>{children}{hint && <small className="ro-hint">{hint}</small>}</label>;
}
export function Alert({ tone = 'pri', icon, children, ...rest }) {
  return <div className={'ro-alert is-' + tone} role={tone === 'bad' ? 'alert' : 'note'} {...rest}><Icon name={icon || (tone === 'pri' ? 'info' : 'alert-triangle')} size={18} /><div>{children}</div></div>;
}
export function Empty({ icon = 'calendar-event', title, children, action }) {
  return <div className="ro-empty"><Icon name={icon} size={22} /><div><b>{title}</b>{children && <p>{children}</p>}{action}</div></div>;
}
export function Skeleton({ rows = 3 }) {
  return <div className="ro-skel" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }).map((_, i) => <span key={i} />)}</div>;
}
export function Failed({ what, onRetry }) {
  return (
    <div className="ro-failed">
      <Alert tone="bad">Couldn’t load {what}. {navigator.onLine === false ? 'You’re offline.' : 'Check your connection and try again.'}</Alert>
      <Btn icon="refresh" onClick={onRetry}>Try again</Btn>
    </div>
  );
}
export function Av({ name, off }) {
  const s = String(name || '?').trim().split(/\s+/), t = ((s[0] || '?')[0] + (s.length > 1 ? s[s.length - 1][0] : '')).toUpperCase();
  return <span className={'ro-av' + (off ? ' is-off' : '')} aria-hidden="true">{t}</span>;
}
// A list item that settles in once (opacity and a short rise), never again.
export function Arrive({ as = 'li', i = 0, children, ...rest }) {
  const C = m[as];
  return <C initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={Object.assign({}, SPRING, { delay: Math.min(i, 8) * 0.025 })} {...rest}>{children}</C>;
}

// The last value that was set, so a closing sheet keeps its words while it slides away.
export function useLast(v) { const r = useRef(v); if (v) r.current = v; return r.current; }

// A sheet with Cancel and the main action. `run` answers true (close) or false (stay open).
export function TaskSheet({ open, title, onClose, actions, children, wide }) {
  const [busy, setBusy] = useState('');
  useEffect(() => { if (!open) setBusy(''); }, [open]);
  async function go(a) {
    if (busy) return;
    setBusy(a.label);
    let ok = false;
    try { ok = await a.run(); } catch (e) { ok = false; }
    setBusy('');
    if (ok !== false) onClose();
  }
  return (
    <Sheet open={open} title={title} onClose={onClose} wide={wide} className="ro-layer"
      footer={<div className="rc-acts ro-acts">
        <Btn kind="ghost" onClick={onClose}>Cancel</Btn>
        {(actions || []).map(a => <Btn key={a.label} kind={a.kind || 'primary'} busy={busy === a.label} disabled={!!busy && busy !== a.label} onClick={() => go(a)}>{busy === a.label ? 'Saving…' : a.label}</Btn>)}
      </div>}>
      <div className="rc-form ro-form">{children}</div>
    </Sheet>
  );
}
// "Are you sure?" in the app's own sheet (no browser dialog).
export function Confirm({ ask: open, onClose }) {
  const ask = useLast(open);
  return (
    <TaskSheet open={!!open} title={ask ? ask.title : ''} onClose={onClose}
      actions={ask ? [{ label: ask.ok, kind: ask.danger ? 'danger' : 'primary', run: ask.run }] : []}>
      {ask && <p className="ro-p" data-ro-confirm>{ask.text}</p>}
    </TaskSheet>
  );
}
