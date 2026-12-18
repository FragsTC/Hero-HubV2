// Search and commands (Ctrl K / Cmd K, "/" outside a field, or the top bar's search): go to any page you can open, run
// a common action, or find a colleague. Same ids and class names as js/layout.js drew; the items, matching, ranking
// and people come from there (window.hqPalette), so the old and new search always agree. No blur behind it.
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { createStore, useStore, icon, call, focus, POP } from './store.js';

const st = createStore({ open: false, id: 0 });
let back = null;
export const palette = {
  open() {
    const P = window.hqPalette, T = window.hqTopbar;
    if (!P || (T && !T.signedIn())) return;
    if (st.get().open) { const i = document.getElementById('m-cmdk-input'); if (i) { i.focus(); i.select(); } return; }
    back = document.activeElement;
    call(() => P.beforeRun());
    st.set({ open: true, id: st.get().id + 1 });
  },
  close(restoreFocus) {
    if (!st.get().open) return;
    st.set({ open: false, id: st.get().id });
    const b = back; back = null;
    if (restoreFocus !== false && b && b.focus && b.isConnected && b !== document.body) focus(b);
    else if (restoreFocus !== false && document.activeElement && document.activeElement.closest && document.activeElement.closest('#m-cmdk')) document.activeElement.blur();
  },
  isOpen() { return st.get().open; }
};
export function usePaletteOpen() { return useSyncExternalStore(st.subscribe, () => st.get().open); }

function Marked({ label, q }) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean), low = label.toLowerCase(), hits = [];
  terms.forEach(t => { const at = low.indexOf(t); if (at >= 0) hits.push([at, at + t.length]); });
  if (!hits.length) return label;
  hits.sort((a, b) => a[0] - b[0]);
  const out = []; let pos = 0;
  hits.forEach((r, i) => { if (r[0] < pos) r[0] = pos; if (r[1] <= r[0]) return; out.push(label.slice(pos, r[0])); out.push(<mark key={i}>{label.slice(r[0], r[1])}</mark>); pos = r[1]; });
  out.push(label.slice(pos));
  return out;
}

function Panel() {
  const P = window.hqPalette;
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [ver, setVer] = useState(0);
  const input = useRef(null), list = useRef(null), scrollTo = useRef(false);
  useEffect(() => {
    focus(input.current);
    document.body.classList.add('m-cmdk-open');
    const p = call(() => P.loadStaff());
    const bump = () => setVer(v => v + 1);
    if (p && p.then) p.then(bump, bump);
    document.addEventListener('hq:chrome', bump);
    // Signed out while open: it goes with the session.
    const t = setInterval(() => { if (window.hqTopbar && !window.hqTopbar.signedIn()) palette.close(false); }, 1000);
    return () => { document.body.classList.remove('m-cmdk-open'); document.removeEventListener('hq:chrome', bump); clearInterval(t); };
  }, []);
  const results = useMemo(() => call(() => P.match(q)) || [], [q, ver]);
  const loading = call(() => P.loading());
  const cur = Math.min(active, Math.max(0, results.length - 1));
  useEffect(() => {
    if (!scrollTo.current) return; scrollTo.current = false;
    const el = document.getElementById('m-cmdk-opt-' + cur); if (el) el.scrollIntoView({ block: 'nearest' });
  }, [cur]);
  const run = i => {
    const it = results[i]; if (!it) return;
    palette.close(!it.keepFocus);
    call(() => P.beforeRun());
    // After the search starts closing, so a theme wipe or a page change isn't hidden behind it.
    setTimeout(() => call(it.run), it.keepFocus ? 0 : 10);
  };
  const move = i => { scrollTo.current = true; setActive(i); };
  const key = e => {
    const n = results.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (n) move((cur + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) move((cur - 1 + n) % n); }
    else if (e.key === 'Home' && e.ctrlKey) { e.preventDefault(); if (n) move(0); }
    else if (e.key === 'End' && e.ctrlKey) { e.preventDefault(); if (n) move(n - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (n) run(cur); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); palette.close(); }
    else if (e.key === 'Tab') {
      e.preventDefault();
      const esc = e.currentTarget.querySelector('.m-cmdk-esc');
      (document.activeElement === input.current ? esc : input.current).focus();
    }
  };
  const phone = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches;
  let group = '';
  const rows = [];
  results.forEach((it, i) => {
    if (it.group !== group) { group = it.group; rows.push(<li key={'g:' + group} className="m-cmdk-group" role="presentation">{group}</li>); }
    rows.push(
      <li key={i + ':' + it.label} role="option" id={'m-cmdk-opt-' + i} data-i={i} aria-selected={i === cur} className={'m-cmdk-opt' + (i === cur ? ' is-active' : '')}
        onMouseMove={() => { if (i !== cur) setActive(i); }} onMouseDown={e => e.preventDefault()} onClick={() => run(i)}>
        {i === cur && <m.i layoutId="rch-cmdk-hi" className="rch-cmdk-hi" transition={POP} aria-hidden="true" />}
        {it.person ? <span className="m-cmdk-av" aria-hidden="true">{P.initials(it.label)}</span> : <span className="m-cmdk-ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon(it.icon, 20) }} />}
        <span className="m-cmdk-label"><Marked label={it.label} q={q.trim()} />{it.sub ? <> <small>{it.sub}</small></> : null}</span>
        <span className="m-cmdk-enter" aria-hidden="true">↵</span>
      </li>
    );
  });
  return (
    <m.div className="m-cmdk" id="m-cmdk" data-hq-palette onKeyDown={key}
      onPointerDown={e => { if (e.target === e.currentTarget) { e.preventDefault(); palette.close(); } }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.16 }}>
      <m.div className="m-cmdk-panel" role="dialog" aria-modal="true" aria-label="Search and commands" style={{ transformOrigin: '50% 0%' }}
        initial={{ opacity: 0, scale: 0.97, y: -8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: -4, transition: { duration: 0.12 } }} transition={POP}>
        <div className="m-cmdk-head">
          <i style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: icon('search', 22) }} />
          <input ref={input} type="text" id="m-cmdk-input" className="m-cmdk-input" placeholder={phone ? 'Search…' : 'Type a command or search…'} autoComplete="off" autoCapitalize="off"
            spellCheck="false" enterKeyHint="go" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="m-cmdk-list" aria-label="Type a command or search"
            aria-activedescendant={results.length ? 'm-cmdk-opt-' + cur : undefined} value={q} onChange={e => { setQ(e.target.value); setActive(0); }} />
          <button type="button" className="m-cmdk-esc" aria-label="Close" onClick={() => palette.close()}><span className="m-cmdk-k">esc</span><span className="m-cmdk-t">Cancel</span></button>
        </div>
        <ul ref={list} className="m-cmdk-list" id="m-cmdk-list" role="listbox" aria-label="Results">
          {rows}
          {!results.length && <li className="m-cmdk-empty" role="presentation">No results for “{q.trim()}”</li>}
          {loading && <li className="m-cmdk-loading" role="presentation">Loading people…</li>}
        </ul>
        <div className="m-cmdk-foot" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> to move</span><span><kbd>↵</kbd> to select</span><span><kbd>esc</kbd> to close</span></div>
      </m.div>
    </m.div>
  );
}

export function Palette() {
  const s = useStore(st);
  return <AnimatePresence>{s.open && <Panel key={s.id} />}</AnimatePresence>;
}
