// Dashboard weather card scene (css/wx-scene.css): fills the card from the same Open-Meteo forecast the
// Weather widget already loads, by wrapping hh36RenderForecast. Temperatures are °F like the rest of the widget.
(function(){
  'use strict';
  var CLOUD = null;
  function set(id, v){ var el = document.getElementById(id); if(el) el.textContent = v; }
  function ymd(s){ var p = String(s || '').split('-'); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : new Date(s); }
  function cond(code){
    if(typeof window.wh541WeatherCode === 'function') try{ return window.wh541WeatherCode(code); }catch(e){}
    return 'Weather';
  }
  function deg(v){ v = Math.round(Number(v)); return isFinite(v) ? v + '\u00b0' : '\u2014\u00b0'; }
  function render(payload){
    var card = document.getElementById('hqwx-card'); if(!card || !payload) return;
    var c = payload.current || {}, daily = payload.daily || {};
    var code = c.weather_code != null ? c.weather_code : c.weathercode;
    var label = String(payload.locationLabel || 'Durham').split(',')[0].trim();
    if(/^current/i.test(label) || !label) label = 'Near you';
    set('hqwx-place', label);
    set('hqwx-date', new Date().toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric' }));
    set('hqwx-temp', deg(c.temperature_2m));
    set('hqwx-cond', cond(code));
    var icon = document.getElementById('hqwx-icon');
    if(icon){
      if(CLOUD === null) CLOUD = icon.innerHTML;
      var n = Number(code), cloudy = n === 3 || n === 2;
      icon.innerHTML = (cloudy || typeof window.hhIcon !== 'function') ? CLOUD : window.hhIcon(typeof window.hh36WeatherIconName === 'function' ? window.hh36WeatherIconName(code) : 'w-cloud', 40);
    }
    var days = daily.time || [], maxs = daily.temperature_2m_max || [], mins = daily.temperature_2m_min || [], codes = daily.weather_code || [], rows = [];
    var ic = function(k){ return (typeof window.hh36WeatherIcon === 'function') ? window.hh36WeatherIcon(k, 18) : ''; };
    for(var i = 1; i <= 3; i++){
      var name = !days[i] ? '\u2014' : i === 1 ? 'Tomorrow' : ymd(days[i]).toLocaleDateString(undefined, { weekday:'long' });
      rows.push('<div><p class="hqwx-day"><span class="hqwx-dic" aria-hidden="true">' + ic(codes[i] != null ? codes[i] : code) + '</span>' + name + '</p><p class="hqwx-hl"><b>' + deg(maxs[i]) + '</b><span>' + deg(mins[i]) + '</span></p></div>');
    }
    var f = document.getElementById('hqwx-forecast');
    if(f) f.innerHTML = rows.join('<div class="hqwx-sep"></div>');
    card.setAttribute('aria-label', label + ', ' + cond(code) + ', ' + deg(c.temperature_2m));
  }
  var prior = window.hh36RenderForecast;
  window.hh36RenderForecast = function(payload){
    var r; if(typeof prior === 'function') r = prior.apply(this, arguments);
    try{ render(payload); }catch(e){ console.warn('weather card', e); }
    return r;
  };
  window.hqWxScene = { render: render };
})();
