// The Residential Quote page in React: three steps (Customer, Services, Review & send). Services are tiles with − / +
// steppers; a receipt (laptops) or a bar at the bottom (phones) keeps the total in view and counts it up; the review is
// what the homeowner sees, and it texts, prints or saves the quote. Every price and sum comes from js/page-quote.js
// (window.hqQuote): this page never multiplies anything itself.
//
// Motion: the step changing slides a little in the direction you went, a service turning on pops once, receipt lines
// arrive and leave, totals count to their new value. Transform and opacity only; reduced motion gets the end state.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, useReducedMotion, useSpring } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SOFT, SPRING } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { useMedia } from '../checks/useMedia.js';
import { PageHero, esc } from '../lib/PageHero.jsx';
import { Q, api, snapshot, useVersion } from './data.js';
import { QIcon } from './icons.jsx';

const errText = e => String((e && e.message) || e || '');

// A total that counts to its new value (whole dollars on the way, the exact amount at the end). It writes straight to
// the DOM, so nothing re-renders per frame; reduced motion shows the new value at once.
function Count({ value, fmt }) {
  const ref = useRef(null), reduce = useReducedMotion(), target = useRef(value);
  const spring = useSpring(value, { stiffness: 140, damping: 26 });
  target.current = value;
  useEffect(() => spring.on('change', v => { if (ref.current) ref.current.textContent = fmt(Math.abs(v - target.current) < 0.5 ? target.current : Math.round(v)); }), [spring]);
  useEffect(() => { if (reduce) { spring.jump(value); if (ref.current) ref.current.textContent = fmt(value); } else spring.set(value); }, [value, reduce]);
  return <span ref={ref} aria-label={fmt(value)}>{fmt(value)}</span>;
}

// ---------- step 1: customer ----------
function Input({ id, k, label, type, value, ph, extra, onEnter, className }) {
  return (
    <div className={'rc-field sp-field' + (className ? ' ' + className : '')}>
      <label className="sp-fl" htmlFor={id}>{label}</label>
      <input id={id} type={type || 'text'} value={value || ''} placeholder={ph || ''} autoComplete="off" data-k={k}
        onChange={e => Q().setField(k, e.target.value)} onBlur={k === 'phone' ? () => Q().formatPhone() : undefined}
        onKeyDown={e => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); } }} {...(extra || {})} />
    </div>
  );
}
function Customer({ S, phone, onNext }) {
  const q = S.Q;
  const [more, setMore] = useState(() => !!(String(q.email || '').trim() || String(q.notes || '').trim()));
  const next = () => onNext(2);
  const extra = <>
    <Input id="rq-email" k="email" label="Email" type="email" value={q.email} ph="Optional" extra={{ inputMode: 'email' }} onEnter={next} />
    <Input id="rq-date" k="date" label="Date" type="date" value={q.date} onEnter={next} />
    <div className="rc-field sp-field rqr-wide"><label className="sp-fl" htmlFor="rq-notes">Notes</label>
      <textarea id="rq-notes" rows={2} value={q.notes || ''} placeholder="Gate code, dog in the yard, second-story windows…" onChange={e => Q().setField('notes', e.target.value)} /></div>
  </>;
  return (
    <section className="rqr-card" aria-label="Who’s it for?" data-rqr-step="1">
      <div className="rqr-card-h"><h2>Who’s it for?</h2>{phone && <button type="button" className="rqr-link" onClick={next}>Skip to price first<Icon name="chevron-right" size={15} /></button>}</div>
      {!phone && <p className="rqr-sub">Fill in what you have. You can skip this to price a job first.</p>}
      <div className="rqr-form">
        <Input id="rq-name" k="name" label="Customer name" value={q.name} ph="Customer’s name" onEnter={next} extra={{ 'data-rc-autofocus': true }} />
        <Input id="rq-phone" k="phone" label="Phone" type="tel" value={q.phone} ph="Phone number" extra={{ inputMode: 'tel' }} onEnter={next} />
        <Input id="rq-address" k="address" label="Address" value={q.address} ph="Street and city" onEnter={next} className="rqr-wide" />
        {phone ? <>
          <button type="button" className="rqr-more" aria-expanded={more} aria-controls="rqr-extra" onClick={() => setMore(!more)}>
            <m.span animate={{ rotate: more ? 45 : 0 }} transition={SPRING} style={{ display: 'inline-flex' }}><QIcon n="plus" size={16} /></m.span><span>Email, date and notes</span></button>
          <AnimatePresence initial={false}>
            {more && <m.div id="rqr-extra" className="rqr-extra" key="x" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={SOFT}>{extra}</m.div>}
          </AnimatePresence>
        </> : extra}
      </div>
      <div className="rqr-row-end">
        {!phone && (q.id || S.lines.length > 0) && <Button kind="ghost" onClick={() => Q().newQuote()}>New quote</Button>}
        <Button onClick={next}>Next: services</Button>
      </div>
    </section>
  );
}

// ---------- saved quotes ----------
function Saved({ S }) {
  const q = S.savedQuery.trim().toLowerCase();
  const all = S.saved || [];
  const rows = all.filter(s => !q || ((s.name || '') + ' ' + (s.address || '')).toLowerCase().indexOf(q) >= 0);
  const sum = all.reduce((t, s) => t + (Number(s.total) || 0), 0);
  const A = Q();
  return (
    <section className="rqr-card rqr-saved" aria-label="Saved quotes" data-rqr-saved>
      <div className="rqr-card-h"><h2>Saved quotes</h2></div>
      {!S.savedLoaded ? <p className="rqr-sub" role="status">Loading…</p> : <>
        <p className="rqr-big">{all.length ? <>{A.moneyW(sum)} <small>quoted</small></> : 'No saved quotes yet'}</p>
        <p className="rqr-sub">{all.length ? (all.length === 1 ? '1 saved quote' : all.length + ' saved quotes') : 'Quotes you save show up here, so anyone on the sales team can pick one back up.'}</p>
        {(all.length > 6 || S.savedQuery) && <label className="rqr-search"><QIcon n="search" size={18} /><input type="search" id="rq-saved-q" placeholder="Search name or address" value={S.savedQuery} aria-label="Search saved quotes" onChange={e => A.setQuery(e.target.value)} /></label>}
        {all.length > 0 && !rows.length && <p className="rqr-sub">No quotes match “{S.savedQuery}”.</p>}
        <m.ul className="rqr-list">
          <AnimatePresence initial={false}>
            {rows.slice(0, 40).map(s => {
              const when = s.savedAt ? new Date(s.savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : A.niceDate(s.date);
              const cur = s.id === S.Q.id;
              return (
                <m.li key={s.id} layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={SOFT}>
                  <button type="button" className={'rqr-srow' + (cur ? ' is-current' : '')} data-open={s.id} aria-current={cur ? 'true' : undefined} onClick={() => A.open(s.id)}>
                    <span className="rqr-sic" aria-hidden="true"><Icon name="calculator" size={18} /></span>
                    <span className="rqr-stx"><b>{s.name || s.address || 'No name'}</b><span>{(when ? 'Saved ' + when : 'Saved') + (s.textedAt ? ', texted' : '')}</span></span>
                    <span className="rqr-samt">{A.moneyW(s.total || 0)}</span><Icon name="chevron-right" size={16} />
                  </button>
                </m.li>
              );
            })}
          </AnimatePresence>
        </m.ul>
      </>}
    </section>
  );
}

// ---------- step 2: services ----------
// A quantity box: what you type stays as typed while you type; the quote keeps the number.
function Qty({ s, q }) {
  const [txt, setTxt] = useState(null);
  const shown = txt != null ? txt : (q ? String(q) : '');
  return (
    <label className="rqr-qty">
      <input type="number" inputMode="numeric" min="0" step={s.sqft ? 100 : 1} value={shown} placeholder="0" data-qty={s.k}
        aria-label={s.sqft ? s.name + ' square feet' : s.name + ', number of ' + s.units}
        onFocus={e => { setTxt(q ? String(q) : ''); const t = e.target; setTimeout(() => { try { t.select(); } catch (x) { /* fine */ } }, 0); }}
        onChange={e => { setTxt(e.target.value); Q().setQty(s.k, e.target.value, true); }}
        onBlur={() => setTxt(null)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }} />
      <small>{s.sqft ? 'sq ft' : s.units}</small>
    </label>
  );
}
function Svc({ s, S }) {
  const A = Q(), q = Math.max(0, Number(S.Q.items[s.k]) || 0), on = !!(S.Q.on[s.k] || q > 0);
  const chips = s.sqft ? (A.SQFT_CHIPS || []).map(v => ['set', v, A.num(v)]) : (s.chips || []).map(v => ['add', v, '+' + v]);
  return (
    <m.div className={'rqr-svc' + (on ? ' is-on' : '')} data-k={s.k} layout="position"
      onClick={on ? undefined : e => { if (!e.target.closest('button,input,label')) A.add(s.k); }}>
      <div className="rqr-svc-top">
        <span className="rqr-svc-ic"><QIcon n={s.ic} size={22} /></span>
        <span className="rqr-svc-t"><b>{s.name}</b><small>{A.rateText(s)}</small></span>
        <span className="rqr-amt" data-amt={s.k}>{A.money(A.lineAmount(s.k))}</span>
      </div>
      <AnimatePresence initial={false} mode="popLayout">
        {on ? (
          <m.div key="on" className="rqr-svc-on" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={SOFT}>
            <div className="rqr-stepper">
              <m.button type="button" className="rqr-round" aria-label={'Less ' + s.name} data-step="-1" whileTap={{ scale: 0.9 }} transition={SPRING} onClick={() => A.bump(s.k, -1)}><QIcon n="minus" size={18} /></m.button>
              <Qty s={s} q={q} />
              <m.button type="button" className="rqr-round" aria-label={'More ' + s.name} data-step="1" whileTap={{ scale: 0.9 }} transition={SPRING} onClick={() => A.bump(s.k, 1)}><QIcon n="plus" size={18} /></m.button>
            </div>
            {chips.length > 0 && <div className="rqr-chips">{chips.map(c => <m.button key={c[0] + c[1]} type="button" className="rqr-chip" whileTap={{ scale: 0.94 }} transition={SPRING}
              onClick={() => c[0] === 'set' ? A.setQty(s.k, c[1]) : A.plus(s.k, c[1])}>{c[2]}</m.button>)}</div>}
            <button type="button" className="rqr-off" onClick={() => A.remove(s.k)} aria-label={'Remove ' + s.name}>Remove</button>
          </m.div>
        ) : (
          <m.button key="off" type="button" className="rqr-addsvc" data-addsvc={s.k} aria-label={'Add ' + s.name} onClick={() => A.add(s.k)}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} whileTap={{ scale: 0.97 }} transition={SOFT}>
            <QIcon n="plus" size={18} /><span>Add</span>
          </m.button>
        )}
      </AnimatePresence>
    </m.div>
  );
}
function Receipt({ S, money }) {
  const A = Q();
  return (
    <div className="rqr-receipt" aria-live="polite" data-rqr-receipt>
      <div className="rqr-r-head"><span>Estimate, {A.niceDate(S.Q.date)}</span><span>{S.Q.name || ''}</span></div>
      <m.ul className="rqr-r-lines">
        <AnimatePresence initial={false}>
          {S.lines.length ? S.lines.map(l => {
            const s = A.SVCS.find(x => x.k === l.k);
            return <m.li key={l.k} layout="position" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={SOFT}>
              <span>{l.name}<em>{A.qtyText(s, l.qty)}</em></span><b>{A.money(l.amount)}</b></m.li>;
          }) : <m.li key="none" className="rqr-r-empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>Tap <b>+</b> on a service to add it.</m.li>}
        </AnimatePresence>
      </m.ul>
      <div className="rqr-r-total"><span>Total</span><b data-rqr-total="side"><Count value={S.total} fmt={money} /></b></div>
    </div>
  );
}
function ClubLine({ S }) {
  const c = S.club;
  return (
    <button type="button" className="rqr-club" onClick={() => window.goTo && window.goTo('heroclub')}>
      <span className="rqr-club-ic"><QIcon n="star" size={20} /></span>
      <span><b>Hero Club members save {c.lo}–{c.hi}%</b> on add-on services, with plans from ${c.monthly}/mo. <u>Show the plans</u></span>
    </button>
  );
}
function Services({ S, phone, onGo, money }) {
  const A = Q(), q = S.Q, has = q.name || q.address || q.phone;
  const tabs = A.GROUPS.map(g => ({ id: g[0], label: g[1], n: A.groupCount(g[0]) }));
  const order = A.GROUPS.map(g => g[0]);
  const prev = useRef(S.group), dir = order.indexOf(S.group) >= order.indexOf(prev.current) ? 1 : -1;
  useEffect(() => { prev.current = S.group; }, [S.group]);
  return (
    <div className="rqr-s2" data-rqr-step="2">
      {!phone && <div className="rqr-cust">
        <span className="rqr-av">{has ? A.initials(q.name || q.address) : <QIcon n="pencil" size={18} />}</span>
        <div className="rqr-cust-t">{has ? <><b>{q.name || 'No name yet'}</b><span>{[q.address, A.phoneFmt(q.phone)].filter(Boolean).join(', ') || 'No address yet'}</span></> : <><b>No customer yet</b><span>Add their details any time before you send it.</span></>}</div>
        <button type="button" className="rqr-link" onClick={() => onGo(1)}>{has ? 'Edit' : 'Add customer'}</button>
      </div>}
      <div className="rqr-s2-cols">
        <section className="rqr-card rqr-s2-main" aria-label="Services">
          <div className="rqr-card-h"><h2>Services</h2>{phone && <span className="rqr-hint">Tap − or +</span>}</div>
          <HaloToggleGroup id="rqr-group" label="Service groups" value={S.group} onChange={g => A.setGroup(g)} options={tabs} />
          <AnimatePresence mode="wait" initial={false}>
            <m.div key={S.group} className="rqr-grid" id="rq-grid" initial={{ opacity: 0, x: 14 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 * dir, transition: { duration: 0.08 } }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
              {A.SVCS.filter(s => s.g === S.group).map(s => <Svc key={s.k} s={s} S={S} />)}
            </m.div>
          </AnimatePresence>
          {phone && <div className="rqr-two"><Button kind="ghost" onClick={() => onGo(1)}>Back</Button><Button onClick={() => onGo(3)}>Next: review</Button></div>}
        </section>
        {!phone && <aside className="rqr-side">
          <Receipt S={S} money={money} />
          <ClubLine S={S} />
          <div className="rqr-side-acts">
            <Button onClick={() => onGo(3)}>Review &amp; send</Button>
            <Button kind="ghost" busy={S.saving} onClick={() => A.save()}>{S.saving ? 'Saving…' : q.id ? 'Save changes' : 'Save quote'}</Button>
            <Button kind="ghost" onClick={() => A.newQuote()}>Start over</Button>
          </div>
        </aside>}
      </div>
    </div>
  );
}
// Phones, step 2: the total stays in view at the bottom.
function Bar({ S, money, onGo }) {
  const n = S.lines.length;
  return createPortal(
    <m.div className="rqr-bar" data-rqr-bar initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={SOFT}>
      <div className="rqr-bar-t"><small>Estimate, {n === 1 ? '1 service' : n + ' services'}</small><b data-rqr-total="bar"><Count value={S.total} fmt={money} /></b></div>
      <button type="button" className="rqr-bar-go" onClick={() => onGo(3)}>Review<QIcon n="arrow" size={18} /></button>
    </m.div>, document.body);
}

// ---------- step 3: review & send ----------
function Review({ S, phone, onGo, money }) {
  const A = Q(), q = S.Q, ls = S.lines, c = S.club, ok = q.savedAt && !q.dirty;
  const saveLabel = S.saving ? 'Saving…' : ok ? 'Saved' : q.id ? 'Save changes' : 'Save quote';
  return (
    <div className="rqr-s3" data-rqr-step="3">
      <div className="rqr-sheet" id="rq-sheet">
        <div className="rqr-hero">
          <div className="rqr-print-brand">Window Hero, Estimate</div>
          <small>{q.name ? 'Estimate for ' + q.name : 'Estimate'}</small>
          <b data-rqr-total="review"><Count value={S.total} fmt={money} /></b>
          {q.address && <span className="rqr-hero-addr">{q.address}</span>}
          <div className="rqr-hero-meta"><span>{ls.length === 1 ? '1 service' : ls.length + ' services'}</span><span>{A.niceDate(q.date)}</span>{S.me && <span>{S.me}</span>}</div>
        </div>
        <section className="rqr-card rqr-incl">
          <h3 className="rqr-cap">What’s included</h3>
          <ul className="rqr-items">
            {ls.length ? ls.map(l => {
              const s = A.SVCS.find(x => x.k === l.k);
              return <li key={l.k} data-rqr-line={l.k}><span><b>{l.name}</b><small>{s.sqft ? A.num(l.qty) + ' sq ft × $' + s.rate : A.num(l.qty) + ' ' + (s.units || '') + ' × ' + A.money(s.rate)}</small></span><b>{A.money(l.amount)}</b></li>;
            }) : <li className="rqr-r-empty">No services yet. <button type="button" className="rqr-link" onClick={() => onGo(2)}>Add services</button></li>}
          </ul>
          {ls.length > 0 && <div className="rqr-items-total"><span>Total</span><b>{A.money(S.total)}</b></div>}
          {q.notes && <p className="rqr-notes"><b>Notes</b> {q.notes}</p>}
        </section>
        <section className="rqr-card rqr-clubcard">
          <h3 className="rqr-cap">With Hero Club</h3>
          <p>Members get their visits on a set plan and save {c.lo}–{c.hi}% on add-on services.</p>
          <div className="rqr-cmp"><div><small>Today, one time</small><b>{A.money(S.total)}</b></div><div className="is-club"><small>Hero Club plans from</small><b>${c.monthly}/mo</b></div></div>
          <button type="button" className="rqr-link rqr-noprint" onClick={() => window.goTo && window.goTo('heroclub')}>Compare Hero Club plans<Icon name="chevron-right" size={15} /></button>
        </section>
      </div>
      <div className="rqr-send rqr-noprint">
        <m.button type="button" className="rqr-send-btn" whileTap={{ scale: 0.97 }} transition={SPRING} onClick={() => A.text()}><QIcon n="send" size={22} /><span>Text to customer</span></m.button>
        <m.button type="button" className="rqr-send-btn" whileTap={{ scale: 0.97 }} transition={SPRING} onClick={() => A.print()}><QIcon n="print" size={22} /><span>Print or PDF</span></m.button>
        <m.button type="button" className={'rqr-send-btn' + (ok ? ' is-saved' : '')} data-act="save" disabled={S.saving} whileTap={{ scale: 0.97 }} transition={SPRING} onClick={() => A.save()}>
          <AnimatePresence mode="popLayout" initial={false}><m.span key={ok ? 'ok' : 'save'} className="rqr-send-ic" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={SPRING}><QIcon n={ok ? 'check' : 'save'} size={22} /></m.span></AnimatePresence>
          <span>{saveLabel}</span>
        </m.button>
      </div>
      <div className="rqr-row-end rqr-noprint">
        <Button kind="ghost" onClick={() => onGo(2)}>Edit services</Button>
        <Button kind="ghost" onClick={() => A.newQuote()}>New quote</Button>
        {q.id && <Button kind="ghost" onClick={() => A.remove_saved(q.id)} label="Delete this quote">Delete</Button>}
      </div>
    </div>
  );
}

export function QuotePage({ open }) {
  useVersion();
  const phone = useMedia('(max-width: 1023px)');
  const reduce = useReducedMotion();
  const [failed, setFailed] = useState('');
  const S = snapshot();
  const prevStep = useRef(S ? S.step : 1);
  const dir = S && S.step >= prevStep.current ? 1 : -1;
  useEffect(() => { if (S) prevStep.current = S.step; });

  // js/page-quote.js loads with the page (js/lazy.js); ask for it too in case the page opened another way.
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    api().then(() => { if (live) setFailed(''); }).catch(e => { if (live) setFailed(errText(e)); });
    return () => { live = false; };
  }, [open]);

  if (!open) return null;
  if (!S) return (
    <div className="rh rqr" data-no-tc>
      {failed ? <div className="rc-empty" role="alert"><Icon name="alert-triangle" size={24} /><b>Couldn’t open the quote</b><small>{failed}</small>
        <Button kind="ghost" icon="refresh" onClick={() => { setFailed(''); api().catch(e => setFailed(errText(e))); }}>Try again</Button></div>
        : <p className="rqr-sub" role="status">Loading…</p>}
    </div>
  );
  const A = Q(), money = n => A.money(n), go = n => A.go(n);
  const steps = A.STEPS.map(x => ({ id: String(x[0]), label: (phone ? x[2] : x[0] + '  ' + x[1]) }));

  let view;
  if (S.step === 1) view = <><Customer S={S} phone={phone} onNext={go} />{<Saved S={S} />}</>;
  else if (S.step === 2) view = <><Services S={S} phone={phone} onGo={go} money={money} />{phone && <Saved S={S} />}</>;
  else view = <><Review S={S} phone={phone} onGo={go} money={money} />{phone && <Saved S={S} />}</>;

  const hero = {
    icon: 'calculator', title: 'Residential', sub: S.Q.name ? 'For ' + S.Q.name : 'New quote', cls: 'rqh', label: 'Residential Quote',
    body: '<div class="pgh-big' + (S.total ? '' : ' is-say') + '"><span data-rqr-total="hero">' + (S.total ? esc(A.money(S.total)) : 'Pick the services') + '</span></div><div class="pgh-sub">' + (S.lines.length === 1 ? '1 service' : S.lines.length + ' services') + '</div>'
  };
  return (
    <div className="rh rqr" data-no-tc data-rqr-page={S.step}>
      {phone && <PageHero o={hero} />}
      <h1 className="rqr-h1">Residential Quote</h1>
      <div className="rqr-top rqr-noprint">
        <HaloToggleGroup id="rqr-steps" label="Quote steps" value={String(S.step)} onChange={x => go(Number(x))} options={steps} />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <m.div key={S.step} className="rqr-view" initial={reduce ? false : { opacity: 0, x: 18 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 * dir, transition: { duration: 0.08 } }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
          {view}
        </m.div>
      </AnimatePresence>
      <AnimatePresence>{phone && S.step === 2 && <Bar key="bar" S={S} money={money} onGo={go} />}</AnimatePresence>
    </div>
  );
}
