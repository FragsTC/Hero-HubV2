// Hero HQ weather data for Home. The weather loader (js/app.js hh541LoadOperationsWeather: Open-Meteo, or the National
// Weather Service via js/weather-nws.js, cached as 'wh-ops-weather-cache') hands each forecast to paint(); this file
// keeps the latest one, turns it into a plain model (now, an alert when rain, snow or storms are likely in the next
// 12 hours, the next 8 hours, the next 4 days) and says hq:weather. The Work weather card (React, src/home) reads it
// through hqWeatherCard.current(), model() and sub(). Nothing is drawn here.
(function(){
  'use strict';
  function num(v){ v = Number(v); return v === v && v != null && isFinite(v) ? v : NaN; }
  function iconName(code){
    if(typeof window.hh36WeatherIconName === 'function') return window.hh36WeatherIconName(code);
    var n = Number(code);
    if(n === 0) return 'w-clear'; if(n === 1 || n === 2) return 'w-partly'; if(n === 45 || n === 48) return 'w-fog';
    if((n >= 51 && n <= 67) || (n >= 80 && n <= 82)) return 'w-rain'; if((n >= 71 && n <= 77) || n === 85 || n === 86) return 'w-snow';
    if(n >= 95) return 'w-storm'; return 'w-cloud';
  }
  // Clear or partly cloudy hours after dark show the moon.
  function hourIcon(code, t){
    var h = new Date(t).getHours(), n = Number(code);
    return (h >= 19 || h < 6) && (n === 0 || n === 1 || n === 2) ? 'moon' : iconName(code);
  }
  function condition(code){
    if(typeof window.wh541WeatherCode === 'function') try{ return window.wh541WeatherCode(code); }catch(e){}
    return 'Weather';
  }
  function hourText(t){ var d = new Date(t); return isNaN(d.getTime()) ? '—' : d.toLocaleTimeString('en-US', { hour: 'numeric' }); }
  function dayText(iso){ var d = new Date(String(iso).slice(0, 10) + 'T12:00:00'); return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { weekday: 'short' }); }
  function place(p){
    var l = String((p && p.locationLabel) || '').trim();
    if(!l || /^current (weather )?location$/i.test(l)) return 'Near you';
    return l.split(',')[0].trim() || 'Near you';
  }
  function age(ts){
    if(!ts) return '';
    var m = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if(m < 1) return 'just now';
    if(m < 60) return m + ' min ago';
    var h = Math.round(m / 60); return h < 24 ? h + (h === 1 ? ' hour' : ' hours') + ' ago' : 'over a day ago';
  }
  function wet(code){ var n = Number(code); return n >= 95 ? 'Storms' : ((n >= 71 && n <= 77) || n === 85 || n === 86) ? 'Snow' : 'Rain'; }

  // Everything the card shows, worked out from the forecast payload.
  function model(p){
    var c = p.current || {}, H = p.hourly || {}, D = p.daily || {};
    var code = c.weather_code != null ? c.weather_code : c.weathercode;
    var times = H.time || [], now = Date.now(), first = -1;
    for(var i = 0; i < times.length; i++){
      var t = new Date(times[i]).getTime(); if(isNaN(t)) continue;
      if(t <= now && now < t + 3600000){ first = i; break; }
      if(t > now){ first = i; break; }
    }
    var hours = [], i0 = first;
    if(i0 >= 0) for(var k = i0; k < times.length && hours.length < 8; k++){
      var isNow = k === i0, hc = H.weather_code ? H.weather_code[k] : null;
      hours.push({
        lab: isNow ? 'Now' : hourText(times[k]),
        at: hourText(times[k]),
        code: isNow && code != null ? code : hc,
        icon: hourIcon(isNow && code != null ? code : hc, times[k]),
        temp: isNow && isFinite(num(c.temperature_2m)) ? c.temperature_2m : (H.temperature_2m || [])[k],
        pop: Math.round(num((H.precipitation_probability || [])[k]))
      });
    }
    // Rain likely: the first hour in the next 12 at 50% or more.
    var alert = null;
    if(i0 >= 0) for(var j = i0; j < times.length && j < i0 + 12; j++){
      if(num((H.precipitation_probability || [])[j]) >= 50){
        alert = wet((H.weather_code || [])[j] != null ? H.weather_code[j] : code) + ' likely ' + (j === i0 ? 'now' : 'from ' + hourText(times[j]));
        break;
      }
    }
    var peak = null;
    hours.forEach(function(h, n){ if(isFinite(h.pop) && (!peak || h.pop > peak.pop)) peak = { pop: h.pop, at: n === 0 ? 'now' : 'at ' + h.at }; });
    var wind = Math.round(num(c.wind_speed_10m != null ? c.wind_speed_10m : c.windspeed_10m));
    var gust = i0 >= 0 ? Math.round(num((H.wind_gusts_10m || [])[i0])) : NaN;
    var days = [], dt = D.time || [];
    for(var d = 1; d < dt.length && days.length < 4; d++){
      var dc = (D.weather_code || [])[d];
      days.push({ name: dayText(dt[d]), code: dc, icon: iconName(dc), hi: (D.temperature_2m_max || [])[d], lo: (D.temperature_2m_min || [])[d] });
    }
    return {
      place: place(p), saved: p.savedAt, code: code, cond: condition(code),
      icon: hourIcon(code, now), temp: c.temperature_2m,
      hi: (D.temperature_2m_max || [])[0], lo: (D.temperature_2m_min || [])[0],
      wind: wind, gust: gust, alert: alert, peak: peak, hours: hours, days: days
    };
  }

  function sub(p, offline){
    if(!p) return offline ? (navigator.onLine === false ? 'You’re offline' : 'Weather unavailable') : 'Loading…';
    var a = age(p.savedAt);
    return place(p) + (offline ? ', Offline, saved ' + (a || 'earlier') : a ? ', Updated ' + a : '');
  }

  // The latest forecast the loader handed over (null with offline: true when it could not load).
  var last = { p: null, offline: false, set: false };
  function paint(p, offline){
    last = { p: p || null, offline: !!offline, set: true };
    try{ document.dispatchEvent(new CustomEvent('hq:weather')); }catch(e){}
  }

  // The latest forecast, else the one saved on this device.
  function current(){
    if(last.set) return last;
    var w = null; try{ w = JSON.parse(localStorage.getItem('wh-ops-weather-cache') || 'null'); }catch(e){}
    return { p: w && w.current ? w : null, offline: false };
  }
  window.hqWeatherCard = { model: model, paint: paint, sub: sub, current: current };
})();
