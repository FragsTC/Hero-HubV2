// Re-renders a React page whenever one of the legacy files says its data changed (a document event). The page then
// reads that file's state() again, so nothing is copied or kept twice.
import { useEffect, useState } from 'react';

export function useTick(names) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let t = 0;
    // A burst of events (a save fires several) is one render.
    const f = () => { if (t) return; t = requestAnimationFrame(() => { t = 0; setN(x => x + 1); }); };
    names.forEach(e => document.addEventListener(e, f));
    return () => { names.forEach(e => document.removeEventListener(e, f)); if (t) cancelAnimationFrame(t); };
  }, [names.join('|')]);
  return n;
}

// True while a legacy screen is the one showing (the app marks it .active).
export function useScreenOpen(el) {
  const [open, setOpen] = useState(() => !!(el && el.classList.contains('active')));
  useEffect(() => {
    if (!el) return undefined;
    const mo = new MutationObserver(() => setOpen(el.classList.contains('active')));
    mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    setOpen(el.classList.contains('active'));
    return () => mo.disconnect();
  }, [el]);
  return open;
}
