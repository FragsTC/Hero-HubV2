// The blue page header phones show (window.hqHero, js/page-hero.js), drawn from React. The header is the app's own
// HTML (search, bell and account buttons work through js/page-hero.js's own click handling); `onPick` gets clicks on
// anything inside it marked data-ph="<what>", so a page can put its own buttons in the body.
import React from 'react';

export function PageHero({ o, onPick, className }) {
  if (typeof window.hqHero !== 'function') return null;
  const click = onPick ? e => {
    const t = e.target.closest && e.target.closest('[data-ph]');
    if (t) onPick(t.getAttribute('data-ph'), t, e);
  } : undefined;
  return <div className={'hq-rhero' + (className ? ' ' + className : '')} onClick={click} dangerouslySetInnerHTML={{ __html: window.hqHero(o) }} />;
}
export function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
