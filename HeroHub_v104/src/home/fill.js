// Tops up short rows of the Home grid on wide monitors.
// The grid packs cards "dense": each card takes the first row with room for it. When a row still ends short (a lone
// Small under a full row, say), its widest card is stretched to take the spare columns, so wide screens show no holes.
// The numbers (columns, and how many a Small / Medium / Large takes) come from the CSS custom properties on .rh-grid,
// so the stylesheet stays the one place that decides the layout. Laptops (12 columns, 4 / 8 / 12) are left alone.
import { useLayoutEffect } from 'react';

function num(cs, name) { const n = parseInt(cs.getPropertyValue(name), 10); return n > 0 ? n : 0; }

export function plan(sizes, cols, span) {
  // First fit, which is what "dense" does when every card is one row tall. Returns the stretched span per card, or 0.
  // The spare columns go to the widest card in the row (the later one on a tie): a Medium has more to show with extra
  // room than a Small does.
  const rows = [];
  sizes.forEach((sz, i) => {
    const w = Math.min(cols, span[sz] || cols);
    let r = rows.find(x => cols - x.used >= w);
    if (!r) { r = { used: 0, pick: -1, pickW: 0 }; rows.push(r); }
    r.used += w;
    if (w >= r.pickW) { r.pick = i; r.pickW = w; }
  });
  const out = sizes.map(() => 0);
  rows.forEach(r => { if (r.used < cols && r.pick >= 0) out[r.pick] = r.pickW + (cols - r.used); });
  return out;
}

export function useFill(grid) {
  useLayoutEffect(() => {
    if (!grid) return undefined;
    let raf = 0;
    const run = () => {
      raf = 0;
      const cards = Array.prototype.filter.call(grid.children, c => c.hasAttribute('data-rh-card'));
      const cs = getComputedStyle(grid);
      const cols = num(cs, '--rh-cols'), span = { s: num(cs, '--rh-s'), m: num(cs, '--rh-m'), l: num(cs, '--rh-l') };
      const wide = cols > 0 && !(cols === 12 && span.s === 4);   // phones, tablets and laptops keep their plain grid
      // A card marked rh-full (the Scorecard: one short strip of stats) takes the whole row at Large instead of sharing it.
      span.full = cols;
      const fill = wide ? plan(cards.map(c => (c.classList.contains('rh-full') && c.getAttribute('data-rh-size') === 'l' ? 'full' : c.getAttribute('data-rh-size'))), cols, span) : [];
      cards.forEach((c, i) => {
        const v = fill[i] ? String(fill[i]) : '';
        if ((c.style.getPropertyValue('--rh-fill') || '') !== v) { if (v) c.style.setProperty('--rh-fill', v); else c.style.removeProperty('--rh-fill'); }
      });
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(run); };
    run();
    // Cards come and go with their data, and a size change is an attribute on the card.
    const mo = new MutationObserver(ask); mo.observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-rh-size'] });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(ask) : null; if (ro) ro.observe(grid);
    return () => { mo.disconnect(); if (ro) ro.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [grid]);
}
