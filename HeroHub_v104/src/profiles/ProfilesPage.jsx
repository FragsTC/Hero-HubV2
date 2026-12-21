// The Team Directory. Everyone in the company as a carousel of cards (Deck.jsx), or as a list: find someone, call them,
// send a shout-out, and (managers) open their profile. Admins also see each person's access and sign-in, filter by them, and add people.
// The data and the saves stay in js/app.js (window.hqProfiles) and js/team-admin.js (window.hqTeamData).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, Reveal, SPRING } from '../home/ui/index.jsx';
import { HaloToggleGroup } from '../home/ui/HaloToggleGroup.jsx';
import { useAuth } from '../shell/AuthContext.jsx';
import { useTick } from '../lib/use-tick.js';
import { DOT, FILTERS, P, T, ini, isMine, legendWord, matches } from './data.js';
import { ui } from './bridge.js';
import { useDesk, useMonthPoints } from './HoloCard.jsx';
import { Deck, Reach } from './Deck.jsx';

const EVENTS = ['hq:profiles-changed', 'hq:today', 'hq-online-change'];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Cards or list, kept on this device.
const VIEW = 'hq-profiles-view';
const VIEWS = [{ id: 'cards', label: 'Cards' }, { id: 'list', label: 'List' }];
function readView() { try { return localStorage.getItem(VIEW) === 'list' ? 'list' : 'cards'; } catch (e) { return 'cards'; } }

function usePhone() {
  const q = '(max-width: 1023px)';
  const [p, setP] = useState(() => !!(window.matchMedia && window.matchMedia(q).matches));
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(q), f = () => setP(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', f); else mq.addListener(f);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', f); else mq.removeListener(f); };
  }, []);
  return p;
}

// A face: the photo once its link is ready, initials until then. The tag tone colours it; a dot says sign-in status.
export function Face({ x, tone, dot, big }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let live = true; setUrl('');
    if (x && x.photo && window.hqProfilePhoto) window.hqProfilePhoto.url(x.photo).then(u => { if (live && u) setUrl(u); }, () => {});
    return () => { live = false; };
  }, [x && x.photo]);
  return (
    <span className={'rpf-face is-' + (tone || 'plain') + (big ? ' is-big' : '')} aria-hidden="true">
      {url ? <img alt="" src={url} loading="lazy" decoding="async" /> : ini(x && x.name)}
      {dot && <i className={'rpf-dot is-' + dot} />}
    </span>
  );
}

// The phone header: how many are working today, everyone's faces, who's online; and, beside it on the Duo, who's off.
function Hero({ all, admin, onFind, find }) {
  const t = T();
  if (typeof window.hqHero !== 'function' || !t) return null;
  const wk = t.offWeek(all), cc = t.crewToday(all, wk), online = t.online();
  let html;
  if (!all.length) {
    html = window.hqHero({ icon: 'users', title: 'Team Directory', cls: 'rpf-hero pgx-team-hero pgx-still',
      body: '<div class="pgx-tm-eh">No one here yet</div><div class="pgx-hsub">' + (admin ? 'Add each person with Add person and they show up here.' : 'People show up here once an admin adds them.') + '</div>' });
  } else {
    const max = all.length > 7 ? 6 : 7, on = all.filter(x => online[t.uidOf(x)]).length;
    const faces = all.slice(0, max).map((x, i) => {
      const tag = t.tagOf(x), off = wk.today[t.keyOf(x)];
      return '<span class="pgx-face is-' + tag[1] + (off ? ' pgx-is-off' : '') + '" style="--i:' + i + '" title="' + esc(x.name || '') + (off ? ', off today' : online[t.uidOf(x)] ? ', online now' : '') + '">' + esc(ini(x.name)) + (online[t.uidOf(x)] ? '<i></i>' : '') + '</span>';
    }).join('') + (all.length > max ? '<span class="pgx-face is-more" style="--i:' + max + '">+' + (all.length - max) + '</span>' : '');
    const big = cc.working ? '<div class="pgh-big pgx-tm-big"><span>' + cc.working + '</span><u>working today</u></div>' : '<div class="pgx-tm-eh">Everyone’s off today</div>';
    const line = [on ? on + ' online now' : 'No one online right now'];
    if (cc.working && cc.off) line.push(cc.off + ' off today');
    const rows = wk.list.slice(0, 3).map(p => {
      const first = String(p.name).trim().split(/\s+/)[0] || p.name, when = t.whenOf(p.ds, wk.days);
      const tag = p.today ? '<span class="pgh-tag is-amber">Off today</span>' : p.approved ? '<span class="pgh-tag">Approved</span>' : '<span class="pgh-tag pgx-tm-wait">Waiting</span>';
      return '<button type="button" class="pgh-ar rpf-toff" aria-label="' + esc(p.name + ', ' + when + '. Open Time Off') + '"><span class="pgh-aav" aria-hidden="true">' + esc(ini(p.name)) + '</span><span class="pgh-am"><b>' + esc(first) + '</b><small>' + esc(when) + '</small></span>' + tag + '</button>';
    }).join('');
    const more = wk.list.length > 3 ? '<p class="pgh-aq pgx-tm-more">and ' + (wk.list.length - 3) + ' more</p>' : '';
    const aside = { title: 'Who’s off', meta: 'This week', label: 'Who’s off this week', cls: 'pgx-tm-split',
      html: rows ? '<div class="pgh-al">' + rows + '</div>' + more : '<div class="pgx-tm-calm"><span class="pgx-tm-calm-ic" aria-hidden="true">' + (window.hhIcon ? window.hhIcon('check-circle', 22) : '') + '</span><b>Everyone’s in this week</b><small>Approved time off shows up here.</small></div>' };
    const ic = n => (window.hhIcon ? window.hhIcon(n, 18) : '');
    html = window.hqHero({ icon: 'users', title: 'Team Directory', sub: all.length + (all.length === 1 ? ' person' : ' people'), cls: 'rpf-hero pgx-team-hero pgx-still', aside,
      body: big + '<div class="pgx-faces" aria-hidden="true">' + faces + '</div><div class="pgx-hsub">' + esc(line.join(', ')) + '</div>' +
        '<div class="pgh-acts"><button type="button" class="rpf-find" aria-expanded="' + !!find + '">' + ic('search') + 'Find someone</button>' + (admin ? '<button type="button" class="rpf-add">Add person</button>' : '') + '</div>' });
  }
  // The search button in the hero's corner finds people here, like the previous page did.
  html = html.replace(/data-pgh="search"/g, 'data-rpf-search');
  const click = e => {
    const b = e.target.closest && e.target.closest('button'); if (!b) return;
    if (b.classList.contains('rpf-find') || b.hasAttribute('data-rpf-search')) onFind();
    else if (b.classList.contains('rpf-add')) ui.add();
    else if (b.classList.contains('rpf-toff')) { try { if (window.hubSwitchTab) window.hubSwitchTab('operations'); } catch (x) { /* fine */ } setTimeout(() => window.goTo('timeoff'), 120); }
  };
  return <div className="rpf-herobox" onClick={click} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Details({ x }) {
  const bits = [];
  if (x.emergencyName || x.emergencyPhone || x.emergencyEmail) bits.push(['Emergency', [x.emergencyName + (x.emergencyRel ? ' (' + x.emergencyRel + ')' : ''), x.emergencyPhone, x.emergencyEmail].filter(Boolean).join(', ')]);
  if (Array.isArray(x.skills) && x.skills.length) bits.push(['Skills', x.skills.join(', ')]);
  if (x.shirtSize || x.jacketSize) bits.push(['Sizes', [x.shirtSize ? 'Shirt ' + x.shirtSize : '', x.jacketSize ? 'Jacket ' + x.jacketSize : ''].filter(Boolean).join(', ')]);
  if (x.birthday) bits.push(['Birthday', x.birthday]);
  if (x.hireDate) bits.push(['Hired', x.hireDate]);
  let uni = '';
  try { uni = window.hqUniformProfileLine ? window.hqUniformProfileLine(x) || '' : ''; } catch (e) { uni = ''; }
  return (
    <div className="rpf-det">
      <dl className="rpf-kv">
        {bits.map(b => <React.Fragment key={b[0]}><dt>{b[0]}</dt><dd>{b[1]}</dd></React.Fragment>)}
        <dt>Notes</dt><dd>{x.notes || (x.fromLogin ? 'No profile details yet. A manager can add phone, hire date and emergency contact with Edit.' : 'No profile notes yet.')}</dd>
      </dl>
      {uni && <div className="rpf-uni" dangerouslySetInnerHTML={{ __html: uni }} />}
    </div>
  );
}

function Person({ x, open, onToggle, admin, mgr, phone }) {
  const t = T(), uid = t ? t.uidOf(x) : '', st = admin && t ? t.statusOf(uid) : null, tag = t ? t.tagOf(x) : ['Team', 'plain'];
  const mine = isMine(x), canEdit = mgr || mine;
  const [copied, setCopied] = useState(false);
  const copy = e => {
    e.stopPropagation();
    try { if (navigator.clipboard) navigator.clipboard.writeText(x.email).catch(() => {}); } catch (err) { /* nothing to copy with */ }
    setCopied(true); setTimeout(() => setCopied(false), 1600);
  };
  const sub = [x.role || 'Team member', x.truck].filter(Boolean).join(', ');
  return (
    <m.li className={'rpf-row' + (open ? ' is-open' : '') + (x.inactive ? ' is-inactive' : '')} layout="position" transition={SPRING}
      initial={false} exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }} data-rpf-row={x.id}>
      <div className="rpf-top">
        <button type="button" className="rpf-main" onClick={onToggle} aria-expanded={open}>
          <Face x={x} tone={tag[1]} dot={st && st.key !== 'none' ? st.key : ''} />
          <span className="rpf-who"><b>{x.name || 'Unnamed'}{mine && <em> You</em>}</b><small>{sub}</small></span>
        </button>
        {!phone && <span className="rpf-mail">{x.email ? <><span className="rpf-mail-t" title={x.email}>{x.email}</span><button type="button" className="rpf-copy" onClick={copy} aria-label={'Copy ' + x.email}>
          <AnimatePresence mode="wait" initial={false}><m.span key={copied ? 'y' : 'n'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>{copied ? 'Copied' : 'Copy'}</m.span></AnimatePresence>
        </button></> : <span className="rpf-muted">No email</span>}</span>}
        {x.phone ? <a className="rpf-phone" href={'tel:' + String(x.phone).replace(/[^0-9+]/g, '')} aria-label={'Call ' + x.name}>{phone ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg> : x.phone}</a> : !phone && <span className="rpf-phone rpf-muted">No phone</span>}
        <span className={'rpf-tag is-' + tag[1]}>{tag[0]}</span>
        {admin && !phone && <span className={'rpf-sign is-' + (st ? st.key : 'none')}>{!st || st.key === 'none' ? 'No login' : st.label}{st && st.sub ? <small> {st.sub}</small> : null}</span>}
        <span className="rpf-acts">
          <button type="button" className="rpf-ib" aria-label={'Send ' + (x.name || 'them') + ' a shout out'} title="Send a shout out" onClick={() => window.hhShoutOpen && window.hhShoutOpen(x.name || '')}><Icon name="star" size={18} /></button>
          {canEdit && <button type="button" className="rpf-ib" aria-label={mine && !mgr ? 'Edit my profile' : 'Edit ' + (x.name || '')} onClick={() => (mine && !mgr ? window.empProfileEditMine() : ui.edit(x.id))}><Icon name="edit" size={18} /></button>}
        </span>
      </div>
      <Reveal open={open}><Details x={x} /></Reveal>
    </m.li>
  );
}

export function ProfilesPage({ open }) {
  useTick(EVENTS);
  const { isAdmin: admin, isManager: mgr } = useAuth();
  const phone = usePhone();
  const desk = useDesk();
  const [view, setView] = useState(readView);
  const [who, setWho] = useState('');
  const month = useMonthPoints(open && view === 'cards');
  const [q, setQ] = useState('');
  const [f, setF] = useState('all');
  const [role, setRole] = useState('');
  const [openId, setOpenId] = useState('');
  const [find, setFind] = useState(false);
  const search = useRef(null);

  // Search from elsewhere (the app's search box) puts a name in the old search field and asks for a redraw.
  const legacyQ = document.getElementById('emp-profile-search');
  useEffect(() => {
    if (legacyQ && legacyQ.value) { setQ(legacyQ.value); setFind(true); setF('all'); setRole(''); legacyQ.value = ''; }
  });

  const p = P(), t = T();
  if (!p || !t) return null;
  const everyone = p.rows(), all = everyone.filter(x => !x.inactive), sync = p.sync();
  const qq = q.trim().toLowerCase();
  const list = everyone.filter(x => matches(x, qq) && (!admin || t.passes(x, f)) && (!role || t.tagOf(x)[0] === role));

  // Cards: this month's points first, then names; people whose access is off go last.
  const ptsOf = x => { const u = t.uidOf(x); return (month && u && month[String(u).toLowerCase()]) || null; };
  const cards = view === 'cards';
  const deck = cards ? list.slice().sort((a, b) => (!!a.inactive - !!b.inactive) || ((ptsOf(b) || { total: 0 }).total - (ptsOf(a) || { total: 0 }).total) || String(a.name || '').localeCompare(String(b.name || ''))) : [];
  const at = Math.max(0, deck.findIndex(x => x.id === who));
  const pickView = v => { setView(v); try { localStorage.setItem(VIEW, v); } catch (e) { /* this visit only */ } };
  const panel = x => {
    const uid = t.uidOf(x), st = admin ? t.statusOf(uid) : null, mine = isMine(x);
    return <>
      <Reach x={x} mine={mine} canEdit={mgr || mine} onEdit={() => (mine && !mgr ? window.empProfileEditMine() : ui.edit(x.id))} />
      {st && <p className={'rpf-sign is-' + st.key}>{st.key === 'none' ? 'No login' : st.label}{st.sub ? <small> {st.sub}</small> : null}</p>}
      <Details x={x} />
    </>;
  };

  const n = {}; all.forEach(x => { const tg = t.tagOf(x)[0]; n[tg] = (n[tg] || 0) + 1; });
  const tags = t.ORDER.filter(r => n[r]);
  const fopts = admin ? FILTERS.map(o => ({ id: o[0], label: o[1], n: o[0] === 'all' ? 0 : everyone.filter(x => t.passes(x, o[0])).length }))
    .filter(o => o.id === 'all' || o.n > 0 || o.id === f) : null;
  const ropts = !admin && tags.length > 1 ? [{ id: '', label: 'All' }].concat(tags.map(r => ({ id: r, label: r }))) : null;
  const loading = !everyone.length ? sync.kind === 'loading' : cards && !month;

  const toggleFind = () => { setFind(v => { const nv = !v; if (!nv) setQ(''); else setTimeout(() => search.current && search.current.focus(), 60); return nv; }); };
  const showSearch = !phone || find || q;

  return (
    <div className={'rh rpf' + (admin ? '' : ' is-staff') + (cards ? ' is-cards' : '')}>
      {phone && <Hero all={all} admin={admin} onFind={toggleFind} find={find} />}
      <h1 className="rpf-h1">Team Directory</h1>
      <div className="rpf-top-bar">
        <AnimatePresence initial={false}>
          {showSearch && (
            <m.label key="s" className="rpf-search" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={SPRING}>
              <Icon name="search" size={16} />
              <input ref={search} type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search people" aria-label="Search people" />
            </m.label>
          )}
        </AnimatePresence>
        <HaloToggleGroup id="rpf-v" label="Show as" value={view} onChange={pickView} options={VIEWS} />
        <span className="rpf-gap" />
        <Button kind="ghost" icon="user" onClick={() => window.empProfileEditMine()}>My profile</Button>
        {admin && !phone && <Button icon="plus" onClick={() => ui.add()}>Add person</Button>}
      </div>
      {fopts && fopts.length > 1 && <div className="rpf-filter"><HaloToggleGroup id="rpf-f" label="Filter people" value={f} onChange={setF} options={fopts} /></div>}
      {ropts && <div className="rpf-filter"><HaloToggleGroup id="rpf-r" label="Filter people" value={role} onChange={setRole} options={ropts} /></div>}
      {!cards && !!all.length && (
        <p className="rpf-sum" data-rpf-sum>
          <span className="rpf-sum-c"><b>{all.length}</b> {all.length === 1 ? 'person' : 'people'}</span>
          {tags.map(r => <span key={r} className="rpf-lg"><i className={'pc-d ' + DOT[r]} />{n[r]} {legendWord(r, n[r])}</span>)}
        </p>
      )}
      {loading ? <p className="rpf-wait">Loading the team…</p>
        : !everyone.length ? (
          <div className="rpf-empty"><b>No one here yet</b><p>{admin ? 'Add each person with Add person and they show up here.' : 'People show up here once an admin adds them.'}</p>
            {admin && <Button icon="plus" onClick={() => ui.add()}>Add person</Button>}</div>
        ) : !list.length ? (
          <div className="rpf-empty" role="status"><b>No one matches</b><p>Try another name, or clear the search.</p></div>
        ) : cards ? (
          <Deck list={deck} at={at} onPick={setWho} points={ptsOf} desk={desk} phone={phone} panel={panel}
            face={x => { const st = admin ? t.statusOf(t.uidOf(x)) : null; return <Face x={x} tone={t.tagOf(x)[1]} dot={st && st.key !== 'none' ? st.key : ''} />; }} />
        ) : (
          <ul className="rpf-list">
            <AnimatePresence initial={false}>
              {list.map(x => <Person key={x.id} x={x} open={openId === x.id} onToggle={() => setOpenId(o => (o === x.id ? '' : x.id))} admin={admin} mgr={mgr} phone={phone} />)}
            </AnimatePresence>
          </ul>
        )}
      {sync.kind === 'error' && <p className="rpf-stale"><Icon name="info" size={14} />{sync.text}. Showing what this device had.</p>}
    </div>
  );
}
