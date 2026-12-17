// "Copy for payroll" when the browser won't put text on the clipboard by itself (an old browser, or an address that
// isn't https): the text in a box, already selected, with a Copy button that tries the clipboard once more and then
// the older copy command. Replaces the window.prompt the page used before.
import React, { useEffect, useRef, useState } from 'react';
import { Button, Icon } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';

const snack = (msg, o) => (typeof window.hhSnack === 'function' ? window.hhSnack(msg, o || {}) : null);

export function CopySheet({ open, text, onClose }) {
  const box = useRef(null);
  const [hint, setHint] = useState('');
  const pick = () => { const t = box.current; if (t) { try { t.focus({ preventScroll: true }); } catch (e) { t.focus(); } t.select(); t.setSelectionRange(0, t.value.length); } };
  useEffect(() => { if (!open) return undefined; setHint(''); const t = setTimeout(pick, 120); return () => clearTimeout(t); }, [open]);
  async function copy() {
    try { if (navigator.clipboard) { await navigator.clipboard.writeText(text); snack('Copied. Paste it into payroll or a message.'); onClose(); return; } } catch (e) { /* try the old way */ }
    pick();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (ok) { snack('Copied. Paste it into payroll or a message.'); onClose(); }
    else setHint('It\u2019s selected. Press Ctrl+C (\u2318C on a Mac), or press and hold on a phone, to copy it.');
  }
  return (
    <Sheet open={open} title="Copy for payroll" onClose={onClose} className="ru-copy-sheet"
      footer={<><Button kind="ghost" onClick={onClose}>Done</Button><Button icon="document" onClick={copy}>Copy</Button></>}>
      <div className="rc-form" data-ru-copy-sheet>
        <label className="rc-field" htmlFor="ru-copy-text">
          <span>Paste this into payroll or a message</span>
          <textarea id="ru-copy-text" ref={box} readOnly rows={Math.min(12, Math.max(4, String(text || '').split('\n').length + 1))} value={text || ''} onFocus={e => e.target.select()} />
        </label>
        {hint && <p className="ru-help" role="status"><Icon name="info" size={15} /> {hint}</p>}
      </div>
    </Sheet>
  );
}
