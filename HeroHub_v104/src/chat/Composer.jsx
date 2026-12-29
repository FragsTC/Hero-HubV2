// The message box. The text lives in the textarea itself (#tc-input): js/app.js reads it to send, keeps a draft for each
// conversation and puts a message back if sending fails.
import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../home/ui/index.jsx';
import { eng, media, kindOf } from './data.js';
import { useBox, usePage, useUi, setUi, getUi, input, focusBox } from './store.js';
import { Face, IconBtn, rectOf } from './parts.jsx';

export const files = l => Array.from(l || []);
export function insert(text) {
  const i = input(); if (!i) return;
  const at = i.selectionStart == null ? i.value.length : i.selectionStart, end = i.selectionEnd || at;
  i.value = i.value.slice(0, at) + text + i.value.slice(end); i.selectionStart = i.selectionEnd = at + text.length;
  i.focus(); window.tcInputChange(i);
}

export function Composer({ id }) {
  useBox(); usePage(); useUi();
  const pick = useRef(null), [, late] = useState(0), [names, setNames] = useState(0), E = eng(), M = media();
  useEffect(() => { late(1); }, []);   // the first draw has no textarea to read yet
  const el = input(), val = el ? el.value : '', tray = M.staged(), edit = E.editing(), reply = E.reply();
  const pj = kindOf(id) === 'project' ? window.tcProject(id) : null, shut = !!(pj && pj.status !== 'active');
  const before = el ? val.slice(0, el.selectionStart) : '', at = /(?:^|\s)@(\w*)$/.exec(before), who = at && !names ? E.names().filter(n => n !== E.user() && n.toLowerCase().indexOf(at[1].toLowerCase()) === 0).slice(0, 6) : [];
  const ready = !shut && (val.trim().length > 0 || (!edit && tray.length > 0));
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const key = e => {
    if (e.nativeEvent.isComposing) return;
    if (who.length && e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); window._tcInsertMention(who[0]); return; }
    if (who.length && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setNames(1); return; }
    window.tcKeyDown(e);
  };
  const emoji = e => { const p = getUi().pop; setUi({ pop: p && p.kind === 'emoji' ? null : { kind: 'emoji', at: rectOf(e.currentTarget) } }); };
  return (
    <div className="cht-comp">
      {who.length > 0 && <div className="cht-names" aria-label="Mention someone">{who.map(n => <button key={n} type="button" onMouseDown={e => e.preventDefault()} onClick={() => window._tcInsertMention(n)}><Face name={n} />{n}</button>)}</div>}
      {edit ? <div className="cht-rep"><Icon name="edit" size={18} /><span><b>Editing message.</b> {coarse ? 'Tap send to save' : 'Enter to save, Escape to cancel'}</span><button type="button" onClick={() => window.tcStopEdit()}>Cancel</button></div>
        : reply && <div className="cht-rep"><Icon name="reply" size={18} /><span>Replying to <b>{reply.sender === E.user() ? 'yourself' : reply.sender}</b>: {reply.snip}</span><button type="button" onClick={() => { E.cancelReply(); focusBox(); }}>Cancel</button></div>}
      {tray.length > 0 && !edit && <div className="cht-tray" aria-label="Photos and videos to send">{tray.map(s => (
        <div key={s.id}>{M.isVideo(s.type) ? <video src={s.url} muted playsInline preload="metadata" /> : <img src={s.url} alt="" />}
          <button type="button" aria-label={'Remove ' + (s.file.name || 'this file')} onClick={() => M.remove(s.id)}><Icon name="x" size={16} /></button></div>))}</div>}
      <form className={'cht-box' + (shut ? ' is-shut' : '')} onSubmit={e => { e.preventDefault(); if (ready) window.tcSend(); }}>
        {!edit && <IconBtn icon="paperclip" label="Add photos or videos" disabled={shut} onClick={() => pick.current.click()} />}
        <input ref={pick} type="file" accept="image/*,video/*" multiple hidden onChange={e => { M.add(files(e.target.files)); e.target.value = ''; }} />
        <textarea id="tc-input" rows={1} defaultValue="" disabled={shut} placeholder={shut ? 'This project is archived' : 'Message ' + E.convName(id)} aria-label={edit ? 'Edit message' : 'Message'}
          onKeyDown={key} onInput={e => { setNames(0); window.tcInputChange(e.currentTarget); }} onSelect={() => { if (at) late(n => n + 1); }}
          onPaste={e => { const f = files(e.clipboardData && e.clipboardData.files); if (f.length) { e.preventDefault(); M.add(f); } }} />
        <IconBtn icon="mood-smile" label="Emoji" disabled={shut} aria-haspopup="dialog" onClick={emoji} />
        <button type="submit" className="cht-send" aria-label={edit ? 'Save' : 'Send'} disabled={!ready} onMouseDown={e => e.preventDefault()}><Icon name={edit ? 'check' : 'send'} size={20} /></button>
      </form>
    </div>
  );
}
