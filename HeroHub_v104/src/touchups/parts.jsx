// Small parts the Touch-Ups pages share. Square-ish shapes (6 to 10px corners, never pills), the app's tokens, motion
// only on something that just happened: a row arriving, a section opening, the month in the date picker turning.
import React, { useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Icon, SPRING } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { key, today, fmtLong } from './data.js';

// A status word with a small square dot: Overdue, Scheduled, Our miss.
export function Tag({ tone, children }) {
  return <span className={'rtu-st' + (tone ? ' is-' + tone : '')}><i aria-hidden="true" />{children}</span>;
}
// Grey initials circles for the crew (Tim dislikes pastel circles).
export function Crew({ names, max = 3 }) {
  const list = (names || []).filter(Boolean);
  if (!list.length) return <span className="rtu-mute">No crew set</span>;
  return (
    <span className="rtu-avs" aria-label={'Crew: ' + list.join(', ')} title={list.join(', ')}>
      {list.slice(0, max).map((n, i) => <span key={i} className="rtu-av" aria-hidden="true">{initials(n)}</span>)}
      {list.length > max && <span className="rtu-av is-more" aria-hidden="true">+{list.length - max}</span>}
    </span>
  );
}
export function initials(n) { const p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }

// The one segmented switch (Home's HaloToggleGroup): 10px corners, the highlight slides with a transform.
export function Seg({ id, label, value, options, onChange }) {
  return <HaloToggleGroup id={'rtu-' + id} label={label} value={value} onChange={onChange} options={options.map(o => ({ id: o[0], label: o[1], n: o[2] }))} />;
}

// A section with a header you can fold. The body fades and settles in when it opens.
export function Section({ id, title, count, tone, sub, tools, folded, onFold, children }) {
  return (
    <section className={'rtu-sec is-' + id} data-rtu-sec={id} aria-label={title}>
      <div className="rtu-gh">
        <button type="button" className="rtu-fold" aria-expanded={!folded} onClick={onFold}>
          <m.span className="rtu-chev" animate={{ rotate: folded ? -90 : 0 }} transition={SPRING}><Icon name="chevron-down" size={16} /></m.span>
          <i className={'rtu-gdot is-' + (tone || 'pri')} />
          <h2>{title}</h2>
          {count > 0 && <span className="rtu-gn">{count}</span>}
          {sub && <small className="rtu-gs">{sub}</small>}
        </button>
        {tools && !folded && <div className="rtu-gtools">{tools}</div>}
      </div>
      <AnimatePresence initial={false}>
        {!folded && (
          <m.div key="b" className="rtu-sec-body" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.15, ease: 'easeOut' }}>
            {children}
          </m.div>
        )}
      </AnimatePresence>
    </section>
  );
}

// Choice buttons in a form: one (radio) or several (checkbox).
export function Opts({ id, label, list, value, multi, onChange, icons, labelledBy }) {
  const on = k => (multi ? (value || []).indexOf(k) >= 0 : value === k);
  const flip = k => {
    if (multi) onChange(on(k) ? value.filter(x => x !== k) : (value || []).concat([k]));
    else onChange(on(k) && !multi ? '' : k);
  };
  return (
    <div className="rtu-opts" id={id} role={multi ? 'group' : 'radiogroup'} aria-label={labelledBy ? undefined : label} aria-labelledby={labelledBy}>
      {list.map(x => (
        <m.button key={x[0]} type="button" className={'rtu-opt' + (on(x[0]) ? ' is-on' : '')} role={multi ? 'checkbox' : 'radio'} aria-checked={on(x[0])} data-v={x[0]}
          onClick={() => flip(x[0])} whileTap={{ scale: 0.97 }} transition={SPRING}>
          {x.lead}
          {icons && x[2] && <Icon name={x[2]} size={16} />}
          <span>{x[1]}</span>
        </m.button>
      ))}
    </div>
  );
}

export function Field({ label, req, hint, children, className }) {
  return (
    <label className={'rtu-field' + (className ? ' ' + className : '')}>
      <span className="rtu-fl">{label}{req && <i className="rtu-req" aria-hidden="true"> *</i>}{hint && <small>{hint}</small>}</span>
      {children}
    </label>
  );
}

// A date in the app's own month calendar (not the browser's). value / onChange use YYYY-MM-DD; '' is no date.
export function DateField({ id, label, value, onChange, min, max, placeholder, onBad }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rtu-datef">
      <span className="rtu-fl" id={id + '-lab'}>{label}</span>
      <button type="button" id={id} className={'rtu-dbtn' + (value ? '' : ' is-empty')} aria-haspopup="dialog" aria-expanded={open} aria-labelledby={id + '-lab ' + id} data-value={value || ''}
        onClick={() => setOpen(o => !o)}>
        <Icon name="calendar-event" size={16} /><span>{value ? fmtLong(value) : (placeholder || 'Pick a day')}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <m.div key="cal" className="rtu-calbox" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.15, ease: 'easeOut' }}>
            <Month value={value} min={min} max={max} onPick={k => {
              if (min && k < min) { if (onBad) onBad('Pick today or a later day.'); return; }
              if (max && k > max) { if (onBad) onBad('The job can’t be in the future.'); return; }
              onChange(k); setOpen(false);
            }} />
            {value && <button type="button" className="rtu-link rtu-clear" onClick={() => { onChange(''); setOpen(false); }}>Clear date</button>}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const WD = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
function Month({ value, min, max, onPick }) {
  const start = value || today();
  const [ym, setYm] = useState(() => start.slice(0, 7));
  const [dir, setDir] = useState(0);
  const cells = useMemo(() => {
    const [y, mo] = ym.split('-').map(Number), d1 = new Date(y, mo - 1, 1, 12), lead = (d1.getDay() + 6) % 7, n = new Date(y, mo, 0).getDate(), out = [];
    for (let i = 0; i < lead; i++) out.push(null);
    for (let d = 1; d <= n; d++) out.push(key(new Date(y, mo - 1, d, 12)));
    return out;
  }, [ym]);
  const step = s => { const [y, mo] = ym.split('-').map(Number), d = new Date(y, mo - 1 + s, 1, 12); setDir(s); setYm(key(d).slice(0, 7)); };
  const title = new Date(ym + '-01T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const t = today();
  return (
    <div className="rtu-cal" role="group" aria-label={title}>
      <div className="rtu-cal-h">
        <button type="button" className="rtu-icon" onClick={() => step(-1)} aria-label="Previous month" data-rtu-step="-1"><Icon name="chevron-left" size={18} /></button>
        <b aria-live="polite">{title}</b>
        <button type="button" className="rtu-icon" onClick={() => step(1)} aria-label="Next month" data-rtu-step="1"><Icon name="chevron-right" size={18} /></button>
      </div>
      <div className="rtu-cal-wd" aria-hidden="true">{WD.map(w => <span key={w}>{w}</span>)}</div>
      <AnimatePresence initial={false} mode="popLayout">
        <m.div key={ym} className="rtu-cal-g" initial={{ opacity: 0, x: dir * 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -16, transition: { duration: 0.08 } }} transition={{ duration: 0.15, ease: 'easeOut' }}>
          {cells.map((k, i) => k ? (
            <button key={k} type="button" className={'rtu-day' + (k === value ? ' is-on' : '') + (k === t ? ' is-today' : '')} disabled={(min && k < min) || (max && k > max)}
              aria-pressed={k === value} aria-label={fmtLong(k)} data-rtu-day={k} onClick={() => onPick(k)}>{Number(k.slice(8))}</button>
          ) : <span key={'x' + i} />)}
        </m.div>
      </AnimatePresence>
    </div>
  );
}

// A small line of one series, for a row (13 weeks). No bars.
export function Spark({ values, w = 96, h = 22 }) {
  const max = Math.max(1, ...values), n = values.length;
  const pts = values.map((v, i) => (n > 1 ? i / (n - 1) * (w - 4) + 2 : w / 2).toFixed(1) + ',' + (h - 3 - v / max * (h - 6)).toFixed(1)).join(' ');
  return <svg className="rtu-spark" width={w} height={h} viewBox={'0 0 ' + w + ' ' + h} aria-hidden="true"><polyline points={pts} fill="none" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}
