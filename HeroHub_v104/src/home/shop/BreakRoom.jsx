// The Break Room: a lounge around the leaderboard. Trophies carry the top three and the big screen everyone, with the
// Leaderboard page's points and periods. Team notes hang on the left, approved days off on the right.
import React, { useState } from 'react';
import { go, snack } from '../data/legacy.js';
import { fromYmd, ymd } from '../util.js';
import { leftText, n, partsOf, pts } from '../../points/data.js';
import { act } from '../../announcements/store.js';
import { shortDate } from '../../announcements/model.js';
import { OVER } from './images.js';
import { first, listNames, ordinal, paged, plural } from './model.js';
import { Chev, Over, Pager, Paper, box } from './parts.jsx';

const POD = [[1, 248, 272, 'is-2'], [0, 343, 226, 'is-1'], [2, 438, 306, 'is-3']];
const COLS = ['Upsells', '5-star', 'Asked for', 'Other', 'Points'];
const PERIODS = [['week', 'Week'], ['month', 'Month'], ['all', 'All time']];
const NOTE = { x: 40, y: 127, w: 144, h: 158, gap: 14 };

// The heart is js/shop-tv.js's own button: it saves the cheer and keeps every copy of the count in step.
function Cheer({ w }) {
  const html = window.hqCheers ? window.hqCheers.button(w.t, w.owner) : '';
  return html ? <span className="sf-cheer" dangerouslySetInnerHTML={{ __html: html }} /> : null;
}

export function BreakRoom({ b, n: notes, user, mgr }) {
  const [who, setWho] = useState(''), [by, setBy] = useState(4), [page, setPage] = useState(0), [open, setOpen] = useState(null);
  const one = b.list.find(p => p.key === who) || null, v = paged(notes.list, 2, page);
  const rows = by === 4 ? b.list : b.list.slice().sort((p, q) => q.cats[by] - p.cats[by] || q.t - p.t);
  const flat = by !== 4 || !b.list.some(p => p.move) ? ' is-flat' : '';
  const note = open && open.note ? notes.list.find(x => x.id === open.note) : null, day = open && open.day && notes.days ? notes.days.find(d => d.date === open.day) : null;
  const read = x => { setOpen({ note: x.id }); Promise.resolve(act.seen(x.id)).catch(() => {}); };
  return (
    <>
      {POD.map(([k, x, y, c]) => {
        const p = b.list[k];
        return p ? <button key={k} type="button" className={'sf-pod ' + c} style={box(x, y, 90, 469 - y)} onClick={() => setWho(p.key)} aria-label={ordinal(k + 1) + ' place, ' + p.name + ', ' + pts(p.t)} data-sf-pod={k + 1}>
          <i>{ordinal(k + 1)}</i><b>{p.short}</b><strong>{n(p.t)}</strong><small>{p.t === 1 ? 'point' : 'points'}</small></button>
          : <div key={k} className={'sf-pod ' + c} style={box(x, y, 90, 469 - y)} data-sf-pod={k + 1}><i>{ordinal(k + 1)}</i>{b.ready && <small>Open spot</small>}</div>;
      })}

      <div className="sf-lb-h" style={box(557, 78, 478, 44)}>
        {one ? <button type="button" className="sf-back" onClick={() => setWho('')} data-sf-all><Chev back />Everyone</button> : <h3>Leaderboard</h3>}
        <span role="group" aria-label="Period">{PERIODS.map(([k, t]) => <button key={k} type="button" className="sf-tab" aria-pressed={b.period === k} onClick={() => b.setPeriod(k)} data-sf-period={k}>{t}</button>)}</span>
      </div>
      {one ? <Person p={one} b={b} me={user && user.uid} /> : (
        <>
          <div className={'sf-lb-g sf-lb-c' + flat} style={box(557, 124, 478, 26)}>
            <span>{b.ready ? (b.period === 'all' ? 'Since the start' : leftText(b.period, b.end).replace(/^\w+ e/, 'E').replace(/ \d\dh \d\dm$/, '').replace(/Ends in 0d$/, 'Ends today').replace(/(\d+)d$/, (m, d) => plural(+d, 'day'))) : ''}</span>
            {COLS.map((t, k) => <button key={t} type="button" aria-pressed={by === k} aria-label={'Rank by ' + (k === 4 ? 'total points' : t.toLowerCase())} onClick={() => setBy(k)} data-sf-by={k}>{t}</button>)}
          </div>
          <div className="sf-lb" style={box(557, 151, 478, 265)} tabIndex={0} role="region" aria-label="Everyone on the leaderboard" data-sf-board={b.list.length}>
            {rows.map((p, i) => (
              <button key={p.key} type="button" className={'sf-lb-g sf-lb-r' + flat + (by === 4 && !i ? ' is-top' : '')} onClick={() => setWho(p.key)} data-sf-who={p.key}
                aria-label={p.name + ', ' + ordinal(p.place) + ', ' + pts(p.t) + (p.move ? ', ' + (p.move > 0 ? 'up ' : 'down ') + Math.abs(p.move) : '') + '. See how'}>
                <span>{i + 1}</span><em className={p.move > 0 ? 'is-up' : ''}>{by === 4 && p.move ? (p.move > 0 ? '▲ ' : '▼ ') + Math.abs(p.move) : ''}</em><b>{p.short}</b>
                {p.cats.map((c, k) => <span key={k} className={(by === k ? 'is-by' : '') + (c ? '' : ' is-0')}>{n(c)}</span>)}
              </button>
            ))}
            {b.ready && !rows.length && <p className="sf-none"><b>No points {b.period === 'all' ? 'yet' : 'this ' + b.period + ' yet'}</b>Approved upsells, five-star reviews and customers asking for someone by name put people up here.</p>}
            {b.error && !b.ready && <p className="sf-none"><b>Couldn’t load the points</b>Check your signal. Home tries again on its own.</p>}
          </div>
          <div className="sf-last" style={box(557, 416, 478, 51)}>
            {b.wins[0] ? <><span><b>{b.wins[0].who}</b>{b.wins[0].what}, {b.wins[0].ago}</span><Cheer w={b.wins[0]} /></> : <span>{b.ready ? 'The latest win shows here.' : ''}</span>}
          </div>
        </>
      )}

      <div className="sf-tom" style={box(566, 493, 148, 77)} data-sf-tom><span>Tech of the Month</span>{b.tom.name ? <><b>{b.tom.name}</b><span>{b.tom.month}</span></> : b.tom.ready ? <span>Not picked yet</span> : null}</div>

      <div className="sf-wall-h" style={box(27, 74, 170, 40)}><h3>Team notes</h3><Pager page={v.page} pages={v.pages} set={setPage} back="Newer notes" next="Older notes" /></div>
      {v.items.map((x, i) => {
        const y = NOTE.y + i * (NOTE.h + NOTE.gap);
        return (
          <React.Fragment key={x.id}>
            <Over src={OVER.notes} at={[NOTE.x - 6, y - 6, NOTE.w + 12, NOTE.h + 12.5]} />
            <button type="button" className="sf-note" style={box(NOTE.x, y, NOTE.w, NOTE.h)} aria-label={'Read: ' + x.title + (x.state ? '. ' + x.state : '')} onClick={() => read(x)} data-sf-note={x.id}>
              <b>{x.title}</b><span>{[x.by, shortDate(x.a.ts)].filter(Boolean).join(', ')}{x.state && <strong className={'is-' + x.tone}>{x.state}</strong>}</span></button>
          </React.Fragment>
        );
      })}
      {notes.ann.loaded && !notes.list.length && <p className="sf-wall-none" style={box(27, 124, 170, 90)}>No notes up right now.</p>}

      <div className="sf-wall-h" style={box(1083, 74, 170, 40)}><h3>Days off</h3><Pager page={notes.week} pages={9} set={notes.setWeek} back="Week before" next="Next week" /></div>
      <div className="sf-days" style={box(1087.5, 115, 161, 352)}>
        {(notes.days || []).map(d => {
          const now = d.date === ymd(), busy = d.who.length > 0 || d.hol, dt = fromYmd(d.date);
          return <button key={d.date} type="button" disabled={!busy} className={(now ? 'is-now' : '') + (d.hol ? ' is-hol' : '') + (busy ? ' is-busy' : '')} onClick={() => setOpen({ day: d.date })} data-sf-day={d.date}
            aria-label={dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + ', ' + (d.hol || '') + (d.who.length ? ' ' + listNames(d.who) + ' off' : d.hol ? '' : 'nobody off')}>
            <span>{(now ? 'Today' : dt.toLocaleDateString('en-US', { weekday: 'short' })) + ', ' + dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
            <b>{d.hol || (d.short.length > 2 ? d.short[0] + ' +' + (d.short.length - 1) : d.short.join(', ')) || 'Nobody off'}</b></button>;
        })}
        {!notes.days && notes.error && <p className="sf-wall-none">Couldn’t load the days off.</p>}
      </div>

      {note && <NotePaper x={note} admin={notes.ann.admin} onClose={() => setOpen(null)} />}
      {day && <Paper title={fromYmd(day.date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} sub={day.hol || plural(day.who.length, 'person', 'people') + ' off'} onClose={() => setOpen(null)}
        actions={<button type="button" className="sf-btn" onClick={() => go('timeoff')}>Open Time Off</button>}>
        {day.who.length > 0 && <ul className="sf-names">{day.who.map(w => <li key={w}>{w}</li>)}</ul>}</Paper>}
    </>
  );
}

function Person({ p, b, me }) {
  const up = b.list[p.place - 2], dn = b.list[p.place], mine = b.wins.filter(w => w.owner === p.id && (b.period === 'all' || w.ts >= b.start)).slice(0, 3);
  const chase = up ? (up.t === p.t ? 'Tied with ' + up.short : pts(up.t - p.t + 1) + ' to pass ' + up.short) : dn ? (dn.t === p.t ? 'Tied with ' + dn.short : pts(p.t - dn.t) + ' ahead of ' + dn.short) : 'Nobody else on the board yet';
  // The rows always add up to the total beside the name; anything the total has beyond them is shown as Other.
  const parts = partsOf(p), rest = p.t - parts.reduce((a, k) => a + k.v, 0);
  if (rest > 0) parts.push({ key: 'rest', name: 'Other', v: rest });
  return (
    <div className="sf-one" style={box(557, 124, 478, 343)} tabIndex={0} role="region" aria-label={p.name} data-sf-one={p.key}>
      <div className="sf-one-h"><span><h4>{p.name}</h4><small>{chase}</small></span><span><b className={p.place === 1 ? 'is-top' : ''}>{n(p.t)}</b><small>{p.t === 1 ? 'point' : 'points'}, {ordinal(p.place)}</small></span></div>
      <div className="sf-one-b">
        <div><h5>{p.id === me ? 'How you earned it' : 'How ' + first(p.name) + ' earned it'}</h5><dl>{parts.map(k => <div key={k.key}><dt>{k.name}</dt><dd>{n(k.v)}</dd></div>)}</dl></div>
        <div><h5>Latest wins</h5>{mine.length ? <ul>{mine.map(w => <li key={w.t}><span>{w.what}<small>{w.ago}</small></span><Cheer w={w} /></li>)}</ul> : <p>None logged {b.period === 'all' ? 'yet' : 'this ' + b.period}.</p>}</div>
      </div>
    </div>
  );
}

function NotePaper({ x, admin, onClose }) {
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), a = x.a;
  const run = async (fn, ok, bad) => { if (busy) return; setBusy(true); try { await fn(); ok(); } catch (e) { snack(bad, { kind: 'error' }); } finally { setBusy(false); } };
  const say = !a.requireAck ? '' : x.mine ? (x.by || 'Your manager') + ' needs to know you read this.' : admin ? (!x.left.length ? 'Everyone confirmed they read it.' : sent ? 'Reminder sent to ' + listNames(x.left) + '.' : 'Not confirmed yet: ' + listNames(x.left) + '.') : 'You confirmed you read this.';
  return (
    <Paper title={x.title} sub={[a.author || a.createdBy, shortDate(a.ts)].filter(Boolean).join(', ')} onClose={onClose} note={say} tone={x.mine ? 'bad' : x.left.length && admin && !sent ? 'warn' : 'ok'}
      actions={<>
        {x.mine && <button type="button" className="sf-btn" disabled={busy} onClick={() => run(() => act.ack(x.id), () => {}, 'Couldn’t confirm. Check your signal.')} data-sf-ack>I read it</button>}
        {admin && x.left.length > 0 && !sent && <button type="button" className="sf-btn" disabled={busy} onClick={() => run(() => act.nudge(x.id), () => setSent(true), 'Couldn’t send the reminder.')} data-sf-nudge>Remind them</button>}
        <button type="button" className="sf-btn is-quiet" onClick={() => go('announcements', () => window.hqAnn && window.hqAnn.open(x.id))}>Open post</button>
      </>}>
      <p className="sf-pre">{String(a.body || '').trim()}</p>
    </Paper>
  );
}
