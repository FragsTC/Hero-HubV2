// Settings sections everyone gets: Appearance, Notifications, Sign-in, Profile and About. The data and the saves are
// js/settings.js's (window.hqSettings), js/passkey.js's (window.hqPasskey) and js/notify.js's (window.hhNotify).
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { Btn, Ic, Note, Row, Section, Switch, snack } from './parts.jsx';

const H = () => window.hqSettings || null;
const PK = () => window.hqPasskey || null;
const THUMB = { type: 'spring', stiffness: 520, damping: 40, mass: 0.7 };

// ---------- Appearance ----------
const THEMES = [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['shop', 'Shop', 'trophy'], ['system', 'System', 'settings']];
function themeNow() {
  if (typeof window.hhThemeMode === 'function') return window.hhThemeMode();
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}
export function Appearance({ phone }) {
  // Right after a tap the new theme may still be fading in (a view transition), so the tapped choice wins for a moment.
  const [pick, setPick] = useState(null);
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  const cur = pick || themeNow(), idx = Math.max(0, THEMES.findIndex(o => o[0] === cur));
  const choose = (k, e) => {
    setPick(k);
    const pt = e && (e.clientX || e.clientY) ? { x: e.clientX, y: e.clientY } : null;
    if (typeof window.hhSetThemeMode === 'function') window.hhSetThemeMode(k, pt);
    clearTimeout(t.current); t.current = setTimeout(() => setPick(null), 900);
  };
  const key = e => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = THEMES[(idx + dir + THEMES.length) % THEMES.length][0];
    choose(next, null);
    const b = e.currentTarget.querySelector('[data-rst-theme="' + next + '"]'); if (b) b.focus();
  };
  const help = cur === 'system' ? 'Follows your phone or computer’s setting.' : cur === 'shop' ? 'The shop TV’s look. Stays dark day and night, on this device only.' : 'Applies on this device only.';
  const seg = (
    <div className={'fx-seg st-theme' + (phone ? ' st-seg' : '')} style={phone ? { '--n': 4 } : undefined} role="radiogroup" aria-label="Theme" onKeyDown={key}>
      {phone && <m.i className="st-thumb rst-thumb" aria-hidden="true" initial={false} animate={{ x: idx * 100 + '%' }} transition={THUMB} />}
      {THEMES.map(o => (
        <button key={o[0]} type="button" role="radio" aria-checked={cur === o[0]} tabIndex={cur === o[0] ? 0 : -1} className={cur === o[0] ? 'on' : ''} data-rst-theme={o[0]} onClick={e => choose(o[0], e)}>
          {!phone && <Ic name={o[2]} size={18} />}<span>{o[1]}</span>
        </button>
      ))}
    </div>
  );
  const xmas = <Xmas phone={phone} />;
  if (phone) {
    return (
      <Section id="look" tone="warning" title="Appearance" phone>
        {seg}
        <p className="st-applies">{cur === 'shop' ? 'The shop TV’s look. Stays dark day and night.' : 'Applies on this device only.'}</p>
        {xmas}
      </Section>
    );
  }
  return (
    <Section id="look" tone="warning" title="Appearance" sub="How Hero HQ looks on this device.">
      <Row label="Theme" help={help} extra="is-stack">{seg}</Row>
      {xmas}
    </Section>
  );
}

// The Christmas theme switch (js/hq-xmas.js), only while it is in season. It ends Jan 5 2027; then the row goes away.
function Xmas({ phone }) {
  const x = window.hqXmas;
  const season = !!(x && (typeof x.inSeason === 'function' ? x.inSeason() : x.inSeason) && typeof x.on === 'function' && typeof x.set === 'function');
  if (!season) return null;
  return (
    <Row phone={phone} tile={['star', 'peach']} label="Christmas theme" help="Garland, lights and holiday colors. Turns off on its own after Jan 5. On this device only.">
      <Switch on={!!x.on()} label="Christmas theme on this device" onChange={v => x.set(v)} />
    </Row>
  );
}

// ---------- Notifications ----------
export function Notifications({ phone, st }) {
  const [busy, setBusy] = useState('');
  const p = st.push;
  const flip = on => { if (busy) return; setBusy(on ? 'on' : 'off'); Promise.resolve(H().push(on)).finally(() => setBusy('')); };
  let pill = null, help, btn = null, canFlip = false;
  if (!p) { pill = <span className="fx-pill">Checking…</span>; help = 'Time off decisions, @mentions and urgent notices.'; }
  else if (p.on) { pill = <span className="fx-pill ok"><span className="d" />On</span>; help = 'You get time off decisions, @mentions and urgent notices on this device, even when Hero HQ is closed.'; canFlip = true; btn = <Btn onClick={() => flip(false)} disabled={!!busy}>{busy ? 'Turning off…' : 'Turn off'}</Btn>; }
  else if (p.needsHomeScreen) { pill = <span className="fx-pill warn"><span className="d" />Off</span>; help = 'On iPhone, add Hero HQ to your Home Screen first: tap Share, then “Add to Home Screen”, and open it from there.'; }
  else if (!p.supported) { pill = <span className="fx-pill"><span className="d" />Not available</span>; help = 'This browser can’t show phone notifications. You still see them under the bell.'; }
  else if (p.permission === 'denied') { pill = <span className="fx-pill bad"><span className="d" />Blocked</span>; help = 'Notifications are blocked for Hero HQ. Allow them in this browser’s site settings, then come back here.'; }
  else { pill = <span className="fx-pill"><span className="d" />Off</span>; help = 'Turn them on to get time off decisions, @mentions and urgent notices on this device.'; canFlip = true; btn = <Btn kind="primary" icon="bell" onClick={() => flip(true)} disabled={!!busy}>{busy ? 'Turning on…' : 'Turn on'}</Btn>; }
  const badge = <Btn onClick={() => H().testBadge()}>Test</Btn>;
  if (phone) {
    // Phones: a sliding switch in place of the Turn on / Turn off button. When it can't be turned on here, the switch
    // shows off and disabled, and the line under the title says why.
    const ph = !p ? 'Checking this device…' : canFlip ? 'Pop up even when Hero HQ is closed' : p.needsHomeScreen ? 'Add Hero HQ to your Home Screen first, then open it from there' : !p.supported ? 'This browser can’t show them' : 'Blocked. Allow them in this browser’s site settings';
    const on = busy ? busy === 'on' : !!(p && p.on);
    return (
      <Section id="push" tone="primary" title="Notifications" phone>
        <Row phone tile={['bell', 'sky']} label="Phone notifications" help={ph}><Switch on={on} busy={!!busy} disabled={!canFlip || !!busy} label="Phone notifications on this device" onChange={flip} /></Row>
        <Row phone tile={['news', 'mint']} label="Under the bell" help="Everything shows in the list too">
          <button type="button" className="st-go" aria-label="Open the list" onClick={e => { e.stopPropagation(); H().openBell(); }}><Ic name="chevron-right" /></button>
        </Row>
        <Row phone tile={['apps', 'peach']} label="Number on the icon" help={st.badgeMsg || H().badgeHelp()}>{badge}</Row>
      </Section>
    );
  }
  return (
    <Section id="push" tone="primary" title="Notifications" sub="Phone notifications for this device.">
      <Row label={<>Phone Notifications {pill}</>} help={help} extra="is-stack-sm">{btn}</Row>
      <Row label="In the app" help="Everything also shows under the bell at the top, on every device." extra="is-stack-sm"><Btn onClick={e => { e.stopPropagation(); H().openBell(); }}>Open the list</Btn></Row>
      <Row label="Number on the icon" help={st.badgeMsg || H().badgeHelp()} extra="is-stack-sm">{badge}</Row>
    </Section>
  );
}

// ---------- Sign-in ----------
function devIcon(n) {
  if (/iPad|tablet/i.test(n)) return <svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M11 18h2" /></svg>;
  if (/iPhone|phone/i.test(n)) return <svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="3" /><path d="M11 18.5h2" /></svg>;
  return <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>;
}
const cap = s => String(s || '').replace(/^[a-z]/, c => c.toUpperCase());
export function SignIn({ phone }) {
  const pk = PK(), s = pk && pk.state ? pk.state() : null;
  const [enrol, setEnrol] = useState(false);
  const [rm, setRm] = useState(null);
  const [pass, setPass] = useState(false);
  const bio = pk ? pk.bio() : 'Face ID', dev = pk ? pk.deviceName() : 'This browser';
  let face = null;
  if (s) {
    const help = !s.avail ? 'This browser can’t sign in with Face ID or a fingerprint.' : s.on ? 'On for this ' + dev.replace('This browser', 'browser') + '. You sign in by looking at your phone or touching the sensor.' : 'Skip the password: sign in by looking at your phone or touching the sensor.';
    const toggle = () => {
      const mine = s.on && (s.list || []).find(r => r.credential_id === s.mine);
      if (mine) setRm(mine); else { if (pk.prefetch) pk.prefetch('register'); setEnrol(true); }
    };
    const label = phone ? cap(bio) : 'Sign In with ' + cap(bio);
    face = (
      <>
        <Row phone={phone} tile={['face', 'peach']} label={label} help={phone ? help.split(/[.:]/)[0] : help}>
          <Switch on={s.on} disabled={!s.avail || !s.list} label={'Sign in with ' + bio + ' on this device'} onChange={toggle} />
        </Row>
        <div className="pk-devs">
          <p className="pk-devs-h">Devices that can sign in without a password</p>
          {!s.list ? <p className="pk-none">Loading…</p> : !s.list.length ? <p className="pk-none">None yet. You sign in with your password everywhere.</p> : (
            <ul className="rst-devs">
              <AnimatePresence initial={false}>
                {s.list.map(r => (
                  <m.li key={r.id} className="pk-dev" layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 16, transition: { duration: 0.16 } }} transition={SPRING}>
                    <span className="pk-dev-ic" aria-hidden="true">{devIcon(r.device_name)}</span>
                    <div className="pk-dev-l"><strong>{r.device_name}{r.credential_id === s.mine && <em> This device</em>}</strong><span>Added {pk.day(r.created_at)}{r.last_used_at ? ', used ' + pk.day(r.last_used_at) : ''}</span></div>
                    <button type="button" className="pk-rm" aria-label={'Remove ' + r.device_name} onClick={() => setRm(r)}>Remove</button>
                  </m.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
          {s.err && <p className="pk-none is-err">Couldn’t load your devices. Close Settings and open it again.</p>}
        </div>
      </>
    );
  }
  return (
    <Section id="signin" tone="secondary" title="Sign-In" sub="How you get into Hero HQ." phone={phone}>
      {face}
      {phone
        ? <Row phone tile={['key', 'butter']} label="Password" help="At least 8 characters"><button type="button" className="st-go" aria-label="Change password" onClick={() => setPass(true)}><Ic name="chevron-right" /></button></Row>
        : <Row label="Password" help="At least 8 characters. You stay signed in on this device." extra="is-stack-sm"><Btn icon="key" onClick={() => setPass(true)}>Change password</Btn></Row>}
      <PasswordSheet open={pass} onClose={() => setPass(false)} />
      <EnrolSheet open={enrol} onClose={() => setEnrol(false)} bio={bio} dev={dev} />
      <RemoveSheet row={rm} mine={s && s.mine} bio={bio} onClose={() => setRm(null)} />
    </Section>
  );
}

function PasswordSheet({ open, onClose }) {
  const [a, setA] = useState(''), [b, setB] = useState(''), [err, setErr] = useState(''), [bad, setBad] = useState(''), [busy, setBusy] = useState(false);
  const one = useRef(null);
  useEffect(() => { if (open) { setA(''); setB(''); setErr(''); setBad(''); setBusy(false); } }, [open]);
  // The app's strength bar and rules under the new password (js/hq-ui.js), on the field React drew.
  useEffect(() => { if (open && one.current && window.hqPwMeter && !one.current.__meter) { one.current.__meter = 1; try { window.hqPwMeter(one.current); } catch (e) { /* no meter */ } } });
  const save = async e => {
    if (e) e.preventDefault();
    setErr(''); setBad('');
    if (a.length < 8) { setErr('Use at least 8 characters.'); setBad('a'); return; }
    if (a !== b) { setErr('The two passwords don’t match.'); setBad('b'); return; }
    setBusy(true);
    try { await window.hqSettings.setPassword(a); onClose(); snack('Password changed'); }
    catch (x) { setErr('Couldn’t save that password: ' + ((x && x.message) || 'try again') + '.'); }
    finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Change password" className="rst-layer"
      footer={<><Button kind="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} busy={busy}>{busy ? 'Saving…' : 'Save password'}</Button></>}>
      <form className="rst-form" onSubmit={save} noValidate>
        <div className="rc-field"><label className="rst-fl" htmlFor="rst-pass1">New password</label>
          <input ref={one} className="field-input" id="rst-pass1" type="password" autoComplete="new-password" minLength={8} required data-rc-autofocus aria-invalid={bad === 'a' || undefined} aria-describedby="rst-pass-err" value={a} onChange={e => { setA(e.target.value); setBad(''); }} /></div>
        <div className="rc-field"><label className="rst-fl" htmlFor="rst-pass2">Type it again</label>
          <input className="field-input" id="rst-pass2" type="password" autoComplete="new-password" minLength={8} required aria-invalid={bad === 'b' || undefined} aria-describedby="rst-pass-err" value={b} onChange={e => { setB(e.target.value); setBad(''); }} /></div>
        <Note text={err} className="rc-err" role="alert" />
        <span id="rst-pass-err" hidden>{err}</span>
        <button type="submit" hidden>Save password</button>
      </form>
    </Sheet>
  );
}

const FACE = 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5a3.5 3.5 0 0 0 5 0';
function EnrolSheet({ open, onClose, bio, dev }) {
  const [st, setSt] = useState('idle'), [msg, setMsg] = useState('');
  const base = 'Skip the password. Your ' + (dev === 'This browser' ? 'device' : dev) + ' checks it’s you, and your face or fingerprint never leaves it.';
  useEffect(() => { if (open) { setSt('idle'); setMsg(base); } }, [open]);
  const go = async () => {
    setSt('scan'); setMsg('Saving a passkey for Hero HQ…');
    try {
      await window.hqPasskey.enrol();
      setSt('ok'); setMsg(bio + ' is on. Next time, tap Sign in with ' + bio + '.');
      setTimeout(() => { onClose(); snack(bio + ' is on for this ' + dev.replace('This browser', 'browser') + '.'); }, 1100);
    } catch (e) {
      setSt(e && e.cancelled ? 'idle' : 'bad');
      setMsg(e && e.cancelled ? 'Nothing was saved. Tap Turn on when you’re ready.' : (e && e.message) || 'Try again.');
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={'Turn on ' + bio} className="rst-layer"
      footer={<><Button kind="ghost" onClick={onClose}>Not now</Button><Button onClick={go} busy={st === 'scan' || st === 'ok'}>Turn on</Button></>}>
      <div className={'rst-enrol is-' + st}>
        <m.svg viewBox="0 0 24 24" className="rst-face" aria-hidden="true" animate={{ scale: st === 'ok' ? 1.06 : 1, opacity: st === 'scan' ? 0.6 : 1 }} transition={SPRING}>
          <path d={FACE} />
          <AnimatePresence>{st === 'ok' && <m.path key="k" d="m8 12.5 3 3 5-6" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} style={{ transformOrigin: 'center' }} transition={SPRING} />}</AnimatePresence>
        </m.svg>
        <Note text={msg} className={'rst-enrol-msg' + (st === 'bad' ? ' is-err' : '')} role={st === 'bad' ? 'alert' : 'status'} />
      </div>
    </Sheet>
  );
}

function RemoveSheet({ row, mine, bio, onClose }) {
  const [busy, setBusy] = useState(false);
  const me = !!(row && row.credential_id === mine);
  const go = async () => { setBusy(true); const ok = await window.hqPasskey.remove(row); setBusy(false); if (ok) onClose(); };
  return (
    <Sheet open={!!row} onClose={onClose} title={row ? (me ? 'Turn off ' + bio + '?' : 'Remove ' + row.device_name + '?') : ''} className="rst-layer"
      footer={<><Button kind="ghost" onClick={onClose}>Keep</Button><Button kind="danger" onClick={go} busy={busy}>{me ? 'Turn off' : 'Remove'}</Button></>}>
      {row && <p className="rst-p">{me ? 'You’ll type your password to sign in on this device. Your other devices keep ' + bio + '.' : row.device_name + ' will need your password next time. You can turn ' + bio + ' back on from that device.'}</p>}
    </Sheet>
  );
}

// ---------- Profile ----------
export function Profile({ phone, st, user }) {
  const h = H(), admin = String((user && user.role) || '').toLowerCase() === 'admin', staff = st.staff || {};
  const [title, setTitle] = useState(staff.title || '');
  const was = useRef(staff.title || '');
  useEffect(() => { if ((staff.title || '') !== was.current) { was.current = staff.title || ''; setTitle(staff.title || ''); } }, [staff.title]);
  let ctl;
  if (!st.staffLoaded) ctl = <span className="st-ro fx-muted">Loading…</span>;
  else if (admin) ctl = (
    <form className="st-title-form" noValidate onSubmit={e => { e.preventDefault(); h.saveTitle(title); }}>
      <input className="fx-input" id="rst-title" maxLength={60} placeholder="Job title" value={title} aria-label="Job title" onChange={e => setTitle(e.target.value)} />
      <Btn type="submit" kind="primary" disabled={st.titleBusy}>{st.titleBusy ? 'Saving…' : 'Save'}</Btn>
    </form>
  );
  else ctl = <span className="st-ro">{staff.title ? staff.title : <span className="fx-muted">Not set</span>}</span>;
  const demo = h.demo();
  return (
    <Section id="profile" tone="success" title="Profile" sub="How you show up to the team." phone={phone}>
      <Row label="Name" extra={phone ? 'st-dup' : ''}><span className="st-ro">{(user && user.username) || ''}</span></Row>
      <Row label="Email"><span className="st-ro">{(user && user.email) || '—'}</span></Row>
      <Row label="Role" extra={phone ? 'st-dup' : ''}><span className="st-ro">{h.roleLabel(user && user.role)}</span></Row>
      <Row label="Job title" help={admin ? 'Shows in the Team Directory.' : 'Ask an admin to change this.'} extra={admin ? 'is-stack' : ''}>{ctl}</Row>
      {!phone && (
        <Row label={demo ? 'Exit demo' : 'Sign out'} help={demo ? 'Leave the demo for the sign-in page. Nothing you did here is kept.' : 'Signs you out of Hero HQ on this device.'} extra="is-stack-sm">
          <Btn icon="logout" className="st-signout-row" onClick={() => h.signOut()}>{demo ? 'Exit demo' : 'Sign out'}</Btn>
        </Row>
      )}
      {!admin && (
        <p className="st-note"><Ic name="info" size={16} /><span>To change your name, email or role, ask an admin. Your photo, phone and sizes are on your profile in the <button type="button" className="fx-link" onClick={() => window.goTo('profiles')}>Team Directory</button>.</span></p>
      )}
    </Section>
  );
}

// ---------- About ----------
export function About({ phone, st }) {
  const h = H();
  return (
    <Section id="about" tone="primary" title="About" sub="Hero HQ for Window Hero staff." phone={phone}>
      <Row label="Version" help="New versions install on their own when the app opens. Get it now if someone told you about a fix."><span className="st-ver">{h.version()}</span></Row>
      <div className="st-row st-row-act"><Btn icon="refresh" disabled={st.updating} onClick={() => h.getLatest()}>{st.updating ? 'Getting the Latest…' : 'Get latest version'}</Btn></div>
    </Section>
  );
}

// ---------- App errors (admins) ----------
export function Errors({ phone, st }) {
  const h = H(), e = st.errs;
  const [copied, setCopied] = useState(-1);
  const copy = (g, i) => {
    const text = h.errorDetails(g);
    const done = () => { setCopied(i); setTimeout(() => setCopied(c => (c === i ? -1 : c)), 1600); };
    const fallback = () => {
      try { const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); if (ok) done(); else snack('Couldn’t copy. Try again.', 'error'); }
      catch (x) { snack('Couldn’t copy. Try again.', 'error'); }
    };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback(); } catch (x) { fallback(); }
  };
  let body = null, head = null, sub = '';
  if (!e) body = <p className="st-err-empty fx-muted">Loading…</p>;
  else if (e.error) body = <p className="st-err-empty">Couldn’t load app errors. <button type="button" className="fx-link" onClick={() => h.reloadErrors()}>Try again</button></p>;
  else if (!e.groups.length) { head = 'No app errors'; sub = 'Nothing went wrong on staff devices in the last 7 days.'; }
  else {
    const total = e.groups.reduce((n, g) => n + g.count, 0);
    head = <>{total} <small>{total === 1 ? 'error' : 'errors'} this week</small></>;
    sub = 'Problems Hero HQ hit on staff devices. Only admins see this.';
    body = (
      <ul className="st-err-list">
        <AnimatePresence initial={false}>
          {e.groups.map((g, i) => {
            const r = g.latest || {};
            const meta = [g.count + (g.count === 1 ? ' time' : ' times'), g.nPeople + (g.nPeople === 1 ? ' person' : ' people'), 'last seen ' + h.ago(g.last), r.app_version ? 'v' + String(r.app_version).replace(/-materialm$/, '') : '', r.route || ''].filter(Boolean);
            return (
              <m.li key={g.fp} className="st-err" layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}>
                <div className="st-err-l"><p className="st-err-msg" title={g.message}>{g.message}</p><p className="st-err-meta">{meta.join(', ')}</p></div>
                <Btn className="st-err-copy" onClick={() => copy(g, i)}>
                  <AnimatePresence mode="wait" initial={false}><m.span key={copied === i ? 'y' : 'n'} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.14 }}>{copied === i ? 'Copied' : 'Copy details'}</m.span></AnimatePresence>
                </Btn>
              </m.li>
            );
          })}
        </AnimatePresence>
      </ul>
    );
  }
  if (!head && !sub) sub = 'Problems Hero HQ hit on staff devices in the last 7 days. Only admins see this.';
  return <Section id="errors" tone="error" title="App errors" sub={sub} head={head} phone={phone}>{body}</Section>;
}
