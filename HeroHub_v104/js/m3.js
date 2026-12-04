// Material 3 pieces every screen shares (styles in css/m3.css):
//   hhSnack(msg, opts)  the snackbar: one short message at a time, with an optional action ("Undo", "Retry")
//   hhSheet(opts)       one panel for forms and details: slides up on phones, opens from the right on wider screens
//   hhFab(screen, opts) the main action button for a screen (phones: floating button; tablets: the rail's button)
//   hhDateRange(el, o)  a one-calendar date range picker
// It also builds the navigation bar (phones) and the navigation rail (tablets). Desktops keep the sidebar.
(function(){
  'use strict';
  var PHONE = 700, DESK = 1180;
  function icon(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 22) : ''; }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function signedIn(){ return !!window.authUser && document.body.classList.contains('hub-authenticated'); }
  function mode(){ var w = window.innerWidth; return w >= DESK ? 'desk' : w >= PHONE ? 'rail' : 'phone'; }
  function curScreen(){ var s = document.querySelector('.screen.active'); return s ? s.id : 'home'; }

  // ================= snackbar =================
  var host = null, live = null;
  function snackHost(){
    if(!host){ host = document.createElement('div'); host.className = 'm3-snack-host'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.appendChild(host); }
    return host;
  }
  // opts: { kind: 'ok' | 'error' | 'info', action: 'Undo', onAction: fn, ms, close: true }
  window.hhSnack = function(msg, opts){
    opts = opts || {};
    var h = snackHost();
    if(live) live.dismiss(true);
    var kind = opts.kind || 'ok', n = document.createElement('div');
    n.className = 'm3-snack is-' + kind;
    var ic = kind === 'error' ? 'alert-triangle' : kind === 'info' ? 'info' : 'check-circle';
    n.innerHTML = '<span class="m3-snack-ic">' + icon(ic, 22) + '</span><span class="m3-snack-t">' + esc(String(msg == null ? '' : msg).replace(/^✓\s*/, '')) + '</span>' +
      (opts.action ? '<button type="button" class="m3-snack-a">' + esc(opts.action) + '</button>' : '') +
      (opts.close || kind === 'error' || opts.action ? '<button type="button" class="m3-snack-x" aria-label="Dismiss">' + icon('x', 20) + '</button>' : '');
    var timer = null, done = false;
    var api = {
      dismiss: function(fast){
        if(done) return; done = true; clearTimeout(timer);
        if(live === api) live = null;
        if(fast){ n.remove(); return; }
        n.classList.add('is-out'); setTimeout(function(){ n.remove(); }, 200);
      }
    };
    var a = n.querySelector('.m3-snack-a');
    if(a) a.onclick = function(){ api.dismiss(); try{ if(opts.onAction) opts.onAction(); }catch(e){ if(window.console) console.error(e); } };
    var x = n.querySelector('.m3-snack-x'); if(x) x.onclick = function(){ api.dismiss(); };
    var ms = opts.ms || (opts.action ? 7000 : kind === 'error' ? 8000 : 4000);
    var arm = function(){ clearTimeout(timer); timer = setTimeout(function(){ api.dismiss(); }, ms); };
    n.addEventListener('mouseenter', function(){ clearTimeout(timer); });
    n.addEventListener('mouseleave', arm);
    n.addEventListener('focusin', function(){ clearTimeout(timer); });
    h.appendChild(n); arm(); live = api;
    return api;
  };
  // ================= sheet =================
  // opts: { title, body (html string or element), actions: [{ label, kind: 'filled'|'outlined'|'danger'|'text', run(sheet) -> false keeps it open }],
  //         side: force side sheet, onClose, wide }
  // Returns { el, body, close() }.
  var openSheets = [];
  window.hhSheet = function(opts){
    opts = opts || {};
    var side = opts.side || mode() !== 'phone';
    var scrim = document.createElement('div'); scrim.className = 'm3-scrim';
    var s = document.createElement('div');
    s.className = 'm3-sheet ' + (side ? 'is-side' : 'is-bottom');
    s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true');
    if(opts.wide && side) s.style.width = 'min(' + opts.wide + 'px, 100vw)';
    var tid = 'm3-sheet-t-' + Date.now();
    s.setAttribute('aria-labelledby', tid);
    s.innerHTML = '<div class="m3-grab" aria-hidden="true"></div>' +
      '<div class="m3-sheet-h"><h2 id="' + tid + '">' + esc(opts.title || '') + '</h2><button type="button" class="m3-sheet-x" aria-label="Close">' + icon('x', 22) + '</button></div>' +
      '<div class="m3-sheet-b"></div>' + (opts.actions && opts.actions.length ? '<div class="m3-sheet-f"></div>' : '');
    var body = s.querySelector('.m3-sheet-b');
    if(typeof opts.body === 'string') body.innerHTML = opts.body; else if(opts.body) body.appendChild(opts.body);
    var prevFocus = document.activeElement, closed = false;
    var api = { el: s, body: body, close: close, setBusy: setBusy };
    function close(){
      if(closed) return; closed = true;
      s.classList.add('is-out'); scrim.classList.add('is-out');
      setTimeout(function(){ s.remove(); scrim.remove(); }, 220);
      openSheets = openSheets.filter(function(x){ return x !== api; });
      if(!openSheets.length) document.body.classList.remove('m3-sheet-open');
      document.removeEventListener('keydown', onKey, true);
      try{ if(prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true }); }catch(e){}
      if(opts.onClose) try{ opts.onClose(); }catch(e){}
    }
    function setBusy(on){ s.querySelectorAll('.m3-sheet-f button').forEach(function(b){ b.disabled = !!on; }); }
    var foot = s.querySelector('.m3-sheet-f');
    (opts.actions || []).forEach(function(a){
      var b = document.createElement('button'); b.type = 'button';
      b.className = 'm3-btn is-' + (a.kind || 'filled') + (a.kind === 'danger' ? ' is-outlined' : '');
      b.textContent = a.label;
      b.onclick = function(){
        var r = a.run ? a.run(api) : undefined;
        if(r && typeof r.then === 'function'){ setBusy(true); r.then(function(v){ setBusy(false); if(v !== false) close(); }, function(){ setBusy(false); }); }
        else if(r !== false) close();
      };
      foot.appendChild(b);
    });
    function onKey(e){
      if(openSheets[openSheets.length - 1] !== api) return;
      if(e.key === 'Escape'){ e.stopPropagation(); close(); }
      if(e.key === 'Tab'){
        var f = [].filter.call(s.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'), function(el){ return el.offsetParent !== null; });
        if(!f.length) return;
        if(e.shiftKey && document.activeElement === f[0]){ e.preventDefault(); f[f.length - 1].focus(); }
        else if(!e.shiftKey && document.activeElement === f[f.length - 1]){ e.preventDefault(); f[0].focus(); }
      }
    }
    document.addEventListener('keydown', onKey, true);
    scrim.onclick = close;
    s.querySelector('.m3-sheet-x').onclick = close;
    // Drag the handle (or the header) down to close a bottom sheet.
    if(!side){
      var sy = 0, dy = 0, drag = false;
      var start = function(e){ var t = e.touches ? e.touches[0] : e; sy = t.clientY; dy = 0; drag = true; s.style.transition = 'none'; };
      var move = function(e){ if(!drag) return; var t = e.touches ? e.touches[0] : e; dy = Math.max(0, t.clientY - sy); s.style.transform = 'translateY(' + dy + 'px)'; };
      var end = function(){ if(!drag) return; drag = false; s.style.transition = 'transform .2s ease'; if(dy > 110) { s.style.transform = 'translateY(100%)'; setTimeout(close, 160); } else s.style.transform = ''; };
      [s.querySelector('.m3-grab'), s.querySelector('.m3-sheet-h')].forEach(function(z){ z.addEventListener('touchstart', start, { passive: true }); });
      s.addEventListener('touchmove', move, { passive: true });
      s.addEventListener('touchend', end);
    }
    document.body.appendChild(scrim); document.body.appendChild(s);
    document.body.classList.add('m3-sheet-open');
    openSheets.push(api);
    setTimeout(function(){ var f = s.querySelector('[autofocus]') || s.querySelector('.m3-sheet-x'); try{ f.focus({ preventScroll: true }); }catch(e){} }, 60);
    return api;
  };

  // ================= date range picker =================
  // o: { start: 'YYYY-MM-DD', end, min, single, onChange(start, end) }. Returns { get(), set(start, end) }.
  function iso(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parse(s){ if(!s) return null; var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  window.hhDateRange = function(el, o){
    o = o || {};
    var start = o.start || '', end = o.end || '', today = iso(new Date());
    var view = parse(start) || new Date(); view = new Date(view.getFullYear(), view.getMonth(), 1);
    function fmt(s){ var d = parse(s); return d ? d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : ''; }
    function days(){ if(!start) return 0; var a = parse(start), b = parse(end || start); return Math.round((b - a) / 864e5) + 1; }
    function paint(){
      var y = view.getFullYear(), m = view.getMonth(), first = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate();
      var minM = o.min ? parse(o.min) : null, prevOff = minM && (y < minM.getFullYear() || (y === minM.getFullYear() && m <= minM.getMonth()));
      var h = '<div class="m3-cal-h"><b aria-live="polite">' + MON[m] + ' ' + y + '</b>' +
        '<button type="button" class="m3-cal-nav" data-cal="-1" aria-label="Previous month"' + (prevOff ? ' disabled' : '') + '>' + icon('chevron-left', 20) + '</button>' +
        '<button type="button" class="m3-cal-nav" data-cal="1" aria-label="Next month">' + icon('chevron-right', 20) + '</button></div><div class="m3-cal-g" role="grid">';
      ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(function(d){ h += '<span class="m3-cal-dow" aria-hidden="true">' + d + '</span>'; });
      for(var i = 0; i < first; i++) h += '<span class="m3-cal-d is-mute"></span>';
      for(var d = 1; d <= n; d++){
        var s = iso(new Date(y, m, d)), e2 = end || start, cls = 'm3-cal-d';
        if(s === today) cls += ' is-today';
        if(start && s === start) cls += ' is-start';
        if(start && s === e2) cls += ' is-end';
        if(start && end && s > start && s < end) cls += ' is-in';
        var off = o.min && s < o.min;
        h += '<button type="button" class="' + cls + '" data-day="' + s + '"' + (off ? ' disabled' : '') + ' aria-label="' + esc(fmt(s)) + '" aria-pressed="' + (s >= start && s <= e2 && !!start) + '"><i>' + d + '</i></button>';
      }
      h += '</div>';
      if(!o.single) h += '<div class="m3-cal-sum">' + (start ? fmt(start) + (end && end !== start ? ' – ' + fmt(end) : '') + ' · ' + days() + (days() === 1 ? ' day' : ' days') : 'Tap the first day, then the last day') + '</div>';
      el.innerHTML = h;
    }
    el.classList.add('m3-cal');
    el.addEventListener('click', function(e){
      var nav = e.target.closest('[data-cal]');
      if(nav){ view = new Date(view.getFullYear(), view.getMonth() + Number(nav.getAttribute('data-cal')), 1); paint(); return; }
      var b = e.target.closest('[data-day]'); if(!b || b.disabled) return;
      var s = b.getAttribute('data-day');
      if(o.single){ start = end = s; }
      else if(!start || (start && end && end !== start) || s < start){ start = s; end = ''; }
      else if(s === start && !end){ end = s; }
      else end = s;
      paint();
      if(o.onChange) o.onChange(start, end || start);
    });
    paint();
    return {
      get: function(){ return { start: start, end: end || start, days: days() }; },
      set: function(a, b){ start = a || ''; end = b || ''; if(start){ var v = parse(start); view = new Date(v.getFullYear(), v.getMonth(), 1); } paint(); }
    };
  };

  // ================= floating toolbar =================
  // hhToolbar([{ label, icon, run, danger }]) shows it; hhToolbar(null) hides it.
  var ftb = null;
  window.hhToolbar = function(items){
    if(ftb){ ftb.remove(); ftb = null; }
    if(!items || !items.length) return;
    ftb = document.createElement('div'); ftb.className = 'm3-ftb'; ftb.setAttribute('role', 'toolbar'); ftb.setAttribute('aria-label', 'Actions for selected items');
    items.forEach(function(it){
      var b = document.createElement('button'); b.type = 'button'; b.className = 'm3-ftb-b' + (it.danger ? ' is-danger' : '');
      b.innerHTML = icon(it.icon, 22) + '<span>' + esc(it.label) + '</span>';
      b.onclick = function(e){ it.run(e, b); };
      ftb.appendChild(b);
    });
    document.body.appendChild(ftb);
  };

  // ================= navigation bar / rail =================
  // The 4 destinations + More. If someone can't open one (their tiles), the next one in the list takes its place.
  var DEST = [
    ['home', 'Home', 'home'], ['teamchat', 'Chat', 'messages'], ['boards', 'Boards', 'layout-kanban'], ['timeoff', 'Time Off', 'calendar-event'],
    ['myday', 'My Day', 'sunrise'], ['announcements', 'News', 'speakerphone'], ['upsells', 'Upsells', 'dollar'], ['truckinspect', 'Trucks', 'truck']
  ];
  var DOCK_EXTRA = [['checks', 'Checks', 'dollar'], ['calendar', 'Calendar', 'calendar-days']];
  function sideItem(id){ var s = document.getElementById('hh-desktop-sidebar'); return s && s.querySelector('.m-nav-item[data-item="' + id + '"]'); }
  function allowed(id){
    if(id === 'home') return true;
    var it = sideItem(id); if(!it) return false;
    return it.style.display !== 'none' && !it.hidden;
  }
  function badge(id){ var it = sideItem(id), b = it && it.querySelector('.m-nav-badge'); return b && !b.hidden ? b.textContent.trim() : ''; }
  var nav = null, lastKey = '', liquid = null;
  function navGo(go){
    if(go === 'more'){ if(window.hhOpenDrawer) window.hhOpenDrawer(); return false; }
    if(go === 'home'){ if(typeof window.hubSwitchTab === 'function') window.hubSwitchTab('home'); else window.goTo('home'); }
    else if(typeof window.goTo === 'function'){ window.goTo(go); if(go === 'timeoff' && window.showEmployee) window.showEmployee(); }
    try{ window.scrollTo({ top: 0 }); }catch(err){}
    setTimeout(paintNav, 0);
  }
  // ---------- Side dock labels (foldable iPhone, outer screen; css/mob-dash.css) ----------
  // The dock is icons only, so touching it slides every label out to the left. Sliding the thumb along it lights up the
  // label under the thumb, and lifting opens that page. The labels peek out once on their own the first time the dock shows.
  var skipClick = false, peekT = 0, scrub = null;
  function dockOn(){ return document.body.classList.contains('hq-side') && nav && nav.classList.contains('md-pillnav'); }
  function peek(ms){ nav.classList.add('is-peek'); clearTimeout(peekT); if(ms) peekT = setTimeout(function(){ nav.classList.remove('is-peek'); }, ms); }
  function dockAt(x, y){ var el = document.elementFromPoint(x, y); el = el && el.closest && el.closest('.m3-nav-i[data-m3-go]'); return el && nav.contains(el) ? el : null; }
  function mark(b){ nav.querySelectorAll('.is-scrub').forEach(function(x){ if(x !== b) x.classList.remove('is-scrub'); }); if(b) b.classList.add('is-scrub'); }
  function dockGestures(){
    nav.addEventListener('pointerdown', function(e){
      if(!dockOn()) return;
      var b = dockAt(e.clientX, e.clientY); scrub = { start: b, cur: b, moved: false };
      peek(0); mark(b);
    });
    nav.addEventListener('pointermove', function(e){
      if(!scrub) return;
      var b = dockAt(e.clientX, e.clientY); if(b === scrub.cur) return;
      scrub.cur = b; if(b !== scrub.start) scrub.moved = true; mark(b);
    });
    function end(go){
      if(!scrub) return; var s = scrub; scrub = null;
      if(go && s.moved && s.cur){ skipClick = true; setTimeout(function(){ skipClick = false; }, 400); navGo(s.cur.getAttribute('data-m3-go')); }
      else if(s.moved){ skipClick = true; setTimeout(function(){ skipClick = false; }, 400); }   // slid off the dock: open nothing
      setTimeout(function(){ mark(null); }, 220); peek(650);
    }
    nav.addEventListener('pointerup', function(){ end(true); });
    nav.addEventListener('pointercancel', function(){ end(false); });
  }
  var dockTaught = false;
  function teachDock(){
    if(dockTaught || !dockOn()) return; dockTaught = true;
    try{ if(sessionStorage.getItem('hq-dock-peek')) return; sessionStorage.setItem('hq-dock-peek', '1'); }catch(err){}
    setTimeout(function(){ if(dockOn()) peek(1800); }, 700);
  }
  function buildNav(){
    if(!nav){
      nav = document.createElement('nav'); nav.className = 'm3-nav'; nav.setAttribute('aria-label', 'Main');
      nav.addEventListener('click', function(e){
        if(skipClick){ skipClick = false; return; }   // a thumb slide already opened its page
        var b = e.target.closest('[data-m3-go]'); if(!b || b.classList.contains('mn-tab')) return; // the liquid bar calls navGo itself
        navGo(b.getAttribute('data-m3-go'));
      });
      dockGestures();
      document.body.appendChild(nav);
    }
    var picks = DEST.filter(function(d){ return allowed(d[0]); }).slice(0, 4);
    // The side dock (foldable iPhone, outer screen) has room for two more: Checks and Calendar.
    if(sideNow) DOCK_EXTRA.forEach(function(d){ if(allowed(d[0]) && !picks.some(function(p){ return p[0] === d[0]; })) picks.push(d); });
    // Phones get the dark pill bar (css/mob-dash.css): plain buttons, the current one a white pill with its label.
    // The liquid bar (js/hq-meniscus.js) stays available but is no longer used; the tablet rail keeps plain buttons.
    var pill = mode() === 'phone';
    var useLiquid = false;
    var key = (pill ? 'pill:' : 'rail:') + picks.map(function(p){ return p[0]; }).join(',');
    if(key !== lastKey){
      lastKey = key;
      if(liquid){ liquid.destroy(); liquid = null; }
      nav.className = 'm3-nav' + (pill ? ' md-pillnav' : '');
      document.body.classList.toggle('md-pill-on', pill);
      nav.style.cssText = '';
      if(useLiquid){
        nav.innerHTML = '';
        var items = picks.map(function(p){ return { id: p[0], label: p[1], icon: icon(p[2], 24) }; });
        items.push({ id: 'more', label: 'More', icon: icon('apps', 24) });
        liquid = window.hqMeniscus(nav, { items: items, index: navIndex(items), onSelect: function(i, it){ return navGo(it.id); } });
        liquid.items = items;
        paintNav();
        return;
      }
      nav.innerHTML = '<button type="button" class="m3-nav-logo" data-m3-go="home" aria-label="Hero HQ dashboard"><img src="assets/hero-hq-icon.svg" alt=""></button>' +
        '<button type="button" class="m3-nav-fab" id="m3-rail-fab" hidden></button>' +
        picks.map(function(p, i){ return '<button type="button" class="m3-nav-i" data-m3-go="' + p[0] + '" data-tip="' + p[1] + '" style="--i:' + (picks.length - i) + '"><span class="m3-nav-ic">' + icon(p[2], 24) + '<b class="m3-nav-badge" hidden></b></span><span>' + p[1] + '</span></button>'; }).join('') +
        '<button type="button" class="m3-nav-i" data-m3-go="more" data-tip="More" style="--i:0" aria-label="More pages"><span class="m3-nav-ic">' + icon('apps', 24) + '</span><span>More</span></button>';
      document.getElementById('m3-rail-fab').onclick = function(){ runFab(); };
    }
    paintNav();
    if(sideNow) teachDock();
  }
  // Which liquid-bar tab is current: the page's own tab, else More (a page reached from the list), none on sign-in.
  function navIndex(items){
    var cur = curScreen(), i;
    for(i = 0; i < items.length; i++) if(items[i].id === cur) return i;
    return cur === 'login' ? -1 : items.length - 1;
  }
  function paintNav(){
    if(!nav) return;
    if(liquid){
      var li = navIndex(liquid.items);
      liquid.set(li, true);   // no-op unless the page changed or the bead is off its tab
      liquid.items.forEach(function(it, i){ if(it.id !== 'more') liquid.badge(i, badge(it.id)); });
      return;
    }
    var cur = curScreen(), inPicks = false;
    nav.querySelectorAll('[data-m3-go]').forEach(function(b){
      var go = b.getAttribute('data-m3-go'); if(b.classList.contains('m3-nav-logo')) return;
      var on = go === cur; if(on) inPicks = true;
      if(on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      var bd = b.querySelector('.m3-nav-badge');
      if(bd){ var t = go === 'more' ? '' : badge(go); bd.hidden = !t; bd.textContent = t; if(t) b.setAttribute('aria-label', b.textContent.replace(t, '').trim() + ', ' + t + ' new'); else b.removeAttribute('aria-label'); }
    });
    var more = nav.querySelector('[data-m3-go="more"]');
    if(more){ if(!inPicks && cur !== 'login') more.setAttribute('aria-current', 'page'); else more.removeAttribute('aria-current'); }
  }

  // ================= FAB =================
  // hhFab('timeoff', { label: 'Request', icon: 'plus', run: fn, show: fn -> bool })
  var FABS = {
    upsells: { label: 'Log upsell', icon: 'plus', run: function(){ if(window.hqUpsellLog) window.hqUpsellLog(); } },
    announcements: { label: 'New post', icon: 'pen-new', show: function(){ var b = document.getElementById('ann-new-btn'); return !!(b && !b.hidden); }, run: function(){ if(window.annOpenComposer) window.annOpenComposer(); } },
    boards: { label: 'New item', icon: 'plus', show: function(){ return !!document.querySelector('#boards [data-bd-new]'); }, run: function(){ var b = document.querySelector('#boards [data-bd-new]'); if(b) b.click(); } }
  };
  window.hhFab = function(screen, o){ if(o) FABS[screen] = o; else delete FABS[screen]; paintFab(); };
  var fab = null;
  function curFab(){ var f = FABS[curScreen()]; if(!f) return null; try{ if(f.show && !f.show()) return null; }catch(e){ return null; } return f; }
  function runFab(){ var f = curFab(); if(f) try{ f.run(); }catch(e){ if(window.console) console.error(e); } }
  function paintFab(){
    var f = signedIn() && mode() !== 'desk' ? curFab() : null;
    if(!fab){ fab = document.createElement('button'); fab.type = 'button'; fab.className = 'm3-fab'; fab.hidden = true; fab.onclick = runFab; document.body.appendChild(fab); }
    var html = f ? icon(f.icon || 'plus', 24) + '<span>' + esc(f.label) + '</span>' : '';
    if(fab.__h !== html){ fab.innerHTML = html; fab.__h = html; }
    fab.hidden = !f || mode() !== 'phone';
    document.body.classList.toggle('m3-has-fab', !!f && mode() !== 'desk');
    var rf = document.getElementById('m3-rail-fab');
    if(rf){ rf.hidden = !f; if(f){ var rh = icon(f.icon || 'plus', 24); if(rf.__h !== rh){ rf.innerHTML = rh; rf.__h = rh; } rf.setAttribute('aria-label', f.label); rf.title = f.label; } }
  }

  // ================= wiring =================
  // Foldable iPhone, outer screen: the status bar runs down one side and the phone reports a wide inset on that side only.
  // Ordinary iPhones report no side inset upright and both sides when turned, so they never match.
  var probe = null, sideNow = '';
  function sideStrip(){
    if(!probe){ probe = document.createElement('div'); probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
      document.body.appendChild(probe); }
    var cs = getComputedStyle(probe), l = parseFloat(cs.paddingLeft) || 0, r = parseFloat(cs.paddingRight) || 0;
    var side = mode() !== 'phone' ? '' : (r >= 30 && l < 4) ? 'r' : (l >= 30 && r < 4) ? 'l' : '';
    if(side === sideNow) return; sideNow = side;
    document.body.classList.toggle('hq-side', !!side);
    document.body.classList.toggle('hq-side-r', side === 'r');
    document.body.classList.toggle('hq-side-l', side === 'l');
  }
  window.hqSideStrip = function(){ return sideNow; };
  function apply(){
    sideStrip();
    var on = signedIn(), m = mode();
    document.body.classList.toggle('m3-bnav', on && m === 'phone');
    document.body.classList.toggle('m3-rail', on && m === 'rail');
    if(on && m !== 'desk') buildNav(); else if(nav) paintNav();
    paintFab();
  }
  // Phones: the bar steps aside while the keyboard is up, so the field you're typing in has room.
  document.addEventListener('focusin', function(e){
    var t = e.target;
    if(mode() === 'phone' && t && t.matches && t.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable="true"]'))
      document.body.classList.add('m3-nav-hide');
  });
  document.addEventListener('focusout', function(){ setTimeout(function(){ var a = document.activeElement; if(!a || !a.matches || !a.matches('input, textarea, select, [contenteditable="true"]')) document.body.classList.remove('m3-nav-hide'); }, 60); });
  window.addEventListener('resize', apply);
  document.addEventListener('DOMContentLoaded', function(){ apply(); setTimeout(apply, 800); });
  setInterval(apply, 1000);
  setInterval(function(){
    if(typeof window.goTo === 'function' && !window.goTo.__m3){ var prior = window.goTo; window.goTo = function(){ var r = prior.apply(this, arguments); setTimeout(apply, 60); return r; }; for(var k in prior) if(prior.hasOwnProperty(k)) window.goTo[k] = prior[k]; window.goTo.__m3 = true; }
  }, 500);
  window.hhM3Apply = apply;
})();
