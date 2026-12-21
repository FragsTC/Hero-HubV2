// One board item, in a wide sheet: name, the tiles (Due, Priority, List, Who's on it, Status, Project), Mark done /
// I did this / Delete, Steps, More fields (other columns, Repeats, Cover photo) and Activity with comments. Every save
// is the legacy one (window.hqBoards.data, window.hqBoardsItem); deletes ask first through window.hqConfirm.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Sheet } from '../checks/Sheet.jsx';
import { FormSheet, Field, Err, confirmIt } from './forms.jsx';
import { FieldSheet, Val } from './FieldEditor.jsx';
import { Seg, Icon, SPRING } from './parts.jsx';
import { BD, BI, snack, useVersion } from './store.js';

const bump = () => { try { document.dispatchEvent(new CustomEvent('hq:boards-changed')); } catch (e) { /* next change redraws */ } };
const ST = () => window.hqBoards.state;
const uid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const stuckName = n => /stuck|blocked/i.test(String(n || ''));

function Tile({ label, onClick, children, ro, data }) {
  const inner = <><span className="bdi-tile-l">{label}</span><span className="bdi-tile-v">{children}</span></>;
  return <div className="bdi-tilebox">{ro || !onClick ? <div className="bdi-tile is-ro">{inner}</div>
    : <m.button type="button" className="bdi-tile" onClick={onClick} whileTap={{ scale: 0.98 }} {...(data || {})}>{inner}</m.button>}</div>;
}

function Tiles({ it, ed, edit }) {
  const d = BD(), I = BI(), cols = ST().columns, st = d.builtin(cols, 'status'), du = d.builtin(cols, 'due'), pr = d.builtin(cols, 'priority');
  const pc = cols.filter(c => c.type === 'person' && !c.hidden)[0] || cols.filter(c => c.type === 'person')[0];
  const v = it.vals || {}, g = d.groupOfItem(it), none = t => <span className="bdi-none">{t}</span>;
  let due = null;
  if (du) {
    const y = d.ymd(v[du.id]);
    if (y) {
      const diff = Math.round((new Date(y + 'T00:00') - new Date(d.todayYmd() + 'T00:00')) / 864e5), done = I.isDone(it);
      let txt = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : (diff > 1 && diff < 7 ? new Date(y + 'T00:00').toLocaleDateString('en-US', { weekday: 'short' }) : d.fmtDay(y));
      if (diff < 0 && !done) txt = 'Overdue, ' + txt;
      due = <span className={'bdi-when ' + (done ? 'is-day' : diff < 0 ? 'is-late' : diff === 0 ? 'is-today' : 'is-day')}>{txt}</span>;
    }
  }
  const pl = pr && d.labelOf(pr, v[pr.id]);
  const raw = pc ? v[pc.id] : null, ids = Array.isArray(raw) ? raw : (raw ? [raw] : []);
  const owner = !pc && ST().current && d.staffBy(ST().current.owner);
  const faces = (pc ? ids : owner ? [owner.user_id] : []).map(u => d.staffBy(u)).filter(Boolean);
  const sl = st && d.labelOf(st, v[st.id]), stuck = sl && stuckName(sl.name);
  const [projects, setProjects] = useState(null);
  useEffect(() => { let live = true; I.projectList().then(r => { if (live) setProjects(r.ok ? r.list : []); }); return () => { live = false; }; }, []);
  const [busy, setBusy] = useState(false);
  async function setProject(pid) {
    setBusy(true); const e = await I.setRaw(it.id, 'project', pid || null); setBusy(false);
    if (e) snack('Couldn’t change the project: ' + e, { kind: 'error' }); else { bump(); snack(pid ? 'Added to the project' : 'Removed from the project'); }
  }
  const proj = projects && projects.filter(p => p.id === it.project_id)[0];
  return (
    <div className="bdi-top">
      <div className="bdi-tiles bdi-grid">
        <Tile label="Due" ro={!ed || !du} onClick={du ? () => edit(du) : null} data={{ 'data-rb-tile': 'due' }}>{due || none(ed && du ? 'Set a date' : 'None')}</Tile>
        <Tile label="Priority" ro={!ed || !pr} onClick={pr ? () => edit(pr) : null} data={{ 'data-rb-tile': 'pri' }}>{pl ? <><span className="bdi-dot" style={{ background: d.color(pl.color) }} /><span className="bdi-tx">{pl.name || ''}</span></> : none(ed && pr ? 'Set priority' : 'None')}</Tile>
        <div className="bdi-tilebox"><div className={'bdi-tile' + (d.canMove() ? '' : ' is-ro')}><span className="bdi-tile-l">List</span><span className="bdi-tile-v">
          {d.canMove() && (ST().groups.length > 1 || g.kind === 'none')
            ? <select className="bdi-proj-sel" aria-label="List" data-rb-move value={g.kind === 'none' ? '' : g.id} onChange={e => { if (e.target.value) d.moveItem(it.id, e.target.value, d.endPos(e.target.value)); }}>
                {g.kind === 'none' ? <option value="" disabled>No section</option> : null}
                {d.sortedGroups().map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            : <span className="bdi-tx">{g ? g.name : 'No section'}</span>}</span></div></div>
        <Tile label="Who’s on it" ro={!ed || !pc} onClick={pc ? () => edit(pc) : null} data={{ 'data-rb-tile': 'people' }}>
          {faces.length ? <><span className="bdi-faces">{faces.map(s => <span key={s.user_id} className="bdi-face" style={{ background: I.avColor(s.user_id) }} title={s.display_name}>{d.initials(s.display_name)}</span>)}</span>
            {faces.length === 1 ? <span className="bdi-tx bdi-name">{d.firstName(faces[0].display_name)}</span> : null}</> : none(ed && pc ? 'Add someone' : 'Nobody')}</Tile>
        <div className="bdi-tilebox"><div className={'bdi-tile' + (ed && projects ? '' : ' is-ro')}><span className="bdi-tile-l">Project</span><span className="bdi-tile-v">
          {ed && projects ? <select className="bdi-proj-sel" aria-label="Project" data-rb-project value={it.project_id || ''} disabled={busy} onChange={e => setProject(e.target.value)}>
            <option value="">No project</option>{projects.filter(p => p.status !== 'done' || p.id === it.project_id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            : <span className="bdi-tx">{proj ? proj.name : projects ? 'None' : '…'}</span>}</span></div></div>
      </div>
      {st ? <div className={'bdi-status' + (stuck ? ' is-stuck' : '')}><Tile label="Status" ro={!ed} onClick={() => edit(st)} data={{ 'data-rb-tile': 'status' }}>
        {sl ? <><span className="bdi-dot" style={{ background: stuck ? 'var(--ws-late, #E5484D)' : d.color(sl.color) }} /><span className="bdi-tx">{sl.name || ''}</span></> : none(ed ? 'Set status' : 'None')}</Tile></div> : null}
    </div>
  );
}

// Steps: the item's checklist. One save at a time; changes made while one is saving go out right after it.
function Steps({ it, ed }) {
  const I = BI();
  const [list, setList] = useState(() => I.checklistOf(it));
  const [add, setAdd] = useState(''), [ren, setRen] = useState(null), [err, setErr] = useState('');
  const q = useRef({ busy: false, next: null });
  useEffect(() => { if (!q.current.busy && !q.current.next) setList(I.checklistOf(it)); }, [it.id, JSON.stringify(it.checklist || null)]);
  async function flush() {
    const s = q.current; if (s.busy || !s.next) return;
    const send = s.next; s.next = null; s.busy = true;
    const e = await I.setRaw(it.id, 'checklist', send);
    s.busy = false;
    if (e) { setErr('Couldn’t save the steps: ' + e); setList(I.checklistOf(BD().itemById(it.id) || it)); return; }
    setErr(''); bump(); flush();
  }
  function put(nl) { setList(nl); q.current.next = nl; flush(); }
  const done = list.filter(s => s.done).length;
  function addStep() {
    const t = add.replace(/\s+/g, ' ').trim(); if (!t) return;
    if (list.length >= I.MAX_STEPS) { setErr('That’s the most steps one item can hold (' + I.MAX_STEPS + ').'); return; }
    put(list.concat([{ id: uid(), t: t.slice(0, I.MAX_STEP), done: false }])); setAdd('');
  }
  function move(i, dir) { const j = i + dir; if (j < 0 || j >= list.length) return; const nl = list.slice(); const x = nl[i]; nl[i] = nl[j]; nl[j] = x; put(nl); }
  return (
    <section className="bdi-check" aria-labelledby="rb-steps-h">
      <div className="bdi-sec-head"><h3 id="rb-steps-h" className="bdi-h">Steps</h3>{list.length ? <span className="bdi-count">{done} of {list.length}</span> : null}</div>
      {list.length ? <span className="bdi-bar" aria-hidden="true"><m.span initial={false} animate={{ scaleX: done / list.length }} transition={SPRING} style={{ width: '100%', transformOrigin: 'left center', display: 'block' }} /></span> : null}
      <ul className="bdi-steps"><AnimatePresence initial={false}>{list.map((s, i) => (
        <m.li key={s.id} className={'bdi-step' + (s.done ? ' is-done' : '')} data-rb-step={s.id} layout="position" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 16 }} transition={SPRING}>
          <button type="button" className="bdi-tick" disabled={!ed} aria-pressed={s.done} aria-label={(s.done ? 'Untick ' : 'Tick ') + s.t}
            onClick={() => put(list.map(x => x.id === s.id ? Object.assign({}, x, { done: !x.done }) : x))}>{s.done ? <Icon name="check" size={14} /> : null}</button>
          {ren && ren.id === s.id
            ? <input className="bdi-rename" autoFocus maxLength={I.MAX_STEP} value={ren.t} aria-label="Step name" onChange={e => setRen({ id: s.id, t: e.target.value })}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRen(null); } }}
                onBlur={() => { const t = ren.t.replace(/\s+/g, ' ').trim(); setRen(null); if (t && t !== s.t) put(list.map(x => x.id === s.id ? Object.assign({}, x, { t }) : x)); }} />
            : <span className="bdi-step-t">{s.t}</span>}
          {ed ? <span className="rb-step-acts">
            <button type="button" className="rb-ib" aria-label={'Rename ' + s.t} onClick={() => setRen({ id: s.id, t: s.t })}><Icon name="edit" size={15} /></button>
            <button type="button" className="rb-ib" aria-label={'Move ' + s.t + ' up'} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="chevron-down" size={15} className="rb-flip" /></button>
            <button type="button" className="rb-ib" aria-label={'Move ' + s.t + ' down'} disabled={i === list.length - 1} onClick={() => move(i, 1)}><Icon name="chevron-down" size={15} /></button>
            <button type="button" className="rb-ib" aria-label={'Delete ' + s.t} data-rb-stepdel={s.id} onClick={() => {
              const before = list; put(list.filter(x => x.id !== s.id));
              snack('Step deleted', { action: 'Undo', onAction: () => put(before) });
            }}><Icon name="trash" size={15} /></button></span> : null}
        </m.li>
      ))}</AnimatePresence></ul>
      {ed ? <form className="bdi-add rb-stepadd" onSubmit={e => { e.preventDefault(); addStep(); }}>
        <input value={add} maxLength={I.MAX_STEP} placeholder="Add a step" aria-label="Add a step" data-rb-stepin onChange={e => setAdd(e.target.value)} />
        <button type="submit" className="rh-btn is-ghost" disabled={!add.trim()}><span>Add</span></button></form> : null}
      <Err text={err} />
    </section>
  );
}

function Cover({ it, ed }) {
  const I = BI(), d = BD();
  const path = I.coverPath(it, d.counts()), [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { let live = true; setUrl(''); if (path) I.signUrls([path]).then(r => { if (live) setUrl((r && r[path]) || I.signedUrl(path) || ''); }); return () => { live = false; }; }, [path]);
  async function set(v) { setBusy(true); const e = await I.setRaw(it.id, 'cover', v); setBusy(false); if (e) setErr('Couldn’t change the cover: ' + e); else { setErr(''); bump(); } }
  async function upload(f) { if (!f) return; setBusy(true); const e = await I.uploadCover(it.id, f); setBusy(false); if (e) setErr(e); else { setErr(''); bump(); } }
  const mode = it.cover === 'none' ? 'none' : typeof it.cover === 'string' && it.cover ? 'chosen' : 'auto';
  return (
    <section className="bdi-cover rb-cover"><h3 className="bdi-h">Cover photo</h3>
      {url ? <img className="rb-cover-img" src={url} alt="Cover photo" /> : <p className="rb-muted">{mode === 'none' ? 'No cover photo.' : 'No photo yet. The newest photo in the comments shows, or upload one.'}</p>}
      {ed ? <div className="rb-row">
        <label className={'rh-btn is-ghost' + (busy ? ' is-busy' : '')}><Icon name="camera" size={15} /><span>{busy ? 'Saving…' : 'Upload'}</span><input type="file" accept="image/*" hidden data-rb-cover onChange={e => { upload(e.target.files && e.target.files[0]); e.target.value = ''; }} /></label>
        {mode !== 'none' && path ? <button type="button" className="rh-btn is-ghost" disabled={busy} onClick={() => set('none')}><span>Remove</span></button> : null}
        {mode !== 'auto' ? <button type="button" className="rh-btn is-ghost" disabled={busy} onClick={() => set(null)}><span>Automatic</span></button> : null}
      </div> : null}
      <Err text={err} />
    </section>
  );
}

function More({ it, ed, used, edit }) {
  const I = BI(), d = BD(), others = d.visibleCols().filter(c => used.indexOf(c.id) < 0);
  const [rep, setRep] = useState(I.repeatOf(it)), [err, setErr] = useState('');
  useEffect(() => { setRep(I.repeatOf(it)); }, [it.id, JSON.stringify(it.repeat || null)]);
  const du = d.builtin(ST().columns, 'due');
  async function setRepeat(every) {
    setRep(every);
    const e = await I.setRaw(it.id, 'repeat', every ? { every } : null);
    if (e) { setErr('Couldn’t save the repeat: ' + e); setRep(I.repeatOf(it)); } else { setErr(''); bump(); }
  }
  return (
    <details className="bdi-more" data-rb-more>
      <summary>More fields</summary>
      <div className="bdi-more-in">
        {others.length ? <div className="rb-fields">{others.map(c => (
          <div key={c.id} className="bd-field" data-bd-field={c.id}><span className="bd-field-label">{c.title}</span>
            {ed ? <button type="button" className="bd-cell bd-fbtn" data-rb-edit={c.id} onClick={() => edit(c)}>{(it.vals || {})[c.id] != null && (it.vals || {})[c.id] !== '' ? <Val col={c} v={(it.vals || {})[c.id]} item={it} /> : <span className="bd-muted">Set {c.title.toLowerCase()}</span>}</button>
              : <div className="bd-field-val is-ro"><Val col={c} v={(it.vals || {})[c.id]} item={it} /></div>}
          </div>))}</div> : null}
        <label className="rc-field rb-rep"><span>Repeats</span>
          <select value={rep} disabled={!ed || !du} data-rb-repeat onChange={e => setRepeat(e.target.value)}>{I.REPEATS.map(r => <option key={r[0] || 'never'} value={r[0]}>{r[1]}</option>)}</select>
          {!du ? <small className="rb-muted">Repeats need a due date column.</small> : rep ? <small className="rb-muted">When it’s done, the next one is added with the next due date.</small> : null}</label>
        <Err text={err} />
        <Cover it={it} ed={ed} />
      </div>
    </details>
  );
}

function Photos({ paths }) {
  const [urls, setUrls] = useState({});
  useEffect(() => { let live = true; if (paths.length) BD().signPhotos(paths).then(r => { if (live) setUrls(r || {}); }); return () => { live = false; }; }, [paths.join('|')]);
  if (!paths.length) return null;
  return <div className="bd-cmt-photos">{paths.map(p => urls[p] ? <a key={p} href={urls[p]} target="_blank" rel="noopener noreferrer"><img src={urls[p]} alt="Photo" loading="lazy" /></a> : <span key={p} className="rb-ph" aria-label="Photo loading" />)}</div>;
}

function Comment({ c }) {
  const d = BD(), me = window.authUser && window.authUser.uid, mine = c.author === me;
  const [ed, setEd] = useState(null), [err, setErr] = useState('');
  async function saveEdit() { const r = await d.editComment(c.id, ed); if (r.error) setErr(r.error); else { setErr(''); setEd(null); } }
  async function del() {
    if (!(await confirmIt('Delete this update?', { danger: true, ok: 'Delete' }))) return;
    const r = await d.deleteComment(c.id); if (r.error) snack(r.error, { kind: 'error' });
  }
  return (
    <m.li className="bd-cmt" data-rb-cmt={c.id} layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}>
      <div className="bd-cmt-head"><span className="bd-av" aria-hidden="true">{d.initials(c.author_name || '')}</span><b>{c.author_name || 'Someone'}</b>
        <time className="bd-cmt-when" dateTime={c.created_at || ''}>{d.fmtWhen(c.created_at)}{c.edited_at ? ' (edited)' : ''}</time></div>
      {ed != null
        ? <div className="rb-cmt-edit"><textarea rows={3} maxLength={d.MAX_BODY} value={ed} aria-label="Edit update" autoFocus onChange={e => setEd(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEd(null); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEdit(); } }} />
            <div className="rb-row"><button type="button" className="rh-btn is-ghost" onClick={() => setEd(null)}><span>Cancel</span></button><button type="button" className="rh-btn is-primary" onClick={saveEdit}><span>Save</span></button></div><Err text={err} /></div>
        : c.body ? <p className="bd-cmt-body">{c.body}</p> : null}
      <Photos paths={(c.attachments || []).map(a => a && a.path).filter(Boolean)} />
      {mine && ed == null ? <div className="bd-cmt-acts"><button type="button" className="rb-link" data-rb-cmtedit={c.id} onClick={() => setEd(c.body || '')}>Edit</button><button type="button" className="rb-link" data-rb-cmtdel={c.id} onClick={del}>Delete</button></div> : null}
    </m.li>
  );
}

function Composer({ it }) {
  const d = BD();
  const [txt, setTxt] = useState(''), [files, setFiles] = useState([]), [picked, setPicked] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [at, setAt] = useState(null);
  const ta = useRef(null);
  const previews = useMemo(() => files.map(f => ({ f, url: URL.createObjectURL(f) })), [files]);
  useEffect(() => () => previews.forEach(p => URL.revokeObjectURL(p.url)), [previews]);
  const me = window.authUser && window.authUser.uid;
  const people = at == null ? [] : d.managers().filter(s => s.user_id !== me && s.display_name.toLowerCase().indexOf(at.toLowerCase()) >= 0).slice(0, 6);
  function onType(v) {
    setTxt(v);
    const el = ta.current, pos = el ? el.selectionStart : v.length, m0 = /(^|\s)@([\w ]{0,20})$/.exec(v.slice(0, pos));
    setAt(m0 ? m0[2] : null);
  }
  function mention(s) {
    const el = ta.current, pos = el ? el.selectionStart : txt.length, head = txt.slice(0, pos).replace(/@[\w ]{0,20}$/, '@' + s.display_name + ' ');
    setTxt(head + txt.slice(pos)); setPicked(picked.concat([s.user_id])); setAt(null);
    setTimeout(() => { if (ta.current) { ta.current.focus(); ta.current.setSelectionRange(head.length, head.length); } }, 0);
  }
  function addFiles(list) {
    const ok = Array.from(list || []).filter(f => /^image\//.test(f.type || '') || /\.(heic|heif)$/i.test(f.name || ''));
    const all = files.concat(ok); if (all.length > d.MAX_PHOTOS) setErr('Up to ' + d.MAX_PHOTOS + ' photos at a time.');
    setFiles(all.slice(0, d.MAX_PHOTOS));
  }
  async function post() {
    if (busy || (!txt.trim() && !files.length)) return;
    setBusy(true); setErr('');
    const r = await d.postComment(it.id, txt, files, picked);
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    setTxt(''); setFiles([]); setPicked([]);
  }
  return (
    <div className="bd-composer rb-composer">
      {previews.length ? <div className="bd-tray">{previews.map((p, i) => <span key={i} className="bd-tray-item"><img src={p.url} alt="" /><button type="button" className="rb-ib" aria-label="Remove photo" onClick={() => setFiles(files.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button></span>)}</div> : null}
      <div className="rb-compose-row">
        <label className="rb-ib" aria-label="Add photos" title="Add photos"><Icon name="camera" size={18} /><input type="file" accept="image/*" multiple hidden data-rb-photos onChange={e => { addFiles(e.target.files); e.target.value = ''; }} /></label>
        <textarea ref={ta} rows={1} value={txt} maxLength={d.MAX_BODY} placeholder="Write a comment" aria-label="Write a comment" data-rb-cmtin
          onChange={e => onType(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); post(); } else if (e.key === 'Escape' && at != null) { e.stopPropagation(); setAt(null); } }} />
        <button type="button" className="rh-btn is-primary" data-rb-post disabled={busy || (!txt.trim() && !files.length)} onClick={post}><span>{busy ? 'Posting…' : 'Post'}</span></button>
      </div>
      <AnimatePresence>{people.length ? <m.ul className="rb-mentions" role="listbox" aria-label="Mention someone" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
        {people.map(s => <li key={s.user_id}><button type="button" role="option" aria-selected="false" onMouseDown={e => e.preventDefault()} onClick={() => mention(s)}><span className="bd-av" aria-hidden="true">{d.initials(s.display_name)}</span>{s.display_name}</button></li>)}
      </m.ul> : null}</AnimatePresence>
      <Err text={err} />
    </div>
  );
}

function Activity({ it }) {
  const d = BD(), I = BI();
  const [mode, setMode] = useState(() => { try { return localStorage.getItem('hq-bd-actmode') === 'comments' ? 'comments' : 'all'; } catch (e) { return 'all'; } });
  const [act, setAct] = useState({ off: false, rows: [], loading: true });
  useEffect(() => { let live = true; I.activityOf(it.id).then(r => { if (live) setAct({ off: r.off, rows: r.rows, loading: false }); }); return () => { live = false; }; }, [it.id, it.updated_at]);
  const cs = d.commentsOf(it.id);
  const feed = (mode === 'all' ? act.rows.map(r => ({ k: 'a' + r.id, t: r.created_at, a: r })) : []).concat(cs.map(c => ({ k: 'c' + c.id, t: c.created_at, c })))
    .sort((a, b) => String(a.t || '').localeCompare(String(b.t || '')));
  const pick = v => { setMode(v); try { localStorage.setItem('hq-bd-actmode', v); } catch (e) { /* private mode */ } };
  return (
    <section className="rb-activity" aria-labelledby="rb-act-h">
      <div className="bdi-sec-head"><h3 id="rb-act-h" className="bdi-h">Activity</h3>
        <Seg items={[['all', 'All'], ['comments', 'Comments']]} cur={mode} onPick={pick} label="Show" attr="data-rb-actmode" /></div>
      {!feed.length ? <p className="rb-muted">{mode === 'comments' ? 'No comments yet.' : act.loading ? 'Loading…' : 'Nothing yet.'}</p> : null}
      <ul className="rb-feed"><AnimatePresence initial={false}>{feed.map(x => x.c ? <Comment key={x.k} c={x.c} /> : (
        <m.li key={x.k} className="bdi-note" initial={false} layout="position">
          <span className="bdi-note-ic" aria-hidden="true"><span className={'bdi-note-dot is-' + I.describe(x.a)[1]} /></span>
          <span className="bdi-note-tx"><b>{I.actorName(x.a)}</b> {I.describe(x.a)[0]}</span>
          <time className="bdi-note-when" dateTime={x.a.created_at || ''}>{I.ago(x.a.created_at)}</time>
        </m.li>))}</AnimatePresence></ul>
      <Composer it={it} />
    </section>
  );
}

function DidIt({ it, close }) {
  const d = BD(), who = d.ownerFirst(), [note, setNote] = useState('');
  return (
    <FormSheet open title={'Mark done for ' + who} ok="Mark done" name="didit" onClose={close} run={async () => (await d.didIt(it.id, note.trim())).error}>
      <div className="bd-did-item"><strong>{it.title}</strong><span>On {who}’s board</span></div>
      <Field label="What did you do? (optional)"><textarea rows={3} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} data-rc-autofocus /></Field>
      <p className="rb-muted">{who} gets a notification and can undo it. Your note goes in the item’s comments.</p>
    </FormSheet>
  );
}

function Title({ it, ed }) {
  const d = BD(), [v, setV] = useState(it.title), [err, setErr] = useState('');
  useEffect(() => { setV(it.title); }, [it.id, it.title]);
  if (!ed) return <h3 className="bd-panel-title" data-rb-title>{it.title}</h3>;
  async function commit() {
    const t = v.replace(/\s+/g, ' ').trim();
    if (!t) { setV(it.title); setErr('An item needs a name.'); return; }
    if (t.length > d.TITLE_MAX) { setErr('Item names can be up to ' + d.TITLE_MAX + ' characters.'); return; }
    setErr(''); if (t !== it.title) await d.setField(it.id, 'title', t);
  }
  return <><label className="m-sr" htmlFor="rb-item-title">Item name</label>
    <textarea id="rb-item-title" className="bd-panel-title" data-rb-title rows={1} maxLength={d.TITLE_MAX} value={v} onChange={e => setV(e.target.value.replace(/[\r\n]+/g, ' '))} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setV(it.title); setTimeout(() => e.target.blur(), 0); } }} /><Err text={err} /></>;
}

export function ItemPanel({ id, close }) {
  useVersion();
  const d = BD(), it = id && d && d.itemById(id);
  const [field, setField] = useState(null), [didit, setDidit] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const gone = useRef(false);
  useEffect(() => { if (id && !it && !gone.current) { gone.current = true; close(); } }, [id, it]);
  if (!it) return null;
  const ed = d.canEdit(it), g = d.groupOfItem(it), b = ST().current || {}, cols = ST().columns;
  const st = d.builtin(cols, 'status'), dl = st && !st.hidden && d.labelsOf(st).filter(x => x && x.done)[0], done = d.isDoneVal(cols, it);
  const used = ['status', 'due', 'priority'].map(k => d.builtin(cols, k)).filter(Boolean).map(c => c.id);
  const pc = cols.filter(c => c.type === 'person' && !c.hidden)[0] || cols.filter(c => c.type === 'person')[0]; if (pc) used.push(pc.id);
  async function markDone() {
    setBusy(true); const r = await d.markDone(it.id, !done); setBusy(false);
    if (r.error) setErr(r.error); else { setErr(''); if (!done) close(); }
  }
  async function del() {
    if (!(await confirmIt('Delete “' + it.title + '”?', { danger: true, ok: 'Delete' }))) return;
    close(); d.deleteItem(it.id);
  }
  const meta = [];
  if (d.sentBySomeoneElse(it)) meta.push(<span key="s" className="bd-sentby"><Icon name="send" size={14} /><span>Sent by {it.created_by_name || 'someone'}</span></span>);
  else if (it.created_by_name) meta.push(<span key="a">Added by {it.created_by_name}</span>);
  if (it.created_at) meta.push(<span key="c">Created {d.fmtWhen(it.created_at)}</span>);
  if (it.updated_at && it.updated_at !== it.created_at) meta.push(<span key="u">Updated {d.fmtWhen(it.updated_at)}</span>);
  if (it.done_by_name) meta.push(<span key="d" className="bd-doneby">{d.doneByTxt(it)}{d.canUndoDone(it) ? <button type="button" className="bd-undo-done" data-rb-undodone onClick={() => d.undoDone(it.id)}>Undo, Not Done</button> : null}</span>);
  if (!ed) meta.push(<span key="r" className="bd-ro-note"><Icon name="lock" size={14} />Read only</span>);
  const crumb = (b.name || 'Board') + ' · ' + (g ? g.name : '');
  return (
    <>
      <Sheet open title={crumb} onClose={close} wide className="rb-layer rb-item" label={'Item: ' + it.title}>
        <div className="rb-item-in" data-rb-item={it.id}>
          <Title it={it} ed={ed} />
          <p className="bd-panel-meta">{meta}</p>
          <Tiles it={it} ed={ed} edit={setField} />
          <div className="bd-panel-acts rb-acts">
            {ed && !d.canDidIt(it) ? (dl
              ? <m.button type="button" className={'bdi-done-btn' + (done ? ' is-done' : '')} data-rb-markdone disabled={busy} onClick={markDone} whileTap={{ scale: 0.97 }}><Icon name={done ? 'refresh' : 'check'} size={18} /><span>{done ? 'Reopen' : 'Mark done'}</span></m.button>
              : <><button type="button" className="bdi-done-btn" disabled title="This board has no Done status"><Icon name="check" size={18} /><span>Mark done</span></button><span className="bdi-done-why">This board has no Done status</span></>) : null}
            {d.canDidIt(it) ? <button type="button" className="rh-btn is-primary" data-rb-didit onClick={() => setDidit(true)}><Icon name="check" size={16} /><span>I did this</span></button> : null}
            {d.canDelete(it) ? <button type="button" className="rh-btn is-ghost" data-rb-delete onClick={del}><Icon name="trash" size={16} /><span>Delete</span></button> : null}
          </div>
          <Err text={err} />
          <Steps it={it} ed={ed} />
          <More it={it} ed={ed} used={used} edit={setField} />
          <Activity it={it} />
        </div>
      </Sheet>
      {field ? <FieldSheet key={field.id} item={it} col={field} close={() => setField(null)} /> : null}
      {didit ? <DidIt it={it} close={() => setDidit(false)} /> : null}
    </>
  );
}
