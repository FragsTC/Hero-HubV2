// Two parts the legacy pages drew with string helpers, in React, for the pages that moved over with their class names
// kept (Weekly summary, Products, Forms):
//   <HqEmpty icon title text compact card action={{ label, onClick, plus }} />  the same markup as window.hqEmpty (js/icons.js)
//   <PageHero html={window.hqHero(...)} />  the phone page header (js/page-hero.js). It arrives with motion once; the
//   header's own CSS entrance stays off (pgh-still / pgx-still are added here), so motion is the only thing moving it.
import React from 'react';
import * as m from 'motion/react-m';

const ghostRow = <div className="hq-empty-gr"><i /><div><s /><s /></div></div>;
export function HqEmpty({ title, text, compact, card, inline, action, id }) {
  return (
    <div className={'hq-empty' + (card ? ' is-card' : '') + (compact ? ' is-compact' : '') + (inline ? ' is-inline' : '')} id={id}>
      <div className="hq-empty-ghost" aria-hidden="true">{ghostRow}{ghostRow}</div>
      <div className="hq-empty-body">
        {title && <strong className="hq-empty-t">{title}</strong>}
        {text && <p className="hq-empty-s">{text}</p>}
        {action && action.label && (
          <button type="button" className="hq-empty-btn" onClick={action.onClick}>
            {action.plus !== false && <svg className="hh-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>}
            <span>{action.label}</span>
          </button>
        )}
      </div>
    </div>
  );
}

const EASE = [0.2, 0.8, 0.2, 1];
export function stillHero(html) {
  return String(html || '').replace(/<section class="pgh/, '<section class="pgh pgh-still pgx-still');
}
export const PageHero = React.forwardRef(function PageHero({ html, className, onClick }, ref) {
  if (!html) return null;
  return <m.div ref={ref} className={'r-hero' + (className ? ' ' + className : '')} onClick={onClick}
    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.34, ease: EASE }} dangerouslySetInnerHTML={{ __html: stillHero(html) }} />;
});
