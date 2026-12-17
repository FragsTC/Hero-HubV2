// Who gets the Monday summary: managers and admins, plus anyone else already on the list.
import React, { useEffect, useState } from 'react';
import { Button } from '../home/ui/index.jsx';
import { Sheet } from './Sheet.jsx';
import { errText, setSummary } from './data.js';

const isMgrRole = s => /admin|manager/.test(String(s.role || '').toLowerCase());

export function SummarySheet({ open, staff, chosen, onClose, onSaved, snack }) {
  const [who, setWho] = useState(chosen || []);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setWho((chosen || []).slice()); }, [open]);
  const people = (staff || []).filter(isMgrRole).concat((staff || []).filter(s => !isMgrRole(s) && (chosen || []).indexOf(s.user_id) >= 0));
  async function save() {
    setBusy(true);
    try { await setSummary(who); onSaved(who); snack('Saved'); onClose(); }
    catch (e) { snack('Couldn\u2019t save: ' + errText(e), { kind: 'error' }); }
    finally { setBusy(false); }
  }
  return (
    <Sheet open={open} title="Monday Check Summary" onClose={onClose}
      footer={<><Button kind="ghost" onClick={onClose}>Cancel</Button><Button busy={busy} onClick={save}>Save</Button></>}>
      <p className="rc-hint">Every Monday at 8 AM they get how many checks haven’t been turned in, the total, and who logged each one. They’re also told whenever a check is logged.</p>
      {!people.length ? <p className="rc-hint">Loading people…</p> : (
        <ul className="rc-people">
          {people.map(s => (
            <li key={s.user_id}>
              <label className="rc-person">
                <input type="checkbox" checked={who.indexOf(s.user_id) >= 0} data-rc-autofocus={people[0] === s ? '' : undefined}
                  onChange={e => setWho(w => e.target.checked ? w.concat(s.user_id) : w.filter(x => x !== s.user_id))} />
                <span>{s.display_name || s.email}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
