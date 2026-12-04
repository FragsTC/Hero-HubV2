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
  // ---------- Side dock (foldable iPhone, outer screen; css/mob-dash.css) ----------
  // Glass dock, icons only. A white pill marks the current page and stretches as it glides to the next one.
  // Ticker: hold an icon (or slide off it) and the dock's own glass grows out sideways at that row, just wide enough
  // for its name. Slide and the bump follows the thumb, the name rolling up or down; lift to open, slide off to cancel.
  // A quick tap opens the page straight away. The dock tucks off the edge while scrolling down, and badges pop in.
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
    var ex = document.createElement('span'); ex.className = 'hq-dk-ex'; ex.setAttribute('aria-hidden', 'true');
    // the Ticker's edge: a drop shadow (masked to fall only outside the shape), a bright inner edge and a fine outline
    var rim = document.createElementNS(ns, 'svg'); rim.setAttribute('class', 'hq-dk-rim'); rim.setAttribute('aria-hidden', 'true');
    rim.innerHTML = '<defs><filter id="hq-dk-shf" x="-60%" y="-60%" width="220%" height="220%"><feDropShadow class="hq-dk-fds" dx="0" dy="12" stdDeviation="15"/></filter>' +
      '<mask id="hq-dk-shm" maskUnits="userSpaceOnUse" x="-120" y="-120" width="480" height="600"><rect class="hq-dk-mr" x="-120" y="-120" width="480" height="600" fill="#fff"/><path class="hq-dk-p" fill="#000"/></mask></defs>' +
      '<g mask="url(#hq-dk-shm)"><path class="hq-dk-p hq-dk-sh" fill="#000" filter="url(#hq-dk-shf)"/></g><path class="hq-dk-p hq-dk-hl"/><path class="hq-dk-p hq-dk-ln"/>';
    var rp = rim.querySelectorAll('.hq-dk-p'), mr = rim.querySelector('.hq-dk-mr');
    var tk = document.createElement('span'); tk.className = 'hq-dk-tk'; tk.setAttribute('aria-hidden', 'true');
    tk.innerHTML = '<span class="hq-dk-w"><span class="hq-dk-r">' + its.map(function(b){ return '<span>' + esc(b.getAttribute('data-name')) + '</span>'; }).join('') + '</span></span>';
    [base, ex, rim, pill, tk].forEach(function(el){ nav.insertBefore(el, nav.firstChild); });
    its.forEach(function(b){
      var ic = b.querySelector('.m3-nav-ic'), o = ic && ic.querySelector('svg'), name = b.getAttribute('data-ic'), f = DK_FILL[name];
      if(!o || !f) return;
      o.classList.add('hq-dk-o');
      ic.insertAdjacentHTML('afterbegin', '<svg class="hq-dk-f" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + f + '</svg>');
      b.classList.add('hq-dk-hasf');
    });
    dk = { base: base, pill: pill, ex: ex, rim: rim, rp: rp, mr: mr, tk: tk, roll: tk.querySelector('.hq-dk-r'), pillY: null, shp: { y: 0, w: 0 }, anim: 0, off: 0, hold: null };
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
  // Ticker surface: the dock plus one row grown out sideways, as one path so colour and blur stay continuous.
  // Drawn growing to the left; the left-hand dock flips it with CSS.
  function shapePath(y0, w){
    var EW = 240, H = nav.offsetHeight, L = EW - 52, R = EW, rd = 26, X = L - w;
    var A = function(r, x, y, s){ return r > .3 ? ' A' + r + ',' + r + ' 0 0 ' + s + ' ' + x + ',' + y : ' L' + x + ',' + y; };
    var top = 'M' + (L + rd) + ',0 H' + (R - rd) + A(rd, R, rd, 1) + ' V' + (H - rd) + A(rd, R - rd, H, 1);
    if(w < .5) return top + ' H' + (L + rd) + A(rd, L, H - rd, 1) + ' V' + rd + A(rd, L + rd, 0, 1) + ' Z';
    var yb = y0 + 50, f = Math.min(12, w / 2), c = Math.min(rd, Math.max(0, w - f));
    if(y0 - rd < 12)   // first row: the bump runs flush with the dock's top edge
      return 'M' + (X + rd) + ',0 H' + (R - rd) + A(rd, R, rd, 1) + ' V' + (H - rd) + A(rd, R - rd, H, 1) + ' H' + (L + rd) + A(rd, L, H - rd, 1)
        + ' V' + (yb + f) + A(f, L - f, yb, 0) + ' H' + (X + c) + A(c, X, yb - c, 1) + ' V' + rd + A(rd, X + rd, 0, 1) + ' Z';
    if(H - rd - yb < 12)   // last row: flush with the bottom edge
      return top + ' H' + (X + rd) + A(rd, X, H - rd, 1) + ' V' + (y0 + c) + A(c, X + c, y0, 1) + ' H' + (L - f) + A(f, L, y0 - f, 0)
        + ' V' + rd + A(rd, L + rd, 0, 1) + ' Z';
    var er = Math.min(25, Math.max(0, w - f));
    return top + ' H' + (L + rd) + A(rd, L, H - rd, 1) + ' V' + (yb + f) + A(f, L - f, yb, 0) + ' H' + (X + er)
      + (er > .3 ? ' A' + er + ',25 0 0 1 ' + (X + er) + ',' + y0 : ' L' + X + ',' + y0) + ' H' + (L - f) + A(f, L, y0 - f, 0) + ' V' + rd + A(rd, L + rd, 0, 1) + ' Z';
  }
  function drawShape(){
    var H = nav.offsetHeight, d = shapePath(dk.shp.y, dk.shp.w);
    var url = 'url("data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='240' height='" + H + "' viewBox='0 0 240 " + H + "'><path d='" + d + "'/></svg>") + '")';
    dk.ex.style.webkitMaskImage = url; dk.ex.style.maskImage = url;
    dk.rim.setAttribute('viewBox', '0 0 240 ' + H); for(var i = 0; i < dk.rp.length; i++) dk.rp[i].setAttribute('d', d); dk.mr.setAttribute('height', H + 240);
  }
  function grow(y, w, done){
    cancelAnimationFrame(dk.anim);
    var s = dk.shp, y0 = s.y, w0 = s.w, t0 = performance.now(), shrink = w < w0, dur = RM.matches ? 0 : (shrink ? 170 : 260);
    var ease = shrink ? function(k){ return k * k; } : function(k){ return 1 - Math.pow(1 - k, 4); };
    (function step(now){
      var k = dur ? Math.min(1, (now - t0) / dur) : 1, e = ease(k);
      s.y = y0 + (y - y0) * e; s.w = w0 + (w - w0) * e; drawShape();
      if(k < 1) dk.anim = requestAnimationFrame(step); else if(done) dk.off = setTimeout(done, 0);
    })(t0);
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
    var i = dkItems().indexOf(b), nm = dk.roll.children[i];
    dk.roll.style.transform = 'translateY(' + (-i * 50) + 'px)';
    dk.tk.style.transform = 'translateY(' + yOf(b) + 'px)';
    grow(yOf(b), (nm ? nm.offsetWidth : 80) + 18);
  }
  function beginHold(){
    var h = dk.hold; if(!h || h.on) return; h.on = true;
    try{ nav.setPointerCapture(h.id); }catch(err){}
    clearTimeout(dk.off);
    nav.classList.add('is-held', 'is-tk');
    dk.roll.style.transition = 'none'; dk.tk.style.transition = 'none';
    dk.shp.y = yOf(h.start); dk.shp.w = 0; drawShape();
    overItem(h.start);
    dk.roll.offsetWidth; dk.roll.style.transition = ''; dk.tk.style.transition = '';
  }
  function endHold(commit){
    var h = dk && dk.hold; if(!h) return; clearTimeout(h.t); dk.hold = null;
    if(!h.on) return;   // a quick tap: the click opens the page
    skipClick = true; setTimeout(function(){ skipClick = false; }, 350);
    nav.classList.remove('is-held');
    grow(dk.shp.y, 0, function(){ nav.classList.remove('is-tk'); });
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
  // tuck the dock off the edge while scrolling down; it comes back on scrolling up or stopping
  var tuckY = 0, tuckStop = 0;
  document.addEventListener('scroll', function(e){
    if(!dockOn()) return;
    var t = e.target, y = t === document || t === document.documentElement || t === document.body ? (window.scrollY || 0) : (t.scrollTop || 0), d = y - tuckY; tuckY = y;
    if(dk.hold) return;
    if(d > 4 && y > 40) nav.classList.add('is-tuck'); else if(d < -4) nav.classList.remove('is-tuck');
    clearTimeout(tuckStop); tuckStop = setTimeout(function(){ nav.classList.remove('is-tuck'); }, 700);
  }, { passive: true, capture: true });
  // a badge that appears pops in; one that clears shrinks away
  function badgeTo(bd, t){
    var was = bd.hidden ? '' : bd.textContent;
    if(t === was) return;
    var anim = dockOn() && !RM.matches && bd.animate;
    bd.__clear = false;
    if(t){ bd.textContent = t; bd.hidden = false;
      if(anim && !was) bd.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.18)', opacity: 1, offset: .55 }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
    else if(anim){ bd.__clear = true; bd.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.6)', opacity: 0 }], { duration: 140, easing: 'cubic-bezier(.4,0,1,1)' }).onfinish = function(){ if(bd.__clear){ bd.hidden = true; bd.textContent = ''; bd.__clear = false; } }; }
    else { bd.hidden = true; bd.textContent = ''; }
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
        '<button type="button" class="m3-nav-i" data-m3-go="more" data-name="More" data-ic="apps" aria-label="More pages"><span class="m3-nav-ic">' + icon('apps', 24) + '</span><span>More</span></button>';
      document.getElementById('m3-rail-fab').onclick = function(){ runFab(); };
      if(pill && sideNow) dockDecor();
    }
    paintNav();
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
      if(bd){ var t = go === 'more' ? '' : badge(go); badgeTo(bd, t); if(t) b.setAttribute('aria-label', b.textContent.replace(t, '').trim() + ', ' + t + ' new'); else b.removeAttribute('aria-label'); }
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
