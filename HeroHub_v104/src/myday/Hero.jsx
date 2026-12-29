// Phones: the blue page header every phone page opens on (the same markup as window.hqHero in js/page-hero.js, so
// its search and bell buttons, the outbox button and the Christmas theme work as on every other page), drawn in
// React so its step bars and clock can move with Motion. The four steps fill as you go; once your day is started it
// shows a check ring and a clock that keeps counting (the text changes each second; nothing loops).
import React, { useEffect, useState } from 'react';
import * as m from 'motion/react-m';
import { Icon, SPRING } from '../home/ui/index.jsx';
import { clockSince } from './data.js';

function unread() { try { return window.hhNotify && typeof window.hhNotify.unread === 'function' ? window.hhNotify.unread() : 0; } catch (e) { return 0; } }

export function Hero({ icon, sub, children }) {
  const n = unread();
  return (
    <m.section className="pgh myd-hero myr-hero" aria-label="My Day" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
      <div className="pgh-notch">
        <button type="button" className="pgh-rb" data-pgh="search" aria-label="Search"><Icon name="search" size={20} /></button>
        <button type="button" className="pgh-rb" data-pgh="bell" aria-label={'Notifications' + (n ? ', ' + n + ' unread' : '')}><Icon name="bell" size={20} /><i className="pgh-dot" hidden={!n} /></button>
      </div>
      <div className="pgh-who">
        <span className="pgh-ic" aria-hidden="true"><Icon name={icon} size={22} /></span>
        <div className="pgh-tt"><h1 className="pgh-title">My Day</h1>{sub ? <span className="pgh-subt">{sub}</span> : null}</div>
      </div>
      {children}
    </m.section>
  );
}

// The big line under the title; it rises in when it changes (a new step).
export function Big({ children }) {
  return <m.div key={String(children)} className="pgh-big md-hbig is-say" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>{children}</m.div>;
}

// Four bars: done ones full, the current one a third, the rest empty. Each moves from where it was.
export function HeroSteps({ names, short, step }) {
  return (
    <ol className="md-hsteps myr-hsteps" aria-label={'Step ' + step + ' of ' + names.length}>
      {names.map((nm, i) => {
        const k = i + 1, c = k < step ? 'dn' : k === step ? 'cur' : '';
        return (
          <li key={nm} className={c} aria-current={k === step ? 'step' : undefined}>
            <i><m.b initial={false} animate={{ scaleX: k < step ? 1 : k === step ? 0.35 : 0 }} transition={SPRING} /></i>
            <small>{short[i] || nm}</small>
          </li>
        );
      })}
    </ol>
  );
}

export function LiveClock({ since, line }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [since]);
  return (
    <div className="md-hclk">
      <svg className="md-ring myr-ring" viewBox="0 0 64 64" aria-hidden="true">
        <m.circle cx="32" cy="32" r="29" transform="rotate(-90 32 32)" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, delay: 0.1, ease: 'easeOut' }} />
        <m.path d="m21 33 8 8 15-17" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4, delay: 0.7, ease: 'easeOut' }} />
      </svg>
      <div><div className="pgh-big md-hbig" id="md-hclk" role="timer">{clockSince(since)}</div><div className="pgh-sub">{line}</div></div>
    </div>
  );
}
