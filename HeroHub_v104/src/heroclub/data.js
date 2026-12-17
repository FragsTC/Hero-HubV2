// Everything the Hero Club page reads. The plans (PLANS), the picks, the custom quote's sums (hcCustomQuote) and the
// talking points stay in js/app.js (window.hqHeroClub); the personal quote pages stay in js/hc-quotes.js
// (window.hqHcQuotes). Both say hq:heroclub-changed when there is something new; this file only reads them.
import { useSyncExternalStore } from 'react';

export const CHANGED = 'hq:heroclub-changed';
export const H = () => window.hqHeroClub || null;
export const P = () => window.hqHcQuotes || null;
export const TIERS = ['bronze', 'silver', 'gold'];

let ver = 0;
const subs = new Set();
let wired = false;
function wire() {
  if (wired) return; wired = true;
  const bump = () => { ver++; subs.forEach(fn => { try { fn(); } catch (e) { /* keep going */ } }); };
  document.addEventListener(CHANGED, bump);
  // The manager check reads the signed-in person.
  window.addEventListener('hh:signed-in', bump);
}
export function useVersion() {
  wire();
  return useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn); }, () => ver);
}
export const fmt = n => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');
export const SIZES = [['small', 'Small', 'Under 2,500 sq ft'], ['medium', 'Medium', '2,501 – 3,500 sq ft'], ['large', 'Large', 'Over 3,500 sq ft']];
export const SIZE_LABEL = { small: 'Small home (under 2,500 sq ft)', medium: 'Medium home (2,501–3,500 sq ft)', large: 'Large home (over 3,500 sq ft)' };
export const OFF = { bronze: 5, silver: 10, gold: 15 };
// The house drawings the previous page used for each size.
export const HOUSES = {
  small: '<path class="b" d="M14 22h12v12H14z"/><path d="M11.5 23.5L20 15l8.5 8.5z"/><path d="M18.5 28h3v6h-3z"/>',
  medium: '<path class="b" d="M10 20h20v14H10z"/><path d="M7.5 21.5L20 10l12.5 11.5z"/><path d="M18 27h4v7h-4zM12.5 24h4v3.5h-4zM23.5 24h4v3.5h-4z"/>',
  large: '<path class="b" d="M6 17h28v17H6z"/><path d="M27 8h3v6h-3z"/><path d="M3.5 18.5L20 5l16.5 13.5z"/><path d="M18 27h4v7h-4zM9 21h4.5v3.5H9zM26.5 21h4.5v3.5h-4.5zM9 27.5h4.5V31H9zM26.5 27.5h4.5V31h-4.5z"/>'
};
