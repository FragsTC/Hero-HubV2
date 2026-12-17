// The Team Directory's sheets, in React: a person's profile (with Sign-in & access for admins, and Remove / Delete),
// and Add person. Same fields, rules and words as the previous dialogs; the saves are still js/app.js's
// (window.hqProfiles), js/team-admin.js's (window.hqTeamData) and js/auth.js's (adminCreatePerson).
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SPRING } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { useAuth } from '../shell/AuthContext.jsx';
import { useTick } from '../lib/use-tick.js';
import { P, T, TITLES, SKILLS, SIZES, RELS, errText, isMine, me, snack } from './data.js';
import { ui } from './bridge.js';
import { Face } from './ProfilesPage.jsx';

export function Err({ text }) {
  return (
    <AnimatePresence initial={false}>
      {text && <m.p key={text} className="rc-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}><Icon name="alert-triangle" size={16} />{text}</m.p>}
    </AnimatePresence>
  );
}
function Field({ label, req, id, children, hint }) {
  return (
    <div className="rc-field rpf-field">
      <label className="rpf-fl" htmlFor={id}>{label}{req && <i className="rpf-req" aria-hidden="true"> *</i>}</label>
      {children}
      {hint && <small className="rpf-hint">{hint}</small>}
    </div>
  );
}
function Sel({ id, value, onChange, list, blank, disabled }) {
  return (
    <select id={id} className="rpf-sel" value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
      {blank != null && <option value="">{blank}</option>}
      {list.map(o => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
    </select>
  );
}
function Sw({ on, onChange, label, disabled }) {
  return (
    <m.button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} className={'rpf-sw' + (on ? ' is-on' : '')}
      onClick={() => onChange(!on)} whileTap={disabled ? undefined : { scale: 0.94 }} transition={SPRING}>
      <m.span className="rpf-sw-k" initial={false} animate={{ x: on ? 18 : 0 }} transition={SPRING} />
    </m.button>
  );
}
function Sec({ title, small, children }) {
  return <section className="rpf-sec"><h3 className="rpf-sec-t">{title}{small && <small> {small}</small>}</h3>{children}</section>;
}

const BLANK = { id: '', name: '', role: 'Field Tech', location: '', truck: '', hireDate: '', birthday: '', homeVisibility: 'show', phone: '', email: '',
  emergencyName: '', emergencyPhone: '', emergencyRel: '', emergencyEmail: '', photo: '', skills: [], shirtSize: '', jacketSize: '', notes: '' };
function formOf(x) {
  const f = { ...BLANK };
  if (x) Object.keys(BLANK).forEach(k => { if (x[k] != null && x[k] !== '') f[k] = k === 'skills' ? (Array.isArray(x.skills) ? x.skills.slice() : []) : x[k]; });
  if (x && !x.role) f.role = 'Team Member';
  return f;
}

// ---------- a person's profile ----------
function Editor() {
  const s = useSyncExternalStore(ui.subscribe, ui.get);
  useTick(['hq:profiles-changed']);
  const { isAdmin: admin, isManager: mgr } = useAuth();
  const open = s.sheet === 'edit';
  const p = P(), t = T();
  const x = open && s.id && p ? p.rows().find(r => r.id === s.id) : null;
  const [f, setF] = useState(BLANK), [acc, setAcc] = useState(null);
  const [err, setErr] = useState(''), [busy, setBusy] = useState(''), [photo, setPhoto] = useState({ url: '', note: '' });
  const file = useRef(null);
  const key = open ? s.id || 'new' : '';
  const uid = x && t ? t.uidOf(x) : '', staff = admin && uid && t ? t.statusOf(uid) : null;

  useEffect(() => {
    if (!open) return;
    setF(formOf(x)); setErr(''); setBusy(''); setPhoto({ url: '', note: '' }); setAcc(null);
    if (window.hhFillTruckList) try { window.hhFillTruckList(); } catch (e) { /* the list is a nicety */ }
    if (admin && t) t.loadAdmin();
  }, [key]);
  // The access fields fill in once the logins are loaded.
  const login = admin && uid && t && t.staffOf ? t.staffOf(uid) : null;
  useEffect(() => { if (open && login && !acc) setAcc({ role: login.role || 'field', active: !!login.active }); }, [open, login && login.user_id]);

  if (!p || !t) return null;
  const self = !mgr && isMine(x);
  const lock = self;
  const set = (k, v) => setF(o => ({ ...o, [k]: v }));
  const mineAccess = uid && uid === t.myUid();
  const delKind = x ? p.deleteKind(x) : '';

  const pick = async ev => {
    const fl = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!fl) return;
    setPhoto({ url: '', note: 'Uploading…' }); setErr('');
    try { const up = await window.hqProfilePhoto.upload(fl, f.id || f.name); set('photo', up.path); setPhoto({ url: up.url, note: 'Photo ready. Save to keep it.' }); }
    catch (e) { setPhoto({ url: '', note: '' }); setErr('Couldn’t upload the photo: ' + errText(e)); }
  };
  const save = async () => {
    if (busy) return;
    if (!mgr && !isMine(x)) { setErr('You can only edit your own profile.'); return; }
    const name = String(f.name || '').trim();
    if (!name) { setErr('Name is required.'); return; }
    const id = f.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now();
    const keep = x || {};
    const rec = { id, name, role: f.role || 'Team Member', location: keep.location || '', truck: String(f.truck || '').trim(),
      staffId: id.indexOf('login-') === 0 ? id.slice(6) : (keep.staffId || ''), hireDate: f.hireDate, birthday: f.birthday, homeVisibility: f.homeVisibility || 'show',
      phone: f.phone, email: f.email, emergencyName: f.emergencyName, emergencyPhone: f.emergencyPhone, emergencyRel: f.emergencyRel, emergencyEmail: String(f.emergencyEmail || '').trim(),
      photo: f.photo, skills: f.skills.slice(), shirtSize: f.shirtSize, jacketSize: f.jacketSize, notes: f.notes, updatedAt: Date.now() };
    // Someone editing their own profile keeps what a manager set.
    if (lock) ['name', 'role', 'hireDate', 'truck', 'notes', 'skills'].forEach(k => { rec[k] = keep[k] != null ? keep[k] : rec[k]; });
    setBusy('save'); setErr('');
    try { await p.save(rec); }
    catch (e) { setBusy(''); setErr('Could not save profile: ' + errText(e)); return; }
    let msg = 'Profile saved';
    if (admin && login) {
      try {
        const r = await t.saveAccess(uid, { name, title: rec.role, role: acc && acc.role, active: acc ? acc.active : undefined });
        if (r.note) snack(r.note, 'error');
        if (r.saved && r.saved.length && r.msg) msg = r.msg;
      } catch (e) { setBusy(''); setErr('The profile saved, but their access didn’t: ' + errText(e)); return; }
    }
    setBusy(''); snack(msg); ui.close();
  };
  const remove = async () => {
    if (busy || !x) return;
    if (delKind === 'staff') {
      if (!(await window.hqConfirm(p.removeText(x.name)))) return;
      setBusy('del'); setErr('');
      try { await p.removeStaff(uid, x.name); setBusy(''); snack((x.name || 'They') + ' removed'); ui.close(); }
      catch (e) { setBusy(''); setErr('Could not remove ' + (x.name || 'them') + ': ' + errText(e)); }
    } else if (delKind === 'profile') {
      if (!(await window.hqConfirm('Delete this profile? Their contact and emergency details go too. This can’t be undone.'))) return;
      setBusy('del'); setErr('');
      try { await p.removeProfile(x.id); setBusy(''); snack('Profile deleted'); ui.close(); }
      catch (e) { setBusy(''); setErr('Could not delete profile: ' + errText(e)); }
    }
  };
  const reset = async () => {
    if (!login || !login.email) return;
    setBusy('reset'); setErr('');
    try { await t.sendReset(login.email); snack('Reset link sent to ' + login.email); }
    catch (e) { setErr('Couldn’t send the reset link: ' + errText(e)); }
    setBusy('');
  };

  const title = self ? 'My profile' : x ? (x.name || 'Employee profile') : 'New profile';
  const si = login && t.signinOf ? t.signinOf(uid) : null;
  return (
    <Sheet open={open} onClose={ui.close} title={title} className="rpf-layer" wide
      footer={<>
        {delKind && !self && <Button kind="danger" busy={!!busy} onClick={remove}>{delKind === 'staff' ? 'Remove from Hero HQ' : 'Delete Profile'}</Button>}
        <span className="rpf-gap" />
        <Button kind="ghost" onClick={ui.close}>Cancel</Button>
        <Button busy={!!busy} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save Profile'}</Button>
      </>}>
      <form className="rc-form rpf-form" noValidate onSubmit={e => { e.preventDefault(); save(); }}>
        {self && <p className="rpf-note">You can update your photo, contact details, birthday, emergency contact and uniform sizes. A manager sets your role, truck, skills and notes.</p>}
        <div className="rpf-photo">
          {photo.url ? <span className="rpf-face is-big"><img alt="" src={photo.url} /></span> : <Face x={{ name: f.name, photo: f.photo }} big />}
          <div className="rpf-photo-r">
            <b>Profile photo</b>
            <div className="rpf-photo-b">
              <Button kind="ghost" icon="camera" onClick={() => file.current && file.current.click()}>{f.photo ? 'Change Photo' : 'Upload Photo'}</Button>
              {f.photo && <Button kind="ghost" onClick={() => { set('photo', ''); setPhoto({ url: '', note: 'Photo removed. Save to confirm.' }); }}>Remove</Button>}
            </div>
            <small className="rpf-hint" aria-live="polite">{photo.note || 'JPG or PNG. Square photos look best.'}</small>
          </div>
          <input ref={file} type="file" accept="image/*" hidden onChange={pick} aria-label="Profile photo" />
        </div>

        <Sec title="Basics">
          <div className="rpf-two">
            <Field label="Name" req id="rpf-name"><input id="rpf-name" value={f.name} disabled={lock} onChange={e => set('name', e.target.value)} placeholder="First Last" autoComplete="off" data-rc-autofocus={!lock || undefined} /></Field>
            <Field label="Role" id="rpf-role"><Sel id="rpf-role" value={f.role} disabled={lock} onChange={v => set('role', v)} list={TITLES.indexOf(f.role) < 0 && f.role ? TITLES.concat([f.role]) : TITLES} /></Field>
            <Field label="Hire date" id="rpf-hire"><input id="rpf-hire" type="date" value={f.hireDate} disabled={lock} onChange={e => set('hireDate', e.target.value)} /></Field>
            <Field label="Assigned truck" id="rpf-truck"><input id="rpf-truck" list="hq-truck-list" value={f.truck} disabled={lock} onChange={e => set('truck', e.target.value)} placeholder="e.g. Truck 1" autoComplete="off" /></Field>
            <Field label="Birthday" id="rpf-bday"><input id="rpf-bday" type="date" value={f.birthday} onChange={e => set('birthday', e.target.value)} /></Field>
            <Field label="Birthday and anniversary on Home" id="rpf-vis"><Sel id="rpf-vis" value={f.homeVisibility} onChange={v => set('homeVisibility', v)} list={[['show', 'Show'], ['hide', 'Hide']]} /></Field>
          </div>
        </Sec>
        {(mgr || lock) && (
          <Sec title="Skills" small="Trained on">
            <div className="rpf-skills" role="group" aria-label="Skills">
              {SKILLS.map(k => {
                const on = f.skills.indexOf(k) >= 0;
                return (
                  <m.button key={k} type="button" className={'rpf-skill' + (on ? ' is-on' : '')} aria-pressed={on} disabled={lock} whileTap={lock ? undefined : { scale: 0.97 }} transition={SPRING}
                    onClick={() => set('skills', on ? f.skills.filter(s2 => s2 !== k) : f.skills.concat([k]))}>
                    <AnimatePresence initial={false}>{on && <m.span key="t" className="rpf-tick" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={SPRING}><Icon name="check" size={14} /></m.span>}</AnimatePresence>
                    {k}
                  </m.button>
                );
              })}
            </div>
          </Sec>
        )}
        <Sec title="Uniform sizes">
          <div className="rpf-two">
            <Field label="Shirt" id="rpf-shirt"><Sel id="rpf-shirt" value={f.shirtSize} onChange={v => set('shirtSize', v)} list={SIZES} blank="Choose…" /></Field>
            <Field label="Jacket" id="rpf-jacket"><Sel id="rpf-jacket" value={f.jacketSize} onChange={v => set('jacketSize', v)} list={SIZES} blank="Choose…" /></Field>
          </div>
        </Sec>
        <Sec title="Contact">
          <div className="rpf-two">
            <Field label="Phone" id="rpf-phone"><input id="rpf-phone" type="tel" inputMode="tel" value={f.phone} onChange={e => set('phone', e.target.value)} placeholder="(919) 555-0100" autoComplete="off" /></Field>
            <Field label="Email" id="rpf-email"><input id="rpf-email" type="email" value={f.email} onChange={e => set('email', e.target.value)} placeholder="name@windowhero.com" autoComplete="off" /></Field>
          </div>
        </Sec>
        <Sec title="Emergency contact">
          <div className="rpf-two">
            <Field label="Name" id="rpf-ename"><input id="rpf-ename" value={f.emergencyName} onChange={e => set('emergencyName', e.target.value)} placeholder="First Last" autoComplete="off" /></Field>
            <Field label="Relationship" id="rpf-erel"><Sel id="rpf-erel" value={f.emergencyRel} onChange={v => set('emergencyRel', v)} list={RELS} blank="Choose…" /></Field>
            <Field label="Phone" id="rpf-ephone"><input id="rpf-ephone" type="tel" inputMode="tel" value={f.emergencyPhone} onChange={e => set('emergencyPhone', e.target.value)} placeholder="(919) 555-0100" /></Field>
            <Field label="Email" id="rpf-eemail"><input id="rpf-eemail" type="email" value={f.emergencyEmail} onChange={e => set('emergencyEmail', e.target.value)} placeholder="name@email.com" /></Field>
          </div>
          <p className="rpf-hint">Only managers and the employee can see emergency contact details.</p>
        </Sec>
        {(mgr || lock) && (
          <Sec title="Notes">
            <div className="rc-field"><textarea id="rpf-notes" aria-label="Notes" rows={3} value={f.notes} disabled={lock} onChange={e => set('notes', e.target.value)} placeholder="Availability, assigned area, anything managers should know" /></div>
          </Sec>
        )}
        {admin && login && acc && (
          <Sec title="Sign-in and access" small="admins only">
            <div className="rpf-two">
              <Field label="Access level" id="rpf-acc" hint="What they can open in Hero HQ."><Sel id="rpf-acc" value={acc.role} disabled={mineAccess} onChange={v => setAcc(a => ({ ...a, role: v }))} list={t.ROLES} /></Field>
              <div className="rc-field rpf-field">
                <span className="rpf-fl" id="rpf-act-l">Can sign in</span>
                <div className="rpf-swrow"><Sw on={acc.active} disabled={mineAccess} label="Can sign in" onChange={v => setAcc(a => ({ ...a, active: v }))} /><span>{acc.active ? 'On' : 'Off'}</span></div>
                <small className="rpf-hint">Off keeps their profile and history, but they can’t sign in.</small>
              </div>
            </div>
            <div className="rpf-accfoot">
              <p className={'rpf-sign is-' + (staff ? staff.key : 'none')}>{staff ? staff.label : ''}
                {si && si.last_sign_in_at ? <small>Last signed in {new Date(si.last_sign_in_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small>
                  : si && si.created_at ? <small>Login added {new Date(si.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</small> : null}
                {login.email && <small>{login.email}</small>}
              </p>
              <Button kind="ghost" icon="mail" busy={!login.email || busy === 'reset'} onClick={reset}>Send Reset Link</Button>
            </div>
            {mineAccess && <p className="rpf-hint">You can’t change your own access. Ask another admin.</p>}
          </Sec>
        )}
        <Err text={err} />
      </form>
    </Sheet>
  );
}

// ---------- Add person ----------
const ADD0 = { name: '', email: '', role: 'field', pass: '', title: '', phone: '', truck: '', hire: '' };
function AddPerson() {
  const s = useSyncExternalStore(ui.subscribe, ui.get);
  const open = s.sheet === 'add';
  const [f, setF] = useState(ADD0), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(null), [copied, setCopied] = useState(false);
  useEffect(() => { if (open) { setF(ADD0); setErr(''); setBusy(false); setDone(null); setCopied(false); if (window.hhFillTruckList) try { window.hhFillTruckList(); } catch (e) { /* fine */ } } }, [open]);
  const set = (k, v) => setF(o => ({ ...o, [k]: v }));
  const t = T();
  const create = async () => {
    if (busy) return;
    setBusy(true); setErr('');
    try {
      const r = await window.adminCreatePerson(f);
      if (t) await t.afterAdd();
      setDone({ msg: window.adminLoginMessage(f.name, f.email.trim().toLowerCase(), f.pass, f.phone), note: r.note, name: f.name.trim() });
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };
  const copy = () => {
    try { navigator.clipboard.writeText(done.msg.body).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }, () => setErr('Couldn’t copy. Select the message and copy it.')); }
    catch (e) { setErr('Couldn’t copy. Select the message and copy it.'); }
  };
  return (
    <Sheet open={open} onClose={ui.close} title={done ? done.name + ' is in' : 'Add person'} className="rpf-layer"
      footer={done ? <><span className="rpf-gap" /><Button onClick={ui.close}>Done</Button></>
        : <><span className="rpf-gap" /><Button kind="ghost" onClick={ui.close}>Cancel</Button><Button busy={busy} onClick={create}>{busy ? 'Creating…' : 'Create Login and Profile'}</Button></>}>
      <AnimatePresence mode="wait" initial={false}>
        {done ? (
          <m.div key="done" className="rc-form" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={SPRING}>
            <p className="rpf-p">Hero HQ doesn’t email anyone. Send {done.name.split(/\s+/)[0]} their login:</p>
            <pre className="rpf-msg">{done.msg.body}</pre>
            <div className="rpf-sendrow">
              <a className="rh-btn is-ghost" href={done.msg.mail}><Icon name="mail" size={15} /><span>Email It</span></a>
              {f.phone && <a className="rh-btn is-ghost" href={done.msg.sms}><Icon name="chat" size={15} /><span>Text It</span></a>}
              <Button kind="ghost" icon={copied ? 'check' : 'clipboard-check'} onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
            </div>
            {done.note && <p className="rc-err" role="alert"><Icon name="alert-triangle" size={16} />{done.note}</p>}
          </m.div>
        ) : (
          <m.form key="form" className="rc-form rpf-form" noValidate onSubmit={e => { e.preventDefault(); create(); }} initial={false} exit={{ opacity: 0, x: -16 }} transition={SPRING}>
            <div className="rpf-two">
              <Field label="Full name" req id="rpa-name"><input id="rpa-name" autoComplete="name" value={f.name} onChange={e => set('name', e.target.value)} placeholder="Employee full name" data-rc-autofocus /></Field>
              <Field label="Email" req id="rpa-email"><input id="rpa-email" type="email" autoComplete="email" value={f.email} onChange={e => set('email', e.target.value)} placeholder="employee@windowhero.com" /></Field>
              <Field label="Access" req id="rpa-role"><Sel id="rpa-role" value={f.role} onChange={v => set('role', v)} list={t ? t.ROLES : [['field', 'Field Tech']]} /></Field>
              <Field label="Temporary password" req id="rpa-pass"><input id="rpa-pass" type="text" autoComplete="new-password" value={f.pass} onChange={e => set('pass', e.target.value)} placeholder="At least 8 characters" /></Field>
            </div>
            <p className="rpf-hint">Access decides what they can open in Hero HQ. They sign in with this email and temporary password, then choose their own with “Forgot password?”.</p>
            <Sec title="Team Directory" small="optional, can be added later">
              <div className="rpf-two">
                <Field label="Job title" id="rpa-title"><Sel id="rpa-title" value={f.title} onChange={v => set('title', v)} list={TITLES.slice(0, 6)} blank="Same as access" /></Field>
                <Field label="Phone" id="rpa-phone"><input id="rpa-phone" type="tel" inputMode="tel" value={f.phone} onChange={e => set('phone', e.target.value)} placeholder="(919) 555-0100" autoComplete="off" /></Field>
                <Field label="Assigned truck" id="rpa-truck"><input id="rpa-truck" list="hq-truck-list" value={f.truck} onChange={e => set('truck', e.target.value)} placeholder="e.g. Truck 1" autoComplete="off" /></Field>
                <Field label="Hire date" id="rpa-hire"><input id="rpa-hire" type="date" value={f.hire} onChange={e => set('hire', e.target.value)} /></Field>
              </div>
            </Sec>
            <Err text={err} />
          </m.form>
        )}
      </AnimatePresence>
    </Sheet>
  );
}

export function Sheets() {
  return <><Editor /><AddPerson /></>;
}
