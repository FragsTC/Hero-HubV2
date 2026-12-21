// Hero HQ 8 interface layer: icons, the signed-in person in the sidebar, the notification bell, busy buttons,
// toasts and confetti. Styling is in css/materialm.css.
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
    admin: 'settings', announcements: 'speakerphone', pwlog: 'clock-hour-4', touchup: 'brush', upsells: 'dollar', calendar: 'calendar-event', uniforms: 'shirt', settings: 'settings', digest: 'activity', hcmembers: 'medal', galaxy: 'orbit', forms: 'document', bids: 'clipboard-check'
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
    window.goTo = function(id){ var r = prior.apply(this, arguments); markActive(id); return r; };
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
  var SAVES = ['annPost', 'truckSubmitInspection', 'assetCheckOut', 'assetCheckIn', 'assetAddNew',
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

  // Live: when the asset log changes, refresh the shared copy the Home cards and menu counts read.
  var liveStarted = false;
  function startLive(){
    if(liveStarted || !window.HubDB || !me()) return; liveStarted = true;
    var t = null;
    HubDB.subscribe('hub_asset_events', function(){ clearTimeout(t); t = setTimeout(function(){
      try{ if(typeof window.hh51ResetDashCache === 'function') window.hh51ResetDashCache(); }catch(e){}
      // The Assets screen's own live stream refreshes the asset log; otherwise fetch it fresh here.
      var reload = !window.assetLiveStream && typeof window.hh51FetchJsonCached === 'function';
      Promise.resolve(reload ? window.hh51FetchJsonCached('assetLog', 'hub_asset_events', 0).then(function(d){ window.assetLatestData = d; }).catch(function(){}) : null)
        .then(function(){ if(typeof window.employeeDashboardLoad === 'function') window.employeeDashboardLoad('tick'); });
    }, 600); });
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
  var bootT = 0;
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
    if(rm() || from === p.val){ write(el, text); return; }
    // Count up once, on first load. A later change (a live update) lands at once with a soft colour cue.
    if(prev){ if(settled && !inBoot()) pulse(el); write(el, text); return; }
    var t0 = performance.now(), dur = 900;
    write(el, fmtNum(p, from));
    (function f(t){
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      if(k >= 1){ write(el, text); return; }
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
  // ---------- wiring ----------
  function refresh(){
    applyIcons(); applyAccount(); hookGoTo(); hookStagger();
    if(me()) startExtraLive();
    SAVES.forEach(wrapSave);
    wrapCelebrate('approveReq', function(id){ var r = (window.whTimeOffRequests ? window.whTimeOffRequests() : []).filter(function(x){ return x.id === id; })[0]; return !r || r.status === 'approved'; });
    wrapCelebrate('annAcknowledge');
    if(me()) startLive();
  }
  var prevAfter = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prevAfter) try{ prevAfter(); }catch(e){} setTimeout(refresh, 400); setTimeout(refresh, 1500); };
  // Swap in the icons straight away so tiles don't change size a moment after the page appears.
  try{ applyIcons(); }catch(e){}
  document.addEventListener('DOMContentLoaded', function(){ try{ applyIcons(); }catch(e){} setTimeout(refresh, 500); });
  setInterval(function(){ applyIcons(); applyAccount(); }, 3000);
  if(document.readyState !== 'loading') setTimeout(refresh, 500);

  // Welcome card HQ: moves on its own (CSS: gentle float and a slow left-right turn); the pointer doesn't affect it.
})();
