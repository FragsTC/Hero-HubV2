// Dashboard widget themes: each widget looks like what it's for.
//
// Two "outdoor" widgets get a full scene behind them:
//   Weather        a live sky that follows the real forecast (clear, partly cloudy, cloudy, fog, rain, snow, storm,
//                  and night versions), with gentle motion that stops when the device asks for reduced motion.
//   Start/End Day  a horizon over a building skyline (the buildings the crews clean), with the sun or moon where it
//                  really is for the time of day: dawn, day, dusk, night.
// The other widgets show their own data as charts and figures instead (js/widget-viz.js). The artwork sits behind the
// content (the card is its own stacking context; the art is at z-index -1), so nothing about the widgets' layout,
// controls or behaviour changes. Styles: css/widget-themes.css.
(function(){
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  function $(s, r){ return (r || document).querySelector(s); }

  // ---------- the weather sky ----------
  function cloud(x, y, s, cls){ return '<g class="' + cls + '" transform="translate(' + x + ' ' + y + ') scale(' + s + ')"><path d="M18 40h64a18 18 0 0 0 0-36 24 24 0 0 0-45-6A20 20 0 0 0 18 40z"/></g>'; }
  function weatherSvg(){
    var rain = '', snow = '', stars = '';
    for(var i = 0; i < 46; i++){ var x = (i * 37) % 600, d = (i % 7) * .13, y = (i * 53) % 140; rain += '<line x1="' + x + '" y1="' + y + '" x2="' + (x - 6) + '" y2="' + (y + 16) + '" style="animation-delay:-' + d.toFixed(2) + 's"/>'; }
    for(var j = 0; j < 34; j++){ var sx = (j * 71) % 600, sy = (j * 29) % 150; snow += '<circle cx="' + sx + '" cy="' + sy + '" r="' + (2 + j % 3) + '" style="animation-delay:-' + ((j % 9) * .5).toFixed(1) + 's"/>'; }
    for(var k = 0; k < 28; k++){ var tx = (k * 97 + 13) % 600, ty = (k * 41) % 120; stars += '<circle cx="' + tx + '" cy="' + ty + '" r="' + (k % 4 ? 1 : 1.8) + '" style="animation-delay:-' + (k % 5) + 's"/>'; }
    return '<svg viewBox="0 0 600 200" preserveAspectRatio="xMaxYMin slice" xmlns="' + NS + '">' +
      '<g class="wx-stars">' + stars + '</g>' +
      '<g class="wx-moon" transform="translate(250 62)"><circle r="26"/><circle class="wx-moon-cut" cx="12" cy="-8" r="24"/></g>' +
      '<g class="wx-sun" transform="translate(250 70)"><g class="wx-rays">' +
        [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map(function(a){ return '<rect x="-3" y="-62" width="6" height="18" rx="3" transform="rotate(' + a + ')"/>'; }).join('') +
      '</g><circle class="wx-core" r="32"/></g>' +
      '<g class="wx-clouds">' + cloud(190, 30, 1.35, 'wx-c wx-c1') + cloud(300, 86, 1.1, 'wx-c wx-c2') + cloud(90, 110, .85, 'wx-c wx-c3') + cloud(420, 128, 1.1, 'wx-c wx-c4') + '</g>' +
      '<g class="wx-fog"><rect x="0" y="96" width="600" height="10" rx="5"/><rect x="60" y="120" width="540" height="10" rx="5"/><rect x="0" y="144" width="600" height="10" rx="5"/></g>' +
      '<polygon class="wx-bolt" points="300,96 280,140 298,140 284,184 322,128 302,128 316,96"/>' +
      '<g class="wx-rain">' + rain + '</g><g class="wx-snow">' + snow + '</g>' +
      '</svg>';
  }
  // WMO weather codes -> a sky
  function skyOf(code){
    code = Number(code);
    if(!isFinite(code)) return '';
    if(code >= 95) return 'storm';
    if((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if(code === 45 || code === 48) return 'fog';
    if(code === 3) return 'cloudy';
    if(code === 2) return 'partly';
    return 'clear';
  }
  function isNight(){ var h = new Date().getHours(); return h < 6 || h >= 20; }

  // ---------- the Start/End Day horizon ----------
  function skylineSvg(){
    // buildings: [x, width, height]
    var B = [[0,40,54],[44,30,86],[78,48,64],[130,26,112],[160,44,76],[208,34,98],[246,58,58],[308,30,126],[342,44,80],[390,36,104],[430,54,66],[488,32,94],[524,40,72],[568,32,108]];
    var g = '', win = '';
    B.forEach(function(b, n){
      var x = b[0], w = b[1], h = b[2], y = 200 - h;
      g += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"/>';
      for(var wy = y + 10; wy < 192; wy += 14){ for(var wx = x + 6; wx < x + w - 8; wx += 11){ if(((wx * 7 + wy * 3 + n) % 7) < 2) win += '<rect x="' + wx + '" y="' + wy + '" width="5" height="7"/>'; } }
    });
    return '<svg class="md-skysvg" viewBox="0 0 600 200" preserveAspectRatio="none" xmlns="' + NS + '">' +
      '<g class="md-stars">' + [[40,30],[120,18],[190,46],[260,22],[340,40],[420,16],[500,34],[560,20],[90,60],[300,64]].map(function(p){ return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.4"/>'; }).join('') + '</g>' +

      '</svg><div class="md-orb"><i class="md-sun"></i><i class="md-moon"></i></div><svg class="md-citysvg" viewBox="0 60 600 140" preserveAspectRatio="xMidYMax slice" xmlns="' + NS + '"><g class="md-city">' + g + '</g><g class="md-win">' + win + '</g></svg>';
  }
  function tod(){ var h = new Date().getHours() + new Date().getMinutes() / 60; return h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night'; }
  function placeOrb(card){
    var now = new Date(), h = now.getHours() + now.getMinutes() / 60;
    // The sun rises at 6 and sets at 20 on an arc across the card; the moon takes the night shift.
    var t = h >= 6 && h <= 20 ? (h - 6) / 14 : ((h < 6 ? h + 24 : h) - 20) / 10;
    var x = 8 + t * 84, y = 78 - Math.sin(t * Math.PI) * 58;
    var orb = card.querySelector('.md-orb'); if(orb){ orb.style.left = x.toFixed(1) + '%'; orb.style.top = (y * .9).toFixed(1) + '%'; }
    card.setAttribute('data-tod', tod());
  }

  // ---------- putting the art in ----------
  function art(card, kind, html){
    var a = card.querySelector(':scope > .wt-art');
    if(a && a.getAttribute('data-kind') === kind) return a;
    if(a) a.remove();
    a = document.createElement('div'); a.className = 'wt-art wt-' + kind; a.setAttribute('aria-hidden', 'true'); a.setAttribute('data-kind', kind);
    a.innerHTML = html;
    card.insertBefore(a, card.firstChild);
    card.classList.add('wt-host');
    return a;
  }
  function cardOf(w){ return Array.prototype.filter.call(w.children, function(c){ return !c.classList.contains('hq-w-ctl'); })[0]; }

  function decorate(){
    var dash = document.getElementById('hq-dash'); if(!dash) return;
    dash.querySelectorAll('.hq-w').forEach(function(w){
      var id = w.getAttribute('data-w'), card = cardOf(w); if(!card) return;
      w.classList.add('wt-' + id);
      if(id === 'weather'){ art(card, 'sky', weatherSvg()); sky(); return; }
      if(id === 'myday'){ art(card, 'horizon', skylineSvg()); placeOrb(card); return; }
    });
    measureSky();
  }

  // The sky covers the weather card's header and current conditions; the hourly and 5-day parts sit below it.
  function measureSky(){
    var card = document.getElementById('ops-weather-card'); if(!card || !card.classList.contains('wt-host')) return;
    var main = card.querySelector('.ow-main'); if(!main) return;
    var h = Math.round(main.getBoundingClientRect().bottom - card.getBoundingClientRect().top + 18);
    if(h > 80) card.style.setProperty('--wx-sky-h', h + 'px');
  }
  function sky(){
    var card = document.getElementById('ops-weather-card'); if(!card) return;
    var s = skyOf(card.dataset.wcode);
    if(!s){ var c = ((document.getElementById('ow-condition') || {}).textContent || '').toLowerCase();
      s = /thunder|storm/.test(c) ? 'storm' : /snow|sleet|flurr/.test(c) ? 'snow' : /rain|drizzle|shower/.test(c) ? 'rain' : /fog|mist|haze/.test(c) ? 'fog' : /overcast|cloudy/.test(c) && !/partly/.test(c) ? 'cloudy' : /partly/.test(c) ? 'partly' : c && c !== 'live conditions' ? 'clear' : 'partly'; }
    card.setAttribute('data-sky', s);
    card.classList.toggle('is-night', isNight());
    measureSky();
  }

  window.hqWidgetThemes = { refresh: decorate, sky: sky };
  function start(){
    decorate();
    var dash = document.getElementById('hq-dash');
    if(dash && !dash.__wt){ dash.__wt = true; new MutationObserver(function(){ clearTimeout(start.t); start.t = setTimeout(decorate, 60); }).observe(dash, { childList: true }); }
    if(!dash) setTimeout(start, 500);
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ setTimeout(start, 300); }); else setTimeout(start, 300);
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(start, 900); setTimeout(decorate, 3000); };
  window.addEventListener('resize', function(){ clearTimeout(measureSky.t); measureSky.t = setTimeout(measureSky, 150); });
  if(window.ResizeObserver){ var ro = new ResizeObserver(function(){ measureSky(); }); var hook = function(){ var c = document.getElementById('ops-weather-card'); if(c) ro.observe(c); else setTimeout(hook, 800); }; hook(); }
  // Keep the sun moving and the calendar's date right through the day.
  setInterval(function(){
    var md = document.querySelector('#fo-myday-card.wt-host'); if(md) placeOrb(md);
    var wc = document.getElementById('ops-weather-card'); if(wc) wc.classList.toggle('is-night', isNight());
  }, 5 * 60 * 1000);
})();
