// What sits under the card in the middle: how to reach the person, then what to know about them.
//
// Phones get one row of equal actions, like a contact card (Call, Text, Email, Shout out), then plain rows. On a
// computer nobody taps to call, so the number and address themselves are the links, in three short columns, and the
// shout out is the one button. Nothing the card already says (role, truck, skills, points) is said again, and a line
// with nothing in it is left out.
import React, { useState } from 'react';
import { Button, Icon } from '../home/ui/index.jsx';

// The icon set has no plain phone handset, so this one is drawn here at the set's weight.
const Handset = () => <span className="rh-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg></span>;
const digits = v => String(v || '').replace(/[^0-9+]/g, '');
// "2026-04-05" -> "Apr 5, 2026"; a birthday shows no year.
export function day(v, year) {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
  if (!d) return String(v || '');
  return new Date(+d[1], +d[2] - 1, +d[3]).toLocaleDateString('en-US', year ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'long', day: 'numeric' });
}

function Copy({ text }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    try { if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {}); } catch (e) { /* nothing to copy with */ }
    setDone(true); setTimeout(() => setDone(false), 1600);
  };
  return <button type="button" className="rpf-copyt" onClick={copy} aria-label={'Copy ' + text}>{done ? 'Copied' : 'Copy'}</button>;
}

export function About({ x, phone, status, mine, onEdit }) {
  const first = String(x.name || '').trim().split(/\s+/)[0] || 'them';
  const tel = digits(x.phone), etel = digits(x.emergencyPhone);
  const shout = () => window.hhShoutOpen && window.hhShoutOpen(x.name || '');
  let uni = '';
  try { uni = window.hqUniformProfileLine ? window.hqUniformProfileLine(x) || '' : ''; } catch (e) { uni = ''; }
  const row = (label, body) => (body ? <div className="rpf-ab-r" key={label}><dt>{label}</dt><dd>{body}</dd></div> : null);
  const group = (title, rows) => { const r = rows.filter(Boolean); return r.length ? <section className="rpf-ab-g"><h3>{title}</h3><dl>{r}</dl></section> : null; };

  const contact = group('Contact', [
    row('Phone', x.phone ? <a href={'tel:' + tel}>{x.phone}</a> : <span className="rpf-muted">Not added</span>),
    row('Email', x.email ? <><a href={'mailto:' + x.email} title={x.email}>{x.email}</a>{!phone && <Copy text={x.email} />}</> : <span className="rpf-muted">Not added</span>)
  ]);
  const emergency = group('Emergency contact', [
    row(x.emergencyRel || 'Name', x.emergencyName),
    row('Phone', x.emergencyPhone && <a href={'tel:' + etel}>{x.emergencyPhone}</a>),
    row('Email', x.emergencyEmail && <a href={'mailto:' + x.emergencyEmail}>{x.emergencyEmail}</a>)
  ]);
  const work = group('At work', [
    row('Started', x.hireDate && day(x.hireDate, true)),
    row('Birthday', x.birthday && day(x.birthday)),
    row('Sizes', [x.shirtSize && 'Shirt ' + x.shirtSize, x.jacketSize && 'Jacket ' + x.jacketSize].filter(Boolean).join(', ')),
    uni ? <div className="rpf-ab-r" key="uni"><dt>Uniforms</dt><dd className="rpf-ab-uni" dangerouslySetInnerHTML={{ __html: uni }} /></div> : null,
    row('Sign-in', status && <span className={'rpf-sign is-' + status.key}>{status.key === 'none' ? 'No login' : status.label}{status.sub ? <small> {status.sub}</small> : null}</span>)
  ]);

  const act = (label, icon, props) => {
    const inner = <>{icon === 'call' ? <Handset /> : <Icon name={icon} size={22} />}<span>{label}</span></>;
    return props.href ? <a key={label} className="rpf-act" {...props}>{inner}</a> : <button key={label} type="button" className="rpf-act" {...props}>{inner}</button>;
  };
  return (
    <div className="rpf-ab">
      {phone ? (
        <div className="rpf-actbar">
          {act('Call', 'call', tel ? { href: 'tel:' + tel } : { disabled: true })}
          {act('Text', 'chat', tel ? { href: 'sms:' + tel } : { disabled: true })}
          {act('Email', 'mail', x.email ? { href: 'mailto:' + x.email } : { disabled: true })}
          {act('Shout out', 'star', { onClick: shout })}
        </div>
      ) : (
        <div className="rpf-ab-top">
          <Button icon="star" onClick={shout}>{'Give ' + first + ' a shout out'}</Button>
          {onEdit && <Button kind="ghost" icon="edit" onClick={onEdit}>{mine ? 'Edit my profile' : 'Edit profile'}</Button>}
        </div>
      )}
      <div className="rpf-ab-cols">{contact}{work}{emergency}</div>
      {x.notes && <section className="rpf-ab-g rpf-ab-notes"><h3>Notes</h3><p>{x.notes}</p></section>}
      {phone && onEdit && <button type="button" className="rpf-ab-edit" onClick={onEdit}>{mine ? 'Edit my profile' : 'Edit profile'}</button>}
    </div>
  );
}
