// Small parts shared by the Leaderboard and Points pages.
import React from 'react';
import * as m from 'motion/react-m';
import { Icon, SOFT, SPRING } from '../home/ui/index.jsx';

export const cardIn = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: SOFT } };
export const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };

export function Section({ className, title, icon, end, children, label }) {
  return (
    <m.section className={'rh-card rp-card ' + className} aria-label={label || title} variants={cardIn} transition={SPRING}>
      {title && (
        <header className="rh-card-head">
          <div className="rh-card-title">{icon && <Icon name={icon} size={20} />}<h2>{title}</h2></div>
          {end}
        </header>
      )}
      {children}
    </m.section>
  );
}

// Initials from letters only (markup, brackets and punctuation are dropped first). Grey circles, as on Checks.
export function initials(name) {
  return String(name || '').trim().split(/\s+/).map(x => x.replace(/[^\p{L}]+/gu, '')).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase() || '?';
}
export function Av({ name, big }) {
  return <span className={'rp-av' + (big ? ' is-big' : '')} aria-hidden="true">{initials(name)}</span>;
}

export const CROWN = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor" /></svg>;

// Places moved since the last period: ▲ green, ▼ red, New. Nothing for the same place.
export function Move({ mv, period }) {
  if (mv === 'new') return <span className="rp-mv is-new" title="New this period">New</span>;
  if (typeof mv !== 'number' || !mv) return null;
  const up = mv > 0, k = Math.abs(mv), say = (up ? 'Up ' : 'Down ') + k + ' since last ' + period;
  return <span className={'rp-mv ' + (up ? 'is-up' : 'is-dn')} title={say} aria-label={say}>{(up ? '▲' : '▼') + k}</span>;
}

export function Empty({ title, text, action }) {
  return (
    <div className="rp-empty">
      <b>{title}</b>
      {text && <small>{text}</small>}
      {action && <button type="button" className="rh-btn is-ghost" onClick={action.run}><Icon name="plus" size={15} /><span>{action.label}</span></button>}
    </div>
  );
}
export function Placeholder({ rows = 3 }) {
  return <div className="rp-loading" aria-label="Loading">{Array.from({ length: rows }).map((_, i) => <span key={i} style={{ width: (90 - i * 16) + '%' }} />)}</div>;
}
// The link to the guide. data-hq-points is what js/page-points.js listens for, so it opens #points the usual way.
export function PointsLink({ children = 'How points work' }) {
  return <a className="rh-link rp-plink" href="#points" data-hq-points>{children}<Icon name="chevron-right" size={16} /></a>;
}
