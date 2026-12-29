// Team Chat: the list beside the conversation; one at a time on a phone. #teamchat.m-chat-reading says which one a phone
// shows, because js/app.js and css read it too.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../home/ui/index.jsx';
import { useMedia } from '../checks/useMedia.js';
import { cur, eng, media } from './data.js';
import { usePage, useUi, setUi, screen, reading } from './store.js';
import { ChatList } from './ChatList.jsx';
import { Banner } from './Banner.jsx';
import { Messages, hits } from './Messages.jsx';
import { Composer, files } from './Composer.jsx';
import { Panels } from './Panels.jsx';
import { IconBtn } from './parts.jsx';

function useDark() {
  const read = () => document.documentElement.getAttribute('data-theme') === 'dark', [d, set] = useState(read);
  useEffect(() => { const o = new MutationObserver(() => set(read())); o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => o.disconnect(); }, []);
  return d;
}
// The page is as tall as what is left of the window: to the bottom edge, or to the phone's tab bar while reading.
function useFit(ref) {
  useLayoutEffect(() => {
    const root = screen();
    const fit = () => {
      const el = ref.current; if (!el || !root.classList.contains('active')) return;
      const nav = parseFloat(getComputedStyle(document.body).getPropertyValue('--m3-bnav-h')) || 0, bar = document.querySelector('.m3-nav');
      const phone = window.matchMedia('(max-width: 860px)').matches, side = document.body.classList.contains('hq-side');
      const low = !side && (!phone || reading()) && document.body.classList.contains('m3-bnav') && nav && bar ? Math.max(0, window.innerHeight - bar.offsetTop) : 0;
      el.style.height = Math.max(320, Math.round(window.innerHeight - el.getBoundingClientRect().top - window.scrollY - low)) + 'px';
    };
    const soon = () => requestAnimationFrame(fit); fit();
    const o = new MutationObserver(soon); o.observe(root, { attributes: true, attributeFilter: ['class'] });
    const o2 = new ResizeObserver(soon); o2.observe(document.body);
    window.addEventListener('resize', soon);
    return () => { o.disconnect(); o2.disconnect(); window.removeEventListener('resize', soon); };
  }, []);
}

function FindBar({ id, find }) {
  const box = useRef(null), ids = hits(id, find.q), n = ids.length, at = find.at < 0 || find.at >= n ? n - 1 : find.at;
  useEffect(() => { box.current.focus(); }, []);
  const end = () => setUi({ find: null }), step = d => { if (n) setUi({ find: { q: find.q, at: (at + d + n) % n } }); };
  return (
    <div className="cht-findbar">
      <label className="cht-find"><Icon name="search" size={18} /><input ref={box} id="cht-find-q" type="search" value={find.q} placeholder="Search in this conversation" aria-label="Search in this conversation" autoComplete="off"
        onChange={e => setUi({ find: { q: e.target.value, at: -1 } })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? 1 : -1); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); } }} /></label>
      <span aria-live="polite">{find.q.trim() ? (n ? (at + 1) + ' of ' + n : 'No matches') : ''}</span>
      <IconBtn icon="chevron-left" label="Older match" onClick={() => step(-1)} disabled={!n} /><IconBtn icon="chevron-right" label="Newer match" onClick={() => step(1)} disabled={!n} /><IconBtn icon="x" label="Close search" onClick={end} />
    </div>
  );
}

export function ChatPage() {
  usePage();
  const { find } = useUi(), dark = useDark(), wrap = useRef(null), [drop, setDrop] = useState(false), id = cur();
  useMedia('(max-width: 860px)');
  useFit(wrap);
  if (!eng() || !eng().user()) return <div className="cht-wrap" ref={wrap}><p className="cht-empty">Opening chat…</p></div>;
  const hasFiles = e => files(e.dataTransfer && e.dataTransfer.types).indexOf('Files') >= 0;
  return (
    <div className="cht-wrap" ref={wrap}>
      <ChatList dark={dark} />
      <section className={'cht-pane' + (drop ? ' is-drop' : '')} aria-labelledby="cht-name"
        onDragOver={e => { if (hasFiles(e)) { e.preventDefault(); setDrop(true); } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDrop(false); }}
        onDrop={e => { setDrop(false); const f = files(e.dataTransfer.files); if (f.length) { e.preventDefault(); media().add(f); } }}>
        <Banner id={id} dark={dark} finding={!!find} />
        {find && <FindBar id={id} find={find} />}
        <Messages id={id} find={find} />
        <Composer id={id} />
      </section>
      <Panels />
    </div>
  );
}
