// Edit one block of wording: the text, how it will look, Save, and Reset to original. js/content.js does the saves.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { wordingUi } from './bridge.js';

function Err({ text }) {
  return (
    <AnimatePresence initial={false}>
      {text && <m.p key={text} className="rc-err" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}><Icon name="alert-triangle" size={16} />{text}</m.p>}
    </AnimatePresence>
  );
}
export function WordingSheet() {
  const key = useSyncExternalStore(wordingUi.subscribe, wordingUi.get);
  const w = window.hqWording;
  const open = !!key && !!w;
  const [text, setText] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState('');
  useEffect(() => { if (open) { setText(w.text(key)); setErr(''); setBusy(''); } }, [key]);
  if (!w) return null;
  const lab = open ? w.labels().find(l => l.key === key) || { page: '', name: key } : { page: '', name: '' };
  const inline = open && w.inline(key), custom = open && w.custom(key);
  const say = msg => { if (window.hhSnack) window.hhSnack(msg); };
  const save = async () => {
    const body = text.replace(/\r/g, '').trim();
    if (!body) { setErr('Type some wording, or use Reset to Original.'); return; }
    setBusy('save'); setErr('');
    try { await w.save(key, body); say('Wording saved'); wordingUi.close(); }
    catch (e) { setErr('Couldn’t save: ' + ((e && e.message) || 'try again.')); }
    setBusy('');
  };
  const reset = async () => {
    if (!(await window.hqConfirm('Put the original wording back?', { ok: 'Put it back' }))) return;
    setBusy('reset'); setErr('');
    try { await w.reset(key); say('Original wording restored'); wordingUi.close(); }
    catch (e) { setErr('Couldn’t reset: ' + ((e && e.message) || 'try again.')); }
    setBusy('');
  };
  const html = open ? w.preview(text, inline) : '';
  return (
    <Sheet open={open} onClose={wordingUi.close} title={'Edit: ' + lab.name} sub={lab.page} className="rad-layer" wide
      footer={<>
        {custom && <Button kind="ghost" busy={!!busy} onClick={reset}>Reset to original</Button>}
        <span className="rpf-gap" />
        <Button kind="ghost" onClick={wordingUi.close}>Cancel</Button>
        <Button busy={!!busy} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save'}</Button>
      </>}>
      <div className="rc-form">
        <div className="rc-field">
          <label className="rpf-fl" htmlFor="rad-text">Wording</label>
          <textarea id="rad-text" rows={inline ? 2 : 9} maxLength={inline ? 80 : 8000} value={text} onChange={e => setText(e.target.value)} data-rc-autofocus />
        </div>
        <p className="rpf-hint">{inline ? 'One short line.' : <>Each new line is a paragraph. Start a line with <b>- </b> for a bullet. Wrap words in <b>**two stars**</b> to make them bold.</>} Everyone sees the change right away.</p>
        <div className="rad-pv-l">Preview</div>
        <div className="rad-pv" dangerouslySetInnerHTML={{ __html: html || '<p class="m-muted">(empty)</p>' }} />
        <Err text={err} />
      </div>
    </Sheet>
  );
}
