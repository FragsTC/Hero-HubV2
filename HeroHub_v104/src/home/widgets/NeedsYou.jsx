// Needs you: one list of everything waiting on the person looking at it. Managers see time off to review, equipment
// requests, open truck issues and the shared High priority board items; a tech sees equipment requests for them and
// announcements to read. Tap a row to open it in place; the button inside takes you to the real screen.
import React, { useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useAuth } from '../../shell/AuthContext.jsx';
import { useResource } from '../data/resource.js';
import { boardPriority, equipWaiting, timeOffPending } from '../data/loaders.js';
import { go, useLegacyCount, useToday } from '../data/legacy.js';
import { Button, Calm, Card, Chip, Icon, Loading, Pills, Row, Stale } from '../ui/index.jsx';
import { dayPart, dueWord, plural, shortDate } from '../util.js';

const SHOW = 6;
function readWho() { try { return localStorage.getItem('hq-prio-who') === 'me' ? 'me' : 'all'; } catch (e) { return 'all'; } }

export function NeedsYou({ area }) {
  const { user, isManager } = useAuth();
  const board = useResource(isManager ? boardPriority : null);
  const pto = useResource(isManager ? timeOffPending : null);
  const equip = useResource(equipWaiting);
  const today = useToday();
  const ack = useLegacyCount('ed-ack-needed');
  const [who, setWhoState] = useState(readWho);
  const [open, setOpen] = useState(null);
  const [all, setAll] = useState(false);
  const setWho = w => { setWhoState(w); try { localStorage.setItem('hq-prio-who', w); } catch (e) { /* this device only */ } };

  const boardItems = (board.data && board.data.items) || [];
  const mine = boardItems.filter(i => i.who === user.uid);
  const list = useMemo(() => {
    const out = [];
    (pto.data || []).forEach(r => out.push({
      id: 'pto-' + r.id, icon: 'calendar-event', tone: 'warn', title: (r.who || 'Someone') + ' asked for time off',
      meta: r.from ? (r.from === r.to ? shortDate(r.from) : shortDate(r.from) + ' to ' + shortDate(r.to)) + (r.days > 1 ? ' \u00b7 ' + r.days + ' days' : '') : 'Open it to see the dates',
      detail: r.kind ? [['Type', r.kind]] : [], cta: 'Review', open: () => go('timeoff', () => { if (typeof window.showManagerEntry === 'function') window.showManagerEntry(); })
    }));
    (equip.data || []).forEach(r => out.push({
      id: 'eq-' + r.id, icon: 'clipboard-check', tone: 'info', title: 'Equipment request' + (r.job ? ' for ' + r.job : ''),
      meta: [r.from && 'From ' + r.from, r.date && 'Needed ' + dueWord(r.date).toLowerCase()].filter(Boolean).join(' \u00b7 '),
      detail: [isManager && r.who ? ['Packing', r.who] : null, r.items.length ? ['Items', r.items.slice(0, 6).join(', ') + (r.items.length > 6 ? ' and ' + (r.items.length - 6) + ' more' : '')] : null].filter(Boolean),
      cta: 'Open request', open: () => go('assets', () => { if (typeof window.assetTab === 'function') window.assetTab('requests'); })
    }));
    if (isManager && today && today.issues) {
      const byTruck = {};
      today.issues.forEach(i => { (byTruck[i.truck] = byTruck[i.truck] || []).push(i.label); });
      Object.keys(byTruck).forEach(t => out.push({
        id: 'truck-' + t, icon: 'truck', tone: 'bad', title: t + ': ' + plural(byTruck[t].length, 'open issue'), meta: byTruck[t].slice(0, 2).join(', '),
        detail: [['Issues', byTruck[t].join(', ')]], cta: 'Open inspections', open: () => go('truckinspect')
      }));
    }
    (who === 'me' ? mine : boardItems).forEach(i => out.push({
      id: 'bd-' + i.id, dot: i.priColor || 'var(--m-primary)', tone: i.late ? 'bad' : '', title: i.title,
      meta: [i.boardName, i.due ? (i.late ? 'Due ' + shortDate(i.due) : 'Due ' + dueWord(i.due).toLowerCase()) : ''].filter(Boolean).join(' \u00b7 '),
      chip: i.late ? ['Overdue', 'bad'] : i.pri ? [i.pri, '', i.priColor] : null,
      detail: [i.status ? ['Status', i.status] : null, i.group ? ['Group', i.group] : null, i.whoName ? ['Owner', i.whoName] : null, i.due ? ['Due', shortDate(i.due)] : null].filter(Boolean),
      cta: 'Open item', open: () => go('boards', () => { if (window.hqBoards && window.hqBoards.openItem) window.hqBoards.openItem(i.id); })
    }));
    if (ack > 0) out.push({ id: 'ack', icon: 'speakerphone', tone: 'info', title: plural(ack, 'announcement') + ' to read', meta: 'Mark each one read when you have',
      cta: 'Open announcements', open: () => go('announcements') });
    if (isManager && today && today.weekSum && (today.weekSum.failed + today.weekSum.missed) > 0) {
      const w = today.weekSum;
      out.push({ id: 'insp', icon: 'clipboard-check', tone: 'warn', title: plural(w.failed + w.missed, 'inspection') + ' to look at this week',
        meta: [w.failed ? w.failed + ' with issues' : '', w.missed ? w.missed + ' missed' : ''].filter(Boolean).join(', '), cta: 'Open inspections', open: () => go('truckinspect') });
    }
    if (isManager && today && today.repair && today.repair.length) {
      out.push({ id: 'repair', icon: 'tool', tone: 'warn', title: today.repair.length === 1 ? '1 tool needs repair' : today.repair.length + ' tools need repair',
        meta: today.repair.slice(0, 3).join(', '), detail: [['Tools', today.repair.join(', ')]], cta: 'Open tools', open: () => go('assets') });
    }
    return out;
  }, [pto.data, equip.data, board.data, today, ack, who, isManager, user.uid]);

  const first = equip.data === undefined && (!isManager || (board.data === undefined && pto.data === undefined));
  const shown = all ? list : list.slice(0, SHOW);
  const bad = [board, pto, equip].filter(s => s.error)[0];
  return (
    <Card area={area} title="Needs you" icon="bell" count={list.length}
      action={isManager && boardItems.length > 0 ? <Pills id="needs" label="Whose board items" value={who} onChange={setWho} options={[{ id: 'all', label: 'Everyone' }, { id: 'me', label: 'Mine', n: mine.length }]} /> : null}>
      {first ? <Loading rows={4} /> : !list.length ? (
        <Calm sub={isManager ? 'No time off to review, no equipment requests and nothing urgent on the boards.' : 'No requests for you and nothing to read.'}>Nothing needs you {dayPart()}</Calm>
      ) : (
        <ul className="rh-list">
          <AnimatePresence initial={false} mode="popLayout">
            {shown.map(x => (
              <Row key={x.id} id={x.id} open={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)} tone={x.tone}
                lead={x.dot ? <span className="rh-dot" style={{ background: x.dot }} /> : <Icon name={x.icon} size={20} className="rh-row-ic" />}
                title={x.title} meta={x.meta} end={x.chip ? <Chip tone={x.chip[1]} color={x.chip[2]}>{x.chip[0]}</Chip> : null}>
                <dl className="rh-facts">{(x.detail || []).map(d => <div key={d[0]}><dt>{d[0]}</dt><dd>{d[1]}</dd></div>)}</dl>
                <div className="rh-acts"><Button onClick={x.open}>{x.cta}</Button></div>
              </Row>
            ))}
          </AnimatePresence>
        </ul>
      )}
      {list.length > SHOW && <button type="button" className="rh-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show ' + (list.length - SHOW) + ' more'}</button>}
      <Stale state={bad} />
    </Card>
  );
}
