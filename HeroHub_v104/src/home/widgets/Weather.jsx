// Work weather: what the sky means for outside work. The forecast itself is still fetched and cached by the legacy
// weather code (so it works with no signal); this card reads that and draws it.
// Top to bottom: a switch between the service areas, a banner in the colour of the sky right now (place, temperature,
// high and low, and three stat pills: wind, humidity, rain), the next hours from Now, and the days ahead with a bar
// showing each day's low-to-high range. On a wide card the banner sits beside the hours and days.
// The banner colour follows the sky and the time of day (scene()). Nothing loops.
import React, { useEffect, useState } from 'react';
import * as m from 'motion/react-m';
import { setWeatherPlace, snack, useWeather, WX_PLACES } from '../data/legacy.js';
import { Button, Card, Icon, Loading, Pills, SPRING, Ticker } from '../ui/index.jsx';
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

// One stat pill on the banner: a thin line icon, the figure, and what it is.
const Stat = ({ d, label, children }) => (
  <li><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
    <span><b>{children}</b><small>{label}</small></span></li>
);
const WIND = 'M3 9h10.5a2.5 2.5 0 1 0-2.4-3.2M3 14h15a2.5 2.5 0 1 1-2.4 3.2M3 19h6';
const DROP = 'M12 3.5c3.2 3.6 5.5 6.6 5.5 9.6a5.5 5.5 0 0 1-11 0c0-3 2.3-6 5.5-9.6Z';
const HUMID = 'M12 3.5c3.2 3.6 5.5 6.6 5.5 9.6a5.5 5.5 0 0 1-11 0c0-3 2.3-6 5.5-9.6ZM9.5 14.5a2.6 2.6 0 0 0 2.5 2';
const RAIN = 'M7 15.5a4.2 4.2 0 0 1 .6-8.3 5.3 5.3 0 0 1 10.1 1.4A3.5 3.5 0 0 1 17 15.5M9 18.5l-.8 2M13 18.5l-.8 2M17 18.5l-.8 2';
const wetWord = c => { const n = Number(c); return n >= 95 ? 'Storms' : (n >= 71 && n <= 77) || n === 85 || n === 86 ? 'Snow' : 'Rain'; };

export function Weather({ area }) {
  const wx = useWeather();
  const size = useSize(area);
  const [busy, setBusy] = useState(false);
  const [going, setGoing] = useState('');     // the place being switched to, so its pill lights at once
  const w = wx && wx.model;
  // No forecast after a few seconds means the phone has none saved and could not fetch one: say so, with a way to retry.
  const [waited, setWaited] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWaited(true), 6000); return () => clearTimeout(t); }, []);
  function refresh() {
    if (busy || typeof window.hh541LoadOperationsWeather !== 'function') return;
    setBusy(true);
    // A tap is a manual retry: it asks the weather service even while automatic tries are resting after a failure.
    // If that fails too, say so, and when the next automatic try is.
    Promise.resolve(window.hh541LoadOperationsWeather(true, false, true)).catch(() => false).then((ok) => {
      setBusy(false);
      if (ok !== false) return;
      const t = typeof window.hhWeatherNextTry === 'function' ? window.hhWeatherNextTry() : 0;
      snack(navigator.onLine === false ? 'You’re offline. The weather updates when you reconnect.'
        : 'Still couldn’t reach the weather service.' + (t ? ' Next automatic try at ' + new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + '.' : ' Try again in a minute.'), { kind: 'error' });
    });
  }
  function pickPlace(id) {
    const place = WX_PLACES.find(x => x.id === id);
    if (!place || busy) return;
    setGoing(id); setBusy(true);
    setWeatherPlace(place).then(() => { setBusy(false); setGoing(''); });
  }
  const settings = () => { if (typeof window.hh41OpenWeatherSettings === 'function') window.hh41OpenWeatherSettings(); };
  const sc = w ? scene(w.code) : ['cloudy', 'day'];
  const hours = w ? w.hours.slice(0, size === 's' ? 5 : size === 'm' ? 6 : 8) : [];
  const nowIcon = w ? (sc[1] === 'day' && w.icon === 'moon' ? 'w-clear' : sc[1] !== 'day' && w.icon === 'w-clear' ? 'moon' : (w.icon || 'weather')) : '';
  // Today's own icon is the daytime one: the row stands for the whole day.
  const days = w ? [{ name: 'Today', code: w.code, icon: nowIcon === 'moon' ? 'w-clear' : nowIcon, hi: w.hi, lo: w.lo }].concat(w.days).slice(0, size === 's' ? 3 : 5) : [];
  const los = days.map(d => num(d.lo)).filter(isFinite), his = days.map(d => num(d.hi)).filter(isFinite);
  const min = Math.min(...los, ...his), span = Math.max(1, Math.max(...his, ...los) - min);
  const top = w ? Math.max(0, ...w.hours.map(h => (isFinite(h.pop) ? h.pop : 0))) : 0;
  const call = w ? calls(w)[0] : null;
  const anyPop = hours.some(h => isFinite(h.pop) && h.pop >= 30);
  const here = going || (w && w.place) || '';
  const places = WX_PLACES.some(x => x.id === here) || !here || here === 'Near you' ? WX_PLACES : [{ id: here }].concat(WX_PLACES);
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
          <div className="rh-wx-bar"><Pills id={'wx-' + area} label="Forecast for" options={places.map(x => ({ id: x.id, label: x.id }))} value={here} onChange={pickPlace} /></div>
          <div className={'rh-wx-sky is-' + sc[0] + ' is-' + sc[1]} data-rh-sky={sc.join(' ')}>
            <div className="rh-wx-place">
              <span><Icon name="map-point" size={15} /><b>{w.place || 'Your area'}</b><i>Now</i></span>
              <m.span className="rh-wx-big" key={nowIcon} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING}><Wx name={nowIcon} size={44} stars /></m.span>
            </div>
            <div className="rh-wx-now">
              <span className="rh-wx-temp"><Ticker value={num(w.temp) || 0} format={n => Math.round(n) + '\u00b0'} /></span>
              <div className="rh-wx-cond"><b>{w.cond}</b><small>High {deg(w.hi)} · Low {deg(w.lo)}</small></div>
            </div>
            {call && <p className={'rh-wx-call is-' + call[1]}><i />{call[0]}</p>}
            <ul className="rh-wx-cues" aria-label="Right now">
              <Stat d={WIND} label={isFinite(w.gust) && w.gust > w.wind + 4 ? 'Gusts ' + w.gust : 'Wind'}>{isFinite(w.wind) ? w.wind + ' mph' : '\u2014'}</Stat>
              <Stat d={HUMID} label="Humidity">{isFinite(wx.humidity) ? wx.humidity + '%' : '\u2014'}</Stat>
              <Stat d={RAIN} label={w.peak && top >= 30 ? 'Rain ' + String(w.peak.at).replace(/^at /, '') : 'Rain'}>{top}%</Stat>
            </ul>
          </div>
          <div className="rh-wx-more">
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
            <ul className="rh-wx-days" aria-label="The days ahead">
              {days.map(d => {
                const lo = num(d.lo), hi = num(d.hi), ok = isFinite(lo) && isFinite(hi);
                return (
                  <li key={d.name} className={wetCode(d.code) ? 'is-wet' : ''} aria-label={d.name + ': low ' + deg(d.lo) + ', high ' + deg(d.hi) + (wetCode(d.code) ? ', ' + wetWord(d.code).toLowerCase() : '')}>
                    <b>{d.name}</b><Wx name={d.icon || 'w-cloud'} size={22} /><i>{deg(d.lo)}</i>
                    <span className="rh-wx-range" aria-hidden="true">{ok && <span style={{ left: ((lo - min) / span) * 100 + '%', width: Math.max(8, ((hi - lo) / span) * 100) + '%' }} />}</span>
                    <b>{deg(d.hi)}</b>
                  </li>
                );
              })}
            </ul>
            <button type="button" className="rh-textbtn rh-wx-foot" onClick={settings}>{wx.sub} · Change</button>
          </div>
        </div>
      )}
    </Card>
  );
}
