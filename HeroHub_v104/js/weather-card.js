// Hero HQ Weather card (css/weather-card.css). One plain card, drawn from the forecast the weather loader already
// keeps (js/app.js hh541LoadOperationsWeather: Open-Meteo, or the National Weather Service via js/weather-nws.js,
// cached as 'wh-ops-weather-cache'):
//   - now: a big thin temperature, the condition with its Solar w-* icon, today's high and low, wind and gusts;
//   - an amber strip only when rain (or snow, or storms) is likely in the next 12 hours: "Rain likely from 2 PM";
//   - the next 8 hours: time, icon, temperature and rain chance (blue at 50% or more). Swipes sideways on phones,
//     two rows of four in a narrow dashboard tile, one row when there's room;
//   - the next 4 days.
// The dashboard widget (#ops-weather-card in index.html) is painted by paint(); the phone dashboard (js/mob-dash.js)
// puts the same card in At a glance with html(). Rain risk, drone and Good to work are still worked out in js/app.js
// but not shown here.
(function(){
  'use strict';
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 22) : ''; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v){ v = Number(v); return v === v && v != null && isFinite(v) ? v : NaN; }
  function deg(v){ v = Math.round(num(v)); return isFinite(v) ? v + '°' : '—°'; }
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
    return place(p) + (offline ? ' · Offline, saved ' + (a || 'earlier') : a ? ' · Updated ' + a : '');
  }

  function body(p, offline){
    if(!p){
      if(!offline) return '<div class="hqw-skel" aria-hidden="true"><span></span><span></span><span></span></div><p class="hqw-sr">Loading weather</p>';
      return '<div class="hqw-empty"><b>Couldn’t load the weather</b><span>' + (navigator.onLine === false ? 'You’re offline. Weather comes back when you reconnect.' : 'The weather service didn’t answer. Check your signal, then try again.') + '</span>'
        + '<button type="button" class="btn-secondary" data-hqw="refresh">Try Again</button></div>';
    }
    var m = model(p), out = '';
    var hl = [isFinite(Math.round(num(m.hi))) ? 'High ' + deg(m.hi) : '', isFinite(Math.round(num(m.lo))) ? 'Low ' + deg(m.lo) : ''].filter(Boolean).join(' · ');
    var wl = isFinite(m.wind) ? 'Wind ' + m.wind + ' mph' + (isFinite(m.gust) && m.gust > m.wind ? ' · gusts ' + m.gust : '') : '';
    out += '<div class="hqw-now">'
      + '<div class="hqw-temp">' + esc(deg(m.temp)) + '</div>'
      + '<div class="hqw-nowtx"><div class="hqw-cond"><span class="hqw-ic" aria-hidden="true">' + ic(m.icon, 22) + '</span><span>' + esc(m.cond) + '</span></div>'
      + (hl ? '<div class="hqw-meta">' + hl + '</div>' : '') + (wl ? '<div class="hqw-meta">' + wl + '</div>' : '') + '</div></div>';
    if(m.alert) out += '<div class="hqw-alert" role="status"><i aria-hidden="true"></i><span>' + esc(m.alert) + '</span></div>';
    if(m.hours.length){
      var pk = m.peak && m.peak.pop >= 20 ? 'Peak ' + m.peak.pop + '% ' + m.peak.at : 'No rain expected';
      out += '<div class="hqw-hrs"><div class="hqw-hrs-head"><span>Next ' + m.hours.length + ' hours</span><span>' + esc(pk) + '</span></div>'
        + '<ul class="hqw-strip" aria-label="Next ' + m.hours.length + ' hours" tabindex="0">' + m.hours.map(function(h, n){
          var hi = isFinite(h.pop) && h.pop >= 50, pop = isFinite(h.pop) ? h.pop + '%' : '—';
          return '<li class="hqw-h' + (n === 0 ? ' is-now' : '') + '" aria-label="' + esc(h.lab + ', ' + deg(h.temp) + ', ' + condition(h.code) + ', ' + (isFinite(h.pop) ? h.pop + '% chance of rain' : 'rain chance unknown')) + '">'
            + '<span class="t" aria-hidden="true">' + esc(h.lab) + '</span><span class="i" aria-hidden="true">' + ic(h.icon, 22) + '</span>'
            + '<span class="v" aria-hidden="true">' + esc(deg(h.temp)) + '</span><span class="p' + (hi ? ' is-hi' : '') + '" aria-hidden="true">' + pop + '</span></li>';
        }).join('') + '</ul></div>';
    }
    if(m.days.length){
      out += '<ul class="hqw-days" aria-label="Next ' + m.days.length + ' days">' + m.days.map(function(d){
        return '<li aria-label="' + esc(d.name + ', ' + condition(d.code) + ', high ' + deg(d.hi) + ', low ' + deg(d.lo)) + '">'
          + '<span class="t" aria-hidden="true">' + esc(d.name) + '</span><span class="i" aria-hidden="true">' + ic(d.icon, 22) + '</span>'
          + '<span class="v" aria-hidden="true">' + esc(deg(d.hi)) + '</span><span class="l" aria-hidden="true">' + esc(deg(d.lo)) + '</span></li>';
      }).join('') + '</ul>';
    }
    return out;
  }

  function head(p, offline, id){
    return '<div class="hqw-head"><div class="hqw-title"><h3' + (id ? ' id="' + id + '"' : '') + '>Weather</h3><p class="hqw-sub">' + esc(sub(p, offline)) + '</p></div>'
      + '<div class="hqw-actions"><button type="button" class="hqw-btn" data-hqw="loc" aria-label="Change weather location" title="Change weather location">' + ic('settings', 20) + '</button>'
      + '<button type="button" class="hqw-btn is-tint" data-hqw="refresh" aria-label="Update weather" title="Update weather">' + ic('refresh', 20) + '</button></div></div>';
  }

  // The whole card as markup (the phone dashboard). opts.strip: the hours scroll sideways.
  function html(p, opts){
    opts = opts || {};
    return '<section class="hqw' + (opts.strip ? ' is-strip' : '') + (opts.cls ? ' ' + opts.cls : '') + '" aria-labelledby="' + (opts.id || 'hqw-m-title') + '">'
      + head(p, opts.offline, opts.id || 'hqw-m-title') + '<div class="hqw-body">' + body(p, opts.offline) + '</div></section>';
  }

  // The dashboard widget: its header is in index.html (a manager's Weather call button sits in it).
  var last = { p: null, offline: false, set: false };
  function paint(p, offline){
    last = { p: p || null, offline: !!offline, set: true };
    var card = document.getElementById('ops-weather-card'); if(!card) return;
    var s = card.querySelector('.hqw-sub'), b = card.querySelector('.hqw-body');
    if(s) s.textContent = sub(p, offline);
    if(b){
      var strip = b.querySelector('.hqw-strip'), x = strip ? strip.scrollLeft : 0;
      b.innerHTML = body(p, offline);
      var ns = b.querySelector('.hqw-strip'); if(ns && x) ns.scrollLeft = x;
    }
    b = card.querySelector('.hqw-body'); if(b) b.setAttribute('aria-busy', p || offline ? 'false' : 'true');
    try{ document.dispatchEvent(new CustomEvent('hq:weather')); }catch(e){}
  }

  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-hqw]'); if(!b) return;
    var a = b.getAttribute('data-hqw');
    if(a === 'loc'){ if(typeof window.hh41OpenWeatherSettings === 'function') window.hh41OpenWeatherSettings(); }
    else if(a === 'refresh'){
      if(typeof window.hh541LoadOperationsWeather !== 'function') return;
      // A tap is a manual retry: it asks the weather service even while automatic tries are resting after a failure.
      // If that fails too, say so, and when the next automatic try is.
      if(b.classList.contains('is-busy')) return;
      [].forEach.call(document.querySelectorAll('[data-hqw="refresh"]'), function(x){ x.classList.add('is-busy'); x.setAttribute('aria-busy', 'true'); });
      Promise.resolve(window.hh541LoadOperationsWeather(true, false, true)).catch(function(){ return false; }).then(function(ok){
        [].forEach.call(document.querySelectorAll('[data-hqw="refresh"]'), function(x){ x.classList.remove('is-busy'); x.removeAttribute('aria-busy'); });
        if(ok !== false) return;
        var t = typeof window.hhWeatherNextTry === 'function' ? window.hhWeatherNextTry() : 0;
        var msg = navigator.onLine === false ? 'You’re offline. The weather updates when you reconnect.'
          : 'Still couldn’t reach the weather service.' + (t ? ' Next automatic try at ' + new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + '.' : ' Try again in a minute.');
        if(typeof window.hhSnack === 'function') window.hhSnack(msg, { kind: 'error' });
      });
    }
  });

  // What the dashboard card last showed (the phone dashboard draws the same), else the saved forecast.
  function current(){
    if(last.set) return last;
    var w = null; try{ w = JSON.parse(localStorage.getItem('wh-ops-weather-cache') || 'null'); }catch(e){}
    return { p: w && w.current ? w : null, offline: false };
  }
  window.hqWeatherCard = { model: model, html: html, paint: paint, sub: sub, current: current };
})();
