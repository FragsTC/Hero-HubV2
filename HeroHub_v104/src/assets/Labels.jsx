// QR labels for a Brother P-touch (24 mm TZe tape) and the in-app camera scanner, in React. The drawing of a label
// (HHLabels.render, a canvas at 360 dpi), printing and sharing stay in js/asset-labels.js; reading a QR code from the
// camera stays in js/asset-scan.js (HHScan.reader, HHScan.tagFrom). These sheets only show them.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as m from 'motion/react-m';
import { Sheet, Icon, InfoSheet, useKeep, SPRING } from './parts.jsx';
import { closeDialog, openDialog } from './dialogs.js';
import { tools, up, snack, inventory, plural } from './data.js';

// ---------- label previews ----------
export function LabelsSheet({ d }) {
  const open = !!d && d.kind === 'labels';
  const items = useKeep(open ? (d.items || []).filter(i => i && i.tag) : null) || [];
  const [imgs, setImgs] = useState([]), [busy, setBusy] = useState('');
  useEffect(() => {
    if (!open) return undefined;
    let live = true; setImgs([]);
    (async () => {
      const L = window.HHLabels; if (!L) return;
      for (let k = 0; k < items.length && k < 12; k++) {
        try { const c = await L.render(items[k]); if (!live) return; const url = c.toDataURL('image/png'); setImgs(x => x.concat([{ tag: items[k].tag, url }])); }
        catch (e) { /* one bad label does not stop the rest */ }
      }
    })();
    return () => { live = false; };
  }, [open && d.at]);
  async function act(kind) {
    if (busy || !window.HHLabels) return;
    setBusy(kind);
    try { await window.HHLabels[kind](items); } catch (e) { snack('Couldn’t ' + (kind === 'print' ? 'print' : 'share') + ' the labels.', { kind: 'error' }); }
    setBusy('');
  }
  const title = items.length === 1 ? 'Label · ' + up(items[0].tag) : plural(items.length, 'label');
  return (
    <InfoSheet open={open} title={title} name="labels" wide={items.length > 1}
      foot={<>
        <button type="button" className="rh-btn is-ghost" onClick={() => act('share')} disabled={!!busy} data-rx-share><Icon name="send" size={15} /><span>Share or save</span></button>
        <button type="button" className="rh-btn is-primary" onClick={() => act('print')} disabled={!!busy} data-rx-print><Icon name="document" size={15} /><span>Print</span></button>
      </>}>
      <div className="rx-labels" aria-busy={imgs.length < Math.min(12, items.length)}>
        {imgs.map((x, k) => <m.img key={x.tag + k} src={x.url} alt={'Label ' + x.tag} className="rx-label" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} />)}
        {imgs.length < Math.min(12, items.length) && <div className="rh-loading" aria-label="Drawing labels"><span style={{ width: '80%' }} /></div>}
        {items.length > 12 && <p className="rx-help">+ {items.length - 12} more print with these.</p>}
      </div>
      <p className="rx-help">Brother P-touch, 24 mm TZe tape. On a computer choose the Brother printer; on a phone, share to the Brother app.</p>
    </InfoSheet>
  );
}

// ---------- pick tools and print their labels together ----------
export function BatchSheet({ d }) {
  const open = !!d && d.kind === 'batch';
  const list = useMemo(() => (open ? tools() : []), [open && d.at]);
  const cats = useMemo(() => Array.from(new Set(list.map(i => i.category).filter(Boolean))).sort(), [list]);
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), [picked, setPicked] = useState({});
  useEffect(() => { if (open) { setQ(''); setCat(''); setPicked({}); } }, [open && d.at]);
  const shown = list.filter(i => (!cat || i.category === cat) && (!q || (i.tag + ' ' + i.asset + ' ' + i.category).toLowerCase().indexOf(q.toLowerCase()) >= 0));
  const n = Object.keys(picked).length, all = shown.length > 0 && shown.every(i => picked[i.tag]);
  const toggle = (t, on) => setPicked(p => { const x = Object.assign({}, p); if (on) x[t] = 1; else delete x[t]; return x; });
  return (
    <Sheet open={open} title="Print labels" sub="Tick the tools, then preview" onClose={closeDialog} className="rx-layer" wide label="Print labels"
      footer={<div className="rx-foot"><div className="rc-acts"><span className="rx-count">{n} selected</span>
        <button type="button" className="rh-btn is-ghost" onClick={closeDialog}><span>Cancel</span></button>
        <button type="button" className="rh-btn is-primary" disabled={!n} onClick={() => openDialog('labels', { items: list.filter(i => picked[i.tag]) })} data-rx-ok>
          <span>{n ? 'Preview ' + plural(n, 'label') : 'Preview labels'}</span></button></div></div>}>
      <div className="rx-form" data-rx-dialog="batch">
        <div className="rx-2">
          <label className="rx-search"><Icon name="search" size={16} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search tools" aria-label="Search tools" data-rc-autofocus /></label>
          <select className="rx-input" value={cat} onChange={e => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.map(c => <option key={c}>{c}</option>)}</select>
        </div>
        <label className="rx-check"><input type="checkbox" checked={all} onChange={e => shown.forEach(i => toggle(i.tag, e.target.checked))} data-rx-all /><span>Select all shown</span></label>
        <div className="rx-batch">
          {shown.length ? shown.map(i => (
            <label key={i.tag} className="rx-check is-row"><input type="checkbox" checked={!!picked[i.tag]} onChange={e => toggle(i.tag, e.target.checked)} data-rx-pick={i.tag} />
              <span><b>{i.tag}</b><small>{(i.asset || 'Unnamed tool') + (i.category ? ', ' + i.category : '')}</small></span></label>
          )) : <p className="rx-help">No matching tools. Try another search or category.</p>}
        </div>
      </div>
    </Sheet>
  );
}

// ---------- the camera ----------
export function ScanSheet({ d, onTag }) {
  const open = !!d && d.kind === 'scan';
  const video = useRef(null);
  const [msg, setMsg] = useState({ t: 'Point the camera at a tool’s QR label', err: false });
  useEffect(() => {
    if (!open) return undefined;
    let stream = null, raf = 0, done = false, busy = false, last = 0, reader = null, stopped = false;
    const stop = () => { stopped = true; cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
    setMsg({ t: 'Point the camera at a tool’s QR label', err: false });
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = Date.now(); if (busy || done || now - last < 140 || !reader) return; last = now;
      busy = true;
      reader.read(video.current).then(text => {
        busy = false; if (!text || done) return;
        const tag = window.HHScan.tagFrom(text);
        if (!tag) { setMsg({ t: 'That QR code isn’t a Hero HQ tool label.', err: true }); return; }
        done = true;
        if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) { /* fine */ }
        stop(); onTag(tag, d.mode);
      }, () => { busy = false; });
    };
    (async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.HHScan) { setMsg({ t: 'This browser can’t open the camera. Type the tag instead.', err: true }); return; }
      try {
        const r = window.HHScan.reader();
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (stopped) { stop(); return; }
        if (video.current) { video.current.srcObject = stream; await video.current.play().catch(() => {}); }
        reader = await r;
        loop();
      } catch (e) {
        const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
        setMsg({ t: denied ? 'Camera access is blocked. Allow the camera for Hero HQ in your phone’s settings, then try again.' : e && e.name === 'NotFoundError' ? 'No camera found on this device.' : (e && e.message) || 'Couldn’t start the camera.', err: true });
        stop();
      }
    })();
    const hide = () => { if (document.hidden) { stop(); closeDialog(); } };
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); stop(); if (video.current) video.current.srcObject = null; };
  }, [open && d.at]);
  return (
    <Sheet open={open} title="Scan a tool" sub="Its QR label" onClose={closeDialog} className="rx-layer rx-scan-layer" label="Scan a tool label"
      footer={<div className="rx-foot"><div className="rc-acts"><button type="button" className="rh-btn is-ghost" onClick={() => openDialog('find', { mode: d && d.mode })}><span>Type the tag</span></button>
        <button type="button" className="rh-btn is-ghost" onClick={closeDialog}><span>Cancel</span></button></div></div>}>
      <div className="rx-scan" data-rx-dialog="scan">
        <div className="rx-scan-view"><video ref={video} playsInline muted autoPlay /><span className="rx-scan-frame" aria-hidden="true"><i /><i /><i /><i /></span></div>
        <p className={'rx-scan-msg' + (msg.err ? ' is-err' : '')} role="status">{msg.t}</p>
      </div>
    </Sheet>
  );
}
