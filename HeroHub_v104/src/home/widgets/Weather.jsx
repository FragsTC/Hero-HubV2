// Work weather: what the sky means for outside work. The forecast itself is still fetched and cached by the legacy
// weather code (so it works with no signal); this card reads that and draws it.
// One compact module at the top: place, temperature and conditions, the cues that matter outside (wind, rain, high
// and low) and the next hours from Now. A plain list of days sits under it, or beside it on a wide card.
// The module takes one calm colour from the sky right now (clear, cloudy, rain, storms; day, dusk or night). Nothing
// loops, and there is no glow or texture on it any more.
import React, { useEffect, useState } from 'react';
import * as m from 'motion/react-m';
import { useWeather } from '../data/legacy.js';
import { Button, Card, Icon, Loading, SPRING, Ticker } from '../ui/index.jsx';
import { useSize } from '../sizes.jsx';

const num = n => (n == null || n === '' ? NaN : Number(n));
const deg = n => (isFinite(num(n)) ? Math.round(num(n)) + '\u00b0' : '\u2014');
const wetCode = c => { const n = Number(c); return (n >= 51 && n <= 67) || (n >= 80 && n <= 82) || (n >= 71 && n <= 77) || n === 85 || n === 86 || n >= 95; };

// Roughly when the sun comes up and goes down today, in clock hours, for the Triangle (36 N). The forecast feed has
// no sunrise or sunset in it, and this only picks a colour, so a formula good to a quarter hour is plenty.
function sunTimes(d) {
  const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  const light = 12 + 2.45 * Math.sin((2 * Math.PI * (doy - 80)) / 365);
  const std = Math.max(new Date(d.getFullYear(), 0, 1).getTimezoneOffset(), new Date(d.getFullYear(), 6, 1).getTimezoneOffset());
  const noon = 12.25 + (d.getTimezoneOffset() < std ? 1 : 0);
  return [noon - light / 2, noon + light / 2];
}
// Which sky to paint: [what it is doing, time of day]. "edge" is the 40 minutes either side of sunrise and sunset.
export function scene(code, at) {
  const n = Number(code), d = at || new Date(), h = d.getHours() + d.getMinutes() / 60, sun = sunTimes(d);
  const sky = n >= 95 ? 'storm' : ((n >= 71 && n <= 77) || n === 85 || n === 86) ? 'snow' : ((n >= 51 && n <= 67) || (n >= 80 && n <= 82)) ? 'rain'
    : (n === 45 || n === 48) ? 'fog' : n === 3 ? 'cloudy' : (n === 1 || n === 2) ? 'partly' : n === 0 ? 'clear' : 'cloudy';
  const edge = Math.abs(h - sun[0]) <= 0.67 || Math.abs(h - sun[1]) <= 0.67;
  return [sky, edge ? 'edge' : h < sun[0] || h > sun[1] ? 'night' : 'day'];
}
// A thin crescent with two small stars, drawn here so the night icon is as light as the rest of the panel.
function Moon({ size = 22, stars }) {
  return (
    <span className="rh-ic rh-moon" aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={size > 30 ? 1.1 : 1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M19.6 14.9A8.2 8.2 0 0 1 9.1 4.4a8.2 8.2 0 1 0 10.5 10.5Z" fill="currentColor" fillOpacity=".14" />
        {stars && <><path d="M17.2 4.2v2.2M16.1 5.3h2.2" /><circle cx="20.4" cy="9.3" r=".5" fill="currentColor" stroke="none" /></>}
      </svg>
    </span>
  );
}
const Wx = ({ name, size, stars }) => (name === 'moon' ? <Moon size={size} stars={stars} /> : <Icon name={name || 'w-cloud'} size={size} />);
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

// Small line icons for the cues, drawn here so they match the thin moon.
const Cue = ({ d, children }) => (
  <li><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>{children}</li>
);
const WIND = 'M3 9h10.5a2.5 2.5 0 1 0-2.4-3.2M3 14h15a2.5 2.5 0 1 1-2.4 3.2M3 19h6';
const DROP = 'M12 3.5c3.2 3.6 5.5 6.6 5.5 9.6a5.5 5.5 0 0 1-11 0c0-3 2.3-6 5.5-9.6Z';
const TEMP = 'M12 4v9.5M9.5 6.5a2.5 2.5 0 0 1 5 0v7.2a4 4 0 1 1-5 0Z';
const wetWord = c => { const n = Number(c); return n >= 95 ? 'Storms' : (n >= 71 && n <= 77) || n === 85 || n === 86 ? 'Snow' : 'Rain'; };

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
  const settings = () => { if (typeof window.hh41OpenWeatherSettings === 'function') window.hh41OpenWeatherSettings(); };
  const sc = w ? scene(w.code) : ['cloudy', 'day'];
  const hours = w ? w.hours.slice(0, size === 's' ? 4 : size === 'm' ? 6 : 8) : [];
  const days = w ? [{ name: 'Today', code: w.code, icon: sc[1] === 'day' ? (w.icon === 'moon' ? 'w-clear' : w.icon) : (w.icon === 'w-clear' ? 'moon' : w.icon), hi: w.hi, lo: w.lo, cond: w.cond }]
    .concat(w.days).slice(0, size === 's' ? 3 : 5) : [];
  const top = w ? Math.max(0, ...w.hours.map(h => (isFinite(h.pop) ? h.pop : 0))) : 0;
  const call = w ? calls(w)[0] : null;
  const anyPop = hours.some(h => isFinite(h.pop) && h.pop >= 30);
  const icon = w ? (sc[1] === 'day' && w.icon === 'moon' ? 'w-clear' : sc[1] !== 'day' && w.icon === 'w-clear' ? 'moon' : (w.icon || 'weather')) : '';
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
            <div className="rh-wx-place">
              <button type="button" onClick={settings} aria-label={'Forecast for ' + (w.place || 'your area') + '. Change the location.'}><Icon name="map-point" size={15} />{w.place || 'Your area'}</button>
              <m.span className="rh-wx-big" key={icon} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING}><Wx name={icon} size={40} stars /></m.span>
            </div>
            <div className="rh-wx-now">
              <span className="rh-wx-temp"><Ticker value={num(w.temp) || 0} format={n => Math.round(n) + '\u00b0'} /></span>
              <div className="rh-wx-cond"><b>{w.cond}</b>{call && <small className={'is-' + call[1]}><i />{call[0]}</small>}</div>
            </div>
            <div className="rh-wx-mid">
              <ul className="rh-wx-cues" aria-label="Right now">
                <Cue d={WIND}>{isFinite(w.wind) ? w.wind + ' mph' : 'No wind data'}{isFinite(w.gust) && w.gust > w.wind + 4 ? <em> gusts {w.gust}</em> : null}</Cue>
                <Cue d={DROP}>{top}% rain{w.peak && top >= 30 ? <em> {w.peak.at}</em> : null}</Cue>
                <Cue d={TEMP}>{deg(w.hi)} / {deg(w.lo)}</Cue>
              </ul>
              {hours.length > 0 && (
                <ul className="rh-wx-hours" style={{ '--n': hours.length }} aria-label={'Next ' + hours.length + ' hours'}>
                  {hours.map((h, i) => {
                    const pop = isFinite(h.pop) ? h.pop : 0, risk = pop >= 50 ? 'hi' : pop >= 30 ? 'mid' : 'lo';
                    return (
                      <m.li key={h.at} className={'is-' + risk + (i === 0 ? ' is-now' : '')} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={Object.assign({}, SPRING, { delay: 0.03 * i })}
                        aria-label={h.lab + ', ' + deg(h.temp) + ', ' + pop + ' percent chance of rain'}>
                        <small>{h.lab}</small><Wx name={h.icon} size={22} /><b>{deg(h.temp)}</b>{anyPop && <em>{pop >= 30 ? pop + '%' : '\u00a0'}</em>}
                      </m.li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
          <div className="rh-wx-more">
            <ul className="rh-wx-days" aria-label="The days ahead">
              {days.map((d, i) => (
                <li key={d.name} className={wetCode(d.code) ? 'is-wet' : ''}>
                  <span><b>{d.name}</b><small>{i === 0 ? d.cond : wetCode(d.code) ? wetWord(d.code) : Number(d.code) === 3 ? 'Cloudy' : Number(d.code) === 0 ? 'Clear' : 'Some cloud'}</small></span>
                  <Wx name={d.icon || 'w-cloud'} size={24} />
                  <b>{deg(d.hi)}</b><i>{deg(d.lo)}</i>
                </li>
              ))}
            </ul>
            <button type="button" className="rh-textbtn rh-wx-foot" onClick={settings}>{wx.sub}</button>
          </div>
        </div>
      )}
    </Card>
  );
}
