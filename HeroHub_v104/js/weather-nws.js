// Backup weather source: the US National Weather Service (api.weather.gov: free, no key). Used when Open-Meteo is down
// or overloaded. Returns the same shape as the Open-Meteo forecast the weather widget reads, so the widget works
// unchanged: current, hourly (time, temperature_2m, weather_code, precipitation_probability, wind_gusts_10m) and
// 5 days of daily (time, temperature_2m_max/min, weather_code, wind_speed_10m_max, wind_gusts_10m_max).
(function(){
  'use strict';
  // NWS gives words ("Chance Showers And Thunderstorms"); the widget speaks WMO weather codes.
  function code(text){
    var t = String(text || '').toLowerCase();
    if(/thunder|t-storm/.test(t)) return 95;
    if(/snow|flurr|blizzard/.test(t)) return 73;
    if(/sleet|freezing|ice/.test(t)) return 66;
    if(/shower/.test(t)) return 80;
    if(/rain/.test(t)) return 61;
    if(/drizzle/.test(t)) return 51;
    if(/fog|haze|smoke|mist/.test(t)) return 45;
    if(/overcast|^cloudy|mostly cloudy/.test(t)) return 3;
    if(/partly/.test(t)) return 2;
    if(/mostly (sunny|clear)/.test(t)) return 1;
    return 0;
  }
  var SEVERITY = [0, 1, 2, 3, 45, 51, 61, 80, 66, 73, 95];
  function worse(a, b){ return SEVERITY.indexOf(b) > SEVERITY.indexOf(a) ? b : a; }
  function mph(s){ var m = String(s || '').match(/\d+/g); return m ? Math.max.apply(null, m.map(Number)) : null; }
  function cloud(c){ return c === 0 ? 5 : c === 1 ? 25 : c === 2 ? 50 : 90; }
  function localDay(iso){ var d = new Date(iso); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  async function getJson(url){
    var r = await fetch(url, { headers: { Accept: 'application/geo+json' }, cache: 'no-store' });
    if(!r.ok) throw new Error('nws ' + r.status);
    return r.json();
  }
  window.hqWeatherFromNws = async function(lat, lon){
    var pt = await getJson('https://api.weather.gov/points/' + Number(lat).toFixed(4) + ',' + Number(lon).toFixed(4));
    var hourlyUrl = pt && pt.properties && pt.properties.forecastHourly;
    if(!hourlyUrl) throw new Error('nws: no forecast for this location');
    var periods = ((await getJson(hourlyUrl)).properties || {}).periods || [];
    if(!periods.length) throw new Error('nws: empty forecast');
    var now = Date.now();
    var upcoming = periods.filter(function(p){ return new Date(p.endTime).getTime() > now; });
    var first = upcoming[0] || periods[0];
    var H = { time: [], temperature_2m: [], weather_code: [], precipitation_probability: [], wind_gusts_10m: [] };
    var days = {}, order = [];
    periods.forEach(function(p){
      var c = code(p.shortForecast), w = mph(p.windSpeed), pop = p.probabilityOfPrecipitation && p.probabilityOfPrecipitation.value;
      H.time.push(p.startTime); H.temperature_2m.push(p.temperature); H.weather_code.push(c);
      H.precipitation_probability.push(pop == null ? 0 : pop); H.wind_gusts_10m.push(w);
      var k = localDay(p.startTime);
      if(!days[k]){ days[k] = { max: -Infinity, min: Infinity, code: 0, wind: 0 }; order.push(k); }
      var d = days[k];
      d.max = Math.max(d.max, p.temperature); d.min = Math.min(d.min, p.temperature);
      if(p.isDaytime) d.code = worse(d.code, c);
      if(w != null) d.wind = Math.max(d.wind, w);
    });
    var keep = order.filter(function(k){ return k >= localDay(new Date(now).toISOString()); }).slice(0, 5);
    var c0 = code(first.shortForecast);
    return {
      source: 'National Weather Service',
      latitude: lat, longitude: lon,
      current_units: { temperature_2m: '°F', wind_speed_10m: 'mph', relative_humidity_2m: '%', cloud_cover: '%' },
      current: {
        time: first.startTime, temperature_2m: first.temperature, weather_code: c0, cloud_cover: cloud(c0),
        relative_humidity_2m: first.relativeHumidity && first.relativeHumidity.value, wind_speed_10m: mph(first.windSpeed)
      },
      hourly: H,
      daily: {
        time: keep,
        temperature_2m_max: keep.map(function(k){ return days[k].max; }),
        temperature_2m_min: keep.map(function(k){ return days[k].min; }),
        weather_code: keep.map(function(k){ return days[k].code; }),
        wind_speed_10m_max: keep.map(function(k){ return days[k].wind; }),
        wind_gusts_10m_max: keep.map(function(k){ return days[k].wind; })
      }
    };
  };
})();
