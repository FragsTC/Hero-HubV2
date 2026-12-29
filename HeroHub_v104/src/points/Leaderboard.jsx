// The Leaderboard in React. It draws inside the legacy screen (#leaderboard > .tool-body, in #hq-lb-root), so goTo,
// the menu, the top bar, the phone's Log a win button and the TV's links behave as before.
//
// Laptop, left to right; phone, top to bottom:
//   header: period (Weekly / Monthly / All time), when it ends, Log a win (managers);
//   Your standing: where you are, your points, rank and all-time rank, where your points came from, who is next;
//   Top three: the podium, gold for first;
//   Everyone: the ranking (Overall / 5★ / Upsells / Asked for), with places moved since last period;
//   Tech of the Month, Recent wins (with cheers), and Manage entries for managers.
// Saving stays in the legacy files (Log a win, Remove, Tech of the Month); each tells this page to read again.
import { PageHero } from '../chrome/PageHero.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { useResource } from '../home/data/resource.js';
import { Button, Icon, Pills, Reveal, SPRING, Stale, Ticker } from '../home/ui/index.jsx';
import {
  CATS, PERIODS, WAYS, WHEN, WIN_KIND, agoShort, board, dayLabel, entryLabel, findMe, kind, lastMonthKey, ledger, leftText,
  monthName, moveOf, n, partsOf, prevRanks, pts, rank, ranked, standing, techOfMonth, val
} from './data.js';
import { Av, CROWN, Empty, Move, Placeholder, PointsLink, Section, stagger } from './parts.jsx';

const PERIOD_KEY = 'hq-lb-period';
function firstPeriod() { try { const p = localStorage.getItem(PERIOD_KEY); return PERIODS.some(x => x.id === p) ? p : 'week'; } catch (e) { return 'week'; } }
const logWin = () => { if (typeof window.lbAddEntry === 'function') window.lbAddEntry(); };

// ---------- header ----------
function useClock(ms) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
function Top({ period, setPeriod, end, mgr }) {
  const now = useClock(30000);
  return (
    <>
    <PageHero icon="trophy" title="Leaderboard" sub={end ? leftText(period, end, now) : ''} className="rp-hero" />
    <header className="rp-top">
      <div className="rp-top-t">
        <small data-rp-left>{end ? leftText(period, end, now) : '\u00a0'}</small>
        <h1>Leaderboard</h1>
      </div>
      <div className="rp-top-acts">
        <Pills id="rp-period" label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        {mgr && <span className="rp-log"><Button icon="plus" onClick={logWin}>Log a win</Button></span>}
      </div>
    </header>
    </>
  );
}

// ---------- your standing ----------
function You({ rows, over, i, allRank, period }) {
  const me = i >= 0 ? rows[i] : null;
  const s = standing(rows, 'overall', i, period);
  const k = findMeIn(over, me), up = k > 0 ? over[k - 1] : null;
  const parts = partsOf(me);
  return (
    <Section className="rp-you" title="Your standing" icon="star" end={<PointsLink />}>
      <div className="rp-you-main">
        <span className={'rp-rank' + (i >= 0 && i < 3 ? ' is-pod' : '')} aria-hidden="true">{i >= 0 ? '#' + (i + 1) : '–'}</span>
        <div className="rp-you-t"><b data-rp-head>{s.head}</b><small>{s.sub}</small></div>
      </div>
      <dl className="rp-ledger">
        <div><dt>Your points</dt><dd><Ticker value={me ? me.t : 0} /></dd></div>
        <div><dt>Rank</dt><dd>{me ? '#' + (i + 1) : '—'}</dd></div>
        <div><dt>All-time rank</dt><dd>{allRank > 0 ? '#' + allRank : '—'}</dd></div>
      </dl>
      {me ? (
        <div className="rp-from">
          <span className="rp-lbl">Where your {pts(me.t)} came from</span>
          <ul className="rp-parts">
            {parts.map(p => <li key={p.key}><i style={{ background: p.color }} aria-hidden="true" /><span>{p.name}</span><b>{n(p.v)}</b></li>)}
          </ul>
          {up && (
            <div className="rp-chase">
              <Av name={up.name} /><span><b>Next up: {up.name}</b><small>{pts(up.t - me.t + 1)} to pass them for #{k}</small></span>
            </div>
          )}
        </div>
      ) : <p className="rp-note">{WAYS}</p>}
    </Section>
  );
}
// Managers log wins but don't earn points: with nothing of their own, the card shows how the team is doing.
function TeamCard({ rows, period }) {
  const total = rows.reduce((a, r) => a + r.t, 0), one = rows[0], two = rows[1], gap = one && two ? one.t - two.t : 0;
  return (
    <Section className="rp-you" title="The team" icon="star" end={<PointsLink />}>
      <div className="rp-you-main">
        <div className="rp-you-t"><b data-rp-head>{!one ? 'No points ' + (period === 'all' ? 'yet' : WHEN[period]) : gap || !two ? one.name + ' is in first' : one.name + ' and ' + two.name + ' are tied for first'}</b>
          {one && two && gap > 0 && <small>{pts(gap)} ahead of {two.name}</small>}</div>
      </div>
      <dl className="rp-ledger">
        <div><dt>Team points</dt><dd><Ticker value={total} /></dd></div>
        <div><dt>On the board</dt><dd>{rows.length}</dd></div>
        <div><dt>Top score</dt><dd>{one ? n(one.t) : '—'}</dd></div>
      </dl>
      <p className="rp-note">{WAYS}</p>
    </Section>
  );
}
function findMeIn(list, me) { return me ? list.findIndex(r => r.key === me.key) : -1; }

// ---------- podium ----------
const PLACES = [[1, 'p2', '2nd'], [0, 'p1', '1st'], [2, 'p3', '3rd']];
function Podium({ rows, c, prev, period, meKey }) {
  return (
    <Section className="rp-pod" title="Top three" icon="trophy" label={'Top three ' + WHEN[period]}>
      {!rows.length && <p className="rp-note">Nobody’s on the board yet. The first approved upsell or logged win takes the top spot.</p>}
      <ol className="rp-stand" aria-label={rows.length ? 'Top three' : 'Top three: no one yet'}>
        {PLACES.map(([k, cls, ord], j) => {
          const p = rows[k];
          return (
            <li key={cls} className={'rp-place ' + cls + (p ? '' : ' is-open') + (p && p.key === meKey ? ' is-me' : '')} data-rp-place={k + 1}>
              <div className="rp-who">
                {p ? <>
                  {k === 0 && <span className="rp-crown">{CROWN}</span>}
                  <Av name={p.name} big />
                  <b title={p.name}>{p.name}</b>
                  <small><strong>{n(val(p, c))}</strong> pts <Move mv={moveOf(p, k, prev)} period={period} /></small>
                </> : <small>Open spot</small>}
              </div>
              <m.div className="rp-block" initial={{ scaleY: 0.2, opacity: 0 }} animate={{ scaleY: 1, opacity: 1 }} transition={{ ...SPRING, delay: [0.08, 0, 0.16][j] }}>
                <span>{ord}</span>
              </m.div>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

// ---------- everyone ----------
function Everyone({ rows, c, setC, i, prev, period, mgr }) {
  return (
    <Section className="rp-all" title="Everyone" icon="users" end={<Pills id="rp-cat" label="Rank by" options={CATS} value={c} onChange={setC} />}>
      <p className="rp-note">{rows.length ? rows.length + ' on the board ' + WHEN[period] : 'Nobody yet'}</p>
      {rows.length ? (
        <ol className="rp-list">
          <AnimatePresence initial={false}>
            {rows.map((p, k) => (
              <m.li key={p.key} layout="position" transition={SPRING} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className={'rp-row' + (k === i ? ' is-me' : '') + (k === 0 ? ' is-first' : '')} data-rp-row={p.key}>
                <span className="rp-rk">{k + 1}</span>
                <Av name={p.name} />
                <span className="rp-nm"><b>{p.name}</b>{k === i && <em className="rp-you-tag">You</em>}</span>
                <span className="rp-pt"><b>{n(val(p, c))}</b> {val(p, c) === 1 ? 'point' : 'points'}</span>
                <span className="rp-end">{k === 0 ? <span className="rp-crown is-sm" role="img" aria-label="First place">{CROWN}</span> : <Move mv={moveOf(p, k, prev)} period={period} />}</span>
              </m.li>
            ))}
          </AnimatePresence>
        </ol>
      ) : c !== 'overall' ? <Empty title={'No ' + (CATS.find(x => x.id === c) || {}).label + ' points ' + WHEN[period]} text="Pick Overall to see everyone on the board." />
        : <Empty title={'No points ' + WHEN[period]} text={WAYS} action={mgr ? { label: 'Log a win', run: logWin } : null} />}
    </Section>
  );
}

// ---------- Tech of the Month ----------
function TechOfMonth({ mgr }) {
  const st = useResource(techOfMonth);
  const cur = st.data && st.data[0];
  if (!cur && !mgr) return null;
  const last = lastMonthKey(), name = () => { if (typeof window.hqTechOfMonth === 'function') window.hqTechOfMonth(); };
  return (
    <Section className="rp-tom" title="Tech of the Month" icon="medal">
      {cur ? (
        <div className="rp-tom-in" data-rp-tom={cur.month}>
          <span className="rp-tom-medal" aria-hidden="true"><Icon name="medal" size={26} /></span>
          <div className="rp-tom-t"><small>{monthName(cur.month)}</small><b>{cur.to}</b>{cur.reason && <p>{cur.reason}</p>}</div>
        </div>
      ) : st.data ? <Empty title="No one named yet" text="Name last month’s Tech of the Month. The whole team gets a notification." /> : <Placeholder rows={2} />}
      {mgr && <div className="rp-acts"><Button kind={cur ? 'ghost' : 'primary'} onClick={name}>{cur && cur.month === last ? 'Change' : 'Name ' + monthName(last).split(' ')[0] + '’s'}</Button></div>}
      <Stale state={st} />
    </Section>
  );
}

// ---------- recent wins (cheers from js/shop-tv.js) ----------
function Cheer({ t, owner }) {
  // hqCheers paints its own buttons in place (count, pressed); React only puts them here.
  const html = window.hqCheers ? window.hqCheers.button(t, owner) : '';
  return html ? <span className="rp-cheer" dangerouslySetInnerHTML={{ __html: html }} /> : null;
}
function RecentWins({ entries, names, from, me }) {
  const C = window.hqCheers;
  if (!C) return null;
  const list = entries.filter(e => e && e.staff_id && WIN_KIND[e.category] && C.target(e) && (!from || (e.ts || 0) >= from))
    .sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 8);
  if (!list.length) return null;
  return (
    <Section className="rp-wins" title="Recent wins" icon="mood-smile" end={<span className="rp-note">Tap the heart to cheer</span>}>
      <ul className="rp-wlist">
        {list.map(e => {
          const t = C.target(e), who = names[e.staff_id] || e.employee || 'A teammate', mine = e.staff_id === me;
          const what = (e.source === 'upsell' || e.category === 'upsells') ? 'Approved upsell' : kind(WIN_KIND[e.category])[1];
          return (
            <li key={t} data-rp-win={t}>
              <Av name={who} />
              <span className="rp-w-t"><b>{mine ? 'You' : who}</b><small>{what}, {agoShort(e.ts || 0)}</small>
                <small className="rp-w-who" data-hq-cheer-who={t} dangerouslySetInnerHTML={{ __html: escapeHtml(C.who(t)) }} /></span>
              {!mine && <Cheer t={t} owner={e.staff_id} />}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
function escapeHtml(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------- manage entries (managers) ----------
function Manage({ entries, names }) {
  const [open, setOpen] = useState(false);
  const recent = entries.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 30);
  const remove = (e, label) => { if (typeof window.lbDeleteEntry === 'function') window.lbDeleteEntry(e.id || '', label); };
  return (
    <Section className="rp-manage" title="Manage entries" icon="history" end={<button type="button" className="rh-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show ' + recent.length + ' recent'}<span className={'rp-caret' + (open ? ' is-open' : '')}><Icon name="chevron-down" size={16} /></span></button>}>
      <Reveal open={open}>
        {recent.length ? (
          <ul className="rp-mlist">
            {recent.map(e => {
              const who = (e.staff_id && names[e.staff_id]) || e.employee || 'Unknown', day = dayLabel(e.date), what = entryLabel(e);
              const label = who + ' - ' + what + ' - ' + day;
              return (
                <li key={e.id || label} data-rp-entry={e.id}>
                  <span className="rp-m-t"><b>{who}</b><small>{what}, {day}{e.note ? ', ' + e.note : ''}</small></span>
                  <button type="button" className="rh-icon-btn is-round is-danger" aria-label={'Remove ' + label} title="Remove" onClick={() => remove(e, label)}><Icon name="trash" size={18} /></button>
                </li>
              );
            })}
          </ul>
        ) : <p className="rp-note">No entries for this period.</p>}
      </Reveal>
    </Section>
  );
}

// ---------- page ----------
export function Leaderboard() {
  const { user, isManager: mgr } = useAuth();
  const [period, setPeriodState] = useState(firstPeriod);
  const [c, setC] = useState('overall');
  const setPeriod = p => { setPeriodState(p); try { localStorage.setItem(PERIOD_KEY, p); } catch (e) { /* this visit only */ } };
  const st = useResource(board(period));
  const led = useResource(ledger);
  const d = st.data && st.data.period === period ? st.data : null;

  const view = useMemo(() => {
    if (!d) return null;
    const rows = ranked(d.rows, c), over = rank(d.rows, 'overall');
    return { rows, over, i: findMe(rows, user), iOver: findMe(over, user), prev: prevRanks(d.prev, c), allRank: findMe(rank(d.all, 'overall'), user) + 1 };
  }, [d, c, user]);
  const meKey = view && view.iOver >= 0 ? view.over[view.iOver].key : '';
  const entries = (led.data && led.data.entries) || [], names = (led.data && led.data.names) || {};
  const from = d && period !== 'all' ? d.start : 0;

  return (
    <div className={'rh rp' + (mgr ? ' is-mgr' : ' is-me')} data-rp-page="leaderboard">
      <Top period={period} setPeriod={setPeriod} end={d && d.end} mgr={mgr} />
      {!view ? (
        st.error ? <Section className="rp-all" title="Leaderboard"><Empty title="Couldn’t load the leaderboard" text="Check your signal, then try again." action={{ label: 'Try again', run: () => st.reload() }} /></Section>
          : <div className="rp-grid"><Section className="rp-you" title="Your standing" icon="star"><Placeholder /></Section><Section className="rp-all" title="Everyone" icon="users"><Placeholder rows={5} /></Section></div>
      ) : (
        <m.div className="rp-grid" variants={stagger} initial="hidden" animate="show" key={period}>
          {mgr && view.iOver < 0 ? <TeamCard rows={view.over} period={period} /> : <You rows={view.over} over={view.over} i={view.iOver} allRank={view.allRank} period={period} />}
          <Podium rows={view.rows} c={c} prev={view.prev} period={period} meKey={meKey} />
          {/* Two columns on a laptop; on phones these wrappers step aside (display: contents) and the cards stack in order. */}
          <div className="rp-main">
            <Everyone rows={view.rows} c={c} setC={setC} i={view.i} prev={view.prev} period={period} mgr={mgr} />
            {mgr && <Manage entries={period === 'all' ? entries : entries.filter(e => (e.ts || 0) >= from)} names={names} />}
          </div>
          <div className="rp-side">
            <TechOfMonth mgr={mgr} />
            <RecentWins entries={entries} names={names} from={from} me={(user && user.uid) || ''} />
          </div>
        </m.div>
      )}
      <Stale state={st} />
    </div>
  );
}
