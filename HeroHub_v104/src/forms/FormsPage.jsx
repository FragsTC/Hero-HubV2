// The Forms page in React: a tech fills in a form with the customer's details, hands the phone over, and the customer
// reads it and signs on the screen (./Kiosk.jsx). Views, as before: home (forms to fill and the signed forms), fill,
// a signed form, Manage Forms and the form editor (managers). Same words, layout and class names as the page it
// replaces (css/page-forms.css, css/pgx-gear.css on phones), so phones and laptops look as they did. Every dialog is
// React: the customer view, the photo viewer, Void (a sheet with the reason) and Archive (hqConfirm).
// js/forms.js keeps the data and the saves; this page reads hqForms.state and calls hqForms' functions.
// Motion only on something that just happened: a view arriving, rows coming in, a photo added, a signature drawn in.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Sheet } from '../checks/Sheet.jsx';
import { Button } from '../home/ui/index.jsx';
import { PageHero } from '../lib/legacy-parts.jsx';
import { Kiosk } from './Kiosk.jsx';
import { Ic, Tiles, Zoom } from './parts.jsx';
import { F, fn, isMgr, need, snapshot, useVersion } from './data.js';

const EASE = [0.22, 1, 0.36, 1];
const rise = (i = 0) => ({ initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25, ease: EASE, delay: Math.min(i, 8) * 0.03 } });

function Back({ label, onClick }) {
  return <m.button type="button" className="fx-link fm-back" onClick={onClick} {...rise()}><Ic n="chevron-left" s={16} /><span>{label}</span></m.button>;
}
function Banner({ kind, icon, title, text, className }) {
  return (
    <m.div className={'fx-banner ' + kind + ' fm-msg' + (className ? ' ' + className : '')} {...rise(1)}>
      <Ic n={icon} /><div><strong>{title}</strong>{text ? <span>{text}</span> : null}</div>
    </m.div>
  );
}
function Head({ title, help, children, i = 0 }) {
  return (
    <m.div className="fm-head" {...rise(i)}>
      <div><h2 className={'fx-h2' + (title === 'Forms' ? ' is-page' : '')}>{title}</h2>{help ? <p className="fx-help">{help}</p> : null}</div>
      {children}
    </m.div>
  );
}
const tplIcon = t => (t && t.id === 'damage-waiver' ? 'shield-check' : 'document');

// ---------- home ----------
function SigInk({ url }) {
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(url || ''))) return null;
  const v = 'url("' + url + '")';
  return <m.i style={{ WebkitMaskImage: v, maskImage: v, originX: 1 }} initial={{ opacity: 0, scaleX: 0.9 }} animate={{ opacity: 1, scaleX: 1 }} transition={{ duration: 0.4, ease: EASE }} />;
}
function Home({ S }) {
  const f = fn(), H = F(), mgr = isMgr();
  const live = (S.templates || []).filter(t => !t.archived);
  const rows = f.filtered();
  const q = useRef(null);
  const [qv, setQv] = useState(S.q || '');
  useEffect(() => { setQv(S.q || ''); }, [S.q]);
  // Phones: the first dozen signed rows fetch their signatures.
  useEffect(() => { f.loadSigs(rows); }, [rows.map(r => r.id).join(',')]);
  // Phones: "Start a form" floats over the list; one form opens straight to filling it in.
  useEffect(() => {
    if (typeof window.hhFab !== 'function') return undefined;
    window.hhFab('forms', live.length ? { label: 'Start a form', icon: 'plus', show: () => snapshot() && snapshot().view === 'home', run: () => {
      if (live.length === 1) return H.fill(live[0].id);
      const s = document.querySelector('#forms-root .fm-start'); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } } : null);
    return undefined;
  }, [live.map(t => t.id).join(',')]);
  useEffect(() => { if (S.find && q.current) { q.current.focus({ preventScroll: true }); q.current.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, [S.find]);

  if (!S.loaded) return <>
    <div className="fm-head"><div><h2 className="fx-h2 is-page">Forms</h2></div></div>
    <div className="fm-cards" aria-busy="true"><div className="fx-card fm-card is-skel rfm-still" /><div className="fx-card fm-card is-skel rfm-still" /></div>
  </>;

  const heroClick = e => { const b = e.target.closest && e.target.closest('[data-fm-aopen]'); if (b) { e.preventDefault(); H.open(b.getAttribute('data-fm-aopen')); } };
  const wk = f.weekStart(), mo = f.today().slice(0, 8) + '01';
  const rng = !S.from && !S.to ? 'all' : S.from === wk && !S.to ? 'week' : S.from === mo && !S.to ? 'month' : '';
  const filt = S.q || S.from || S.to, noList = S.subsErr && !(S.subs || []).length;
  const nSigned = rows.filter(r => !r.waiting && r.status !== 'void').length, nWait = rows.filter(r => r.waiting).length, nVoid = rows.filter(r => !r.waiting && r.status === 'void').length;
  let hd = null;
  if (!noList) hd = rows.length ? <>
    <div className="pc-h">{nWait || nVoid ? rows.length : nSigned} <small>{(nWait || nVoid ? (rows.length === 1 ? 'form' : 'forms') : 'signed') + (filt ? ', filtered' : '')}</small></div>
    {(nWait || nVoid) ? <div className="pc-lg"><span><i className="pc-d is-g" />{nSigned} signed</span>{nWait ? <span><i className="pc-d is-y" />{nWait} waiting to send</span> : null}{nVoid ? <span><i className="pc-d is-r" />{nVoid} void</span> : null}</div> : null}
  </> : filt ? <div className="pc-h">No matches</div> : <><div className="pc-h">{mgr ? 'No signed forms yet' : 'None collected yet'}</div><div className="pc-s">When a customer signs, the form shows up here.</div></>;
  let list = null;
  if (noList) list = <div className="fx-banner info fm-msg"><Ic n="info" /><div><strong>Couldn’t load signed forms</strong><span>{S.subsErr}</span></div></div>;
  else if (!rows.length) list = filt ? <div className="pc-s fm-none">No signed forms match. Try another search or dates.</div> : null;
  else list = (
    <ul className="fm-list pc-rows">
      {rows.map((r, i) => (
        <m.li key={r.id} {...rise(i)}>
          <button type="button" className={'fm-row pc-r' + (r.status === 'void' ? ' is-void' : '')} data-fm-row={r.id} onClick={() => H.open(r.id)}>
            <span className="pc-ic" aria-hidden="true"><Ic n="pen-new" /></span>
            <span className="pc-t fm-row-main"><b>{r.customerName || 'Customer'}</b>
              <span>{r.waiting ? <><em className="is-y">Waiting to send</em>, </> : r.status === 'void' ? <><em>Void</em>, </> : null}
                {[f.shortDay(r.signedAt), r.address].filter(Boolean).join(', ')}
                {r.photoCount ? <>, <span className="fm-row-ph">{r.photoCount + (r.photoCount === 1 ? ' photo' : ' photos')}</span></> : null}</span></span>
            <span className={'gx-sig gx-only' + (f.sigOf(r) ? ' rfm-drawn' : '')} data-sig={r.id} aria-hidden="true"><SigInk url={f.sigOf(r)} /></span>
            <Ic n="chevron-right" s={16} />
          </button>
        </m.li>
      ))}
    </ul>
  );
  const label = mgr ? 'Signed forms' : 'Forms you collected';
  return <>
    <PageHero html={f.heroHtml(live)} onClick={heroClick} />
    <Head title="Forms" help="Fill in the customer’s details, then hand them the phone to read and sign.">
      {mgr && <button type="button" className="fx-btn" onClick={() => H.manage()}><Ic n="settings" s={18} /><span>Manage forms</span></button>}
    </Head>
    {S.err && <Banner kind="warn" icon="alert-triangle" title="Couldn’t load the forms" text={S.err} />}
    <m.div className={'fm-start' + (live.length === 1 ? ' gx-one' : '')} {...rise(1)}>
      <h3 className="fm-sec">{live.length > 1 ? <><span className="gx-only">More forms</span><span className="gx-no">Start a form</span></> : 'Start a form'}</h3>
      {live.length ? (
        <div className="fm-cards">
          {live.map(t => (
            <m.button key={t.id} type="button" className="fx-card fm-card" data-fm-tpl={t.id} onClick={() => H.fill(t.id)} whileTap={{ scale: 0.99 }}>
              <span className="fm-card-ic"><Ic n={tplIcon(t)} s={24} /></span>
              <span className="fm-card-t"><strong>{t.title || 'Untitled form'}</strong><span>{t.intro || 'Customer details and a signature.'}</span></span>
              <span className="fm-card-go"><Ic n="pen-new" s={18} /><span>Fill in</span></span>
            </m.button>
          ))}
        </div>
      ) : (
        <div className="hq-empty is-card is-compact"><div className="hq-empty-body"><strong className="hq-empty-t">No forms yet</strong><p className="hq-empty-s">{mgr ? 'Add a form in Manage Forms.' : 'A manager hasn’t added any forms yet.'}</p></div></div>
      )}
    </m.div>
    <div className="gx-fm-chips gx-only" role="group" aria-label="Signed when">
      {[['week', 'This Week', wk], ['month', 'This Month', mo], ['all', 'All', '']].map(c => (
        <button key={c[0]} type="button" className={rng === c[0] ? 'on' : ''} aria-pressed={rng === c[0]} onClick={() => { H.setFilter('to', ''); H.setFilter('from', c[2]); }}>{c[1]}</button>
      ))}
    </div>
    <m.section className="fx-card fm-signed pc pc-g" aria-label={label} {...rise(2)}>
      <div className="pc-top fm-signed-h"><h3 className="pc-l">{label}</h3></div>
      {hd}
      {mgr && (
        <div className={'fm-tools' + (S.find || S.q ? ' gx-find' : '')}>
          <label className="fx-search fm-q"><Ic n="search" s={18} /><input ref={q} type="search" className="fx-input" id="fm-q" placeholder="Search customer or address" aria-label="Search signed forms by customer or address"
            value={qv} onChange={e => { setQv(e.target.value); H.setFilter('q', e.target.value); }} /></label>
          <label className="fm-date"><span>From</span><input type="date" className="fx-input" id="fm-from" value={S.from || ''} aria-label="Signed from" onChange={e => H.setFilter('from', e.target.value)} /></label>
          <label className="fm-date"><span>To</span><input type="date" className="fx-input" id="fm-to" value={S.to || ''} aria-label="Signed to" onChange={e => H.setFilter('to', e.target.value)} /></label>
          {filt ? <button type="button" className="fx-btn ghost sm" onClick={() => H.clearFilter()}>Clear</button> : null}
        </div>
      )}
      {list}
    </m.section>
    {mgr && (
      <div className="gx-fm-more gx-only">
        <button type="button" className="gx-morebtn" onClick={() => H.find()}><Ic n="search" s={18} /><span>Search</span></button>
        <button type="button" className="gx-morebtn" onClick={() => H.manage()}><Ic n="settings" s={18} /><span>Manage forms</span></button>
      </div>
    )}
  </>;
}

// ---------- fill ----------
function Field({ k, label, type, req, d, err, extra, onEdit }) {
  const H = F();
  return (
    <div className="fx-field">
      <label htmlFor={'fm-f-' + k}>{label}{req ? null : <> <span className="fx-muted">(optional)</span></>}</label>
      <input className="fx-input" id={'fm-f-' + k} data-k={k} type={type} value={d.fields[k] || ''} required={req || undefined} aria-required={req || undefined} aria-invalid={err[k] ? true : undefined}
        onChange={e => { onEdit(k); H.setField(k, e.target.value); }} {...(extra || {})} />
      <AnimatePresence initial={false}>
        {err[k] && <m.small key="e" className="fm-err" id={'fm-e-' + k} initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>{err[k]}</m.small>}
      </AnimatePresence>
    </div>
  );
}
function Fill({ S, onHand }) {
  const H = F(), f = fn(), t = S.tpl, d = S.draft, fl = f.fieldsOf(t);
  const [err, setErr] = useState({});
  useEffect(() => {
    window.scrollTo(0, 0);
    const n = document.getElementById('fm-f-customerName'); if (n) n.focus({ preventScroll: true });
  }, [d && d.id]);
  if (!t || !d) return null;
  // A field typed in clears its own message.
  const ed = k => { if (err[k]) setErr(e => Object.assign({}, e, { [k]: '' })); };
  function hand() {
    const e = {};
    [['customerName', 'Enter the customer’s name.'], ['address', 'Enter the service address.'], ['date', 'Pick the date.']].forEach(p => { if (!String(d.fields[p[0]] || '').trim()) e[p[0]] = p[1]; });
    const em = String(d.fields.email || '').trim();
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) e.email = 'Check the email address.';
    setErr(e);
    const bad = ['customerName', 'address', 'phone', 'email', 'date'].find(k => e[k]);
    if (bad) { const i = document.getElementById('fm-f-' + bad); if (i) i.focus(); return; }
    H.handedOver(); onHand();
  }
  return <>
    <Back label="Forms" onClick={() => H.home()} />
    <Head title={t.title} help="Fill in the customer’s details. They’ll check them before they sign." />
    <m.div className="fx-card fm-form" {...rise(1)}>
      <div className="fm-grid">
        <Field k="customerName" label="Customer name" type="text" req d={d} err={err} onEdit={ed} extra={{ autoComplete: 'off', maxLength: 120 }} />
        <Field k="address" label="Service address" type="text" req d={d} err={err} onEdit={ed} extra={{ autoComplete: 'off', maxLength: 200 }} />
        {fl.phone && <Field k="phone" label="Phone" type="tel" d={d} err={err} onEdit={ed} extra={{ autoComplete: 'off', maxLength: 40 }} />}
        {fl.email && <Field k="email" label="Email" type="email" d={d} err={err} onEdit={ed} extra={{ autoComplete: 'off', maxLength: 120 }} />}
        <Field k="date" label="Date" type="date" req d={d} err={err} onEdit={ed} />
      </div>
      {fl.notes && (
        <div className="fx-field"><label htmlFor="fm-f-notes">Notes about existing damage or concerns <span className="fx-muted">(optional)</span></label>
          <textarea className="fx-input" id="fm-f-notes" data-k="notes" rows={3} maxLength={2000} placeholder="E.g. cracked seal on the back slider, two screens already torn" value={d.fields.notes || ''} onChange={e => H.setField('notes', e.target.value)} /></div>
      )}
    </m.div>
    {fl.photos && (
      <m.section className="fx-card fm-form fm-shoot" {...rise(2)}>
        <div className="fm-shoot-h"><span className="fm-card-ic"><Ic n="camera" s={22} /></span><div><h3>Photograph anything already damaged</h3><p className="fx-help">Cracked glass, failed seals, torn screens, loose gutters. Add a short label to each. The customer sees these before they sign. Optional.</p></div></div>
        <div className="fm-photos is-edit" id="fm-photos">
          <AnimatePresence initial={false}>
            {d.photos.map((p, i) => (
              <m.div key={p.url} className="fm-phe" layout="position" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.15 } }} transition={{ duration: 0.25, ease: EASE }}>
                <span className="fm-ph"><img src={p.url} alt={'Photo ' + (i + 1)} loading="lazy" decoding="async" /><button type="button" className="fm-ph-x" aria-label={'Remove photo ' + (i + 1)} onClick={() => H.removePhoto(i)}><Ic n="x" s={16} /></button></span>
                <input className="fx-input fm-ph-label" data-lbl={i} maxLength={120} placeholder="Where and what, e.g. back bedroom, cracked lower pane" aria-label={'Label for photo ' + (i + 1)} value={p.label || ''} onChange={e => H.setPhotoLabel(i, e.target.value)} />
              </m.div>
            ))}
          </AnimatePresence>
          {d.photos.length < f.MAX_PHOTOS && (
            <label className="fm-ph-add"><Ic n="camera" s={22} /><span>{d.photos.length ? 'Add another photo' : 'Add photo'}</span>
              <input type="file" accept="image/*" multiple id="fm-ph-in" onChange={async e => {
                const files = e.target.files; await H.addPhotos(files); e.target.value = '';
                setTimeout(() => { const l = document.querySelectorAll('#fm-photos [data-lbl]'); if (l.length) l[l.length - 1].focus(); }, 50);
              }} /></label>
          )}
        </div>
      </m.section>
    )}
    <m.div className="fm-foot" {...rise(3)}>
      <button type="button" className="fx-btn ghost" onClick={() => H.home()}>Cancel</button>
      <m.button type="button" className="fx-btn primary lg" id="fm-hand" onClick={hand} whileTap={{ scale: 0.98 }}><Ic n="user" /><span>Hand to customer</span></m.button>
    </m.div>
  </>;
}

function Paras({ text }) {
  return fn().paras(text).map((p, i) => <p key={i}>{p.split('\n').map((l, j) => <React.Fragment key={j}>{j ? <br /> : null}{l}</React.Fragment>)}</p>);
}
const lines = t => String(t || '').split('\n').map((l, j) => <React.Fragment key={j}>{j ? <br /> : null}{l}</React.Fragment>);

// ---------- a signed form ----------
function Detail({ S, onVoid, onZoom }) {
  const H = F(), f = fn(), r = S.detail, mgr = isMgr();
  const [urls, setUrls] = useState([]);
  useEffect(() => {
    setUrls([]);
    if (!r || !(r.photos || []).length) return undefined;
    let live = true;
    H.photoUrls(r).then(u => { if (live) setUrls(u); });
    return () => { live = false; };
  }, [r && r.id, r && (r.photos || []).length]);
  if (S.detailErr) return <><Back label="Forms" onClick={() => H.home()} /><Banner kind="bad" icon="alert-triangle" title="Couldn’t open the form" text={S.detailErr} /></>;
  if (!r) return <><Back label="Forms" onClick={() => H.home()} /><div className="fx-card fm-doc is-skel rfm-still" /></>;
  const fl = r.fields || {}, shown = r.shownFields || {}, isVoid = r.status === 'void';
  const row = (label, v, always) => (v || always) ? <div key={label}><dt>{label}</dt><dd>{v ? v : <span className="fx-muted">—</span>}</dd></div> : null;
  const pill = r.waiting ? <span className="fx-pill warn"><span className="d" />Waiting to send</span> : isVoid ? <span className="fx-pill bad">Void</span> : <span className="fx-pill ok">Signed</span>;
  const plist = f.photoList(r), photos = plist.map((p, i) => ({ url: urls[i] || '', label: p.label }));
  return <>
    <Back label="Forms" onClick={() => H.home()} />
    <m.div className="fm-head" {...rise()}>
      <div><h2 className="fx-h2">{fl.customerName || 'Signed form'} <AnimatePresence mode="popLayout" initial={false}><m.span key={isVoid ? 'v' : r.waiting ? 'w' : 's'} style={{ display: 'inline-flex' }} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25 }}>{pill}</m.span></AnimatePresence></h2>
        <p className="fx-help">{(r.templateTitle || 'Form') + ', signed ' + f.fmtWhen(r.signedAt)}</p></div>
      {mgr && !r.waiting && (
        <div className="fm-actions">
          <button type="button" className="fx-btn" onClick={() => H.print()}><Ic n="document" s={18} /><span>Print / Save as PDF</span></button>
          {!isVoid && <button type="button" className="fx-btn" onClick={onVoid}><Ic n="x" s={18} /><span>Void</span></button>}
        </div>
      )}
    </m.div>
    {r.waiting && <Banner kind="warn" icon="w-cloud" title="Saved on this phone" text="It will send when you have signal. Keep Hero HQ installed until it does." />}
    {isVoid && <Banner kind="bad" icon="alert-triangle" title="Void" text={'Voided by ' + (r.voidedBy || 'a manager') + (r.voidedAt ? ' on ' + f.fmtWhen(r.voidedAt) : '') + '. Reason: ' + (r.voidReason || '')} />}
    <m.article className={'fx-card fm-doc' + (isVoid ? ' is-void' : '')} id="fm-doc" {...rise(2)}>
      {isVoid && <div className="fm-doc-void" aria-hidden="true">VOID</div>}
      <header className="fm-doc-h"><div><span className="fm-doc-co">Window Hero</span><h3>{r.templateTitle || 'Form'}</h3></div><span className="fm-doc-ver">Form version {r.templateVersion || 1}</span></header>
      {r.intro ? <p className="fm-doc-intro">{r.intro}</p> : null}
      <h4>Customer</h4>
      <dl className="fm-dl">{row('Name', fl.customerName, true)}{row('Service address', fl.address, true)}{row('Phone', fl.phone, shown.phone)}{row('Email', fl.email, shown.email)}{row('Date', f.fmtDate(fl.date), true)}</dl>
      {(fl.notes || shown.notes) ? <><h4>Noted before work</h4><p className="fm-doc-notes">{fl.notes ? lines(fl.notes) : <span className="fx-muted">None</span>}</p></> : null}
      {plist.length ? <><h4>Already damaged before work ({plist.length + (plist.length === 1 ? ' photo' : ' photos')})</h4><div id="fm-doc-photos"><Tiles list={photos} onZoom={onZoom} /></div></> : null}
      <h4>Agreement</h4>
      <div className="fm-doc-clause"><Paras text={r.clause} /></div>
      <p className="fm-doc-agree"><Ic n="check" s={18} /><span>{r.agreed ? 'The customer ticked “' + (r.agreeText || f.agreeText((r.photos || []).length)) + '”' : 'Not agreed'}</span></p>
      <div className="fm-doc-sign">
        <div className="fm-doc-sigbox">{r.signature ? <img src={r.signature} alt={'Signature of ' + (r.printedName || 'the customer')} decoding="async" /> : null}</div>
        <dl className="fm-dl">{row('Printed name', r.printedName, true)}{row('Signed', f.fmtWhen(r.signedAt), true)}{row('Collected by', r.collectedBy, true)}{row('Signed on', r.device === 'desktop' ? 'Computer' : r.device === 'phone' ? 'Phone or tablet' : '', false)}</dl>
      </div>
    </m.article>
  </>;
}
function VoidSheet({ open, onClose }) {
  const H = F();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setReason(''); setErr(''); setBusy(false); } }, [open]);
  async function go() {
    const r = reason.trim();
    if (!r) { setErr('Enter a reason.'); const t = document.getElementById('fm-void-r'); if (t) t.focus(); return; }
    setBusy(true);
    try { await H.voidSub(r); onClose(); }
    catch (e) { setBusy(false); setErr(fn().errText(e)); }
  }
  return (
    <Sheet open={open} title="Void this form?" onClose={onClose} className="rfm-layer"
      footer={<div className="rc-acts"><Button kind="ghost" onClick={onClose}>Cancel</Button><Button kind="danger" busy={busy} onClick={go}>{busy ? 'Voiding…' : 'Void form'}</Button></div>}>
      {open && (
        <div className="rfm-void">
          <p className="fm-dlg-msg">The form stays in Hero HQ, marked void with your reason. It can’t be undone.</p>
          <label className="m3-field"><span>Reason</span><textarea id="fm-void-r" rows={3} maxLength={500} value={reason} data-rc-autofocus onChange={e => { setErr(''); setReason(e.target.value); }} /></label>
          <AnimatePresence initial={false}>
            {err && <m.p key={err} className="rc-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}><Ic n="alert-triangle" s={16} />{err}</m.p>}
          </AnimatePresence>
        </div>
      )}
    </Sheet>
  );
}

// ---------- Manage Forms and the editor (managers) ----------
const LEGAL = 'Starting wording — have your attorney review before relying on it.';
function Manage({ S }) {
  const H = F(), all = S.templates || [];
  const live = all.filter(t => !t.archived), arch = all.filter(t => t.archived);
  const item = (t, i) => (
    <m.li key={t.id} className={'fm-tpl' + (t.archived ? ' is-arch' : '')} data-fm-tpl={t.id} layout="position" {...rise(i)}>
      <span className="fm-card-ic"><Ic n={tplIcon(t)} s={22} /></span>
      <span className="fm-tpl-t"><strong>{t.title || 'Untitled form'}</strong><span>{'Version ' + (t.version || 1) + (t.updatedBy ? ', edited by ' + t.updatedBy : '') + (t.archived ? ', archived' : '')}</span></span>
      <span className="fm-tpl-a">
        <button type="button" className="fx-btn sm" onClick={() => H.edit(t.id)}><Ic n="edit" s={16} /><span>Edit</span></button>
        <button type="button" className="fx-btn sm ghost" onClick={() => H.archive(t.id, !t.archived)}>{t.archived ? 'Restore' : 'Archive'}</button>
      </span>
    </m.li>
  );
  return <>
    <Back label="Forms" onClick={() => H.home()} />
    <Head title="Manage forms" help="Change the wording and which details a form asks for. Forms already signed keep the wording they were signed with.">
      <button type="button" className="fx-btn primary" onClick={() => H.edit(null)}><Ic n="plus" s={18} /><span>New form</span></button>
    </Head>
    <Banner kind="warn" icon="alert-triangle" title={LEGAL} text="The Damage waiver text was drafted as a starting point, not legal advice." className="fm-legal" />
    <m.section className="fx-card fm-signed" {...rise(2)}><div className="fm-signed-h"><h3>Forms</h3></div>
      <ul className="fm-tpls">{live.length ? live.map(item) : <li className="fm-none">No forms. Add one with New Form.</li>}</ul></m.section>
    {arch.length ? <m.section className="fx-card fm-signed" {...rise(3)}><div className="fm-signed-h"><h3>Archived</h3><span className="fx-muted">Hidden from techs</span></div><ul className="fm-tpls">{arch.map(item)}</ul></m.section> : null}
  </>;
}
const OPTS = ['phone', 'email', 'notes', 'photos'];
function Edit({ S }) {
  const H = F(), f = fn(), t = S.editing || {}, isNew = !t.id;
  const nextV = isNew ? 1 : (t.builtin ? (t.version || 1) : (t.version || 1) + 1);
  const [v, setV] = useState({ title: t.title || '', intro: t.intro || '', clause: t.clause || '', fields: f.fieldsOf(t) });
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); const n = document.getElementById('fm-t-title'); if (n) n.focus({ preventScroll: true }); }, []);
  const set = (k, x) => { setErr(e => Object.assign({}, e, { [k]: '', save: '' })); setV(o => Object.assign({}, o, { [k]: x })); };
  async function save() {
    const title = v.title.trim(), intro = v.intro.trim(), clause = v.clause.replace(/\r/g, '').trim();
    const e = { title: title ? '' : 'Enter a title.', clause: clause ? '' : 'Enter the wording.' };
    setErr(e);
    if (e.title || e.clause) return;
    setBusy(true);
    try { await H.putTemplate(t, { title, intro, clause, fields: v.fields }); }
    catch (x) { setBusy(false); setErr({ save: 'Couldn’t save. ' + f.errText(x) }); }
  }
  const E = ({ k }) => <AnimatePresence initial={false}>{err[k] && <m.small key="e" className="fm-err" id={'fm-t-e-' + k} initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>{err[k]}</m.small>}</AnimatePresence>;
  return <>
    <Back label="Manage forms" onClick={() => H.manage()} />
    <Head title={isNew ? 'New form' : 'Edit ' + (t.title || 'form')} help={isNew ? 'A title, the wording the customer agrees to, and the standard customer details.' : 'Saving makes version ' + nextV + '. Forms already signed keep the wording they were signed with.'} />
    <Banner kind="warn" icon="alert-triangle" title={LEGAL} className="fm-legal" />
    <m.div className="fx-card fm-form" {...rise(2)}>
      <div className="fx-field"><label htmlFor="fm-t-title">Title</label><input className="fx-input" id="fm-t-title" maxLength={80} value={v.title} aria-invalid={err.title ? true : undefined} onChange={e => set('title', e.target.value)} /><E k="title" /></div>
      <div className="fx-field"><label htmlFor="fm-t-intro">Intro <span className="fx-muted">(optional, shown under the title)</span></label><textarea className="fx-input" id="fm-t-intro" rows={2} maxLength={400} value={v.intro} onChange={e => set('intro', e.target.value)} /></div>
      <div className="fx-field"><label htmlFor="fm-t-clause">Wording the customer agrees to</label><textarea className="fx-input fm-clause-in" id="fm-t-clause" rows={14} maxLength={12000} value={v.clause} aria-invalid={err.clause ? true : undefined} onChange={e => set('clause', e.target.value)} /><small className="fx-muted">Leave a blank line between paragraphs.</small><E k="clause" /></div>
      <fieldset className="fm-opts"><legend>Details the form asks for</legend><p className="fx-muted">Customer name, service address and date are always asked for.</p>
        {OPTS.map(k => <label key={k} className="fm-opt"><input type="checkbox" data-opt={k} checked={!!v.fields[k]} onChange={e => set('fields', Object.assign({}, v.fields, { [k]: e.target.checked }))} /><span>{f.FIELD_LABELS[k]}</span></label>)}
      </fieldset>
    </m.div>
    <AnimatePresence initial={false}>{err.save && <m.p key="s" className="fm-err" id="fm-t-err" role="alert" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{err.save}</m.p>}</AnimatePresence>
    <m.div className="fm-foot" {...rise(3)}>
      <button type="button" className="fx-btn ghost" onClick={() => H.manage()}>Cancel</button>
      <button type="button" className="fx-btn primary lg" id="fm-t-save" disabled={busy} onClick={save}><Ic n="check" /><span>{isNew ? 'Add form' : 'Save version ' + nextV}</span></button>
    </m.div>
  </>;
}

export function FormsPage({ open }) {
  useVersion();
  const H = F(), S = snapshot();
  const [kiosk, setKiosk] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [zoom, setZoom] = useState(null);
  // js/lazy.js loads js/forms.js before the screen opens; ask too, in case it opened another way.
  useEffect(() => { if (open && !H) need().catch(() => {}); }, [open, !!H]);
  // How js/forms.js (Void on the legacy button path) reaches this page.
  useEffect(() => {
    window.hqFormsUI.voidForm = () => setVoiding(true);
    window.hqFormsUI.kiosk = () => kiosk;
  }, [kiosk]);
  const view = S ? S.view : 'home';
  // The floating Start a Form button belongs to home only.
  useEffect(() => { if (view !== 'home' && typeof window.hhFab === 'function') window.hhFab('forms', null); }, [view]);
  const dialogs = <>
    {H && kiosk && S.draft && S.tpl && <Kiosk S={S} onBack={() => setKiosk(false)} onDone={rec => { setKiosk(false); H.finish(rec); }} />}
    <VoidSheet open={voiding} onClose={() => setVoiding(false)} />
    <Zoom z={zoom} onClose={() => setZoom(null)} />
  </>;
  if (!open || !H) return dialogs;
  let body;
  if (view === 'fill' && S.tpl && S.draft) body = <Fill S={S} onHand={() => setKiosk(true)} />;
  else if (view === 'detail') body = <Detail S={S} onVoid={() => setVoiding(true)} onZoom={setZoom} />;
  else if (view === 'manage' && isMgr()) body = <Manage S={S} />;
  else if (view === 'edit' && isMgr() && S.editing) body = <Edit key={S.editing.id || 'new'} S={S} />;
  else body = <Home S={S} />;
  // No wrapper: each view's parts sit straight in #forms-root, as before (printing shows only #fm-doc).
  return <><React.Fragment key={view + (view === 'detail' && S.detail ? ':' + S.detail.id : '')}>{body}</React.Fragment>{dialogs}</>;
}
