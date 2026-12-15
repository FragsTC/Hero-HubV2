// Hero HQ 8 interface layer: icons, the signed-in person in the sidebar, the notification bell, busy buttons,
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
    profiles: 'users', leaderboard: 'trophy', heroclub: 'star', pricing: 'calculator', calc: 'building-skyscraper', reports: 'clipboard-check',
    admin: 'settings', announcements: 'speakerphone', pwlog: 'clock-hour-4', touchup: 'brush', upsells: 'dollar', calendar: 'calendar-event', uniforms: 'shirt', settings: 'settings', digest: 'activity', forms: 'document', bids: 'clipboard-check'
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
    // The snackbar (js/m3.js) shows every toast now; the old stack is the fallback.
    if(window.hhSnack){ if(kind === 'error') complained++; return window.hhSnack(msg, { kind: kind === 'error' ? 'error' : 'ok' }); }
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
  var SAVES = ['annPost', 'hhV18SaveRecognition', 'truckSubmitInspection', 'assetCheckOut', 'assetCheckIn', 'assetAddNew',
    'empProfileSave', 'adminAddUser', 'submitRequest', 'authSendReset', 'pwSaveStart', 'pwSaveEnd',
    'truckResolveInspection', 'foStartSubmit', 'foEndSubmit', 'foQrCheckOut', 'foQrCheckIn', 'foQrReportDamage'];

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
      hub_recognition: function(r){ return r.kind === 'tech_of_month' ? 'named <strong>' + esc(r.to || 'a teammate') + '</strong> Tech of the Month' : 'gave <strong>' + esc(r.to || 'a teammate') + '</strong> a shout out'; },
      hub_leaderboard: function(r){ return 'logged a win for <strong>' + esc(r.employee || 'the team') + '</strong>'; } };
    var lists = await Promise.all(Object.keys(map).map(function(t){
      return HubDB.list(t, { limit: 12 }).then(function(rows){ return rows.map(function(r){
        // A logged win (or an approved upsell's ledger row) gets a heart (js/shop-tv.js); not on your own.
        var cheer = t === 'hub_leaderboard' && window.hqCheers && r.staff_id ? { target: window.hqCheers.target(r), owner: r.staff_id } : null;
        return { who: r.createdBy || r.employee || 'Someone', what: map[t](r), ts: r.ts || 0, cheer: cheer && cheer.target ? cheer : null };
      }); }).catch(function(){ return []; });
    }));
    var all = [].concat.apply([], lists).filter(function(e){ return e.ts; }).sort(function(a, b){ return b.ts - a.ts; });
    if(window.hqCheers && all.slice(0, 5).some(function(e){ return e.cheer; })) try{ await window.hqCheers.ready(); }catch(e){}
    return all;
  }
  function ringSvg(pct){
    var R = 38, C = 2 * Math.PI * R;
    return '<svg class="m-ring" viewBox="0 0 88 88" aria-hidden="true"><circle class="m-ring-track" cx="44" cy="44" r="' + R + '"/>' +
      '<circle class="m-ring-fill" cx="44" cy="44" r="' + R + '" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + C.toFixed(1) + '" data-target="' + (C * (1 - pct)).toFixed(1) + '"/></svg>';
  }
  function chartPts(counts){
    var W = 300, H = 110, max = Math.max(1, Math.max.apply(null, counts)), step = W / (counts.length - 1);
    return counts.map(function(v, i){ return [i * step, H - 8 - (v / max) * (H - 24)]; });
  }
  function chartWrap(counts){
    return '<div class="m-chart-wrap" tabindex="0" role="group" aria-label="Activity this week. Use the left and right arrow keys to read each day.">' + chartSvg(counts) +
      '<span class="m-chart-guide" aria-hidden="true"></span><span class="m-chart-hot" aria-hidden="true"></span><span class="m-chart-tip" role="status" aria-live="polite"></span></div>';
  }
  function chartSvg(counts){
    var W = 300, H = 110, pts = chartPts(counts);
    var line = pts.map(function(p, i){ return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var area = line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z';
    var grid = [0.25, 0.5, 0.75].map(function(f){ return '<line class="m-chart-grid" x1="0" x2="' + W + '" y1="' + (H * f).toFixed(1) + '" y2="' + (H * f).toFixed(1) + '"/>'; }).join('');
    return '<svg class="m-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Team activity over the last 7 days: ' + counts.join(', ') + '">' +
      '<defs><linearGradient id="m-chart-grad" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--m-primary)" stop-opacity=".28"/><stop offset="1" stop-color="var(--m-primary)" stop-opacity="0"/></linearGradient></defs>' +
      grid + '<path class="m-chart-area" d="' + area + '"/><path class="m-chart-line" d="' + line + '"/>' +
      pts.map(function(p){ return '<circle class="m-chart-dot" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.5"/>'; }).join('') + '</svg>';
  }
  function animateChart(svg){
    var line = svg.querySelector('.m-chart-line'); if(!line) return;
    if(reduceMotion){ svg.classList.add('is-drawn'); return; }
    var len = line.getTotalLength(); line.style.strokeDasharray = len; line.style.strokeDashoffset = len;
    line.getBoundingClientRect(); line.style.transition = 'stroke-dashoffset 1.1s var(--hq-ease-enter, cubic-bezier(.22,1,.36,1))'; line.style.strokeDashoffset = '0';
    setTimeout(function(){ svg.classList.add('is-drawn'); }, 700);
  }

  var rendering = false, lastRender = 0;
  // Put the three overview cards (as shimmering placeholders) in place as soon as the dashboard shows, so the rows
  // below don't get pushed down when the real cards arrive.
  function placeWidgets(){
    var anchor = document.querySelector('.hh75-action-cards'); if(!anchor || !me()) return null;
    var host = document.getElementById('m-widgets');
    if(!host){ host = document.createElement('section'); host.id = 'm-widgets'; host.className = 'm-widgets'; host.setAttribute('aria-label', 'Team overview'); anchor.parentNode.insertBefore(host, anchor.nextSibling); }
    if(!host.__painted && !host.querySelector('.m-card')){
      host.innerHTML = [0, 1, 2].map(function(i){ return '<div class="m-card m-skel-card" aria-hidden="true"><span class="m-skel m-skel-line" style="width:45%"></span>' + (i === 1 ? '<span class="m-skel m-skel-block"></span>' : '<span class="m-skel m-skel-line" style="width:80%"></span><span class="m-skel m-skel-line" style="width:65%"></span><span class="m-skel m-skel-line" style="width:72%"></span>') + '</div>'; }).join('');
    }
    return host;
  }
  window.hhPlaceWidgets = function(){ try{ placeWidgets(); }catch(e){} };
  async function renderWidgets(){
    if(rendering || !me() || Date.now() - lastRender < 4000) return;
    var anchor = document.querySelector('.hh75-action-cards'); if(!anchor) return;
    rendering = true; lastRender = Date.now();
    try{
      // First load: shimmering cards until the week's activity is in.
      var host = placeWidgets();

      // Team today: the shared count from timeoff.js (hhTeamToday), the same one the welcome card and Manager overview show.
      var tt = teamToday();
      var total = tt.total, working = tt.working;
      var pct = total ? working / total : 0;

      var events = await loadEvents();
      var days = [], counts = [];
      for(var i = 6; i >= 0; i--){ var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); days.push(d); }
      days.forEach(function(d, i){ var end = i < 6 ? days[i + 1].getTime() : Infinity; counts.push(events.filter(function(e){ return e.ts >= d.getTime() && e.ts < end; }).length); });
      var weekTotal = counts.reduce(function(a, b){ return a + b; }, 0);
      var labels = days.map(function(d, i){ return i === 6 ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' }); });
      var feedHtml = events.length ? '<ul class="m-feed">' + events.slice(0, 5).map(function(e, i){ return '<li data-key="' + esc(e.ts + '|' + e.who) + '"' + (host.__painted ? '' : ' style="animation-delay:' + (i * 60) + 'ms"') + '>' + avatar(e.who) + '<span class="m-feed-text"><strong>' + esc(e.who) + '</strong> ' + e.what + '</span>' + (e.cheer && window.hqCheers ? window.hqCheers.button(e.cheer.target, e.cheer.owner) : '') + '<time datetime="' + new Date(e.ts).toISOString() + '">' + ago(e.ts) + '</time></li>'; }).join('') + '</ul>'
        : (window.hqEmpty ? window.hqEmpty({ icon: 'activity', compact: true, title: 'No activity yet', text: 'Check-outs, inspections, hours and announcements will show up here as they happen.' })
          : '<p class="m-feed-empty">No activity yet. Check-outs, inspections, hours and announcements will show up here as they happen.</p>');

      // A live refresh patches the cards in place: numbers tick, the chart redraws without the draw-in, the feed reflows.
      if(host.__painted && host.querySelector('#m-feed-box')){
        var wrap = host.querySelector('.m-chart-wrap');
        if(wrap && wrap.__hh && wrap.__hh.counts.join() !== counts.join()){
          var old = wrap.querySelector('.m-chart'); var tmp = document.createElement('div'); tmp.innerHTML = chartSvg(counts);
          var svg = tmp.firstChild; svg.classList.add('is-drawn'); old.parentNode.replaceChild(svg, old);
          bindChart(wrap, chartPts(counts), counts, labels);
        }
        window.hhSetNumber(host.querySelector('#m-week-total'), weekTotal);
        var box = host.querySelector('#m-feed-box');
        box.classList.add('is-settled'); markLive(box);
        if(box.__html !== feedHtml){ box.innerHTML = feedHtml; box.__html = feedHtml; }
        if(window.hhUpdateTeamToday) window.hhUpdateTeamToday();
        rendering = false; return;
      }

      host.innerHTML =
        '<div class="m-card" id="m-team-today"><div class="m-card-head"><h3 class="m-card-title">Team today</h3><span class="m-tag is-success" id="m-team-off">' + (tt.ready ? (total - working) + ' off' : '—') + '</span></div>' +
          '<div class="m-ring-row">' + ringSvg(pct) + '<div><div class="m-ring-num"><span id="m-team-working"' + (tt.ready ? ' data-count="' + working + '">0' : '>—') + '</span><span id="m-team-total" style="font-size:18px;color:var(--m-text-3)"> / ' + (tt.ready ? total : '—') + '</span></div><div class="m-card-sub">working today</div></div></div></div>' +
        '<div class="m-card"><div class="m-card-head"><h3 class="m-card-title">Activity this week</h3><span class="m-card-sub"><span id="m-week-total" data-count="' + weekTotal + '">0</span> updates</span></div>' +
          chartWrap(counts) + '<div class="m-chart-legend"><span>' + days[0].toLocaleDateString(undefined, { weekday: 'short' }) + '</span><span>Today</span></div></div>' +
        '<div class="m-card"><div class="m-card-head"><h3 class="m-card-title">Activity</h3><span class="m-live">LIVE</span></div>' +
          '<div id="m-feed-box">' + feedHtml + '</div></div>';
      host.__painted = true;
      host.querySelector('#m-feed-box').__html = feedHtml;
      liveList(host.querySelector('#m-feed-box'), '.m-feed > li', 'data-key');
      bindChart(host.querySelector('.m-chart-wrap'), chartPts(counts), counts, labels);
      host.querySelectorAll('[data-count]').forEach(function(el){ window.hhSetNumber(el, el.getAttribute('data-count')); });
      if(Date.now() - loadT > 4000) stagger(host); // on page load the cards just appear
      var fill = host.querySelector('.m-ring-fill');
      if(fill) requestAnimationFrame(function(){ requestAnimationFrame(function(){ fill.style.strokeDashoffset = fill.getAttribute('data-target'); }); });
      var chart = host.querySelector('.m-chart'); if(chart) animateChart(chart);
    }catch(e){
      console.warn('Hero HQ: dashboard widgets failed', e);
      // Never leave the placeholder cards up when the load failed.
      var h = document.getElementById('m-widgets'); if(h && !h.__painted) h.remove();
    }
    rendering = false;
  }

  // ---------- working today: one count for the ring, the welcome card and Manager overview ----------
  // The crew Team Today lists (js/today.js: field staff plus anyone who started today) is the one count: Manager
  // overview's "Scheduled today" is that crew minus who's off, so the two cards agree.
  function teamToday(){
    var tm = window.hqTodayData && window.hqTodayData.team;
    if(tm && tm.total){ var off = (tm.off || []).length; return { ready: true, total: tm.total, working: tm.total - off, off: off }; }
    try{ if(typeof window.hhTeamToday === 'function') return window.hhTeamToday(); }catch(e){}
    return { ready: false, total: 0, working: 0, off: 0 };
  }
  document.addEventListener('hq:today', function(){ if(typeof window.hhUpdateTeamToday === 'function') window.hhUpdateTeamToday(); });
  window.hhUpdateTeamToday = function(){
    var tt = teamToday();
    var set = function(id, v){ var el = document.getElementById(id); if(el) el.textContent = v; };
    set('m-wel-1', tt.ready ? tt.working + '/' + tt.total : '—');
    set('mcc-staffing-coverage', tt.ready ? tt.working + ' / ' + tt.total : '—');
    var w = document.getElementById('m-team-working');
    if(w){
      watchNumber(w);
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
    var t = null, assets = false, again = function(){ clearTimeout(t); t = setTimeout(function(){
      if(!(document.getElementById('home') && document.getElementById('home').offsetParent !== null)) return;
      lastRender = 0; renderWidgets();
      // The stat tiles and Manager overview follow too (their numbers tick with a highlight when they change).
      // The Assets screen's own live stream refreshes the asset log; otherwise fetch it fresh here.
      var reloadAssets = assets && !window.assetLiveStream && typeof window.hh51FetchJsonCached === 'function'; assets = false;
      try{ if(typeof window.hh51ResetDashCache === 'function') window.hh51ResetDashCache(); }catch(e){}
      Promise.resolve(reloadAssets ? window.hh51FetchJsonCached('assetLog', 'hub_asset_events', 0).then(function(d){ window.assetLatestData = d; }).catch(function(){}) : null)
        .then(function(){ if(typeof window.employeeDashboardLoad === 'function') window.employeeDashboardLoad(); });
    }, 600); };
    // Every table the Activity feed reads (loadEvents), plus time off for Team today.
    ['hub_asset_events', 'hub_announcements', 'hub_time_off_requests', 'hub_truck_inspections', 'hub_pw_logs', 'hub_recognition', 'hub_leaderboard'].forEach(function(tbl){ HubDB.subscribe(tbl, function(){ if(tbl === 'hub_asset_events') assets = true; again(); }); });
  }

  // ==== Anim B: skeletons, stagger, tooltips, live motion ====
  // Shimmer placeholders while a list loads, a short staggered rise when a screen opens, numbers that count to their
  // value (and tick with a soft highlight when a live update changes them), a hover/keyboard tooltip on the activity
  // chart, and FLIP reflow for lists that change live. With "reduce motion" on, everything lands in its final state.
  function rm(){ return reduceMotion || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function byId(el){ return typeof el === 'string' ? document.getElementById(el) : el; }

  // 01 Skeletons. hhSkeleton(el, rows) fills a list with shimmering rows until the real content replaces it.
  // When the content arrives, its rows rise in one after another (once).
  function skeleton(el, rows){
    el = byId(el); if(!el) return;
    rows = Math.max(1, Math.min(rows || 5, 12));
    var h = '<div class="m-skel-list" role="status" aria-live="polite"><span class="m-skel-sr">Loading…</span>';
    for(var i = 0; i < rows; i++){
      h += '<div class="m-skel-row" aria-hidden="true"><span class="m-skel m-skel-av"></span><span class="m-skel-lines">' +
        '<span class="m-skel m-skel-line" style="width:' + (52 + (i * 17) % 36) + '%"></span><span class="m-skel m-skel-line is-short" style="width:' + (24 + (i * 23) % 30) + '%"></span></span><span class="m-skel m-skel-chip"></span></div>';
    }
    el.innerHTML = h + '</div>';
    var since = Date.now();
    if(el.__hhSkelObs) el.__hhSkelObs.disconnect();
    var obs = new MutationObserver(function(){
      if(el.querySelector('.m-skel-list')) return;
      obs.disconnect(); el.__hhSkelObs = null;
      if(Date.now() - since < 8000 && Date.now() - loadT > 4000) stagger(el); // on page load, content just appears
    });
    obs.observe(el, { childList: true });
    el.__hhSkelObs = obs;
  }
  // Single-number placeholder for a stat tile; hhSkeletonClear puts a dash back in any that are still waiting.
  var SKEL_NUM = '<span class="m-skel m-skel-num" aria-hidden="true"></span>';
  function skeletonNum(el){ el = byId(el); if(el && !el.querySelector('.m-skel')){ el.__hhSkel = true; el.innerHTML = SKEL_NUM; } }
  function skeletonClear(root){
    (byId(root) || document).querySelectorAll('.m-skel-num').forEach(function(s){ var p = s.parentNode; if(p) p.textContent = '—'; });
  }
  window.hhSkeleton = skeleton;
  window.hhSkeletonClear = skeletonClear;

  // 02 Staggered reveal: cards and rows fade in and rise 8px, 36ms apart, at most 12 of them (about 600ms in all).
  var RISE_SEL = '.m-welcome, .hh75-action-card, .ed-card, .hh-mo-tile, .ed-panel, .m-widgets > .m-card, .m-card, .sa-card, .card, .form-section, .sa-tile, .sa-inv-item, .sb-lb-congrats, tbody > tr, .ann-item, .m-feed > li, .m-chat-me, #m-tc-list li, .m-skel-row';
  function stagger(root){
    root = byId(root); if(!root || rm()) return;
    var vh = window.innerHeight || 800, picked = [], all = root.querySelectorAll(RISE_SEL);
    for(var i = 0; i < all.length && picked.length < 12; i++){
      var el = all[i];
      if(picked.some(function(p){ return p.contains(el); })) continue;
      var r = el.getBoundingClientRect();
      if(!r.height || r.bottom < 0) continue;
      if(r.top > vh) break;
      picked.push(el);
    }
    picked.forEach(function(el, n){
      el.style.setProperty('--m-i', n);
      el.classList.remove('m-rise'); void el.offsetWidth; el.classList.add('m-rise');
      var done = function(e){ if(e && (e.target !== el || e.animationName !== 'm-rise')) return; el.classList.remove('m-rise'); el.style.removeProperty('--m-i'); el.removeEventListener('animationend', done); };
      el.addEventListener('animationend', done);
      setTimeout(done, 1200);
    });
  }

  // 03 + 11 Numbers. A watched element tweens from the number it showed to the new one whenever anything writes its
  // text ("5/6", "1,284" and "$84.2k" animate their leading number; text without a number is set as is). The first
  // value counts up from 0, once; a later change (a live update) lands at once with a brief colour cue.
  var NUM_RE = /^(\D{0,2}?)(-?\d[\d,]*(?:\.\d+)?)([\s\S]*)$/;
  function parseNum(t){
    var m = NUM_RE.exec(String(t == null ? '' : t).trim()); if(!m) return null;
    var raw = m[2], dec = (raw.split('.')[1] || '').length;
    return { pre: m[1], val: parseFloat(raw.replace(/,/g, '')), dec: dec, commas: raw.indexOf(',') >= 0, post: m[3] };
  }
  function fmtNum(p, v){
    var s = p.commas ? v.toLocaleString('en-US', { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec }) : v.toFixed(p.dec);
    return p.pre + s + p.post;
  }
  function write(el, text){ el.__hhWritten = text; el.textContent = text; }
  // The last numbers each person saw, kept on the device, so a reload shows them at once instead of placeholders.
  var bootT = 0, primed = false, saveT = null;
  function cacheKey(){ var u = me(); return 'hh-dash-numbers-' + ((u && (u.uid || u.username)) || ''); }
  function readCache(){ try{ return JSON.parse(localStorage.getItem(cacheKey()) || '{}') || {}; }catch(e){ return {}; } }
  function saveSoon(){
    clearTimeout(saveT);
    saveT = setTimeout(function(){
      var out = {};
      DASH_NUMBERS.forEach(function(id){ var el = byId(id); var v = el && el.__hhTarget; if(el && !el.querySelector('.m-skel') && v && String(v).trim() !== '—') out[id] = v; });
      try{ localStorage.setItem(cacheKey(), JSON.stringify(out)); }catch(e){}
    }, 1500);
  }
  function inBoot(){ return bootT && Date.now() - bootT < 3500; }
  function pulse(el){
    if(rm()) return;
    // Colour only: the tile itself doesn't flash or glow.
    el.classList.remove('m-tick-num'); void el.offsetWidth; el.classList.add('m-tick-num');
    clearTimeout(el.__hhPulseT);
    el.__hhPulseT = setTimeout(function(){ el.classList.remove('m-tick-num'); }, 900);
  }
  function tweenTo(el, text){
    var p = parseNum(text), prev = el.__hhNum;
    cancelAnimationFrame(el.__hhRaf);
    el.__hhTarget = text;
    if(!p){ el.__hhNum = null; if(el.textContent !== text) write(el, text); return; }
    var from = prev ? prev.val : 0, settled = prev && el.__hhSince && Date.now() - el.__hhSince > 2500;
    el.__hhNum = p;
    if(!el.__hhSince) el.__hhSince = Date.now();
    if(rm() || from === p.val){ write(el, text); saveSoon(); return; }
    // Count up once, on first load. A later change (a live update) lands at once with a soft colour cue.
    if(prev){ if(settled && !inBoot()) pulse(el); write(el, text); saveSoon(); return; }
    var t0 = performance.now(), dur = 900;
    write(el, fmtNum(p, from));
    (function f(t){
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      if(k >= 1){ write(el, text); saveSoon(); return; }
      var v = from + (p.val - from) * e;
      write(el, fmtNum(p, p.dec ? v : Math.round(v)));
      el.__hhRaf = requestAnimationFrame(f);
    })(t0);
  }
  function watchNumber(el){
    el = byId(el); if(!el || el.__hhWatch) return;
    el.__hhWatch = new MutationObserver(function(){
      var t = el.textContent;
      if(t === el.__hhWritten) return;
      if(el.querySelector('.m-skel')){ cancelAnimationFrame(el.__hhRaf); if(!inBoot()){ el.__hhNum = null; el.__hhSince = 0; } return; }
      if(t === el.__hhTarget && el.__hhWritten != null){ write(el, el.__hhWritten); return; } // same value again: let the tween finish
      // "—" only means "not loaded yet": never let it replace a number that's already showing.
      if((!t.trim() || t.trim() === '—') && el.__hhNum){ write(el, el.__hhWritten != null ? el.__hhWritten : el.__hhTarget); return; }
      if(inBoot()){
        // While the page loads, several half-ready values arrive in a row: keep showing what was there and apply
        // only the last one, so the number changes once instead of flickering.
        var blank = !t.trim() || t.trim() === '—';
        el.__hhPending = t;
        if(el.__hhSkel) el.innerHTML = SKEL_NUM; else if(el.__hhWritten != null) write(el, el.__hhWritten);
        clearTimeout(el.__hhDeb);
        el.__hhDeb = setTimeout(function(){
          var v = el.__hhPending; if(v == null) return;
          if(el.__hhSkel && (!v.trim() || v.trim() === '—') && inBoot()) return; // still nothing: keep the shimmer
          el.__hhSkel = false; el.__hhPending = null; tweenTo(el, v);
        }, blank ? 900 : 450);
        return;
      }
      el.__hhSkel = false;
      tweenTo(el, t);
    });
    el.__hhWatch.observe(el, { childList: true, characterData: true, subtree: true });
  }
  window.hhSetNumber = function(el, v){ el = byId(el); if(!el) return; watchNumber(el); el.textContent = String(v); };
  var DASH_NUMBERS = ['ed-urgent-ann', 'ed-ack-needed', 'ed-my-tools', 'ed-timeoff', 'm-wel-1', 'm-wel-2', 'mcc-staffing-coverage', 'mcc-upcoming-pto',
    'ed-admin-pto', 'ed-admin-checked', 'ed-admin-repair', 'ed-admin-inspections', 'mcc-unread-msgs', 'mcc-jobs-at-risk', 'hh-v23-kpi-certs', 'home-milestone-count'];
  var TILE_SKELETONS = ['ed-urgent-ann', 'ed-ack-needed', 'ed-my-tools', 'ed-timeoff', 'm-wel-1', 'm-wel-2'];

  // 06 Chart tooltip: hover, tap or arrow keys pick a day; a guide line, a ring on the point and "Thu, 7 updates".
  function bindChart(wrap, pts, counts, labels){
    if(!wrap) return;
    wrap.__hh = { pts: pts, counts: counts, labels: labels };
    if(wrap.__hhBound) return; wrap.__hhBound = true;
    var tip = wrap.querySelector('.m-chart-tip'), guide = wrap.querySelector('.m-chart-guide'), hot = wrap.querySelector('.m-chart-hot'), idx = -1;
    function show(i){
      var d = wrap.__hh; if(!d || !d.pts.length) return;
      i = Math.max(0, Math.min(d.pts.length - 1, i)); idx = i;
      var x = d.pts[i][0] / 300 * 100, y = d.pts[i][1] / 110 * 100, n = d.counts[i];
      guide.style.left = hot.style.left = x + '%'; hot.style.top = y + '%';
      tip.textContent = d.labels[i] + ', ' + n + ' update' + (n === 1 ? '' : 's');
      wrap.classList.add('is-hover');
      var W = wrap.clientWidth, H = wrap.clientHeight, tw = tip.offsetWidth, th = tip.offsetHeight;
      var px = x / 100 * W, py = y / 100 * H;
      tip.style.left = Math.max(0, Math.min(W - tw, px - tw / 2)) + 'px';
      tip.style.top = (py - th - 12 < -8 ? py + 14 : py - th - 12) + 'px';
    }
    function hide(){ wrap.classList.remove('is-hover'); }
    function at(e){ var r = wrap.getBoundingClientRect(), d = wrap.__hh; return Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (d.pts.length - 1)); }
    wrap.addEventListener('pointermove', function(e){ show(at(e)); });
    wrap.addEventListener('pointerdown', function(e){ show(at(e)); });
    wrap.addEventListener('pointerleave', function(e){ if(e.pointerType === 'mouse' && document.activeElement !== wrap) hide(); });
    document.addEventListener('pointerdown', function(e){ if(!wrap.contains(e.target)) hide(); }, true);
    wrap.addEventListener('focus', function(){ show(idx < 0 ? wrap.__hh.pts.length - 1 : idx); });
    wrap.addEventListener('blur', hide);
    wrap.addEventListener('keydown', function(e){
      var n = wrap.__hh.pts.length, map = { ArrowLeft: idx - 1, ArrowRight: idx + 1, Home: 0, End: n - 1 };
      if(e.key in map){ e.preventDefault(); show(idx < 0 ? n - 1 : map[e.key]); }
      else if(e.key === 'Escape') hide();
    });
  }

  // 09 Live reflow (FLIP). hhLiveList(el, itemSelector, keyAttr) registers a list; hhMarkLive(el) is called just
  // before a live update re-renders it. New items slide in, kept items glide to their new place, changed ones get a soft tint.
  // First renders, filters and searches (nothing marked) are left alone.
  var LIVE_DEFAULTS = { 'asset-inventory-list': ['tr[data-tag]', 'data-tag'], 'asset-my-tools-list': ['tr[data-tag]', 'data-tag'], 'm-tc-list': ['[data-ch]', 'data-ch'] };
  function liveList(el, sel, attr){
    el = byId(el); if(!el) return null;
    if(el.__hhLive) return el.__hhLive;
    var def = LIVE_DEFAULTS[el.id] || [];
    var L = { el: el, sel: sel || def[0] || '[data-key]', attr: attr || def[1] || 'data-key', pending: null, at: 0 };
    el.__hhLive = L;
    new MutationObserver(function(){ onLiveMutation(L); }).observe(el, { childList: true, subtree: true });
    return L;
  }
  function snap(L){
    var base = L.el.getBoundingClientRect(), map = {}, n = 0;
    L.el.querySelectorAll(L.sel).forEach(function(it){ var k = it.getAttribute(L.attr); if(k == null || n > 120) return; n++; var r = it.getBoundingClientRect(); map[k] = { top: r.top - base.top, left: r.left - base.left, sig: it.textContent }; });
    // An empty-state message counts as a painted list (its first item may slide in); a skeleton doesn't.
    if(L.el.childElementCount && !L.el.querySelector('.m-skel-list')) map.__ready = { top: 0, left: 0, sig: '' };
    return map;
  }
  function markLive(el){
    var L = liveList(el); if(!L) return;
    if(!L.pending || Date.now() - L.at > 6000) L.pending = snap(L);
    L.at = Date.now();
  }
  function onLiveMutation(L){
    if(!L.pending) return;
    if(Date.now() - L.at > 6000){ L.pending = null; return; }
    var items = L.el.querySelectorAll(L.sel);
    if(!items.length) return;
    var old = L.pending; L.pending = null;
    if(!Object.keys(old).length || rm() || !L.el.offsetParent) return; // first render: leave it to the stagger
    var base = L.el.getBoundingClientRect(), vh = window.innerHeight || 800, moved = [];
    items.forEach(function(it){
      var k = it.getAttribute(L.attr); if(k == null) return;
      var r = it.getBoundingClientRect(); if(r.bottom < -40 || r.top > vh + 40 || !r.height) return;
      var o = old[k];
      if(!o){ it.classList.add('m-live-in'); setTimeout(function(){ it.classList.remove('m-live-in'); }, 700); return; }
      var dy = o.top - (r.top - base.top), dx = o.left - (r.left - base.left);
      if(Math.abs(dy) > 1 || Math.abs(dx) > 1){ it.style.transition = 'none'; it.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; moved.push(it); }
      else if(o.sig !== it.textContent){ it.classList.add('m-live-upd'); setTimeout(function(){ it.classList.remove('m-live-upd'); }, 1000); }
    });
    if(!moved.length) return;
    void L.el.offsetHeight;
    requestAnimationFrame(function(){
      moved.forEach(function(it){ it.style.transition = 'transform var(--hq-t-slide, 240ms) var(--hq-ease, cubic-bezier(.2,.8,.2,1))'; it.style.transform = ''; });
      setTimeout(function(){ moved.forEach(function(it){ it.style.transition = ''; }); }, 420);
    });
  }
  window.hhLiveList = liveList;
  window.hhMarkLive = function(){ for(var i = 0; i < arguments.length; i++) markLive(arguments[i]); };

  // Screens and the dashboard: rise once when a screen opens.
  // No entry fade on page load: every screen starts marked, and only a real navigation clears the mark for its target.
  function markNoEnter(){ document.querySelectorAll('.screen').forEach(function(s){ s.classList.add('m-no-enter'); }); }
  markNoEnter(); document.addEventListener('DOMContentLoaded', markNoEnter);
  var loadT = Date.now();
  function hookStagger(){
    ['goTo', 'hubSwitchTab'].forEach(function(name){
      var prior = window[name];
      if(typeof prior !== 'function' || prior.__mb) return;
      var w = function(id){
        var target = document.getElementById(name === 'hubSwitchTab' ? (id === 'home' ? 'home' : '') : id);
        var was = !!(target && target.classList.contains('active') && target.offsetParent !== null);
        // A real move to another screen (not start-up code re-showing the dashboard) gets the entry fade and reveal.
        var real = target && !was && Date.now() - loadT > 4000;
        document.querySelectorAll('.screen').forEach(function(s){ if(s !== target || !real) s.classList.add('m-no-enter'); });
        if(real) target.classList.remove('m-no-enter');
        var r = prior.apply(this, arguments);
        // With the page crossfade (js/hq-pagefade.js) the cards don't also rise in.
        if(real && !document.documentElement.classList.contains('hq-vt')) requestAnimationFrame(function(){ if(target.classList.contains('active')) stagger(target); });
        return r;
      };
      for(var k in prior) if(Object.prototype.hasOwnProperty.call(prior, k)) w[k] = prior[k];
      w.__mb = true; window[name] = w;
    });
  }
  // Live sources the screens don't follow on their own: new inspections and PW log entries while those screens are open.
  var extraLive = false;
  function startExtraLive(){
    if(extraLive || !window.HubDB || !me()) return; extraLive = true;
    var on = function(id){ var s = document.getElementById(id); return !!(s && s.classList.contains('active')); };
    var t1 = null, t2 = null;
    HubDB.subscribe('hub_truck_inspections', function(){ clearTimeout(t1); t1 = setTimeout(function(){ if(on('truckinspect') && typeof window.truckLoadInspections === 'function') window.truckLoadInspections(); }, 300); });
    HubDB.subscribe('hub_pw_logs', function(){ clearTimeout(t2); t2 = setTimeout(function(){ if(on('pwlog') && typeof window.pwRender === 'function') window.pwRender(); }, 300); });
  }
  // Put last-seen numbers (or, the very first time, a shimmer) in the tiles as soon as the dashboard shows.
  function primeNumbers(){
    if(primed || !me()) return; primed = true; bootT = Date.now();
    var cache = readCache();
    DASH_NUMBERS.forEach(function(id){
      var el = byId(id); if(!el) return;
      watchNumber(el);
      var c = cache[id];
      if(c != null && c !== ''){ write(el, c); el.__hhNum = parseNum(c); el.__hhTarget = c; el.__hhSince = Date.now(); el.__hhSkel = false; }
      else if(TILE_SKELETONS.indexOf(id) >= 0) skeletonNum(el);
    });
  }
  window.hhPrimeNumbers = function(){ try{ primeNumbers(); }catch(e){} };
  var signedInOnce = false;
  function onSignedIn(){
    if(signedInOnce || !me()) return; signedInOnce = true;
    primeNumbers();
    setTimeout(function(){ skeletonClear(document.getElementById('home')); }, 12000);
  }

  // ---------- wiring ----------
  function refresh(){
    applyIcons(); applyAccount(); hookGoTo(); hookStagger();
    if(me()){ DASH_NUMBERS.forEach(watchNumber); startExtraLive(); }
    SAVES.forEach(wrapSave);
    wrapCelebrate('approveReq', function(id){ var r = (window.whTimeOffRequests ? window.whTimeOffRequests() : []).filter(function(x){ return x.id === id; })[0]; return !r || r.status === 'approved'; });
    wrapCelebrate('annAcknowledge');
    wrapCelebrate('hhV18SaveRecognition');
    if(me()){ startLive(); if(document.getElementById('home') && document.getElementById('home').offsetParent !== null) renderWidgets(); }
  }
  var prevAfter = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prevAfter) try{ prevAfter(); }catch(e){} try{ onSignedIn(); }catch(e){} setTimeout(refresh, 400); setTimeout(refresh, 1500); };
  // Swap in the icons straight away so tiles don't change size a moment after the page appears.
  try{ applyIcons(); }catch(e){}
  document.addEventListener('DOMContentLoaded', function(){ try{ applyIcons(); if(me() && document.body.classList.contains('hub-authenticated')) placeWidgets(); if(me() && document.body.classList.contains('hub-authenticated')) primeNumbers(); }catch(e){} setTimeout(refresh, 500); });
  setInterval(function(){ applyIcons(); applyAccount(); }, 3000);
  if(document.readyState !== 'loading') setTimeout(refresh, 500);

  // Welcome card HQ: moves on its own (CSS: gentle float and a slow left-right turn); the pointer doesn't affect it.
})();
