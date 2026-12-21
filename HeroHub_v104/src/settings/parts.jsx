// The pieces every Settings section is drawn from. They keep the previous page's class names (st-*, pc-*, fx-*), so
// css/page-settings.css, css/pgx-work.css and css/pp-cards-admin.css still style them and the page looks the same.
import React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { SPRING } from '../home/ui/index.jsx';

// An icon from the app's set (js/icons.js), drawn straight into its parent like the previous page did.
export function Ic({ name, size = 20 }) {
  const html = typeof window.hhIcon === 'function' ? window.hhIcon(name, size) : '';
  return <span className="rst-i" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
// Two tile icons the shared set doesn't have (Face ID, the bell list's speaker).
const TILE = {
  face: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 10v.01M15 10v.01M9.5 15a3.5 3.5 0 0 0 5 0',
  news: 'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13'
};
function TileIc({ name }) {
  if (TILE[name]) return <svg className="st-tsvg" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={TILE[name]} /></svg>;
  return <Ic name={name} size={21} />;
}

const TONE = { warning: 'y', primary: 'b', secondary: 'b', success: 'g', error: 'p' };
// One section: a small label on top, an optional headline and line, then its rows.
export function Section({ id, tone, title, sub, head, phone, children, className }) {
  return (
    <section className={'pc pc-' + (TONE[tone] || tone || 'b') + ' st-sec' + (className ? ' ' + className : '')} id={'st-' + id} aria-labelledby={'st-' + id + '-t'} data-rst-sec={id}>
      <div className="pc-top st-sec-top"><h3 className="pc-l" id={'st-' + id + '-t'}>{title}</h3></div>
      {head != null && <div className="pc-h">{head}</div>}
      {sub && (head != null || !phone) && <p className="pc-s">{sub}</p>}
      <div className="pc-rows st-rows">{children}</div>
    </section>
  );
}
// A row: label and help on the left, the control on the right. On phones a row can carry a coloured icon tile.
export function Row({ label, help, children, extra, tile, phone }) {
  const t = phone && tile;
  return (
    <div className={'st-row' + (t ? ' has-tile' : '') + (extra ? ' ' + extra : '')}>
      {t && <span className={'st-tile is-' + tile[1]} aria-hidden="true"><TileIc name={tile[0]} /></span>}
      <div className="st-row-l"><strong>{label}</strong>{help ? <span>{help}</span> : null}</div>
      {children != null && children !== false && <div className="st-row-c">{children}</div>}
    </div>
  );
}
// An on/off switch (the app's sb-switch). It gives a little under the finger.
export function Switch({ on, onChange, label, disabled, busy }) {
  return (
    <m.button type="button" role="switch" className={'sb-switch st-sw' + (on ? ' is-on' : '')} aria-checked={!!on} aria-label={label} aria-busy={busy || undefined}
      disabled={disabled} onClick={() => onChange(!on)} whileTap={disabled ? undefined : { scale: 0.94 }} transition={SPRING}><span /></m.button>
  );
}
// A button in the previous page's style (fx-btn), pressing in a little when tapped.
export function Btn({ children, onClick, kind, icon, disabled, label, type = 'button', className }) {
  return (
    <m.button type={type} className={'fx-btn' + (kind ? ' ' + kind : '') + (className ? ' ' + className : '')} onClick={onClick} disabled={disabled} aria-label={label}
      whileTap={disabled ? undefined : { scale: 0.97 }} transition={SPRING}>
      {icon && <Ic name={icon} size={18} />}{children}
    </m.button>
  );
}
// A line that fades in when it appears and out when it goes (errors, notes).
export function Note({ text, className, role }) {
  return (
    <AnimatePresence initial={false}>
      {text && <m.p key={text} className={className} role={role} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>{text}</m.p>}
    </AnimatePresence>
  );
}
export function initialsOf(n) { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
export function snack(msg, kind) { if (window.hhSnack) window.hhSnack(msg, { kind: kind || 'ok' }); else if (window.hhNotice) window.hhNotice(msg, kind === 'error' ? 'error' : 'success'); }
