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
  // A foldable iPhone's screens (status bar in a strip down one side) use the side dock at any width below desktop,
  // so the inner screen keeps the same dock as the outer one instead of switching to the rail.
  function mode(){ var w = window.innerWidth; return w >= DESK ? 'desk' : (w >= PHONE && !sideNow) ? 'rail' : 'phone'; }
  function curScreen(){ var s = document.querySelector('.screen.active'); return s ? s.id : 'home'; }
  // The React chrome (src/chrome, html.hq-rchrome) draws the snackbar, sheets, the floating toolbar, the phone tab bar,
  // the tablet rail, the + button and its list. This file then keeps the rules and the data (which pages, badges, the
  // page's main action) and draws only the foldable iPhone's side dock, which stays here.
  function rc(){ return !!window.hqChromeReact; }
  function rcBar(){ return rc() && !sideNow; }
  function emitChrome(){ try{ document.dispatchEvent(new CustomEvent('hq:chrome')); }catch(e){} }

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
    var prevFocus = document.activeElement, closed = false, busy = false;
    // api.cancelled: the sheet was closed (Cancel, X, Escape, the scrim) while a save was still running. The save
    // finishes once on its own; its result is then ignored here (it never closes or re-enables anything twice).
    var api = { el: s, body: body, close: close, setBusy: setBusy, cancelled: false };
    function close(){
      if(closed) return; closed = true;
      if(busy) api.cancelled = true;
      s.classList.add('is-out'); scrim.classList.add('is-out');
      setTimeout(function(){ s.remove(); scrim.remove(); }, 220);
      openSheets = openSheets.filter(function(x){ return x !== api; });
      if(!openSheets.length) document.body.classList.remove('m3-sheet-open');
      document.removeEventListener('keydown', onKey, true);
      try{ if(prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true }); }catch(e){}
      if(opts.onClose) try{ opts.onClose(); }catch(e){}
    }
    // While a save runs every footer button is disabled except Cancel (an action marked cancel: true, or labelled
    // Cancel / Close / Not Now), so a hung save never traps the sheet open.
    function isCancel(a){ return !!(a && (a.cancel || /^(cancel|close|not now)$/i.test(String(a.label || '').trim()))); }
    function setBusy(on){ busy = !!on; s.querySelectorAll('.m3-sheet-f button').forEach(function(b){ b.disabled = !!on && !b.hasAttribute('data-cancel'); }); }
    var foot = s.querySelector('.m3-sheet-f');
    (opts.actions || []).forEach(function(a){
      var b = document.createElement('button'); b.type = 'button';
      b.className = 'm3-btn is-' + (a.kind || 'filled') + (a.kind === 'danger' ? ' is-outlined' : '');
      b.textContent = a.label;
      var cancel = isCancel(a); if(cancel) b.setAttribute('data-cancel', '');
      b.onclick = function(){
        if(closed) return;
        // Cancel mid-save just closes: it doesn't run its own action, and the running save can't apply twice.
        if(busy){ if(cancel) close(); return; }
        var r = a.run ? a.run(api) : undefined;
        // On success the buttons stay disabled while the sheet closes, so a second click can't run the action again.
        if(r && typeof r.then === 'function'){ setBusy(true); r.then(function(v){ if(closed) return; if(v !== false) close(); else setBusy(false); }, function(){ if(!closed) setBusy(false); }); }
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
      if(!o.single) h += '<div class="m3-cal-sum">' + (start ? fmt(start) + (end && end !== start ? ' – ' + fmt(end) : '') + ', ' + days() + (days() === 1 ? ' day' : ' days') : 'Tap the first day, then the last day') + '</div>';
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
    ['home', 'Home', 'home'], ['teamchat', 'Chat', 'messages'], ['boards', 'Boards', 'layout-kanban'], ['smjobs', 'Jobs', 'calendar-event'], ['timeoff', 'Time Off', 'calendar-event'],
    ['myday', 'My Day', 'sunrise'], ['announcements', 'Announcements', 'speakerphone'], ['upsells', 'Upsells', 'dollar'], ['truckinspect', 'Trucks', 'truck']
  ];
  // The side dock (foldable iPhone) adds Calendar; Checks sits behind your initials with the other pages, and Add
  // (in the small capsule above the dock) logs a new check.
  var DOCK_EXTRA = [['calendar', 'Calendar', 'calendar-days']];
  function sideItem(id){ var s = document.getElementById('hh-desktop-sidebar'); return s && s.querySelector('.m-nav-item[data-item="' + id + '"]'); }
  function allowed(id){
    if(id === 'home') return true;
    if(id === 'smjobs' && !(window.hqSm && window.hqSm.can())) return false;   // the pilot page: never before hub_sm_me said yes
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
  // ---------- Side dock (foldable iPhone, outer screen; css/dock.css) ----------
  // Glass dock, icons only. A white pill marks the current page and stretches as it glides to the next one.
  // Ticker: hold an icon (or slide off it) and the dock's own glass grows out sideways at that row, just wide enough
  // for its name. Slide and the bump follows the thumb, the name rolling up or down; lift to open, slide off to cancel.
  // A quick tap opens the page straight away. Badges pop in.
  var skipClick = false, dk = null;
  var RM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  // inner lines take the pill's colour (white pill in dark mode, navy pill in light mode) so they read as cut-outs
  var DK_FILL = {   // solid versions of the dock icons for the current page; inner lines are white on the dark fill
    'home': '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="currentColor"/>',
    'messages': '<path d="M12 21a9 9 0 1 0-8-4.9L3 21l4.9-1A9 9 0 0 0 12 21z" fill="currentColor"/><path d="M8 10.5h8M8 14h5" class="hq-dk-in"/>',
    'layout-kanban': '<rect x="3" y="3" width="18" height="18" rx="4" fill="currentColor"/><path d="M8 7v6M12 7v3M16 7v8" class="hq-dk-in"/>',
    'calendar-event': '<rect x="2.5" y="4" width="19" height="17" rx="4" fill="currentColor"/><path d="M7.5 2.5v3M16.5 2.5v3"/><path d="M2.5 9h19" class="hq-dk-in"/><circle cx="16.5" cy="16" r="1.5" class="hq-dk-inf" stroke="none"/>',
    'dollar': '<circle cx="12" cy="12" r="9.5" fill="currentColor"/><path d="M12 6.5v11M15 9.2c0-1.3-1.3-2.2-3-2.2s-3 .9-3 2.2 1.3 2 3 2.3 3 1 3 2.3-1.3 2.2-3 2.2-3-.9-3-2.2" class="hq-dk-in"/>',
    'calendar-days': '<rect x="2.5" y="4" width="19" height="17" rx="4" fill="currentColor"/><path d="M7.5 2.5v3M16.5 2.5v3"/><path d="M2.5 9h19" class="hq-dk-in"/><g class="hq-dk-inf" stroke="none"><circle cx="7" cy="13" r="1"/><circle cx="12" cy="13" r="1"/><circle cx="17" cy="13" r="1"/><circle cx="7" cy="17" r="1"/><circle cx="12" cy="17" r="1"/></g>',
    'apps': '<g fill="currentColor"><rect x="3" y="3" width="7.5" height="18" rx="2.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2.5"/></g>'
  };
  function dockOn(){ return document.body.classList.contains('hq-side') && nav && nav.classList.contains('md-pillnav') && !!dk; }
  function dkItems(){ return [].slice.call(nav.querySelectorAll('.m3-nav-i[data-m3-go]')); }
  // Adds the dock's glass, pill, the Ticker surface and the rolling names (after the buttons are built)
  function dockDecor(){
    var its = dkItems(), ns = 'http://www.w3.org/2000/svg';
    var base = document.createElement('span'); base.className = 'hq-dk-base'; base.setAttribute('aria-hidden', 'true');
    var pill = document.createElement('span'); pill.className = 'hq-dk-pill'; pill.setAttribute('aria-hidden', 'true');
    // the Ticker: one glass piece slides out from under the dock at the held row, the name inside it, so the
    // name and the glass always move together; only transforms animate, so the phone never redraws the shape
    var ex = document.createElement('span'); ex.className = 'hq-dk-ex'; ex.setAttribute('aria-hidden', 'true');
    ex.innerHTML = '<span class="hq-dk-ft is-t"></span><span class="hq-dk-ft is-b"></span><span class="hq-dk-cl"><span class="hq-dk-bp"><span class="hq-dk-w"><span class="hq-dk-r">' +
      its.map(function(b){ return '<span>' + esc(b.getAttribute('data-name')) + '</span>'; }).join('') + '</span></span></span></span>';
    [base, ex, pill].forEach(function(el){ nav.insertBefore(el, nav.firstChild); });
    its.forEach(function(b){
      var ic = b.querySelector('.m3-nav-ic'), o = ic && ic.querySelector('svg'), name = b.getAttribute('data-ic'), f = DK_FILL[name];
      if(!o || !f) return;
      o.classList.add('hq-dk-o');
      ic.insertAdjacentHTML('afterbegin', '<svg class="hq-dk-f" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + f + '</svg>');
      b.classList.add('hq-dk-hasf');
    });
    dk = { base: base, pill: pill, ex: ex, bp: ex.querySelector('.hq-dk-bp'), roll: ex.querySelector('.hq-dk-r'), pillY: null, off: 0, hold: null };
  }
  var yOf = function(b){ return b.offsetTop; };
  // the pill: glides to the current page, stretching tall on the way like a drop of water
  function pillTo(b, animate){
    if(!dk) return;
    if(!b){ dk.pill.style.opacity = '0'; dk.pillY = null; return; }
    var y1 = yOf(b), y0 = dk.pillY; dk.pill.style.opacity = '';
    dk.pill.style.transform = 'translateY(' + y1 + 'px)';
    if(animate && y0 != null && y0 !== y1 && !RM.matches && dk.pill.animate){
      var k = (Math.abs(y1 - y0) + 50) / 50, mid = Math.min(y0, y1);
      dk.pill.animate([
        { transform: 'translateY(' + y0 + 'px) scaleY(1)', transformOrigin: 'top' },
        { transform: 'translateY(' + mid + 'px) scaleY(' + k + ')', transformOrigin: 'top', offset: .42, easing: 'cubic-bezier(.3,.7,.2,1)' },
        { transform: 'translateY(' + y1 + 'px) scaleY(1)', transformOrigin: 'top' }
      ], { duration: 340, easing: 'cubic-bezier(.4,0,.2,1)' });
    }
    dk.pillY = y1;
  }
  function nearest(cy){
    var r = nav.getBoundingClientRect(), best = null, d = 1e9;
    dkItems().forEach(function(b){ var c = r.top + b.offsetTop + b.offsetHeight / 2, dd = Math.abs(c - cy); if(dd < d){ d = dd; best = b; } });
    return best;
  }
  function overItem(b){
    var h = dk.hold; if(h) h.over = b;
    dkItems().forEach(function(x){ x.classList.toggle('is-over', x === b); });
    if(!b) return;
    var its = dkItems(), i = its.indexOf(b), nm = dk.roll.children[i], first = i === 0, last = i === its.length - 1;
    // the first and last rows meet the dock's own end: the bump runs flush to that end and the fillet that
    // would hang past it is dropped, so no tab sticks out above or below the dock
    nav.classList.toggle('is-tk-first', first); nav.classList.toggle('is-tk-last', last);
    dk.roll.style.transform = 'translateY(' + (-i * ((nm && nm.offsetHeight) || 50)) + 'px)';
    dk.ex.style.transform = 'translateY(' + (first ? 0 : yOf(b)) + 'px)';
    dk.bp.style.width = ((nm ? nm.offsetWidth : 80) + 20) + 'px';
  }
  function beginHold(){
    var h = dk.hold; if(!h || h.on) return; h.on = true;
    try{ nav.setPointerCapture(h.id); }catch(err){}
    clearTimeout(dk.off);
    var still = [dk.roll, dk.ex, dk.bp];
    if(!nav.classList.contains('is-tk')) still.forEach(function(el){ el.style.transition = 'none'; });
    overItem(h.start);
    dk.ex.offsetWidth; still.forEach(function(el){ el.style.transition = ''; });
    nav.classList.add('is-tk', 'is-held');
  }
  function endHold(commit){
    var h = dk && dk.hold; if(!h) return; clearTimeout(h.t); dk.hold = null;
    if(!h.on) return;   // a quick tap: the click opens the page
    skipClick = true; setTimeout(function(){ skipClick = false; }, 350);
    nav.classList.remove('is-held');
    clearTimeout(dk.off); dk.off = setTimeout(function(){ nav.classList.remove('is-tk'); }, 220);
    var go = commit && h.over ? h.over.getAttribute('data-m3-go') : null;
    overItem(null);
    if(go) navGo(go);
  }
  function dockGestures(){
    nav.addEventListener('pointerdown', function(e){
      if(!dockOn() || e.button > 0) return;
      var el = e.target.closest && e.target.closest('.m3-nav-i[data-m3-go]'); if(!el) return;
      dk.hold = { id: e.pointerId, start: el, over: el, on: false, t: setTimeout(beginHold, 220) };
    });
    nav.addEventListener('pointermove', function(e){
      var h = dk && dk.hold; if(!h) return;
      var b = nearest(e.clientY);
      if(!h.on && b !== h.start){ clearTimeout(h.t); beginHold(); }
      if(!h.on) return;
      var r = nav.getBoundingClientRect(), off = e.clientY < r.top - 40 || e.clientY > r.bottom + 40;   // slid well off the dock: nothing picked
      if(off) b = null;
      if(b !== h.over) overItem(b);
    });
    nav.addEventListener('pointerup', function(){ endHold(true); });
    nav.addEventListener('pointercancel', function(){ endHold(false); });
    nav.addEventListener('keydown', function(e){ if(e.key === 'Escape' && dk && dk.hold) endHold(false); });
    nav.addEventListener('contextmenu', function(e){ if(dockOn()) e.preventDefault(); });   // a long press shouldn't open the phone's menu
  }
  // The dock stays put while scrolling (it used to tuck off the edge); it still steps aside while typing (m3-nav-hide).
  // a badge that appears pops in; one that clears shrinks away
  // Duo dock: a few soft pulses when a count arrives or goes up (css/dock.css .is-pulse), then still.
  function pulse(el){
    if(!el || RM.matches) return;
    el.classList.remove('is-pulse'); void el.offsetWidth; el.classList.add('is-pulse');
    clearTimeout(el.__pt); el.__pt = setTimeout(function(){ el.classList.remove('is-pulse'); }, 5000);
  }
  function badgeTo(bd, t){
    var was = bd.hidden ? '' : bd.textContent;
    if(t === was) return false;
    var up = !!t && (!was || (parseInt(t, 10) || 0) > (parseInt(was, 10) || 0));
    var anim = dockOn() && !RM.matches && bd.animate;
    bd.__clear = false;
    if(t){ bd.textContent = t; bd.hidden = false;
      if(anim && !was) bd.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.18)', opacity: 1, offset: .55 }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
    else if(anim){ bd.__clear = true; bd.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.6)', opacity: 0 }], { duration: 140, easing: 'cubic-bezier(.4,0,1,1)' }).onfinish = function(){ if(bd.__clear){ bd.hidden = true; bd.textContent = ''; bd.__clear = false; } }; }
    else { bd.hidden = true; bd.textContent = ''; }
    return up;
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
    // People on the ServiceMinder pilot get Jobs in place of Time Off (Time Off stays under More).
    var jobsOn = allowed('smjobs');
    var picks = DEST.filter(function(d){ return allowed(d[0]) && !(jobsOn && d[0] === 'timeoff'); }).slice(0, 4);
    // The side dock (foldable iPhone, outer screen) has room for two more: Checks and Calendar.
    if(sideNow) DOCK_EXTRA.forEach(function(d){ if(allowed(d[0]) && !picks.some(function(p){ return p[0] === d[0]; })) picks.push(d); });
    // Phones get the dark pill bar (css/dock.css): plain buttons, the current one a white pill with its label.
    // The liquid bar (js/hq-meniscus.js) stays available but is no longer used; the tablet rail keeps plain buttons.
    var pill = mode() === 'phone';
    var useLiquid = false;
    var key = (pill ? 'pill:' : 'rail:') + (sideNow ? 'side:' : '') + picks.map(function(p){ return p[0]; }).join(',');
    if(key !== lastKey){
      lastKey = key;
      if(liquid){ liquid.destroy(); liquid = null; }
      nav.className = 'm3-nav' + (pill ? ' md-pillnav' : ''); dk = null;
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
        picks.map(function(p){ return '<button type="button" class="m3-nav-i" data-m3-go="' + p[0] + '" data-name="' + p[1] + '" data-ic="' + p[2] + '"><span class="m3-nav-ic">' + icon(p[2], 24) + '<b class="m3-nav-badge" hidden></b></span><span>' + p[1] + '</span></button>'; }).join('') +
        (pill && sideNow ? '<button type="button" class="m3-nav-i hq-dk-me" data-m3-go="more" data-name="You" data-ic="avatar" aria-label="Your account and more pages"><span class="m3-nav-ic"><span class="hq-dk-av">' + esc(meInitials()) + '</span></span><span>You</span></button>'
          : '<button type="button" class="m3-nav-i" data-m3-go="more" data-name="More" data-ic="apps" aria-label="More pages"><span class="m3-nav-ic">' + icon('apps', 24) + '</span><span>More</span></button>');
      document.getElementById('m3-rail-fab').onclick = function(){ runFab(); };
      if(pill && sideNow){ dockDecor(); dockFit(); if(document.fonts) document.fonts.ready.then(function(){ if(nav.classList.contains('md-pillnav')) dockFit(); }); }
      actDock(pill && sideNow);
    }
    paintNav();
  }
  function meInitials(){
    var u = window.authUser || {}, n = String(u.username || u.displayName || '').trim();
    return n.split(/\s+/).map(function(p){ return p.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?';
  }
  // ---------- Side dock actions (foldable iPhone): a small capsule above the dock, like Instagram's ----------
  // Add opens a short list of things to start from any page (the open page's own action first); the bell opens
  // notifications. On the Duo they replace the page's floating action button and the bell in the header cut-out.
  var act = null;
  function unreadN(){ try{ return window.hhNotify && typeof window.hhNotify.unread === 'function' ? window.hhNotify.unread() : 0; }catch(e){ return 0; } }
  function actDock(on){
    if(!on){ if(act){ act.remove(); act = null; } return; }
    if(!act){
      act = document.createElement('div'); act.className = 'hq-dk-act'; act.setAttribute('role', 'group'); act.setAttribute('aria-label', 'Quick actions');
      act.innerHTML = '<button type="button" class="hq-dk-a" data-dk-act="add" aria-haspopup="dialog" aria-label="Add"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg></button>' +
        '<button type="button" class="hq-dk-a" data-dk-act="bell" aria-label="Notifications">' + icon('bell', 24) + '<i class="hq-dk-dot" hidden></i></button>';
      act.addEventListener('click', function(e){
        var b = e.target.closest('[data-dk-act]'); if(!b) return;
        if(b.getAttribute('data-dk-act') === 'add') openAdd(b);
        else if(window.hhNotify && window.hhNotify.togglePanel){ e.stopPropagation(); window.hhNotify.togglePanel(b); }
        else if(window.goTo) window.goTo('announcements');
      });
      document.body.appendChild(act);
    }
    paintAct(); placeAct();
  }
  function paintAct(){
    if(!act) return;
    var n = unreadN(), b = act.querySelector('[data-dk-act="bell"]');
    b.querySelector('.hq-dk-dot').hidden = !n;
    b.setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' unread' : ''));
  }
  // sits 12px above the dock: the CSS anchors it to the bottom like the dock, using the dock's height, so it
  // never drifts when the page bounces or the window height changes
  function placeAct(){
    if(!act || !nav) return;
    var h = nav.offsetHeight; if(!h) return;
    if(act.__h !== h){ act.__h = h; document.body.style.setProperty('--dk-h', h + 'px'); }
  }
  document.addEventListener('hh-notify-change', paintAct);
  window.addEventListener('resize', function(){ placeAct(); });
  function isMgr(){ var r = String((window.authUser && window.authUser.role) || document.documentElement.dataset.role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function addItems(){
    var out = [], f = curFab();
    if(f) out.push({ key: 'page', label: f.label, icon: f.icon || 'plus', run: runFab });
    if(allowed('pricing')) out.push({ key: 'quote', label: 'Residential quote', icon: 'calculator', run: function(){ window.goTo('pricing'); } });
    if(allowed('timeoff') && curScreen() !== 'timeoff') out.push({ key: 'timeoff', label: 'Request time off', icon: 'calendar-event', run: function(){
      window.goTo('timeoff'); if(window.showEmployee) window.showEmployee();
      setTimeout(function(){ if(window.hqOpenTimeoffRequest) window.hqOpenTimeoffRequest(); }, 80); } });
    if(allowed('checks') && window.hqLogCheck) out.push({ key: 'check', label: 'Log a check', icon: 'cheque', run: function(){ window.hqLogCheck(); } });
    if(isMgr() && allowed('touchups') && window.hqLogTouchup && curScreen() !== 'touchups') out.push({ key: 'touchup', label: 'Log a touch-up', icon: 'squeegee', run: function(){ window.hqLogTouchup(); } });
    if(isMgr() && allowed('assets') && window.hqEquipRequest) out.push({ key: 'equip', label: 'Equipment request', icon: 'tool', run: function(){ window.hqEquipRequest(); } });
    var seen = {};
    return out.filter(function(i){ var k = i.label.toLowerCase(); if(seen[k]) return false; seen[k] = 1; return true; });
  }
  // Speed dial: + opens the things you can start, each with its name, fanned out beside the button
  // (above the floating button on a phone, to the side of the dock on the Duo). The + turns into a close button.
  var sd = null, sdAnchor = null, sdItems = [];
  function openAdd(anchor){
    if(rcBar() && window.hqChrome && window.hqChrome.dial) return window.hqChrome.dial.toggle(anchor);
    anchor = anchor || (act && act.querySelector('[data-dk-act="add"]')) || fab;
    if(sd){ closeDial(); return; }
    var items = addItems();
    if(!items.length){ if(window.hhSnack) window.hhSnack('Nothing to add from here.'); return; }
    if(items.length === 1){ items[0].run(); return; }
    openDial(anchor, items);
  }
  function openDial(anchor, items){
    sdItems = items; sdAnchor = anchor;
    var side = document.body.classList.contains('hq-side');
    sd = document.createElement('div'); sd.className = 'hq-sd' + (side ? ' is-side' : '');
    sd.innerHTML = '<div class="hq-sd-scrim"></div><div class="hq-sd-list" role="dialog" aria-modal="true" aria-label="Add">' +
      items.map(function(i, n){ return '<button type="button" class="hq-sd-i' + (i.key === 'page' ? ' is-page' : '') + '" data-k="' + i.key + '" style="--sd-n:' + n + '">' +
        '<span class="hq-sd-l">' + esc(i.label) + '</span><span class="hq-sd-ic" aria-hidden="true">' + icon(i.icon, 22) + '</span></button>'; }).join('') + '</div>';
    document.body.appendChild(sd);
    var list = sd.querySelector('.hq-sd-list'), r = anchor && anchor.getClientRects().length ? anchor.getBoundingClientRect() : null;
    var vw = window.innerWidth, vh = window.innerHeight;
    if(r && side){
      var dock = anchor.closest('.hq-dk-act') || anchor, dr = dock.getBoundingClientRect(), right = dr.left > vw / 2;
      if(right) list.style.right = Math.round(vw - dr.left + 12) + 'px'; else { list.style.left = Math.round(dr.right + 12) + 'px'; sd.classList.add('is-left'); }
      list.style.top = Math.max(12, Math.round(r.top)) + 'px';
    } else if(r){
      // icons line up on the button's centre (48px icons over the 60px docked +)
      list.style.right = Math.max(12, Math.round(vw - r.right + Math.max(0, (r.width - 48) / 2))) + 'px';
      list.style.bottom = Math.round(vh - r.top + 14) + 'px';
    } else { list.style.right = '16px'; list.style.bottom = '96px'; }
    // Keep the whole list on screen (a low + on the Duo).
    var lr = list.getBoundingClientRect();
    if(side && lr.bottom > vh - 12) list.style.top = Math.max(12, Math.round(vh - 12 - lr.height)) + 'px';
    document.body.classList.add('hq-sd-open');
    if(anchor){ anchor.classList.add('is-sd'); anchor.setAttribute('aria-expanded', 'true'); }
    sd.querySelector('.hq-sd-scrim').addEventListener('click', function(){ closeDial(); });
    list.addEventListener('click', function(e){
      var b = e.target.closest('[data-k]'); if(!b) return;
      var it = sdItems.filter(function(i){ return i.key === b.getAttribute('data-k'); })[0];
      closeDial(true); if(it) setTimeout(function(){ try{ it.run(); }catch(err){ if(window.console) console.error(err); } }, 60);
    });
    sd.addEventListener('keydown', function(e){
      if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); closeDial(); }
      else if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){
        var bs = [].slice.call(list.querySelectorAll('.hq-sd-i')), i = bs.indexOf(document.activeElement);
        e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus();
      }
    });
    requestAnimationFrame(function(){ if(!sd) return; sd.classList.add('is-open'); var f = list.querySelector('.hq-sd-i'); if(f) try{ f.focus({ preventScroll: true }); }catch(e){} });
  }
  function closeDial(silent){
    if(rcBar() && window.hqChrome && window.hqChrome.dial) window.hqChrome.dial.close(silent);
    if(!sd) return;
    var el = sd; sd = null;
    el.classList.remove('is-open'); el.classList.add('is-out');
    setTimeout(function(){ el.remove(); }, 160);
    document.body.classList.remove('hq-sd-open');
    if(sdAnchor){ sdAnchor.classList.remove('is-sd'); sdAnchor.setAttribute('aria-expanded', 'false'); if(!silent) try{ sdAnchor.focus({ preventScroll: true }); }catch(e){} }
    sdAnchor = null;
  }
  window.hqCloseDial = closeDial;
  window.hqDockAdd = openAdd;
  // Side dock: the current page's name sits low in a round pill, where the curve leaves about 34px.
  // All names share one size, shrunk just enough for the longest (Calendar, Time Off) to keep clear of the edge.
  function dockFit(){
    var c = dockFit.c || (dockFit.c = document.createElement('canvas').getContext('2d'));
    var sps = [].slice.call(nav.querySelectorAll('.m3-nav-i > span:not(.m3-nav-ic)')), fs = 9.5, k = 1;
    sps.forEach(function(sp){ sp.style.fontSize = ''; });
    sps.forEach(function(sp){
      var cs = getComputedStyle(sp); fs = parseFloat(cs.fontSize) || 9.5;
      c.font = cs.fontWeight + ' ' + fs + 'px ' + cs.fontFamily;
      k = Math.min(k, 34 / c.measureText(sp.textContent).width);
    });
    if(k < 1) sps.forEach(function(sp){ sp.style.fontSize = Math.max(7.5, fs * k).toFixed(2) + 'px'; });
  }
  // Which liquid-bar tab is current: the page's own tab, else More (a page reached from the list), none on sign-in.
  // While the menu card is open (js/layout.js, body.mc-open) More is the current tab.
  function navCur(){ return document.body.classList.contains('mc-open') ? '\u0000menu' : curScreen(); }
  function navIndex(items){
    var cur = navCur(), i;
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
    var cur = navCur(), inPicks = false;
    nav.querySelectorAll('[data-m3-go]').forEach(function(b){
      var go = b.getAttribute('data-m3-go'); if(b.classList.contains('m3-nav-logo')) return;
      var on = go === cur; if(on) inPicks = true;
      if(on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      var bd = b.querySelector('.m3-nav-badge');
      if(bd){ var t = go === 'more' ? '' : badge(go), up = badgeTo(bd, t);
        if(dk && on) dk.pill.classList.toggle('has-n', !!t);
        if(up && dockOn()) pulse(on ? dk.pill : bd);
        if(t) b.setAttribute('aria-label', b.textContent.replace(t, '').trim() + ', ' + t + ' new'); else b.removeAttribute('aria-label'); }
    });
    var more = nav.querySelector('[data-m3-go="more"]');
    if(more){ if(!inPicks && cur !== 'login') more.setAttribute('aria-current', 'page'); else more.removeAttribute('aria-current'); }
    if(dk) pillTo(nav.querySelector('.m3-nav-i[aria-current="page"]'), dk.pillY != null);
  }

  // ================= FAB =================
  // hhFab('timeoff', { label: 'Request', icon: 'plus', run: fn, show: fn -> bool })
  var FABS = {
    upsells: { label: 'Log upsell', icon: 'plus', run: function(){ if(window.hqUpsellLog) window.hqUpsellLog(); } },
    announcements: { label: 'New post', icon: 'pen-new', show: function(){ var b = document.getElementById('ann-new-btn'); return !!(b && !b.hidden); }, run: function(){ if(window.annOpenComposer) window.annOpenComposer(); } },
    boards: { label: 'New task', icon: 'plus', show: function(){ return !!document.querySelector('#boards [data-ws-new], #boards [data-bd-new]'); }, run: function(){ var b = document.querySelector('#ws-root:not(.is-projects) [data-ws-new]') || document.querySelector('#boards [data-bd-new]'); if(b) b.click(); } }
  };
  window.hhFab = function(screen, o){ if(o) FABS[screen] = o; else delete FABS[screen]; paintFab(); };
  var fab = null;
  function curFab(){ var f = FABS[curScreen()]; if(!f) return null; try{ if(f.show && !f.show()) return null; }catch(e){ return null; } return f; }
  // The open page's action ({ label, icon, run }) for the React Quick button (src/quick), which offers it in its arc.
  window.hhFabCurrent = function(){ return signedIn() ? curFab() : null; };
  function runFab(){ var f = curFab(); if(f) try{ f.run(); }catch(e){ if(window.console) console.error(e); } }
  function paintFab(){
    var f = signedIn() && mode() !== 'desk' ? curFab() : null;
    if(rcBar()){
      if(fab){ fab.remove(); fab = null; }
      document.body.classList.toggle('m3-has-fab', !!f && mode() !== 'desk');
      var k = f ? curScreen() + ':' + f.label : '';
      if(k !== paintFab.k){ paintFab.k = k; emitChrome(); }
      return;
    }
    if(!fab){ fab = document.createElement('button'); fab.type = 'button'; fab.className = 'm3-fab'; fab.hidden = true; fab.onclick = function(){ if(sd) closeDial(); else if(addItems().length > 1 && !(curFab() || {}).direct) openAdd(fab); else runFab(); }; fab.setAttribute('aria-haspopup', 'dialog'); document.body.appendChild(fab); }
    // Phones dock it beside the tab bar as a round + (css/pp-fab.css); the label stays as its accessible name and tip.
    var ic = !f ? '' : !f.icon || f.icon === 'plus' ? '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' : icon(f.icon, 24);
    var html = f ? ic + '<span class="m3-fab-l">' + esc(f.label) + '</span>' : '';
    if(fab.__h !== html){ fab.innerHTML = html; fab.__h = html; if(f){ fab.setAttribute('aria-label', f.label); fab.title = f.label; } }
    fab.hidden = !f || mode() !== 'phone';
    document.body.classList.toggle('m3-has-fab', !!f && mode() !== 'desk');
    var rf = document.getElementById('m3-rail-fab');
    if(rf){ rf.hidden = !f; if(f){ var rh = icon(f.icon || 'plus', 24); if(rf.__h !== rh){ rf.innerHTML = rh; rf.__h = rh; } rf.setAttribute('aria-label', f.label); rf.title = f.label; } }
  }

  // The action button floats over the page. Scrolling down shrinks it to its round icon so it covers less;
  // scrolling up, stopping near the end of the page or switching page brings the label back.
  var fabY = 0;
  document.addEventListener('scroll', function(e){
    if(!fab || fab.hidden) return;
    var t = e.target, root = t === document || t === document.documentElement || t === document.body;
    var y = root ? (window.scrollY || 0) : (t.scrollTop || 0), max = root ? document.documentElement.scrollHeight - innerHeight : t.scrollHeight - t.clientHeight;
    var d = y - fabY; fabY = y;
    if(y < 60 || max - y < 40 || d < -6) fab.classList.remove('is-mini'); else if(d > 6) fab.classList.add('is-mini');
  }, { passive: true, capture: true });
  window.addEventListener('hashchange', function(){ if(fab) fab.classList.remove('is-mini'); });
  window.addEventListener('hashchange', function(){ closeDial(true); });
  var _paintFab = paintFab; paintFab = function(){ _paintFab(); if(fab && fab.__s !== curScreen()){ fab.__s = curScreen(); fab.classList.remove('is-mini'); fabY = 0; } };

  // ================= wiring =================
  // Foldable iPhone, outer screen: the status bar runs down one side and the phone reports a wide inset on that side only.
  // Ordinary iPhones report no side inset upright and both sides when turned, so they never match.
  var probe = null, sideNow = '';
  function sideStrip(){
    if(!probe){ probe = document.createElement('div'); probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
      document.body.appendChild(probe);
      // A safe-area change (the Duo folding or unfolding) fires no resize: the probe's padding follows the inset, so watch its size.
      if(window.ResizeObserver) try{ new ResizeObserver(function(){ if(probe.__seen) apply(); probe.__seen = 1; }).observe(probe, { box: 'border-box' }); }catch(e){} }
    var cs = getComputedStyle(probe), l = parseFloat(cs.paddingLeft) || 0, r = parseFloat(cs.paddingRight) || 0;
    var side = window.innerWidth >= DESK ? '' : (r >= 30 && l < 4) ? 'r' : (l >= 30 && r < 4) ? 'l' : '';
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
    if(rcBar()){
      // The React tab bar is on: the side dock built before a fold goes away.
      if(nav){ nav.remove(); nav = null; lastKey = ''; dk = null; actDock(false); }
      document.body.classList.toggle('md-pill-on', on && m === 'phone');
    }
    else if(on && m !== 'desk') buildNav(); else if(nav) paintNav();
    paintFab(); placeAct();
    if(rc()) emitChrome();
  }
  // Phones: the bar steps aside while the keyboard is up, so the field you're typing in has room.
  document.addEventListener('focusin', function(e){
    var t = e.target;
    if(mode() === 'phone' && !document.body.classList.contains('hq-side') && t && t.matches && t.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable="true"]'))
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
  // What the React tab bar, + button and its list (src/chrome/TabBar.jsx) read and do. The rules stay here.
  window.hqTabs = {
    mode: mode, side: function(){ return sideNow; }, signedIn: signedIn, current: navCur,
    // The 4 pages in the bar (+ More), after role rules; Jobs in place of Time Off for the ServiceMinder pilot.
    picks: function(){ var jobsOn = allowed('smjobs'); return DEST.filter(function(d){ return allowed(d[0]) && !(jobsOn && d[0] === 'timeoff'); }).slice(0, 4).map(function(d){ return { id: d[0], label: d[1], icon: d[2] }; }); },
    badge: badge, go: navGo, allowed: allowed,
    fab: function(){ return signedIn() && mode() !== 'desk' ? curFab() : null; }, runFab: runFab, addItems: addItems
  };
})();
