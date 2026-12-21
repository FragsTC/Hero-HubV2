// Settings sections for managers and admins: Shop TV and Crew goal (js/shop-tv.js keeps the data and the saves:
// window.hqShopTvData), and ServiceMinder for admins on the pilot list (js/smjobs-setup.js: window.hqSmSetup.api).
// Same rows, words and rules as the previous page; the shop TV's own styles (stv-*, stg-*) still come from js/shop-tv.js.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { Btn, Ic, Note, Row, Section, Switch } from './parts.jsx';

const TV = () => window.hqShopTvData || null;
const SM = () => (window.hqSmSetup && window.hqSmSetup.api) || null;

function TvIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2.5" /><path d="M8 21h8" opacity=".5" /><path d="M12 17v4" opacity=".5" /></svg>;
}
function SecHead({ id, icon, title, sub, phone }) {
  return (
    <header className="st-sec-h">
      <span className={'st-sec-ic' + (id === 'goal' ? ' is-warning' : ' stv-ic')} aria-hidden="true">{icon}</span>
      <div><h3 id={'st-' + id + '-t'}>{title}</h3>{!phone && sub ? <p>{sub}</p> : id === 'goal' ? <p>{sub}</p> : null}</div>
    </header>
  );
}
function since(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? 'since ' + t : 'since ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ---------- Shop TV ----------
export function ShopTv({ phone }) {
  const tv = TV(); if (!tv) return null;
  const s = tv.state(), st = s.status;
  const [to, setTo] = useState(''), [text, setText] = useState(''), [pair, setPair] = useState(false);
  const MAX = (window.hqShopTv && window.hqShopTv.maxShout) || 120, HINT = (window.hqShopTv && window.hqShopTv.hint) || '';
  const mode = (st && st.mode) || 'w', demo = !!(st && st.demo);
  const staff = (s.staff || []).filter(p => p && p.active !== false && p.display_name);
  const send = async e => { e.preventDefault(); if (await tv.shout(to, text)) { setTo(''); setText(''); } };
  const disc = async () => {
    const ok = window.hqConfirm ? await window.hqConfirm('The TV stops showing the board and goes back to its code screen.', { title: 'Disconnect the shop TV?', ok: 'Disconnect', danger: true }) : false;
    if (ok) tv.disconnect();
  };
  let head, sub = null, acts = null;
  if (s.statusErr) { head = 'Couldn’t check the TV'; sub = <span className="stv-err">Check your signal. <button type="button" className="fx-link" onClick={() => tv.retry()}>Try again</button></span>; }
  else if (!st) head = 'Checking…';
  else if (st.has_code) {
    head = 'TV connected';
    const by = st.connected_by ? 'Connected by ' + String(st.connected_by).split(/\s+/)[0] : (st.connected_at ? '' : 'Connected with a TV link');
    sub = <><span><i />Showing the board</span>{st.connected_at && <span>{since(st.connected_at)}</span>}{by && <span>{by}</span>}</>;
    acts = <><Btn onClick={() => setPair(true)}>Connect a different TV</Btn><Btn kind="is-danger" disabled={!!s.busy.disc} onClick={disc}>Disconnect</Btn></>;
  } else {
    head = 'No TV connected';
    sub = <span>Open {tv.tvAddr()} on the TV to get a code.</span>;
    acts = <Btn kind="primary" onClick={() => setPair(true)}><TvIcon />Connect a TV</Btn>;
  }
  return (
    <section className="fx-card st-sec stv" id="st-shoptv" aria-labelledby="st-shoptv-t" data-rst-sec="shoptv">
      <SecHead id="shoptv" icon={<TvIcon />} title="Shop TV" sub="What the shop TV shows. Only managers and admins see this." phone={phone} />
      <Row label="Board" help="This week’s race or this month’s. It changes only when someone picks." extra="is-stack-sm">
        <div className="fx-seg stv-mode" role="radiogroup" aria-label="The TV shows">
          {[['w', 'Week'], ['m', 'Month']].map(o => <button key={o[0]} type="button" role="radio" aria-checked={mode === o[0]} className={mode === o[0] ? 'on' : ''} disabled={!st} onClick={() => tv.setMode(o[0])}>{o[1]}</button>)}
        </div>
      </Row>
      <Row label="Demo mode" help={<>Made-up people on the TV, with every feature playing on a loop. Nothing fake is saved. Turn it off to go back to the real board. <a className="stv-demo-try" href="/tv.html?demo" target="_blank" rel="noopener">Preview on this device</a></>} extra="is-stack-sm">
        <span className="stv-demo-c"><Switch on={demo} disabled={!st || !!s.busy.demo} label="Demo mode on the shop TV" onChange={() => tv.setDemo()} /></span>
      </Row>
      <Row label="Morning huddle" help="Plays the huddle on the TV now." extra="is-stack-sm"><Btn icon="users" disabled={!!s.busy.huddle} onClick={() => tv.huddle()}>Start huddle</Btn></Row>
      <Row label="Send a shout-out" help="Shows full screen on the TV for a few seconds." extra="is-stack">
        <form className="stv-shout" noValidate onSubmit={send}>
          <select className="fx-input" aria-label="Teammate" value={to} onChange={e => setTo(e.target.value)}>
            <option value="">Choose a teammate…</option>
            {staff.map(p => <option key={p.user_id} value={p.user_id}>{p.display_name}</option>)}
          </select>
          <textarea className="fx-input" rows={2} maxLength={MAX} aria-label="What did they do?" placeholder="What did they do?" aria-describedby="rst-shout-hint" value={text} onChange={e => setText(e.target.value)} />
          <p className="stv-hint" id="rst-shout-hint"><span>{HINT}</span><em>{text.length}/{MAX}</em></p>
          <Btn type="submit" kind="primary" icon="star" disabled={!!s.busy.shout}>Send to the TV</Btn>
        </form>
      </Row>
      <div className="rst-code-box">
        <div className="stv-conn" aria-live="polite">
          <div className="stv-conn-l">TV</div>
          <AnimatePresence mode="wait" initial={false}>
            <m.div key={head} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
              <div className="stv-conn-h">{head}</div>
              {sub && <div className="stv-conn-s">{sub}</div>}
              {acts && <div className="stv-conn-a">{acts}</div>}
            </m.div>
          </AnimatePresence>
        </div>
      </div>
      <PairSheet open={pair} onClose={() => setPair(false)} replacing={!!(st && st.has_code)} />
    </section>
  );
}

// Connect a TV: the TV shows a six-character code (tv.html); typing it here makes that TV the shop TV.
function PairSheet({ open, onClose, replacing }) {
  const [v, setV] = useState(['', '', '', '', '', '']), [note, setNote] = useState(''), [bad, setBad] = useState(false), [busy, setBusy] = useState(false);
  const ins = useRef([]);
  const plain = replacing ? 'Connecting replaces the TV that’s on now.' : 'Letters and numbers. Capitals don’t matter.';
  useEffect(() => { if (open) { setV(['', '', '', '', '', '']); setNote(plain); setBad(false); setBusy(false); setTimeout(() => { const f = ins.current[0]; if (f) f.focus(); }, 80); } }, [open]);
  const submit = async code => {
    const c = code != null ? code : v.join('');
    if (c.length < 6) { setNote('Type all six characters.'); setBad(true); const f = ins.current[c.length]; if (f) f.focus(); return; }
    if (busy) return;
    setBusy(true); setBad(false); setNote('Connecting…');
    try { await window.hqShopTvData.claim(c); onClose(); }
    catch (e) { setNote(window.hqShopTvData.reason(e)); setBad(true); setV(['', '', '', '', '', '']); const f = ins.current[0]; if (f) f.focus(); }
    finally { setBusy(false); }
  };
  const fill = (from, text) => {
    const ok = window.hqShopTvData.okChar;
    const ch = String(text || '').toUpperCase().split('').filter(c => ok(c));
    const nv = v.slice(); let i = from;
    ch.forEach(c => { if (i < 6) { nv[i] = c; i++; } });
    setV(nv); if (bad) { setBad(false); setNote(plain); }
    const f = ins.current[Math.min(i, 5)]; if (f) f.focus();
    if (nv.join('').length === 6) submit(nv.join(''));
  };
  const key = (e, i) => {
    if (e.key === 'Backspace' && !v[i] && i > 0) { e.preventDefault(); const nv = v.slice(); nv[i - 1] = ''; setV(nv); ins.current[i - 1].focus(); }
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); ins.current[i - 1].focus(); }
    else if (e.key === 'ArrowRight' && i < 5) { e.preventDefault(); ins.current[i + 1].focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); submit(); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Connect a TV" className="rst-layer"
      footer={<><Button kind="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => submit()} busy={busy}>Connect</Button></>}>
      <div className={'stv-pair' + (bad ? ' is-bad' : '')}>
        <p>Type the code on the TV screen.</p>
        <m.div className="stv-boxes" role="group" aria-label="TV code" animate={bad ? { x: [0, -6, 6, -3, 0] } : { x: 0 }} transition={{ duration: 0.35 }}>
          {v.map((c, i) => (
            <React.Fragment key={i}>
              {i === 3 && <span className="stv-dash" aria-hidden="true" />}
              <input ref={el => { ins.current[i] = el; }} type="text" inputMode="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={1}
                aria-label={'Character ' + (i + 1) + ' of 6'} value={c} disabled={busy}
                onChange={e => { const t = e.target.value; const nv = v.slice(); nv[i] = ''; setV(nv); fill(i, t); }}
                onKeyDown={e => key(e, i)} onPaste={e => { const t = (e.clipboardData || window.clipboardData).getData('text'); if (t) { e.preventDefault(); fill(i, t); } }} />
            </React.Fragment>
          ))}
        </m.div>
        <p className="stv-pair-n" role={bad ? 'alert' : undefined}>{note}</p>
      </div>
    </Sheet>
  );
}

// ---------- Crew goal ----------
function Num({ value, label, ro, invalid, onChange, id }) {
  return (
    <label className={'stg-num' + (ro ? ' is-ro' : '')}>
      <input type="text" inputMode="numeric" autoComplete="off" maxLength={6} id={id} value={value} aria-label={label} readOnly={ro} aria-readonly={ro || undefined} aria-invalid={invalid || undefined}
        aria-describedby={invalid ? 'rst-goal-err' : undefined} onChange={e => onChange && onChange(+e.target.value.replace(/\D/g, '').slice(0, 6) || 0)} />
      <span aria-hidden="true">pts</span>
    </label>
  );
}
export function CrewGoal() {
  const tv = TV(); if (!tv) return null;
  const G = tv.goal, g = G.state();
  const bar = useRef(null);
  const head = (
    <header className="st-sec-h"><span className="st-sec-ic is-warning" aria-hidden="true"><Ic name="trophy" size={22} /></span>
      <div><h3 id="st-goal-t">Crew goal</h3><p>One target the whole crew fills together. It shows on the shop TV.</p></div></header>
  );
  // Names under the markers that would run into each other on a narrow bar: the goal's name always shows, then the
  // earliest ones that fit.
  useLayoutEffect(() => {
    const el = bar.current; if (!el) return;
    const ems = [...el.querySelectorAll('.stg-mk em')]; if (ems.length < 2) return;
    ems.forEach(e => { e.style.visibility = ''; });
    const last = ems[ems.length - 1].getBoundingClientRect(); if (!last.width) return;
    let prev = null;
    ems.slice(0, -1).forEach(e => { const r = e.getBoundingClientRect(); if ((prev && r.left < prev.right + 6) || r.right > last.left - 6) { e.style.visibility = 'hidden'; return; } prev = r; });
  });
  if (!g.loaded) {
    return (
      <section className="fx-card st-sec stg" id="st-goal" aria-labelledby="st-goal-t" data-rst-sec="goal">
        {head}
        {g.err
          ? <Row label="Couldn’t load the crew goal" help="Check your signal, then try again."><Btn onClick={() => G.retry()}>Try again</Btn></Row>
          : <Row label="Loading the goal…" />}
      </section>
    );
  }
  const st = g.st, p = st.p, c = st[p], n = c.r.length, chk = g.check, badSel = chk ? chk.bad.join(',') : '';
  const isBad = sel => badSel.indexOf(sel) >= 0;
  const t = c.target || 0, have = g.have[p], base = t > 0 ? t : 1, h = Math.max(0, Math.min(have || 0, base));
  const mon = new Date().toLocaleDateString('en-US', { month: 'long', timeZone: 'America/New_York' });
  const full = n >= G.REWARDS;
  return (
    <section className="fx-card st-sec stg" id="st-goal" aria-labelledby="st-goal-t" data-rst-sec="goal">
      {head}
      <Row label="Show on the TV" help="The goal bar sits under the podium." extra="is-stack-sm">
        <Switch on={!!st.on} label="Show the crew goal on the TV" onChange={on => G.edit(s => { s.on = on; })} />
      </Row>
      <Row label="Goal for" help="The bar fills over the week or the month." extra="is-stack-sm">
        <div className="fx-seg stg-seg" role="radiogroup" aria-label="Goal for">
          {[['w', 'This week'], ['m', 'This month']].map(o => <button key={o[0]} type="button" role="radio" aria-checked={p === o[0]} className={p === o[0] ? 'on' : ''} onClick={() => G.edit(s => { s.p = o[0]; })}>{o[1]}</button>)}
        </div>
      </Row>
      <Row label="Target" help={p === 'w' ? 'Points the crew needs by Sunday night.' : 'Points the crew needs by the end of the month.'} extra="is-stack-sm">
        <Num value={c.target} label="Target in points" invalid={isBad('target')} onChange={v => G.edit(s => { s[s.p].target = v; })} />
      </Row>
      <div className="st-row is-stack stg-rewards">
        <div className="st-row-l"><strong>Rewards</strong><span>They unlock as the bar fills. The last one is the goal.</span></div>
        <div className="stg-list">
          <AnimatePresence initial={false}>
            {c.r.map((x, i) => {
              const last = i === n - 1, nm = String(x.name || '');
              return (
                <m.div key={(last ? 'goal' : 'r') + i + ':' + n} className={'stg-r' + (last ? ' is-goal' : '')} layout="position" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={SPRING}>
                  <Num value={last ? c.target : x.at} ro={last} label={'Reward ' + (i + 1) + ' points' + (last ? ', the same as the target' : '')} invalid={isBad('[data-gf="v"][data-gi="' + i + '"]')}
                    onChange={v => G.edit(s => { s[s.p].r[i].at = v; })} />
                  <input type="text" className="fx-input stg-name" data-rst-reward={i} value={nm} maxLength={G.NAME} placeholder="What the crew gets" aria-label={'Reward ' + (i + 1) + ' name'}
                    aria-invalid={isBad('[data-gf="n"][data-gi="' + i + '"]') || undefined} onChange={e => G.rename(i, e.target.value)} />
                  {last ? <span className="stg-tag" title="The last reward is the goal">Goal</span>
                    : <button type="button" className="stg-del" aria-label={'Remove ' + (nm.trim() || 'this reward')} onClick={() => G.removeReward(i)}><Ic name="trash" size={20} /></button>}
                </m.div>
              );
            })}
          </AnimatePresence>
        </div>
        <Note text={chk ? chk.msg : ''} className="stg-err" role="alert" />
        <span id="rst-goal-err" hidden>{chk ? chk.msg : ''}</span>
        <button type="button" className="stg-add" disabled={full} onClick={() => { const at = G.addReward(); setTimeout(() => { const f = document.querySelector('[data-rst-reward="' + at + '"]'); if (f) f.focus(); }, 30); }}>
          <Ic name="plus" size={20} /><span>{full ? G.REWARDS + ' rewards is the most' : 'Add a reward'}</span>
        </button>
      </div>
      <div className="st-row is-stack stg-tvrow">
        <div className="st-row-l"><strong>On the TV</strong><span>{g.hint[p] || 'The bar fills as the crew scores.'}</span></div>
        <div className="stg-tv" aria-hidden="true">
          <div className="stg-tv-t"><span>{p === 'w' ? 'Shop goal' : 'Shop goal, ' + mon}</span><b><span>{have == null ? '0' : G.fmt(have)}</span> <small>/ {G.fmt(t)} pts</small></b></div>
          <div className="stg-tv-bar" ref={bar}>
            <m.i className="stg-tv-fill rst-fill" initial={false} animate={{ scaleX: h / base }} transition={{ type: 'spring', stiffness: 120, damping: 22 }} />
            {c.r.map((x, i) => {
              const at = i === n - 1 ? t : x.at, pos = Math.min(100, Math.max(0, at / base * 100)), al = pos < 14 ? ' is-l' : pos > 86 ? ' is-r' : '';
              return <i key={i} className={'stg-mk' + ((have || 0) >= at && at > 0 ? ' on' : '') + al} style={{ left: pos.toFixed(2) + '%' }}><em>{String(x.name || '').trim() || 'Reward'}</em></i>;
            })}
          </div>
        </div>
      </div>
      <div className="st-row st-row-act stg-foot">
        <Btn kind="primary" disabled={!!chk || g.busy || !g.dirty} onClick={() => G.save()}>Save goal</Btn>
        <Btn disabled={g.busy || !g.dirty} onClick={() => G.discard()}>Discard changes</Btn>
      </div>
    </section>
  );
}

// ---------- ServiceMinder (admins on the pilot list) ----------
export function ServiceMinder({ phone }) {
  const sm = SM(); if (!sm || !sm.allowed()) return null;
  const s = sm.state(), d = s.data;
  let body;
  if (s.err && !d) body = <p className="sm-note">Couldn’t load the ServiceMinder setup. <button type="button" className="fx-link" onClick={() => sm.reload()}>Try again</button></p>;
  else if (!d) body = <p className="sm-note fx-muted">Loading…</p>;
  else body = <div className="sm-wrap"><SmSync sm={sm} s={s} /><SmAgents sm={sm} s={s} /><SmHomes sm={sm} s={s} />{sm.owner() && <><SmAccess sm={sm} s={s} /><SmPreview sm={sm} /></>}</div>;
  return <Section id="smx" tone="secondary" title="ServiceMinder" sub="Jobs copied from ServiceMinder. Hero HQ never changes anything there." phone={phone}>{body}</Section>;
}
function Chip({ tone, children }) { return <span className={'smj-chip' + (tone ? ' ' + tone : '')}>{children}</span>; }
function SmSync({ sm, s }) {
  const d = s.data, runs = d.runs || [], r = runs[0], busy = s.sync || !!d.running;
  let chip, line;
  if (busy) { chip = <Chip>Syncing</Chip>; line = <b>Checking ServiceMinder for changes</b>; }
  else if (!r) { chip = <Chip>Waiting</Chip>; line = <b>No syncs yet</b>; }
  else if (r.ok === true) { chip = <Chip tone="ok">Healthy</Chip>; line = <><b>Last sync {sm.when(r.started_at)}</b> ({sm.ago(r.started_at)})</>; }
  else { chip = r.ok === false ? <Chip tone="bad">Failed</Chip> : <Chip tone="warn">Did not finish</Chip>; line = <><b>{r.ok === false ? 'Last sync failed' : 'Last sync did not finish'}</b>, {sm.when(r.started_at)}{r.ok === false && r.error ? <><br />{r.error}</> : null}</>; }
  return (
    <div className="sm-blk">
      <div className="smj-top"><h4>Sync</h4>{chip}</div>
      <p>{line}</p>
      <p>Runs every 20 minutes, 6 AM to 8 PM, Monday to Saturday, and a full check runs each night. Hero HQ never changes anything in ServiceMinder.</p>
      <div className="smj-btns"><m.button type="button" className="smj-btn is-slim is-fill" disabled={busy} onClick={() => sm.syncNow()} whileTap={busy ? undefined : { scale: 0.97 }} transition={SPRING}>{s.sync ? 'Syncing' : 'Sync now'}</m.button></div>
      {runs.length > 0 && <div className="smj-runs">{runs.slice(0, 4).map((x, i) => <div key={x.started_at + i}><b>{sm.when(x.started_at)}</b><span>{(sm.KIND[x.kind] || 'Run') + ': ' + sm.runLine(x)}</span></div>)}</div>}
    </div>
  );
}
function SmAgents({ sm, s }) {
  const list = sm.agents(), n = list.filter(sm.needsLink).length;
  const head = n === 0 ? 'Every agent is linked' : n === 1 ? '1 Agent Needs Linking' : n + ' Agents Need Linking';
  return (
    <div className="sm-blk">
      <h4>{head}</h4>
      <p>Tell Hero HQ what each ServiceMinder agent is. A job reaches a tech’s phone once its truck and people are linked.</p>
      {list.length ? sm.sorted().map(a => <SmAgent key={a.id} sm={sm} s={s} a={a} />) : <p>No agents yet. They appear after the first sync.</p>}
    </div>
  );
}
function SmAgent({ sm, s, a }) {
  const id = String(a.id), kind = ['truck', 'person', 'calendar'].indexOf(a.kind) >= 0 ? a.kind : 'unknown', b = !!s.busy['a' + id];
  const jobs = +a.jobs_30d || 0, sub = jobs ? 'On ' + sm.plural(jobs, 'job', 'jobs') + ' in the last 30 days' : 'No jobs in the last 30 days';
  let cur = '', opts;
  if (kind === 'truck') {
    cur = String(a.truck || '').trim();
    const names = ((s.data && s.data.trucks) || []).slice(); if (cur && names.indexOf(cur) < 0) names.push(cur);
    opts = [<option key="" value="">Not linked</option>].concat(names.map(nm => <option key={nm} value={nm}>{nm}</option>));
  } else if (kind === 'person') {
    cur = a.user_id ? String(a.user_id) : '';
    opts = [<option key="" value="">Not linked</option>].concat(sm.staff().map(p => <option key={p.user_id} value={p.user_id}>{p.name}</option>));
  } else opts = [<option key="" value="">{kind === 'calendar' ? 'No link needed' : 'Pick a kind first'}</option>];
  const stt = kind === 'calendar' ? ['', 'Calendar'] : sm.isLinked(a) ? ['ok', 'Linked'] : kind === 'unknown' ? ['warn', 'Not set'] : ['warn', 'Not linked'];
  return (
    <div className="smj-set">
      <div className="who" data-no-tc>{a.name}<small>{sub}</small></div>
      <label data-no-tc>Kind<select value={kind} disabled={b} onChange={e => sm.setKind(id, e.target.value)}><option value="unknown">Not set</option><option value="truck">Truck</option><option value="person">Person</option><option value="calendar">Calendar</option></select></label>
      <label data-no-tc>Links to<select value={cur} disabled={b || kind === 'calendar' || kind === 'unknown'} onChange={e => sm.setLink(id, e.target.value)}>{opts}</select></label>
      <Chip tone={stt[0]}>{stt[1]}</Chip>
    </div>
  );
}
function SmHomes({ sm, s }) {
  const trucks = sm.truckAgents(), staff = sm.staff();
  return (
    <div className="sm-blk">
      <h4>Home trucks</h4>
      <p>A tech also sees every job on their home truck, even one they were not added to.</p>
      {staff.length ? staff.map(p => (
        <div className="smj-set" key={p.user_id}>
          <div className="who" data-no-tc>{p.name}</div>
          <label data-no-tc>Home truck<select value={sm.homeOf(p.user_id)} disabled={!!s.busy['h' + p.user_id]} onChange={e => sm.setHome(p.user_id, e.target.value)}>
            <option value="">No home truck</option>
            {trucks.map(a => <option key={a.id} value={String(a.id)}>{String(a.truck || '').trim() || a.name}</option>)}
          </select></label>
        </div>
      )) : <p>No staff found.</p>}
    </div>
  );
}
function SmAccess({ sm, s }) {
  const d = s.draft || { everyone: false, users: {} }, own = (s.data && s.data.owner) || sm.me(), b = !!s.busy.access;
  return (
    <div className="sm-blk">
      <h4>Who can see ServiceMinder</h4>
      <p>Only people on this list get the Jobs page. You always stay on it.</p>
      <div className="smj-set sm-switch">
        <div className="who">Everyone<small>Turn on to give every signed-in person the Jobs page.</small></div>
        <Switch on={!!d.everyone} disabled={b} label="Everyone" onChange={on => sm.setEveryone(on)} />
      </div>
      {sm.staff().map(p => {
        const mine = String(p.user_id) === String(own);
        return (
          <label className="smj-set sm-check" key={p.user_id}>
            <input type="checkbox" checked={!!(d.users[p.user_id] || mine)} disabled={mine || b} onChange={e => sm.setUser(p.user_id, e.target.checked)} />
            <span className="who" data-no-tc>{p.name}{mine && <small>You</small>}</span>
          </label>
        );
      })}
      <div className="smj-btns"><m.button type="button" className="smj-btn is-slim is-fill" disabled={b || !s.dirty} onClick={() => sm.saveAccess()} whileTap={{ scale: 0.97 }} transition={SPRING}>{b ? 'Saving' : 'Save'}</m.button></div>
    </div>
  );
}
function SmPreview({ sm }) {
  const me = sm.me();
  return (
    <div className="sm-blk">
      <h4>View Jobs as</h4>
      <p>Open the Jobs page the way one person sees it. Nothing is saved on this device, and Stop brings you back to your own view.</p>
      <div className="smj-set"><label data-no-tc>Person<select value="" onChange={e => sm.previewAs(e.target.value)}>
        <option value="">Pick a person</option>
        {sm.staff().filter(p => String(p.user_id) !== me).map(p => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}
      </select></label></div>
    </div>
  );
}
