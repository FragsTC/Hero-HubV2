// Settings > Quick button: show or hide the button, pick up to five pages (from the pages this person may open),
// drag them into order, and reset to the default five. Saved in the person's own settings (model.js), so the change
// shows on every device they use. Drawn as the same card as the other Settings sections (css/page-settings.css).
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Reorder, useDragControls } from 'motion/react';
import { prefs } from '../lib/prefs.js';
import { KEY, MAX, DEFAULT_PAGES, read, save, allPages } from './model.js';
import { Icon } from './QuickButton.jsx';

function Row({ id, page, onRemove }) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={id} dragListener={false} dragControls={controls} className="qs-item" data-qs-page={id}
      whileDrag={{ scale: 1.02, boxShadow: '0 10px 24px rgba(16,32,46,.16)' }}>
      <button type="button" className="qs-grip" aria-label={'Drag to move ' + page.label} onPointerDown={e => controls.start(e)}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg>
      </button>
      <Icon name={page.icon} size={20} />
      <span className="qs-name">{page.label}</span>
      <button type="button" className="qs-x" onClick={onRemove} aria-label={'Remove ' + page.label}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </Reorder.Item>
  );
}

export function QuickSettings() {
  const v = useSyncExternalStore(prefs.subscribe, () => prefs.peek(KEY));
  const q = read(v);
  const [order, setOrder] = useState(q.pages);
  const [err, setErr] = useState('');
  const key = q.pages.join(',');
  useEffect(() => { setOrder(q.pages); }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { prefs.all().catch(() => null); }, []);

  const byId = {}; const pages = allPages(); pages.forEach(p => { byId[p.id] = p; });
  const list = order.filter(id => byId[id]);
  const rest = pages.filter(p => list.indexOf(p.id) < 0);
  const put = patch => { setErr(''); return save(patch).catch(() => setErr('That didn\u2019t save. Check your signal and try again.')); };
  const setPages = next => { setOrder(next); put({ pages: next }); };
  const isDefault = q.pages.join(',') === DEFAULT_PAGES.join(',');

  return (
    <section className="pc pc-b st-sec qs" id="st-quick" aria-labelledby="st-quick-t">
      <div className="pc-top st-sec-top"><h3 className="pc-l" id="st-quick-t">Quick button</h3></div>
      <p className="pc-s">The round button that floats over every page on a computer. Click it for this page's main action and your pages. Drag it to move it. Phones and the Duo keep their own + button.</p>
      <div className="pc-rows st-rows">
        <div className="st-row">
          <div className="st-row-l"><strong>Show the Quick button</strong><span>On every computer you use.</span></div>
          <div className="st-row-c">
            <button type="button" role="switch" className={'sb-switch st-sw' + (q.hidden ? '' : ' is-on')} aria-checked={!q.hidden} aria-label="Show the Quick button"
              data-qs-show onClick={() => put({ hidden: !q.hidden })}><span /></button>
          </div>
        </div>
        <div className="st-row qs-pages">
          <div className="st-row-l"><strong>Your pages</strong><span>Up to {MAX}, in this order around the button. Drag to reorder.</span></div>
        </div>
        <Reorder.Group axis="y" values={list} onReorder={setOrder} className="qs-list" as="ul"
          onPointerUp={() => { if (list.join(',') !== q.pages.join(',')) put({ pages: list }); }}>
          {list.map(id => <Row key={id} id={id} page={byId[id]} onRemove={() => setPages(list.filter(x => x !== id))} />)}
        </Reorder.Group>
        {!list.length && <p className="qs-empty">No pages picked. The button still shows this page's action.</p>}
        <div className="qs-foot">
          <label className="qs-add">
            <span className="tdk-sr">Add a page</span>
            <select value="" disabled={list.length >= MAX || !rest.length} data-qs-add
              onChange={e => { if (e.target.value) setPages([...list, e.target.value]); }}>
              <option value="">{list.length >= MAX ? MAX + ' pages picked' : 'Add a page\u2026'}</option>
              {rest.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <button type="button" className="btn-secondary qs-reset" data-qs-reset disabled={isDefault} onClick={() => setPages(DEFAULT_PAGES.slice())}>Reset to default</button>
        </div>
        {err && <p className="hq-field-hint is-error" role="alert">{err}</p>}
      </div>
    </section>
  );
}
