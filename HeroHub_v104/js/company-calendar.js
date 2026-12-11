// Company calendar (dashboard widget, and its own Calendar page; each copy keeps its own month and day): one month at a glance with company events (hub_calendar_events: meetings,
// training, holidays, events), weather calls (the same table, type "weather") and who's out (hub_time_off_requests:
// approved time off and sick days; managers also see pending requests and the reason, everyone else just "Out").
// Tap a day to see everything on it. Managers can add an event or call a weather day from here. Follows changes live.
(function(){
  'use strict';
  var TYPES = { meeting: ['Meeting', 'is-meeting'], training: ['Training', 'is-training'], holiday: ['Holiday', 'is-holiday'],
    event: ['Event', 'is-event'], other: ['Other', 'is-other'], weather: ['Weather', 'is-weather'] };
  var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var events = [], reqs = [], names = {}, loaded = false, live = false;

  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 16) : ''; }
  function me(){ return window.authUser || {}; }
  function isManager(){ var r = String(me().role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function key(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ return key(new Date()); }
  function t12(hm){ var m = /^(\d{2}):(\d{2})$/.exec(hm || ''); if(!m) return ''; var h = +m[1], ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + (m[2] !== '00' ? ':' + m[2] : '') + ' ' + ap; }
  function first(n){ return String(n || '').trim().split(/\s+/)[0] || 'Someone'; }
  function roots(){ return Array.prototype.slice.call(document.querySelectorAll('.hq-cal-card')); }
  function st(root){ if(!root.__cal){ var n0 = new Date(); root.__cal = { view: { y: n0.getFullYear(), m: n0.getMonth() }, sel: today() }; } return root.__cal; }
  function q(root, c){ return root.querySelector('.' + c); }

  async function load(){
    if(!window.HubDB || !me().uid || !roots().length) return;
    try{
      var ev = await HubDB.list('hub_calendar_events');
      events = ev.filter(function(e){ return e && /^\d{4}-\d{2}-\d{2}$/.test(e.date || ''); });
      if(!isManager()){
        // Staff can't read other people's requests; the team function gives names and dates only.
        var n0 = new Date(), iso = function(d){ return key(d); };
        var tr = await HubDB.client.rpc('hub_team_time_off', { p_from: iso(new Date(n0.getFullYear(), n0.getMonth() - 2, 1)), p_to: iso(new Date(n0.getFullYear(), n0.getMonth() + 10, 0)) });
        if(tr.error) throw tr.error;
        reqs = (tr.data || []).filter(function(x){ return x.kind === 'off'; }).map(function(x){ return { id: x.ref, status: 'approved', sick: false, usePto: false,
          staff_id: x.staff_id || '', employee: x.name || '', dates: (x.dates || []).map(String) }; });
      } else {
      var r = await HubDB.client.from('hub_time_off_requests').select('id, status, data').in('status', ['approved', 'pending']);
      if(r.error) throw r.error;
      reqs = (r.data || []).map(function(x){ var d = x.data || {}; return { id: x.id, status: d.type === 'sick' ? (x.status === 'approved' ? 'sick' : '') : x.status, sick: d.type === 'sick', usePto: !!d.usePto,
        staff_id: d.staff_id || '', employee: d.employee || '', dates: Array.isArray(d.dates) ? d.dates : (d.date ? [d.date] : []) }; })
        .filter(function(x){ return x.status && (x.status !== 'pending' || isManager()); });
      }
      try{ (await HubDB.staffDirectory()).forEach(function(s){ names[s.user_id] = s.display_name; }); }catch(e){}
      loaded = true;
    }catch(e){ if(!loaded) roots().forEach(function(rt){ var g = q(rt, 'hq-cal-body'); if(g) g.innerHTML = '<p class="hq-cal-err">The calendar couldn’t load. Check your signal and try again.</p>'; }); return; }
    renderAll();
    if(!live && HubDB.subscribe){ live = true; var t = 0; var again = function(){ clearTimeout(t); t = setTimeout(load, 400); };
      HubDB.subscribe('hub_calendar_events', again); HubDB.subscribe('hub_time_off_requests', again); }
  }

  function dayEvents(k){ return events.filter(function(e){ return e.date === k; }).sort(function(a, b){ return (a.type === 'weather' ? 0 : 1) - (b.type === 'weather' ? 0 : 1); }); }
  function dayOut(k){ return reqs.filter(function(r){ return r.dates.indexOf(k) >= 0; }); }
  function who(r){ return names[r.staff_id] || r.employee || 'Someone'; }
  function weatherLine(e){ return e.scope === 'delay' ? 'Delayed start' + (e.startTime ? ', work at ' + t12(e.startTime) : '') : e.scope === 'half' ? 'Weather, rest of day' : 'Weather day'; }

  function renderAll(){ roots().forEach(render); }
  function render(root){
    var S = st(root), view = S.view, sel = S.sel;
    var body = q(root, 'hq-cal-body'), lbl = q(root, 'hq-cal-month'); if(!body) return;
    if(lbl) lbl.textContent = MONTHS[view.m] + ' ' + view.y;
    var todayBtn = q(root, 'hq-cal-todaybtn'); if(todayBtn) todayBtn.hidden = (view.y === new Date().getFullYear() && view.m === new Date().getMonth() && sel === today());
    root.querySelectorAll('[data-cal-mgr]').forEach(function(b){ b.hidden = !isManager(); });
    var firstDay = new Date(view.y, view.m, 1).getDay(), days = new Date(view.y, view.m + 1, 0).getDate(), t = today();
    var cells = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(function(d){ return '<div class="hq-cal-dow" aria-hidden="true">' + d.charAt(0) + '<span>' + d.slice(1) + '</span></div>'; }).join('');
    for(var i = 0; i < firstDay; i++) cells += '<div class="hq-cal-day is-empty" aria-hidden="true"></div>';
    for(var d = 1; d <= days; d++){
      var k = key(new Date(view.y, view.m, d)), evs = dayEvents(k), out = dayOut(k), wx = evs.filter(function(e){ return e.type === 'weather'; })[0];
      var chips = '', shown = 0;
      evs.forEach(function(e){ if(shown >= 2) return; var ty = TYPES[e.type] || TYPES.other; shown++;
        chips += '<span class="hq-cal-chip ' + ty[1] + '">' + (e.type === 'weather' ? ic('cloud-rain', 12) + '<b>' + (e.scope === 'delay' ? 'Late start' : esc(String(e.reasonLabel || 'Weather').split(/[ /]/)[0])) + '</b>' : '<b>' + esc(e.title || ty[0]) + '</b>') + '</span>'; });
      // Approved time off is "N out"; a day with only pending requests (managers) says so, in the pending style.
      var outOk = out.filter(function(r){ return r.status !== 'pending'; }).length, outPend = out.length - outOk;
      if(out.length && shown < 2){ shown++; chips += outOk ? '<span class="hq-cal-chip is-out"><b>' + outOk + ' out</b>' + (outPend ? '<i class="hq-cal-pn">+' + outPend + '</i>' : '') + '</span>' : '<span class="hq-cal-chip is-pend"><b>' + outPend + ' pending</b></span>'; }
      var more = evs.length + (out.length ? 1 : 0) - shown;
      var label = new Date(view.y, view.m, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
        + (evs.length ? ', ' + evs.length + ' event' + (evs.length === 1 ? '' : 's') : '') + (outOk ? ', ' + outOk + ' out' : '') + (outPend ? ', ' + outPend + ' pending time off' : '');
      cells += '<button type="button" class="hq-cal-day' + (k === t ? ' is-today' : '') + (k === sel ? ' is-sel' : '') + (k < t ? ' is-past' : '') + (wx ? ' has-wx' : '') + tint(evs, out) + ([0, 6].indexOf(new Date(view.y, view.m, d).getDay()) >= 0 ? ' is-weekend' : '') + '" style="--i:' + d + '" data-cal-day="' + k + '" aria-label="' + esc(label) + '" aria-pressed="' + (k === sel) + '">'
        + '<span class="hq-cal-num">' + d + '</span><span class="hq-cal-chips">' + chips + (more > 0 ? '<span class="hq-cal-more">+' + more + '</span>' : '') + '</span>'
        + '<span class="hq-cal-dots" aria-hidden="true">' + evs.slice(0, 3).map(function(e){ return '<i class="' + (TYPES[e.type] || TYPES.other)[1] + '"></i>'; }).join('') + (outOk ? '<i class="is-out"></i>' : outPend ? '<i class="is-pend"></i>' : '') + '</span></button>';
    }
    var anim = root.__calAnim || ''; root.__calAnim = '';
    // The Calendar page (css/pp-cards-time.css): on phones the month (its title row, grid and key) is one Hero card and
    // the day under it another; on wider screens the whole calendar card takes the Hero surface.
    var page = root.classList.contains('is-page'), split = page && !!(window.hqHero && window.hqHero.phone());
    var head = page ? (root.__calHead || (root.__calHead = q(root, 'hq-cal-head'))) : null, leg = page ? (root.__calLeg || (root.__calLeg = q(root, 'hq-cal-legend'))) : null;
    [head, leg].forEach(function(n){ if(n && n.parentNode) n.parentNode.removeChild(n); });
    if(page){ root.classList.toggle('pc', !split); root.classList.toggle('pc-b', !split); root.classList.toggle('cal-split', split); }
    var grid = '<div class="hq-cal-grid' + (anim ? ' ' + anim : '') + '" role="group" aria-label="' + MONTHS[view.m] + ' ' + view.y + '">' + cells + '</div>'
      // Phones (css/pp-forms.css): the legend as dots and words under the grid; hidden elsewhere.
      + (page ? '<div class="hq-cal-key" aria-hidden="true"><span><i class="is-event"></i>Event</span><span><i class="is-holiday"></i>Holiday</span><span><i class="is-weather"></i>Weather</span><span><i class="is-out"></i>Out</span>' + (isManager() ? '<span><i class="is-pend"></i>Pending</span>' : '') + '</div>' : '');
    body.innerHTML = '<div class="hq-cal-wrap">' + (split ? '<div class="pc pc-b cal-pc-month">' + grid + '</div>' : grid)
      + '<div class="hq-cal-detail' + (split ? ' pc pc-b' : '') + '" aria-live="polite">' + detail(sel, root) + '</div></div>';
    if(page){
      var m = split ? body.querySelector('.cal-pc-month') : null;
      if(m){ if(leg) m.insertBefore(leg, m.firstChild); if(head) m.insertBefore(head, m.firstChild); }
      else { if(head) root.insertBefore(head, body); if(leg) root.insertBefore(leg, body); }
      hero(root);
    }
  }

  // Phones: the day's plans as their own Hero card under the month: the day, one headline (how many events, or
  // "Nothing planned"), a dot legend by kind, then each event, weather call and who's out as a soft panel.
  function phoneDetail(k){
    var d = new Date(k + 'T12:00:00'), evs = dayEvents(k), out = dayOut(k), mgr = isManager();
    var del = function(e, ty){ return mgr && e.id ? '<button type="button" class="hq-cal-del" data-cal-del="' + esc(e.id) + '" aria-label="Delete ' + esc(e.type === 'weather' ? 'this weather call' : (e.title || ty[0])) + '" title="Delete">' + ic('trash', 18) + '</button>' : ''; };
    var cnt = function(f){ return evs.filter(f).length; };
    var nWx = cnt(function(e){ return e.type === 'weather'; }), nHol = cnt(function(e){ return e.type === 'holiday'; }), nEv = evs.length - nWx - nHol;
    var day = (k === today() ? 'Today, ' : d.toLocaleDateString('en-US', { weekday: 'long' }) + ', ') + d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
    var h = '<div class="pc-top"><span class="pc-l">' + esc(day) + '</span></div>'
      + '<div class="pc-h">' + (evs.length ? evs.length + ' <small>' + (evs.length === 1 ? 'event' : 'events') + '</small>' : out.length ? out.length + ' <small>out</small>' : 'Nothing planned') + '</div>';
    var lg = [['is-b', nEv, 'event'], ['is-y', nHol, 'holiday'], ['is-g', nWx, 'weather'], ['is-r', out.length, 'out']].filter(function(x){ return x[1] > 0; });
    if(!evs.length && !out.length) h += '<div class="pc-s">' + (mgr ? 'No events or weather calls yet. Everyone’s working.' : 'Nothing planned. Everyone’s working.') + '</div>';
    else if(lg.length > 1) h += '<div class="pc-lg">' + lg.map(function(x){ return '<span><i class="pc-d ' + x[0] + '"></i>' + x[1] + ' ' + x[2] + (x[2] === 'event' && x[1] > 1 ? 's' : x[2] === 'holiday' && x[1] > 1 ? 's' : '') + '</span>'; }).join('') + '</div>';
    var rows = '';
    evs.forEach(function(e, i){
      var ty = TYPES[e.type] || TYPES.other, wx = e.type === 'weather';
      rows += '<div class="pc-r cal-p-row" style="--i:' + i + '"><span class="pc-ic cal-pic is-' + (wx ? 'wx' : e.type === 'holiday' ? 'hol' : 'ev') + '" aria-hidden="true">' + ic(wx ? 'cloud-rain' : e.type === 'holiday' ? 'star' : e.type === 'training' ? 'clipboard-check' : 'calendar-event', 20) + '</span>'
        + '<span class="pc-t"><b>' + esc(wx ? weatherLine(e) : (e.title || ty[0])) + '</b><span>' + esc(wx ? (e.reasonLabel || 'Weather') + (e.calledBy ? ', called by ' + first(e.calledBy) : '') : ty[0]) + '</span>' + (e.note ? '<span class="cal-p-note">' + esc(e.note) + '</span>' : '') + '</span>' + del(e, ty) + '</div>';
    });
    if(out.length) rows += '<div class="pc-r cal-p-row" style="--i:' + evs.length + '"><span class="pc-ic cal-pic is-out" aria-hidden="true">' + ic('users', 20) + '</span><span class="pc-t"><b>' + out.length + ' out</b><span class="cal-p-note">' +
      out.map(function(r){ return esc(who(r)) + (!mgr ? '' : r.status === 'pending' ? ' <em class="is-y">pending</em>' : r.sick ? ' (sick)' : ''); }).join(', ') + '</span></span></div>';
    if(rows) h += '<div class="pc-rows">' + rows + '</div>';
    if(mgr && k >= today()) h += '<div class="cal-p-acts"><button type="button" data-cal-wx>' + ic('cloud-rain', 18) + 'Weather call</button></div>';
    return h;
  }

  // ---------- Phones (under 1024 px; css/pgx-time.css): the blue card on the Calendar page ----------
  // This week, with a coloured dot under any day that has something on, and what today holds. Tap a day to open it below.
  function tint(evs, out){
    if(evs.some(function(e){ return e.type === 'weather'; })) return ' t-wx';
    if(evs.some(function(e){ return e.type === 'holiday'; })) return ' t-hol';
    if(evs.length) return ' t-ev';
    return out.some(function(r){ return r.status !== 'pending'; }) ? ' t-out' : '';
  }
  function hero(root){
    var host = root.parentNode, box = $('cal-hero');
    if(!window.hqHero || !host) return;
    if(!box){ box = document.createElement('div'); box.id = 'cal-hero'; host.insertBefore(box, root); }
    if(!window.hqHero.phone()){ box.innerHTML = ''; return; }
    var n = new Date(), t = today(), S = st(root), sun = new Date(n.getFullYear(), n.getMonth(), n.getDate() - n.getDay());
    var strip = '';
    for(var i = 0; i < 7; i++){
      var dd = new Date(sun.getFullYear(), sun.getMonth(), sun.getDate() + i), k = key(dd), tn = tint(dayEvents(k), dayOut(k)).trim();
      strip += '<button type="button" class="cal-wd' + (k === t ? ' is-on' : '') + (k === S.sel ? ' is-sel' : '') + '" data-cal-wk="' + k + '" aria-label="' + esc(dd.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })) + '"><small>' + 'SMTWTFS'.charAt(i) + '</small><b>' + dd.getDate() + '</b><i class="' + tn + '"></i></button>';
    }
    var evs = dayEvents(t), out = dayOut(t), bits = [];
    evs.forEach(function(e){ bits.push(e.type === 'weather' ? weatherLine(e) : (e.title || (TYPES[e.type] || TYPES.other)[0])); });
    if(out.length) bits.push(out.length + ' out');
    var line = bits.length ? 'Today: ' + bits.join(' · ') : 'Today: nothing planned. Everyone’s working.';
    box.innerHTML = window.hqHero({ icon: 'calendar-days', title: 'Calendar', cls: 'cal-hero', sub: n.toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric' }),
      body: '<div class="cal-wstrip" role="group" aria-label="This week">' + strip + '</div><div class="pgh-sub cal-today">' + esc(line) + '</div>' });
    if(!box.__wired){ box.__wired = true; box.addEventListener('click', function(e){
      var b = e.target.closest && e.target.closest('[data-cal-wk]'); if(!b) return;
      var card = document.querySelector('#calendar .hq-cal-card.is-page'); if(!card) return;
      var S2 = st(card), k2 = b.getAttribute('data-cal-wk'), d2 = new Date(k2 + 'T12:00:00');
      var dir = (d2.getFullYear() - S2.view.y) * 12 + d2.getMonth() - S2.view.m;
      S2.sel = k2;
      if(dir){ S2.view = { y: d2.getFullYear(), m: d2.getMonth() }; card.__calAnim = dir > 0 ? 'is-slr' : 'is-sll'; render(card); }
      else {
        // Same month: just move the selection, like tapping the day in the month grid. A full redraw here re-ran the
        // page's entrance fade on every tap, so the whole screen flashed.
        var db = card.querySelector('[data-cal-day="' + k2 + '"]');
        if(db) db.click(); else render(card);
      }
      var dt2 = q(card, 'hq-cal-detail'); if(dt2 && dt2.scrollIntoView) try{ dt2.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }catch(x){}
    }); }
  }

  function detail(k, root){
    if(!k) return '';
    if(root && root.classList.contains('is-page') && window.hqHero && window.hqHero.phone()) return phoneDetail(k);
    var d = new Date(k + 'T12:00:00'), evs = dayEvents(k), out = dayOut(k), mgr = isManager();
    var h = '<div class="hq-cal-d-head"><strong>' + (k === today() ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'long' })) + '</strong><span>' + d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + '</span></div>';
    if(!evs.length && !out.length) return h + window.hqEmpty({ icon: 'calendar-event', compact: true, title: 'Nothing planned', text: 'No events, weather calls or time off. Everyone’s working.', action: mgr && k >= today() ? { label: 'Add an event', attrs: 'data-cal-add' } : null });
    h += '<ul class="hq-cal-list">';
    evs.forEach(function(e){
      var ty = TYPES[e.type] || TYPES.other;
      var del = mgr && e.id ? '<button type="button" class="hq-cal-del" data-cal-del="' + esc(e.id) + '" aria-label="Delete ' + esc(e.type === 'weather' ? 'this weather call' : (e.title || ty[0])) + '" title="Delete">' + ic('trash', 18) + '</button>' : '';
      if(e.type === 'weather') h += '<li class="is-weather"><span class="hq-cal-ic">' + ic('cloud-rain', 18) + '</span><div><strong>' + esc(weatherLine(e)) + '</strong><span>' + esc(e.reasonLabel || 'Weather') + (e.calledBy ? ' · called by ' + esc(first(e.calledBy)) : '') + '</span>' + (e.note ? '<p>' + esc(e.note) + '</p>' : '') + '</div>' + del + '</li>';
      else h += '<li class="' + ty[1] + '"><span class="hq-cal-ic">' + ic(e.type === 'holiday' ? 'star' : e.type === 'training' ? 'clipboard-check' : 'calendar-event', 18) + '</span><div><strong>' + esc(e.title || ty[0]) + '</strong><span>' + esc(ty[0]) + '</span>' + (e.note ? '<p>' + esc(e.note) + '</p>' : '') + '</div>' + del + '</li>';
    });
    if(out.length){
      h += '<li class="is-out"><span class="hq-cal-ic">' + ic('users', 18) + '</span><div><strong>' + out.length + ' out</strong><span class="hq-cal-people">'
        + out.map(function(r){ var tag = !mgr ? '' : r.status === 'pending' ? ' <em class="is-pending">pending</em>' : r.sick ? ' <em>sick' + (r.usePto ? ', PTO' : '') + '</em>' : ' <em>PTO</em>'; return '<span>' + esc(who(r)) + tag + '</span>'; }).join('')
        + '</span></div></li>';
    }
    return h + '</ul>';
  }

  document.addEventListener('click', async function(e){
    var card = e.target.closest && e.target.closest('.hq-cal-card'); if(!card) return;
    var b = e.target.closest('button'); if(!b) return;
    var S = st(card);
    if(b.hasAttribute('data-cal-day')){
      S.sel = b.getAttribute('data-cal-day');
      card.querySelectorAll('.hq-cal-day.is-sel').forEach(function(x){ x.classList.remove('is-sel'); x.setAttribute('aria-pressed', 'false'); });
      b.classList.add('is-sel'); b.setAttribute('aria-pressed', 'true');
      var dt = q(card, 'hq-cal-detail'); if(dt){ dt.innerHTML = detail(S.sel, card); dt.classList.remove('is-in'); void dt.offsetWidth; dt.classList.add('is-in'); }
      if(card.classList.contains('is-page')) document.querySelectorAll('#cal-hero [data-cal-wk]').forEach(function(x){ x.classList.toggle('is-sel', x.getAttribute('data-cal-wk') === S.sel); });
      var tb = q(card, 'hq-cal-todaybtn'); if(tb) tb.hidden = S.sel === today() && S.view.m === new Date().getMonth() && S.view.y === new Date().getFullYear();
      return;
    }
    var nav = b.getAttribute('data-cal-nav');
    if(nav){
      if(nav === 'today'){ var n = new Date(); S.view = { y: n.getFullYear(), m: n.getMonth() }; S.sel = today(); }
      else { var nd = new Date(S.view.y, S.view.m + Number(nav), 1); S.view = { y: nd.getFullYear(), m: nd.getMonth() }; S.sel = key(new Date(S.view.y, S.view.m, 1)); if(S.view.y === new Date().getFullYear() && S.view.m === new Date().getMonth()) S.sel = today(); }
      card.__calAnim = nav === 'today' ? '' : Number(nav) > 0 ? 'is-slr' : 'is-sll';
      render(card); return;
    }
    if(b.hasAttribute('data-cal-add')){ if(window.addCompanyEvent){ window.addCompanyEvent(); setTimeout(function(){ var dd = $('hq-ev-date'); if(dd && S.sel) dd.value = S.sel; }, 80); } return; }
    if(b.hasAttribute('data-cal-del')){
      var id = b.getAttribute('data-cal-del'), ev = events.filter(function(x){ return x.id === id; })[0]; if(!ev || !isManager()) return;
      var what = ev.type === 'weather' ? 'the weather call on ' + new Date(ev.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : '“' + (ev.title || 'this event') + '”';
      if(!await hqConfirm('Delete ' + what + '? It comes off everyone’s calendar.')) return;
      b.disabled = true;
      HubDB.remove('hub_calendar_events', id).then(function(){
        events = events.filter(function(x){ return x.id !== id; }); renderAll();
        if(window.hhReloadCompanyEvents) try{ window.hhReloadCompanyEvents(); }catch(e){}
        if(window.pwShowToast) pwShowToast('Deleted', 'green');
      }, function(err){ b.disabled = false; if(window.hhNotice) hhNotice('Couldn’t delete it: ' + (err && err.message || '')); });
      return;
    }
    if(b.hasAttribute('data-cal-wx')){ if(window.callWeatherDay) window.callWeatherDay(); return; }
  });

  // The Calendar page shows the same calendar, full size; it loads when opened.
  function watchPage(){
    var scr = $('calendar'); if(!scr || scr.__calWatch) return; scr.__calWatch = true;
    new MutationObserver(function(){ var on = scr.classList.contains('active'); if(on && !scr.__calOn){ var pc = scr.querySelector('.hq-cal-card'); if(pc) pc.__calAnim = 'is-casc'; } scr.__calOn = on; if(on){ if(loaded) renderAll(); load(); } }).observe(scr, { attributes: true, attributeFilter: ['class'] });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchPage); else watchPage();
  // Phones: managers add an event from the main button (the card's own Event button steps aside; css/pgx-time.css).
  (function fab(n){ if(window.hhFab) window.hhFab('calendar', { label: 'Event', icon: 'plus', show: isManager, run: function(){ var b = document.querySelector('#calendar .hq-cal-acts [data-cal-add]'); if(b) b.click(); } }); else if(n < 40) setTimeout(function(){ fab(n + 1); }, 100); })(0);
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(load, 300); };
  if(window.authUser) setTimeout(load, 300);
  // A new event or weather call saved from this device shows straight away.
  var priorReload = window.hhReloadCompanyEvents;
  setInterval(function(){
    if(window.hhReloadCompanyEvents && window.hhReloadCompanyEvents !== priorReload && !window.hhReloadCompanyEvents.__cal){
      var f = window.hhReloadCompanyEvents; window.hhReloadCompanyEvents = function(){ var r = f.apply(this, arguments); setTimeout(load, 300); return r; }; window.hhReloadCompanyEvents.__cal = true; priorReload = window.hhReloadCompanyEvents;
    }
  }, 1000);
})();
