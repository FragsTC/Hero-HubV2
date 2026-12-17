// Managers: set, change or clear the team goal from the month on view onward. Same words and rules as the legacy
// sheet in js/upsells.js (kept for ?upsells=old). Saves through data.saveGoal (hub_upsell_goal_save).
import React, { useEffect, useState } from 'react';
import { Button, Icon } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { longMonth, money, monthName, saveGoal } from './data.js';

const snack = (msg, o) => (typeof window.hhSnack === 'function' ? window.hhSnack(msg, o || {}) : null);

export function GoalSheet({ open, month, goal, onClose, onSaved }) {
  const g = goal || null, from = longMonth(month);
  const [val, setVal] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => { if (open) { setVal(g && g.goal ? String(g.goal) : ''); setErr(''); setBusy(''); } }, [open, month]);

  async function save(amount, which) {
    setBusy(which); setErr('');
    try {
      const d = await saveGoal(month, amount);
      onSaved(d);
      snack(amount == null ? from + ' goal cleared' : from + ' goal set to ' + money(amount));
      onClose();
    } catch (e) {
      setErr('Couldn\u2019t save the goal: ' + String((e && e.message) || e).replace(/^.*?:\s*/, ''));
    } finally { setBusy(''); }
  }
  function submit() {
    const v = parseFloat(String(val).replace(/[$,\s]/g, ''));
    if (!(v >= 1) || v >= 10000000) { setErr('Enter a goal in dollars, like 3000.'); const el = document.getElementById('ru-goal-amt'); if (el) el.focus(); return; }
    save(Math.round(v * 100) / 100, 'save');
  }
  const canClear = !!(g && g.goal && g.setIn === month);
  return (
    <Sheet open={open} title={g && g.goal ? 'Edit team goal' : 'Set a team goal'} onClose={onClose} className="ru-goal-sheet"
      footer={(
        <div className="rc-acts">
          {canClear && <Button kind="ghost" busy={!!busy} onClick={() => save(null, 'clear')}>{busy === 'clear' ? 'Clearing\u2026' : 'Clear goal'}</Button>}
          <Button kind="ghost" onClick={onClose}>Cancel</Button>
          <Button busy={!!busy} onClick={submit}>{busy === 'save' ? 'Saving\u2026' : 'Save goal'}</Button>
        </div>
      )}>
      <form className="rc-form" onSubmit={e => { e.preventDefault(); submit(); }} noValidate data-ru-goal-form>
        <label className={'rc-field' + (err ? ' is-bad' : '')} htmlFor="ru-goal-amt">
          <span>Team goal for {from}</span>
          <input id="ru-goal-amt" data-rc-autofocus inputMode="decimal" autoComplete="off" placeholder="$3,000" value={val}
            onChange={e => { setVal(e.target.value); setErr(''); }} onFocus={e => e.target.select()} />
        </label>
        <p className="ru-help">Approved upsells from the whole team count toward it. It stays the goal for the months after {from} until you change it.</p>
        {g && g.setIn && g.setIn !== month && g.goal ? <p className="ru-help">Right now the goal comes from {monthName(g.setIn)}.</p> : null}
        {err && <p className="rc-err" role="alert"><Icon name="alert-triangle" size={16} />{err}</p>}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  );
}
