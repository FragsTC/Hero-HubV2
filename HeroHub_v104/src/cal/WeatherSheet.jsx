// Weather call: a manager calls off a day, the rest of a day, or delays the start. In the shared sheet
// (src/checks/Sheet.jsx). The rules, the save and the team notification stay in js/weather-days.js
// (window.hqWeatherData), the same ones the legacy dialog uses.
import React, { useEffect, useState } from 'react';
import * as m from 'motion/react-m';
import { Icon, Pills, Reveal } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { closeWeather, toast } from './sheets.js';

const W = () => window.hqWeatherData;
const SCOPES = [{ id: 'full', label: 'Whole day' }, { id: 'half', label: 'Rest of day' }, { id: 'delay', label: 'Delayed start' }];
const CHIP = { type: 'spring', stiffness: 520, damping: 34, mass: 0.6 };

export function WeatherSheet({ state }) {
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Each opening starts on today, the whole day, and the reason the last forecast suggests.
  useEffect(() => {
    if (!state.open) return;
    setF({ date: W().today(), scope: 'full', reason: W().guess(), start: '12:00', note: '' }); setErr(''); setBusy(false);
  }, [state.n]);

  const set = patch => { setErr(''); setF(o => Object.assign({}, o, patch)); };
  async function save() {
    if (!f || busy) return;
    const bad = W().check(f);
    if (bad) { setErr(bad); return; }
    setBusy(true);
    try { const res = await W().call(f); closeWeather(); toast(res.done); }
    catch (e) { setErr('Couldn’t call the weather day. ' + ((e && e.message) || 'Check your signal, then try again.')); }
    finally { setBusy(false); }
  }

  const footer = (
    <div className="rc-acts">
      <button type="button" className="rh-btn is-ghost" onClick={closeWeather}>Cancel</button>
      <button type="button" className="rh-btn is-primary" data-wx-save onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Call it'}</button>
    </div>
  );
  return (
    <Sheet open={state.open && !!f} title="Weather: call off or delay" onClose={closeWeather} footer={footer} className="ce-layer">
      {f && (
        <form className="rc-form ce-form" onSubmit={e => { e.preventDefault(); save(); }} noValidate>
          <label className="rc-field" htmlFor="wx-date"><span>Day</span>
            <input id="wx-date" type="date" value={f.date} onChange={e => set({ date: e.target.value })} />
          </label>
          <div className="rc-field"><span>How much</span>
            <Pills id="wx-scope" label="How much" value={f.scope} onChange={v => set({ scope: v })} options={SCOPES} />
          </div>
          <Reveal open={f.scope === 'delay'}>
            <label className="rc-field" htmlFor="wx-start"><span>Work starts at</span>
              <input id="wx-start" type="time" step={900} value={f.start} onChange={e => set({ start: e.target.value })} />
            </label>
          </Reveal>
          <div className="rc-field"><span id="wx-why-l">Why</span>
            <div className="ce-chips" role="radiogroup" aria-labelledby="wx-why-l">
              {W().REASONS.map(r => {
                const on = r[0] === f.reason;
                return (
                  <button key={r[0]} type="button" role="radio" aria-checked={on} className="ce-chip" data-r={r[0]} data-rc-autofocus={on ? '' : undefined} onClick={() => set({ reason: r[0] })}>
                    {on && <m.span layoutId="wx-reason" className="ce-chip-on" transition={CHIP} />}
                    <span>{r[1]}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <label className="rc-field" htmlFor="wx-note"><span>Note <em className="ce-opt">(optional)</em></span>
            <input id="wx-note" type="text" maxLength={140} value={f.note} placeholder="e.g. 32°F and icy until noon, jobs moved to Thursday" onChange={e => set({ note: e.target.value })} />
          </label>
          <p className="ce-help">Everyone gets a notification, and it shows on the dashboard and the calendar.</p>
          {err && <p className="rc-err" role="alert"><Icon name="alert-triangle" size={16} />{err}</p>}
          <button type="submit" hidden />
        </form>
      )}
    </Sheet>
  );
}
