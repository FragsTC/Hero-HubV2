// Work weather: what the sky means for outside work. The forecast itself is still fetched and cached by the legacy
// weather code (so it works with no signal); this card reads that and draws it.
// The panel at the top takes its colour from the sky right now: clear, partly cloudy, cloudy, fog, rain, snow or
// storms, by day, around sunrise and sunset, and at night. A slow sheen drifts across it (transform only, so the
// phone's graphics chip does the work); people who ask for less motion get a still panel.
import React, { useEffect, useState } from 'react';
import * as m from 'motion/react-m';
import { useWeather } from '../data/legacy.js';
import { Button, Card, Icon, Loading, SPRING, Ticker } from '../ui/index.jsx';
import { useSize } from '../sizes.jsx';

const num = n => (n == null || n === '' ? NaN : Number(n));
const deg = n => (isFinite(num(n)) ? Math.round(num(n)) + '\u00b0' : '\u2014');
const wetCode = c => { const n = Number(c); return (n >= 51 && n <= 67) || (n >= 80 && n <= 82) || (n >= 71 && n <= 77) || n === 85 || n === 86 || n >= 95; };

// Which sky to paint: [what it is doing, time of day].
export function scene(code, at) {
  const n = Number(code), h = (at || new Date()).getHours();
  const sky = n >= 95 ? 'storm' : ((n >= 71 && n <= 77) || n === 85 || n === 86) ? 'snow' : ((n >= 51 && n <= 67) || (n >= 80 && n <= 82)) ? 'rain'
    : (n === 45 || n === 48) ? 'fog' : n === 3 ? 'cloudy' : (n === 1 || n === 2) ? 'partly' : n === 0 ? 'clear' : 'cloudy';
  const tod = h >= 20 || h < 6 ? 'night' : h < 8 || h >= 17 ? 'edge' : 'day';
  return [sky, tod];
}
// What matters for outside work in the next few hours, worst first: [text, tone].
function calls(w) {
  const out = [];
  if (w.alert) out.push([w.alert, 'rain']);
  if (isFinite(w.gust) && w.gust >= 25) out.push(['Gusts to ' + w.gust + ' mph', 'wind']);
  else if (isFinite(w.wind) && w.wind >= 20) out.push(['Wind ' + w.wind + ' mph', 'wind']);
  if (isFinite(num(w.temp)) && num(w.temp) <= 35) out.push(['Near freezing', 'cold']);
  if (!out.length) {
    const top = Math.max(0, ...w.hours.map(h => (isFinite(h.pop) ? h.pop : 0)));
    out.push(top < 30 ? ['Dry for the next ' + w.hours.length + ' hours', 'ok'] : ['Rain chance up to ' + top + '%', 'rain']);
  }
  return out;
}

export function Weather({ area }) {
  const wx = useWeather();
  const size = useSize(area);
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
  const sc = w ? scene(w.code) : ['cloudy', 'day'];
  const hours = w ? w.hours.slice(0, size === 'l' ? 8 : 6) : [];
  const wind = w && isFinite(w.wind) ? 'Wind ' + w.wind + ' mph' + (isFinite(w.gust) && w.gust > w.wind ? ', gusts ' + w.gust : '') : '';
  return (
    <Card area={area} title="Work weather" icon="weather"
      action={w ? <button type="button" className={'rh-mini' + (busy ? ' is-spin' : '')} onClick={refresh} aria-label="Refresh the forecast"><Icon name="refresh" size={16} /></button> : null}>
      {!w ? (waited ? (
        <div className="rh-wx-none">
          <p>{navigator.onLine === false ? 'You\u2019re offline and this device has no saved forecast yet.' : 'The forecast hasn\u2019t loaded yet.'}</p>
          <Button kind="ghost" icon="refresh" busy={busy} onClick={refresh}>Try again</Button>
        </div>
      ) : <Loading rows={3} />) : (
        <div className="rh-wx">
          <div className={'rh-wx-sky is-' + sc[0] + ' is-' + sc[1]} data-rh-sky={sc.join(' ')}>
            <span className="rh-wx-sheen" aria-hidden="true" />
            <div className="rh-wx-now">
              <span className="rh-wx-temp"><Ticker value={num(w.temp) || 0} format={n => Math.round(n) + '\u00b0'} /></span>
              <m.span className="rh-wx-big" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING}><Icon name={w.icon || 'weather'} size={56} /></m.span>
            </div>
            <div className="rh-wx-cond"><b>{w.cond}</b><small>{['High ' + deg(w.hi), 'Low ' + deg(w.lo), wind].filter(Boolean).join(' \u00b7 ')}</small></div>
            <ul className="rh-wx-calls">{calls(w).map(c => <li key={c[0]} className={'is-' + c[1]}><i />{c[0]}</li>)}</ul>
          </div>
          <div className="rh-wx-more">
            {hours.length > 0 && (
              <section aria-label={'Next ' + hours.length + ' hours'}>
                <h3 className="rh-sub">Next {hours.length} hours<span>Rain chance</span></h3>
                <ul className="rh-wx-hours" style={{ '--n': hours.length }}>
                  {hours.map((h, i) => {
                    const pop = isFinite(h.pop) ? h.pop : 0, risk = pop >= 50 ? 'hi' : pop >= 30 ? 'mid' : 'lo';
                    return (
                      <m.li key={h.at} className={'is-' + risk + (i === 0 ? ' is-now' : '')} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={Object.assign({}, SPRING, { delay: 0.03 * i })}
                        aria-label={h.lab + ', ' + deg(h.temp) + ', ' + pop + ' percent chance of rain'}>
                        <small>{h.lab}</small><Icon name={h.icon || 'w-cloud'} size={22} /><b>{deg(h.temp)}</b><em>{pop}%</em>
                      </m.li>
                    );
                  })}
                </ul>
              </section>
            )}
            {size !== 's' && w.days.length > 0 && (
              <section aria-label={'Next ' + w.days.length + ' days'}>
                <h3 className="rh-sub">Next {w.days.length} days</h3>
                <ul className="rh-wx-days">
                  {w.days.map(d => (
                    <li key={d.name} className={wetCode(d.code) ? 'is-wet' : ''}><small>{d.name}</small><Icon name={d.icon || 'w-cloud'} size={22} />
                      <span>{wetCode(d.code) ? <em>{Number(d.code) >= 95 ? 'Storms' : (Number(d.code) >= 71 && Number(d.code) <= 77) || Number(d.code) === 85 || Number(d.code) === 86 ? 'Snow' : 'Rain'}</em> : null}</span>
                      <b>{deg(d.hi)}</b><i>{deg(d.lo)}</i></li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <button type="button" className="rh-textbtn rh-wx-foot" onClick={() => { if (typeof window.hh41OpenWeatherSettings === 'function') window.hh41OpenWeatherSettings(); }}>{wx.sub}</button>
        </div>
      )}
    </Card>
  );
}
