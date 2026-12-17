// Needs you: everything waiting on the person looking at it, as a timeline built to be cleared fast.
//  - Tabs across the top filter by kind (Team, Trucks, Boards), each with its count.
//  - A rail runs down the left. Groups hang off it by urgency (Overdue, Due today, Pending, Coming up), each with its
//    count once; every row is a dot on the rail, one line of title, a small type tag and the one fact that matters.
//  - Tap a row and a drawer opens right under it with the details and the actions (approve time off, open the item).
//    The rows below slide down to make room (a transform), nothing else on the page moves.
// Managers see time off to review, equipment requests, open truck issues and the shared High priority board items;
// a tech sees equipment requests for them and announcements to read.
import React, { useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { reload, useResource } from '../data/resource.js';
import { boardPriority, equipWaiting, timeOffPending } from '../data/loaders.js';
import { approveTimeOff, go, snack, useLegacyCount, useToday } from '../data/legacy.js';
import { Button, Calm, Card, Icon, Loading, Pills, SPRING, Stale } from '../ui/index.jsx';
import { useSize } from '../sizes.jsx';
import { dayPart, daysBetween, dueWord, errText, plural, shortDate, ymd } from '../util.js';

const LIMIT = { s: 4, m: 8, l: 12 };
const GROUPS = [['late', 'Overdue'], ['today', 'Due today'], ['wait', 'Pending'], ['next', 'Coming up']];
const CATS = [['team', 'Team'], ['fleet', 'Trucks'], ['boards', 'Boards']];
function readWho() { try { return localStorage.getItem('hq-prio-who') === 'me' ? 'me' : 'all'; } catch (e) { return 'all'; } }
// "6d late", "Today", "Due Fri": short enough to sit at the end of a one-line row.
function dueShort(due, late, today) {
  if (!due) return '';
  if (late) { const n = Math.max(1, daysBetween(due, today)); return n + 'd late'; }
  const w = dueWord(due);
  return /^(today|tomorrow)$/i.test(w) ? w : 'Due ' + w.replace(/^due\s+/i, '');
}

function Item({ x, open, onToggle }) {
  const [busy, setBusy] = useState(false);
  const run = a => { if (!a.wait) return a.run(); setBusy(true); return Promise.resolve(a.run()).catch(e => snack('That didn\u2019t save. ' + errText(e), { kind: 'error' })).then(() => setBusy(false)); };
  const acts = x.acts || [{ label: x.cta, run: x.open }];
  return (
    <m.li className={'rh-nrow' + (open ? ' is-open' : '') + (x.tone ? ' is-' + x.tone : '')} layout="position" transition={SPRING} data-rh-row={x.id}
      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }}>
      <i className="rh-tl-dot" style={x.dot ? { background: x.dot } : undefined} aria-hidden="true" />
      <div className="rh-nrow-top">
        <button type="button" className="rh-nrow-main" onClick={onToggle} aria-expanded={open}>
          <span className="rh-nrow-text"><b>{x.title}</b></span>
          <span className="rh-tag">{x.kind}</span>
          {x.end && <span className={'rh-nrow-end' + (x.endTone ? ' is-' + x.endTone : '')}>{x.end}</span>}
        </button>
        <button type="button" className="rh-go" onClick={x.open} aria-label={x.cta + ': ' + x.title} title={x.cta}><Icon name="chevron-right" size={18} /></button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <m.div className="rh-drawer" data-rh-drawer initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.18, ease: 'easeOut' }}>
            {x.detail && x.detail.length > 0 && <dl className="rh-facts">{x.detail.map(d => <div key={d[0]}><dt>{d[0]}</dt><dd>{d[1]}</dd></div>)}</dl>}
            <div className="rh-acts">{acts.map((a, i) => <Button key={a.label} kind={i === 0 ? 'primary' : 'ghost'} icon={a.icon} busy={busy} onClick={() => run(a)}>{a.label}</Button>)}</div>
          </m.div>
        )}
      </AnimatePresence>
    </m.li>
  );
}

export function NeedsYou({ area }) {
  const { user, isManager } = useAuth();
  const size = useSize(area);
  const board = useResource(isManager ? boardPriority : null);
  const pto = useResource(isManager ? timeOffPending : null);
  const equip = useResource(equipWaiting);
  const today = useToday();
  const ack = useLegacyCount('ed-ack-needed');
  const [who, setWhoState] = useState(readWho);
  const [cat, setCat] = useState('all');
  const [open, setOpen] = useState(null);
  const [all, setAll] = useState(false);
  const setWho = w => { setWhoState(w); try { localStorage.setItem('hq-prio-who', w); } catch (e) { /* this device only */ } };
  const t = ymd();

  const boardItems = (board.data && board.data.items) || [];
  const mine = boardItems.filter(i => i.who === user.uid);
  const openTimeOff = () => go('timeoff', () => { if (typeof window.showManagerEntry === 'function') window.showManagerEntry(); });
  const list = useMemo(() => {
    const out = [];
    (pto.data || []).forEach(r => out.push({
      id: 'pto-' + r.id, cat: 'team', grp: 'wait', kind: 'Time off', tone: 'warn', title: (r.who || 'Someone') + ' asked for time off',
      end: r.from ? (r.from === r.to ? shortDate(r.from) : shortDate(r.from) + ' \u2013 ' + shortDate(r.to)) : '',
      detail: [r.from ? ['Dates', (r.from === r.to ? shortDate(r.from) : shortDate(r.from) + ' to ' + shortDate(r.to)) + (r.days > 1 ? ', ' + r.days + ' days' : '')] : null, r.kind ? ['Type', r.kind] : null].filter(Boolean),
      cta: 'Review', open: () => openTimeOff(),
      acts: [{ label: 'Approve', icon: 'check', wait: true, run: () => approveTimeOff(r.id).then(ok => (ok ? reload(timeOffPending) : openTimeOff())) }, { label: 'Review', run: () => openTimeOff() }]
    }));
    (equip.data || []).forEach(r => out.push({
      id: 'eq-' + r.id, cat: 'team', grp: r.date && r.date < t ? 'late' : r.date === t ? 'today' : 'wait', kind: 'Equipment', tone: r.date && r.date < t ? 'bad' : 'info', title: 'Equipment' + (r.job ? ' for ' + r.job : ' request'),
      end: r.date ? dueWord(r.date) : '',
      detail: [r.from ? ['From', r.from] : null, isManager && r.who ? ['Packing', r.who] : null, r.date ? ['Needed', shortDate(r.date)] : null,
        r.items.length ? ['Items', r.items.slice(0, 6).join(', ') + (r.items.length > 6 ? ' and ' + (r.items.length - 6) + ' more' : '')] : null].filter(Boolean),
      cta: 'Open request', open: () => go('assets', () => { if (typeof window.assetTab === 'function') window.assetTab('requests'); })
    }));
    if (ack > 0) out.push({ id: 'ack', cat: 'team', grp: 'wait', kind: 'News', tone: 'info', title: plural(ack, 'announcement') + ' to read', end: 'Unread',
      detail: [['What to do', 'Mark each one read when you have.']], cta: 'Open announcements', open: () => go('announcements') });
    if (isManager && today && today.issues) {
      const byTruck = {};
      today.issues.forEach(i => { (byTruck[i.truck] = byTruck[i.truck] || []).push(i.label); });
      Object.keys(byTruck).forEach(k => out.push({
        id: 'truck-' + k, cat: 'fleet', grp: 'late', kind: 'Truck', tone: 'bad', title: k, end: plural(byTruck[k].length, 'issue'), endTone: 'bad',
        detail: [['Open issues', byTruck[k].join(', ')]], cta: 'Open inspections', open: () => go('truckinspect')
      }));
    }
    if (isManager && today && today.weekSum && (today.weekSum.failed + today.weekSum.missed) > 0) {
      const w = today.weekSum;
      out.push({ id: 'insp', cat: 'fleet', grp: 'wait', kind: 'Inspections', tone: 'warn', title: 'Inspections to look at', end: [w.failed ? w.failed + ' with issues' : '', w.missed ? w.missed + ' missed' : ''].filter(Boolean).join(', '),
        detail: [['This week', [w.failed ? plural(w.failed, 'inspection') + ' with issues' : '', w.missed ? w.missed + ' missed' : ''].filter(Boolean).join(', ')]], cta: 'Open inspections', open: () => go('truckinspect') });
    }
    if (isManager && today && today.repair && today.repair.length) {
      out.push({ id: 'repair', cat: 'fleet', grp: 'wait', kind: 'Tools', tone: 'warn', title: 'Tools needing repair', end: String(today.repair.length),
        detail: [['Tools', today.repair.join(', ')]], cta: 'Open tools', open: () => go('assets') });
    }
    (who === 'me' ? mine : boardItems).forEach(i => out.push({
      id: 'bd-' + i.id, cat: 'boards', grp: i.late ? 'late' : i.due === t ? 'today' : 'next', kind: 'Board', dot: i.priColor || 'var(--m-primary)', tone: i.late ? 'bad' : '', title: i.title, board: i.boardName || '',
      end: dueShort(i.due, i.late, t) || i.status || '', endTone: i.late ? 'bad' : '', sortKey: i.due || '9999',
      detail: [i.boardName ? ['Board', i.boardName] : null, i.status ? ['Status', i.status] : null, i.group ? ['Group', i.group] : null, i.whoName ? ['Owner', i.whoName] : null, i.due ? ['Due', shortDate(i.due)] : null].filter(Boolean),
      cta: 'Open item', open: () => go('boards', () => { if (window.hqBoards && window.hqBoards.openItem) window.hqBoards.openItem(i.id); })
    }));
    return out;
  }, [pto.data, equip.data, board.data, today, ack, who, isManager, user.uid, t]);

  const counts = { team: 0, fleet: 0, boards: 0 };
  list.forEach(x => { counts[x.cat]++; });
  const tabs = CATS.filter(c => counts[c[0]] > 0);
  const view = cat !== 'all' && counts[cat] > 0 ? cat : 'all';
  const seen = view === 'all' ? list : list.filter(x => x.cat === view);
  // Grouped by urgency; inside a group the oldest due date comes first.
  const groups = GROUPS.map(g => {
    const rows = seen.filter(x => x.grp === g[0]).sort((a, b) => String(a.sortKey || '').localeCompare(String(b.sortKey || '')));
    const names = Array.from(new Set(rows.filter(x => x.cat === 'boards').map(x => x.board).filter(Boolean)));
    const oneBoard = names.length === 1 && rows.every(x => x.cat === 'boards');
    return { id: g[0], name: g[1], rows, note: oneBoard ? names[0] : '', showBoard: names.length > 1 };
  }).filter(g => g.rows.length);
  let left = all ? Infinity : LIMIT[size] || LIMIT.m;
  const shown = groups.map(g => { const rows = g.rows.slice(0, Math.max(0, left)); left -= rows.length; return Object.assign({}, g, { shown: rows }); }).filter(g => g.shown.length);
  const hidden = seen.length - shown.reduce((a, g) => a + g.shown.length, 0);

  const late = list.filter(x => x.grp === 'late').length;
  const first = equip.data === undefined && (!isManager || (board.data === undefined && pto.data === undefined));
  const bad = [board, pto, equip].filter(s => s.error)[0];
  const showWho = isManager && boardItems.length > 0 && (view === 'all' || view === 'boards');
  return (
    <Card area={area} title="Needs you" icon="bell" count={list.length} action={late > 0 ? <span className="rh-card-sum is-bad">{late} overdue</span> : null}>
      {first ? <Loading rows={4} /> : !list.length ? (
        <Calm sub={isManager ? 'No time off to review, no equipment requests and nothing urgent on the boards.' : 'No requests for you and nothing to read.'}>Nothing needs you {dayPart()}</Calm>
      ) : (
        <>
          {(tabs.length > 1 || showWho) && (
            <div className="rh-filter">
              {tabs.length > 1 && <Pills id="needs-cat" label="Show" value={view} onChange={c => { setCat(c); setAll(false); }}
                options={[{ id: 'all', label: 'All', n: list.length }].concat(tabs.map(c => ({ id: c[0], label: c[1], n: counts[c[0]] })))} />}
              {showWho && <Pills id="needs" label="Whose board items" value={who} onChange={setWho} options={[{ id: 'all', label: 'Everyone' }, { id: 'me', label: 'Mine', n: mine.length }]} />}
            </div>
          )}
          {!seen.length ? <Calm>Nothing here</Calm> : (
            <div className="rh-groups rh-tl">
              {shown.map(g => (
                <m.section key={g.id} layout="position" transition={SPRING} className={'rh-group is-' + g.id} aria-label={g.name}>
                  <h3 className="rh-group-h"><i />{g.name}<span>{g.rows.length}</span>{g.note && <em>{g.note}</em>}</h3>
                  <ul className="rh-list">
                    <AnimatePresence initial={false} mode="popLayout">
                      {g.shown.map(x => <Item key={x.id} x={g.showBoard && x.board ? Object.assign({}, x, { sub: x.board }) : x} open={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)} />)}
                    </AnimatePresence>
                  </ul>
                </m.section>
              ))}
            </div>
          )}
          {(hidden > 0 || all) && seen.length > (LIMIT[size] || LIMIT.m) && <m.button layout="position" transition={SPRING} type="button" className="rh-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show ' + hidden + ' more'}</m.button>}
        </>
      )}
      <Stale state={bad} />
    </Card>
  );
}
