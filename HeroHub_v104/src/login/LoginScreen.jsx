// The sign-in screen: password sign-in, "Sign in with Face ID" when this device has a passkey, forgot password,
// "New here?", and setting a new password after a reset link. Every step calls js/auth.js (window.hqAuth) or
// js/passkey.js (window.hqPasskey); nothing here talks to Supabase. Panel ids are auth.js's, so a reset link
// (PASSWORD_RECOVERY) or an account that isn't on yet lands on the right panel through 'hq:login-state'.
//
// Motion: transform and opacity only, no loops, no blur. MotionConfig reducedMotion="user" (index.jsx) turns the
// movement off for people who ask for less.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, useAnimationControls, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { whenLegacyReady } from '../lib/events.js';
import { startAurora, auroraWanted, rgb } from '../lib/aurora.js';

const EASE = [0.22, 1, 0.36, 1];
const SHAKE = { x: [0, -7, 7, -4, 4, 0], transition: { duration: 0.35, ease: 'easeInOut' } };

const auth = () => window.hqAuth || null;
const pk = () => window.hqPasskey || null;
function passkeyHere() {
  const p = pk();
  try { return !!(p && p.supported() && p.local()); } catch (e) { return false; }
}
const firstName = n => String(n || '').split(' ')[0];
function deviceWord() {
  const p = pk(); const d = p && p.deviceName ? p.deviceName() : 'This browser';
  return d === 'This browser' ? 'device' : d;
}

// ---------- small parts ----------
function Note({ text, tone = 'error', id }) {
  return (
    <div className={'lg-note is-' + tone} id={id} role={tone === 'error' ? 'alert' : 'status'} aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        {text ? (
          <m.span key={text} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.15, ease: EASE }}>{text}</m.span>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function PasswordField({ id, label, value, onChange, autoComplete, placeholder, inputRef }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="lg-field">
      <label htmlFor={id}>{label}</label>
      <div className="lg-pass">
        <input ref={inputRef} id={id} className="lg-input" type={shown ? 'text' : 'password'} autoComplete={autoComplete}
          placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />
        <button type="button" className="lg-show" aria-pressed={shown} aria-controls={id}
          aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(s => !s)}>{shown ? 'HIDE' : 'SHOW'}</button>
      </div>
    </div>
  );
}

function Primary({ id, busy, children, busyText, type = 'submit', onClick }) {
  return (
    <m.button id={id} type={type} className="lg-btn" disabled={busy} onClick={onClick}
      whileTap={busy ? undefined : { scale: 0.98 }} transition={{ duration: 0.15 }}>
      {busy ? busyText : children}
    </m.button>
  );
}

function BackButton({ onClick }) {
  return (
    <m.button type="button" className="lg-back" onClick={onClick} whileTap={{ scale: 0.98 }} transition={{ duration: 0.15 }}>
      <span aria-hidden="true">←</span> Back to Sign In
    </m.button>
  );
}

const FACE_C = 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2';
const FACE_F = 'M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5a3.5 3.5 0 0 0 5 0';
function FaceIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="pk-ic"><path d={FACE_C + FACE_F} /></svg>;
}

// The face frame: tightens and sweeps once while it looks, turns into a check, shakes when it fails.
function Scan({ state }) {
  const shake = useAnimationControls();
  useEffect(() => { if (state === 'bad') shake.start(SHAKE); }, [state, shake]);
  const looking = state === 'scan', ok = state === 'ok';
  return (
    <m.div className={'lg-scan is-' + state} animate={shake} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <m.path d={FACE_C} style={{ transformOrigin: '12px 12px', transformBox: 'view-box' }}
          animate={{ scale: looking ? 0.88 : ok ? [1, 1.08, 1] : 1 }}
          transition={{ duration: looking ? 0.5 : 0.35, ease: EASE }} />
        <m.path d={FACE_F} animate={{ opacity: ok ? 0 : 1 }} transition={{ duration: 0.25 }} />
        <m.path d="m8 12.5 3 3 5-6" style={{ transformOrigin: '12px 12px', transformBox: 'view-box' }}
          initial={false} animate={{ opacity: ok ? 1 : 0, scale: ok ? 1 : 0.6 }} transition={{ duration: 0.35, ease: EASE, delay: ok ? 0.1 : 0 }} />
      </svg>
      <m.i className="lg-sweep" initial={false} animate={{ opacity: looking ? 0.55 : 0, y: looking ? 54 : 0 }}
        transition={{ opacity: { duration: 0.25 }, y: { duration: looking ? 0.9 : 0, ease: 'easeInOut' } }} />
    </m.div>
  );
}

// ---------- panels ----------
function PasskeyPanel({ onPassword, onGone }) {
  const p = pk(); const l = (p && p.local()) || {};
  const bio = p ? p.bio() : 'passkey';
  const [state, setState] = useState('idle');
  const [msg, setMsg] = useState('Signed in on this ' + deviceWord() + ' before.');
  const [err, setErr] = useState(false);
  const [again, setAgain] = useState(false);
  useEffect(() => { if (p && p.prefetch) p.prefetch(); }, [p]);
  async function tap() {
    if (state === 'scan' || state === 'ok') return;
    setState('scan'); setErr(false); setMsg('Look at your ' + (deviceWord() === 'iPad' ? 'iPad' : deviceWord() === 'iPhone' ? 'phone' : 'device') + '…');
    try {
      await p.signIn();
      setState('ok'); setMsg('It’s you.');
      await new Promise(r => setTimeout(r, 350));
      const a = auth(); const ok = a ? await a.enterAfterPasskey() : false;
      if (!ok) { setState('idle'); if (a && a.note()) { setMsg(a.note()); setErr(true); } }
    } catch (e) {
      if (e && e.cancelled) { setState('idle'); setMsg(bio + ' didn’t finish. Try again, or use your password.'); return; }
      setState('bad'); setErr(true); setAgain(true); setMsg((e && e.message) || (bio + ' didn’t work. Try again, or use your password.'));
      if (e && e.removed) { try { p.forget(); } catch (x) { /* already gone */ } setTimeout(onGone, 2400); }
    }
  }
  return (
    <div className="lg-pk">
      <Scan state={state} />
      <h2 className="lg-hi">Welcome back{l.name ? ', ' + firstName(l.name) : ''}</h2>
      <p className={'lg-pk-msg' + (err ? ' is-err' : '')} id="hq-pk-msg" role="status" aria-live="polite">{msg}</p>
      <m.button type="button" id="hq-pk-btn" className="lg-pk-go" onClick={tap} disabled={state === 'scan' || state === 'ok'}
        whileTap={{ scale: 0.98 }} transition={{ duration: 0.15 }}>
        <FaceIcon /><span>{again ? 'Try again' : 'Sign in with ' + bio}</span>
      </m.button>
      <button type="button" id="hq-pk-pw" className="lg-pk-alt" onClick={() => onPassword(l.email || '')}>Use password instead</button>
    </div>
  );
}

function SignInPanel({ note, email, setEmail, onForgot, onSetup, hasPasskey, onPasskey, focusEmail }) {
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const shake = useAnimationControls();
  const emailRef = useRef(null), passRef = useRef(null);
  useEffect(() => { if (focusEmail && emailRef.current) (email ? passRef.current : emailRef.current).focus(); }, [focusEmail]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (note) setErr(''); }, [note]);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const a = auth();
    if (!a) { setErr('Hero HQ is still loading. Try again in a moment.'); return; }
    setBusy(true); setErr('');
    const msg = await a.signIn(email, pass);
    setBusy(false);
    if (!msg) { setPass(''); return; }
    if (msg === a.note()) setPass('');
    setErr(msg); shake.start(SHAKE);
  }
  const shown = err || note;
  return (
    <form className="lg-form" onSubmit={submit} noValidate>
      <m.div animate={shake}>
        <div className="lg-field">
          <label htmlFor="hq-login-email">Email</label>
          <input ref={emailRef} id="hq-login-email" className="lg-input" type="email" inputMode="email" autoComplete="username"
            autoCapitalize="off" spellCheck={false} placeholder="you@windowhero.com" value={email} onChange={e => setEmail(e.target.value)} />
        </div>
        <PasswordField id="hq-login-pass" label="Password" value={pass} onChange={setPass} autoComplete="current-password"
          placeholder="Your password" inputRef={passRef} />
      </m.div>
      <Note text={shown} id="hq-login-error" />
      <Primary id="hq-login-btn" busy={busy} busyText="Signing in…">Sign in</Primary>
      {hasPasskey ? (
        <button type="button" className="lg-pk-back" id="hq-pk-back" onClick={onPasskey}><FaceIcon /><span>Use {pk().bio()}</span></button>
      ) : null}
      <div className="lg-links">
        <button type="button" onClick={onForgot}>Forgot password?</button>
        <button type="button" onClick={onSetup}>New here?</button>
      </div>
    </form>
  );
}

function ForgotPanel({ email: typed, onBack }) {
  const [email, setEmail] = useState(typed || '');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.focus(); }, []);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const a = auth(); if (!a) return;
    setBusy(true); setRes(null);
    const r = await a.sendReset(email);
    setBusy(false); setRes(r);
  }
  return (
    <form className="lg-form" onSubmit={submit} noValidate>
      <div className="lg-panel-ic" aria-hidden="true">
        <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
      </div>
      <h2 className="lg-title">Reset your password</h2>
      <p className="lg-sub">Enter your work email. We’ll send a link to set a new password.</p>
      <div className="lg-field">
        <label htmlFor="hq-forgot-email">Email</label>
        <input ref={ref} id="hq-forgot-email" className="lg-input" type="email" inputMode="email" autoComplete="username"
          autoCapitalize="off" spellCheck={false} placeholder="you@windowhero.com" value={email} onChange={e => setEmail(e.target.value)} />
      </div>
      <Note text={res ? res.msg : ''} tone={res && res.ok ? 'ok' : 'error'} id="hq-forgot-msg" />
      <Primary id="hq-forgot-btn" busy={busy} busyText="Sending…">Email me a reset link</Primary>
      <BackButton onClick={onBack} />
    </form>
  );
}

function SetupPanel({ onBack }) {
  return (
    <div className="lg-form">
      <h2 className="lg-title is-center">New to Hero HQ?</h2>
      <p className="lg-sub is-center">An admin adds you from the Admin Panel and gives you a temporary password. Sign in with your work email, then use “Forgot password?” to choose your own.</p>
      <BackButton onClick={onBack} />
    </div>
  );
}

function NewPasswordPanel() {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const shake = useAnimationControls();
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.focus(); }, []);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const a = auth(); if (!a) return;
    setBusy(true); setErr('');
    const msg = await a.setPassword(p1, p2);
    setBusy(false);
    if (msg) { setErr(msg); shake.start(SHAKE); } else { setP1(''); setP2(''); }
  }
  return (
    <form className="lg-form" onSubmit={submit} noValidate>
      <div className="lg-panel-ic" aria-hidden="true">
        <svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4" /><path d="m10.8 12.2 8.2-8.2M17 6l2 2M15 8l1.5 1.5" /></svg>
      </div>
      <h2 className="lg-title is-center">Set your password</h2>
      <p className="lg-sub is-center">Choose a new password for Hero HQ.</p>
      <m.div animate={shake}>
        <PasswordField id="hq-new-pass" label="New password" value={p1} onChange={setP1} autoComplete="new-password"
          placeholder="At least 8 characters" inputRef={ref} />
        <PasswordField id="hq-new-confirm" label="Confirm password" value={p2} onChange={setP2} autoComplete="new-password"
          placeholder="Re-enter password" />
      </m.div>
      <Note text={err} id="hq-new-error" />
      <Primary id="hq-new-btn" busy={busy} busyText="Saving…">Set password &amp; continue</Primary>
    </form>
  );
}

// ---------- the screen ----------
const PANELS = ['login-form-wrap', 'login-forgot', 'login-setup', 'login-force-change'];

// The slow blue drift behind the brand panel. The panel only shows from 960px wide, so phones never run it; the
// shader takes the panel's own colour as its ground, so the dark theme and the shop skin carry over.
function useAurora() {
  const art = useRef(null), canvas = useRef(null);
  useEffect(() => {
    const el = art.current, cv = canvas.current;
    if (!el || !cv || !auroraWanted()) return undefined;
    const wide = window.matchMedia('(min-width: 960px)');
    let stop = null;
    const sync = () => {
      if (wide.matches && !stop) {
        // The panel's own colour at the top, a deeper shade of it at the bottom, so the blue bands read against it.
        const bg = getComputedStyle(el).backgroundColor, deep = rgb(bg).map(v => Math.round(v * 0.55 * 255));
        stop = startAurora(cv, { ground: 'rgb(' + deep.join(', ') + ')', top: bg, strength: 1.25, onState: on => el.classList.toggle('has-aurora', on) });
      }
    };
    sync(); wide.addEventListener('change', sync);
    return () => { wide.removeEventListener('change', sync); if (stop) stop(); el.classList.remove('has-aurora'); };
  }, []);
  return [art, canvas];
}

export function LoginScreen() {
  const [art, aurora] = useAurora();
  const [panel, setPanel] = useState(() => (auth() ? auth().panel() : 'login-form-wrap'));
  const [note, setNote] = useState(() => (auth() ? auth().note() : ''));
  const [email, setEmail] = useState('');
  const [hasPasskey, setHasPasskey] = useState(passkeyHere);
  const [usePasskey, setUsePasskey] = useState(passkeyHere);
  const [focusEmail, setFocusEmail] = useState(0);
  // With reduced motion the panels only cross-fade (MotionConfig would otherwise jump the leaving one sideways).
  const dx = useReducedMotion() ? 0 : 14;

  useEffect(() => {
    const sync = () => {
      const a = auth(); if (!a) return;
      setPanel(PANELS.indexOf(a.panel()) >= 0 ? a.panel() : 'login-form-wrap'); setNote(a.note());
    };
    const onState = e => {
      const d = (e && e.detail) || {};
      if (PANELS.indexOf(d.panel) >= 0) setPanel(d.panel);
      setNote(d.note || '');
      if (d.note) setUsePasskey(false);
    };
    const onPk = () => { const h = passkeyHere(); setHasPasskey(h); if (!h) setUsePasskey(false); };
    document.addEventListener('hq:login-state', onState);
    document.addEventListener('hq-passkey-change', onPk);
    // This screen can draw before auth.js and passkey.js have run; catch up once they have.
    whenLegacyReady(() => { sync(); const h = passkeyHere(); setHasPasskey(h); setUsePasskey(u => u || h); });
    return () => { document.removeEventListener('hq:login-state', onState); document.removeEventListener('hq-passkey-change', onPk); };
  }, []);

  const go = id => { const a = auth(); if (a) a.show(id); else setPanel(id); };
  const view = panel === 'login-form-wrap' && usePasskey && hasPasskey ? 'passkey' : panel;

  let body;
  if (view === 'passkey') {
    body = <PasskeyPanel onPassword={mail => { if (!email && mail) setEmail(mail); setUsePasskey(false); setFocusEmail(n => n + 1); }}
      onGone={() => { setHasPasskey(false); setUsePasskey(false); }} />;
  } else if (view === 'login-forgot') {
    body = <ForgotPanel email={email.trim()} onBack={() => go('login-form-wrap')} />;
  } else if (view === 'login-setup') {
    body = <SetupPanel onBack={() => go('login-form-wrap')} />;
  } else if (view === 'login-force-change') {
    body = <NewPasswordPanel />;
  } else {
    body = <SignInPanel note={note} email={email} setEmail={setEmail} focusEmail={focusEmail}
      onForgot={() => go('login-forgot')} onSetup={() => go('login-setup')}
      hasPasskey={hasPasskey} onPasskey={() => setUsePasskey(true)} />;
  }

  return (
    <div className="lg" data-view={view}>
      <div className="m-auth-art lg-art" aria-hidden="true" ref={art}>
        <canvas className="lg-aurora" ref={aurora} />
        <m.div className="m-auth-art-copy" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: EASE, delay: 0.05 }}>
          <span className="m-auth-tag">Staff app</span>
          <img className="m-auth-wordmark" src="assets/window-hero-wordmark-white.svg" alt="" width="3463" height="1109" decoding="async" />
          <h1>Welcome to Hero HQ</h1>
          <p>Team chat, time off, assets, inspections and quoting for the Window Hero crew, in one place.</p>
        </m.div>
      </div>
      <main className="m-auth-form lg-main">
        <m.div className="lg-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
          <div className="lg-brand">
            <m.div className="lg-icon" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22, delay: 0.08 }}>
              <img src="assets/hero-hq-icon.svg" alt="Hero HQ" decoding="async" fetchpriority="high" />
            </m.div>
            <h1 className="lg-h">Sign in</h1>
            <p className="lg-tag">Hero HQ, Window Hero operations</p>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <m.section key={view} className="lg-panel" data-panel={view}
              initial={{ opacity: 0, x: dx }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -dx }}
              transition={{ duration: 0.25, ease: EASE }}>
              {body}
            </m.section>
          </AnimatePresence>
        </m.div>
      </main>
    </div>
  );
}
