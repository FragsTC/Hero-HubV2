// The customer view: the form full screen over the whole app (no top bar, no menu), the customer's details, any damage
// photos, the wording, a tick box, their printed name and a signature pad. Same markup and class names as before
// (.fm-kiosk in css/page-forms.css). The pad is js/forms.js's (hqForms.makePad), so a signature is drawn and saved
// the one way. Back asks first (hqConfirm), because the signature is cleared. Swipes never open the app menu, and the
// search shortcut does nothing, while the customer holds the phone.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Ic, Tiles, Zoom } from './parts.jsx';
import { F, fn } from './data.js';

const EASE = [0.22, 1, 0.36, 1];

function Pad({ onInk, children }) {
  const box = useRef(null), canvas = useRef(null), pad = useRef(null);
  useEffect(() => {
    pad.current = F().makePad(box.current, canvas.current, () => onInk(pad.current));
    onInk(pad.current);
    return () => { if (pad.current) pad.current.destroy(); pad.current = null; };
  }, []);
  return (
    <div className="fm-pad" id="fm-pad" ref={box}>
      <canvas id="fm-canvas" ref={canvas} aria-labelledby="fm-k-sig-l" role="img" />
      <span className="fm-pad-line" aria-hidden="true" />
      {children}
    </div>
  );
}

export function Kiosk({ S, onBack, onDone }) {
  const H = F(), f = fn(), t = S.tpl, d = S.draft, fl = f.fieldsOf(t);
  const [agree, setAgree] = useState(false);
  const [name, setName] = useState('');
  const [ink, setInk] = useState({ count: 0, enough: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const [zoom, setZoom] = useState(null);
  const pad = useRef(null), root = useRef(null), h1 = useRef(null);
  const onInk = p => { pad.current = p; setInk({ count: p ? p.count() : 0, enough: !!(p && p.enough()) }); };

  useEffect(() => {
    document.body.classList.add('fm-kiosk-on');
    const guard = e => {
      const k = String(e.key || '').toLowerCase(), inField = /input|textarea|select/i.test((e.target && e.target.tagName) || '');
      if (((e.ctrlKey || e.metaKey) && k === 'k') || (k === '/' && !inField)) { e.preventDefault(); e.stopImmediatePropagation(); }
    };
    window.addEventListener('keydown', guard, true);
    const el = root.current, stop = e => e.stopPropagation();
    ['touchstart', 'touchend'].forEach(ev => el.addEventListener(ev, stop, { passive: true }));
    return () => {
      document.body.classList.remove('fm-kiosk-on');
      window.removeEventListener('keydown', guard, true);
      ['touchstart', 'touchend'].forEach(ev => el.removeEventListener(ev, stop));
    };
  }, []);
  useEffect(() => { if (root.current) root.current.scrollTop = 0; if (h1.current) h1.current.focus({ preventScroll: true }); }, [!!done]);

  const ok = agree && name.trim().length >= 2 && ink.enough;
  const miss = [];
  if (!agree) miss.push('tick the box');
  if (name.trim().length < 2) miss.push('print your name');
  if (!ink.enough) miss.push('sign');
  const why = miss.length ? 'To continue, ' + miss.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.' : 'Tap Sign to finish.';

  async function back() {
    const yes = await window.hqConfirm('Hand the phone back to your technician. The signature will be cleared.', { title: 'Back to the form?', ok: 'Go back' });
    if (yes) onBack();
  }
  async function sign() {
    if (!ok || busy) return;
    const sig = pad.current.toDataURL();
    if (!sig || sig.length > f.SIG_MAX * 1.5) { setErr('Couldn’t save the signature. Clear it and sign again.'); return; }
    setBusy(true); setErr('');
    try { const rec = await H.submit(name.trim(), sig); setBusy(false); setDone(rec); }
    catch (e) { setBusy(false); setErr('Couldn’t save the form. ' + f.errText(e) + ' Try again.'); }
  }
  const row = (label, v) => v ? <div key={label}><dt>{label}</dt><dd>{v}</dd></div> : null;
  const photos = fl.photos && d.photos.length ? d.photos.map(p => ({ url: p.url, label: p.label })) : [];
  const first = f.first(done && done.printedName);

  return createPortal(
    <m.div id="fm-kiosk" className="fm-kiosk fd" role="dialog" aria-modal="true" aria-labelledby="fm-k-title" ref={root} data-no-tc
      initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
      <div className="fm-k-bar">
        {!done && <button type="button" className="fx-btn ghost sm" id="fm-k-back" onClick={back}><Ic n="chevron-left" s={16} /><span>Back</span></button>}
        <span className="fm-k-brand"><img src="assets/hero-hq-icon.svg" alt="" /><span>Window Hero</span></span><span className="fm-k-sp" />
      </div>
      <div className="fm-k-body">
        <AnimatePresence mode="wait" initial={false}>
          {done ? (
            <m.div key="done" className="fm-k-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
              <div className="fm-k-done">
                <m.span className="fm-k-done-ic" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 22, delay: 0.08 }}><Ic n="check-circle" s={44} /></m.span>
                <h1 id="fm-k-title" tabIndex={-1} ref={h1}>Signed — hand the phone back</h1>
                <p>Thank you{first ? ', ' + first : ''}. Your signed form is saved with Window Hero.</p>
                <button type="button" className="fx-btn primary lg" id="fm-k-cont" onClick={() => onDone(done)}><Ic n="chevron-right" /><span>Continue</span></button>
              </div>
            </m.div>
          ) : (
            <m.div key="form" className="fm-k-page" exit={{ opacity: 0, transition: { duration: 0.15 } }}>
              <h1 id="fm-k-title" tabIndex={-1} ref={h1}>{t.title}</h1>
              {t.intro ? <p className="fm-k-intro">{t.intro}</p> : null}
              <section className="fm-k-sec"><h2>Your details</h2>
                <dl className="fm-k-dl">{row('Name', d.fields.customerName)}{row('Service address', d.fields.address)}{fl.phone ? row('Phone', d.fields.phone) : null}{fl.email ? row('Email', d.fields.email) : null}{row('Date', f.fmtDate(d.fields.date))}</dl>
                {fl.notes && String(d.fields.notes || '').trim() ? <><h3>Noted before we start</h3><p className="fm-k-notes">{String(d.fields.notes).split('\n').map((l, j) => <React.Fragment key={j}>{j ? <br /> : null}{l}</React.Fragment>)}</p></> : null}
              </section>
              {photos.length ? <section className="fm-k-sec fm-k-dmg"><h2>Already damaged before we started</h2><p className="fm-k-sub">Your technician photographed these before any work. Tap a photo to see it larger.</p><div id="fm-k-photos"><Tiles list={photos} onZoom={setZoom} /></div></section> : null}
              <section className="fm-k-sec fm-k-clause">{f.paras(t.clause).map((p, i) => <p key={i}>{p.split('\n').map((l, j) => <React.Fragment key={j}>{j ? <br /> : null}{l}</React.Fragment>)}</p>)}</section>
              <label className="fm-k-agree"><input type="checkbox" id="fm-k-agree" checked={agree} onChange={e => setAgree(e.target.checked)} /><span>{f.agreeText(fl.photos && d.photos.length)}</span></label>
              <div className="fx-field fm-k-name"><label htmlFor="fm-k-name">Print your name</label><input className="fx-input" id="fm-k-name" type="text" autoComplete="off" autoCapitalize="words" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></div>
              <div className={'fm-k-sig' + (ink.count ? ' has-ink' : '') + (ink.enough ? ' is-signed' : '')}>
                <div className="fm-k-sig-h"><span id="fm-k-sig-l">Sign here</span><span className="fm-k-signed" aria-hidden="true"><Ic n="tick" s={14} />Signed</span>
                  <button type="button" className="fx-btn ghost sm" id="fm-k-clear" onClick={() => { if (pad.current) { pad.current.clear(); onInk(pad.current); } }}><Ic n="refresh" s={16} /><span>Clear</span></button></div>
                <Pad onInk={onInk}>
                  <AnimatePresence initial={false}>{!ink.count && <m.span key="h" className="fm-pad-hint" id="fm-pad-hint" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>Sign with your finger or mouse</m.span>}</AnimatePresence>
                </Pad>
              </div>
              <AnimatePresence initial={false}>{err && <m.p key={err} className="fm-err fm-k-err" id="fm-k-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>{err}</m.p>}</AnimatePresence>
              <m.button type="button" className="fx-btn primary lg fm-k-sign" id="fm-k-sign" disabled={!ok || busy} onClick={sign} whileTap={ok && !busy ? { scale: 0.98 } : undefined}><Ic n="pen-new" /><span>{busy ? 'Saving…' : 'Sign'}</span></m.button>
              <p className="fm-k-why" id="fm-k-why">{why}</p>
            </m.div>
          )}
        </AnimatePresence>
      </div>
      <Zoom z={zoom} onClose={() => setZoom(null)} />
    </m.div>, document.body);
}
