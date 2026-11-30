// Hero Hub 8 interface layer: icons, the signed-in person in the sidebar, the notification bell, busy buttons,
// toasts, confetti, and the dashboard's progress ring, activity chart and live feed. Styling is in css/materialm.css.
// Everything here is additive: if a piece of the page it decorates isn't there, it does nothing.
(function(){
  'use strict';
  var esc = window.hhEsc || function(v){ return String(v == null ? '' : v); };
  var icon = function(n, s){ return window.hhIcon ? window.hhIcon(n, s) : ''; };
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function me(){ return window.authUser || null; }
  var ROLE_LABELS = { admin: 'Administrator', manager: 'Manager', sales: 'Sales', field: 'Field Tech' };

  // ---------- icons ----------
  var SCREEN_ICONS = {
    home: 'home', teamchat: 'messages', timeoff: 'calendar-event', assets: 'tool', truckinspect: 'truck',
    profiles: 'users', leaderboard: 'trophy', heroclub: 'star', pricing: 'calculator', commercial: 'building-skyscraper',
    admin: 'settings', announcements: 'speakerphone', pwlog: 'clock-hour-4', touchup: 'brush'
  };

  function applyIcons(){
    // Placeholders in the page markup: <span class="m-ui-icon" data-icon="lock"></span>.
    document.querySelectorAll('.m-ui-icon[data-icon]:empty').forEach(function(el){ el.innerHTML = icon(el.getAttribute('data-icon'), parseInt(el.getAttribute('data-size') || '24', 10)); });
    document.querySelectorAll('.back-btn > svg:not(.hh-icon)').forEach(function(sv){ sv.outerHTML = icon('chevron-left', 20); });
    document.querySelectorAll('#hh-desktop-sidebar .hh-desktop-nav button').forEach(function(b){
      var go = b.getAttribute('data-go') || (b.getAttribute('data-desk-tab') === 'home' ? 'home' : '');
      var holder = b.querySelector('.hh-desktop-icon');
      if(holder && SCREEN_ICONS[go] && !holder.querySelector('svg')) holder.innerHTML = icon(SCREEN_ICONS[go], 20);
    });
    // Dashboard shortcut tiles: emoji -> tinted line icon.
    var tones = ['is-primary', 'is-secondary', 'is-success', 'is-warning', 'is-error'];
    document.querySelectorAll('.hh75-action-card').forEach(function(card, i){
      var m = (card.getAttribute('onclick') || '').match(/goTo\('(\w+)'\)/);
      var em = card.querySelector('em');
      if(em && m && SCREEN_ICONS[m[1]] && !em.querySelector('svg')){
        em.innerHTML = '<span class="m-chip ' + tones[i % tones.length] + '">' + icon(SCREEN_ICONS[m[1]], 22) + '</span>';
      }
    });
  }

  // ---------- who is signed in (sidebar footer) ----------
  function initials(name){ return String(name || '?').trim().split(/\s+/).slice(0, 2).map(function(p){ return p[0] || ''; }).join('').toUpperCase() || '?'; }
  function applyAccount(){
    var u = me(); if(!u) return;
    var n = document.getElementById('hh-side-name'), r = document.getElementById('hh-side-role'), a = document.getElementById('hh-side-avatar');
    if(n) n.textContent = u.username || '';
    if(r) r.textContent = ROLE_LABELS[u.role] || '';
    if(a) a.textContent = initials(u.username);
  }

  // ---------- the sidebar highlights the screen you are on ----------
  function markActive(id){
    var side = document.getElementById('hh-desktop-sidebar'); if(!side) return;
    side.querySelectorAll('.hh-desktop-nav button').forEach(function(b){
      var go = b.getAttribute('data-go') || (b.getAttribute('data-desk-tab') === 'home' ? 'home' : '');
      var on = go === id || (id === 'home' && b.getAttribute('data-desk-tab') === 'home' && !b.getAttribute('data-go'));
      b.classList.toggle('active', on);
      if(on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }
  function hookGoTo(){
    if(typeof window.goTo !== 'function' || window.goTo.__m) return;
    var prior = window.goTo;
    window.goTo = function(id){ var r = prior.apply(this, arguments); markActive(id); if(id === 'home') setTimeout(renderWidgets, 300); return r; };
    window.goTo.__m = true;
  }

  // ---------- toasts ----------
  var toastWrap = null;
  function toast(msg, kind){
    if(!toastWrap){ toastWrap = document.createElement('div'); toastWrap.className = 'm-toast-wrap'; toastWrap.setAttribute('role', 'status'); toastWrap.setAttribute('aria-live', 'polite'); document.body.appendChild(toastWrap); }
    var ok = kind !== 'error';
    if(!ok) complained++;
    var t = document.createElement('div'); t.className = 'm-toast' + (ok ? '' : ' is-error');
    t.innerHTML = '<span class="m-chip ' + (ok ? 'is-success' : 'is-error') + '">' + icon(ok ? 'check' : 'alert-triangle', 22) + '</span><span>' + esc(String(msg).replace(/^✓\s*/, '')) + '</span>';
    toastWrap.appendChild(t);
    setTimeout(function(){ t.classList.add('is-leaving'); setTimeout(function(){ t.remove(); }, 260); }, 2800);
  }
  window.hhToast = toast;
  // The app's own toast calls now use the new style.
  window.pwShowToast = function(msg, color){ toast(msg, color === 'green' || color === 'blue' ? 'ok' : 'error'); };

  // ---------- busy buttons: spinner, then a check (video idea 2) ----------
  // A save that stopped to complain (an alert or an error toast) gets no check mark.
  var complained = 0;
  var nativeAlert = window.alert.bind(window);
  window.alert = function(m){ complained++; return nativeAlert(m); };
  var lastPressed = null;
  document.addEventListener('pointerdown', function(e){ lastPressed = e.target.closest && e.target.closest('button'); }, true);
  document.addEventListener('keydown', function(e){ if(e.key === 'Enter' || e.key === ' ') lastPressed = document.activeElement && document.activeElement.closest && document.activeElement.closest('button'); }, true);
  function wrapSave(name){
    var orig = window[name];
    if(typeof orig !== 'function' || orig.__m) return;
    var wrapped = function(){
      var btn = lastPressed && document.body.contains(lastPressed) ? lastPressed : null;
      var before = complained, result;
      try{ result = orig.apply(this, arguments); }catch(e){ throw e; }
      if(!btn || !result || typeof result.then !== 'function') return result;
      var w = btn.offsetWidth; btn.style.minWidth = w + 'px'; btn.classList.add('m-busy');
      return result.then(function(v){
        btn.classList.remove('m-busy');
        if(complained !== before){ btn.style.minWidth = ''; return v; }
        if(!reduceMotion){ btn.classList.add('m-done'); setTimeout(function(){ btn.classList.remove('m-done'); btn.style.minWidth = ''; }, 1100); }
        return v;
      }, function(err){ btn.classList.remove('m-busy'); btn.style.minWidth = ''; throw err; });
    };
    wrapped.__m = true;
    window[name] = wrapped;
  }
  var SAVES = ['annPost', 'lbSave', 'hhV18SaveRecognition', 'truckSubmitInspection', 'assetCheckOut', 'assetCheckIn', 'assetAddNew',
    'empProfileSave', 'adminAddUser', 'submitRequest', 'authSendReset', 'pwSaveStart', 'pwSaveEnd'];

  // ---------- confetti (video idea 3) ----------
  function confetti(fromEl){
    if(reduceMotion) return;
    var c = document.createElement('canvas'); c.className = 'm-confetti'; c.width = innerWidth; c.height = innerHeight; document.body.appendChild(c);
    var ctx = c.getContext('2d'), r = fromEl && fromEl.getBoundingClientRect ? fromEl.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 3, width: 0, height: 0 };
    var x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
    var colors = ['#0b8fe3', '#8965e5', '#13deb9', '#ffae1f', '#ff6692'];
    var parts = Array.from({ length: 70 }, function(){
      var a = Math.random() * Math.PI * 2, v = 3 + Math.random() * 6;
      return { x: x0, y: y0, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, s: 4 + Math.random() * 4, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: colors[Math.floor(Math.random() * colors.length)] };
    });
    var t0 = performance.now();
    (function frame(t){
      var k = (t - t0) / 1100; ctx.clearRect(0, 0, c.width, c.height);
      parts.forEach(function(p){ p.vy += .25; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.globalAlpha = Math.max(0, 1 - k); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
      if(k < 1) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }
  window.hhConfetti = confetti;
  function wrapCelebrate(name, check){
    var orig = window[name];
    if(typeof orig !== 'function' || orig.__mc) return;
    var w = function(){
      var btn = lastPressed, args = arguments, r = orig.apply(this, args);
      Promise.resolve(r).then(function(){ if(!check || check.apply(null, args)) confetti(btn); });
      return r;
    };
    w.__mc = true; w.__m = !!orig.__m; window[name] = w;
  }

  // ---------- dashboard widgets: ring, chart draw-in, live feed (video ideas 5 + feed) ----------
  function ago(ts){
    var s = Math.max(1, Math.round((Date.now() - ts) / 1000));
    if(s < 60) return 'just now'; var m = Math.round(s / 60); if(m < 60) return m + 'm';
    var h = Math.round(m / 60); if(h < 24) return h + 'h'; return Math.round(h / 24) + 'd';
  }
  // Text on a light tint uses the --m-on-tint-* tokens so every tone (teal included) stays readable.
  var AVATAR_TONES = [['var(--m-primary-soft)', 'var(--m-on-tint-primary)'], ['var(--m-secondary-soft)', 'var(--m-on-tint-secondary)'], ['var(--m-success-soft)', 'var(--m-on-tint-success)'], ['var(--m-warning-soft)', 'var(--m-on-tint-warning)'], ['var(--m-error-soft)', 'var(--m-on-tint-error)']];
  function avatar(name){
    var h = 0; String(name).split('').forEach(function(ch){ h += ch.charCodeAt(0); }); var t = AVATAR_TONES[h % AVATAR_TONES.length];
    return '<span class="m-avatar" style="background:' + t[0] + ';color:' + t[1] + '">' + esc(initials(name)) + '</span>';
  }
  async function loadEvents(){
    if(!window.HubDB || !me()) return [];
    var map = { hub_asset_events: function(r){ return (r.type === 'Check Out' ? 'checked out ' : r.type === 'Check In' ? 'checked in ' : r.type === 'New Asset' ? 'added ' : 'updated ') + '<strong>' + esc(r.asset || r.tag || 'an asset') + '</strong>'; },
      hub_truck_inspections: function(r){ return 'inspected <strong>' + esc(r.truck || 'a truck') + '</strong>'; },
      hub_pw_logs: function(r){ return 'logged ' + (r.type === 'End' ? 'ending' : 'starting') + ' hours on <strong>' + esc(r.truck || 'a truck') + '</strong>'; },
      hub_announcements: function(r){ return 'posted <strong>' + esc(r.title || 'an announcement') + '</strong>'; },
      hub_recognition: function(r){ return 'gave <strong>' + esc(r.to || 'a teammate') + '</strong> a shout out'; },
      hub_leaderboard: function(r){ return 'logged a win for <strong>' + esc(r.employee || 'the team') + '</strong>'; } };
    var lists = await Promise.all(Object.keys(map).map(function(t){
      return HubDB.list(t, { limit: 12 }).then(function(rows){ return rows.map(function(r){ return { who: r.createdBy || r.employee || 'Someone', what: map[t](r), ts: r.ts || 0 }; }); }).catch(function(){ return []; });
    }));
    return [].concat.apply([], lists).filter(function(e){ return e.ts; }).sort(function(a, b){ return b.ts - a.ts; });
  }
  function ringSvg(pct){
    var R = 38, C = 2 * Math.PI * R;
    return '<svg class="m-ring" viewBox="0 0 88 88" aria-hidden="true"><circle class="m-ring-track" cx="44" cy="44" r="' + R + '"/>' +
      '<circle class="m-ring-fill" cx="44" cy="44" r="' + R + '" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + C.toFixed(1) + '" data-target="' + (C * (1 - pct)).toFixed(1) + '"/></svg>';
  }
  function chartSvg(counts){
    var W = 300, H = 110, max = Math.max(1, Math.max.apply(null, counts)), step = W / (counts.length - 1);
    var pts = counts.map(function(v, i){ return [i * step, H - 8 - (v / max) * (H - 24)]; });
    var line = pts.map(function(p, i){ return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var area = line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z';
    var grid = [0.25, 0.5, 0.75].map(function(f){ return '<line class="m-chart-grid" x1="0" x2="' + W + '" y1="' + (H * f).toFixed(1) + '" y2="' + (H * f).toFixed(1) + '"/>'; }).join('');
    return '<svg class="m-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Team activity over the last 7 days: ' + counts.join(', ') + '">' +
      '<defs><linearGradient id="m-chart-grad" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--m-primary)" stop-opacity=".28"/><stop offset="1" stop-color="var(--m-primary)" stop-opacity="0"/></linearGradient></defs>' +
      grid + '<path class="m-chart-area" d="' + area + '"/><path class="m-chart-line" d="' + line + '"/>' +
      pts.map(function(p){ return '<circle class="m-chart-dot" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.5"/>'; }).join('') + '</svg>';
  }
  function countUp(el, to){
    if(reduceMotion){ el.textContent = to; return; }
    var t0 = performance.now(), from = 0;
    (function f(t){ var k = Math.min(1, (t - t0) / 900), e = 1 - Math.pow(1 - k, 3); var tgt = el.hasAttribute('data-count') ? +el.getAttribute('data-count') : to; el.textContent = Math.round(from + (tgt - from) * e); if(k < 1) requestAnimationFrame(f); })(t0);
  }
  function animateChart(svg){
    var line = svg.querySelector('.m-chart-line'); if(!line) return;
    if(reduceMotion){ svg.classList.add('is-drawn'); return; }
    var len = line.getTotalLength(); line.style.strokeDasharray = len; line.style.strokeDashoffset = len;
    line.getBoundingClientRect(); line.style.transition = 'stroke-dashoffset 1.1s cubic-bezier(.4,.1,.2,1)'; line.style.strokeDashoffset = '0';
    setTimeout(function(){ svg.classList.add('is-drawn'); }, 700);
  }

  var rendering = false, lastRender = 0;
  async function renderWidgets(){
    if(rendering || !me() || Date.now() - lastRender < 4000) return;
    var anchor = document.querySelector('.hh75-action-cards'); if(!anchor) return;
    rendering = true; lastRender = Date.now();
    try{
      var host = document.getElementById('m-widgets');
      if(!host){ host = document.createElement('section'); host.id = 'm-widgets'; host.className = 'm-widgets'; host.setAttribute('aria-label', 'Team overview'); anchor.parentNode.insertBefore(host, anchor.nextSibling); }

      // Team today: the shared count from timeoff.js (hhTeamToday), the same one the welcome card and Manager overview show.
      var tt = teamToday();
      var total = tt.total, working = tt.working;
      var pct = total ? working / total : 0;

      var events = await loadEvents();
      var days = [], counts = [];
      for(var i = 6; i >= 0; i--){ var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); days.push(d); }
      days.forEach(function(d, i){ var end = i < 6 ? days[i + 1].getTime() : Infinity; counts.push(events.filter(function(e){ return e.ts >= d.getTime() && e.ts < end; }).length); });
      var weekTotal = counts.reduce(function(a, b){ return a + b; }, 0);

      host.innerHTML =
        '<div class="m-card" id="m-team-today"><div class="m-card-head"><h3 class="m-card-title">Team today</h3><span class="m-tag is-success" id="m-team-off">' + (tt.ready ? (total - working) + ' off' : '—') + '</span></div>' +
          '<div class="m-ring-row">' + ringSvg(pct) + '<div><div class="m-ring-num"><span id="m-team-working"' + (tt.ready ? ' data-count="' + working + '">0' : '>—') + '</span><span id="m-team-total" style="font-size:18px;color:var(--m-text-3)"> / ' + (tt.ready ? total : '—') + '</span></div><div class="m-card-sub">working today</div></div></div></div>' +
        '<div class="m-card"><div class="m-card-head"><h3 class="m-card-title">Activity this week</h3><span class="m-card-sub"><span data-count="' + weekTotal + '">0</span> updates</span></div>' +
          chartSvg(counts) + '<div class="m-chart-legend"><span>' + days[0].toLocaleDateString(undefined, { weekday: 'short' }) + '</span><span>Today</span></div></div>' +
        '<div class="m-card"><div class="m-card-head"><h3 class="m-card-title">Activity</h3><span class="m-live">LIVE</span></div>' +
          (events.length ? '<ul class="m-feed">' + events.slice(0, 5).map(function(e, i){ return '<li style="animation-delay:' + (i * 60) + 'ms">' + avatar(e.who) + '<span class="m-feed-text"><strong>' + esc(e.who) + '</strong> ' + e.what + '</span><time datetime="' + new Date(e.ts).toISOString() + '">' + ago(e.ts) + '</time></li>'; }).join('') + '</ul>'
            : '<p class="m-feed-empty">No activity yet. Check-outs, inspections, hours and announcements will show up here as they happen.</p>') +
        '</div>';

      host.querySelectorAll('[data-count]').forEach(function(el){ countUp(el, +el.getAttribute('data-count')); });
      var fill = host.querySelector('.m-ring-fill');
      if(fill) requestAnimationFrame(function(){ requestAnimationFrame(function(){ fill.style.strokeDashoffset = fill.getAttribute('data-target'); }); });
      var chart = host.querySelector('.m-chart'); if(chart) animateChart(chart);
    }catch(e){ console.warn('Hero Hub: dashboard widgets failed', e); }
    rendering = false;
  }
  window.hhRenderWidgets = function(){ lastRender = 0; return renderWidgets(); };

  // ---------- working today: one count for the ring, the welcome card and Manager overview ----------
  function teamToday(){
    try{ if(typeof window.hhTeamToday === 'function') return window.hhTeamToday(); }catch(e){}
    return { ready: false, total: 0, working: 0, off: 0 };
  }
  window.hhUpdateTeamToday = function(){
    var tt = teamToday();
    var set = function(id, v){ var el = document.getElementById(id); if(el) el.textContent = v; };
    set('m-wel-1', tt.ready ? tt.working + '/' + tt.total : '—');
    set('mcc-staffing-coverage', tt.ready ? tt.working + ' / ' + tt.total : '—');
    var w = document.getElementById('m-team-working');
    if(w){
      if(tt.ready) w.setAttribute('data-count', tt.working); else w.removeAttribute('data-count');
      set('m-team-working', tt.ready ? tt.working : '—');
      set('m-team-total', ' / ' + (tt.ready ? tt.total : '—'));
      set('m-team-off', tt.ready ? tt.off + ' off' : '—');
      var fill = document.querySelector('#m-team-today .m-ring-fill');
      if(fill){
        var C = 2 * Math.PI * 38, pct = tt.total ? tt.working / tt.total : 0;
        fill.setAttribute('data-target', (C * (1 - pct)).toFixed(1));
        if(fill.style.strokeDashoffset) fill.style.strokeDashoffset = (C * (1 - pct)).toFixed(1);
      }
    }
    return tt;
  };

  // Live: reload the widgets when anything they show changes.
  var liveStarted = false;
  function startLive(){
    if(liveStarted || !window.HubDB || !me()) return; liveStarted = true;
    var t = null, again = function(){ clearTimeout(t); t = setTimeout(function(){ if(document.getElementById('home') && document.getElementById('home').offsetParent !== null){ lastRender = 0; renderWidgets(); } }, 600); };
    ['hub_asset_events', 'hub_announcements', 'hub_time_off_requests'].forEach(function(tbl){ HubDB.subscribe(tbl, again); });
  }

  // ---------- wiring ----------
  function refresh(){
    applyIcons(); applyAccount(); hookGoTo();
    SAVES.forEach(wrapSave);
    wrapCelebrate('approveReq', function(id){ var r = (window.whTimeOffRequests ? window.whTimeOffRequests() : []).filter(function(x){ return x.id === id; })[0]; return !r || r.status === 'approved'; });
    wrapCelebrate('annAcknowledge');
    wrapCelebrate('hhV18SaveRecognition');
    if(me()){ startLive(); if(document.getElementById('home') && document.getElementById('home').offsetParent !== null) renderWidgets(); }
  }
  var prevAfter = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prevAfter) try{ prevAfter(); }catch(e){} setTimeout(refresh, 400); setTimeout(refresh, 1500); };
  document.addEventListener('DOMContentLoaded', function(){ setTimeout(refresh, 500); });
  setInterval(function(){ applyIcons(); applyAccount(); }, 3000);
  if(document.readyState !== 'loading') setTimeout(refresh, 500);
})();
