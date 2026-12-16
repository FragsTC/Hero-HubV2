// Hero HQ customizable dashboard, like iPhone widgets. Each dashboard section is a widget in a two-column grid.
// "Edit dashboard" (or a long press on a phone) wiggles the widgets: remove (−), move (drag, or ↑/↓), Small/Wide,
// "+ Add widget", "Reset". Layouts are saved per person (hub_user_prefs.data.dash, cached in localStorage so the page
// doesn't jump). Someone who never customized gets their role's default, which an admin sets with
// "Save as Default for…" (hub_content 'dash.default.<role>'), falling back to the built-in defaults below.
(function(){
  'use strict';
  // id: [name, description, selector, sizes allowed ('w' wide, 's' small), who can have it]
  var W = {
    prio:     ['High priority', 'Urgent and High items from your Boards', '#hq-prio-card', 'ml', 'mgr'],
    myday:    ['My Day', 'Start or end your day in one tap', '#fo-myday-card', 'sml', 'all'],
    shortcuts:['Shortcuts', 'Quick buttons for Chat, Time Off, Tools and more', '.hh75-action-cards', 'ml', 'all'],
    overview: ['Activity', 'This week’s activity and the live feed', '#m-widgets', 'l', 'all'],
    summary:  ['At a glance', 'Announcements, tools out and time off counts', '.ed-grid', 'ml', 'all'],
    action:   ['Action required', 'Things waiting on you', '.hh-v35-alerts-row > .ed-panel:nth-child(1)', 'sml', 'all'],
    maint:    ['Maintenance alerts', 'Tools due for service', '.hh-v35-alerts-row > .ed-panel:nth-child(2)', 'sml', 'all'],
    manager:  ['Manager overview', 'Time off, announcements and team status', '#hh-manager-overview', 'ml', 'mgr'],
    shoutouts:['Shout outs', 'Recognize teammates and see the latest shout outs', '#hq-shoutouts', 'sml', 'all'],
    weather:  ['Weather', 'Now, the next 8 hours and the next 4 days', '#ops-weather-card', 'ml', 'all'],
    mytools:  ['My tools', 'Tools checked out to you', '.hh-v23-secondary-grid > .hh-v23-panel:nth-of-type(1)', 'sml', 'all'],
    herofeed: ['Hero feed', 'Company activity', '.hh-v23-secondary-grid > .hh-v23-panel:nth-of-type(2)', 'sml', 'all'],
    quotes:   ['Recent quotes', 'Latest residential and commercial quotes', '#hq-quotes-card', 'ml', 'mgr'],
    calendar: ['Company Calendar', 'Events, weather calls and who’s out this month', '#hq-cal-card', 'ml', 'all'],
    upsellq:  ['Upsells to approve', 'Upsells your team logged that need a yes or no', '#hq-upsell-card', 'sml', 'mgr'],
    today:    ['Today', 'Truck inspections this week, trucks out, who’s off and tools to fix (your gear for field staff)', '#hq-today-card', 'sml', 'all'],
    team:     ['Team today', 'Who’s working, who’s off and who hasn’t started', '#hq-team-card', 'ml', 'mgr'],
    certs:    ['Certifications', 'Certifications expiring soon', '#hh-v23-cert-alerts', 'sml', 'admin']
  };
  // Built-in starting layouts: the essentials only. Everything else is one tap away in "+ Add widget".
  var DEFAULTS = {
    field:   { _v:2, order:['myday','shoutouts','today','calendar','mytools','weather','shortcuts','overview','herofeed','summary','action','maint'], hidden:['overview','herofeed','summary','action','maint'], size:{ myday:'m', shoutouts:'m', today:'l', mytools:'m', weather:'m', calendar:'l' } },
    manager: { _v:2, order:['prio','myday','shoutouts','upsellq','today','team','calendar','manager','quotes','overview','weather','mytools','shortcuts','summary','action','maint','herofeed'], hidden:['mytools','shortcuts','summary','action','maint','herofeed'], size:{ myday:'m', shoutouts:'m', upsellq:'m', today:'m', team:'l', calendar:'l', weather:'l' } },
    admin:   { _v:2, order:['prio','myday','shoutouts','upsellq','today','team','calendar','manager','quotes','overview','weather','mytools','shortcuts','summary','action','maint','herofeed','certs'], hidden:['mytools','shortcuts','summary','action','maint','herofeed','certs'], size:{ myday:'m', shoutouts:'m', upsellq:'m', today:'m', team:'l', calendar:'l', weather:'l' } }
  };
  var grid = null, layout = null, editing = false, saveT = 0, roleDefaults = {};
  function $(s, r){ return (r || document).querySelector(s); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 18) : ''; }
  function help(t){ return typeof window.hqHelp === 'function' ? window.hqHelp(t) : ''; }
  function me(){ return window.authUser || {}; }
  function role(){ var r = String(me().role || '').toLowerCase(); if(!r){ try{ r = localStorage.getItem('hq-dash-role') || ''; }catch(e){} } else { try{ localStorage.setItem('hq-dash-role', r); }catch(e){} } return r === 'admin' || r === 'manager' ? r : 'field'; }
  function allowed(id){ var w = W[id][4], r = role(); return w === 'all' || (w === 'mgr' && r !== 'field') || (w === 'admin' && r === 'admin'); }
  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  function clean(l){
    l = l && typeof l === 'object' ? l : {};
    var order = (Array.isArray(l.order) ? l.order : []).filter(function(id, i, a){ return W[id] && a.indexOf(id) === i; });
    var hidden = (Array.isArray(l.hidden) ? l.hidden : []).filter(function(id){ return W[id]; });
    var size = {}; Object.keys(l.size || {}).forEach(function(id){ var v = { s: 'm', w: 'l' }[l.size[id]] && !l._v ? { s: 'm', w: 'l' }[l.size[id]] : l.size[id]; if(W[id] && W[id][3].indexOf(v) >= 0) size[id] = v; });
    // Layouts saved before the Today widget existed: put it beside a Medium "Upsells to approve" (filling the gap
    // that card used to leave), else after Start / End Day.
    if(order.length && order.indexOf('today') < 0){
      var up = order.indexOf('upsellq'), at;
      if(up >= 0 && hidden.indexOf('upsellq') < 0 && size.upsellq === 'm'){ at = up + 1; size.today = 'm'; }
      else { at = Math.max(0, order.indexOf('shoutouts'), order.indexOf('myday')) + 1; size.today = 'l'; }
      order.splice(Math.min(at, order.length), 0, 'today');
    }
    // Layouts saved before the Team today card existed: right after Today, Large.
    if(order.length && order.indexOf('team') < 0){ var td = order.indexOf('today'); order.splice(td >= 0 ? td + 1 : order.length, 0, 'team'); if(!size.team) size.team = 'l'; }
    // Layouts saved before the High priority card existed: put it first.
    if(order.length && order.indexOf('prio') < 0) order.unshift('prio');
    Object.keys(W).forEach(function(id){ if(order.indexOf(id) < 0){ order.push(id); } });
    return { _v: 2, order: order, hidden: hidden, size: size };
  }
  function defaultFor(r){ return clean(roleDefaults[r] || DEFAULTS[r] || DEFAULTS.field); }
  function cacheKey(){ return 'hq-dash-' + (me().uid || 'anon'); }

  // The Team today card (filled by js/today.js) has no markup in index.html: it's made here, before the widgets are wrapped.
  function teamCard(dash){
    if(document.getElementById('hq-team-card')) return;
    var c = document.createElement('section'); c.id = 'hq-team-card'; c.className = 'hq-today-card hq-team-card'; c.hidden = true; c.setAttribute('aria-labelledby', 'hq-team-title');
    c.innerHTML = '<div class="hq-today-head"><div class="hq-tm-title"><span class="hq-tm-ic" aria-hidden="true">' + ic('users', 20) + '</span><h3 id="hq-team-title">Team today</h3></div><p id="hq-team-sub" class="hq-tm-count"></p></div>'
      + '<div id="hq-team-body" class="hq-tm-wrap" aria-busy="true"><div class="hq-td-loading"><span></span><span></span></div></div>';
    var today = document.getElementById('hq-today-card');
    if(today && today.parentNode) today.parentNode.insertBefore(c, today.nextSibling); else dash.appendChild(c);
  }
  // Wrap every widget once: <div class="hq-w" data-w="id"> ... </div> inside one grid after the welcome card.
  function build(){
    var dash = document.getElementById('employee-dashboard'); if(!dash) return false;
    if(grid) return true;
    teamCard(dash);
    if(!document.getElementById('m-widgets')){ var mw = document.createElement('section'); mw.id = 'm-widgets'; mw.className = 'm-widgets'; mw.setAttribute('aria-label', 'Team overview'); var sc = $('.hh75-action-cards', dash); if(sc) sc.parentNode.insertBefore(mw, sc.nextSibling); }
    grid = document.createElement('div'); grid.className = 'hq-dash'; grid.id = 'hq-dash';
    var bar = document.createElement('div'); bar.className = 'hq-dash-bar'; bar.id = 'hq-dash-bar';
    var welcome = $('.m-welcome', dash), oos = document.getElementById('fo-oos-banner');
    var after = oos || welcome;
    // Find every widget first: moving one changes nth-child positions for its siblings.
    var found = {}; Object.keys(W).forEach(function(id){ found[id] = $(W[id][2], dash); });
    Object.keys(W).forEach(function(id){
      var el = found[id]; if(!el) return;
      var w = document.createElement('div'); w.className = 'hq-w'; w.setAttribute('data-w', id);
      w.appendChild(el); grid.appendChild(w);
    });
    if(after && after.parentNode === dash){ dash.insertBefore(bar, after.nextSibling); dash.insertBefore(grid, bar.nextSibling); }
    else { dash.appendChild(bar); dash.appendChild(grid); }
    // Remove the now-empty old row containers.
    dash.querySelectorAll('.hh-v35-alerts-row, .hh-v23-secondary-grid').forEach(function(c){ if(!c.children.length) c.remove(); });
    paintBar();
    return true;
  }
  function apply(){
    if(!build() || !layout) return;
    layout.order.forEach(function(id){ var w = $('.hq-w[data-w="' + id + '"]', grid); if(w) grid.appendChild(w); });
    grid.querySelectorAll('.hq-w').forEach(function(w){
      var id = w.getAttribute('data-w'), ok = allowed(id), off = layout.hidden.indexOf(id) >= 0;
      w.classList.toggle('is-off', off || !ok);
      var sz = sizeOf(id); w.classList.remove('is-small', 'sz-s', 'sz-m', 'sz-l'); w.classList.add('sz-' + sz);
      w.hidden = !ok;
      controls(w, id);
    });
    fillRows(); setTimeout(fillRows, 1500);
  }
  // A row left part-empty (say a Medium card next to a Large one) would leave a hole. Stretch the row's last card to
  // the edge instead. Only the visible layout changes; the saved size stays as the person chose it.
  function fillRows(){
    if(!grid) return;
    var span = { s: 2, m: 3, l: 6 };
    var ws = [].filter.call(grid.querySelectorAll('.hq-w'), function(w){ w.style.gridColumn = ''; return !w.hidden && getComputedStyle(w).display !== 'none'; });
    if(editing || window.innerWidth <= 700) return;
    // Mirror the grid's dense packing: each card goes in the first row with room. Then give each row's last card
    // whatever room is left in that row.
    var rows = [];
    ws.forEach(function(w){
      var m = w.className.match(/\bsz-([sml])\b/), n = span[m ? m[1] : 'l'], r = null;
      for(var i = 0; i < rows.length; i++){ if(6 - rows[i].used >= n){ r = rows[i]; break; } }
      if(!r){ r = { used: 0 }; rows.push(r); }
      r.used += n; r.last = w; r.lastN = n;
    });
    rows.forEach(function(r){ if(r.used < 6) r.last.style.gridColumn = 'span ' + (r.lastN + 6 - r.used); });
  }
  var fillT = 0; window.addEventListener('resize', function(){ clearTimeout(fillT); fillT = setTimeout(fillRows, 150); });
  function sizeOf(id){ var ok = W[id][3], v = layout && layout.size[id]; if(v && ok.indexOf(v) >= 0) return v; return ok.indexOf('l') >= 0 ? 'l' : ok.charAt(ok.length - 1); }
  var SZN = { s: 'Small', m: 'Medium', l: 'Large' };
  function controls(w, id){
    var c = $(':scope > .hq-w-ctl', w);
    if(!editing){ if(c) c.remove(); return; }
    if(!c){ c = document.createElement('div'); c.className = 'hq-w-ctl'; w.insertBefore(c, w.firstChild); }
    var cur = sizeOf(id), canSize = W[id][3].length > 1;
    c.innerHTML = '<button type="button" class="hq-w-grip" aria-label="Drag to move ' + esc(W[id][0]) + '" title="Drag to move">\u2807</button><span class="hq-w-name">' + esc(W[id][0]) + '</span>'
      + '<button type="button" data-a="up" aria-label="Move ' + esc(W[id][0]) + ' up">↑</button>'
      + '<button type="button" data-a="down" aria-label="Move ' + esc(W[id][0]) + ' down">↓</button>'
      + (canSize ? '<span class="hq-w-sizes" role="group" aria-label="Size">' + W[id][3].split('').map(function(z){ return '<button type="button" data-a="size-' + z + '" aria-pressed="' + (z === cur) + '" class="' + (z === cur ? 'on' : '') + '" title="' + SZN[z] + '">' + z.toUpperCase() + '</button>'; }).join('') + '</span>' : '')
      + '<button type="button" data-a="hide" class="is-remove" aria-label="Remove ' + esc(W[id][0]) + '">−</button>';
    c.onclick = function(e){ var b = e.target.closest('button'); if(!b) return; e.stopPropagation(); act(id, b.getAttribute('data-a')); };
  }
  function visibleOrder(){ return layout.order.filter(function(id){ return allowed(id) && layout.hidden.indexOf(id) < 0 && $('.hq-w[data-w="' + id + '"]', grid); }); }
  function act(id, a){
    if(a === 'hide'){ layout.hidden.push(id); }
    else if(a.indexOf('size-') === 0){ layout.size[id] = a.slice(5); }
    else if(a === 'up' || a === 'down'){
      var vis = visibleOrder(), i = vis.indexOf(id), j = a === 'up' ? i - 1 : i + 1; if(i < 0 || j < 0 || j >= vis.length) return;
      var other = vis[j], oi = layout.order.indexOf(other), ii = layout.order.indexOf(id);
      layout.order[ii] = other; layout.order[oi] = id;
    }
    apply(); paintBar(); save();
    var w = $('.hq-w[data-w="' + id + '"]', grid); if(w && a !== 'hide') w.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  // Drag to reorder (mouse: grab anywhere on the widget; touch/pen: grab the ⠿ handle). The widgets shift live as
  // you move; the page scrolls when you get near the top or bottom edge.
  var drag = null;
  function onDown(e){
    if(!editing || !grid) return;
    var w = e.target.closest && e.target.closest('.hq-dash .hq-w'); if(!w) return;
    var onHandle = !!e.target.closest('.hq-w-grip');
    if(e.target.closest('.hq-w-ctl button') && !onHandle) return;
    if(e.pointerType !== 'mouse' && !onHandle) return;
    if(e.button !== undefined && e.button !== 0) return;
    drag = { w: w, id: w.getAttribute('data-w'), x: e.clientX, y: e.clientY, on: false, pid: e.pointerId };
    if(onHandle) e.preventDefault();
  }
  function startDrag(e){
    drag.on = true; drag.w.classList.add('is-drag'); document.body.classList.add('hq-dragging');
    var r = drag.w.getBoundingClientRect(); drag.dx = e.clientX - r.left; drag.dy = e.clientY - r.top;
    var g = document.createElement('div'); g.className = 'hq-drag-ghost'; g.textContent = W[drag.id][0]; document.body.appendChild(g); drag.ghost = g;
    try{ drag.w.setPointerCapture && drag.w.setPointerCapture(drag.pid); }catch(x){}
  }
  function onMove(e){
    if(!drag) return;
    if(!drag.on){ if(Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return; startDrag(e); }
    e.preventDefault();
    drag.ghost.style.transform = 'translate(' + (e.clientX + 14) + 'px,' + (e.clientY + 14) + 'px)';
    drag.lastY = e.clientY;
    var el = document.elementFromPoint(e.clientX, e.clientY), t = el && el.closest && el.closest('.hq-dash .hq-w');
    if(t && t !== drag.w && !t.classList.contains('is-off')){
      var r = t.getBoundingClientRect(), after = (e.clientY > r.top + r.height / 2) || (r.height < 140 && e.clientX > r.left + r.width / 2 && Math.abs(e.clientY - (r.top + r.height / 2)) < r.height / 2);
      var ref = after ? t.nextSibling : t;
      if(ref !== drag.w && drag.w.nextSibling !== ref) grid.insertBefore(drag.w, ref);
    }
    autoScroll();
  }
  var scrollRaf = 0;
  function autoScroll(){
    cancelAnimationFrame(scrollRaf);
    if(!drag || !drag.on) return;
    var y = drag.lastY, h = window.innerHeight, edge = 80, v = y < edge ? -(edge - y) / 4 : y > h - edge ? (y - (h - edge)) / 4 : 0;
    if(!v) return;
    var sc = document.scrollingElement || document.documentElement, home = document.getElementById('home');
    if(home && home.scrollHeight > home.clientHeight && getComputedStyle(home).overflowY !== 'visible') home.scrollTop += v; else sc.scrollTop += v;
    scrollRaf = requestAnimationFrame(autoScroll);
  }
  function onUp(){
    if(!drag) return;
    var d = drag; drag = null; cancelAnimationFrame(scrollRaf);
    if(!d.on) return;
    d.w.classList.remove('is-drag'); document.body.classList.remove('hq-dragging'); if(d.ghost) d.ghost.remove();
    // New order: what's on screen now, with hidden widgets kept where they were.
    var shown = [].map.call(grid.querySelectorAll('.hq-w'), function(w){ return w.getAttribute('data-w'); });
    layout.order = shown.concat(layout.order.filter(function(id){ return shown.indexOf(id) < 0; }));
    apply(); save();
  }
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove, { passive: false });
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onUp);
  // Phones: long press on a widget starts editing.
  var lpT = 0, lpXY = null;
  document.addEventListener('pointerdown', function(e){
    if(editing || e.pointerType !== 'touch') return; var w = e.target.closest && e.target.closest('.hq-dash .hq-w'); if(!w) return;
    lpXY = [e.clientX, e.clientY]; clearTimeout(lpT); lpT = setTimeout(function(){ setEditing(true); if(navigator.vibrate) try{ navigator.vibrate(20); }catch(x){} }, 650);
  }, { passive: true });
  document.addEventListener('pointermove', function(e){ if(lpXY && Math.hypot(e.clientX - lpXY[0], e.clientY - lpXY[1]) > 10){ clearTimeout(lpT); lpXY = null; } }, { passive: true });
  document.addEventListener('pointerup', function(){ clearTimeout(lpT); lpXY = null; }, { passive: true });
  document.addEventListener('pointercancel', function(){ clearTimeout(lpT); lpXY = null; }, { passive: true });

  function paintBar(){
    var bar = document.getElementById('hq-dash-bar'); if(!bar) return;
    // Not editing: nothing on the page (Edit dashboard lives in the account menu; a long press on a widget works on phones).
    if(!editing){ bar.innerHTML = ''; return; }
    var off = layout ? layout.order.filter(function(id){ return allowed(id) && layout.hidden.indexOf(id) >= 0 && $('.hq-w[data-w="' + id + '"]', grid); }) : [];
    bar.innerHTML = '<div class="hq-dash-edit-tools"><button type="button" class="btn-secondary" onclick="hhDashAdd()" ' + (off.length ? '' : 'disabled') + '>+ Add Widget' + (off.length ? ' (' + off.length + ')' : '') + '</button>'
      + (window.hqDashDesk && window.hqDashDesk.openTiles ? '<button type="button" class="btn-secondary" onclick="hqDashDesk.openTiles()">At a glance tiles</button>' : '')
      + '<button type="button" class="btn-secondary" onclick="hhDashReset()">Reset</button>'
      + (role() === 'admin' ? '<span class="hq-dash-def"><button type="button" class="btn-secondary" onclick="hhDashSaveDefault()">Save as Default for…</button>' + help('Sets the layout everyone in a role starts with. People who already arranged their own dashboard keep theirs.') + '</span>' : '')
      + '<button type="button" class="btn-primary" onclick="hhDashEdit(false)">Done</button></div>'
      + '<div class="hq-dash-key" aria-label="Strip colours"><span><i style="background:linear-gradient(90deg,#0A4F86,#0074BA,#3B9BD6)"></i>Your work today</span><span><i style="background:linear-gradient(90deg,#F5B400,#FFD25A,#F59E0B)"></i>People &amp; recognition</span><span><i style="background:linear-gradient(90deg,#0FB9A0,#47D7BC,#5EEAD4)"></i>Team &amp; info</span><span><i style="background:linear-gradient(90deg,#F43F5E,#FB7185,#F97316)"></i>Needs attention</span>' + (role() !== 'field' ? '<span><i style="background:linear-gradient(90deg,#6D28D9,#8B5CF6,#A78BFA)"></i>Managers</span>' : '') + '</div>'
      + '<p class="hq-dash-hint">' + (window.matchMedia && matchMedia('(pointer: coarse)').matches ? 'Hold \u2807 and drag to move a widget, or use \u2191 \u2193.' : 'Drag a widget to move it (or use \u2191 \u2193).') + ' Tap \u2212 to remove.</p>';
  }
  function setEditing(on){
    var wasEditing = editing;
    editing = !!on; if(!grid) return;
    if(wasEditing && !editing && layout) save();   // Done: save again so closing the app right away can't lose a change
    grid.classList.toggle('is-editing', editing);
    document.body.classList.toggle('hq-dash-editing', editing);
    apply(); paintBar();
    if(editing){ var bar = document.getElementById('hq-dash-bar'); if(bar) bar.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }

  function sheet(html){
    var d = document.getElementById('hq-dash-sheet');
    if(!d){ d = document.createElement('div'); d.id = 'hq-dash-sheet'; d.className = 'sa-dialog'; d.hidden = true; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
      d.addEventListener('click', function(e){ if(e.target === d || e.target.closest('[data-x]')) closeSheet(); });
      d.addEventListener('keydown', function(e){ if(e.key === 'Escape') closeSheet(); }); document.body.appendChild(d); }
    d.innerHTML = html; d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var b = d.querySelector('button:not([data-x])'); if(b) b.focus(); }, 60);
    return d;
  }
  function closeSheet(){ var d = document.getElementById('hq-dash-sheet'); if(d) d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); }
  window.hhDashAdd = function(){
    var off = layout.order.filter(function(id){ return allowed(id) && layout.hidden.indexOf(id) >= 0 && $('.hq-w[data-w="' + id + '"]', grid); });
    var d = sheet('<div class="sa-dialog-card"><div class="sa-dialog-head"><h5>Add a widget</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div><div class="sa-dialog-body hq-add-list">'
      + (off.length ? off.map(function(id){ return '<button type="button" class="hq-add-item" data-id="' + id + '"><span class="hq-add-plus">+</span><span><strong>' + esc(W[id][0]) + '</strong><small>' + esc(W[id][1]) + '</small></span></button>'; }).join('') : '<p class="m-muted">Every widget is already on your dashboard.</p>')
      + '</div></div>');
    d.querySelectorAll('.hq-add-item').forEach(function(b){ b.onclick = function(){
      var id = b.getAttribute('data-id'); layout.hidden = layout.hidden.filter(function(x){ return x !== id; });
      layout.order.splice(layout.order.indexOf(id), 1); var vis = visibleOrder(); layout.order.splice(vis.length ? layout.order.indexOf(vis[vis.length - 1]) + 1 : 0, 0, id);
      closeSheet(); apply(); paintBar(); save();
      var w = $('.hq-w[data-w="' + id + '"]', grid); if(w) w.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }; });
  };
  window.hhDashReset = async function(){
    if(!await hqConfirm('Put your dashboard back to the default layout?', { ok: 'Reset layout' })) return;
    layout = defaultFor(role()); apply(); paintBar(); save(true);
  };
  window.hhDashSaveDefault = function(){
    if(role() !== 'admin') return;
    var d = sheet('<div class="sa-dialog-card"><div class="sa-dialog-head"><h5>Save as a Default Layout</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div><div class="sa-dialog-body">'
      + '<p class="sa-dialog-lead">People who haven’t arranged their own dashboard will see this layout. Widgets their role can’t use are skipped.</p>'
      + '<div class="hq-def-roles"><button type="button" class="btn-secondary" data-r="field">Field techs</button><button type="button" class="btn-secondary" data-r="manager">Managers</button><button type="button" class="btn-secondary" data-r="admin">Admins</button></div></div></div>');
    d.querySelectorAll('[data-r]').forEach(function(b){ b.onclick = async function(){
      var r = b.getAttribute('data-r');
      try{ await HubDB.put('hub_content', 'dash.default.' + r, { body: JSON.stringify(layout) }); roleDefaults[r] = clone(layout); closeSheet(); if(typeof pwShowToast === 'function') pwShowToast('✓ Default saved for ' + b.textContent, 'green'); }
      catch(e){ alert('Couldn’t save the default: ' + e.message); }
    }; });
  };
  window.hhDashEdit = setEditing;

  function save(reset){
    try{ localStorage.setItem(cacheKey(), JSON.stringify(reset ? null : layout)); localStorage.setItem('hq-dash-last', JSON.stringify(reset ? null : layout)); }catch(e){}
    clearTimeout(saveT);
    saveT = setTimeout(async function(){
      if(!window.HubDB || !me().uid) return;
      try{
        // window.hqPrefs (src/lib/prefs.js) is the one owner of hub_user_prefs: it saves one key at a time, in order.
        if(window.hqPrefs){ await window.hqPrefs.set('dash', reset ? null : layout); return; }
        var cur = await HubDB.client.from('hub_user_prefs').select('data').eq('user_id', me().uid).maybeSingle();
        var data = (cur.data && cur.data.data) || {};
        if(reset) delete data.dash; else data.dash = layout;
        var res = await HubDB.client.from('hub_user_prefs').upsert({ user_id: me().uid, data: data, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
        if(res.error) throw res.error;
      }catch(e){ console.warn('Hero HQ: could not save your dashboard layout', e); }
    }, 500);
  }
  async function load(){
    if(!me().uid) return;
    try{ var c = JSON.parse(localStorage.getItem(cacheKey()) || 'null'); layout = c ? clean(c) : defaultFor(role()); }catch(e){ layout = defaultFor(role()); }
    apply(); ready();
    try{
      var defs = await HubDB.client.from('hub_content').select('id, data').like('id', 'dash.default.%');
      (defs.data || []).forEach(function(row){ try{ roleDefaults[row.id.split('.').pop()] = JSON.parse(row.data.body); }catch(e){} });
      var saved;
      if(window.hqPrefs) saved = await window.hqPrefs.get('dash', true);
      else { var mine = await HubDB.client.from('hub_user_prefs').select('data').eq('user_id', me().uid).maybeSingle(); saved = mine.data && mine.data.data && mine.data.data.dash; }
      if(!editing){ var next = saved ? clean(saved) : defaultFor(role()); if(JSON.stringify(next) !== JSON.stringify(layout)){ layout = next; apply(); } try{ localStorage.setItem(cacheKey(), JSON.stringify(saved || null)); localStorage.setItem('hq-dash-last', JSON.stringify(saved || layout)); }catch(e){} }
    }catch(e){ console.warn('Hero HQ: could not load your dashboard layout', e); }
  }

  // Widgets with nothing in them show the standard empty state (hqEmpty) instead of a grey line of text. The cards'
  // own code paints plain text; this swaps it whenever that text comes back. The titles keep the original words.
  var EMPTIES = [
    ['#action-required', /^\s*no pending actions\s*$/i, 'check-circle', 'No pending actions', 'You’re all caught up.'],
    ['#maintenance-alerts', /^\s*no maintenance due\s*$/i, 'tool', 'No maintenance due', 'Tools due for service in the next two weeks show up here.'],
    ['#hh-v23-my-assets', /^\s*no assigned assets/i, 'tool', 'No assigned assets', 'Tools you check out show up here.'],
    ['#hh-v23-hero-feed', /^\s*no recent activity/i, 'activity', 'No recent activity', 'Announcements, recognition and milestones will show up here.'],
    ['#hh-v23-cert-list', /^\s*no certification/i, 'shield-check', 'No certification alerts', 'Certifications that expire soon show up here.']
  ];
  function paintEmpties(){
    if(typeof window.hqEmpty !== 'function') return;
    EMPTIES.forEach(function(e){
      var el = document.querySelector(e[0]);
      if(!el || el.querySelector('.hq-empty') || el.children.length > 1 || !e[1].test(el.textContent || '')) return;
      el.innerHTML = window.hqEmpty({ icon: e[2], compact: true, title: e[3], text: e[4] });
    });
  }
  var emptyQ = false;
  function watchEmpties(){
    var dash = document.getElementById('employee-dashboard'); if(!dash) return;
    paintEmpties();
    new MutationObserver(function(){ if(emptyQ) return; emptyQ = true; requestAnimationFrame(function(){ emptyQ = false; paintEmpties(); }); })
      .observe(dash, { childList: true, subtree: true });
  }

  // Show the grid only once a real layout is on it (no flash of the default arrangement while signing in).
  function ready(){ if(grid) grid.classList.add('is-ready'); }
  // While signing in, cards that wait for data (Start my day, Manager overview) keep their spot as a placeholder;
  // the placeholder ends as soon as every visible widget has its card, or after a few seconds.
  function booted(){
    if(!grid || !grid.classList.contains('is-booting')) return;
    var waiting = [].some.call(grid.querySelectorAll('.hq-w:not(.is-off):not([hidden])'), function(w){ var c = w.querySelector(':scope > :not(.hq-w-ctl)'); return c && (c.hidden || c.style.display === 'none'); });
    if(!waiting || Date.now() - bootT0 > 4000){ grid.classList.remove('is-booting'); if(bootObs) bootObs.disconnect(); }
  }
  var bootT0 = Date.now(), bootObs = null;
  build(); watchEmpties();
  if(grid){ grid.classList.add('is-booting'); bootObs = new MutationObserver(function(){ booted(); }); bootObs.observe(grid, { subtree: true, attributes: true, attributeFilter: ['hidden', 'style'] }); setTimeout(function(){ bootT0 = 0; booted(); }, 4200); }
  try{ var last = JSON.parse(localStorage.getItem('hq-dash-last') || 'null'); if(last){ layout = clean(last); apply(); ready(); } }catch(e){}
  setTimeout(ready, 2500);
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} load(); };
  if(me().uid) load();
})();
