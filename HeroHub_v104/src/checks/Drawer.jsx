// Laptops: the picked check opens in a drawer that slides out from the right edge of the screen, full height; the
// list moves over to make room (it is never covered). Along the top, tabs for the checks opened lately; under them a row of icon actions; then the check.
// Escape or the panel button closes it.
import React, { useEffect, useRef } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { KIT, useKit } from '../lib/motion-kit.jsx';
import { Icon } from '../home/ui/index.jsx';
import { Detail } from './Detail.jsx';

const PhoneIc = () => (
  <span className="rh-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z" /></svg></span>
);

function Tool({ icon, label, onClick, href, danger, disabled }) {
  const cls = 'rc-tool' + (danger ? ' is-danger' : '');
  const body = typeof icon === 'string' ? <Icon name={icon} size={18} /> : icon;
  if (href) return <a className={cls} href={href} aria-label={label} title={label}>{body}</a>;
  return <button type="button" className={cls} onClick={onClick} aria-label={label} title={label} disabled={disabled}>{body}</button>;
}

export function Drawer({ sel, tabs, t, mgr, busy, canEdit, onPick, onCloseTab, onClose, onReceive, onRemind, onEdit, onDelete }) {
  const ref = useRef(null);
  const kit = useKit();
  useEffect(() => {
    const k = e => { if (e.key === 'Escape' && !document.documentElement.classList.contains('rc-sheet-open')) onClose(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0; }, [sel.id]);
  const out = sel.status === 'out';
  const jump = id => { const el = document.getElementById(id); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  return (
    <m.aside className="rc-card rc-drawer" aria-label={'Check from ' + sel.customer} data-rc-drawer={sel.id}
      initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%', transition: kit ? KIT.sheet.close : { duration: 0.2, ease: 'easeIn' } }}
      transition={kit ? KIT.sheet.open : { type: 'spring', stiffness: 420, damping: 40 }}>
      <div className="rc-tabs" role="tablist" aria-label="Checks you opened">
        {tabs.map(r => (
          <div key={r.id} className={'rc-tab' + (r.id === sel.id ? ' is-on' : '')}>
            <button type="button" role="tab" aria-selected={r.id === sel.id} onClick={() => onPick(r.id)}><Icon name="cheque" size={15} /><span>{r.customer}</span></button>
            <button type="button" className="rc-tab-x" onClick={() => onCloseTab(r.id)} aria-label={'Close ' + r.customer}><Icon name="x" size={13} /></button>
            {kit && r.id === sel.id && <m.i className="rc-tab-ink" layoutId="rc-tab-ink" transition={KIT.tabs} aria-hidden="true" />}
          </div>
        ))}
        <button type="button" className="rc-tool rc-collapse" onClick={onClose} aria-label="Close the check panel" title="Close"><Icon name="sidebar" size={18} /></button>
      </div>
      <div className="rc-toolbar">
        {out && mgr && <Tool icon="check" label="Mark received" onClick={onReceive} disabled={busy} />}
        {canEdit && <Tool icon="edit" label="Edit" onClick={onEdit} />}
        {out && mgr && <Tool icon="bell" label="Set a reminder" onClick={() => jump('rc-rem-' + sel.id)} />}
        {sel.phone && <Tool icon={<PhoneIc />} label={'Call ' + sel.customer} href={'tel:' + String(sel.phone).replace(/[^\d+]/g, '')} />}
        {sel.photo && <Tool icon="camera" label="See the photo" onClick={() => jump('rc-photo-' + sel.id)} />}
        {canEdit && <><i className="rc-sep" /><Tool icon="trash" label="Delete" onClick={onDelete} danger /></>}
      </div>
      <div className="rc-drawer-body" ref={ref}>
        {kit ? (
          <AnimatePresence mode="wait" initial={false}>
            <m.div key={sel.id} {...KIT.page}>
              <h2 className="rc-d-title">{sel.customer}</h2>
              <Detail r={sel} t={t} mgr={mgr} busy={busy} onRemind={onRemind} onReceive={onReceive} />
            </m.div>
          </AnimatePresence>
        ) : <>
          <h2 className="rc-d-title">{sel.customer}</h2>
          <Detail r={sel} t={t} mgr={mgr} busy={busy} onRemind={onRemind} onReceive={onReceive} />
        </>}
      </div>
    </m.aside>
  );
}
