// The Hero Club sales tool in React: pick the home size, pick a plan, see what it costs and what it includes, read the
// talking points, print the summary, and (managers) send the prices as a personal page. Large homes are priced from the
// per-visit prices in the custom quote. Every price and sum comes from js/app.js (window.hqHeroClub: PLANS and
// hcCustomQuote) and js/hc-quotes.js (window.hqHcQuotes); this page never works out a price itself.
//
// Motion: the picked size and plan highlight slides between cards (a shared layoutId), prices count to their new value,
// the plan details cross-fade when the plan changes, sent pages arrive and leave. Transform and opacity only.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, useReducedMotion, useSpring } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SOFT, SPRING } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { snack } from '../home/data/legacy.js';
import { useMedia } from '../checks/useMedia.js';
import { PageHero, esc } from '../lib/PageHero.jsx';
import { Err, Field } from '../lib/SheetParts.jsx';
import { H, HOUSES, OFF, P, SIZES, SIZE_LABEL, TIERS, fmt, useVersion } from './data.js';

const SLIDE = { type: 'spring', stiffness: 520, damping: 40, mass: 0.7 };

// A price that counts to its new value. It writes straight to the DOM; reduced motion shows the new value at once.
function Count({ value, f = fmt }) {
  const ref = useRef(null), reduce = useReducedMotion(), target = useRef(value);
  const spring = useSpring(value || 0, { stiffness: 140, damping: 26 });
  target.current = value;
  useEffect(() => spring.on('change', v => { if (ref.current) ref.current.textContent = f(Math.abs(v - target.current) < 0.5 ? target.current : v); }), [spring]);
  useEffect(() => { if (reduce) { spring.jump(value || 0); if (ref.current) ref.current.textContent = f(value); } else spring.set(value || 0); }, [value, reduce]);
  return <span ref={ref} aria-label={f(value)}>{f(value)}</span>;
}
function House({ size }) {
  return <svg viewBox="0 0 40 40" width="40" height="40" fill="currentColor" aria-hidden="true" dangerouslySetInnerHTML={{ __html: '<path class="gr" d="M2 34h36v1.6H2z"/>' + HOUSES[size] }} />;
}

function Sizes({ st, plans }) {
  const pick = s => H().setSize(s);
  const key = e => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return; e.preventDefault();
    const i = SIZES.findIndex(z => z[0] === st.size), n = SIZES[(i + dir + SIZES.length) % SIZES.length][0];
    pick(n); const b = e.currentTarget.querySelector('[data-hc-size="' + n + '"]'); if (b) b.focus();
  };
  return (
    <section className="rhc-sec" aria-labelledby="rhc-size-h">
      <h2 className="rhc-h" id="rhc-size-h"><span>1</span>Home size</h2>
      <div className="rhc-sizes" role="radiogroup" aria-labelledby="rhc-size-h" onKeyDown={key}>
        {SIZES.map(z => {
          const on = st.size === z[0], from = plans[z[0]] ? 'From ' + fmt(Math.min(...Object.values(plans[z[0]]).map(p => p.monthly))) + '/mo' : 'Custom price';
          return (
            <m.button key={z[0]} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} data-hc-size={z[0]} className={'rhc-size' + (on ? ' is-on' : '')} onClick={() => pick(z[0])} whileTap={{ scale: 0.98 }} transition={SPRING}>
              {on && <m.span layoutId="rhc-size-on" className="rhc-on-bg" transition={SLIDE} />}
              <span className="rhc-house"><House size={z[0]} /></span>
              <span className="rhc-size-t"><b>{z[1]}</b><small>{z[2]}</small><em>{from}</em></span>
              <span className="rhc-ck" aria-hidden="true">{on && <m.span initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING}><Icon name="check" size={18} /></m.span>}</span>
            </m.button>
          );
        })}
      </div>
    </section>
  );
}

function PlanCard({ tier, p, meta, on }) {
  return (
    <m.button type="button" role="radio" aria-checked={on} data-hc-plan={tier} className={'rhc-plan is-' + tier + (on ? ' is-on' : '')} onClick={() => H().setPlan(tier)} whileTap={{ scale: 0.99 }} transition={SPRING}>
      {on && <m.span layoutId="rhc-plan-on" className="rhc-on-bg" transition={SLIDE} />}
      <span className="rhc-plan-h"><b>{meta.label}</b>{meta.popular && <span className="rhc-tag">Most popular</span>}<small>{p.visits} service visits a year</small></span>
      <span className="rhc-price"><small>Monthly payment</small><b data-hc-monthly={tier}><Count value={p.monthly} /></b><small>after {fmt(p.deposit)} down payment</small></span>
      <span className="rhc-rows">
        <span><i>Down payment</i><b>{fmt(p.deposit)}</b></span>
        <span><i>12 monthly payments</i><b>{fmt(p.monthly)}</b></span>
        <span><i>Year total</i><b data-hc-yearly={tier}>{fmt(p.yearly)}</b></span>
      </span>
      <span className="rhc-incl">
        {p.services.map(s => <span key={s}><Icon name="tick" size={15} />{s}</span>)}
        {p.extras.map(s => <span key={s} className="is-extra"><Icon name="star" size={15} />{s}</span>)}
        <span className="is-extra"><Icon name="star" size={15} />{p.addonDiscount} off add-on services</span>
      </span>
      <span className="rhc-pick">{on ? <><Icon name="check" size={16} />Selected</> : 'Select this plan'}</span>
    </m.button>
  );
}

function Custom({ st }) {
  const A = H(), tier = st.calcPlan, q = A.customQuote(tier), det = A.TIER_DETAILS[tier];
  const fields = [['gutters', 'Gutter cleaning'], ['ext', 'Exterior windows'], ['int', 'Interior windows'], ['hw', 'House washing']];
  return (
    <div className="rhc-custom" data-hc-custom>
      <div className="rhc-note"><Icon name="info" size={18} /><span><b>Custom quote.</b> Homes over 3,500 sq ft are priced from their own per-visit prices. Enter them, then pick the plan.</span></div>
      <div className="rhc-cgrid">
        {fields.map(f => (
          <Field key={f[0]} label={f[1] + ' (per visit)'} htmlFor={'rhc-cc-' + f[0]}>
            <span className="sp-money"><i aria-hidden="true">$</i><input id={'rhc-cc-' + f[0]} type="number" inputMode="decimal" min="0" value={st.custom[f[0]]} data-hc-cc={f[0]} onChange={e => A.setCustom(f[0], e.target.value)} /></span>
          </Field>
        ))}
      </div>
      <div className="rhc-ctier">
        <span className="sp-fl">Plan</span>
        <HaloToggleGroup id="rhc-ctier" label="Plan" value={tier} onChange={t => A.setPlan(t)} options={TIERS.map(t => ({ id: t, label: A.PLAN_META[t].label }))} />
      </div>
      <p className="rhc-help">The calculator multiplies each per-visit price by the visits a year in the {det.title} plan.</p>
      <div className="rhc-results" aria-live="polite">
        {[['Annual value', q.annual, 'annual'], ['Annual cost', q.cost, 'cost'], ['Down payment', q.deposit, 'deposit'], ['Monthly payment', q.monthly, 'monthly']].map(r => (
          <div key={r[2]} className={'rhc-res' + (r[2] === 'monthly' ? ' is-main' : '')}><small>{r[0]}</small><b data-hc-cr={r[2]}>{q.annual > 0 ? <Count value={r[1]} /> : '—'}</b></div>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <m.ul key={tier} className="rhc-tierlist" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={SOFT}>
          {det.visits.map(v => <li key={v}><Icon name="tick" size={15} />{v}</li>)}
        </m.ul>
      </AnimatePresence>
    </div>
  );
}

function Summary({ st, p, meta }) {
  const A = H(), pitch = A.pitch(st.plan);
  const print = () => {
    document.body.classList.add('rhc-printing');
    const done = () => { document.body.classList.remove('rhc-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { window.print(); setTimeout(done, 1500); }, 30);
  };
  const all = [...p.services, ...p.extras, p.addonDiscount + ' off any add-on service'];
  return (
    <section className="rhc-sec rhc-summary" aria-labelledby="rhc-sum-h" data-hc-summary>
      <h2 className="rhc-h" id="rhc-sum-h"><span>3</span>Plan summary</h2>
      <AnimatePresence mode="wait" initial={false}>
        <m.div key={st.size + st.plan} className="rhc-sumcard" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={SOFT}>
          <div className="rhc-sum-top">
            <div><div className="rhc-sum-name">{meta.label} <span className={'rhc-badge is-' + st.plan}>Hero Club</span></div><small>{SIZE_LABEL[st.size]}</small></div>
            <div className="rhc-sum-price"><small>Monthly payment</small><b data-hc-sum="monthly">{fmt(p.monthly)}</b><small>after the {fmt(p.deposit)} down payment</small></div>
          </div>
          <div className="rhc-sum-stats">
            <div><small>Annual visits</small><b data-hc-sum="visits">{p.visits}</b><span>service appointments</span></div>
            <div><small>Year total</small><b data-hc-sum="yearly">{fmt(p.yearly)}</b><span>down payment + 12 months</span></div>
            <div><small>Add-on discount</small><b data-hc-sum="discount">{p.addonDiscount}</b><span>off add-on services</span></div>
          </div>
          <div className="rhc-sum-cols">
            <div><h3 className="rhc-cap">What’s included</h3><ul className="rhc-list">{all.map((s, i) => <li key={s} className={i >= p.services.length ? 'is-extra' : ''}><Icon name={i >= p.services.length ? 'star' : 'tick'} size={15} />{s}</li>)}</ul></div>
            <div><h3 className="rhc-cap">Talking points</h3><ul className="rhc-pitch" data-hc-pitch>{pitch.map(t => <li key={t}>{t}</li>)}</ul></div>
          </div>
        </m.div>
      </AnimatePresence>
      <div className="rhc-acts rhc-noprint">
        <Button icon="document" onClick={print}>Print or save summary</Button>
        <Button kind="ghost" onClick={() => H().startOver()}>Start over</Button>
      </div>
    </section>
  );
}

// ---------- personal quote pages (managers) ----------
function chipFor(r) {
  const live = r.active && new Date(r.expires_at).getTime() > Date.now();
  if (r.submitted_at) return ['Sent ' + (r.submitted_plan || 'a plan'), 'ok'];
  if (!live) return [r.active ? 'Expired' : 'Turned off', 'off'];
  if (r.opened_at) return ['Opened' + (r.open_count > 1 ? ' ' + r.open_count + ' times' : ''), 'pri'];
  return ['Not opened yet', ''];
}
const BLANK = { name: '', phone: '', email: '', address: '', city: '', state: '', zip: '', note: '' };
function copyText(text, done) {
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => window.prompt('Copy this link', text));
  else window.prompt('Copy this link', text);
}
function Personal() {
  const Q = P(), cur = Q.current();
  const [v, setV] = useState(BLANK);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null);
  const [copied, setCopied] = useState('');
  const [toggling, setToggling] = useState('');
  const set = (k, x) => { setErr(''); setV(o => Object.assign({}, o, { [k]: x })); };
  async function make() {
    setBusy(true); setErr('');
    try { const row = await Q.create(v); setMade({ url: Q.url(row.code), name: row.name }); setV(BLANK); snack('Link ready for ' + row.name + '.'); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }
  const copy = (url, id) => copyText(url, () => { setCopied(id); setTimeout(() => setCopied(c => c === id ? '' : c), 1800); });
  async function toggle(r) {
    setToggling(r.id);
    try { await Q.setActive(r.id, !r.active); } catch (e) { snack(e.message, { kind: 'error' }); }
    finally { setToggling(''); }
  }
  const rows = Q.rows(), rowsErr = Q.error();
  const f = (k, label, extra) => <Field label={label} htmlFor={'rhc-q-' + k} className={'rhc-q-' + k}><input id={'rhc-q-' + k} value={v[k]} onChange={e => set(k, e.target.value)} autoComplete="off" {...extra} /></Field>;
  return (
    <section className="rhc-sec rhc-personal rhc-noprint" aria-labelledby="rhc-pp-h" data-hc-personal>
      <h2 className="rhc-h" id="rhc-pp-h"><Icon name="send" size={18} />Send as a personal page</h2>
      <p className="rhc-help">Make a private link with these prices. The customer picks a plan and it lands in New leads on your board.</p>
      <div className="rhc-pp-prices">
        {!cur || !cur.plans ? <p className="rhc-help">Enter the per-visit prices above to make a link.</p>
          : TIERS.map(t => <div key={t} className="rhc-pp-tier" data-hc-pp={t}><b>{H().PLAN_META[t].label}</b><span className="m">{fmt(cur.plans[t].monthly)}/mo</span><small>{fmt(cur.plans[t].down)} down, {fmt(cur.plans[t].annual)} a year</small></div>)}
      </div>
      <form className="rhc-pp-form" noValidate onSubmit={e => { e.preventDefault(); make(); }}>
        {f('name', 'Customer name', { maxLength: 100, placeholder: 'First and last name' })}
        {f('phone', 'Phone (optional)', { maxLength: 30, type: 'tel' })}
        {f('email', 'Email (optional)', { maxLength: 120, type: 'email' })}
        {f('address', 'Street (optional)', { maxLength: 150 })}
        {f('city', 'City', { maxLength: 80 })}
        {f('state', 'State', { maxLength: 2 })}
        {f('zip', 'ZIP', { maxLength: 10, inputMode: 'numeric' })}
        <Field label="Note to the customer (optional)" htmlFor="rhc-q-note" className="rhc-q-note"><textarea id="rhc-q-note" maxLength={500} rows={2} placeholder="Shown at the top of their page" value={v.note} onChange={e => set('note', e.target.value)} /></Field>
      </form>
      <p className="rhc-help">Anyone with the link can see what you fill in here. Links stop working after 30 days.</p>
      <Err text={err} />
      <div className="rhc-acts"><Button busy={busy || !cur || !cur.plans} onClick={make}>{busy ? 'Making the link…' : 'Create link'}</Button></div>
      <AnimatePresence initial={false}>
        {made && <m.div key={made.url} className="rhc-made" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SOFT} data-hc-made>
          <div className="rhc-link">{made.url}</div>
          <div className="rhc-acts">
            <Button onClick={() => copy(made.url, 'made')}>{copied === 'made' ? 'Copied' : 'Copy link'}</Button>
            <a className="rh-btn is-ghost" href={Q.smsHref(made.url, made.name)}>Text it</a>
            <a className="rh-btn is-ghost" href={made.url} target="_blank" rel="noopener">Open</a>
          </div>
        </m.div>}
      </AnimatePresence>
      <h3 className="rhc-cap">Sent pages</h3>
      {rows == null ? <p className="rhc-help">{rowsErr || 'Loading…'}</p> : !rows.length ? <p className="rhc-help">Nothing sent yet</p> : (
        <m.ul className="rhc-sent">
          <AnimatePresence initial={false}>
            {rows.map(r => {
              const c = chipFor(r);
              return (
                <m.li key={r.id} layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SOFT} data-hc-sent={r.id}>
                  <span className="rhc-sent-t"><b>{r.name}</b><small>{new Date(r.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small></span>
                  <span className={'rhc-chip' + (c[1] ? ' is-' + c[1] : '')}>{c[0]}</span>
                  <Button kind="ghost" onClick={() => copy(Q.url(r.code), r.id)}>{copied === r.id ? 'Copied' : 'Copy link'}</Button>
                  <Button kind="ghost" busy={toggling === r.id} onClick={() => toggle(r)}>{r.active ? 'Turn off' : 'Turn on'}</Button>
                </m.li>
              );
            })}
          </AnimatePresence>
        </m.ul>
      )}
    </section>
  );
}

export function HeroClubPage({ open }) {
  useVersion();
  const phone = useMedia('(max-width: 1023px)');
  if (!open) return null;
  const A = H();
  if (!A) return <div className="rh rhc" data-no-tc><p className="rhc-help" role="status">Loading…</p></div>;
  const st = A.state(), plans = A.PLANS, size = st.size || 'small', large = size === 'large';
  const tier = large ? st.calcPlan : (st.plan || 'bronze');
  const p = !large && plans[size] ? plans[size][tier] : null, meta = A.PLAN_META[tier];
  const Q = P(), mgr = !!(Q && Q.manager());

  // Phones: the blue header shows the three plans' monthly prices for the picked size; tapping one picks it.
  const prices = {};
  TIERS.forEach(t => { prices[t] = large ? A.largeMonthly(t) : plans[size][t].monthly; });
  const hero = {
    icon: 'star', title: 'Hero Club', sub: SIZE_LABEL[size] || 'Membership plans', cls: 'pgx-hc',
    body: '<div class="hc-htiles" role="group" aria-label="Plans">' + TIERS.map(t =>
      '<button type="button" class="hc-ht' + (t === tier ? ' on' : '') + '" data-ph="' + t + '" aria-pressed="' + (t === tier) + '"><b class="hc-htn">' + A.PLAN_META[t].label + '</b>' +
      '<span class="hc-htp"><span class="hc-htv">' + (prices[t] == null ? 'Custom' : fmt(prices[t])) + '</span></span><span class="hc-htm">a month</span>' +
      '<span class="hc-htx">' + plans.small[t].visits + ' visits a year</span></button>').join('') + '</div>' +
      '<div class="pgh-sub">' + esc(large ? (prices[tier] == null ? 'Enter the per-visit prices below' : meta.label + ': ' + OFF[tier] + '% off add-ons') : meta.label + ': ' + fmt(p.yearly) + ' for the year, ' + p.addonDiscount + ' off add-ons') + '</div>'
  };
  return (
    <div className="rh rhc" data-no-tc data-hc-page={size}>
      {phone && <PageHero o={hero} onPick={t => A.setPlan(t)} />}
      <h1 className="rhc-h1">Hero Club</h1>
      {!phone && <div className="rhc-intro rhc-noprint">
        <div><b>Hero Club</b><span>Membership plans: a down payment, then 12 monthly payments. 2 to 4 visits a year, up to 15% off add-ons.</span></div>
      </div>}
      <Sizes st={{ size }} plans={plans} />
      <section className="rhc-sec rhc-noprint" aria-labelledby="rhc-plan-h">
        <h2 className="rhc-h" id="rhc-plan-h"><span>2</span>{large ? 'Price the plan' : 'Choose a plan'}</h2>
        <AnimatePresence mode="wait" initial={false}>
          <m.div key={size} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={SOFT}>
            {large ? <Custom st={st} /> : (
              <div className="rhc-plans" role="radiogroup" aria-labelledby="rhc-plan-h">
                {TIERS.map(t => <PlanCard key={t} tier={t} p={plans[size][t]} meta={A.PLAN_META[t]} on={t === tier} />)}
              </div>
            )}
          </m.div>
        </AnimatePresence>
      </section>
      {p && <Summary st={{ size, plan: tier }} p={p} meta={meta} />}
      {mgr && <Personal />}
    </div>
  );
}
