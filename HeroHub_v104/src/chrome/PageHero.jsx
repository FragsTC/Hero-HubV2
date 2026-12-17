// Phones and small tablets: the blue page header each page opens on, drawn in React for the React pages. Same markup
// and classes as window.hqHero in js/page-hero.js (which stays for the older pages), so css/page-hero.css, the search
// and bell buttons in its corner, the outbox button that steps into that corner, and the Christmas theme all work.
// It slides in once when it first shows (transform and opacity, Motion), and redraws after that never replay it.
// The bell's unread dot follows the count live.
//
//   <PageHero icon title sub cls tone label body />   body is an HTML string (the same as hqHero's), or pass children.
import React, { useEffect, useState } from 'react';
import * as m from 'motion/react-m';
import { useLegacy, SPRING } from './store.js';

function unread() { try { return window.hhNotify && typeof window.hhNotify.unread === 'function' ? window.hhNotify.unread() : 0; } catch (e) { return 0; } }
function Ic({ name, size }) {
  const h = typeof window.hhIcon === 'function' ? window.hhIcon(name, size) : '';
  return <i style={{ display: 'contents' }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: h }} />;
}

// A page often swaps its loading header for the loaded one; that swap shouldn't replay the slide-in.
const gone = {};
export function PageHero({ icon, title, sub, cls, tone, label, body, children, className }) {
  const n = useLegacy(unread);
  const [still] = useState(() => Date.now() - (gone[title] || 0) < 800);
  useEffect(() => () => { gone[title] = Date.now(); }, [title]);
  const hero = (
    <m.section className={'pgh pgh-still' + (tone === 'dark' ? ' is-dark' : '') + (cls ? ' ' + cls : '')} aria-label={label || title || ''}
      data-hq-hero="" initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
      <div className="pgh-notch">
        <button type="button" className="pgh-rb" data-pgh="search" aria-label="Search"><Ic name="search" size={20} /></button>
        <button type="button" className="pgh-rb" data-pgh="bell" aria-label={'Notifications' + (n ? ', ' + n + ' unread' : '')}><Ic name="bell" size={20} /><i className="pgh-dot" hidden={!n} /></button>
      </div>
      <div className="pgh-who">
        {icon ? <span className="pgh-ic" aria-hidden="true"><Ic name={icon} size={22} /></span> : null}
        <div className="pgh-tt"><h1 className="pgh-title">{title}</h1>{sub != null && sub !== '' ? <span className="pgh-subt">{sub}</span> : null}</div>
      </div>
      {body ? <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: body }} /> : null}
      {children}
    </m.section>
  );
  return className ? <div className={className}>{hero}</div> : hero;
}

// Drop-in for the pages that used dangerouslySetInnerHTML with window.hqHero(o): same o, same wrapper class.
export function HeroFrom({ o, className }) {
  if (!o) return null;
  return <PageHero {...o} className={className} />;
}
