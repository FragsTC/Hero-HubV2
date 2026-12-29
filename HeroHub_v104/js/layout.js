// Hero HQ layout, after the MaterialM admin template: light/dark theme, the sidebar (fixed on wide screens, a
// slide-in drawer opened from the top bar's menu button on phones and tablets), the top bar
// (theme, announcements, account menu), a breadcrumb on every tool screen, and a two-panel Team Chat (channels on
// the left, the conversation on the right). All styling is in css/materialm.css.
(function(){
  'use strict';
  var icon = function(n, s){ return window.hhIcon ? window.hhIcon(n, s) : ''; };
  var esc = window.hhEsc || function(v){ return String(v == null ? '' : v); };
  function me(){ return window.authUser || null; }
  // The React chrome (src/chrome) draws the top bar, account menu and search while html.hq-rchrome is set (?chrome=old
  // turns it off per device). This file then keeps the data and the rules, and draws none of those parts.
  function rc(){ return !!window.hqChromeReact; }
  function emitChrome(){ try{ document.dispatchEvent(new CustomEvent('hq:chrome')); }catch(e){} }
  function signedIn(){ return !!me() && document.body.classList.contains('hub-authenticated'); }
  function desktop(){ return window.innerWidth >= 1180; }
  function initials(name){ return String(name || '?').trim().split(/\s+/).slice(0, 2).map(function(p){ return p[0] || ''; }).join('').toUpperCase() || '?'; }
  var ROLE_LABELS = { admin: 'Administrator', manager: 'Manager', sales: 'Sales', field: 'Field Tech' };

  // ---------- theme (light unless the person picked dark) ----------
  function theme(){ return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
  function shopOn(){ var m = null; try{ m = localStorage.getItem('hh-theme-mode'); }catch(e){} return m === 'shop'; }
  function applyTheme(mode){
    mode = mode === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    // Shop: the shop TV's look (always dark). It rides on dark mode, plus data-skin="shop" (css/shop.css).
    if(mode === 'dark' && shopOn()) document.documentElement.setAttribute('data-skin', 'shop'); else document.documentElement.removeAttribute('data-skin');
    document.documentElement.style.colorScheme = mode;
    try{ localStorage.setItem('hh-theme', mode); }catch(e){}
    paintTopbar();
  }
  // Switching light/dark wipes the new theme in as a circle that grows from whatever was clicked (a View
  // Transition). `origin` may be an element, a click event or a {x, y} point; without one the wipe starts at the
  // top-right corner. Browsers without View Transitions, and people who ask for reduced motion, get an instant switch.
  function revealPoint(origin){
    var w = window.innerWidth, h = window.innerHeight, el = null;
    if(origin && typeof origin.x === 'number' && typeof origin.y === 'number' && !origin.nodeType && !origin.type) return { x: origin.x, y: origin.y };
    if(origin && origin.type && typeof origin.clientX === 'number' && (origin.clientX || origin.clientY)) return { x: origin.clientX, y: origin.clientY };
    if(origin && origin.nodeType === 1) el = origin; else if(origin && origin.currentTarget && origin.currentTarget.nodeType === 1) el = origin.currentTarget;
    if(el){ var r = el.getBoundingClientRect(); if(r.width || r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    return { x: w - 40, y: 35 };
  }
  function switchTheme(mode, origin){
    mode = mode === 'dark' ? 'dark' : 'light';
    var reduce = false; try{ reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){}
    var skinNow = document.documentElement.getAttribute('data-skin') === 'shop', skinNext = mode === 'dark' && shopOn();
    if((mode === theme() && skinNow === skinNext) || reduce || typeof document.startViewTransition !== 'function'){ applyTheme(mode); return; }
    var p = revealPoint(origin), root = document.documentElement;
    var radius = Math.hypot(Math.max(p.x, window.innerWidth - p.x), Math.max(p.y, window.innerHeight - p.y));
    root.classList.add('m-theme-reveal');
    var t;
    try{ t = document.startViewTransition(function(){ applyTheme(mode); }); }
    catch(e){ root.classList.remove('m-theme-reveal'); applyTheme(mode); return; }
    t.ready.then(function(){
      root.animate({ clipPath: ['circle(0px at ' + p.x + 'px ' + p.y + 'px)', 'circle(' + Math.ceil(radius) + 'px at ' + p.x + 'px ' + p.y + 'px)'] },
        { duration: 550, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' });
    }).catch(function(){});
    t.finished.catch(function(){}).then(function(){ root.classList.remove('m-theme-reveal'); });
  }
  // Theme mode: 'light', 'dark' or 'system' (follow the phone or computer). 'system' is kept in hh-theme-mode; hh-theme
  // always holds the colours in use, so the first paint (index.html) is right. Flipping the top bar's sun / moon picks
  // light or dark outright.
  var sysMq = null; try{ sysMq = window.matchMedia('(prefers-color-scheme: dark)'); }catch(e){}
  function themeMode(){ var m = null; try{ m = localStorage.getItem('hh-theme-mode'); }catch(e){} return m === 'system' || m === 'shop' ? m : theme(); }
  function systemTheme(){ return sysMq && sysMq.matches ? 'dark' : 'light'; }
  window.hhThemeMode = themeMode;
  window.hhSetThemeMode = function(mode, origin){
    try{ if(mode === 'system' || mode === 'shop') localStorage.setItem('hh-theme-mode', mode); else localStorage.removeItem('hh-theme-mode'); }catch(e){}
    switchTheme(mode === 'system' ? systemTheme() : mode === 'shop' ? 'dark' : mode, origin);
    try{ document.dispatchEvent(new CustomEvent('hh-theme-change')); }catch(e){}
  };
  if(sysMq){
    var onSys = function(){ if(themeMode() === 'system'){ applyTheme(systemTheme()); try{ document.dispatchEvent(new CustomEvent('hh-theme-change')); }catch(e){} } };
    if(sysMq.addEventListener) sysMq.addEventListener('change', onSys); else if(sysMq.addListener) sysMq.addListener(onSys);
    if(themeMode() === 'system' && theme() !== systemTheme()) applyTheme(systemTheme());
  }
  window.hhToggleTheme = function(origin){ window.hhSetThemeMode(theme() === 'dark' ? 'light' : 'dark', origin); };

  // ---------- sidebar ----------
  var NAV = [
    ['Home', [['home', 'home', 'Dashboard', 'home']]],
    ['Apps', [['chat', 'teamchat', 'Chat', 'messages'], ['operations', 'timeoff', 'Time Off', 'calendar-event'], ['operations', 'uniforms', 'Uniforms', 'shirt'], ['operations', 'boards', 'Workspace', 'layout-kanban'], ['chat', 'announcements', 'Announcements', 'speakerphone'], ['chat', 'calendar', 'Calendar', 'calendar-event']]],
    ['Operations', [['operations', 'myday', 'My Day', 'sunrise'], ['operations', 'ontime', 'On-Time', 'clock-hour-4'], ['operations', 'smjobs', 'Jobs', 'calendar-event'], ['operations', 'assets', 'Equipment', 'tool'], ['operations', 'truckinspect', 'Trucks', 'truck'], ['operations', 'reports', 'Field Reports', 'clipboard-check'], ['operations', 'forms', 'Forms', 'document'], ['operations', 'checks', 'Checks', 'cheque'], ['operations', 'touchups', 'Touch-Ups', 'squeegee'], ['tools', 'pwlog', 'Pressure washer hours', 'clock-hour-4']]],
    ['Team', [['operations', 'profiles', 'Team Directory', 'users'], ['operations', 'leaderboard', 'Leaderboard', 'trophy'], ['operations', 'digest', 'Weekly Summary', 'activity']]],
    ['Sales', [['tools', 'heroclub', 'Hero Club', 'star'], ['tools', 'hcmembers', 'Members', 'medal'], ['tools', 'upsells', 'Upsells', 'dollar'], ['tools', 'galaxy', 'Customer Galaxy', 'orbit'], ['tools', 'products', 'Products', 'box'], ['tools', 'bids', 'Bids', 'clipboard-check'], ['tools', 'pricing', 'Residential Quote', 'calculator'], ['tools', 'calc', 'Commercial & Drone Quote', 'building-skyscraper'], ['tools', 'touchup', 'Touch-Up Quote', 'brush']]],
    ['Admin', [['admin', 'admin', 'Admin panel', 'settings']]]
  ];
  // Wide screens (1024px and up) show the menu in two short sections: Today (Dashboard and your pins) and Work (the
  // pages people open most), then a "More pages" row that opens every other page in place, grouped as above. The rows
  // themselves move between Work and their group (the same buttons, so role rules, counts and links carry over).
  // Under 1024px (the drawer) the menu keeps its full grouped list.
  var WORK = ['teamchat', 'smjobs', 'calendar', 'myday', 'truckinspect', 'boards'];
  function wideMenu(){ return window.innerWidth >= 1024; }
  function moreKey(){ return 'hh-nav-more-open:' + ((me() || {}).uid || ''); }
  function moreOpen(){ try{ return localStorage.getItem(moreKey()) === '1'; }catch(e){ return false; } }
  function setMoreOpen(on){ try{ localStorage.setItem(moreKey(), on ? '1' : '0'); }catch(e){} }
  // Counts only the wide menu shows (managers): checks waiting and overdue board items, from the lists Home already
  // loads (src/home/Home.jsx useMenuCounts). Kept apart from hhNavCount so the phone menu card stays as it is.
  var deskCounts = {};
  var DESK_WORDS = { checks: 'waiting', boards: 'overdue' };
  window.hhNavDeskCount = function(key, n){
    n = Math.max(0, Math.floor(Number(n) || 0));
    if(deskCounts[key] === n) return;
    deskCounts[key] = n;
    try{ paintNav(); }catch(e){}
  };
  // ---------- menu extras: counts, folding sections, links under busy pages, quick "+" rows ----------
  // Counts come from numbers other files already keep (hhNavCount(key, n)) or work out here from data already loaded:
  // nothing here queries the database. A count shows only when it's above zero; manager-only counts only for managers.
  var navCounts = {};
  var COUNT_WORDS = { timeoff: 'waiting for review', teamchat: 'unread', announcements: 'unread', 'timeoff-review': 'waiting', truckinspect: 'need attention', upsells: 'waiting for approval', touchups: 'need a date' };
  var URGENT = { timeoff: 1, 'timeoff-review': 1, truckinspect: 1, upsells: 1 };   // red: someone is waiting on you
  var MGR_COUNTS = { timeoff: 1, 'timeoff-review': 1, truckinspect: 1, upsells: 1, touchups: 1 };
  window.hhNavCount = function(key, n){
    n = Math.max(0, Math.floor(Number(n) || 0));
    if(navCounts[key] === n) return;
    navCounts[key] = n;
    try{ paintNav(); }catch(e){}
  };
  function isMgrRole(){ var r = role(); return r === 'admin' || r === 'manager'; }
  // The Trucks count needs repairs, maintenance and inspections, which the Trucks page loads when it opens. For
  // managers, load them once in the background after sign-in, so the count is right on Home before anyone visits.
  var truckInsp = null, truckPrimed = false;
  function primeTrucks(){
    if(truckPrimed || !isMgrRole() || !window.HubDB || typeof window.HubDB.getMap !== 'function' || !window.HQRepairs || !window.HQMaint) return;
    truckPrimed = true;
    var again = function(){ try{ paintNav(); }catch(e){} };
    Promise.all([
      window.HubDB.getMap('hub_truck_inspections').then(function(m){ truckInsp = Object.keys(m || {}).map(function(k){ return m[k]; }).filter(Boolean); }).catch(function(){}),
      window.HQRepairs && HQRepairs.load ? HQRepairs.load().catch(function(){}) : null,
      window.HQMaint && HQMaint.load ? HQMaint.load().catch(function(){}) : null
    ]).then(again);
    try{ if(window.HQRepairs && HQRepairs.onChange) HQRepairs.onChange(again); if(window.HQMaint && HQMaint.onChange) HQMaint.onChange(again); }catch(e){}
  }
  // Inspections: the Trucks page's list once it has one (it has the newest saves), else the one loaded above.
  function truckInspections(){
    var page = window.fiInspections ? window.fiInspections() || [] : [];
    if(!truckInsp || !truckInsp.length) return page;
    if(!page.length) return truckInsp;
    var by = {}; truckInsp.forEach(function(x){ by[x.id] = x; }); page.forEach(function(x){ by[x.id] = x; });
    return Object.keys(by).map(function(k){ return by[k]; });
  }
  function truckCounts(){
    var out = { repairs: 0, maint: 0 };
    if(!isMgrRole()) return out;
    primeTrucks();
    var insp = truckInspections();
    try{ if(window.HQRepairs && HQRepairs.loaded) out.repairs = HQRepairs.openItems(insp).length; }catch(e){}
    try{ if(window.HQMaint && HQMaint.loaded) out.maint = HQMaint.attention(insp).length; }catch(e){}
    return out;
  }
  // Unread announcements: the one count from js/preload.js (hhAnnUnread) that the bell, Home, Admin and the page use.
  function annUnread(){
    if(typeof window.hhAnnUnread === 'function') return window.hhAnnUnread();
    var last = parseInt(localStorage.getItem('wh-ann-last') || '0', 10) || 0, now = Date.now();
    return (window.annItems || []).filter(function(a){ return (a.ts || 0) > last && !(a.expiresTs && a.expiresTs < now); }).length;
  }
  // Worked out here each time the menu paints: announcements (same rule as the bell) and trucks (repairs + maintenance).
  function derivedCounts(){
    var out = {};
    try{ out.announcements = annUnread(); }catch(e){ out.announcements = 0; }
    var t = truckCounts(); out.truckinspect = t.repairs + t.maint;
    Object.defineProperty(out, 'truck', { value: t, enumerable: false });
    return out;
  }
  var dcCache = null;   // one pass of derivedCounts per paint
  function countFor(key){
    if(MGR_COUNTS[key] && !isMgrRole()) return 0;
    if(key === 'timeoff') key = 'timeoff-review';   // Time Off carries the review count (Review is a link under it)
    var d = dcCache || derivedCounts();
    return key in d ? d[key] : (navCounts[key] || 0);
  }
  function badgeText(n){ return n > 99 ? '99+' : String(n); }

  // Folded sections, remembered per person on this device.
  function foldKey(){ return 'hh-nav-folded:' + ((me() || {}).uid || ''); }
  function navRole(){ var u = me(); return String((u && u.role) || '').toLowerCase(); }
  function isLead(){ var r = navRole(); return r === 'manager' || r === 'admin'; }
  // Nothing saved yet: groups people rarely open start folded (they still open with one click).
  function foldedMap(){
    var raw = null; try{ raw = localStorage.getItem(foldKey()); }catch(e){}
    if(raw == null) return isLead() ? { Team: true, Sales: true } : { Team: true };
    try{ return JSON.parse(raw) || {}; }catch(e){ return {}; }
  }
  // Pinned pages: a short list at the top of the menu, chosen per person on this device (pin icon on any row).
  var PIN_MAX = 6;
  function pinKey(){ return 'hh-nav-pins:' + ((me() || {}).uid || ''); }
  function pinList(){
    var raw = null; try{ raw = localStorage.getItem(pinKey()); }catch(e){}
    if(raw == null) return isLead() ? ['upsells', 'checks', 'boards', 'timeoff'] : ['myday', 'assets', 'upsells', 'timeoff'];
    try{ var l = JSON.parse(raw); return Array.isArray(l) ? l.slice(0, PIN_MAX) : []; }catch(e){ return []; }
  }
  function setPins(l){ try{ localStorage.setItem(pinKey(), JSON.stringify(l.slice(0, PIN_MAX))); }catch(e){} }
  function togglePin(id){
    var l = pinList(), i = l.indexOf(id);
    if(i >= 0) l.splice(i, 1);
    else { if(l.length >= PIN_MAX){ if(window.hhSnack) window.hhSnack('You can pin up to ' + PIN_MAX + ' pages. Unpin one first.'); return; } l.push(id); }
    setPins(l);
    if(window.hhSnack) window.hhSnack(i >= 0 ? 'Unpinned' : 'Pinned to the top of the menu');
  }
  function setFolded(sec, on){ var m = foldedMap(); if(on) m[sec] = true; else delete m[sec]; try{ localStorage.setItem(foldKey(), JSON.stringify(m)); }catch(e){} }
  // Links under a page: shown when that page is open, or when the person opens them with the row's chevron.
  var subOpen = {};

  function curScreen(){
    var cur = document.querySelector('.screen.active'), id = cur ? cur.id : 'home';
    return id;
  }
  function onReviewView(){ var rv = document.getElementById('view-manager'); return curScreen() === 'timeoff' && !!(rv && rv.classList.contains('active')); }
  function onScreen(id){ var s = document.getElementById(id); return !!(s && s.classList.contains('active')); }
  function later(fn, wait){ setTimeout(function(){ try{ fn(); }catch(e){ if(window.console) console.warn(e); } }, wait || 120); }
  function openTimeoff(pane){
    window.goTo('timeoff');
    if(window.showEmployee) window.showEmployee();
    later(function(){ if(window.hqTimeoffPane) window.hqTimeoffPane(pane); }, 60);
  }
  // Each busy page's links: [{ key, label, run, current?, count?, add? }]. "add" rows are the quick "+" rows.
  var SUBS = {
    boards: function(){
      var out = [], B = window.hqBoards, st = B && B.state;
      if(!isMgrRole()) return out;
      if(st && st.loaded && st.boards){
        var list = st.boards, cur = onScreen('boards') && st.current ? st.current.id : '';
        list.slice(0, 6).forEach(function(b){
          out.push({ key: 'board:' + b.id, label: b.name || 'Board', current: b.id === cur, run: function(){ window.goTo('boards'); later(function(){ B.open(b.id); }, 60); } });
        });
        if(list.length > 6) out.push({ key: 'boards:all', label: 'All boards', run: function(){ window.goTo('boards'); } });
      }
      // "New item" needs a board to put it on: hidden until there is one (unknown while loading, so it shows then).
      if(st && st.loaded && st.boards && !st.boards.length) return out;
      out.push({ key: 'boards:new', label: 'New item', add: true, run: function(){ window.goTo('boards'); later(function(){ if(B && B.newItem) B.newItem(); }, 80); } });
      return out;
    },
    truckinspect: function(){
      var t = dcCache ? dcCache.truck : truckCounts();
      return [
        { key: 'truck:repairs', label: 'Repairs', count: t.repairs, run: function(){ window.goTo('truckinspect'); later(function(){ if(window.fiOpenRepairs) window.fiOpenRepairs(); }, 150); } },
        { key: 'truck:maint', label: 'Maintenance', count: t.maint, run: function(){ window.goTo('truckinspect'); later(function(){ if(window.fiOpenMaint) window.fiOpenMaint(); }, 150); } }
      ];
    },
    timeoff: function(){
      var on = onScreen('timeoff') && !onReviewView(), tb = document.getElementById('to-tab-team');
      var team = !!(tb && tb.getAttribute('aria-selected') === 'true');
      var out = [
        { key: 'timeoff:mine', label: 'Mine', current: on && !team, run: function(){ openTimeoff('mine'); } },
        { key: 'timeoff:team', label: 'Team', current: on && team, run: function(){ openTimeoff('team'); } }
      ];
      if(isMgrRole()) out.push({ key: 'timeoff:review', label: 'Review', count: countFor('timeoff-review'), current: onReviewView(), run: function(){ if(window.hqOpenTimeoffReview) window.hqOpenTimeoffReview(); } });
      out.push({ key: 'timeoff:request', label: 'Request Time Off', add: true, run: function(){
        window.goTo('timeoff'); if(window.showEmployee) window.showEmployee();
        later(function(){ if(window.hqOpenTimeoffRequest) window.hqOpenTimeoffRequest(); }, 80);
      } });
      return out;
    },
    forms: function(){
      var F = window.hqForms, list = F && F.templates ? F.templates() : [], st = F && F.state;
      var filling = onScreen('forms') && st && st.view === 'fill' && st.tpl ? st.tpl.id : '';
      var out = list.map(function(t){ return { key: 'form:' + t.id, label: t.title || 'Form', current: t.id === filling, run: function(){ F.start(t.id); } }; });
      out.push({ key: 'forms:start', label: 'Start a form', add: true, run: function(){ window.goTo('forms'); later(function(){ if(F && F.home) F.home(); }, 60); } });
      return out;
    }
  };
  var subRuns = {};
  function subsHtml(list){
    return list.map(function(s){
      subRuns[s.key] = s.run;
      var n = s.count || 0, lbl = s.label + (n ? ', ' + n : '');
      return '<button type="button" class="m-nav-sub' + (s.add ? ' is-add' : '') + (s.current ? ' is-current' : '') + '" data-nav-sub="' + h(s.key) + '"' + (s.current ? ' aria-current="page"' : '') + (n ? ' aria-label="' + h(lbl) + '"' : '') + ' title="' + h(s.label) + '">' +
        (s.add ? '<span class="m-nav-plus" aria-hidden="true">' + icon('plus', 16) + '</span>' : '') + '<span class="m-nav-sub-t">' + h(s.label) + '</span>' +
        (n ? '<b class="m-nav-sub-n" aria-hidden="true">' + badgeText(n) + '</b>' : '') + '</button>';
    }).join('');
  }
  function shown(el){ return el && el.style.display !== 'none'; }
  // Keeps the menu's counts, folds and links in step with the page; cheap, so it runs on every tick.
  // Moves the Work rows into Work on wide screens and back into their groups under 1024px (only when that changes).
  var placedWide = null;
  function placeRows(side){
    var wide = wideMenu(); if(placedWide === wide) return;
    var first = placedWide === null; placedWide = wide;
    side.classList.toggle('m-side-wide', wide);
    var work = side.querySelector('#m-nav-sec-work'); if(!work) return;
    NAV.forEach(function(g){
      var box = side.querySelector('#m-nav-sec-' + g[0].toLowerCase()); if(!box) return;
      g[1].forEach(function(it){
        if(wide && WORK.indexOf(it[1]) >= 0) return;
        var row = side.querySelector('.m-nav-item[data-item="' + it[1] + '"]'); if(row) box.appendChild(row);
      });
    });
    if(wide) WORK.forEach(function(id){ var row = side.querySelector('.m-nav-item[data-item="' + id + '"]'); if(row) work.appendChild(row); });
    // One name per page, in Title Case (DESIGN.md), on the wide menu and in the drawer alike.
    NAV.forEach(function(g){ g[1].forEach(function(it){
      var b = side.querySelector('.m-nav-item[data-item="' + it[1] + '"] > button[data-go]'); if(!b) return;
      var t = it[2], sp = b.querySelector('.hh-desktop-icon + span');
      if(sp && sp.textContent !== t){ sp.textContent = t; b.setAttribute('title', t); b.removeAttribute('aria-label'); }
    }); });
    side.querySelector('.m-nav-work').hidden = !wide;
    side.querySelector('.m-nav-morepages').hidden = !wide;
    side.querySelector('.m-nav-today-h').hidden = !wide;
    side.querySelector('.m-nav-pins-h').hidden = wide;
    // Role rules hide a section with nothing left in it; rows just moved, so let them look again.
    if(!first && typeof hubApplyRoleTabs === 'function') setTimeout(function(){ try{ hubApplyRoleTabs(); }catch(e){} }, 0);
  }
  function paintNav(){
    try{ document.dispatchEvent(new CustomEvent('hq:nav')); }catch(e){}   // the React desktop sidebar (src/side) follows this
    var side = document.getElementById('hh-desktop-sidebar'); if(!side || !me()) return;
    placeRows(side);
    var cur = curScreen(), folded = foldedMap();
    dcCache = derivedCounts();
    try{ paintNavParts(side, cur, folded); } finally { dcCache = null; }
  }
  function paintNavPins(side, cur){
    var box = side.querySelector('#m-nav-sec-pinned'), sec = box && box.closest('.m-nav-sec'); if(!box) return;
    var pins = pinList(), rows = [];
    pins.forEach(function(id){
      var b = side.querySelector('.m-nav-item[data-item="' + id + '"] > button[data-go]'), row = b && b.parentNode;   // the original row
      if(!b || !shown(row) || row.hidden) return;
      var sec0 = row.closest('.m-nav-sec'); if(sec0 && sec0.style.display === 'none') return;
      rows.push({ id: id, t: b.getAttribute('title'), ic: b.querySelector('.hh-desktop-icon').innerHTML });
    });
    var html = rows.map(function(r){
      var on = r.id === cur, subs = !!SUBS[r.id];
      // Same button as the row below (data-go), so highlight, counts and role rules treat it alike; clicks go to the original.
      // A page with sub-pages (Boards, Time Off) brings its chevron and links along: paintNavParts fills them like any row.
      return '<div class="m-nav-item is-pinned' + (subs ? ' has-subs' : '') + '" data-pin-item="' + r.id + '"><button type="button" data-go="' + r.id + '" title="' + r.t + '"' + (on ? ' class="active" aria-current="page"' : '') + '>' +
        '<span class="hh-desktop-icon">' + r.ic + '</span><span>' + r.t + '</span></button>' +
        '<button type="button" class="m-nav-pin is-on" data-pin="' + r.id + '" aria-pressed="true" aria-label="Unpin ' + r.t + '" title="Unpin ' + r.t + '">' + icon('pin', 15) + '</button>' +
        (subs ? '<button type="button" class="m-nav-more" data-more="' + r.id + '" aria-expanded="false" aria-controls="m-nav-subs-pin-' + r.id + '" aria-label="Show ' + r.t + ' links" title="Show ' + r.t + ' links">' + icon('chevron-down', 16) + '</button>' +
          '<div class="m-nav-subs" id="m-nav-subs-pin-' + r.id + '" role="group" aria-label="' + r.t + '" hidden></div>' : '') + '</div>';
    }).join('');
    if(box.__html !== html){ box.innerHTML = html; box.__html = html; }
    sec.hidden = !rows.length; sec.style.display = '';
    // A pinned page is listed once: its row in its own group hides, sub-pages and all (the pinned row carries them).
    var dup = {}; rows.forEach(function(r){ dup[r.id] = 1; });
    side.querySelectorAll('.m-nav-item[data-item]').forEach(function(row){
      var d = !!dup[row.getAttribute('data-item')];
      if(row.classList.contains('is-pin-dup') !== d) row.classList.toggle('is-pin-dup', d);
    });
    side.querySelectorAll('.m-nav-sec').forEach(function(sc){
      if(sc === sec) return;
      var items = [].filter.call(sc.querySelectorAll('.m-nav-item[data-item]'), function(r){ return shown(r) && !r.hidden; });
      sc.classList.toggle('is-all-pinned', items.length > 0 && items.every(function(r){ return r.classList.contains('is-pin-dup'); }));
      sc.classList.toggle('is-empty', !items.length);
    });
    side.querySelectorAll('.m-nav-item > .m-nav-pin[data-pin]').forEach(function(p){
      if(p.closest('.is-pinned')) return;
      var id = p.getAttribute('data-pin'), on = pins.indexOf(id) >= 0, t = p.previousElementSibling.getAttribute('title');
      if(p.getAttribute('aria-pressed') !== String(on)){ p.setAttribute('aria-pressed', String(on)); p.classList.toggle('is-on', on); p.setAttribute('aria-label', (on ? 'Unpin ' : 'Pin ') + t); p.setAttribute('title', (on ? 'Unpin ' : 'Pin ') + t); }
    });
  }
  function paintNavParts(side, cur, folded){
    paintNavPins(side, cur);
    // counts on the items
    side.querySelectorAll('.m-nav-item > button[data-go]').forEach(function(btn){
      var go = btn.getAttribute('data-go'), n = COUNT_WORDS[go] ? countFor(go) : 0, words = COUNT_WORDS[go];
      if(!words && DESK_WORDS[go] && placedWide && isMgrRole()){ n = deskCounts[go] || 0; words = DESK_WORDS[go]; }
      var b = btn.querySelector('.m-nav-badge');
      if(n && !b){ b = document.createElement('b'); b.className = 'm-nav-badge'; b.setAttribute('aria-hidden', 'true'); btn.appendChild(b); }
      if(b){ if(n){ if(b.textContent !== badgeText(n)) b.textContent = badgeText(n); b.classList.toggle('is-urgent', !!URGENT[go] || !!DESK_WORDS[go]); } else b.remove(); }
      var label = btn.getAttribute('title') + (n ? ', ' + n + ' ' + words : '');
      if(btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
    });
    // links under busy pages
    subRuns = {};
    side.querySelectorAll('.m-nav-item.has-subs').forEach(function(row){
      if(row.classList.contains('is-pin-dup')) return;   // hidden: its pinned copy at the top carries the links
      var id = row.getAttribute('data-item') || row.getAttribute('data-pin-item'), box = row.querySelector('.m-nav-subs'), more = row.querySelector('.m-nav-more');
      var list = SUBS[id] ? SUBS[id]() : [];
      var html = subsHtml(list);
      if(box.__html !== html){
        var f = document.activeElement, fk = f && box.contains(f) ? f.getAttribute('data-nav-sub') : null;
        box.innerHTML = html; box.__html = html;
        if(fk){ var again = box.querySelector('[data-nav-sub="' + fk + '"]'); if(again) again.focus(); }
      }
      var open = !!list.length && (id in subOpen ? subOpen[id] : (id === cur));
      row.classList.toggle('is-open', open);
      if(box.hidden === open) box.hidden = !open;
      more.hidden = !list.length;
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
      var t = (open ? 'Hide ' : 'Show ') + (row.querySelector('button[data-go]').getAttribute('title')) + ' links';
      if(more.getAttribute('aria-label') !== t){ more.setAttribute('aria-label', t); more.setAttribute('title', t); }
    });
    // folding sections; the one holding the page you're on stays open
    side.querySelectorAll('.m-nav-sec').forEach(function(sec){
      var name = sec.getAttribute('data-section'), btn = sec.querySelector('.m-nav-fold'); if(!btn) return;
      var here = !!sec.querySelector('.m-nav-item > button[data-go="' + cur + '"]');
      var isFolded = !!folded[name] && !here;
      sec.classList.toggle('is-folded', isFolded);
      sec.classList.toggle('is-here', here);
      btn.setAttribute('aria-expanded', isFolded ? 'false' : 'true');
      if(here && folded[name]) btn.setAttribute('aria-disabled', 'true'); else btn.removeAttribute('aria-disabled');
      var total = 0;
      if(isFolded) sec.querySelectorAll('.m-nav-item').forEach(function(it){ if(!shown(it)) return; var go = it.getAttribute('data-item'); if(COUNT_WORDS[go]) total += countFor(go); });
      var sb = btn.querySelector('.m-nav-sec-badge');
      sb.hidden = !total; if(total) sb.textContent = badgeText(total);
      var lbl = name + (total ? ', ' + total + ' waiting inside' : '') + (here && folded[name] ? ', has the page you’re on' : '');
      if(btn.getAttribute('aria-label') !== lbl) btn.setAttribute('aria-label', lbl);
    });
    paintMore(side, cur);
  }
  // "More pages" (wide screens): every page outside Today and Work, opened in place. It stays open while you're on one
  // of its pages; when closed it totals the counts inside.
  function paintMore(side, cur){
    var box = side.querySelector('.m-nav-morebox'), btn = side.querySelector('.m-nav-morepages'); if(!box || !btn) return;
    var wide = !!placedWide, saved = moreOpen();
    var live = function(r){ return shown(r) && !r.hidden && !r.classList.contains('is-pin-dup') && !r.closest('.m-nav-sec[style*="display: none"]'); };
    var hereRow = box.querySelector('.m-nav-item > button[data-go="' + cur + '"]');
    var here = wide && !!hereRow && live(hereRow.parentNode);
    var open = !wide || saved || here;
    if(box.hidden === open) box.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if(here && !saved) btn.setAttribute('aria-disabled', 'true'); else btn.removeAttribute('aria-disabled');
    var total = 0;
    if(!open) box.querySelectorAll('.m-nav-item[data-item]').forEach(function(r){
      if(!live(r)) return; var go = r.getAttribute('data-item');
      if(COUNT_WORDS[go]) total += countFor(go); else if(DESK_WORDS[go] && isMgrRole()) total += deskCounts[go] || 0;
    });
    var sb = btn.querySelector('.m-nav-sec-badge');
    sb.hidden = !total; if(total && sb.textContent !== badgeText(total)) sb.textContent = badgeText(total);
    var lbl = 'More pages' + (total ? ', ' + total + ' waiting inside' : '') + (here && !saved ? ', has the page you’re on' : '');
    if(btn.getAttribute('aria-label') !== lbl) btn.setAttribute('aria-label', lbl);
  }
  window.hhPaintNav = function(){ try{ paintNav(); }catch(e){} };
  function navClick(e){
    var pin = e.target.closest('[data-pin]');
    if(pin){ e.preventDefault(); togglePin(pin.getAttribute('data-pin')); paintNav(); return; }
    var pgo = e.target.closest('.is-pinned > button[data-go]');
    if(pgo){ var orig = this.querySelector('.m-nav-item[data-item="' + pgo.getAttribute('data-go') + '"] > button[data-go]'); if(orig) orig.click(); return; }
    var mp = e.target.closest('.m-nav-morepages');
    if(mp){ if(mp.getAttribute('aria-disabled') !== 'true'){ setMoreOpen(mp.getAttribute('aria-expanded') !== 'true'); paintNav(); } return; }
    var fold = e.target.closest('.m-nav-fold');
    if(fold){
      if(fold.getAttribute('aria-disabled') === 'true') return;
      var sec = fold.getAttribute('data-fold');
      setFolded(sec, fold.getAttribute('aria-expanded') === 'true');
      paintNav(); return;
    }
    var more = e.target.closest('.m-nav-more');
    if(more){ var id = more.getAttribute('data-more'); subOpen[id] = more.getAttribute('aria-expanded') !== 'true'; paintNav(); return; }
    var sub = e.target.closest('[data-nav-sub]');
    if(sub){
      var run = subRuns[sub.getAttribute('data-nav-sub')];
      closeDrawer(true);
      if(run) try{ run(); }catch(err){ if(window.console) console.error(err); }
      later(paintNav, 200);
    }
  }
  function ensureDesktopShell(){
    var side = document.getElementById('hh-desktop-sidebar');
    var wide = desktop() && signedIn();
    document.body.classList.toggle('hh-desktop-ui', wide);
    if(!signedIn()){ if(side){ side.hidden = true; closeDrawer(true); } return; }
    if(!side){
      side = document.createElement('aside'); side.id = 'hh-desktop-sidebar'; side.className = 'm-sidebar'; side.setAttribute('aria-label', 'Main menu');
      // MaterialM's single sidebar (the template's Default layout): logo, the menu by section, the signed-in person.
      var html = '<div class="m-side-head"><a class="m-side-logo m-brand" href="#" aria-label="Hero HQ dashboard"><img src="assets/hero-hq-icon.svg" alt=""><span class="m-side-name">Hero HQ</span></a>' +
        '<button type="button" class="m-icon-btn m-drawer-close" id="m-drawer-close" aria-label="Close menu">' + icon('x', 22) + '</button></div><nav class="hh-desktop-nav">';
      NAV.forEach(function(group){
        // Each section (but Home) folds open/closed from its caption (paintNav keeps it right).
        var sec = group[0], sid = 'm-nav-sec-' + sec.toLowerCase();
        html += '<div class="m-nav-sec" data-section="' + sec + '">';
        html += sec === 'Home' ? '<div class="m-nav-label m-nav-today-h" data-section="Today" hidden><span>Today</span></div><div class="m-nav-label" data-section="Home"><span>Home</span></div>' :
          '<div class="m-nav-label" data-section="' + sec + '"><button type="button" class="m-nav-fold" data-fold="' + sec + '" aria-expanded="true" aria-controls="' + sid + '">' +
            '<span class="m-nav-fold-t">' + sec + '</span><b class="m-nav-sec-badge" aria-hidden="true" hidden></b><span class="m-nav-chev" aria-hidden="true">' + icon('chevron-down', 16) + '</span></button></div>';
        html += '<div class="m-nav-items" id="' + sid + '">';
        group[1].forEach(function(it){
          var subs = SUBS[it[1]];
          html += '<div class="m-nav-item' + (subs ? ' has-subs' : '') + '" data-item="' + it[1] + '">' +
            '<button type="button" data-desk-tab="' + it[0] + '" data-go="' + it[1] + '" title="' + it[2] + '"><span class="hh-desktop-icon">' + icon(it[3], 20) + '</span><span>' + it[2] + '</span></button>' +
            (sec === 'Home' || sec === 'Admin' ? '' : '<button type="button" class="m-nav-pin" data-pin="' + it[1] + '" aria-pressed="false" aria-label="Pin ' + it[2] + '" title="Pin ' + it[2] + '">' + icon('pin', 15) + '</button>') +
            (subs ? '<button type="button" class="m-nav-more" data-more="' + it[1] + '" aria-expanded="false" aria-controls="m-nav-subs-' + it[1] + '" aria-label="Show ' + it[2] + ' links" title="Show ' + it[2] + ' links">' + icon('chevron-down', 16) + '</button>' +
              '<div class="m-nav-subs" id="m-nav-subs-' + it[1] + '" role="group" aria-label="' + it[2] + '" hidden></div>' : '') + '</div>';
        });
        html += '</div></div>';
        if(sec === 'Home') html += '<div class="m-nav-sec m-nav-pins" data-section="Pinned" hidden><div class="m-nav-label m-nav-pins-h" data-section="Pinned"><span>Pinned</span></div><div class="m-nav-items" id="m-nav-sec-pinned"></div></div>' +
          '<div class="m-nav-sec m-nav-work" data-section="Work" hidden><div class="m-nav-label" data-section="Work"><span>Work</span></div><div class="m-nav-items" id="m-nav-sec-work"></div></div>' +
          '<button type="button" class="m-nav-morepages" aria-expanded="false" aria-controls="m-nav-morebox" title="More pages" hidden><span class="hh-desktop-icon">' + icon('apps', 20) + '</span><span class="m-nav-more-t">More Pages</span><b class="m-nav-sec-badge" aria-hidden="true" hidden></b><span class="m-nav-chev" aria-hidden="true">' + icon('chevron-down', 16) + '</span></button>' +
          '<div class="m-nav-morebox" id="m-nav-morebox">';
      });
      html += '</div></nav>';
      side.innerHTML = html;
      document.body.appendChild(side);
      var back = document.createElement('div'); back.id = 'm-drawer-backdrop'; back.className = 'm-drawer-backdrop'; back.hidden = true;
      back.onclick = function(){ closeDrawer(); };
      document.body.appendChild(back);
      side.querySelector('.m-brand').onclick = function(e){ e.preventDefault(); closeDrawer(true); goHome(); };
      document.getElementById('m-drawer-close').onclick = function(){ closeDrawer(); };
      side.addEventListener('click', navClick);
      side.querySelectorAll('button[data-go]').forEach(function(btn){
        btn.addEventListener('click', function(){
          var go = btn.getAttribute('data-go');
          closeDrawer(true);
          if(go === 'home') goHome();
          else if(go === 'timeoff-review'){ if(window.hqOpenTimeoffReview) window.hqOpenTimeoffReview(); }
          else if(typeof window.goTo === 'function'){ window.goTo(go); if(go === 'timeoff' && window.showEmployee) window.showEmployee(); }
        });
      });
      side.addEventListener('keydown', function(e){
        if(e.key === 'Escape') closeDrawer();
        if(e.key === 'Tab' && side.classList.contains('is-open')){
          // Keep focus inside the open drawer.
          var f = Array.prototype.filter.call(side.querySelectorAll('a, button'), function(el){ return el.offsetParent !== null; });
          if(!f.length) return;
          if(e.shiftKey && document.activeElement === f[0]){ e.preventDefault(); f[f.length - 1].focus(); }
          else if(!e.shiftKey && document.activeElement === f[f.length - 1]){ e.preventDefault(); f[0].focus(); }
        }
      });
      placeRows(side);
      if(typeof hubApplyRoleTabs === 'function') try{ hubApplyRoleTabs(); }catch(e){}
      paintNav();
    }
    else placeRows(side);
    side.hidden = false;
    side.classList.toggle('m-drawer', !wide);
    if(wide){ closeDrawer(true); side.inert = false; side.removeAttribute('aria-hidden'); }
    else if(!side.classList.contains('is-open')){ side.inert = true; side.setAttribute('aria-hidden', 'true'); }
  }
  // ---------- the drawer (phones and tablets) ----------
  function openDrawer(){
    var side = document.getElementById('hh-desktop-sidebar'), back = document.getElementById('m-drawer-backdrop'), btn = document.getElementById('m-menu-btn');
    if(!side || desktop()) return;
    side.inert = false; side.removeAttribute('aria-hidden');
    back.hidden = false;
    requestAnimationFrame(function(){ side.classList.add('is-open'); back.classList.add('is-open'); });
    document.body.classList.add('m-drawer-open');
    if(btn && !rc()) btn.setAttribute('aria-expanded', 'true');
    emitChrome();
    var first = side.querySelector('button[data-go].active') || side.querySelector('button[data-go]');
    setTimeout(function(){ if(first) first.focus(); }, 60);
  }
  function closeDrawer(silent){
    var side = document.getElementById('hh-desktop-sidebar'), back = document.getElementById('m-drawer-backdrop'), btn = document.getElementById('m-menu-btn');
    if(!side || !side.classList.contains('is-open')){ document.body.classList.remove('m-drawer-open'); return; }
    side.classList.remove('is-open');
    if(back){ back.classList.remove('is-open'); setTimeout(function(){ if(!back.classList.contains('is-open')) back.hidden = true; }, 260); }
    document.body.classList.remove('m-drawer-open');
    if(!desktop()){ side.inert = true; side.setAttribute('aria-hidden', 'true'); }
    if(btn){ if(!rc()) btn.setAttribute('aria-expanded', 'false'); if(!silent) btn.focus(); }
    emitChrome();
  }
  // Phones and tablets: swipe right from the left edge opens the menu; swipe left closes it. Only swipes that start
  // within a thumb's width of the edge count, so swiping a carousel or a row on the page never opens it. (In Safari the
  // very edge is also the browser's own "back" swipe; in the installed app there's no conflict.)
  (function(){
    var EDGE = 28, MIN = 60, sx = 0, sy = 0, mode = '';
    document.addEventListener('touchstart', function(e){
      mode = '';
      if(e.touches.length !== 1 || desktop() || !document.getElementById('hh-desktop-sidebar')) return;
      var t = e.touches[0]; sx = t.clientX; sy = t.clientY;
      if(document.body.classList.contains('m-drawer-open')) mode = 'close';
      else if(sx <= EDGE && !document.querySelector('.sa-dialog:not([hidden]), #uni-confirm:not([hidden])')) mode = 'open';
    }, { passive: true });
    document.addEventListener('touchend', function(e){
      if(!mode) return;
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = Math.abs(t.clientY - sy);
      if(dy > Math.abs(dx) * 0.6){ mode = ''; return; }   // mostly vertical: a scroll, not a swipe
      if(mode === 'open' && dx > MIN){ if(window.innerWidth < 1024 && mcAnchorEl()) return void (mode = ''); openDrawer(); }
      else if(mode === 'close' && dx < -MIN) closeDrawer(true);
      mode = '';
    }, { passive: true });
  })();
  function setMini(on){
    document.body.classList.toggle('m-mini', !!on);
    try{ localStorage.setItem('hh-mini-sidebar', on ? '1' : '0'); }catch(e){}
    var btn = document.getElementById('m-menu-btn');
    if(btn && desktop() && !rc()){ btn.setAttribute('aria-expanded', on ? 'false' : 'true'); btn.setAttribute('aria-label', on ? 'Show menu' : 'Hide menu'); }
  }
  try{ if(localStorage.getItem('hh-mini-sidebar') === '1') document.body.classList.add('m-mini'); }catch(e){}
  window.ensureDesktopShell = ensureDesktopShell;
  // ---------- the menu card (phones and the iPhone Duo, under 1024px) ----------
  // Tapping More / your initials in the tab bar or the side dock opens a small card beside it: your account, what needs
  // you (pages with a count), your pins, and a search bar. The search bar turns the card into search over every page
  // and action (the same list as Ctrl K); with nothing typed it shows recent pages and every page by section.
  var MC_RECENT_MAX = 4;
  function mcRecentKey(){ return 'hh-menu-recent:' + ((me() || {}).uid || ''); }
  function mcRecent(){ try{ var l = JSON.parse(localStorage.getItem(mcRecentKey()) || '[]'); return Array.isArray(l) ? l : []; }catch(e){ return []; } }
  function mcRemember(id){
    if(!id || id === 'home') return;
    var l = mcRecent().filter(function(x){ return x !== id; }); l.unshift(id);
    try{ localStorage.setItem(mcRecentKey(), JSON.stringify(l.slice(0, 8))); }catch(e){}
  }
  function navItem(id){ var f = null; NAV.forEach(function(g){ g[1].forEach(function(it){ if(it[1] === id) f = it; }); }); return f; }
  function mcGo(id){
    mcClose(true); mcRemember(id);
    if(id === 'home') goHome();
    else { window.goTo(id); if(id === 'timeoff' && window.showEmployee) window.showEmployee(); }
    try{ window.scrollTo({ top: 0 }); }catch(e){}
    if(window.hhPaintNav) window.hhPaintNav();
  }
  var mcNavRect = null, mcAnchorRect = null;
  var mc = null, mcAnchor = null, mcMode = 'card', mcQ = '', mcPinning = false;
  function mcNeeds(){
    dcCache = derivedCounts();
    var out = [];
    NAV.forEach(function(g){ g[1].forEach(function(it){
      if(!canSee(it[1]) || it[1] === 'home') return;
      var n = countFor(it[1]); if(n > 0) out.push({ it: it, n: n, urgent: !!URGENT[it[1]] });
    }); });
    dcCache = null;
    out.sort(function(a, b){ return (b.urgent - a.urgent) || (b.n - a.n); });
    return out.slice(0, 4);
  }
  function mcRow(id, label, ic, n, extra){
    return '<button type="button" class="mc-row" data-mc-go="' + h(id) + '">' + icon(ic, 20) + '<span class="mc-row-t">' + label + '</span>' +
      (n ? '<b class="mc-n">' + badgeText(n) + '</b>' : '') + (extra || '') + '</button>';
  }
  // Pins on the card skip pages already in the tab bar / dock. Until someone edits their pins, the gaps are filled
  // from pages people reach for most that aren't in the dock, so the card always shows useful shortcuts.
  var MC_FILL = ['upsells', 'checks', 'bids', 'truckinspect', 'myday', 'assets', 'pricing', 'leaderboard', 'announcements', 'profiles'];
  function mcDockIds(){
    var out = {}; document.querySelectorAll('.m3-nav [data-m3-go]').forEach(function(b){ out[b.getAttribute('data-m3-go')] = 1; });
    out.home = 1; return out;
  }
  function mcPinsSaved(){ try{ return localStorage.getItem(pinKey()) != null; }catch(e){ return false; } }
  function mcPins(){
    var dock = mcDockIds(), ok = function(id){ return !dock[id] && canSee(id) && !!navItem(id); };
    var l = pinList().filter(ok);
    if(!mcPinsSaved()) MC_FILL.forEach(function(id){ if(l.length < 4 && l.indexOf(id) < 0 && ok(id)) l.push(id); });
    return l;
  }
  // First edit on the card: save what the card shows (dock pages don't take up any of the 6 pin slots).
  function mcSeedPins(){
    if(mcPinsSaved()) return;
    var dock = mcDockIds(), l = mcPins();
    void dock; setPins(l);
  }
  function mcCardHtml(){
    var u = me() || {}, name = u.username || u.displayName || u.display_name || 'You', ini = String(name).trim().split(/\s+/).map(function(w){ return w[0] || ''; }).join('').slice(0, 2).toUpperCase();
    var dark = theme() === 'dark';
    var html = '<div class="mc-acct"><span class="mc-av">' + h(ini) + '</span><span class="mc-who"><b>' + h(name) + '</b><small>' + h(ROLE_LABELS[role()] || '') + '</small></span>' +
      '<button type="button" class="mc-ib" data-mc-act="theme" aria-label="' + (dark ? 'Switch to light mode' : 'Switch to dark mode') + '">' + icon(dark ? 'sun' : 'moon', 20) + '</button>' +
      '<button type="button" class="mc-ib" data-mc-go="settings" aria-label="Settings">' + icon('settings', 20) + '</button></div>';
    var needs = mcNeeds();
    if(needs.length){
      html += '<div class="mc-lbl">Needs You</div>' + needs.map(function(x){
        return '<button type="button" class="mc-need' + (x.urgent ? ' is-urgent' : '') + '" data-mc-go="' + h(x.it[1]) + '"><span class="mc-need-ic">' + icon(x.it[3], 20) + '</span>' +
          '<span class="mc-need-t"><b>' + h(x.it[2]) + '</b><small>' + x.n + ' ' + h(COUNT_WORDS[x.it[1]] || 'new') + '</small></span><b class="mc-n">' + badgeText(x.n) + '</b></button>';
      }).join('');
    }
    var pins = mcPins();
    // "Edit" sits beside the Pinned heading, so a full set of pins doesn't push a lone tile onto its own row.
    html += '<div class="mc-lbl mc-lbl-row"><span>Pinned</span>' + (pins.length ? '<button type="button" class="mc-edit" data-mc-act="pin" aria-label="Edit pins">' + icon('edit', 14) + '<span>Edit</span></button>' : '') + '</div><div class="mc-pins">' + pins.map(function(id){ var it = navItem(id);
      return '<button type="button" class="mc-pin" data-mc-go="' + h(id) + '"><span class="mc-pin-ic">' + icon(it[3], 20) + '</span><span>' + h(SCREEN_LABELS[id] || it[2]) + '</span></button>'; }).join('') +
      (pins.length ? '' : '<button type="button" class="mc-pin is-add" data-mc-act="pin"><span class="mc-pin-ic">' + icon('pin', 18) + '</span><span>Pin a page</span></button>') + '</div>';
    html += '<button type="button" class="mc-sbar" data-mc-act="search">' + icon('search', 18) + '<span>Search or browse all pages</span></button>';
    return html;
  }
  function mcBrowseHtml(){
    var pins = pinList(), html = '';
    dcCache = derivedCounts();
    if(!mcPinning){
      var rec = mcRecent().filter(function(id){ return canSee(id) && navItem(id); }).slice(0, MC_RECENT_MAX);
      if(rec.length) html += '<div class="mc-grp">Recent</div>' + rec.map(function(id){ var it = navItem(id); return mcRow(id, h(SCREEN_LABELS[id] || it[2]), it[3], countFor(id)); }).join('');
    }
    html += '<div class="mc-cols">';
    NAV.forEach(function(g){
      var dockIds = mcPinning ? mcDockIds() : {};
      var rows = g[1].filter(function(it){ return it[1] !== 'home' && canSee(it[1]) && !dockIds[it[1]]; });
      if(!rows.length) return;
      var title = g[0] === 'Apps' ? 'Everyday' : g[0];
      html += '<div class="mc-sec"><div class="mc-grp">' + h(title) + '</div>' + rows.map(function(it){
        var pinned = pins.indexOf(it[1]) >= 0;
        return mcPinning ? '<button type="button" class="mc-row" data-mc-pin="' + h(it[1]) + '" aria-pressed="' + pinned + '">' + icon(it[3], 20) + '<span class="mc-row-t">' + h(it[2]) + '</span><span class="mc-pinmark' + (pinned ? ' is-on' : '') + '">' + icon('pin', 18) + '</span></button>'
          : mcRow(it[1], h(it[2]), it[3], countFor(it[1]));
      }).join('') + '</div>';
    });
    dcCache = null;
    return html + '</div>';
  }
  var mcResults = [];
  function mcResultsHtml(){
    mcResults = matchItems(mcQ).slice(0, 30);
    if(!mcResults.length) return '<p class="mc-none">Nothing matches “' + h(mcQ) + '”.</p>';
    var html = '', grp = '', names = { 'Go to': 'Pages', 'Actions': 'Do something', 'People': 'People' };
    mcResults.forEach(function(it, i){
      if(it.group !== grp){ grp = it.group; html += '<div class="mc-grp">' + h(names[grp] || grp) + '</div>'; }
      html += '<button type="button" class="mc-row' + (i === 0 ? ' is-first' : '') + '" data-mc-res="' + i + '">' + icon(it.icon || 'search', 20) + '<span class="mc-row-t">' + markLabel(it.label, mcQ) +
        (it.sub ? ' <small>' + h(it.sub) + '</small>' : '') + '</span></button>';
    });
    return html;
  }
  function mcPaint(){
    if(!mc) return;
    var card = mc.querySelector('.mc-card');
    card.classList.toggle('is-search', mcMode === 'search');
    if(mcMode === 'card'){ card.innerHTML = '<div class="mc-body">' + mcCardHtml() + '</div>'; }
    else {
      var head = mc.querySelector('.mc-shead');
      if(!head){
        card.innerHTML = '<div class="mc-shead">' + icon('search', 22) + (mcPinning ? '<span class="mc-ptitle">Tap pages to pin or unpin</span>'
          : '<input type="search" class="mc-in" placeholder="Search or browse all pages" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" aria-label="Search pages and actions">') +
          '<button type="button" class="mc-ib" data-mc-act="back" aria-label="' + (mcPinning ? 'Done' : 'Back') + '">' + icon(mcPinning ? 'check' : 'chevron-down', 20) + '</button></div><div class="mc-body mc-list"></div>';
        var inp = card.querySelector('.mc-in');
        if(inp){
          inp.value = mcQ;
          inp.addEventListener('input', function(){ mcQ = inp.value; mcPaintList(); });
          inp.addEventListener('keydown', function(e){
            if(e.key === 'Enter'){ e.preventDefault(); if(mcQ.trim() && mcResults[0]) mcRun(0); }
          });
          setTimeout(function(){ try{ inp.focus({ preventScroll: true }); }catch(e){} }, 30);
        }
      }
      mcPaintList();
    }
    mcPlace();
  }
  function mcPaintList(){
    var list = mc && mc.querySelector('.mc-list'); if(!list) return;
    list.innerHTML = mcQ.trim() && !mcPinning ? mcResultsHtml() : mcBrowseHtml();
    list.scrollTop = 0;
    mc.querySelector('.mc-card').classList.toggle('is-typed', !!mcQ.trim() && !mcPinning);
    mcPlace();
  }
  function mcRun(i){
    var it = mcResults[i]; if(!it) return;
    if(it.keepFocus){ it.run(); mcPaintList(); return; }
    mcClose(true);
    var m = /^(Go to)$/.test(it.group) ? NAV.map(function(g){ return g[1]; }).reduce(function(a, b){ return a.concat(b); }, []).filter(function(x){ return (SCREEN_LABELS[x[1]] || x[2]) === it.label; })[0] : null;
    if(m) mcRemember(m[1]);
    it.run();
  }
  // The card sits beside the dock (side dock) or above the tab bar, its corner nearest the button that opened it.
  function mcPlace(){
    if(!mc || !mcAnchor) return;
    // The dock hides while typing, so use where it was when the card opened (refreshed on resize while visible).
    var card = mc.querySelector('.mc-card'), vw = window.innerWidth, vh = window.innerHeight, navEl = mcAnchor.closest('.m3-nav');
    if((mcMode === 'card' || !mcAnchorRect) && mcAnchor.getClientRects().length && mcAnchor.getBoundingClientRect().width){ mcAnchorRect = mcAnchor.getBoundingClientRect(); mcNavRect = navEl ? navEl.getBoundingClientRect() : mcAnchorRect; }
    var r = mcAnchorRect, nr = mcNavRect; if(!r) return;
    var side = document.body.classList.contains('hq-side');
    card.classList.toggle('mc-grab-y', !side); card.classList.toggle('mc-grab-r', side && nr.left >= vw / 2); card.classList.toggle('mc-grab-l', side && nr.left < vw / 2);
    var safeTop = 10 + (parseFloat(getComputedStyle(mc).getPropertyValue('--mc-sat')) || 0);
    var w = Math.min(side ? (mcMode === 'search' ? 560 : 340) : 380, (side ? nr.left : vw) - 24);
    card.style.width = w + 'px';
    if(side){
      card.style.right = Math.round(vw - nr.left + 10) + 'px'; card.style.left = 'auto';
      card.style.bottom = Math.max(10, Math.round(vh - r.bottom)) + 'px';
      card.style.maxHeight = Math.round(Math.min(vh, (window.visualViewport ? window.visualViewport.height : vh)) - Math.max(10, vh - r.bottom) - safeTop) + 'px';
      card.style.transformOrigin = '100% 100%';
    } else {
      card.style.right = Math.max(12, Math.round(vw - r.right - 6)) + 'px'; card.style.left = 'auto';
      if(vw < 420){ card.style.left = '12px'; card.style.right = '12px'; card.style.width = 'auto'; }
      card.style.bottom = Math.round(vh - nr.top + 10) + 'px';
      card.style.maxHeight = Math.round(nr.top - 10 - safeTop) + 'px';
      card.style.transformOrigin = (vw - r.left - r.width / 2 < 80 ? '100%' : '50%') + ' 100%';
    }
    // Keyboard up (search on a phone): sit above it.
    var vv = window.visualViewport;
    if(vv && mcMode === 'search' && vv.height < vh - 120){
      card.style.bottom = Math.round(vh - vv.height - vv.offsetTop + 10) + 'px';
      card.style.maxHeight = Math.round(vv.height - safeTop - 10) + 'px';
    }
  }
  function mcOpen(anchor){
    if(!mc){
      mc = document.createElement('div'); mc.id = 'm-menu-card'; mc.className = 'mc'; mc.hidden = true;
      mc.innerHTML = '<div class="mc-scrim"></div><div class="mc-card" role="dialog" aria-modal="true" aria-label="Menu"></div>';
      document.body.appendChild(mc);
      mc.querySelector('.mc-scrim').addEventListener('click', function(){ mcClose(); });
      mc.addEventListener('click', mcClick);
      mc.addEventListener('keydown', function(e){ if(e.key === 'Escape'){ e.preventDefault(); if(mcMode === 'search'){ mcMode = 'card'; mcPinning = false; mcPaint(); } else mcClose(); } });
      window.addEventListener('resize', function(){ if(mc && !mc.hidden){ if(window.innerWidth >= 1024) mcClose(true); else mcPlace(); } });
      if(window.visualViewport) window.visualViewport.addEventListener('resize', function(){ if(mc && !mc.hidden) mcPlace(); });
      mcSwipe(mc.querySelector('.mc-card'));
    }
    mcDragReset();
    mcAnchorRect = mcNavRect = null; mcAnchor = anchor; mcMode = 'card'; mcQ = ''; mcPinning = false;
    mc.hidden = false; mcPaint();
    document.body.classList.add('mc-open');
    if(anchor){ anchor.setAttribute('aria-expanded', 'true'); anchor.classList.add('is-mc'); }
    if(window.hhM3Apply) try{ window.hhM3Apply(); }catch(e){}   // More becomes the highlighted tab while the card is open (js/m3.js)
    requestAnimationFrame(function(){ mc.classList.add('is-open'); var f = mc.querySelector('.mc-card button'); if(f) try{ f.focus({ preventScroll: true }); }catch(e){} });
  }
  function mcClose(silent){
    if(!mc || mc.hidden) return;
    mc.classList.remove('is-open'); mc.hidden = true;
    document.body.classList.remove('mc-open');
    if(window.hhM3Apply) try{ window.hhM3Apply(); }catch(e){}
    if(mcAnchor){ mcAnchor.setAttribute('aria-expanded', 'false'); mcAnchor.classList.remove('is-mc'); if(!silent) try{ mcAnchor.focus({ preventScroll: true }); }catch(e){} }
  }
  // Swipe the card shut: it follows your thumb back toward the tab bar (down) or toward the side dock (sideways).
  // Let go past a third of the way, or flick it, and it closes; otherwise it springs back.
  function mcDir(){
    if(!document.body.classList.contains('hq-side')) return 'y';
    return mcNavRect && mcNavRect.left < window.innerWidth / 2 ? 'x-' : 'x';
  }
  function mcDragReset(){
    if(!mc) return; var card = mc.querySelector('.mc-card'), scrim = mc.querySelector('.mc-scrim');
    card.style.transition = card.style.transform = card.style.animation = card.style.opacity = ''; scrim.style.opacity = scrim.style.transition = '';
  }
  function mcSwipe(card){
    var sx = 0, sy = 0, st = 0, d = 0, mode = '', dir = 'y';
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function size(){ return dir === 'y' ? card.offsetHeight : card.offsetWidth; }
    function put(v){
      var sign = dir === 'x-' ? -1 : 1;
      card.style.transform = dir === 'y' ? 'translateY(' + v + 'px)' : 'translateX(' + (sign * v) + 'px)';
      mc.querySelector('.mc-scrim').style.opacity = String(Math.max(0, 1 - v / size()));
    }
    card.addEventListener('touchstart', function(e){
      mode = ''; d = 0;
      if(e.touches.length !== 1 || e.target.closest('input, textarea')) return;
      var t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now(); dir = mcDir(); mode = 'wait';
    }, { passive: true });
    card.addEventListener('touchmove', function(e){
      if(!mode) return;
      var t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      var along = dir === 'y' ? dy : dir === 'x' ? dx : -dx, across = dir === 'y' ? Math.abs(dx) : Math.abs(dy);
      if(mode === 'wait'){
        if(Math.abs(along) < 8 && across < 8) return;
        // Only a move toward the dock / tab bar, and (going down) only once the list is scrolled to its top.
        var body = e.target.closest('.mc-body');
        if(along <= 0 || across > along || (dir === 'y' && body && body.scrollTop > 0)){ mode = ''; return; }
        mode = 'drag'; sx = t.clientX; sy = t.clientY;
        card.style.animation = 'none'; card.style.transition = 'none'; mc.querySelector('.mc-scrim').style.transition = 'none';
        return;
      }
      if(e.cancelable) e.preventDefault();
      d = Math.max(0, dir === 'y' ? t.clientY - sy : dir === 'x' ? t.clientX - sx : sx - t.clientX);
      put(d);
    }, { passive: false });
    function end(){
      if(mode !== 'drag'){ mode = ''; return; }
      mode = '';
      var fast = d / Math.max(1, Date.now() - st) > 0.6 && d > 24;
      var ease = reduce ? 'none' : 'transform .2s cubic-bezier(.2, .8, .2, 1)';
      card.style.transition = ease; mc.querySelector('.mc-scrim').style.transition = reduce ? 'none' : 'opacity .2s ease';
      if(d > size() / 3 || fast){
        put(size() + 24);
        setTimeout(function(){ mcClose(); mcDragReset(); }, reduce ? 0 : 190);
      } else {
        put(0);
        setTimeout(function(){ if(mode !== 'drag') mcDragReset(); }, 220);
      }
      d = 0;
    }
    card.addEventListener('touchend', end, { passive: true });
    card.addEventListener('touchcancel', end, { passive: true });
  }
  function mcClick(e){
    var t = e.target.closest('[data-mc-go],[data-mc-act],[data-mc-res],[data-mc-pin]'); if(!t) return;
    if(t.hasAttribute('data-mc-go')) return mcGo(t.getAttribute('data-mc-go'));
    if(t.hasAttribute('data-mc-res')) return mcRun(+t.getAttribute('data-mc-res'));
    if(t.hasAttribute('data-mc-pin')){
      var id = t.getAttribute('data-mc-pin'), l = pinList(), on = l.indexOf(id) >= 0;
      // Pages in the dock never show as pins here, so they don't use up a slot: drop them to make room.
      if(!on && l.length >= PIN_MAX){ var dk = mcDockIds(); l = l.filter(function(x){ return !dk[x]; }); }
      if(!on && l.length >= PIN_MAX){ if(window.hhSnack) window.hhSnack('You can pin up to ' + PIN_MAX + ' pages. Unpin one first.'); return; }
      setPins(on ? l.filter(function(x){ return x !== id; }) : l.concat(id));
      t.setAttribute('aria-pressed', String(!on)); var pm = t.querySelector('.mc-pinmark'); if(pm) pm.classList.toggle('is-on', !on);
      try{ paintNav(); }catch(err){}
      return;
    }
    var act = t.getAttribute('data-mc-act');
    if(act === 'search'){ mcMode = 'search'; mcPinning = false; mcQ = ''; mcPaint(); }
    else if(act === 'pin'){ mcSeedPins(); mcMode = 'search'; mcPinning = true; mcQ = ''; mcPaint(); }
    else if(act === 'back'){ mcMode = 'card'; mcPinning = false; mcPaint(); var b = mc.querySelector('[data-mc-act="search"]'); if(b) try{ b.focus({ preventScroll: true }); }catch(err){} }
    else if(act === 'theme'){ window.hhToggleTheme(t); mcPaint(); }
  }
  function mcAnchorEl(){
    var nav = document.querySelector('.m3-nav'); if(!nav || !nav.offsetParent && getComputedStyle(nav).position !== 'fixed') return null;
    var b = nav.querySelector('[data-m3-go="more"]'); return b && b.getClientRects().length ? b : null;
  }
  window.hhMenuCard = { open: mcOpen, close: mcClose, isOpen: function(){ return !!(mc && !mc.hidden); } };
  window.hhOpenDrawer = function(){
    // Under 1024px the tab bar / side dock opens the menu card instead of the drawer.
    if(window.innerWidth < 1024){ var a = mcAnchorEl(); if(a){ if(mc && !mc.hidden) mcClose(); else mcOpen(a); return; } }
    ensureDesktopShell(); openDrawer();
  };
  window.hhCloseDrawer = closeDrawer;
  function goHome(){ if(typeof hubSwitchTab === 'function') hubSwitchTab('home'); else window.goTo('home'); }

  // ---------- top bar ----------
  function buildTopbar(){
    if(rc()){
      document.body.classList.toggle('m-topbar-on', signedIn());
      if(signedIn()){ paintCrumb(); if(window.HQOutbox) window.HQOutbox.paint(); }
      emitChrome();
      return;
    }
    var bar = document.getElementById('m-topbar');
    if(!signedIn()){ if(bar) bar.hidden = true; document.body.classList.remove('m-topbar-on'); return; }
    if(!bar){
      bar = document.createElement('header'); bar.id = 'm-topbar'; bar.className = 'm-topbar';
      bar.innerHTML =
        '<button type="button" class="m-icon-btn m-menu-btn" id="m-menu-btn" aria-label="Open menu" aria-controls="hh-desktop-sidebar" aria-expanded="false">' + icon('menu-2', 24) + '</button>' +
        '<a class="m-topbar-brand" href="#" aria-label="Hero HQ home"><img src="assets/hero-hq-icon.svg" alt=""><span>Hero HQ</span></a>' +
        // The page you're on: "Hero HQ / [icon] Uniforms" on wide screens, "[icon] Uniforms" on phones (paintCrumb).
        '<div class="m-crumb" id="m-crumb" hidden><a class="m-crumb-root" href="#">Hero HQ</a><span class="m-crumb-sep" aria-hidden="true">/</span><span class="m-crumb-ic" id="m-crumb-ic" aria-hidden="true"></span><h1 class="m-crumb-title" id="m-crumb-title"></h1><div class="m-crumb-actions" id="m-crumb-actions"></div></div>' +
        '<div class="m-topbar-right">' +
          // Saves waiting for signal (js/outbox.js paints it).
          '<div class="m-outbox" id="m-outbox" hidden></div>' +
          '<button type="button" class="m-search-pill" id="m-search-pill" aria-label="Search and commands" aria-haspopup="dialog" aria-keyshortcuts="' + (isMac() ? 'Meta+K' : 'Control+K') + '">' + icon('search', 18) + '<span>Search\u2026</span><kbd>' + (isMac() ? '\u2318K' : 'Ctrl K') + '</kbd></button>' +
          '<button type="button" class="m-icon-btn m-search-btn" id="m-search-btn" aria-label="Search and commands" aria-haspopup="dialog">' + icon('search', 22) + '</button>' +
          '<button type="button" class="m-icon-btn" id="m-theme-btn"></button>' +
          '<button type="button" class="m-icon-btn" id="m-bell-top" aria-label="Announcements">' + icon('bell', 22) + '</button>' +
          '<div class="m-account"><button type="button" class="m-account-btn" id="m-account-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Account"><span class="m-avatar" id="m-account-initials"></span></button>' +
            '<div class="m-menu" id="m-account-menu" role="menu" hidden>' +
              '<div class="m-menu-title">User Profile</div>' +
              '<div class="m-menu-head"><span class="m-avatar is-xl" id="m-menu-initials"></span><div><strong id="m-menu-name"></strong><span id="m-menu-role"></span><span class="m-menu-mail">' + icon('mail', 18) + '<span id="m-menu-meta"></span></span></div></div>' +
              '<button type="button" role="menuitem" data-go="profiles"><span class="m-menu-ic">' + icon('users', 24) + '</span><span class="m-menu-item-text"><strong>Team Directory</strong><span>Everyone\'s contact details</span></span></button>' +
              '<button type="button" role="menuitem" id="m-menu-dash"><span class="m-menu-ic is-primary">' + icon('layout-grid', 24) + '</span><span class="m-menu-item-text"><strong>Home card sizes</strong><span>Make each Home card small, medium or large</span></span></button>' +
              '<button type="button" role="menuitem" id="m-menu-settings"><span class="m-menu-ic is-secondary">' + icon('settings', 24) + '</span><span class="m-menu-item-text"><strong>Settings</strong><span>Theme, notifications, profile, version</span></span></button>' +
              '<button type="button" role="menuitem" id="m-menu-notify"></button>' +
              '<button type="button" role="menuitem" id="m-menu-theme"></button>' +
              '<button type="button" role="menuitem" class="m-menu-logout" id="m-menu-signout">Sign out</button>' +
              '<p class="m-menu-credit">Icons: Solar by 480 Design, CC BY 4.0</p>' +
            '</div></div>' +
        '</div>';
      document.body.appendChild(bar);
      bar.querySelector('.m-topbar-brand').onclick = function(e){ e.preventDefault(); goHome(); };
      bar.querySelector('.m-crumb-root').onclick = function(e){ e.preventDefault(); goHome(); };
      // Wide screens: the menu button folds the sidebar to its icons (the template's mini sidebar).
      // Phones and tablets: it opens the drawer.
      document.getElementById('m-menu-btn').onclick = function(){
        if(desktop()){ setMini(!document.body.classList.contains('m-mini')); return; }
        var side = document.getElementById('hh-desktop-sidebar'); if(side && side.classList.contains('is-open')) closeDrawer(); else openDrawer();
      };
      document.getElementById('m-theme-btn').onclick = function(e){ window.hhToggleTheme(e); };
      document.getElementById('m-menu-theme').onclick = function(e){ var p = revealPoint(e); closeMenu(); window.hhToggleTheme(p); };
      document.getElementById('m-search-btn').onclick = function(){ openPalette(); };
      document.getElementById('m-search-pill').onclick = function(){ openPalette(); };
      // The bell opens the notifications list (js/notify.js), which links to Announcements.
      document.getElementById('m-bell-top').onclick = function(e){ if(window.hhNotify){ e.stopPropagation(); window.hhNotify.togglePanel(); } else window.goTo('announcements'); };
      document.getElementById('m-menu-signout').onclick = function(){ closeMenu(); if(typeof authSignOut === 'function') authSignOut(); };
      bar.querySelector('[data-go="profiles"]').onclick = function(){ closeMenu(); window.goTo('profiles'); };
      document.getElementById('m-menu-settings').onclick = function(){ closeMenu(); window.goTo('settings'); };
      // Opens Home with its Card sizes mode on (the same button as in Home's header, src/home/Home.jsx).
      document.getElementById('m-menu-dash').onclick = function(){
        closeMenu(); goHome();
        setTimeout(function(){
          var b = document.querySelector('#hq-home-root [data-rh-sizes]');
          if(b && b.getAttribute('aria-pressed') !== 'true') b.click();
        }, 160);
      };
      var btn = document.getElementById('m-account-btn'), menu = document.getElementById('m-account-menu');
      btn.onclick = function(e){ e.stopPropagation(); if(menu.hidden) openMenuAt(btn); else closeMenu(); };
      document.addEventListener('click', function(e){ if(!menu.hidden && !menu.contains(e.target) && !(menuAnchor && menuAnchor.contains(e.target)) && !e.target.closest('[data-md="account"], #m-acct-pop')) closeMenu(); });
      document.addEventListener('keydown', function(e){ if(e.key === 'Escape'){ closeMenu(); closeDrawer(); } });
    }
    bar.hidden = false;
    document.body.classList.add('m-topbar-on');
    if(desktop()){ var mb = document.getElementById('m-menu-btn'), mini = document.body.classList.contains('m-mini'); if(mb){ mb.setAttribute('aria-expanded', mini ? 'false' : 'true'); mb.setAttribute('aria-label', mini ? 'Show menu' : 'Hide menu'); } }
    paintTopbar();
    paintCrumb();
    if(window.HQOutbox) window.HQOutbox.paint();
  }
  var menuAnchor = null;
  function closeMenu(){ if(rc()){ try{ if(window.hqChrome && window.hqChrome.account) window.hqChrome.account.close(); }catch(e){} return; } var m = document.getElementById('m-account-menu'), b = document.getElementById('m-account-btn'), pop = document.getElementById('m-acct-pop'); if(m) m.hidden = true; if(pop){ pop.hidden = true; pop.classList.remove('is-open'); } if(b) b.setAttribute('aria-expanded', 'false'); if(menuAnchor){ menuAnchor.setAttribute('aria-expanded', 'false'); menuAnchor = null; } }
  // The account menu floats under whichever avatar opened it: the top bar's, or the phone Home screen's own
  // (the top bar is hidden there). It stays clear of a side status bar and scrolls when the screen is short.
  function openMenuAt(anchor){
    var menu = document.getElementById('m-account-menu'); if(!menu || !anchor) return;
    if(anchor.matches && anchor.matches('[data-md="account"]')) return openPop(menu, anchor);
    menu.classList.remove('is-pop'); menu.style.borderTopLeftRadius = '';
    if(menu.parentNode !== document.body) document.body.appendChild(menu);
    var r = anchor.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    var sc = document.querySelector('.screen.active'), cs = sc ? getComputedStyle(sc) : null;
    var padL = cs ? parseFloat(cs.marginLeft) || 0 : 0, padR = cs ? parseFloat(cs.marginRight) || 0 : 0;
    var room = vw - padL - padR - 20;
    menu.classList.add('is-float');
    var w = Math.min(360, room); menu.style.width = w + 'px';
    menu.style.top = Math.round(r.bottom + 8) + 'px';
    if(r.left + r.width / 2 < vw / 2){ menu.style.left = Math.max(padL + 10, Math.min(Math.round(r.left), vw - padR - 10 - w)) + 'px'; menu.style.right = 'auto'; }
    else { menu.style.right = Math.max(padR + 10, Math.round(vw - r.right)) + 'px'; menu.style.left = 'auto'; }
    menu.style.maxHeight = Math.max(200, vh - r.bottom - 18) + 'px';
    menu.hidden = false; menuAnchor = anchor; anchor.setAttribute('aria-expanded', 'true');
    var first = menu.querySelector('[role="menuitem"]'); if(first) first.focus({ preventScroll: true });
  }
  // Phone Home screen: the menu pops out of the initials. A ring forms round the avatar and the menu's top edge
  // sits in it, joined by small curves (no neck), so the menu reads as one piece hanging from the initials.
  // One SVG path draws the ring and its joins; the menu is the rest of the shape.
  function openPop(menu, anchor){
    var pop = document.getElementById('m-acct-pop');
    if(!pop){
      pop = document.createElement('div'); pop.id = 'm-acct-pop'; pop.hidden = true;
      pop.innerHTML = '<div class="m-pop-scrim"></div><div class="m-pop-shape"><div class="m-pop-clip"><svg class="m-pop-ring" aria-hidden="true"><path/></svg></div></div><button type="button" class="m-pop-av" aria-label="Close account menu"></button>';
      document.body.appendChild(pop);
      pop.querySelector('.m-pop-scrim').addEventListener('click', function(){ closeMenu(); });
      pop.querySelector('.m-pop-av').addEventListener('click', function(e){ e.stopPropagation(); closeMenu(); });
    }
    var clip = pop.querySelector('.m-pop-clip');
    if(menu.parentNode !== clip) clip.appendChild(menu);
    menu.classList.remove('is-float'); menu.classList.add('is-pop');
    menu.style.top = menu.style.left = menu.style.right = menu.style.width = menu.style.maxHeight = '';
    var r = anchor.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2 + 9, f = 6;
    var sc = document.querySelector('.screen.active'), cs = sc ? getComputedStyle(sc) : null;
    var padL = cs ? parseFloat(cs.marginLeft) || 0 : 0, padR = cs ? parseFloat(cs.marginRight) || 0 : 0;
    var w = Math.min(248, vw - padL - padR - 20);
    var left = Math.max(padL + 10, Math.min(Math.round(cx - R - 7), vw - padR - 10 - w));
    var T = Math.round(cy + R - 5);
    var dy = (T - f) - cy, dx = Math.sqrt(Math.pow(R + f, 2) - dy * dy), k = R / (R + f), n = function(v){ return v.toFixed(2); };
    pop.querySelector('.m-pop-ring path').setAttribute('d', 'M' + n(cx - dx) + ' ' + T + ' A' + f + ' ' + f + ' 0 0 0 ' + n(cx - dx * k) + ' ' + n(cy + dy * k) +
      ' A' + n(R) + ' ' + n(R) + ' 0 1 1 ' + n(cx + dx * k) + ' ' + n(cy + dy * k) + ' A' + f + ' ' + f + ' 0 0 0 ' + n(cx + dx) + ' ' + T + ' Z');
    menu.style.top = T + 'px'; menu.style.left = left + 'px'; menu.style.width = w + 'px';
    menu.style.borderTopLeftRadius = Math.max(4, Math.min(22, Math.round(cx - dx - left))) + 'px';
    menu.style.maxHeight = Math.max(200, vh - T - 18) + 'px';
    clip.style.setProperty('--px', cx + 'px'); clip.style.setProperty('--py', cy + 'px'); clip.style.setProperty('--pr', (r.width / 2) + 'px');
    var av = pop.querySelector('.m-pop-av');
    av.innerHTML = anchor.innerHTML;
    av.style.left = r.left + 'px'; av.style.top = r.top + 'px'; av.style.width = r.width + 'px'; av.style.height = r.height + 'px';
    menu.hidden = false; pop.hidden = false; pop.classList.remove('is-open');
    void pop.offsetWidth; pop.classList.add('is-open');
    menuAnchor = anchor; anchor.setAttribute('aria-expanded', 'true');
    var first = menu.querySelector('[role="menuitem"]'); if(first) first.focus({ preventScroll: true });
  }
  window.hhCloseAccountMenu = function(){ closeMenu(); };
  window.hhAccountMenu = function(anchor){ if(rc()){ if(window.hqChrome && window.hqChrome.account) window.hqChrome.account.toggle(anchor); return; } var m = document.getElementById('m-account-menu'); if(!m) return; if(!m.hidden) closeMenu(); else { if(typeof paintTopbar === 'function') paintTopbar(); openMenuAt(anchor); } };
  function paintTopbar(){
    var u = me(); if(!u) return;
    if(rc()){ emitChrome(); return; }
    var dark = theme() === 'dark';
    var tb = document.getElementById('m-theme-btn');
    if(tb){ tb.innerHTML = icon(dark ? 'sun' : 'moon', 22); tb.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode'); }
    var mt = document.getElementById('m-menu-theme'); if(mt) mt.innerHTML = '<span class="m-menu-ic is-secondary">' + icon(dark ? 'sun' : 'moon', 24) + '</span><span class="m-menu-item-text"><strong data-pop="Dark mode">' + (dark ? 'Light mode' : 'Dark mode') + '</strong><span>Switch the color theme</span></span>';
    ['m-account-initials', 'm-menu-initials'].forEach(function(id){ var e = document.getElementById(id); if(e) e.textContent = initials(u.username); });
    var n = document.getElementById('m-menu-name'); if(n) n.textContent = u.username;
    // The email may wrap only before the @ (never mid-word): the line under the name on the phone menu is narrow.
    var m = document.getElementById('m-menu-meta'), mh = h(u.email || '').replace('@', '<wbr>@');
    if(m && m.__mh !== mh){ m.innerHTML = mh; m.__mh = mh; }
    var r = document.getElementById('m-menu-role'); if(r) r.textContent = ROLE_LABELS[u.role] || '';
    var unread = 0; try{ unread = annUnread(); }catch(e){}
    var bell = document.getElementById('m-bell-top');
    if(bell){
      var dot = bell.querySelector('.m-dot');
      if(unread && !dot){ dot = document.createElement('span'); dot.className = 'm-dot'; bell.appendChild(dot); }
      if(!unread && dot) dot.remove();
      bell.setAttribute('aria-label', unread ? unread + ' unread announcement' + (unread === 1 ? '' : 's') : 'Announcements');
      if(window.hhNotify) window.hhNotify.paint();
    }
  }

  // ---------- page header: title on the left, breadcrumb on the right ----------
  function buildBreadcrumbs(){
    document.querySelectorAll('.tool-screen .tool-topbar').forEach(function(bar){
      var title = bar.querySelector('.m-static-title');
      if(!title && bar.closest('#teamchat')){
        title = document.createElement('span'); title.className = 'tool-topbar-name m-static-title'; title.textContent = 'Chat';
        bar.insertBefore(title, bar.querySelector('#tc-header-ch'));
      }
      title = title || bar.querySelector('.tool-topbar-name');
      if(!title) return;
      var label = title.textContent.replace(/^\W+\s*/, '');
      var here = bar.querySelector('.m-crumb-here');
      if(here){ here.textContent = label; return; }
      var crumbs = document.createElement('nav'); crumbs.className = 'm-crumbs'; crumbs.setAttribute('aria-label', 'Breadcrumb');
      crumbs.innerHTML = '<a href="#" aria-label="Dashboard">' + icon('home', 18) + '</a><span aria-hidden="true">/</span><span class="m-crumb-here" aria-current="page"></span>';
      crumbs.querySelector('a').onclick = function(e){ e.preventDefault(); goHome(); };
      crumbs.querySelector('.m-crumb-here').textContent = label;
      bar.appendChild(crumbs);
    });
  }

  // ---------- Team Chat: channel list beside the conversation ----------
  // Chat initials: first and last word ("Ryan Sheridan" -> RS), or the first two letters of a single name ("Office" -> OF).
  function chatIni(n){ var w = String(n || '').trim().split(/\s+/).filter(Boolean); if(!w.length) return '?'; return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : w[0].slice(0, 2)).toUpperCase(); }
  // The React chat page (src/chat) draws the screen; the code below is the previous page (?chat=old on this device).
  function reactChat(){ return !!window.hqChatUI || document.documentElement.classList.contains('hq-rchat'); }
  function buildChatList(){
    var root = document.getElementById('teamchat'); if(!root) return;
    if(reactChat()) return;
    var list = document.getElementById('m-tc-list');
    if(!list){
      root.classList.add('m-chat');
      var body = document.createElement('div'); body.className = 'm-chat-body';
      list = document.createElement('aside'); list.id = 'm-tc-list'; list.className = 'm-chat-list'; list.setAttribute('aria-label', 'Channels');
      var pane = document.createElement('section'); pane.className = 'm-chat-pane';
      var bar = root.querySelector('.tool-topbar');
      Array.prototype.slice.call(root.children).forEach(function(el){ if(el !== bar) pane.appendChild(el); });
      var paneHead = document.createElement('div'); paneHead.className = 'm-chat-pane-head';
      paneHead.innerHTML = '<button type="button" class="m-chat-icon-btn m-chat-back" aria-label="Back to chats">' + icon('chevron-left', 22) + '</button><span class="m-chat-tile" id="m-chat-ch-icon"></span><div class="m-chat-head-text"><strong id="m-chat-ch-name"></strong><span class="m-chat-head-sub" id="m-chat-ch-sub"></span></div>' +
        '<div class="m-chat-stack" id="m-chat-stack"></div><span class="m-chat-vsep" aria-hidden="true"></span>' +
        '<button type="button" class="m-chat-icon-btn" id="m-chat-find-btn" aria-label="Search in this conversation" title="Search in this conversation" aria-expanded="false">' + icon('search', 20) + '</button>' +
        '<button type="button" class="m-chat-icon-btn m-chat-pin-btn" id="m-chat-pin-btn" aria-label="Pinned messages" title="Pinned messages" aria-haspopup="true" aria-expanded="false">' + icon('pin', 20) + '<b id="m-chat-pin-n" hidden></b></button>' +
        '<div class="m-chat-head-actions" id="m-chat-head-actions"><button type="button" class="m-chat-icon-btn" id="m-chat-info-btn" aria-label="Conversation details" title="Details" aria-haspopup="true" aria-expanded="false">' + icon('info', 20) + '</button><div class="m-chat-pop m-chat-gmenu" id="m-chat-info" hidden></div><div class="m-chat-pop m-chat-pins" id="m-chat-pins" hidden></div></div>';
      paneHead.querySelector('.m-chat-back').onclick = function(){ root.classList.remove('m-chat-reading'); paintChatList(); };
      var emo = document.getElementById('tc-emoji-btn'); if(emo) emo.innerHTML = icon('mood-smile', 20);
      pane.insertBefore(paneHead, pane.firstChild);
      var find = document.createElement('div'); find.className = 'm-chat-find'; find.id = 'm-chat-find'; find.hidden = true;
      find.innerHTML = '<label class="m-chat-find-box">' + icon('search', 18) + '<input type="search" id="m-chat-find-q" placeholder="Search in this conversation" aria-label="Search in this conversation" autocomplete="off"></label><span class="m-chat-find-n" id="m-chat-find-n" aria-live="polite"></span>' +
        '<button type="button" class="m-chat-icon-btn" data-f="-1" aria-label="Older match">' + icon('chevron-left', 18) + '</button><button type="button" class="m-chat-icon-btn" data-f="1" aria-label="Newer match">' + icon('chevron-right', 18) + '</button><button type="button" class="m-chat-icon-btn" data-f="x" aria-label="Close search">' + icon('x', 18) + '</button>';
      paneHead.parentNode.insertBefore(find, paneHead.nextSibling);
      body.appendChild(list); body.appendChild(pane); root.appendChild(body);
      wireHead(root);
    }
    paintChatList();
  }
  function lastMsg(id){ var m = (window.tcMessages || {})[id] || []; return m[m.length - 1]; }
  var CH_ICONS = { general: 'chat', jobs: 'tool', scheduling: 'calendar-event', sales: 'calculator', touchup: 'brush', supplies: 'apps', settings: 'settings' };
  var CH_TONES = { general: 'is-primary', jobs: 'is-success', scheduling: 'is-secondary', sales: 'is-warning', touchup: 'is-error', supplies: 'is-primary', settings: 'is-secondary' };
  // ---- the list: Channels, Groups and Direct messages, each folding open/closed (remembered per device) ----
  var COLLAPSE_KEY = 'hh-chat-collapsed';
  function collapsedMap(){ try{ return JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '{}') || {}; }catch(e){ return {}; } }
  function sectionOf(id){ return /^gr-/.test(id) ? 'groups' : /^dm-/.test(id) ? 'dms' : /^pj-/.test(id) ? 'projects' : 'channels'; }
  function isMgr(){ var r = String((me() || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  // Until someone folds or opens a section themselves, only the section holding the open conversation starts open.
  function isCollapsed(sec, cur, q, open){ if(q) return false; var m = collapsedMap(); return (sec in m) ? !!m[sec] : open ? false : sec !== sectionOf(cur); }
  function setCollapsed(sec, val){ var m = collapsedMap(); m[sec] = !!val; try{ localStorage.setItem(COLLAPSE_KEY, JSON.stringify(m)); }catch(e){} }
  // List times: "7:09" today, "Yesterday", a weekday this week, else "Nov 28".
  function listTime(ts){
    if(!ts) return '';
    var d = new Date(ts), now = new Date(), day = 864e5;
    var start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if(ts >= start) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
    if(ts >= start - day) return 'Yesterday';
    if(ts >= start - 6 * day) return d.toLocaleDateString([], { weekday: 'short' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  function rowHtml(attr, id, isActive, avatar, name, preview, ts, unread){
    var un = unread && !isActive;
    return '<li><button type="button" ' + attr + '="' + esc(id) + '" class="m-chat-row' + (isActive ? ' is-active' : '') + (un ? ' is-unread' : '') + '"' + (isActive ? ' aria-current="true"' : '') + (un ? ' aria-label="' + esc(name) + ', ' + unread + ' unread"' : '') + '>' + avatar +
      '<span class="m-chat-li-main"><span class="m-chat-li-top"><strong>' + esc(name) + '</strong><time>' + listTime(ts) + '</time></span>' +
      '<span class="m-chat-li-bot"><span class="m-chat-li-pv">' + preview + '</span>' + (un ? '<b class="m-chat-pill">' + (unread > 99 ? '99+' : unread) + '</b>' : '') + '</span></span></button></li>';
  }
  function sectionHtml(key, label, count, unread, collapsed, action, body){
    return '<section class="m-chat-sec' + (collapsed ? ' is-collapsed' : '') + '" data-sec="' + key + '">' +
      '<div class="m-chat-sec-head"><button type="button" class="m-chat-sec-toggle" data-sec="' + key + '" aria-expanded="' + (collapsed ? 'false' : 'true') + '" aria-controls="m-chat-sec-' + key + '">' +
        '<span class="m-chat-sec-chev">' + icon('chevron-right', 16) + '</span><span>' + label + '</span>' + (count ? '<span class="m-chat-sec-n">' + count + '</span>' : '') +
        (collapsed && unread ? '<b class="m-chat-sec-unread" aria-label="' + unread + ' unread">' + unread + '</b>' : '') + '</button>' + (action || '') + '</div>' +
      (collapsed ? '' : '<ul id="m-chat-sec-' + key + '">' + body + '</ul>') + '</section>';
  }
  // A message's line in the list: its text, or "Photo" / "Video" for one that's only media.
  // A deleted one reads "Message deleted" (its words are gone from the row; see js/app.js tcRowFlags).
  function pv(m){ if(m.deleted) return 'Message deleted'; return (m.text || '') || (window.hqChatMedia ? hqChatMedia.label(m) : ''); }
  function onlineUids(){ return (window.tcOnlineList ? window.tcOnlineList() : []).map(function(o){ return o.uid; }); }
  function personAv(name, uid){ return '<span class="m-chat-pav' + (uid && onlineUids().indexOf(uid) >= 0 ? ' is-on' : '') + '">' + esc(chatIni(name)) + '</span>'; }
  function tile(ic){ return '<span class="m-chat-tile">' + icon(ic, 20) + '</span>'; }
  function groupAv(){ return tile('users'); }
  function who(m, myName){ return m.sender === myName ? 'You' : String(m.sender || '').split(' ')[0]; }

  // Phones: the pencil in the hero's cut-out starts a new message, group or (managers) project channel.
  function newMenu(b){
    var items = [{ label: 'New message', icon: 'user', run: function(){ startPick('dm'); } }, { label: 'New group', icon: 'users', run: function(){ startPick('group'); } }];
    if(isMgr()) items.push({ label: 'New project channel', icon: 'building-skyscraper', run: projectDialog });
    if(window.hqMenu) window.hqMenu(b, items); else startPick('dm');
  }
  function paintChatList(){
    var list = document.getElementById('m-tc-list'); if(!list) return;
    var chans = (window.TC_CHANNELS_REF || []).filter(function(c){ return !c.isSettings; });
    var cur = window.tcCurrentChannel || 'general';
    var u = me(), myName = u && u.username;
    var q = (list.__q || '').toLowerCase();
    var mode = list.__mode || '';
    var mine = (window.tcStaffAll ? window.tcStaffAll() : []).filter(function(p){ return u && p.user_id === u.uid; })[0];
    var srch = '<label class="m-chat-search">' + icon('search', 18) + '<input type="search" id="m-tc-search" placeholder="' + (mode ? 'Search people' : 'Search chats and people') + '" aria-label="' + (mode ? 'Search people' : 'Search chats and people') + '" value="' + esc(list.__q || '') + '"></label>';
    // Phones and small tablets: the blue page hero (js/page-hero.js) replaces the profile row; it holds the search,
    // the unread count, and New message in the cut-out. Filled in below, once the unread total is known.
    var heroOn = !mode && window.hqHero && window.hqHero.phone();
    var html = heroOn ? '\u0001HERO\u0001<div class="m-chat-scroll">' : '<div class="m-chat-me"><span class="m-chat-pav is-me is-40 is-on">' + esc(chatIni(myName)) + '</span><div class="m-chat-me-text"><strong>' + esc(myName || '') + '</strong><span>' + esc((mine && mine.title) || ROLE_LABELS[u && u.role] || '') + '</span></div>' +
      (mode ? '' : '<button type="button" class="m-chat-icon-btn" data-new="dm" aria-label="New message" title="New message">' + icon('pen-new', 20) + '</button>') + '</div>' +
      srch + '<div class="m-chat-scroll">';

    if(mode){
      // Picking people: a new direct message, a new group, or more people for the open group.
      var sel = list.__sel || (list.__sel = {});
      var skip = mode === 'add' && window.tcGroupMembers ? window.tcGroupMembers(cur).map(function(m){ return m.uid; }) : [];
      var pool = mode === 'team' ? (window.tcStaffAll ? window.tcStaffAll() : []) : (window.tcStaffForDm ? window.tcStaffForDm() : []);
      var people = pool.filter(function(p){ return skip.indexOf(p.user_id) < 0 && (!q || p.display_name.toLowerCase().indexOf(q) >= 0); });
      var title = mode === 'dm' ? 'New message' : mode === 'group' ? 'New group' : mode === 'team' ? 'Team for ' + esc(((window.tcProject && window.tcProject(cur)) || {}).name || 'the project') : 'Add people to ' + esc(window.tcGroupName ? window.tcGroupName(cur) : 'the group');
      html += '<div class="m-chat-pick-head"><strong>' + title + '</strong><button type="button" class="m-chat-dm-new" id="m-tc-pick-cancel">' + icon('x', 16) + 'Cancel</button></div>';
      if(mode === 'team') html += '<p class="m-chat-pick-help">Team members get a notification for every message in this project. Everyone else can still read and post.</p>';
      if(mode === 'group') html += '<label class="m-chat-gname"><span>Group name</span><input type="text" id="m-tc-gname" maxlength="60" placeholder="e.g. Raleigh crew" value="' + esc(list.__gname || '') + '"></label>';
      html += '<ul class="m-chat-dm-pick">' + (people.length ? people.map(function(p){
        var role = esc(ROLE_LABELS[p.role] || '');
        if(p.title) role = esc(p.title);
        if(mode === 'dm') return '<li><button type="button" class="m-chat-row" data-dm="dm-' + esc(p.user_id) + '">' + personAv(p.display_name, p.user_id) + '<span class="m-chat-li-main"><span class="m-chat-li-top"><strong>' + esc(p.display_name) + '</strong></span><span class="m-chat-li-bot"><span class="m-chat-li-pv">' + role + '</span></span></span></button></li>';
        var on = !!sel[p.user_id];
        return '<li><button type="button" data-pick="' + esc(p.user_id) + '" role="checkbox" aria-checked="' + on + '" class="m-chat-row' + (on ? ' is-picked' : '') + '">' + personAv(p.display_name, p.user_id) + '<span class="m-chat-li-main"><span class="m-chat-li-top"><strong>' + esc(p.display_name) + '</strong></span><span class="m-chat-li-bot"><span class="m-chat-li-pv">' + role + '</span></span></span><span class="m-chat-check">' + (on ? icon('check', 20) : '') + '</span></button></li>';
      }).join('') : '<li class="m-chat-dm-empty">' + (q ? 'No one matches “' + esc(list.__q || '') + '”.' : mode === 'add' ? 'Everyone is already in this group.' : 'No teammates to show.') + '</li>') + '</ul>';
      if(mode !== 'dm'){
        var n = Object.keys(sel).filter(function(k){ return sel[k]; }).length;
        html += '<div class="m-chat-pick-foot"><span id="m-tc-pick-n">' + (n ? n + (mode === 'team' ? ' on the team' : ' selected') : mode === 'team' ? 'No one on the team yet' : 'Pick at least one person') + '</span><button type="button" class="btn-primary" id="m-tc-pick-go"' + (mode === 'team' || (n && (mode === 'add' || (list.__gname || '').trim())) ? '' : ' disabled') + '>' + (mode === 'group' ? 'Create group' : mode === 'team' ? 'Save team' : 'Add') + '</button></div>';
      }
    } else {
      // Channels
      var chRows = '', chUnread = 0;
      // Phones (the list alone on screen), with the list showing: no conversation is open, so the last one counts its unread like the rest.
      var listOnly = heroOn && window.matchMedia('(max-width: 860px)').matches && !(document.getElementById('teamchat') || { classList: { contains: function(){ return true; } } }).classList.contains('m-chat-reading');
      chans.forEach(function(c){
        var m = lastMsg(c.id), isActive = c.id === cur && !listOnly;
        var seen = (window.tcLastSeen || {})[c.id] || 0;
        var unread = isActive ? 0 : ((window.tcMessages || {})[c.id] || []).filter(function(x){ return x.ts > seen && x.sender !== myName && !x.deleted; }).length;
        chUnread += unread;
        if(q && (c.label + ' ' + (m ? m.sender + ' ' + m.text : '')).toLowerCase().indexOf(q) < 0) return;
        chRows += rowHtml('data-ch', c.id, isActive, tile(CH_ICONS[c.id] || 'messages'), c.label, m ? esc(who(m, myName) + ': ' + pv(m)) : 'No messages yet', m && m.ts, unread);
      });
      if(!chRows) chRows = '<li class="m-chat-dm-empty">No channels match.</li>';
      html += sectionHtml('channels', 'Channels', chans.length, chUnread, isCollapsed('channels', cur, q, heroOn), '', chRows);
      // Projects: a channel per big job; archived ones tuck under "Show archived".
      var projects = window.tcProjectList ? window.tcProjectList() : [], pjRows = '', pjUnread = 0, archived = 0;
      var activeP = projects.filter(function(pj){ return pj.status === 'active' || pj.id === cur; });
      archived = projects.length - projects.filter(function(pj){ return pj.status === 'active'; }).length;
      (list.__arch ? projects : activeP).forEach(function(pj){
        if(pj.status === 'active') pjUnread += (pj.id === cur && !listOnly) ? 0 : pj.unread;
        if(q && (pj.name + ' ' + pj.location + ' ' + (pj.last ? pv(pj.last) : '')).toLowerCase().indexOf(q) < 0) return;
        pjRows += rowHtml('data-ch', pj.id, pj.id === cur && !listOnly, tile('building-skyscraper'),
          pj.name + (pj.status === 'archived' ? ' (archived)' : ''), pj.last ? esc(who(pj.last, myName) + ': ' + pv(pj.last)) : esc(pj.location || 'No messages yet'), pj.last && pj.last.ts, pj.status === 'active' ? pj.unread : 0);
      });
      if(!pjRows) pjRows = '<li class="m-chat-dm-empty">' + (q ? 'No projects match.' : isMgr() ? 'Make a channel for a big job: everyone on the team can follow it and post photos.' : 'Channels for big jobs show up here when a manager makes one.') + '</li>';
      if(archived && !q) pjRows += '<li><button type="button" class="m-chat-arch" data-arch>' + (list.__arch ? 'Hide archived' : 'Show archived (' + archived + ')') + '</button></li>';
      // Phones: a section with nothing in it stays out of the list (New project and New group sit under the pencil).
      if(!heroOn || q || projects.length) html += sectionHtml('projects', 'Projects', activeP.filter(function(pj){ return pj.status === 'active'; }).length, pjUnread, isCollapsed('projects', cur, q, heroOn),
        isMgr() ? '<button type="button" class="m-chat-dm-new" data-new="project" aria-label="New project channel" title="New project channel">' + icon('plus', 16) + 'New</button>' : '', pjRows);
      // Groups
      var groups = window.tcGroupList ? window.tcGroupList() : [], grRows = '', grUnread = 0;
      groups.forEach(function(g){
        grUnread += (g.id === cur && !listOnly) ? 0 : g.unread;
        if(q && (g.name + ' ' + (g.last ? g.last.text : '')).toLowerCase().indexOf(q) < 0) return;
        grRows += rowHtml('data-ch', g.id, g.id === cur && !listOnly, groupAv(), g.name, g.last ? esc(who(g.last, myName) + ': ' + pv(g.last)) : g.members.length + ' people', g.last && g.last.ts, g.unread);
      });
      if(!grRows) grRows = '<li class="m-chat-dm-empty">' + (q ? 'No groups match.' : 'Make a group to chat with a few people at once. Only its members can read it.') + '</li>';
      if(!heroOn || q || groups.length) html += sectionHtml('groups', 'Groups', groups.length, grUnread, isCollapsed('groups', cur, q, heroOn), '<button type="button" class="m-chat-dm-new" data-new="group" aria-label="New group" title="New group">' + icon('plus', 16) + 'New</button>', grRows);
      // Direct messages
      var dms = window.tcDmList ? window.tcDmList() : [], dmRows = '', dmUnread = 0;
      dms.forEach(function(d){
        dmUnread += (d.id === cur && !listOnly) ? 0 : d.unread;
        if(q && (d.name + ' ' + (d.last ? d.last.text : '')).toLowerCase().indexOf(q) < 0) return;
        dmRows += rowHtml('data-ch', d.id, d.id === cur && !listOnly, personAv(d.name, d.uid), d.name, d.last ? esc((d.last.sender === myName ? 'You: ' : '') + pv(d.last)) : 'No messages yet', d.last && d.last.ts, d.unread);
      });
      if(!dmRows) dmRows = '<li class="m-chat-dm-empty">' + (q ? 'No conversations match.' : 'Private conversations show up here. Only the two of you can read them.') + '</li>';
      html += sectionHtml('dms', 'Direct messages', dms.length, dmUnread, isCollapsed('dms', cur, q, heroOn), '<button type="button" class="m-chat-dm-new" data-new="dm" aria-label="New message" title="New message">' + icon('plus', 16) + 'New</button>', dmRows);
      if(heroOn){
        var un = chUnread + pjUnread + grUnread + dmUnread;
        var hero = window.hqHero({ icon: 'chat', title: 'Chat', sub: un ? un + ' unread' : 'All caught up', cls: 'pgx-chat-hero' + (list.__pgh ? ' pgx-still' : ''), body: srch })
          .replace(/<button type="button" class="pgh-rb" data-pgh="search"[^>]*>[\s\S]*?<\/button>/, '<button type="button" class="pgh-rb" data-new="menu" aria-label="New chat" title="New chat">' + icon('edit', 20) + '</button>');
        html = html.replace('\u0001HERO\u0001', hero);
        list.__pgh = true;
      }
    }
    html += '</div>';

    if(list.__html !== html){
      var focusId = document.activeElement && document.activeElement.id;
      // js/hq-motion.js: a conversation that moves glides to its new place and a new unread count pops.
      var glide = !q && !mode && window.hqMotion && window.hqMotion.chatBefore ? window.hqMotion.chatBefore(list) : null;
      list.innerHTML = html; list.__html = html;
      if(glide) window.hqMotion.chatAfter(list, glide);
      var sb = document.getElementById('m-tc-search');
      if(sb){ sb.oninput = function(){ list.__q = sb.value; paintChatList(); }; if(focusId === 'm-tc-search'){ sb.focus(); sb.setSelectionRange(sb.value.length, sb.value.length); } }
      var gn = document.getElementById('m-tc-gname');
      if(gn){ gn.oninput = function(){ list.__gname = gn.value; var go = document.getElementById('m-tc-pick-go'), sel = list.__sel || {}; if(go) go.disabled = !(gn.value.trim() && Object.keys(sel).some(function(k){ return sel[k]; })); };
        if(focusId === 'm-tc-gname'){ gn.focus(); gn.setSelectionRange(gn.value.length, gn.value.length); } }
      list.querySelectorAll('button[data-ch], button[data-dm]').forEach(function(b){ b.onclick = function(){
        var id = b.getAttribute('data-ch') || b.getAttribute('data-dm');
        // Close the keyboard first, so the chat doesn't open under it and then jump when it drops.
        var ae = document.activeElement; if(ae && ae.id === 'm-tc-search' && ae.blur) ae.blur();
        if(list.__mode){ list.__mode = ''; list.__q = ''; }
        if(window._tcSetCh) window._tcSetCh(id); document.getElementById('teamchat').classList.add('m-chat-reading'); setTimeout(paintChatList, 50);
        if(/^(dm|gr)-/.test(id)) setTimeout(function(){ var i = document.getElementById('tc-input'); if(i && window.matchMedia('(min-width: 861px)').matches) i.focus(); }, 120);
      }; });
      list.querySelectorAll('.m-chat-sec-toggle').forEach(function(b){ b.onclick = function(){ var sec = b.getAttribute('data-sec'); setCollapsed(sec, b.getAttribute('aria-expanded') === 'true'); paintChatList(); }; });
      list.querySelectorAll('button[data-new]').forEach(function(b){ b.onclick = function(){ var k = b.getAttribute('data-new'); if(k === 'project') projectDialog(); else if(k === 'menu') newMenu(b); else startPick(k); }; });
      var ab = list.querySelector('[data-arch]'); if(ab) ab.onclick = function(){ list.__arch = !list.__arch; paintChatList(); };
      list.querySelectorAll('button[data-pick]').forEach(function(b){ b.onclick = function(){ var sel = list.__sel || (list.__sel = {}), id = b.getAttribute('data-pick'); sel[id] = !sel[id]; paintChatList(); }; });
      var cancel = document.getElementById('m-tc-pick-cancel'); if(cancel) cancel.onclick = function(){ list.__mode = ''; list.__q = ''; paintChatList(); };
      var go = document.getElementById('m-tc-pick-go'); if(go) go.onclick = finishPick;
    }
    paintPaneHead(cur, chans);
  }
  function startPick(mode){
    if(window.hqChatUI){ window.hqChatUI.pick(mode); return; }
    var list = document.getElementById('m-tc-list'); if(!list) return;
    list.__mode = mode; list.__q = ''; list.__sel = {}; list.__gname = '';
    if(mode === 'team' && window.tcProject){ var pj0 = window.tcProject(window.tcCurrentChannel); (pj0 && pj0.members || []).forEach(function(u){ list.__sel[u] = true; }); list.__was = Object.assign({}, list.__sel); }
    document.getElementById('teamchat').classList.remove('m-chat-reading');
    paintChatList(); list.scrollTop = 0;
    var f = document.getElementById(mode === 'group' ? 'm-tc-gname' : 'm-tc-search'); if(f) f.focus();
  }
  async function finishPick(){
    var list = document.getElementById('m-tc-list'), go = document.getElementById('m-tc-pick-go'); if(!list || !go) return;
    var sel = list.__sel || {}, uids = Object.keys(sel).filter(function(k){ return sel[k]; });
    go.disabled = true; go.textContent = list.__mode === 'group' ? 'Creating…' : list.__mode === 'team' ? 'Saving…' : 'Adding…';
    try{
      if(list.__mode === 'team'){
        var was = list.__was || {}, add = uids.filter(function(u){ return !was[u]; }), rem = Object.keys(was).filter(function(u){ return was[u] && !sel[u]; });
        await window.tcProjectTeam(window.tcCurrentChannel, add, rem);
        if(window.pwShowToast) pwShowToast('Team saved', 'green');
      }
      else if(list.__mode === 'group') await window.tcGroupCreate((list.__gname || '').trim(), uids);
      else await window.tcGroupAdd(window.tcCurrentChannel, uids);
      list.__mode = ''; list.__q = '';
      document.getElementById('teamchat').classList.add('m-chat-reading');
      paintChatList();
    }catch(e){
      if(window.pwShowToast) pwShowToast('Couldn’t save: ' + (e.message || e), 'red');
      go.disabled = false; go.textContent = list.__mode === 'group' ? 'Create group' : list.__mode === 'team' ? 'Save team' : 'Add';
    }
  }

  // Make or edit a project channel (managers): a name and the job's address.
  function projectDialog(id){
    var pj = id && window.tcProject ? window.tcProject(id) : null, opener = document.activeElement;
    var d = document.getElementById('m-pj-dlg');
    if(!d){ d = document.createElement('div'); d.id = 'm-pj-dlg'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="m-pj-t"><div class="sa-dialog-head"><h5 id="m-pj-t">' + (pj ? 'Edit project' : 'New project channel') + '</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + icon('x', 22) + '</button></div>' +
      '<form class="sa-dialog-body" novalidate><p class="sa-help">A channel for one big job. The whole team can read it and post updates, photos and videos. Archive it when the job is done.</p>' +
      '<div class="field-row"><label class="field-label" for="m-pj-name">Project name <span class="sa-req">*</span></label><input class="field-input" id="m-pj-name" maxlength="60" placeholder="e.g. Crabtree Valley Mall" value="' + esc(pj ? pj.name : '') + '" required autocomplete="off"></div>' +
      '<div class="field-row"><label class="field-label" for="m-pj-loc">Address or location</label><input class="field-input" id="m-pj-loc" maxlength="200" placeholder="e.g. 4325 Glenwood Ave, Raleigh" value="' + esc(pj ? pj.location : '') + '" autocomplete="off"></div>' +
      '<p class="sa-err" id="m-pj-err" hidden></p><div class="sa-dialog-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary">' + (pj ? 'Save' : 'Create channel') + '</button></div></form></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    d.querySelector('form').onsubmit = async function(e){
      e.preventDefault();
      var nmI = document.getElementById('m-pj-name'), err = document.getElementById('m-pj-err'), btn = d.querySelector('button[type=submit]');
      if(!nmI.value.trim()){ err.textContent = 'Give the project a name.'; err.hidden = false; nmI.focus(); return; }
      btn.disabled = true; btn.textContent = 'Saving…';
      try{
        var nid = await window.tcProjectSave(pj ? id : null, nmI.value.trim(), document.getElementById('m-pj-loc').value.trim(), pj ? pj.status : 'active');
        close();
        if(!pj && window._tcSetCh){ var m0 = collapsedMap(); m0.projects = false; try{ localStorage.setItem(COLLAPSE_KEY, JSON.stringify(m0)); }catch(x){} window._tcSetCh(nid); setTimeout(function(){ startPick('team'); }, 60); return; }
        paintChatList();
      }catch(x){ err.textContent = x.message || String(x); err.hidden = false; btn.disabled = false; btn.textContent = pj ? 'Save' : 'Create channel'; }
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var f = document.getElementById('m-pj-name'); if(f) f.focus(); }, 50);
  }

  // The conversation header: tile or avatar, name, members and who's online, then search, pins and details.
  function kindOf(cur){ return /^gr-/.test(cur) ? 'group' : /^pj-/.test(cur) ? 'project' : /^dm-/.test(cur) ? 'dm' : 'channel'; }
  // The people in a conversation: { uid, name, title }.
  function convPeople(cur){
    var all = window.tcStaffAll ? window.tcStaffAll() : [], k = kindOf(cur), by = {};
    all.forEach(function(p){ by[p.user_id] = p; });
    var uids;
    if(k === 'group') uids = (window.tcGroupMembers ? window.tcGroupMembers(cur) : []).map(function(m){ return m.uid; });
    else if(k === 'dm') uids = [(me() || {}).uid, cur.slice(3)];
    else uids = all.map(function(p){ return p.user_id; });
    return uids.filter(Boolean).map(function(u){ var p = by[u]; return { uid: u, name: p ? p.display_name : (window.tcDmName && k === 'dm' ? window.tcDmName(cur) : 'Former teammate'), title: p ? (p.title || '') : '' }; });
  }
  function paintPaneHead(cur, chans){
    var ic = document.getElementById('m-chat-ch-icon'), nm = document.getElementById('m-chat-ch-name'), sub = document.getElementById('m-chat-ch-sub'), stack = document.getElementById('m-chat-stack');
    if(!nm) return;
    var k = kindOf(cur), myUid = (me() || {}).uid, online = onlineUids();
    var people = convPeople(cur), on = people.filter(function(p){ return online.indexOf(p.uid) >= 0; });
    var others = on.filter(function(p){ return p.uid !== myUid; });
    var live = function(n){ return '<span class="m-chat-dot-sep" aria-hidden="true">·</span><span class="m-chat-live" aria-hidden="true"></span>' + n + ' online'; };
    var name = '', icHtml = '', subHtml = '';
    if(k === 'group'){
      name = window.tcGroupName ? window.tcGroupName(cur) : 'Group'; icHtml = icon('users', 20);
      subHtml = people.length + (people.length === 1 ? ' member' : ' members') + live(on.length);
    } else if(k === 'project'){
      var pj = window.tcProject ? window.tcProject(cur) : null; name = pj ? pj.name : 'Project'; icHtml = icon('building-skyscraper', 20);
      var team = window.tcProjectMembers ? window.tcProjectMembers(cur) : [];
      subHtml = pj ? esc((pj.status === 'archived' ? 'Archived, ' : '') + (pj.location ? pj.location + ', ' : '') + (team.length ? team.length + ' on the team' : 'No team yet')) + live(on.length) : '';
    } else if(k === 'dm'){
      name = window.tcDmName ? window.tcDmName(cur) : ''; icHtml = esc(chatIni(name));
      var them = cur.slice(3), isOn = online.indexOf(them) >= 0, t = people.filter(function(p){ return p.uid === them; })[0];
      subHtml = (isOn ? '<span class="m-chat-live" aria-hidden="true"></span>Online' : 'Offline') + (t && t.title ? '<span class="m-chat-dot-sep" aria-hidden="true">·</span>' + esc(t.title) : '');
    } else {
      var ch = chans.filter(function(c){ return c.id === cur; })[0] || chans[0] || { id: 'general', label: 'General' };
      name = ch.label; icHtml = icon(CH_ICONS[ch.id] || 'messages', 20);
      subHtml = people.length + (people.length === 1 ? ' member' : ' members') + live(on.length);
    }
    if(ic){ ic.className = k === 'dm' ? 'm-chat-pav is-40' + (online.indexOf(cur.slice(3)) >= 0 ? ' is-on' : '') : 'm-chat-tile is-head'; if(ic.__h !== icHtml){ ic.innerHTML = icHtml; ic.__h = icHtml; } }
    if(nm.textContent !== name) nm.textContent = name;
    if(sub && sub.__h !== subHtml){ sub.innerHTML = subHtml; sub.__h = subHtml; }
    if(stack){
      var sh = k === 'dm' ? '' : others.slice(0, 3).map(function(p){ return '<span class="m-chat-pav is-32" title="' + esc(p.name) + '">' + esc(chatIni(p.name)) + '</span>'; }).join('') + (others.length > 3 ? '<span class="m-chat-more">+' + (others.length - 3) + '</span>' : '');
      if(stack.__h !== sh){ stack.innerHTML = sh; stack.__h = sh; stack.setAttribute('aria-label', others.length ? 'Online now: ' + others.map(function(p){ return p.name.split(' ')[0]; }).join(', ') : ''); }
      stack.hidden = !sh;
    }
    var pins = window.tcPinList ? window.tcPinList() : [], pn = document.getElementById('m-chat-pin-n');
    if(pn){ pn.hidden = !pins.length; pn.textContent = pins.length; }
    var root = document.getElementById('m-chat-pins'); if(root && !root.hidden) paintPins();
    if(window.__hhChatHeadFor !== cur){ window.__hhChatHeadFor = cur; closePops(); var f = document.getElementById('m-chat-find'); if(f && !f.hidden) toggleFind(false); }
  }
  function closePops(except){
    ['m-chat-info', 'm-chat-pins'].forEach(function(id){ var el = document.getElementById(id); if(el && id !== except && !el.hidden){ el.hidden = true; var b = document.getElementById(id === 'm-chat-info' ? 'm-chat-info-btn' : 'm-chat-pin-btn'); if(b) b.setAttribute('aria-expanded', 'false'); } });
  }
  function togglePop(id, btnId, paint){
    var el = document.getElementById(id), b = document.getElementById(btnId); if(!el) return;
    var open = el.hidden; closePops(); if(!open) return;
    paint(); el.hidden = false; if(b) b.setAttribute('aria-expanded', 'true');
  }
  function paintPins(){
    var el = document.getElementById('m-chat-pins'); if(!el) return;
    var pins = window.tcPinList ? window.tcPinList() : [], myName = (me() || {}).username;
    el.innerHTML = '<div class="m-chat-pop-head"><strong>Pinned messages</strong><span>' + (pins.length || '') + '</span></div>' + (pins.length ? '<ul>' + pins.map(function(p){
      var m = p.msg, txt = m ? (String(m.text || '').replace(/^> [^\n]*\n/, '') || pv(m)) : 'Older message';
      return '<li><button type="button" data-pin="' + esc(p.id) + '"><span class="m-chat-pav is-28">' + esc(chatIni(m ? m.sender : '?')) + '</span><span class="m-chat-li-main"><span class="m-chat-li-top"><strong>' + esc(m ? (m.sender === myName ? 'You' : m.sender) : 'Message') + '</strong></span><span class="m-chat-pin-txt">' + esc(txt) + '</span><span class="m-chat-pin-by">' + (p.by ? 'Pinned by ' + esc(p.by.split(' ')[0]) : 'Pinned') + '</span></span></button></li>';
    }).join('') + '</ul>' : '<p class="m-chat-pop-empty">Nothing pinned yet. Open a message’s ⋯ menu and choose Pin.</p>');
    el.querySelectorAll('[data-pin]').forEach(function(b){ b.onclick = function(){ closePops(); var root = document.getElementById('teamchat'); if(root) root.classList.add('m-chat-reading'); if(window.tcJumpTo) window.tcJumpTo(b.getAttribute('data-pin')); }; });
  }
  // Details: who's in the conversation (online first), plus the group / project options.
  function paintInfo(){
    var el = document.getElementById('m-chat-info'); if(!el) return;
    var cur = window.tcCurrentChannel || 'general', k = kindOf(cur), online = onlineUids(), myUid = (me() || {}).uid;
    var people = convPeople(cur).sort(function(a, b){ return (online.indexOf(b.uid) >= 0) - (online.indexOf(a.uid) >= 0) || a.name.localeCompare(b.name); });
    var title = document.getElementById('m-chat-ch-name').textContent;
    var acts = '';
    if(k === 'group') acts = '<button type="button" data-g="add">' + icon('user-plus', 18) + 'Add people</button><button type="button" data-g="rename">' + icon('edit', 18) + 'Rename group</button><button type="button" data-g="leave" class="is-danger">' + icon('logout', 18) + 'Leave group</button>';
    var pj = k === 'project' && window.tcProject ? window.tcProject(cur) : null;
    if(pj){
      var onTeam = (pj.members || []).indexOf(myUid) >= 0;
      if(isMgr()) acts = '<button type="button" data-p="team">' + icon('user-plus', 18) + 'Add or remove people</button><button type="button" data-p="edit">' + icon('edit', 18) + 'Edit name and address</button>' +
        (pj.status === 'active' ? '<button type="button" data-p="archive">' + icon('history', 18) + 'Archive (job finished)</button>' : '<button type="button" data-p="reopen">' + icon('refresh', 18) + 'Reopen project</button>');
      else if(onTeam) acts = '<button type="button" data-p="leave" class="is-danger">' + icon('logout', 18) + 'Leave the team (stop notifications)</button>';
      people = (window.tcProjectMembers ? window.tcProjectMembers(cur) : []).map(function(m){ var p = convPeople(cur).filter(function(x){ return x.uid === m.uid; })[0]; return p || { uid: m.uid, name: m.name, title: '' }; });
    }
    var pinN = (window.tcPinList ? window.tcPinList() : []).length;
    acts = '<button type="button" data-pins class="m-chat-pins-item">' + icon('pin', 18) + 'Pinned messages' + (pinN ? ' (' + pinN + ')' : '') + '</button>' + acts;
    var label = k === 'project' ? 'Team' : k === 'dm' ? 'People' : 'Members';
    el.innerHTML = '<div class="m-chat-pop-head"><strong>' + esc(title) + '</strong><span>' + (k === 'dm' ? 'Private' : people.length + ' ' + label.toLowerCase()) + '</span></div>' +
      (acts ? '<div class="m-chat-pop-acts">' + acts + '</div>' : '') +
      (people.length ? '<div class="m-chat-pop-label">' + label + '</div><ul class="m-chat-people">' + people.map(function(p){
        var isOn = online.indexOf(p.uid) >= 0;
        return '<li><span class="m-chat-pav is-28' + (isOn ? ' is-on' : '') + '">' + esc(chatIni(p.name)) + '</span><span class="m-chat-li-main"><strong>' + esc(p.name) + (p.uid === myUid ? ' (you)' : '') + '</strong><span>' + esc(p.title || (isOn ? 'Online' : '')) + '</span></span></li>';
      }).join('') + '</ul>' : (k === 'project' ? '<p class="m-chat-pop-empty">No team yet. Everyone can still read and post.</p>' : ''));
    var pb = el.querySelector('[data-pins]'); if(pb) pb.onclick = function(e){ e.stopPropagation(); closePops(); togglePop('m-chat-pins', 'm-chat-pin-btn', paintPins); };
    el.querySelectorAll('button[data-g]').forEach(function(b){ b.onclick = async function(){
      closePops(); var id = window.tcCurrentChannel, what = b.getAttribute('data-g');
      try{
        if(what === 'add') startPick('add');
        if(what === 'rename'){ var nn = prompt('Rename the group', window.tcGroupName(id)); if(nn && nn.trim()) await window.tcGroupRename(id, nn.trim()); }
        if(what === 'leave' && await hqConfirm('Leave “' + window.tcGroupName(id) + '”? You won’t see its messages any more unless someone adds you back.')) await window.tcGroupLeave(id);
      }catch(e){ if(window.pwShowToast) pwShowToast(e.message || String(e), 'red'); }
    }; });
    el.querySelectorAll('button[data-p]').forEach(function(b){ b.onclick = async function(){
      closePops(); var id = window.tcCurrentChannel, p0 = window.tcProject(id), what = b.getAttribute('data-p');
      if(!p0) return;
      if(what === 'edit') return projectDialog(id);
      if(what === 'team') return startPick('team');
      if(what === 'leave'){ if(!await hqConfirm('Leave the team for “' + p0.name + '”? You can still read and post; you just won’t get a notification for every message.')) return;
        try{ await window.tcProjectTeam(id, [], [(me() || {}).uid]); if(window.pwShowToast) pwShowToast('You left the team', 'green'); }catch(e){ if(window.pwShowToast) pwShowToast(e.message || String(e), 'red'); } return; }
      if(what === 'archive' && !await hqConfirm('Archive “' + p0.name + '”? Everyone can still read it, but no one can post until it’s reopened.')) return;
      try{ await window.tcProjectSave(id, p0.name, p0.location, what === 'archive' ? 'archived' : 'active'); if(window.pwShowToast) pwShowToast(what === 'archive' ? 'Project archived' : 'Project reopened', 'green'); }
      catch(e){ if(window.pwShowToast) pwShowToast(e.message || String(e), 'red'); }
    }; });
  }
  function toggleFind(open){
    var f = document.getElementById('m-chat-find'), b = document.getElementById('m-chat-find-btn'), q = document.getElementById('m-chat-find-q'); if(!f) return;
    f.hidden = !open; if(b) b.setAttribute('aria-expanded', open ? 'true' : 'false');
    if(open){ closePops(); if(q){ q.focus(); q.select(); } }
    else { if(q) q.value = ''; if(window.tcFindClear) window.tcFindClear(); }
  }
  function wireHead(root){
    document.getElementById('m-chat-info-btn').onclick = function(e){ e.stopPropagation(); togglePop('m-chat-info', 'm-chat-info-btn', paintInfo); };
    document.getElementById('m-chat-pin-btn').onclick = function(e){ e.stopPropagation(); togglePop('m-chat-pins', 'm-chat-pin-btn', paintPins); };
    document.getElementById('m-chat-find-btn').onclick = function(){ var f = document.getElementById('m-chat-find'); toggleFind(f.hidden); };
    var q = document.getElementById('m-chat-find-q');
    q.oninput = function(){ if(window.tcFind) window.tcFind(q.value, 0); };
    q.onkeydown = function(e){ if(e.key === 'Enter'){ e.preventDefault(); if(window.tcFind) window.tcFind(q.value, e.shiftKey ? 1 : -1); } if(e.key === 'Escape'){ e.preventDefault(); toggleFind(false); } };
    document.querySelectorAll('#m-chat-find [data-f]').forEach(function(b){ b.onclick = function(){ var d = b.getAttribute('data-f'); if(d === 'x') toggleFind(false); else if(window.tcFind) window.tcFind(q.value, Number(d)); }; });
    document.addEventListener('click', function(e){ if(!e.target.closest('.m-chat-pop') && !e.target.closest('#m-chat-info-btn') && !e.target.closest('#m-chat-pin-btn')) closePops(); });
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape') closePops(); });
  }

  // The chat card fills the window from where it starts down to just above the bottom edge (or the phone's bottom bar),
  // whatever the screen height, zoom or banners above it, so the type box never ends up below the screen.
  function fitChat(){
    var root = document.getElementById('teamchat'), body = root && root.querySelector('.m-chat-body');
    if(!body || !root.classList.contains('active')) return;
    var vh = window.innerHeight, bottom = 16;
    var nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--m-bottom-nav-h')) || 0;
    if(nav) bottom += nav;
    if(document.body.classList.contains('hq-side')) bottom = 10;   // the dock sits in the side strip, so the card runs to the bottom edge
    var top = body.getBoundingClientRect().top + (window.scrollY || 0);   // where the card starts with the page at the top
    root.style.setProperty('--hh-chat-h', Math.max(320, Math.round(vh - top - bottom)) + 'px');
  }
  window.addEventListener('resize', fitChat);
  (function watch(){
    var root = document.getElementById('teamchat'); if(!root){ return setTimeout(watch, 500); }
    new MutationObserver(function(){ requestAnimationFrame(fitChat); }).observe(root, { attributes: true, attributeFilter: ['class'] });
    fitChat();
  })();

  window.hhPaintChatList = function(){ if(window.hqChatUI){ window.hqChatUI.paint(); return; } try{ paintChatList(); }catch(e){} };
  // Crossing 1024 px swaps the phone hero and the desktop profile row at the top of the list.
  if(window.matchMedia){ var heroMq = window.matchMedia('(max-width: 1023px)'), heroRepaint = function(){ window.hhPaintChatList(); };
    if(heroMq.addEventListener) heroMq.addEventListener('change', heroRepaint); else if(heroMq.addListener) heroMq.addListener(heroRepaint); }

  // The top bar names the screen that is showing (each screen's own title row is hidden, see .tool-topbar in
  // css/materialm.css). The name and icon come from the menu (NAV); the dashboard shows the Hero HQ logo instead.
  // What the page name in the top bar says (the React top bar reads it through hqTopbar.crumb()).
  var crumbNow = { hidden: true, id: 'home', label: '', icon: '' }, crumbKey = '';
  function paintCrumb(){
    var crumb = document.getElementById('m-crumb'), bar = document.getElementById('m-topbar'); if(!rc() && (!crumb || !bar)) return;
    var cur = document.querySelector('.screen.active'), id = cur ? cur.id : 'home';
    var home = !cur || id === 'home' || id === 'login';
    var label = '', ic = '';
    NAV.forEach(function(g){ g[1].forEach(function(it){ if(it[1] === id){ label = it[2]; ic = it[3]; } }); });
    if(!label && cur){ var n = cur.querySelector('.tool-topbar-name'); label = n ? n.textContent.trim() : ''; }
    if(rc()){
      var hid = home || !label, key = hid ? '' : id + '|' + label + '|' + ic;
      if(key !== crumbKey){ crumbKey = key; crumbNow = { hidden: hid, id: id, label: label, icon: ic }; emitChrome(); }
      if(crumb) placePageActions(hid || window.innerWidth < 900 ? null : cur);
      var want = hid ? 'Hero HQ \u2014 Window Hero' : label + ' \u2014 Hero HQ';
      if(document.title !== want) document.title = want;
      return;
    }
    bar.classList.toggle('has-crumb', !home && !!label);
    crumb.hidden = home || !label;
    placePageActions(crumb.hidden || window.innerWidth < 900 ? null : cur);   // tablets in landscape have room too
    if(crumb.hidden){ if(document.title !== 'Hero HQ \u2014 Window Hero') document.title = 'Hero HQ \u2014 Window Hero'; return; }
    document.getElementById('m-crumb-title').textContent = label;
    document.getElementById('m-crumb-ic').innerHTML = ic ? icon(ic, 20) : '';
    document.title = label + ' \u2014 Hero HQ';
  }
  // Page buttons (Review requests, Log an upsell, Scan, the quote's actions) sit after the page name in the top bar on
  // wide screens. They are moved, not copied, so their click handlers keep working, and they go back to their own
  // screen's row when you leave it or the window gets narrow (phones keep them on a row under the top bar).
  var PAGE_ACTIONS = '.hq-topbar-action, .hq-scan-top, .hq-calc-actions';
  var actionHome = [];   // [{ el, bar }] currently shown in the top bar
  function placePageActions(screen){
    var box = document.getElementById('m-crumb-actions'); if(!box) return;
    var want = [];
    if(screen){
      var row = screen.querySelector('.tool-topbar');
      if(row) [].forEach.call(row.children, function(el){ if(el.matches(PAGE_ACTIONS)) want.push({ el: el, bar: row }); });
      actionHome.forEach(function(a){ if(a.bar === row && want.every(function(w){ return w.el !== a.el; })) want.push(a); });
    }
    actionHome.forEach(function(a){ if(want.every(function(w){ return w.el !== a.el; }) && a.el.parentNode === box) a.bar.appendChild(a.el); });
    want.forEach(function(w){ if(w.el.parentNode !== box) box.appendChild(w.el); });
    actionHome = want;
    box.hidden = !want.length;
  }
  window.hhPaintCrumb = function(){ try{ paintCrumb(); }catch(e){} };
  window.hhMarkNav = function(){ try{ markNav(); }catch(e){} };

  // The sidebar highlights the screen that is showing, however it was opened.
  function markNav(){
    paintCrumb();
    var side = document.getElementById('hh-desktop-sidebar'); if(!side) return;
    var id = curScreen();
    side.querySelectorAll('button[data-go]').forEach(function(b){
      var on = b.getAttribute('data-go') === id;
      b.classList.toggle('active', on);
      if(on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    paintNav();
  }

  // ---------- command palette (Ctrl+K / Cmd+K, "/" outside a field, or the top bar's search) ----------
  // Go to any screen the person can open, run a common action, or find a colleague. Screens follow the same
  // rule as the sidebar (hubApplyRoleTabs): admins see everything, everyone else sees the screens in their tiles.
  function isMac(){ return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || ''); }
  function h(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function role(){ var u = me(); return String((u && u.role) || document.documentElement.dataset.role || '').toLowerCase(); }
  function canSee(id){
    if(id === 'home') return true;
    var u = me(); if(!u) return false;
    if(id === 'smjobs') return (u.tiles || []).indexOf('smjobs') >= 0;   // pilot page: admins need the access list too (js/smjobs.js)
    if(role() === 'admin') return true;
    return (u.tiles || []).indexOf(id) >= 0;
  }
  var SCREEN_WORDS = {
    home: 'home dashboard overview start', smjobs: 'jobs servicem service minder appointments schedule route customer address', teamchat: 'chat messages channels talk', timeoff: 'vacation pto leave holiday days off',
    myday: 'start end day morning shift truck hours gear field', announcements: 'news notices bell posts', calendar: 'company calendar events holidays meetings weather days who is out off', assets: 'tools equipment inventory check out check in', truckinspect: 'truck vehicle inspection checklist',
    pwlog: 'pressure washer hours log engine start end', profiles: 'employees team directory contacts people staff', leaderboard: 'ranking scores points top', hcmembers: 'hero club members member list plans bronze silver gold renew renewal signups requests gift', galaxy: 'customers lapsed win back due clients map dots',
    heroclub: 'members club membership customers', upsells: 'upsell add-on extra sold commission payroll approve', pricing: 'price quote calculator estimate residential', reports: 'damage injury accident incident report callback expense receipt reimbursement', calc: 'drone calculator 3d building saved quotes commercial quote business building',
    touchup: 'touch up paint calculator', uniforms: 'uniform shirt hoodie jacket clothing order allotment', boards: 'board management tasks to do items monday work list sent', settings: 'settings preferences theme dark light mode notifications push password face id profile job title version update', touchups: 'touch-ups touch up touchup callback callbacks return visit missed redo fix complaint streaks', checks: 'checks check payment collected customer paid money turn in deposit received', forms: 'forms form waiver damage waiver sign signature customer agreement signed', digest: 'weekly summary digest last week report numbers upsells inspections repairs hours overdue tools monday', bids: 'bids bid rfp rfq proposal solicitation public government contract tender scan', admin: 'admin settings staff users roles manage', ontime: 'on time on-time late check in check-in start arrival office geofence gps punctual tardy'
  };
  var SCREEN_LABELS = {};   // every page goes by its menu name (NAV) everywhere: menu, crumb, search and the menu card
  var staffCache = null, staffLoading = null;
  function loadStaff(){
    if(staffCache || staffLoading || !window.HubDB || typeof window.HubDB.staff !== 'function') return staffLoading;
    staffLoading = Promise.resolve().then(function(){ return window.HubDB.staff(); }).then(function(rows){
      staffCache = (rows || []).filter(function(r){ return r && r.display_name && r.active !== false; })
        .sort(function(a, b){ return String(a.display_name).localeCompare(String(b.display_name)); });
    }).catch(function(){ staffCache = []; }).then(function(){ staffLoading = null; if(pal && !pal.hidden) renderPalette(); emitChrome(); });
    return staffLoading;
  }
  function afterNav(fn, wait){ setTimeout(function(){ try{ fn(); }catch(e){} }, wait || 120); }
  // The pages this person can open, by their menu names: [{ id, label, icon, group }]. Read by the React Home's
  // Quick launch card so its shortcuts always match the menu and the role rules.
  window.hqNavPages = function(){
    var out = [];
    NAV.forEach(function(group){ group[1].forEach(function(it){ if(it[1] !== 'home' && canSee(it[1])) out.push({ id: it[1], label: SCREEN_LABELS[it[1]] || it[2], icon: it[3], group: group[0] }); }); });
    return out;
  };
  // What the React desktop sidebar (src/side) reads and does. It owns no rules of its own: pages, role checks, counts,
  // pins and where a row goes are all answered here, so the drawer, the search and that sidebar always agree.
  window.hqNav = {
    pages: function(){ return window.hqNavPages(); },
    work: function(){ return WORK.slice(); },
    pins: function(){ return pinList(); },
    togglePin: function(id){ togglePin(id); paintNav(); },
    canSee: canSee,
    current: function(){ return onReviewView() ? 'timeoff' : curScreen(); },
    // { n, urgent, words }: urgent means someone is waiting on this person.
    count: function(id){
      var n = COUNT_WORDS[id] ? countFor(id) : 0, words = COUNT_WORDS[id] || '', urgent = !!URGENT[id];
      if(!COUNT_WORDS[id] && DESK_WORDS[id] && isMgrRole()){ n = deskCounts[id] || 0; words = DESK_WORDS[id]; urgent = true; }
      return { n: n, urgent: urgent, words: words };
    },
    go: function(id){
      if(id === 'home') goHome();
      else if(typeof window.goTo === 'function'){ window.goTo(id); if(id === 'timeoff' && window.showEmployee) window.showEmployee(); }
    },
    mini: function(){ return document.body.classList.contains('m-mini'); },
    setMini: function(on){ setMini(on); try{ document.dispatchEvent(new CustomEvent('hq:nav')); }catch(e){} },
    search: function(){ openPalette(); },
    newMessage: function(){ window.goTo('teamchat'); afterNav(function(){ startPick('dm'); }, 150); },
    newTask: function(){ window.goTo('boards'); afterNav(function(){ var b = document.querySelector('#hq-boards-root [data-ws-new], #ws-root [data-ws-new]'); if(b) b.click(); else if(window.hqBoards && window.hqBoards.newItem) window.hqBoards.newItem(); }, 400); },
    message: function(uid){
      window.goTo('teamchat');
      afterNav(function(){ if(window._tcSetCh) window._tcSetCh('dm-' + uid); var t = document.getElementById('teamchat'); if(t) t.classList.add('m-chat-reading'); setTimeout(window.hhPaintChatList, 50);
        setTimeout(function(){ var i = document.getElementById('tc-input'); if(i) i.focus(); }, 120); }, 200);
    },
    account: function(anchor){ if(window.hhAccountMenu) window.hhAccountMenu(anchor); },
    isManager: isMgrRole
  };
  // What the React top bar (src/chrome/TopBar.jsx) reads and does. The rules stay here: the page name, the role names,
  // what the menu button does on a laptop (folds the sidebar) or a phone (opens the drawer).
  window.hqTopbar = {
    crumb: function(){ return crumbNow; },
    roleLabel: function(r){ return ROLE_LABELS[r] || ''; },
    initials: initials,
    signedIn: signedIn,
    desktop: desktop,
    isMac: isMac,
    goHome: goHome,
    revealPoint: revealPoint,
    menuOpen: function(){
      if(desktop()) return !document.body.classList.contains('m-mini');
      var side = document.getElementById('hh-desktop-sidebar'); return !!(side && side.classList.contains('is-open'));
    },
    menu: function(){
      if(desktop()){ setMini(!document.body.classList.contains('m-mini')); emitChrome(); return; }
      ensureDesktopShell();
      var side = document.getElementById('hh-desktop-sidebar'); if(side && side.classList.contains('is-open')) closeDrawer(); else openDrawer();
      emitChrome();
    },
    // Opens Home with its Card sizes mode on (the same button as in Home's header, src/home/Home.jsx).
    homeSizes: function(){
      goHome();
      setTimeout(function(){ var b = document.querySelector('#hq-home-root [data-rh-sizes]'); if(b && b.getAttribute('aria-pressed') !== 'true') b.click(); }, 160);
    },
    closeDrawer: function(){ closeDrawer(true); }
  };
  function paletteItems(){
    var items = [];
    NAV.forEach(function(group){ group[1].forEach(function(it){
      if(!canSee(it[1])) return;
      items.push({ group: 'Go to', label: SCREEN_LABELS[it[1]] || it[2], icon: it[3], words: it[2] + ' ' + (SCREEN_WORDS[it[1]] || ''),
        run: function(){ if(it[1] === 'home') goHome(); else window.goTo(it[1]); } });
    }); });
    var mgr = role() === 'admin' || role() === 'manager';
    items.push({ group: 'Go to', label: 'Settings', icon: 'settings', words: SCREEN_WORDS.settings, run: function(){ window.goTo('settings'); } });
    if(canSee('timeoff')) items.push({ group: 'Actions', label: 'Request Time Off', icon: 'calendar-event', words: 'vacation pto leave holiday new request', run: function(){ window.goTo('timeoff'); if(window.showEmployee) window.showEmployee(); afterNav(function(){ if(window.hqOpenTimeoffRequest) window.hqOpenTimeoffRequest(); }, 80); } });
    if(canSee('uniforms')) items.push({ group: 'Actions', label: 'Order uniforms', icon: 'shirt', words: 'uniform shirt hoodie jacket clothing order allotment', run: function(){ window.goTo('uniforms'); } });
    if(canSee('assets')) items.push({ group: 'Actions', label: 'Check out a tool', icon: 'tool', words: 'borrow take equipment asset', run: function(){ window.goTo('assets'); if(typeof window.assetTab === 'function') afterNav(function(){ window.assetTab('check-out'); }); } });
    if(canSee('myday')){
      items.push({ group: 'Actions', label: 'Start My Day', icon: 'sunrise', words: 'morning begin shift truck engine hours mileage check out gear', run: function(){ if(typeof window.foOpenMyDay === 'function') window.foOpenMyDay('start'); } });
      items.push({ group: 'Actions', label: 'End My Day', icon: 'sunset', words: 'evening finish shift engine hours check in gear return', run: function(){ if(typeof window.foOpenMyDay === 'function') window.foOpenMyDay('end'); } });
    }
    if(canSee('pwlog')) items.push({ group: 'Actions', label: 'Log start of day', icon: 'clock-hour-4', words: 'pressure washer hours engine morning pw', run: function(){ window.goTo('pwlog'); if(typeof window.pwTab === 'function') afterNav(function(){ window.pwTab('start'); }); } });
    if(canSee('truckinspect')) items.push({ group: 'Actions', label: 'New inspection', icon: 'truck', words: 'truck vehicle checklist inspect', run: function(){ window.goTo('truckinspect'); } });
    if(mgr && canSee('announcements')) items.push({ group: 'Actions', label: 'Post announcement', icon: 'speakerphone', words: 'new notice news broadcast write', run: function(){ window.goTo('announcements'); afterNav(function(){ if(window.annOpenComposer){ window.annOpenComposer(); return; } var t = document.getElementById('ann-title'); if(t){ t.scrollIntoView({ block: 'center' }); t.focus(); } }, 250); } });
    // Boards: "Add to Dylan's board" for each other active manager (needs the staff list, loaded with the palette).
    if(mgr && canSee('boards') && staffCache){
      var uid = (me() || {}).uid;
      staffCache.filter(function(p){ return p.user_id !== uid && p.active !== false && (p.role === 'admin' || p.role === 'manager'); }).forEach(function(p){
        var first = String(p.display_name || '').trim().split(/\s+/)[0];
        items.push({ group: 'Actions', label: 'Add to ' + first + '\u2019s Board', icon: 'layout-kanban', words: 'board send item task assign ' + p.display_name + ' management',
          run: function(){ window.goTo('boards'); afterNav(function(){ if(window.hqBoards) window.hqBoards.sendTo(p.user_id); }, 150); } });
      });
    }
    var dark = theme() === 'dark';
    items.push({ group: 'Actions', label: dark ? 'Switch to light mode' : 'Switch to dark mode', icon: dark ? 'sun' : 'moon', words: 'theme colour color appearance dark light night', keepFocus: true,
      run: function(){ var b = document.getElementById('m-theme-btn'); window.hhToggleTheme(b && b.offsetParent ? b : null); } });
    // Actions other files add (notifications) read in Title Case like the rest.
    if(typeof window.hhPaletteExtras === 'function') try{ items = items.concat(window.hhPaletteExtras().map(function(x){ if(window.hqTitleCase && x && x.label) x.label = window.hqTitleCase(x.label); return x; })); }catch(e){}
    items.push({ group: 'Actions', label: 'Sign out', icon: 'logout', words: 'log out logout exit leave', run: function(){ if(typeof window.authSignOut === 'function') window.authSignOut(); } });
    if(canSee('profiles') && staffCache){
      staffCache.forEach(function(p){
        items.push({ group: 'People', label: p.display_name, icon: 'user', person: true, sub: ROLE_LABELS[p.role] || '', words: (p.email || '') + ' ' + (p.role || '') + ' ' + (ROLE_LABELS[p.role] || ''),
          run: function(){ window.goTo('profiles'); afterNav(function(){ var s = document.getElementById('emp-profile-search'); if(!s) return; s.value = p.display_name; if(typeof window.empProfileRender === 'function') window.empProfileRender(); else s.dispatchEvent(new Event('input', { bubbles: true })); }, 200); } });
      });
    }
    return items;
  }
  // Every word typed must appear in the label or its keywords; label hits rank first.
  function matchItems(q){
    var terms = q.toLowerCase().split(/\s+/).filter(Boolean), out = [];
    paletteItems().forEach(function(it, i){
      var label = it.label.toLowerCase(), hay = label + ' ' + it.words.toLowerCase() + ' ' + it.group.toLowerCase();
      if(!terms.every(function(t){ return hay.indexOf(t) >= 0; })) return;
      var score = 0;
      if(terms.length){
        var whole = q.toLowerCase().trim();
        if(label.indexOf(whole) === 0) score += 100; else if(label.indexOf(whole) >= 0) score += 60;
        terms.forEach(function(t){ if(label.indexOf(t) >= 0) score += 10; });
      }
      out.push({ it: it, score: score, i: i });
    });
    var people = 0;
    out = out.filter(function(r){ if(!r.it.person) return true; people++; return terms.length ? people <= 20 : people <= 5; });
    var order = { 'Go to': 0, 'Actions': 1, 'People': 2 };
    // Groups keep their order; within a group the best label match comes first.
    out.sort(function(a, b){ return (order[a.it.group] - order[b.it.group]) || (b.score - a.score) || (a.i - b.i); });
    return out.map(function(r){ return r.it; });
  }
  function markLabel(label, q){
    var terms = q.toLowerCase().split(/\s+/).filter(Boolean), low = label.toLowerCase(), hits = [];
    terms.forEach(function(t){ var at = low.indexOf(t); if(at >= 0) hits.push([at, at + t.length]); });
    if(!hits.length) return h(label);
    hits.sort(function(a, b){ return a[0] - b[0]; });
    var html = '', pos = 0;
    hits.forEach(function(r){ if(r[0] < pos) r[0] = pos; if(r[1] <= r[0]) return; html += h(label.slice(pos, r[0])) + '<mark>' + h(label.slice(r[0], r[1])) + '</mark>'; pos = r[1]; });
    return html + h(label.slice(pos));
  }
  var pal = null, palInput = null, palList = null, palResults = [], palActive = 0, palReturn = null, palCloseTimer = null;
  function buildPalette(){
    if(pal) return;
    pal = document.createElement('div'); pal.id = 'm-cmdk'; pal.className = 'm-cmdk'; pal.hidden = true;
    pal.innerHTML = '<div class="m-cmdk-panel" role="dialog" aria-modal="true" aria-label="Search and commands">' +
      '<div class="m-cmdk-head">' + icon('search', 22) +
        '<input type="text" id="m-cmdk-input" class="m-cmdk-input" placeholder="Type a command or search…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="m-cmdk-list" aria-label="Type a command or search">' +
        '<button type="button" class="m-cmdk-esc" aria-label="Close"><span class="m-cmdk-k">esc</span><span class="m-cmdk-t">Cancel</span></button></div>' +
      '<ul class="m-cmdk-list" id="m-cmdk-list" role="listbox" aria-label="Results"></ul>' +
      '<div class="m-cmdk-foot" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> to move</span><span><kbd>↵</kbd> to select</span><span><kbd>esc</kbd> to close</span></div>' +
    '</div>';
    document.body.appendChild(pal);
    palInput = pal.querySelector('#m-cmdk-input'); palList = pal.querySelector('#m-cmdk-list');
    if(window.matchMedia && matchMedia('(max-width: 767px)').matches) palInput.placeholder = 'Search…';   // the long hint cuts off on phones
    palInput.addEventListener('input', function(){ palActive = 0; renderPalette(); });
    pal.addEventListener('pointerdown', function(e){ if(e.target === pal){ e.preventDefault(); closePalette(); } });   // tap or click outside the panel
    pal.querySelector('.m-cmdk-esc').onclick = function(){ closePalette(); };
    palList.addEventListener('mousemove', function(e){ var o = e.target.closest('[role="option"]'); if(o){ var i = +o.getAttribute('data-i'); if(i !== palActive) setActive(i, false); } });
    palList.addEventListener('mousedown', function(e){ if(e.target.closest('[role="option"]')) e.preventDefault(); }); // keep focus in the input
    palList.addEventListener('click', function(e){ var o = e.target.closest('[role="option"]'); if(o) runItem(+o.getAttribute('data-i')); });
    pal.addEventListener('keydown', function(e){
      var n = palResults.length;
      if(e.key === 'ArrowDown'){ e.preventDefault(); if(n) setActive((palActive + 1) % n, true); }
      else if(e.key === 'ArrowUp'){ e.preventDefault(); if(n) setActive((palActive - 1 + n) % n, true); }
      else if(e.key === 'Home' && e.ctrlKey){ e.preventDefault(); if(n) setActive(0, true); }
      else if(e.key === 'End' && e.ctrlKey){ e.preventDefault(); if(n) setActive(n - 1, true); }
      else if(e.key === 'Enter'){ e.preventDefault(); if(n) runItem(palActive); }
      else if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); closePalette(); }
      else if(e.key === 'Tab'){
        // Focus stays inside: the input and the close button.
        e.preventDefault();
        var esc = pal.querySelector('.m-cmdk-esc');
        (document.activeElement === palInput ? esc : palInput).focus();
      }
    });
  }
  function renderPalette(){
    if(!pal) return;
    var q = palInput.value.trim();
    palResults = matchItems(q);
    if(palActive >= palResults.length) palActive = 0;
    var html = '', group = '';
    palResults.forEach(function(it, i){
      if(it.group !== group){ group = it.group; html += '<li class="m-cmdk-group" role="presentation">' + h(group) + '</li>'; }
      var lead = it.person ? '<span class="m-cmdk-av" aria-hidden="true">' + h(initials(it.label)) + '</span>' : '<span class="m-cmdk-ic" aria-hidden="true">' + icon(it.icon, 20) + '</span>';
      html += '<li role="option" id="m-cmdk-opt-' + i + '" data-i="' + i + '" aria-selected="' + (i === palActive) + '" class="m-cmdk-opt' + (i === palActive ? ' is-active' : '') + '">' + lead +
        '<span class="m-cmdk-label">' + markLabel(it.label, q) + (it.sub ? ' <small>' + h(it.sub) + '</small>' : '') + '</span>' +
        '<span class="m-cmdk-enter" aria-hidden="true">↵</span></li>';
    });
    if(!palResults.length) html = '<li class="m-cmdk-empty" role="presentation">No results for “' + h(q) + '”</li>';
    if(staffLoading && canSee('profiles')) html += '<li class="m-cmdk-loading" role="presentation">Loading people…</li>';
    palList.innerHTML = html;
    if(palResults.length) palInput.setAttribute('aria-activedescendant', 'm-cmdk-opt-' + palActive); else palInput.removeAttribute('aria-activedescendant');
  }
  function setActive(i, scroll){
    var prev = palList.querySelector('.is-active'); if(prev){ prev.classList.remove('is-active'); prev.setAttribute('aria-selected', 'false'); }
    palActive = i;
    var cur = document.getElementById('m-cmdk-opt-' + i);
    if(cur){ cur.classList.add('is-active'); cur.setAttribute('aria-selected', 'true'); if(scroll) cur.scrollIntoView({ block: 'nearest' }); }
    palInput.setAttribute('aria-activedescendant', 'm-cmdk-opt-' + i);
  }
  function runItem(i){
    var it = palResults[i]; if(!it) return;
    closePalette(!it.keepFocus);
    closeMenu(); closeDrawer(true);
    // Run after the palette starts closing so a theme wipe or a screen change isn't hidden behind it.
    setTimeout(function(){ try{ it.run(); }catch(e){ if(window.console) console.error(e); } }, it.keepFocus ? 0 : 10);
  }
  function openPalette(){
    if(!signedIn()) return;
    if(rc()){ if(window.hqChrome && window.hqChrome.palette) window.hqChrome.palette.open(); return; }
    buildPalette();
    clearTimeout(palCloseTimer);
    if(!pal.hidden && !pal.classList.contains('is-closing')){ palInput.focus(); palInput.select(); return; }
    if(pal.hidden) palReturn = document.activeElement;
    closeMenu(); closeDrawer(true);
    pal.classList.remove('is-closing');
    pal.hidden = false;
    palInput.value = ''; palActive = 0;
    loadStaff();
    renderPalette();
    document.body.classList.add('m-cmdk-open');
    palInput.focus();
    ['m-search-btn', 'm-search-pill'].forEach(function(id){ var b = document.getElementById(id); if(b) b.setAttribute('aria-expanded', 'true'); });
  }
  function closePalette(restoreFocus){
    if(rc()){ if(window.hqChrome && window.hqChrome.palette) window.hqChrome.palette.close(restoreFocus); return; }
    if(!pal || pal.hidden) return;
    var reduce = false; try{ reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){}
    pal.classList.add('is-closing');
    document.body.classList.remove('m-cmdk-open');
    ['m-search-btn', 'm-search-pill'].forEach(function(id){ var b = document.getElementById(id); if(b) b.setAttribute('aria-expanded', 'false'); });
    palCloseTimer = setTimeout(function(){ pal.hidden = true; pal.classList.remove('is-closing'); }, reduce ? 0 : 140);
    var back = palReturn; palReturn = null;
    if(restoreFocus !== false && back && back.focus && document.contains(back) && back !== document.body) try{ back.focus({ preventScroll: true }); }catch(e){}
    else if(restoreFocus !== false && document.activeElement && pal.contains(document.activeElement)) document.activeElement.blur();
  }
  window.hhOpenPalette = openPalette;
  function palOpen(){
    if(rc()) return !!(window.hqChrome && window.hqChrome.palette && window.hqChrome.palette.isOpen());
    return !!(pal && !pal.hidden && !pal.classList.contains('is-closing'));
  }
  // What the React search (src/chrome/Palette.jsx) reads: the same items, matching, ranking and people as this one.
  window.hqPalette = {
    match: function(q){ return matchItems(String(q || '').trim()); },
    loadStaff: function(){ return loadStaff(); },
    loading: function(){ return !!staffLoading && canSee('profiles'); },
    initials: initials,
    // Before an item runs: the account menu and the drawer close, as they do for the old search.
    beforeRun: function(){ closeMenu(); closeDrawer(true); },
    isMac: isMac
  };
  function typingIn(el){
    if(!el || el === document.body) return false;
    var tag = (el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
  }
  document.addEventListener('keydown', function(e){
    if(e.defaultPrevented && !palOpen()) return;
    var k = (e.key || '').toLowerCase();
    if(k === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey){
      if(!signedIn()) return;
      e.preventDefault();
      if(palOpen()) closePalette(); else openPalette();
    } else if(e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && signedIn() && !typingIn(e.target) && !palOpen()){
      e.preventDefault(); openPalette();
    }
  });

  // ---------- wiring ----------
  function tick(){ ensureDesktopShell(); buildTopbar(); buildBreadcrumbs(); markNav(); if(me()) buildChatList(); }
  window.hhLayoutTick = function(){ try{ tick(); }catch(e){} };
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(tick, 300); setTimeout(tick, 1500); };
  document.addEventListener('DOMContentLoaded', function(){ applyTheme(theme()); tick(); setTimeout(tick, 600); });
  if(document.readyState !== 'loading') setTimeout(tick, 600);
  // If the hub opened before this file loaded, build the shell right away instead of waiting.
  if(signedIn()) tick();
  setInterval(function(){ if(me()){ paintTopbar(); paintChatList(); buildBreadcrumbs(); markNav(); } }, 1000);
  window.addEventListener('resize', function(){ ensureDesktopShell(); buildTopbar(); });
  // After sign-out the shell goes away with the session.
  setInterval(function(){ if(!signedIn()){ ensureDesktopShell(); buildTopbar(); if(pal && !pal.hidden) closePalette(false); staffCache = null; } }, 1000);
  setInterval(function(){
    if(typeof window.goTo === 'function' && !window.goTo.__ml){ var priorGo = window.goTo; window.goTo = function(){ var r = priorGo.apply(this, arguments); setTimeout(tick, 80); return r; }; for(var k in priorGo) if(priorGo.hasOwnProperty(k)) window.goTo[k] = priorGo[k]; window.goTo.__ml = true; }
  }, 500);
})();
