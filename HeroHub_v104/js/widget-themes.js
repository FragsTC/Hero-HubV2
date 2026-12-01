// Dashboard widget themes: each widget looks like what it's for.
//
// Two "outdoor" widgets get a full scene behind them:
//   Weather        a live sky that follows the real forecast (clear, partly cloudy, cloudy, fog, rain, snow, storm,
//                  and night versions), with gentle motion that stops when the device asks for reduced motion.
//   Start/End Day  a horizon over a building skyline (the buildings the crews clean), with the sun or moon where it
//                  really is for the time of day: dawn, day, dusk, night.
// The rest get a tinted wash in their own colour and a large emblem bleeding off the bottom-right corner (a wall
// calendar showing today's date, a price tag, a clipboard, a window measured for a quote, a squeegee, a rosette...),
// plus their own top edge (caution tape, a receipt's torn edge, calendar binding). The artwork sits behind the
// content (the card is its own stacking context; the art is at z-index -1), so nothing about the widgets' layout,
// controls or behaviour changes. Styles: css/widget-themes.css.
(function(){
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  function $(s, r){ return (r || document).querySelector(s); }

  // ---------- emblems (viewBox 0 0 120 120; currentColor = the widget's colour) ----------
  var E = {
    calendar: '<rect x="14" y="22" width="92" height="84" rx="12" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="3"/>' +
      '<path d="M14 34a12 12 0 0 1 12-12h68a12 12 0 0 1 12 12v12H14z" fill="currentColor" fill-opacity=".55"/>' +
      '<rect x="34" y="12" width="7" height="20" rx="3.5" fill="currentColor"/><rect x="79" y="12" width="7" height="20" rx="3.5" fill="currentColor"/>' +
      '<text class="wt-cal-day" x="60" y="92" text-anchor="middle" font-size="40" font-weight="700" fill="currentColor"></text>',
    shoutouts: '<path d="M60 14l11.8 24 26.5 3.8-19.2 18.7 4.5 26.3L60 74.4 36.4 86.8l4.5-26.3L21.7 41.8 48.2 38z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M98 76l3.5 7 7.5 1.1-5.4 5.3 1.3 7.5L98 93.4l-6.9 3.5 1.3-7.5-5.4-5.3 7.5-1.1z" fill="currentColor" fill-opacity=".5"/>' +
      '<path d="M20 86l2.4 4.8 5.3.8-3.8 3.7.9 5.3-4.8-2.5-4.8 2.5.9-5.3-3.8-3.7 5.3-.8z" fill="currentColor" fill-opacity=".4"/>' +
      '<circle cx="96" cy="22" r="4" fill="currentColor" fill-opacity=".45"/><circle cx="24" cy="24" r="3" fill="currentColor" fill-opacity=".35"/>',
    upsellq: '<path d="M62 14h36a8 8 0 0 1 8 8v36a8 8 0 0 1-2.3 5.7l-40 40a8 8 0 0 1-11.4 0L16.3 67.7a8 8 0 0 1 0-11.4l40-40A8 8 0 0 1 62 14z" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>' +
      '<circle cx="86" cy="34" r="7" fill="none" stroke="currentColor" stroke-width="3"/>' +
      '<path d="M66 54c-3-4-14-5-15.5 1.5S66 61 64.5 68.5 52 74 48 69M57 47l-1.5 5M58 71l-1.5 5" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
    manager: '<rect x="22" y="20" width="76" height="90" rx="10" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="3"/>' +
      '<rect x="42" y="12" width="36" height="18" rx="6" fill="currentColor"/>' +
      '<path d="M36 50l5 5 9-10M36 72l5 5 9-10M36 94l5 5 9-10" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M58 51h26M58 73h26M58 95h18" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
    quotes: '<rect x="26" y="22" width="68" height="78" rx="4" fill="currentColor" fill-opacity=".12" stroke="currentColor" stroke-width="3"/>' +
      '<path d="M60 22v78M26 61h68" stroke="currentColor" stroke-width="3"/>' +
      '<path d="M32 30l10 0M32 30l0 10" stroke="currentColor" stroke-width="2" stroke-opacity=".5"/>' +
      '<path d="M26 12h68M26 7v10M94 7v10M106 22v78M101 22h10M101 100h10" stroke="currentColor" stroke-width="2.5"/>' +
      '<path d="M31 9l-5 3 5 3M89 9l5 3-5 3M103 27l3-5 3 5M103 95l3 5 3-5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>',
    mytools: '<path d="M18 30h84" stroke="currentColor" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="M18 30h84" stroke="#fff" stroke-opacity=".35" stroke-width="3" stroke-linecap="round" transform="translate(0 -1.5)"/>' +
      '<rect x="55" y="34" width="10" height="20" rx="3" fill="currentColor" fill-opacity=".6"/>' +
      '<rect x="54" y="52" width="12" height="58" rx="6" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="3"/>' +
      '<path d="M56 64h8M56 72h8M56 80h8" stroke="currentColor" stroke-width="2" stroke-opacity=".6"/>',
    action: '<path d="M60 16c-16 0-26 12-26 28v18l-9 15c-1.6 2.7.3 6 3.4 6h63.2c3.1 0 5-3.3 3.4-6l-9-15V44c0-16-10-28-26-28z" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M50 90a10 10 0 0 0 20 0" fill="none" stroke="currentColor" stroke-width="3"/>' +
      '<path d="M60 36v24" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><circle cx="60" cy="70" r="3.5" fill="currentColor"/>' +
      '<path d="M22 30a40 40 0 0 1 10-12M98 30a40 40 0 0 0-10-12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-opacity=".5"/>',
    maint: '<circle cx="74" cy="72" r="24" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="3"/>' +
      '<circle cx="74" cy="72" r="9" fill="none" stroke="currentColor" stroke-width="3"/>' +
      '<path d="M74 40v8M74 96v8M42 72h8M98 72h8M51.4 49.4l5.6 5.6M91 89l5.6 5.6M96.6 49.4L91 55M57 89l-5.6 5.6" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="M18 28a14 14 0 0 0 18.5 17.5l20 20a5 5 0 0 0 7-7l-20-20A14 14 0 0 0 26 20l7 7-5 5z" fill="currentColor" fill-opacity=".5" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>',
    herofeed: '<path d="M20 52h14l40-22v60L34 68H20a6 6 0 0 1-6-6v-4a6 6 0 0 1 6-6z" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M34 68l6 22h10l-5-20" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M84 46a16 16 0 0 1 0 28M92 36a30 30 0 0 1 0 48M100 26a44 44 0 0 1 0 68" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
    certs: '<circle cx="60" cy="48" r="30" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="3"/>' +
      '<circle cx="60" cy="48" r="21" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 4"/>' +
      '<path d="M48 48l8 8 16-16" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M42 72l-10 36 14-8 8 13 8-30M78 72l10 36-14-8-8 13-8-30" fill="currentColor" fill-opacity=".35" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>'
  };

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
      if(E[id]){
        art(card, 'emblem', '<div class="wt-wash"></div><svg class="wt-emblem" viewBox="0 0 120 120" xmlns="' + NS + '">' + E[id] + '</svg>');
        if(id === 'calendar'){ var t = card.querySelector('.wt-cal-day'); if(t) t.textContent = String(new Date().getDate()); }
      }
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
    var t = document.querySelector('.wt-calendar-host .wt-cal-day, .wt-cal-day'); if(t) t.textContent = String(new Date().getDate());
    var wc = document.getElementById('ops-weather-card'); if(wc) wc.classList.toggle('is-night', isNight());
  }, 5 * 60 * 1000);
})();
