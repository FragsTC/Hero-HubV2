// The board view under Projects: one manager's board as sections of rows (tick, name, status, due, who). Pick a
// board, show All / From others / Sent to others, add an item to a section, open an item, Board settings, and
// "Add to" another manager. Kanban columns, saved views and bulk select stayed on the old page (?boards=old).
import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Seg, Icon, SPRING } from './parts.jsx';
import { Val } from './FieldEditor.jsx';
import { BD, useVersion } from './store.js';

const ST = () => window.hqBoards.state;
const rowExit = { opacity: 0, x: 24, transition: { duration: 0.18 } };

function Tick({ it, cols }) {
  const d = BD(), dl = d.doneLabel(), done = d.isDoneVal(cols, it);
  if (!dl || !d.canEdit(it)) return <span className={'rb-tick' + (done ? ' is-on' : '') + ' is-ro'} aria-hidden="true">{done ? <Icon name="check" size={14} /> : null}</span>;
  return (
    <m.button type="button" className={'rb-tick' + (done ? ' is-on' : '')} data-rb-tick={it.id} aria-pressed={done} aria-label={(done ? 'Reopen ' : 'Mark ' + '') + it.title + (done ? '' : ' done')}
      whileTap={{ scale: 0.88 }} onClick={e => { e.stopPropagation(); d.markDone(it.id, !done); }}>{done ? <Icon name="check" size={14} /> : null}</m.button>
  );
}

function ItemRow({ it, cols, open }) {
  const d = BD(), st = d.builtin(cols, 'status'), du = d.builtin(cols, 'due');
  const pc = cols.filter(c => c.type === 'person' && !c.hidden)[0], v = it.vals || {};
  const who = pc && v[pc.id] && d.staffBy(Array.isArray(v[pc.id]) ? v[pc.id][0] : v[pc.id]);
  return (
    <m.li className={'rb-brow' + (d.isDoneVal(cols, it) ? ' is-done' : '')} data-rb-item-row={it.id} layout="position" exit={rowExit} transition={SPRING}>
      <Tick it={it} cols={cols} />
      <button type="button" className="rb-brow-go" data-rb-open={it.id} onClick={() => open(it.id)}>
        <span className="rb-brow-t">{it.title}{d.isNew(it) ? <span className="bd-newtag">New</span> : null}</span>
        <span className="rb-brow-m">
          {st && v[st.id] ? <Val col={st} v={v[st.id]} /> : null}
          {du && v[du.id] ? <Val col={du} v={v[du.id]} item={it} /> : null}
          {who ? <span className="rb-who">{d.firstName(who.display_name)}</span> : null}
          {d.sentBySomeoneElse(it) ? <span className="rb-from"><Icon name="send" size={13} />{it.created_by_name || 'Someone'}</span> : null}
        </span>
      </button>
    </m.li>
  );
}

function AddRow({ g }) {
  const d = BD(), [v, setV] = useState(''), [busy, setBusy] = useState(false);
  async function go() {
    const t = v.trim(); if (!t || busy) return;
    setBusy(true); const id = await d.createItem(g, t); setBusy(false);
    if (id) setV('');
  }
  return (
    <form className="rb-badd" onSubmit={e => { e.preventDefault(); go(); }}>
      <input value={v} maxLength={d.TITLE_MAX} placeholder={'Add to ' + g.name} aria-label={'Add an item to ' + g.name} data-rb-add={g.id} onChange={e => setV(e.target.value)} />
      <button type="submit" className="rh-btn is-ghost" disabled={!v.trim() || busy}><Icon name="plus" size={15} /><span>{busy ? 'Adding…' : 'Add'}</span></button>
    </form>
  );
}

function Section({ g, cols, open }) {
  const d = BD(), its = d.itemsIn(g), dn = d.isDoneGroup(g);
  const [shut, setShut] = useState(dn || !!g.collapsed_default);
  return (
    <section className="rb-bsec" data-rb-group={g.id} style={{ '--bd-gc': d.color(g.color) }}>
      <button type="button" className="rb-bsec-h" aria-expanded={!shut} onClick={() => setShut(!shut)}>
        <i className="rb-gdot" aria-hidden="true" /><h4>{g.name}</h4><span className="ws-n">{its.length}</span>
        <Icon name="chevron-down" size={16} className={shut ? 'rb-shut' : ''} />
      </button>
      <AnimatePresence initial={false}>{shut ? null : (
        <m.div key="b" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: 0.14 } }} transition={SPRING}>
          {its.length ? <ul className="rb-blist"><AnimatePresence initial={false}>{its.map(it => <ItemRow key={it.id} it={it} cols={cols} open={open} />)}</AnimatePresence></ul>
            : <p className="rb-muted rb-bempty">Nothing here.</p>}
          {d.canAddTo(g) ? <AddRow g={g} /> : null}
        </m.div>)}</AnimatePresence>
    </section>
  );
}

function Sent({ open }) {
  const d = BD(), S = ST(), boards = {}; S.boards.forEach(b => { boards[b.id] = b; });
  const colsOf = bid => S.sentColumns.filter(c => c.board_id === bid);
  const row = it => {
    const b = boards[it.board_id] || {}, cols = colsOf(it.board_id), st = d.builtin(cols, 'status'), du = d.builtin(cols, 'due'), done = d.isDoneVal(cols, it), v = it.vals || {};
    return <li key={it.id} className={'rb-brow' + (done ? ' is-done' : '')}><span className={'rb-tick is-ro' + (done ? ' is-on' : '')} aria-hidden="true">{done ? <Icon name="check" size={14} /> : null}</span>
      <button type="button" className="rb-brow-go" data-rb-sent={it.id} onClick={() => open(it.id)}><span className="rb-brow-t">{it.title}</span>
        <span className="rb-brow-m"><span className="rb-who"><Icon name="user" size={13} />{b.owner_name || b.name || 'Someone'}</span>{st && v[st.id] ? <Val col={st} v={v[st.id]} /> : null}{du && v[du.id] ? <Val col={du} v={v[du.id]} /> : null}</span></button></li>;
  };
  if (!S.sent.length) return <p className="rb-muted rb-bempty">Nothing sent yet. Items you add to other managers’ boards show here with their status.</p>;
  const openL = S.sent.filter(i => !d.isDoneVal(colsOf(i.board_id), i)), doneL = S.sent.filter(i => d.isDoneVal(colsOf(i.board_id), i));
  return <div className="rb-sent">{openL.length ? <ul className="rb-blist">{openL.map(row)}</ul> : <p className="rb-muted">Everything you sent is done.</p>}
    {doneL.length ? <details className="ws-pdone"><summary>Done <span className="ws-n">{doneL.length}</span></summary><ul className="rb-blist">{doneL.map(row)}</ul></details> : null}</div>;
}

export function BoardView({ act }) {
  useVersion();
  const d = BD(), S = ST();
  const [menu, setMenu] = useState(false);
  const openIt = id => window.hqBoards.openItem(id);
  useEffect(() => { if (d && !S.current) d.open(null); }, []);
  if (!d) return null;
  const cur = S.current;
  if (S.loadErr && !cur) return <div className="ws-err" role="alert">{S.loadErr}</div>;
  if (!cur) return <div className="ws-loading" aria-busy="true">{S.boards.length || !S.loaded ? 'Loading the board…' : 'No boards yet.'}</div>;
  const mineB = S.boards.filter(b => b.id === S.mine), others = S.boards.filter(b => b.id !== S.mine);
  const label = b => { const s = d.staffBy(b.owner), gone = S.staff.length && b.owner && (!s || s.active === false); return (b.name || 'Board') + (gone ? ' (inactive)' : ''); };
  const inb = S.groups.filter(g => g.kind === 'inbox')[0];
  const filters = [['all', 'All'], ['inbox', 'From others']].concat(cur.id === S.mine ? [['sent', 'Sent to others']] : []);
  const f = filters.some(x => x[0] === S.filter) ? S.filter : 'all';
  const groups = f === 'inbox' ? (inb ? [inb] : []) : d.sortedGroups().concat(S.items.some(i => !d.groupById(i.group_id)) ? [d.groupOfItem({})] : []);
  const owner = d.isOwner(), mgrs = d.otherManagers();
  return (
    <section className="ws-card rb-board" data-rb-board={cur.id} aria-label={'Board: ' + label(cur)}>
      <div className="rb-bbar">
        <label className="rb-bpick"><span className="m-sr">Board</span>
          <select value={cur.id} data-rb-switch onChange={e => d.open(e.target.value)}>
            {mineB.length ? <optgroup label="Your board">{mineB.map(b => <option key={b.id} value={b.id}>{label(b)}</option>)}</optgroup> : null}
            {others.length ? <optgroup label="Team boards">{others.map(b => <option key={b.id} value={b.id}>{label(b)}</option>)}</optgroup> : null}
          </select></label>
        <Seg items={filters} cur={f} onPick={v => d.setFilter(v)} label="Show" attr="data-rb-filter" />
        <span className="rb-sp" />
        {owner ? <button type="button" className="rh-btn is-ghost" data-rb-settings onClick={() => act.settings()}><Icon name="settings" size={16} /><span>Board settings</span></button> : null}
        {mgrs.length ? <span className="rb-menuwrap">
          <button type="button" className="rh-btn is-ghost" data-rb-addto aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)}><Icon name="send" size={16} /><span>Add to…</span></button>
          <AnimatePresence>{menu ? <m.ul className="rb-menu" role="menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.14 }}>
            {mgrs.map(s => <li key={s.user_id} role="none"><button type="button" role="menuitem" data-rb-sendto={s.user_id} onClick={() => { setMenu(false); window.hqBoards.sendTo(s.user_id); }}>{s.display_name}</button></li>)}
          </m.ul> : null}</AnimatePresence></span> : null}
      </div>
      {S.err ? <p className="ws-err" role="alert">{S.err}</p> : null}
      {S.loadErr ? <p className="ws-err" role="alert">{S.loadErr}</p> : null}
      {f === 'sent' ? <Sent open={openIt} /> : groups.length ? groups.map(g => <Section key={g.id} g={g} cols={S.columns} open={openIt} />)
        : <p className="rb-muted rb-bempty">{f === 'inbox' ? 'Nothing from others.' : 'This board has no sections yet.'}</p>}
    </section>
  );
}
