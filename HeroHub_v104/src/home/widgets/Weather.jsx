// Work weather: what the sky means for outside work. The forecast itself is still fetched and cached by the legacy
// weather code (so it works with no signal); this card reads that and draws it. Each hour is a ring that fills with
// the chance of rain.
import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useWeather } from '../data/legacy.js';
import { Button, Card, Chip, Icon, Loading, Pills, Ring, SPRING, Ticker } from '../ui/index.jsx';

const deg = n => (isFinite(Number(n)) && n != null && n !== '' ? Math.round(Number(n)) + '\u00b0' : '\u2014');

// The one line a crew lead needs: is anything in the next few hours a problem for outside work?
function calls(w) {
  const out = [];
  if (w.alert) out.push([w.alert, 'warn']);
  if (isFinite(w.gust) && w.gust >= 25) out.push(['Gusts to ' + w.gust + ' mph', 'warn']);
  else if (isFinite(w.wind) && w.wind >= 20) out.push(['Wind ' + w.wind + ' mph', 'warn']);
  if (isFinite(Number(w.temp)) && Number(w.temp) <= 35) out.push(['Near freezing', 'warn']);
  if (!out.length) {
    const top = Math.max(0, ...w.hours.map(h => (isFinite(h.pop) ? h.pop : 0)));
    out.push([top < 30 ? 'Dry for the next ' + w.hours.length + ' hours' : 'Chance of rain up to ' + top + '%', top < 30 ? 'ok' : '']);
  }
  return out;
}

export function Weather({ area }) {
  const wx = useWeather();
  const [tab, setTab] = useState('hours');
  const [busy, setBusy] = useState(false);
  const w = wx && wx.model;
  // No forecast after a few seconds means the phone has none saved and could not fetch one: say so, with a way to retry.
  const [waited, setWaited] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWaited(true), 6000); return () => clearTimeout(t); }, []);
  function refresh() {
    if (busy || typeof window.hh541LoadOperationsWeather !== 'function') return;
    setBusy(true);
    Promise.resolve(window.hh541LoadOperationsWeather(true, false, true)).catch(() => false).then(() => setBusy(false));
  }
  return (
    <Card area={area} title="Work weather" icon="weather"
      action={w ? <Pills id="wx" label="Forecast" value={tab} onChange={setTab} options={[{ id: 'hours', label: 'Hours' }, { id: 'days', label: 'Days' }]} /> : null}>
      {!w ? (waited ? (
        <div className="rh-wx-none">
          <p>{navigator.onLine === false ? 'You\u2019re offline and this device has no saved forecast yet.' : 'The forecast hasn\u2019t loaded yet.'}</p>
          <Button kind="ghost" icon="refresh" busy={busy} onClick={refresh}>Try again</Button>
        </div>
      ) : <Loading rows={3} />) : (
        <>
          <div className="rh-hero">
            <Icon name={w.icon || 'weather'} size={52} className="rh-wx-ic" />
            <div className="rh-hero-text">
              <span className="rh-big"><Ticker value={Number(w.temp) || 0} format={n => Math.round(n) + '\u00b0'} /></span>
              <small>{[w.cond, 'High ' + deg(w.hi), 'Low ' + deg(w.lo)].filter(Boolean).join(' \u00b7 ')}</small>
            </div>
          </div>
          <div className="rh-wx-calls">{calls(w).map(c => <Chip key={c[0]} tone={c[1]}>{c[0]}</Chip>)}</div>
          <div className="rh-wx-body">
            <AnimatePresence mode="wait" initial={false}>
              {tab === 'hours' ? (
                <m.ul key="h" className="rh-wx-hours" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: SPRING }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
                  {w.hours.slice(0, 6).map(h => (
                    <li key={h.at}>
                      <small>{h.lab}</small>
                      <Ring value={isFinite(h.pop) ? h.pop : 0} max={100} size={40} stroke={4} color="var(--m-primary)" label={(isFinite(h.pop) ? h.pop : 0) + ' percent chance of rain at ' + h.at}>
                        <Icon name={h.icon || 'w-cloud'} size={18} />
                      </Ring>
                      <b>{deg(h.temp)}</b>
                      <em>{isFinite(h.pop) ? h.pop + '%' : ''}</em>
                    </li>
                  ))}
                </m.ul>
              ) : (
                <m.ul key="d" className="rh-wx-days" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: SPRING }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
                  {w.days.map(d => (
                    <li key={d.name}><small>{d.name}</small><Icon name={d.icon || 'w-cloud'} size={26} /><b>{deg(d.hi)}</b><em>{deg(d.lo)}</em></li>
                  ))}
                </m.ul>
              )}
            </AnimatePresence>
          </div>
          <p className="rh-wx-foot">
            <button type="button" className="rh-textbtn" onClick={() => { if (typeof window.hh41OpenWeatherSettings === 'function') window.hh41OpenWeatherSettings(); }}>{wx.sub}</button>
            <button type="button" className={'rh-mini' + (busy ? ' is-spin' : '')} onClick={refresh} aria-label="Refresh the forecast"><Icon name="refresh" size={16} /></button>
          </p>
        </>
      )}
    </Card>
  );
}
