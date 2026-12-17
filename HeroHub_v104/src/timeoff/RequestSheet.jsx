// Request time off: who it's for (managers), the type, a month to pick days on, and what's left after.
// Tap weekdays to add them, or drag across a run of days. Past days, weekends, a company holiday and days the person
// already has off or pending can't be picked. The X, Esc or a tap outside keep the picks for next time; Cancel drops them.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Button } from '../home/ui/index.jsx';
import { Sheet, MonthStep, stepMonth } from './ui.jsx';
import * as M from './model.js';
import { ensureTeam, teamCovered } from './store.js';
import { submitRequest } from './actions.js';

export function useRequestDraft(S) {
  const [d, setD] = useState({ staffId: '', picked: [], note: '', kind: 'vacation', y: new Date().getFullYear(), m: new Date().getMonth() });
  // Default to yourself once signed in.
  useEffect(() => { if (!d.staffId && S.me.uid) setD(x => ({ ...x, staffId: S.me.uid })); }, [S.me.uid]);
  return [d, setD];
}

function Picker({ S, staffId, picked, onPick, y, mo }) {
  const tk = M.todayKey(), grid = useRef(null), drag = useRef(null);
  const sel = new Set(picked);
  const first = new Date(y, mo, 1).getDay(), n = new Date(y, mo + 1, 0).getDate();
  const set = (dk, on) => {
    if (!dk || M.dayBlocked(S, staffId, dk, tk) || sel.has(dk) === on) return;
    if (on) sel.add(dk); else sel.delete(dk);
    onPick([...sel].sort());
  };
  const dayAt = (x, yy) => { const t = document.elementFromPoint(x, yy); const b = t && t.closest && t.closest('[data-dk]'); return b && grid.current && grid.current.contains(b) ? b : null; };
  useEffect(() => { const stop = () => { drag.current = null; }; window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop); return () => { window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); }; }, []);
  const cells = [];
  const stateOf = d => { if (d < 1 || d > n) return ''; const dk = M.dateKey(y, mo, d), st = M.dayState(S, staffId, dk); return st === 'hol' ? '' : st || (sel.has(dk) ? 'sel' : ''); };
  for (let i = 0; i < first; i++) cells.push(<span key={'e' + i} className="rt-d is-empty" aria-hidden="true" />);
  for (let d = 1; d <= n; d++) {
    const dk = M.dateKey(y, mo, d), wd = (first + d - 1) % 7, st = M.dayState(S, staffId, dk), past = dk < tk, wk = wd % 6 === 0;
    const on = !st && sel.has(dk) && !wk, key = stateOf(d), cls = ['rt-d'];
    if (wk) cls.push('is-wk'); if (past) cls.push('is-past'); if (dk === tk) cls.push('is-today'); if (st) cls.push('is-st', 'is-' + st); if (on) cls.push('is-sel');
    if (key) { const prev = wd !== 0 && stateOf(d - 1) === key, next = wd !== 6 && stateOf(d + 1) === key; if (prev || next) { cls.push('is-run'); if (!prev) cls.push('is-run-s'); if (!next) cls.push('is-run-e'); } }
    let tip = '';
    if (st === 'hol') tip = (M.holidayOn(S, dk).title || 'Holiday') + ' (company holiday)';
    else if (st) { const r = M.requestsOn(S, staffId, dk)[0]; tip = M.STATE_WORDS[st] + (r && r.note ? ': ' + r.note : ''); }
    else if (wk) tip = 'Weekend (not a workday)';
    const off = !!st || past || wk;
    cells.push(<button key={dk} type="button" className={cls.join(' ')} data-dk={dk} aria-disabled={off ? 'true' : undefined} aria-pressed={on}
      aria-label={M.fmtFull(dk) + (st ? ', ' + M.STATE_WORDS[st] : past ? ', past' : wk ? ', weekend' : '')} title={tip || undefined}
      onClick={e => { if (e.detail === 0 && !off) set(dk, !sel.has(dk)); }}><b>{d}</b></button>);
  }
  return (
    <div ref={grid} className="rt-grid" role="group" aria-labelledby="rt-req-month" style={{ touchAction: 'pan-y' }}
      onPointerDown={e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const b = e.target.closest('[data-dk]'); if (!b || b.getAttribute('aria-disabled')) return;
        try { if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId); } catch (err) { /* not captured */ }
        drag.current = sel.has(b.dataset.dk) ? 'off' : 'on';
        set(b.dataset.dk, drag.current === 'on');
      }}
      onPointerMove={e => { if (!drag.current) return; const b = dayAt(e.clientX, e.clientY); if (b) set(b.dataset.dk, drag.current === 'on'); }}>
      {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x, i) => <span key={'w' + i} className="rt-dow" aria-hidden="true">{x}</span>)}
      {cells}
    </div>
  );
}

function AlsoOff({ S, dates, staffId }) {
  const from = dates[0], to = dates[dates.length - 1];
  const ready = !!from && teamCovered(from, to);
  useEffect(() => { if (from && !ready) ensureTeam(from, to).catch(() => {}); }, [from, to, ready]);
  if (!from) return null;
  if (!ready) return <p className="rt-also is-wait" role="status">Checking who else is off…</p>;
  const list = M.alsoOff(S.team, dates, staffId), names = M.shortNames(S.team);
  return (
    <p className={'rt-also' + (list.length ? ' has-people' : '')} role="status" aria-live="polite">
      <Icon name="users" size={16} />
      <span>{list.length ? <><b>Also off: </b>{list.map(p => (names[p.name] || p.name) + ' (' + M.runs(p.dates).map(M.compactRun).join(', ') + (p.pending ? ', pending' : '') + ')').join(', ')}</> : 'Nobody else is off ' + (dates.length > 1 ? 'those days.' : 'that day.')}</span>
    </p>
  );
}

export function RequestSheet({ S, open, onClose, draft, setDraft }) {
  const mgr = M.isManager(S), admin = M.isAdmin(S), [busy, setBusy] = useState(false);
  const staffId = mgr ? draft.staffId || S.me.uid : S.me.uid;
  const name = M.staffName(S, staffId, staffId === S.me.uid ? S.me.name : '');
  // Picks the person already has (after switching who it's for) are dropped.
  const picked = useMemo(() => draft.picked.filter(dk => !M.dayState(S, staffId, dk)), [draft.picked, S, staffId]);
  const hrs = picked.length * M.HOURS_PER_DAY, b = M.balance(S, staffId), left = b.available - hrs, tk = M.todayKey();
  const lines = M.warnings(S, staffId, name, picked, tk, M.hireDate(staffId));
  const people = useMemo(() => { const a = M.activeStaff(S); return a.some(x => x.id === S.me.uid) || !S.me.uid ? a : [{ id: S.me.uid, name: S.me.name }].concat(a); }, [S.staff, S.me.uid]);
  const verb = admin ? 'Add Time Off' : 'Submit request';
  const send = async () => {
    if (busy) return;
    setBusy(true);
    const st = await submitRequest({ staffId, name, dates: picked, note: draft.note.trim(), kind: draft.kind });
    setBusy(false);
    if (st) { setDraft(d => ({ ...d, picked: [], note: '', kind: 'vacation' })); onClose(); }
  };
  return (
    <Sheet open={open} onClose={onClose} id="rt-req" title="Request time off" wide
      foot={<>
        <div className="rt-total" data-rt-total>{picked.length ? <><b>{picked.length} day{picked.length > 1 ? 's' : ''}</b>, {hrs} hrs</> : 'No days picked'}</div>
        <button type="button" className="rh-btn is-ghost" onClick={() => { setDraft(d => ({ ...d, picked: [], note: '' })); onClose(); }}>Cancel</button>
        <button type="button" className="rh-btn is-primary" onClick={send} disabled={busy || !staffId || !picked.length} data-rt-submit
          aria-label={picked.length ? verb + ' for ' + picked.length + ' day' + (picked.length > 1 ? 's' : '') : verb}>
          <Icon name="send" size={15} /><span>{busy ? 'Sending…' : verb}</span>
        </button>
      </>}>
      <div className="rt-req">
        <div className="rt-req-cal">
          {mgr && (
            <label className="rt-field"><span className="rt-label">For</span>
              <span className="rt-sel"><Icon name="user" size={18} />
                <select value={staffId} onChange={e => setDraft(d => ({ ...d, staffId: e.target.value }))} data-rt-for>
                  {people.map(p => <option key={p.id} value={p.id}>{p.name}{p.id === S.me.uid ? ' (you)' : ''}</option>)}
                </select>
              </span>
            </label>
          )}
          <fieldset className="rt-kind">
            <legend className="rt-label">Type</legend>
            <div className="rt-kinds">
              {M.KINDS.map(([v, label, ic]) => (
                <label key={v} className={'rt-opt' + (draft.kind === v ? ' is-on' : '')}>
                  <input type="radio" name="rt-kind" value={v} checked={draft.kind === v} onChange={() => setDraft(d => ({ ...d, kind: v }))} />
                  <Icon name={ic} size={18} /><span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <MonthStep id="rt-req-month" y={draft.y} mo={draft.m} MONTHS={M.MONTHS} onStep={dir => setDraft(d => ({ ...d, ...stepMonth({ y: d.y, m: d.m }, dir) }))} />
          <Picker S={S} staffId={staffId} picked={picked} y={draft.y} mo={draft.m} onPick={p => setDraft(d => ({ ...d, picked: p }))} />
          <div className="rt-key" aria-hidden="true"><span><i className="is-sel" />Picked</span><span><i className="is-pend" />Pending</span><span><i className="is-appr" />Approved</span><span><i className="is-hol" />Holiday</span></div>
          <p className="rt-hint">Tap weekdays to add them, or drag across a run of days. Weekends are off and don’t count.</p>
        </div>
        <div className="rt-req-side">
          <p className="rt-label">Picked days</p>
          <ul className="rt-picked" data-rt-picked>
            {picked.length ? picked.map(dk => (
              <li key={dk}><span>{M.fmtDate(dk)}</span><em>{M.HOURS_PER_DAY} hrs</em>
                <button type="button" onClick={() => setDraft(d => ({ ...d, picked: d.picked.filter(x => x !== dk) }))} aria-label={'Remove ' + M.fmtDate(dk)}><Icon name="x" size={16} /></button></li>
            )) : <li className="is-empty">Pick days on the calendar.</li>}
          </ul>
          {staffId && <div className="rt-after"><span>Left after this request</span><b className={left < 0 ? 'is-over' : ''}>{left} hrs</b></div>}
          {lines.length > 0 && <div className="rt-warn" role="status">{lines.map((l, i) => <p key={i}>{l}</p>)}</div>}
          <AlsoOff S={S} dates={picked} staffId={staffId} />
          <label className="rt-field"><span className="rt-label">Note for your manager (optional)</span>
            <textarea rows={3} value={draft.note} onChange={e => setDraft(d => ({ ...d, note: e.target.value }))} placeholder="What it's for, if you want to say" data-rt-note />
          </label>
        </div>
      </div>
    </Sheet>
  );
}
