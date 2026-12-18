// The Residential Quote's own line icons (the same drawings js/page-quote.js used), for the services and actions the
// app's icon set has no picture for.
import React from 'react';

const IC = {
  window: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 3v18M4 12h16"/>',
  screen: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 7.5h16M4 12h16M4 16.5h16M8 3v18M12 3v18M16 3v18" opacity=".45"/>',
  sill: '<rect x="5" y="3" width="14" height="14" rx="1.5"/><path d="M12 3v14M5 10h14M3 20h18" /><path d="M3 20l2-3h14l2 3" opacity=".6"/>',
  grid: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M9.3 3v18M14.7 3v18"/>',
  storm: '<rect x="3" y="2.5" width="18" height="19" rx="2"/><rect x="6.5" y="6" width="11" height="12" rx="1" opacity=".6"/>',
  sky: '<path d="M2.5 13L12 4.5l9.5 8.5"/><path d="M9 8.6l3-2.6 3 2.6v3.4H9z"/><path d="M5 11v9.5h14V11"/>',
  solar: '<path d="M4.5 18l3-12h9l3 12z"/><path d="M5.8 12h12.4M12 6v12M3 21h18"/>',
  porch: '<path d="M3 10.5L12 4l9 6.5"/><path d="M5 9v11h14V9"/><path d="M9 20v-6h6v6M9 17h6" opacity=".6"/>',
  gutter: '<path d="M3 8h18"/><path d="M4 8v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M17 13v5a2 2 0 0 0 2 2h1"/>',
  guard: '<path d="M3 8h18"/><path d="M4 8v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M7 5.5l1 2.5M11 5l.5 3M15 5.5l-.5 2.5M18.5 6L17 8" opacity=".6"/>',
  house: '<path d="M3 11L12 4l9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-5h4v5"/>',
  drops: '<path d="M8 3.5S4.5 8 4.5 10.5a3.5 3.5 0 0 0 7 0C11.5 8 8 3.5 8 3.5z"/><path d="M16.5 10.5S13 15 13 17.5a3.5 3.5 0 0 0 7 0c0-2.5-3.5-7-3.5-7z"/>',
  roof: '<path d="M2 13L12 5l10 8"/><path d="M5 11V6h2.5v3"/><path d="M6 16h12M8 19.5h8" opacity=".6"/>',
  send: '<path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4z"/>',
  print: '<path d="M6 9V3h12v6"/><path d="M6 18H4.5A1.5 1.5 0 0 1 3 16.5v-5A2.5 2.5 0 0 1 5.5 9h13a2.5 2.5 0 0 1 2.5 2.5v5a1.5 1.5 0 0 1-1.5 1.5H18"/><rect x="6" y="14" width="12" height="7" rx="1"/>',
  save: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3l-5.5 2.9 1-6.2L3 9.6l6.2-.9z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4" opacity=".6"/>'
};
export function QIcon({ n, size = 22 }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: IC[n] || '' }} />;
}
