// Weather days: a manager "calls" a day (or the rest of a day) for weather. Saved on the company calendar
// (hub_calendar_events, type "weather", with reason, scope full|half and a note); the database tells the whole team
// (migration hub_weather_days). Everyone sees a banner on that day; managers get a tracker with counts by reason.
(function(){
  'use strict';
  var REASONS = [['rain','Rain'],['cold','Cold / freezing'],['heat','Heat'],['wind','Wind'],['storms','Storms / lightning'],['other','Other']];
  var LABEL = {}; REASONS.forEach(function(r){ LABEL[r[0]] = r[1]; });
  var days = [];
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function isManager(){ var r = String((window.authUser || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function key(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ return key(new Date()); }
  function fmt(k){ var d = new Date(k + 'T12:00:00'); return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function t12(hm){ var m = /^(\d{2}):(\d{2})$/.exec(hm || ''); if(!m) return ''; var h = +m[1], ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + m[2] + ' ' + ap; }
  function isDelay(d){ return d && d.scope === 'delay'; }
  var CACHE_KEY = 'hq-wx-days';
  try{ var cached = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]'); if(Array.isArray(cached)) days = cached; }catch(e){}
  function onDay(k){ return days.filter(function(d){ return d.date === k; })[0]; }

  async function load(){
    if(!window.HubDB || !window.authUser) return;
    try{
      days = (await HubDB.list('hub_calendar_events')).filter(function(e){ return e && e.type === 'weather' && /^\d{4}-\d{2}-\d{2}$/.test(e.date || ''); })
        .sort(function(a, b){ return b.date.localeCompare(a.date); });
    }catch(e){ return; }
    // Kept on this device so the next start shows today's banner straight away instead of pushing the page down later.
    try{ localStorage.setItem(CACHE_KEY, JSON.stringify(days.filter(function(d){ return d.date >= today(); }).slice(0, 20))); }catch(e){}
    render();
  }
  // Called by sign-in in the same frame the dashboard appears, so a stored weather call doesn't push the page down later.
  window.hqWeatherBannerNow = function(){ try{ if(days.length) render(); }catch(e){} };

  // A guess from the weather card's last forecast, so the usual reason is already picked.
  function guessReason(){
    try{
      var w = JSON.parse(localStorage.getItem('wh-ops-weather-cache') || 'null'), c = (w && w.current) || {}, code = Number(c.weather_code);
      if(code >= 95) return 'storms';
      if(Number(c.temperature_2m) <= 35 || (code >= 66 && code <= 77)) return 'cold';
      if(code >= 51 && code <= 82) return 'rain';
      if(Number(c.wind_speed_10m) >= 25) return 'wind';
      if(Number(c.temperature_2m) >= 95) return 'heat';
      var p = (w && w.hourly && w.hourly.precipitation_probability || []).slice(0, 12);
      if(p.some(function(x){ return x >= 60; })) return 'rain';
    }catch(e){}
    return 'rain';
  }

  window.callWeatherDay = function(){
    if(!isManager()){ hhNotice('Only managers can call a weather day.'); return; }
    var opener = document.activeElement, d = $('hq-wx-dlg');
    if(!d){ d = document.createElement('div'); d.id = 'hq-wx-dlg'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    var g = guessReason();
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="hq-wx-title">'
      + '<div class="sa-dialog-head"><h5 id="hq-wx-title">Weather: call off or delay</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>'
      + '<form class="sa-dialog-body hq-event-form" novalidate>'
      + '<div class="field-row"><label class="field-label" for="hq-wx-date">Day <span class="sa-req">*</span></label><input class="field-input" id="hq-wx-date" type="date" value="' + today() + '" required></div>'
      + '<div class="field-row"><span class="field-label" id="hq-wx-scope-l">How much</span><span class="hq-seg" role="radiogroup" aria-labelledby="hq-wx-scope-l"><button type="button" data-mode="full" class="is-on" aria-checked="true" role="radio">Whole day</button><button type="button" data-mode="half" role="radio" aria-checked="false">Rest of day</button><button type="button" data-mode="delay" role="radio" aria-checked="false">Delayed start</button></span></div>'
      + '<div class="field-row hq-wx-start" hidden><label class="field-label" for="hq-wx-start">Work starts at</label><input class="field-input" id="hq-wx-start" type="time" value="12:00" step="900"></div>'
      + '<div class="field-row"><span class="field-label" id="hq-wx-why-l">Why</span><div class="hq-wx-reasons" role="radiogroup" aria-labelledby="hq-wx-why-l">'
      + REASONS.map(function(r){ return '<button type="button" role="radio" class="hq-wx-reason' + (r[0] === g ? ' is-on' : '') + '" aria-checked="' + (r[0] === g) + '" data-r="' + r[0] + '">' + esc(r[1]) + '</button>'; }).join('')
      + '</div></div>'
      + '<div class="field-row"><label class="field-label" for="hq-wx-note">Note <span class="m-muted">(optional)</span></label><input class="field-input" id="hq-wx-note" type="text" maxlength="140" placeholder="e.g. 32°F and icy until noon, jobs moved to Thursday"></div>'
      + '<p class="sa-help">Everyone gets a notification, and it shows on the dashboard and the calendar.</p>'
      + '<div class="sb-dialog-actions hq-event-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary" data-save>Call it</button></div>'
      + '</form></div>';
    var q = function(s){ return d.querySelector(s); };
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    var pick = function(sel, b){ d.querySelectorAll(sel).forEach(function(x){ var on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-checked', String(on)); }); };
    d.querySelectorAll('[data-mode]').forEach(function(b){ b.onclick = function(){ pick('[data-mode]', b); q('.hq-wx-start').hidden = b.getAttribute('data-mode') !== 'delay'; if(!q('.hq-wx-start').hidden) q('#hq-wx-start').focus(); }; });
    d.querySelectorAll('.hq-wx-reason').forEach(function(b){ b.onclick = function(){ pick('.hq-wx-reason', b); }; });
    q('form').onsubmit = async function(e){
      e.preventDefault();
      var date = q('#hq-wx-date').value, scope = q('[data-mode].is-on').getAttribute('data-mode'), r = q('.hq-wx-reason.is-on').getAttribute('data-r');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){ hhNotice('Pick the day.'); return; }
      var start = q('#hq-wx-start').value;
      if(scope === 'delay' && !/^\d{2}:\d{2}$/.test(start)){ hhNotice('Pick the time work starts.'); return; }
      if(onDay(date)){ hhNotice(fmt(date) + ' already has a weather call. Remove it in Time Off → Weather days to change it.'); return; }
      var btn = q('[data-save]'); btn.disabled = true; btn.textContent = 'Saving…';
      var rec = { type: 'weather', date: date, reason: r, reasonLabel: LABEL[r], scope: scope,
        title: (scope === 'delay' ? 'Delayed start (' + t12(start) + '): ' : scope === 'half' ? 'Weather (rest of day): ' : 'Weather day: ') + LABEL[r], note: q('#hq-wx-note').value.trim(),
        calledBy: (window.authUser || {}).username || '' };
      if(scope === 'delay') rec.startTime = start;
      try{ await HubDB.put('hub_calendar_events', 'weather-' + date + '-' + Date.now().toString(36), rec); }
      catch(err){ btn.disabled = false; btn.textContent = 'Call it'; hhNotice('Couldn’t call the weather day: ' + (err && err.message || '')); return; }
      close();
      await load();
      if(window.hhReloadCompanyEvents) try{ window.hhReloadCompanyEvents(); }catch(e2){}
      hhNotice(scope === 'delay' ? 'Delayed start set: work starts at ' + t12(start) + (date === today() ? ' today' : ' on ' + fmt(date)) + '. The team has been notified.' : (date === today() ? 'Today' : fmt(date)) + ' is a weather day. The team has been notified.', 'success');
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ q('.hq-wx-reason.is-on').focus(); }, 60);
  };

  window.weatherDayRemove = async function(id){
    var w = days.filter(function(x){ return x.id === id; })[0]; if(!w) return;
    try{ await HubDB.remove('hub_calendar_events', id); }
    catch(err){ hhNotice('Couldn’t remove it: ' + (err && err.message || '')); return; }
    await load();
    if(window.hhReloadCompanyEvents) try{ window.hhReloadCompanyEvents(); }catch(e){}
    hhNotice('Removed the weather day on ' + fmt(w.date) + '.', 'success');
  };

  function render(){
    // Banner on the day itself: dashboard and Start my day.
    var t = onDay(today());
    [['employee-dashboard', 'hq-wx-banner-dash'], ['myday', 'hq-wx-banner-myday']].forEach(function(p){
      var host = $(p[0]); if(!host) return;
      var b = $(p[1]);
      if(!t){ if(b) b.remove(); return; }
      // On the dashboard it's one line inside the welcome card; elsewhere a slim banner at the top.
      var welcome = p[0] === 'employee-dashboard' ? host.querySelector('.m-welcome > div:first-child') : null;
      var cls = welcome ? 'hq-wx-pill' : 'hq-wx-banner';
      if(b && b.className !== cls){ b.remove(); b = null; }
      if(!b){ b = document.createElement('div'); b.id = p[1]; b.className = cls; b.setAttribute('role', 'status');
        if(welcome) welcome.appendChild(b);
        else { var anchor = p[0] === 'myday' ? host.querySelector('.tool-body') || host : host; anchor.insertBefore(b, anchor.firstChild); } }
      var head = isDelay(t) ? 'Delayed start: work at ' + t12(t.startTime) : t.scope === 'half' ? 'Work called off for the rest of today' : 'Weather day: work called off today';
      b.innerHTML = ic('cloud-rain', welcome ? 28 : 20) + '<span class="hq-wx-t"><strong>' + head + '</strong><span> · ' + esc(t.reasonLabel || LABEL[t.reason] || 'Weather') + (t.note ? ' · ' + esc(t.note) : '') + '</span></span>';
    });
    // Tracker for managers (Time Off, manager view).
    var tr = $('hq-weather-days'); if(!tr) return;
    var y = String(new Date().getFullYear()), m = today().slice(0, 7);
    var yr = days.filter(function(d){ return d.date.slice(0, 4) === y; });
    var count = function(list){ return list.reduce(function(n, d){ return n + (isDelay(d) ? 0 : d.scope === 'half' ? 0.5 : 1); }, 0); };
    var delays = yr.filter(isDelay).length;
    var by = {}; yr.forEach(function(d){ var k = d.reasonLabel || LABEL[d.reason] || 'Other'; by[k] = (by[k] || 0) + (isDelay(d) ? 0 : d.scope === 'half' ? 0.5 : 1); });
    Object.keys(by).forEach(function(k){ if(!by[k]) delete by[k]; });
    tr.innerHTML = '<div class="hq-wx-stats"><div><strong>' + count(yr) + '</strong><span>Days called off this year</span></div><div><strong>' + count(yr.filter(function(d){ return d.date.slice(0, 7) === m; })) + '</strong><span>This month</span></div><div><strong>' + delays + '</strong><span>Delayed starts</span></div>'
      + '<button type="button" class="btn-secondary" onclick="callWeatherDay()">Weather call</button></div>'
      + (Object.keys(by).length ? '<div class="hq-wx-by">' + Object.keys(by).sort(function(a, b){ return by[b] - by[a]; }).map(function(k){ return '<span>' + esc(k) + ' <b>' + by[k] + '</b></span>'; }).join('') + '</div>' : '')
      + (days.length ? '<ul class="hq-wx-list">' + days.slice(0, 12).map(function(d){
          return '<li><div><strong>' + esc(fmt(d.date)) + '</strong><span>' + esc(d.reasonLabel || LABEL[d.reason] || 'Weather') + (isDelay(d) ? ' · delayed start, ' + t12(d.startTime) : d.scope === 'half' ? ' · rest of the day' : '') + (d.note ? ' · ' + esc(d.note) : '') + (d.calledBy ? ' · called by ' + esc(d.calledBy) : '') + '</span></div>'
            + '<button type="button" class="btn-ghost" onclick="weatherDayRemove(\'' + esc(d.id) + '\')" aria-label="Remove the weather day on ' + esc(fmt(d.date)) + '">Remove</button></li>';
        }).join('') + '</ul>' : '<p class="sa-help">No weather calls yet. A rest-of-day call counts as ½; delayed starts are counted on their own.</p>');
  }

  // A manager button on the Weather card.
  function weatherCardButton(){
    var card = $('ops-weather-card'); if(!card || !isManager() || card.querySelector('.hq-wx-call')) return;
    var upd = card.querySelector('[data-hqw="refresh"]') || [].filter.call(card.querySelectorAll('button'), function(b){ return /update/i.test(b.textContent); })[0];
    var b = document.createElement('button'); b.type = 'button'; b.className = 'hq-wx-call'; b.textContent = 'Weather call'; b.onclick = window.callWeatherDay;
    if(upd && upd.parentNode) upd.parentNode.insertBefore(b, upd); else card.appendChild(b);
  }

  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} try{ weatherCardButton(); if(days.length) render(); }catch(e){} setTimeout(function(){ load(); weatherCardButton(); }, 800); };
  if(window.authUser) setTimeout(function(){ load(); weatherCardButton(); }, 800);
  setInterval(function(){ if(window.authUser) load(); }, 5 * 60 * 1000);
})();
