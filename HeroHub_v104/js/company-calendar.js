// Company calendar: a Mon to Fri week time grid (7 AM to 6 PM) on the Calendar page (#calendar .hq-cal-card: mini
// month, Today, Who's out, Calendars, Month view). Home's Team calendar card is React (src/home) with its own loader.
// Data: hub_calendar_events (timed events have start/end; old ones with no time and holidays sit in the All day row,
// weather calls are type "weather"), time off (hub_time_off_requests for managers, hub_team_time_off for everyone else:
// approved only, by name), hub_calendar_settings.color_names (the legend), and later the manager's own Outlook meetings.
// Everyone reads it; only admins and managers add, edit, recolor or name colors. Math lives in js/cal-model.js.
(function(){
  'use strict';
  var M = window.hqCalModel;
  var H0 = 7, H1 = 18, HPX = 72;
  var TYPE_LABEL = { meeting: 'Meeting', training: 'Training', holiday: 'Holiday', event: 'Company event', other: 'Other', weather: 'Weather', outlook: 'Outlook meeting' };
  var events = [], reqs = [], meetings = [], names = {}, staff = [], colorNames = {}, loaded = false, live = false, meetingsOn = false, failed = false;

  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 16) : ''; }
  function me(){ return window.authUser || {}; }
  function isManager(){ var r = String(me().role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function today(){ return M.key(new Date()); }
  function dark(){ return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function phone(){ return !!(window.matchMedia && window.matchMedia('(max-width: 699px)').matches); }
  function weekend(k){ var d = M.parse(k).getDay(); return d === 0 || d === 6; }
  function workday(k){ var d = M.parse(k).getDay(); return d === 6 ? M.addDays(k, 2) : d === 0 ? M.addDays(k, 1) : k; }
  function t12(min){ var h = Math.floor(min / 60), m = min % 60, ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + (m ? ':' + String(m).padStart(2, '0') : '') + ' ' + ap; }
  function hm(min){ return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0'); }
  function longDate(k){ return M.parse(k).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }); }
  function first(n){ return String(n || '').trim().split(/\s+/)[0] || 'Someone'; }
  function roots(){ return Array.prototype.slice.call(document.querySelectorAll('.hq-cal-card')); }
  function st(root){
    if(!root.__cal){ var t = workday(today()); root.__cal = { mode: 'page', view: 'week', mon: M.monday(t), sel: t, mm: null, co: true, ol: true }; }
    return root.__cal;
  }
  function weatherLine(e){ return e.scope === 'delay' ? 'Late start' + (e.startTime ? ', work at ' + t12(M.toMin(e.startTime) || 0) : '') : e.scope === 'half' ? 'Weather, rest of day' : 'Weather day'; }
  function who(r){ return names[r.staff_id] || r.employee || 'Someone'; }
  function personColor(id){ var ks = Object.keys(M.PAL), h = 0; String(id).split('').forEach(function(c){ h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return M.PAL[ks[h % ks.length]][dark() ? 2 : 1]; }
  function swName(k){ return M.PAL[k][0] + (colorNames[k] ? ': ' + colorNames[k] : ''); }

  // ---------- data ----------
  async function load(){
    if(!window.HubDB || !me().uid || !roots().length) return;
    try{
      var ev = await HubDB.list('hub_calendar_events');
      events = ev.filter(function(e){ return e && /^\d{4}-\d{2}-\d{2}$/.test(e.date || ''); });
      var n0 = new Date(), from = M.key(new Date(n0.getFullYear(), n0.getMonth() - 2, 1)), to = M.key(new Date(n0.getFullYear(), n0.getMonth() + 10, 0));
      if(!isManager()){
        // Staff can't read other people's requests; the team function gives names and dates only (approved time off).
        var tr = await HubDB.client.rpc('hub_team_time_off', { p_from: from, p_to: to });
        if(tr.error) throw tr.error;
        reqs = (tr.data || []).filter(function(x){ return x.kind === 'off'; }).map(function(x){ return { id: x.ref, status: 'approved', sick: false, usePto: false,
          staff_id: x.staff_id || '', employee: x.name || '', dates: (x.dates || []).map(String) }; });
      } else {
        var r = await HubDB.client.from('hub_time_off_requests').select('id, status, data').in('status', ['approved', 'pending']);
        if(r.error) throw r.error;
        reqs = (r.data || []).map(function(x){ var d = x.data || {}; return { id: x.id, status: x.status, sick: d.type === 'sick', usePto: !!d.usePto,
          staff_id: d.staff_id || '', employee: d.employee || '', dates: Array.isArray(d.dates) ? d.dates : (d.date ? [d.date] : []) }; })
          .filter(function(x){ return !(x.sick && x.status !== 'approved'); });
      }
      try{ staff = (await HubDB.staffDirectory()) || []; staff.forEach(function(s){ names[s.user_id] = s.display_name; }); }catch(e){}
      await loadNames();
      await loadMeetings(from, to);
      loaded = true; failed = false;
    }catch(e){
      failed = true; ping();
      if(!loaded) roots().forEach(function(rt){ if(rt.__react) return; rt.innerHTML = '<p class="hcw-err">The calendar couldn’t load. Check your signal and try again.</p>'; });
      return;
    }
    renderAll();
    if(!live && HubDB.subscribe){ live = true; var t = 0; var again = function(){ clearTimeout(t); t = setTimeout(load, 400); };
      HubDB.subscribe('hub_calendar_events', again); HubDB.subscribe('hub_time_off_requests', again); HubDB.subscribe('hub_calendar_settings', again); }
  }
  // Managers' own Outlook meetings (hub_meetings, from the workspace Schedule step). Until that table exists this
  // quietly returns nothing and the My Outlook toggle stays hidden.
  async function loadMeetings(from, to){
    meetings = []; meetingsOn = false;
    if(!isManager()) return;
    var cols = 'id, owner, title, starts_at, ends_at, all_day, place, people, outlook_id, deleted';
    var q = function(c){ return HubDB.client.from('hub_meetings').select(c).eq('deleted', false).gte('starts_at', from + 'T00:00:00').lte('starts_at', to + 'T23:59:59'); };
    try{
      var r = await q(cols + ', color');
      if(r.error && /color/.test(r.error.message || '')) r = await q(cols);
      if(r.error) return; // 42P01 / PGRST205: not built yet
      meetingsOn = true;
      meetings = (r.data || []).filter(function(m){ return m && m.starts_at && !m.all_day; }).map(function(m){
        var a = new Date(m.starts_at), b = new Date(m.ends_at || m.starts_at);
        var s = a.getHours() * 60 + a.getMinutes(), e = M.key(b) === M.key(a) ? b.getHours() * 60 + b.getMinutes() : 24 * 60 - 1;
        return { id: m.id, type: 'outlook', title: m.title || 'Meeting', date: M.key(a), s: s, e: Math.max(e, s + 15), start: hm(s), end: hm(Math.max(e, s + 15)), place: m.place || '',
          people: (m.people || []).slice(), color: m.color || null, mine: m.owner === me().uid,
          webLink: m.outlook_id ? 'https://outlook.office.com/calendar/item/' + encodeURIComponent(m.outlook_id) : 'https://outlook.office.com/calendar/view/day/' + M.key(a).replace(/-/g, '/') };
      });
    }catch(e){ meetings = []; meetingsOn = false; }
  }
  async function loadNames(){
    try{
      var r = await HubDB.client.from('hub_calendar_settings').select('color_names').eq('id', 1).maybeSingle();
      if(!r.error && r.data && r.data.color_names) colorNames = r.data.color_names;
    }catch(e){}
    api.colorNames = colorNames;
  }

  // Everything on one day. Timed company events and (managers) Outlook meetings go in the grid; the rest is all day.
  function dayItems(k, S){
    var timed = [], allday = [];
    if(S.co) events.forEach(function(e){
      if(e.date !== k) return;
      if(e.type === 'weather'){ allday.push({ kind: 'wx', e: e }); return; }
      var t = M.evTimes(e);
      if(t.allDay || e.type === 'holiday') allday.push({ kind: e.type === 'holiday' ? 'hol' : 'ev', e: e });
      else timed.push({ id: e.id, s: t.s, e: t.e, ev: e });
    });
    if(S.ol && isManager()) meetings.forEach(function(m){ if(m.date === k) timed.push({ id: m.id, s: m.s, e: m.e, ev: m }); });
    reqs.forEach(function(r){ if(r.dates.indexOf(k) >= 0) allday.push({ kind: r.status === 'pending' ? 'pend' : 'out', r: r }); });
    allday.sort(function(a, b){ var o = { wx: 0, hol: 1, ev: 2, out: 3, pend: 4 }; return o[a.kind] - o[b.kind]; });
    return { timed: timed, allday: allday };
  }
  function findEv(id){ return events.filter(function(e){ return e.id === id; })[0] || meetings.filter(function(m){ return m.id === id; })[0] || null; }

  // ---------- render ----------
  // The Calendar page itself is React (src/cal): it reads hqCal.data() and redraws on 'hq:cal'. A root it has taken
  // (root.__react) is left alone here; ?cal=old gives the page back to this file.
  function ping(){ try{ document.dispatchEvent(new CustomEvent('hq:cal')); }catch(e){} }
  function renderAll(){ roots().forEach(render); paintHero(); ping(); }
  // Phones: the Calendar page opens on the blue page header like every other page (js/page-hero.js):
  // today's date and the next company event still to come today.
  function paintHero(){
    var scr = document.getElementById('calendar'), body = scr && scr.querySelector('.tool-body');
    if(!body || !window.hqHero) return;
    var old = body.querySelector(':scope > .pgh.hcw-hero');
    if(!window.hqHero.phone()){ if(old) old.remove(); return; }
    var k = today(), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes(), next = null;
    events.forEach(function(e){
      if(e.date !== k || e.type === 'weather' || e.type === 'holiday') return;
      var t = M.evTimes(e); if(t.allDay || t.e <= nowMin) return;
      if(!next || t.s < next.s) next = { s: t.s, title: e.title || 'Event' };
    });
    var line = next ? 'Next: ' + next.title + ', ' + (next.s <= nowMin ? 'now' : t12(next.s)) : 'Nothing else on the calendar today';
    var tmp = document.createElement('div');
    tmp.innerHTML = window.hqHero({ icon: 'calendar-days', title: 'Calendar', sub: M.parse(k).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), cls: 'hcw-hero', body: '<p class="pgh-sub">' + esc(line) + '</p>' });
    var h = tmp.firstElementChild;
    if(old){ h.classList.add('pgh-still'); body.replaceChild(h, old); } else body.insertBefore(h, body.firstChild);
  }
  if(window.matchMedia) try{ window.matchMedia('(max-width: 1023px)').addEventListener('change', paintHero); }catch(e){}
  function render(root){
    if(!loaded || root.__react) return;
    var S = st(root), ph = phone(), page = S.mode === 'page', mgr = isManager();
    if(ph || (!page && S.view === 'month')) S.view = ph ? 'day' : S.view === 'month' ? 'week' : S.view;
    root.classList.toggle('hcw-phone', ph); root.classList.toggle('hcw-dash', !page); root.classList.toggle('hcw-page', page); root.classList.toggle('hcw-mgr', mgr);
    var month = S.view === 'month';
    var label = month ? M.parse(S.sel).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : S.view === 'day' ? M.parse(S.sel).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : M.weekLabel(S.mon);
    var views = [['week', 'Week'], ['day', 'Day']].concat(page ? [['month', 'Month']] : []);
    var head = '<div class="hcw-head"><h3>Company calendar</h3><span class="hcw-mo" aria-live="polite">' + esc(label) + '</span>'
      + '<span class="hcw-step"><button type="button" data-cal-step="-1" aria-label="Previous ' + (month ? 'month' : S.view === 'day' ? 'day' : 'week') + '">' + ic('chevron-left', 16) + '</button><button type="button" data-cal-step="1" aria-label="Next ' + (month ? 'month' : S.view === 'day' ? 'day' : 'week') + '">' + ic('chevron-right', 16) + '</button></span>'
      + '<button type="button" class="hcw-btn2" data-cal-today>Today</button>'
      + (!page ? '<button type="button" class="hcw-btn2" data-cal-open>Open calendar</button>' : '')
      + '<span class="hcw-views" role="group" aria-label="View">' + views.map(function(v){ return '<button type="button" data-cal-view="' + v[0] + '" aria-pressed="' + (S.view === v[0]) + '">' + v[1] + '</button>'; }).join('') + '</span>'
      + (mgr && !ph ? '<button type="button" class="hcw-btn2" data-cal-wx>Weather call</button>' : '')
      + (mgr ? '<button type="button" class="hcw-btn1" data-cal-add' + (ph && page ? ' hidden' : '') + '>' + ic('plus', 16) + '<span>Event</span></button>' : '')
      + '</div>';
    var side = page && !ph ? sideHtml(S) : '';
    var main = '<div class="hcw-main">' + (month ? monthHtml(S) : gridHtml(root, S)) + keyHtml(S) + '</div>';
    // A redraw (a save, a live update) keeps an open pop-out open on the same item.
    var op = root.querySelector('.hcw-pop:not([hidden])'), keep = op ? op.__for : '', keepNote = op && op.querySelector('.hcw-note:not([hidden]) textarea');
    keepNote = keepNote ? keepNote.value : null;
    root.innerHTML = head + side + main + '<div class="hcw-pop" role="dialog" aria-label="Event details" hidden></div>';
    if(!month){
      fit(root);
      var g = root.querySelector('.hcw-grid');
      if(g){
        // Opens at the hour before now; after that it keeps wherever the person scrolled to.
        if(S.scroll == null){ var n = new Date(), h = Math.max(H0, Math.min(H1 - 4, n.getHours() - 1)); g.scrollTop = (h - H0) * HPX; }
        else g.scrollTop = S.scroll;
        g.addEventListener('scroll', function(){ if(g.clientHeight) S.scroll = g.scrollTop; }, { passive: true });
      }
    }
    if(keep){
      var kb = root.querySelector('.hq-ev[data-ev="' + keep + '"], .hcw-ad[data-ev="' + keep + '"], .hcw-ad[data-out="' + keep + '"]'), ke = findEv(keep);
      if(kb){ openPop(root, kb, ke ? evPop(ke) : outPop(keep), true); if(keepNote != null){ var nb = root.querySelector('.hcw-pop .hcw-note'), bt = root.querySelector('.hcw-pop [data-cal-note]'); if(nb){ nb.hidden = false; nb.querySelector('textarea').value = keepNote; bt.textContent = 'Save note'; } } }
      else document.removeEventListener('pointerdown', outside, true);
    }
  }

  function headCols(ph){ return (ph ? '44px ' : '56px '); }
  function gridHtml(root, S){
    var ph = phone(), ds = S.view === 'day' ? [S.sel] : M.weekDays(S.mon), n = ds.length, t = today();
    var wk = M.weekDays(S.mon), cols = headCols(ph) + 'repeat(' + n + ',minmax(0,1fr))';
    var tabs = '<div class="hcw-tabs" style="grid-template-columns:' + headCols(ph) + 'repeat(5,minmax(0,1fr))">' + '<span class="hcw-gmt">ET</span>'
      + wk.map(function(k){ var d = M.parse(k); return '<button type="button" class="hcw-tab' + (k === S.sel ? ' sel' : '') + (k === t ? ' today' : '') + '" data-day="' + k + '" aria-pressed="' + (k === S.sel) + '" aria-label="' + esc(longDate(k)) + '">' + d.toLocaleDateString('en-US', { weekday: 'short' }) + ' <b>' + d.getDate() + '</b></button>'; }).join('') + '</div>';
    var per = ds.map(function(k){ return dayItems(k, S); });
    var ad = '<div class="hq-cal-allday" style="grid-template-columns:' + cols + '"><span class="hcw-lb">All day</span>' + ds.map(function(k, i){ return '<div class="hcw-adc">' + per[i].allday.map(function(a){ return adChip(a, k); }).join('') + '</div>'; }).join('') + '</div>';
    var hrs = ''; for(var h = H0; h < H1; h++) hrs += '<div>' + t12(h * 60) + '</div>';
    var est = ((root.clientWidth || 1000) - (S.mode === 'page' && !ph ? 270 : 40) - (ph ? 44 : 56)) / n - 6, casc = est < 230;
    var any = false;
    var body = ds.map(function(k, i){
      var items = per[i].timed; if(items.length) any = true;
      var L = M.layoutDay(items, { h0: H0 * 60, h1: H1 * 60, hourPx: HPX, cascade: casc });
      var byId = {}; items.forEach(function(x){ byId[x.id] = x.ev; });
      var wx = events.some(function(e){ return e.date === k && e.type === 'weather'; });
      return '<div class="hcw-col' + (k === S.sel && n > 1 ? ' sel' : '') + (wx ? ' wx' : '') + '" data-col="' + k + '" style="height:' + ((H1 - H0) * HPX) + 'px">'
        + L.map(function(l){ return block(byId[l.id], l, casc); }).join('') + '</div>';
    }).join('');
    var empty = any ? '' : '<p class="hcw-empty">' + (S.view === 'day' ? 'Nothing planned this day.' : 'Nothing planned this week.') + ' Everyone’s working.</p>';
    return tabs + ad + empty + '<div class="hcw-grid" style="grid-template-columns:' + cols + '"><div class="hcw-hrs">' + hrs + '</div>' + body + '</div>';
  }
  function adChip(a, k){
    if(a.kind === 'wx') return '<button type="button" class="hcw-ad wx" data-ev="' + esc(a.e.id) + '">' + esc(weatherLine(a.e)) + '</button>';
    if(a.kind === 'hol' || a.kind === 'ev'){ var e = a.e; return '<button type="button" class="hcw-ad ' + (a.kind === 'hol' ? 'hol' : 'ev') + '" data-ev="' + esc(e.id) + '"' + (a.kind === 'ev' ? ' style="--bc:' + M.colorOf(e, dark()) + '"' : '') + ' title="' + esc(e.title) + '">' + esc(e.title || TYPE_LABEL[e.type] || 'Event') + '</button>'; }
    var r = a.r; return '<button type="button" class="hcw-ad ' + a.kind + '" data-out="' + k + '" title="' + esc(who(r)) + '">' + (a.kind === 'pend' ? 'Pending: ' : 'Out: ') + esc(who(r)) + '</button>';
  }
  function avatars(ids, max){
    ids = (ids || []).filter(function(x){ return x; });
    if(!ids.length) return '';
    var shown = ids.slice(0, max), more = ids.length - shown.length;
    return '<span class="av">' + shown.map(function(id){ return '<i style="background:' + personColor(id) + '" title="' + esc(names[id] || '') + '">' + esc(M.initials(names[id] || '?')) + '</i>'; }).join('') + (more > 0 ? '<i class="more">+' + more + '</i>' : '') + '</span>';
  }
  function block(e, l, casc){
    var ol = e.type === 'outlook', h = Math.max(l.height - 3, 22), sh = h < 44, under = casc && l.cols > 1 && l.col < l.cols - 1;
    var pos = casc && l.cols > 1 ? 'left:' + l.left + ';width:' + l.width + ';z-index:' + (l.col + 1) : 'left:' + l.left + ';width:' + l.width;
    var faces = !sh && h >= 58 && !under ? avatars(e.people, 3) : '';
    return '<button type="button" class="hq-ev' + (ol ? ' outlook' : '') + (casc && l.col > 0 ? ' casc' : '') + (sh ? ' short' : '') + (h < 72 ? ' one' : '') + '" data-ev="' + esc(e.id) + '" style="background:' + M.colorOf(e, dark()) + ';top:' + l.top + 'px;height:' + h + 'px;' + pos + '" aria-label="' + esc((e.title || 'Event') + ', ' + M.range(l.s, l.e)) + '">'
      + '<b>' + esc(e.title || TYPE_LABEL[e.type] || 'Event') + '</b>' + (sh && !l.clampedStart && !l.clampedEnd ? '' : '<span>' + M.range(l.s, l.e) + '</span>')
      + (ol ? '<span class="oi" title="From Outlook">' + ic('mail', 11) + '</span>' : '') + faces + '</button>';
  }
  // After drawing: narrow blocks drop the time, tight ones shrink, and faces that don't fit go.
  function fit(root){
    root.querySelectorAll('.hq-ev').forEach(function(b){
      if(b.offsetWidth < 84 && !b.classList.contains('casc')) b.classList.add('narrow'); else if(b.offsetWidth < 130) b.classList.add('tight');
      var av = b.querySelector('.av'); if(av && (b.offsetWidth < 84 || b.scrollHeight > b.clientHeight + 1)) av.remove();
    });
  }

  function keyHtml(S){
    var d = dark(), ks = Object.keys(M.PAL).filter(function(k){ return colorNames[k]; });
    var bits = ks.map(function(k){ return '<span><i style="background:' + M.PAL[k][d ? 2 : 1] + '"></i>' + esc(colorNames[k]) + '</span>'; });
    if(meetings.length && isManager()) bits.push('<span>' + ic('mail', 12) + ' From Outlook</span>');
    if(isManager()) bits.push('<button type="button" class="hcw-link" data-cal-names>Name colors</button>');
    return bits.length ? '<div class="hcw-key">' + bits.join('') + '</div>' : '';
  }

  function sideHtml(S){
    var t = today(), mm = S.mm || S.sel, d = M.parse(mm), y = d.getFullYear(), m = d.getMonth();
    var mini = ['M', 'T', 'W', 'T', 'F'].map(function(x){ return '<span class="dw">' + x + '</span>'; }).join('');
    var c = M.monday(M.key(new Date(y, m, 1))), last = M.key(new Date(y, m + 1, 0)), wk0 = S.mon, wk1 = M.addDays(S.mon, 4);
    while(c <= last){ for(var i = 0; i < 5; i++){ var k = M.addDays(c, i), dd = M.parse(k), inWk = k >= wk0 && k <= wk1, has = events.some(function(e){ return e.date === k; });
      mini += '<button type="button" data-mini-day="' + k + '" class="' + (dd.getMonth() !== m ? 'out ' : '') + (k === t ? 'td ' : '') + (inWk && k !== t ? 'wk ' + (i === 0 ? 'f ' : '') + (i === 4 ? 'l' : '') : '') + '" aria-label="' + esc(longDate(k)) + '">' + dd.getDate() + (has ? '<i></i>' : '') + '</button>'; } c = M.addDays(c, 7); }
    var it = dayItems(t, S);
    var tl = it.allday.filter(function(a){ return a.kind !== 'pend'; }).map(function(a){ return '<li><i class="dot ' + a.kind + '"></i><b>' + esc(a.kind === 'wx' ? weatherLine(a.e) : a.e ? a.e.title : 'Out: ' + who(a.r)) + '</b><span>All day</span></li>'; }).join('')
      + it.timed.slice().sort(function(a, b){ return a.s - b.s; }).map(function(x){ return '<li><i class="dot" style="background:' + M.colorOf(x.ev, dark()) + '"></i><b>' + esc(x.ev.title) + '</b><span>' + M.range(x.s, x.e) + '</span></li>'; }).join('');
    var mgr = isManager(), outs = [];
    M.weekDays(S.mon).forEach(function(k){ reqs.forEach(function(r){ if(r.dates.indexOf(k) >= 0) outs.push({ k: k, r: r }); }); });
    var ol = '<li class="none">Nobody’s out this week.</li>';
    if(outs.length) ol = outs.map(function(o){ var dd = M.parse(o.k), r = o.r;
      var tag = !mgr ? '' : r.status === 'pending' ? '<em class="pend">Pending</em>' : r.sick ? '<em>Sick' + (r.usePto ? ', PTO' : '') + '</em>' : '<em>PTO</em>';
      return '<li><b>' + dd.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + dd.getDate() + '</b><span>' + esc(who(r)) + '</span>' + tag + '</li>'; }).join('');
    return '<aside class="hcw-side">'
      + '<div class="hcw-pan"><div class="hcw-mhead"><b class="hcw-mini-mo">' + d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) + '</b><span class="hcw-mnav"><button type="button" data-mini-step="-1" aria-label="Previous month">' + ic('chevron-left', 14) + '</button><button type="button" data-mini-step="1" aria-label="Next month">' + ic('chevron-right', 14) + '</button></span></div><div class="hcw-mini">' + mini + '</div></div>'
      + '<div class="hcw-pan"><h4>Today <button type="button" class="hcw-link" data-cal-viewday>View day</button></h4><ul class="hcw-today">' + (tl || '<li class="none">Nothing planned today.</li>') + '</ul></div>'
      + '<div class="hcw-pan"><h4>Who’s out this week</h4><ul class="hcw-outs">' + ol + '</ul></div>'
      + '<div class="hcw-pan hcw-cals"><h4>Calendars</h4><label><input type="checkbox" data-cal-src="co"' + (S.co ? ' checked' : '') + '> Company events</label>'
      + '<label' + (mgr && meetingsOn ? '' : ' hidden') + '><input type="checkbox" data-cal-src="ol"' + (S.ol ? ' checked' : '') + '> My Outlook</label></div>'
      + '</aside>';
  }

  function monthHtml(S){
    var d = M.parse(S.sel), y = d.getFullYear(), m = d.getMonth(), t = today();
    var h = '<div class="hcw-mon">' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(function(x){ return '<span class="dw">' + x + '</span>'; }).join('');
    var c = M.monday(M.key(new Date(y, m, 1))), last = M.key(new Date(y, m + 1, 0));
    while(c <= last){ for(var i = 0; i < 5; i++){ var k = M.addDays(c, i), dd = M.parse(k), it = dayItems(k, S);
      var rows = it.allday.map(function(a){ return { cls: a.kind, t: a.kind === 'wx' ? weatherLine(a.e) : a.e ? a.e.title : (a.kind === 'pend' ? 'Pending: ' : 'Out: ') + who(a.r), bg: a.kind === 'ev' ? M.colorOf(a.e, dark()) : '' }; })
        .concat(it.timed.slice().sort(function(a, b){ return a.s - b.s; }).map(function(x){ return { cls: 'ev', t: t12(x.s) + ' ' + x.ev.title, bg: M.colorOf(x.ev, dark()) }; }));
      h += '<button type="button" class="hcw-md' + (k === t ? ' td' : '') + (dd.getMonth() !== m ? ' ot' : '') + '" data-mday="' + k + '" aria-label="' + esc(longDate(k)) + (rows.length ? ', ' + rows.length + ' item' + (rows.length === 1 ? '' : 's') : '') + '"><b>' + dd.getDate() + '</b>'
        + rows.slice(0, 3).map(function(x){ return '<span class="hcw-mc ' + x.cls + '"' + (x.bg ? ' style="background:' + x.bg + '"' : '') + '>' + esc(x.t) + '</span>'; }).join('')
        + (rows.length > 3 ? '<span class="hcw-mm">+' + (rows.length - 3) + ' more</span>' : '') + '</button>'; }
      c = M.addDays(c, 7); }
    return h + '</div>';
  }

  // ---------- pop-out ----------
  function timeOpts(v){ var o = '', seen = false; for(var m = H0 * 60; m <= H1 * 60; m += 15){ if(m === v) seen = true; o += '<option value="' + m + '"' + (m === v ? ' selected' : '') + '>' + t12(m) + '</option>'; } if(!seen) o = '<option value="' + v + '" selected>' + t12(v) + '</option>' + o; return o; }
  function openPop(root, btn, html, quiet){
    var p = root.querySelector('.hcw-pop'); if(!p) return;
    p.innerHTML = html; p.hidden = false; p.__for = btn.getAttribute('data-ev') || btn.getAttribute('data-out') || '';
    var cr = root.getBoundingClientRect(), br = btn.getBoundingClientRect(), pw = Math.min(300, cr.width - 24);
    p.style.width = pw + 'px';
    var x = br.right - cr.left + 8; if(x + pw > cr.width - 12) x = br.left - cr.left - pw - 8; if(x < 12) x = Math.max(12, (cr.width - pw) / 2);
    p.style.left = x + 'px'; p.style.top = Math.max(12, Math.min(br.top - cr.top, cr.height - p.offsetHeight - 12)) + 'px';
    var f = p.querySelector('[data-cal-x]'); if(f && !quiet) try{ f.focus({ preventScroll: true }); }catch(e){}
    document.addEventListener('pointerdown', outside, true);
  }
  function closePops(){ document.querySelectorAll('.hcw-pop').forEach(function(p){ p.hidden = true; }); document.querySelectorAll('.hq-slot').forEach(function(s){ s.remove(); }); document.removeEventListener('pointerdown', outside, true); }
  function outside(e){ if(!(e.target.closest && (e.target.closest('.hcw-pop') || e.target.closest('.hq-ev') || e.target.closest('.hcw-ad') || e.target.closest('.sa-dialog')))) closePops(); }
  function popHead(editable){ return '<span class="hcw-ph">' + (editable ? '<button type="button" data-cal-edit aria-label="Edit" title="Edit">' + ic('edit', 16) + '</button>' : '') + '<button type="button" data-cal-x aria-label="Close" title="Close">' + ic('x', 16) + '</button></span>'; }
  function row(icon, html){ return '<div class="hcw-row">' + ic(icon, 15) + '<span>' + html + '</span></div>'; }
  function evPop(e){
    var mgr = isManager(), ol = e.type === 'outlook', t = M.evTimes(e), editable = mgr && !ol;
    if(e.type === 'weather'){
      return popHead(false) + '<h4>' + esc(weatherLine(e)) + '</h4>' + row('calendar-event', esc(longDate(e.date))) + row('cloud-rain', esc((e.reasonLabel || 'Weather') + (e.calledBy ? ', called by ' + first(e.calledBy) : '')))
        + (e.note ? row('document', esc(e.note)) : '') + (mgr ? '<div class="hcw-acts"><button type="button" class="hcw-del" data-cal-del="' + esc(e.id) + '">Delete weather call</button></div>' : '');
    }
    var times = t.allDay || e.type === 'holiday' ? row('clock-hour-4', 'All day')
      : editable ? '<div class="hcw-tr"><select data-time="start" aria-label="Starts">' + timeOpts(t.s) + '</select><select data-time="end" aria-label="Ends">' + timeOpts(t.e) + '</select></div>'
      : '<div class="hcw-tr"><span class="ro">' + t12(t.s) + '</span><span class="ro">' + t12(t.e) + '</span></div>';
    var ppl = (e.people || []).filter(function(x){ return x; });
    var key = M.colorKey(e);
    return popHead(editable) + '<h4>' + esc(e.title || TYPE_LABEL[e.type] || 'Event') + '</h4>' + row('calendar-event', esc(longDate(e.date))) + times
      + (ol && e.joinUrl ? row('messages', '<a href="' + esc(e.joinUrl) + '" target="_blank" rel="noopener">Join Teams meeting</a>') : '')
      + (e.place ? row('map-point', esc(e.place)) : '') + (e.note ? row('document', esc(e.note)) : '')
      + '<div class="hcw-tags"><span class="hcw-tag" style="background:' + M.colorOf({ type: e.type }, dark()) + '">' + esc(TYPE_LABEL[e.type] || 'Event') + '</span><span class="hcw-tag slate">' + (ol ? (e.mine ? 'Only you' : 'Shared with you') : ppl.length ? ppl.length + ' going' : 'Everyone') + '</span></div>'
      + (ppl.length ? '<div class="hcw-ppl">' + ppl.map(function(id){ return '<i style="background:' + personColor(id) + '" title="' + esc(names[id] || '') + '">' + esc(M.initials(names[id] || '?')) + '</i>'; }).join('') + '</div>' : '')
      + ((editable || (ol && mgr)) ? '<div class="hcw-cl">Color ' + (ol ? '(only you see it)' : '(everyone sees it)') + '</div><div class="hq-sws">' + Object.keys(M.PAL).map(function(k){ return '<button type="button" class="hq-sw" data-sw="' + k + '" style="--sw:' + M.PAL[k][1] + ';--swd:' + M.PAL[k][2] + '" aria-pressed="' + (k === key) + '" aria-label="' + esc(swName(k)) + '" title="' + esc(swName(k)) + '"></button>'; }).join('') + '</div><div class="hq-sw-name">' + esc(swName(key)) + '</div>' : '')
      + (editable ? '<div class="hcw-note" hidden><textarea rows="2" maxlength="200" placeholder="Add a note">' + esc(e.note || '') + '</textarea></div><button type="button" class="hcw-wide" data-cal-note>Add a note for the team</button>' : '')
      + (ol && mgr && e.webLink ? '<a class="hcw-wide" href="' + esc(e.webLink) + '" target="_blank" rel="noopener">Open in Outlook</a>' : '');
  }
  function outPop(k){
    var mgr = isManager(), out = reqs.filter(function(r){ return r.dates.indexOf(k) >= 0; });
    return popHead(false) + '<h4>' + out.length + ' out</h4>' + row('calendar-event', esc(longDate(k)))
      + '<ul class="hcw-outs">' + out.map(function(r){ return '<li><span>' + esc(who(r)) + '</span>' + (!mgr ? '' : r.status === 'pending' ? '<em class="pend">Pending</em>' : r.sick ? '<em>Sick</em>' : '<em>PTO</em>') + '</li>'; }).join('') + '</ul>';
  }
  // HubDB.list adds createdBy and ts; they aren't part of the stored record.
  function clean(e){ var c = Object.assign({}, e); delete c.createdBy; delete c.ts; return c; }
  async function saveEv(root, id, patch){
    var e = events.filter(function(x){ return x.id === id; })[0];
    if(!e){ return saveMeeting(root, id, patch); }
    var next = clean(Object.assign({}, e, patch));
    try{ await HubDB.put('hub_calendar_events', id, next); }
    catch(err){ if(window.hhNotice) hhNotice('Couldn’t save it: ' + (err && err.message || '')); return; }
    events = events.map(function(x){ return x.id === id ? next : x; });
    renderAll();
    if(window.hhReloadCompanyEvents) try{ window.hhReloadCompanyEvents(); }catch(x){}
  }
  async function removeEv(id){
    try{ await HubDB.remove('hub_calendar_events', id); }catch(err){ if(window.hhNotice) hhNotice('Couldn’t delete it: ' + (err && err.message || '')); return false; }
    events = events.filter(function(x){ return x.id !== id; }); renderAll();
    if(window.hhReloadCompanyEvents) try{ window.hhReloadCompanyEvents(); }catch(x){}
    return true;
  }
  // Meeting colors are the owner's own (hub_meeting_set_color, added with the Schedule step). Times come from Outlook.
  async function saveMeeting(root, id, patch){
    var m = meetings.filter(function(x){ return x.id === id; })[0]; if(!m || !patch.color) return;
    var r = await HubDB.client.rpc('hub_meeting_set_color', { p_id: id, p_color: patch.color });
    if(r && r.error){ if(window.hhNotice) hhNotice('Couldn’t save the color: ' + (r.error.message || '')); return; }
    m.color = patch.color; renderAll();
  }


  // ---------- names dialog ----------
  function namesDialog(){
    var d = $('hq-calnames-dlg');
    if(!d){ d = document.createElement('div'); d.id = 'hq-calnames-dlg'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    var dk = dark();
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="hq-calnames-t"><div class="sa-dialog-head"><h5 id="hq-calnames-t">Name your colors</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>'
      + '<form class="sa-dialog-body" novalidate><p class="sa-help">Names show as the calendar legend so everyone knows what each color means. Leave one blank to keep it unnamed.</p>'
      + Object.keys(M.PAL).map(function(k){ return '<label class="hcw-nm"><i style="background:' + M.PAL[k][dk ? 2 : 1] + '"></i><input class="field-input" data-nk="' + k + '" value="' + esc(colorNames[k] || '') + '" placeholder="' + esc(M.PAL[k][0]) + '" maxlength="30" aria-label="' + esc(M.PAL[k][0]) + '"></label>'; }).join('')
      + '<div class="sb-dialog-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary" data-save>Save</button></div></form></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    d.querySelector('form').onsubmit = async function(e){
      e.preventDefault();
      var next = {}; d.querySelectorAll('[data-nk]').forEach(function(i){ var v = i.value.trim(); if(v) next[i.getAttribute('data-nk')] = v; });
      var r = await HubDB.client.from('hub_calendar_settings').update({ color_names: next, updated_at: new Date().toISOString(), updated_by: me().uid || null }).eq('id', 1);
      if(r && r.error){ if(window.hhNotice) hhNotice('Couldn’t save the names: ' + (r.error.message || '')); return; }
      colorNames = next; api.colorNames = next; close(); renderAll();
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var i = d.querySelector('input'); if(i) i.focus(); }, 60);
  }

  // ---------- clicks ----------
  function slotTile(col, min){
    document.querySelectorAll('.hq-slot').forEach(function(s){ s.remove(); });
    var t = document.createElement('button'); t.type = 'button'; t.className = 'hq-slot'; t.setAttribute('data-slot', col.getAttribute('data-col') + '|' + min);
    t.setAttribute('aria-label', 'Add an event at ' + t12(min)); t.style.top = ((min - H0 * 60) / 60 * HPX) + 'px'; t.style.height = (HPX - 3) + 'px';
    t.innerHTML = '<span>' + ic('plus', 16) + '</span>'; col.appendChild(t);
  }
  document.addEventListener('click', async function(e){
    var root = e.target.closest && e.target.closest('.hq-cal-card'); if(!root || !root.__cal) return;
    var S = st(root), b = e.target.closest('button, input[data-cal-src]');
    if(!b){
      var col = e.target.closest('.hcw-col');
      if(col && isManager() && !e.target.closest('.hcw-pop')){
        closePops();
        var r = col.getBoundingClientRect(), m = H0 * 60 + Math.floor((e.clientY - r.top) / (HPX / 2)) * 30;
        slotTile(col, Math.max(H0 * 60, Math.min(m, H1 * 60 - 60)));
      }
      return;
    }
    if(b.matches('input')) return;
    var a;
    if((a = b.getAttribute('data-slot'))){ var parts = a.split('|'); b.remove(); if(window.addCompanyEvent) window.addCompanyEvent({ date: parts[0], start: hm(+parts[1]) }); return; }
    if(b.closest('.hcw-pop')){
      var pop = b.closest('.hcw-pop'), id = pop.__for;
      if(b.hasAttribute('data-cal-x')){ closePops(); return; }
      if(b.hasAttribute('data-cal-edit')){ closePops(); if(window.addCompanyEvent) window.addCompanyEvent({ id: id }); return; }
      if((a = b.getAttribute('data-sw'))){ await saveEv(root, id, { color: a }); return; }
      if(b.hasAttribute('data-cal-note')){
        var box = pop.querySelector('.hcw-note');
        if(box.hidden){ box.hidden = false; b.textContent = 'Save note'; var ta = box.querySelector('textarea'); ta.focus(); return; }
        await saveEv(root, id, { note: box.querySelector('textarea').value.trim() }); closePops(); return;
      }
      if((a = b.getAttribute('data-cal-del'))){
        var ev = findEv(a); if(!ev || !isManager()) return;
        var what = ev.type === 'weather' ? 'the weather call on ' + longDate(ev.date) : '“' + (ev.title || 'this event') + '”';
        if(!await hqConfirm('Delete ' + what + '? It comes off everyone’s calendar.')) return;
        b.disabled = true;
        if(!await removeEv(a)){ b.disabled = false; return; }
        closePops();
        return;
      }
      return;
    }
    if((a = b.getAttribute('data-ev'))){ var ev2 = findEv(a); if(ev2) openPop(root, b, evPop(ev2)); return; }
    if((a = b.getAttribute('data-out'))){ openPop(root, b, outPop(a)); return; }
    closePops();
    if((a = b.getAttribute('data-day'))){ S.sel = a; S.mon = M.monday(a); S.mm = null; render(root); return; }
    if((a = b.getAttribute('data-mini-day'))){ if(weekend(a)) return; S.sel = a; S.mon = M.monday(a); S.mm = null; if(S.view === 'month') S.view = 'week'; render(root); return; }
    if((a = b.getAttribute('data-mday'))){ S.sel = a; S.mon = M.monday(a); S.view = 'day'; render(root); return; }
    if((a = b.getAttribute('data-mini-step'))){ var d0 = M.parse(S.mm || S.sel); S.mm = M.key(new Date(d0.getFullYear(), d0.getMonth() + Number(a), 1)); render(root); return; }
    if((a = b.getAttribute('data-cal-view'))){ S.view = a; render(root); return; }
    if((a = b.getAttribute('data-cal-step'))){
      var s = Number(a);
      if(S.view === 'day'){ var k = M.addDays(S.sel, s); while(weekend(k)) k = M.addDays(k, s); S.sel = k; S.mon = M.monday(k); }
      else if(S.view === 'month'){ var dm = M.parse(S.sel); S.sel = workday(M.key(new Date(dm.getFullYear(), dm.getMonth() + s, 1))); S.mon = M.monday(S.sel); }
      else { S.mon = M.addDays(S.mon, 7 * s); var t0 = today(); S.sel = S.mon <= t0 && t0 <= M.addDays(S.mon, 4) ? t0 : S.mon; }
      S.mm = null; render(root); return;
    }
    if(b.hasAttribute('data-cal-today')){ S.sel = workday(today()); S.mon = M.monday(S.sel); S.mm = null; if(S.view === 'month') S.view = 'week'; render(root); return; }
    if(b.hasAttribute('data-cal-viewday')){ S.sel = workday(today()); S.mon = M.monday(S.sel); S.view = 'day'; S.mm = null; render(root); return; }
    if(b.hasAttribute('data-cal-open')){ if(window.goTo) window.goTo('calendar'); return; }
    if(b.hasAttribute('data-cal-add')){ if(window.addCompanyEvent) window.addCompanyEvent({ date: S.sel, start: '09:00' }); return; }
    if(b.hasAttribute('data-cal-wx')){ if(window.callWeatherDay) window.callWeatherDay(); return; }
    if(b.hasAttribute('data-cal-names')){ if(isManager()) namesDialog(); return; }
  });
  document.addEventListener('change', function(e){
    var i = e.target; if(!i || !i.closest) return;
    var root = i.closest('.hq-cal-card'); if(!root || !root.__cal) return;
    if(i.hasAttribute('data-cal-src')){ st(root)[i.getAttribute('data-cal-src')] = i.checked; render(root); return; }
    if(i.hasAttribute('data-time')){
      var pop = i.closest('.hcw-pop'), id = pop.__for, sel = pop.querySelectorAll('select[data-time]'), s = +sel[0].value, en = +sel[1].value;
      if(en <= s){ if(i.getAttribute('data-time') === 'start') en = s + 30; else { if(window.hhNotice) hhNotice('End time has to be after the start.'); return; } }
      saveEv(root, id, { start: hm(s), end: hm(en), allDay: false });
    }
  });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && document.querySelector('.hcw-pop:not([hidden])')) closePops(); });
  var rz = 0, wasPhone = null;
  window.addEventListener('resize', function(){ clearTimeout(rz); rz = setTimeout(function(){ var p = phone(); if(p !== wasPhone){ wasPhone = p; renderAll(); } }, 150); });

  // The Calendar page shows the same calendar, full size; it loads when opened.
  function watchPage(){
    var scr = $('calendar'); if(!scr || scr.__calWatch) return; scr.__calWatch = true;
    new MutationObserver(function(){ var on = scr.classList.contains('active'); if(on && !scr.__calOn){ if(loaded) renderAll(); load(); } scr.__calOn = on; }).observe(scr, { attributes: true, attributeFilter: ['class'] });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchPage); else watchPage();
  // Phones: managers add an event from the main button on the Calendar page.
  (function fab(n){ if(window.hhFab) window.hhFab('calendar', { label: 'Event', icon: 'plus', show: isManager, run: function(){ var c = document.querySelector('#calendar .hq-cal-card'), S = c && !c.__react && st(c); if(window.addCompanyEvent) window.addCompanyEvent({ date: api.sel || (S ? S.sel : today()), start: '09:00' }); } }); else if(n < 40) setTimeout(function(){ fab(n + 1); }, 100); })(0);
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
  var api = window.hqCal = { renderAll: renderAll, reload: load, colorNames: colorNames,
    // The newest copy of a stored event (the one the pop-out writes to), for the edit form.
    event: function(id){ var e = events.filter(function(x){ return x.id === id; })[0]; return e ? clean(e) : null; },
    // For the React page: what is loaded right now (read only), and the same saves the pop-out here makes.
    data: function(){ return { loaded: loaded, failed: failed && !loaded, events: events, reqs: reqs, meetings: meetings, meetingsOn: meetingsOn, names: names, colorNames: colorNames }; },
    save: function(id, patch){ return saveEv(null, id, patch); }, remove: removeEv, nameColors: function(){ if(isManager()) namesDialog(); },
    weatherLine: weatherLine, typeLabel: TYPE_LABEL, sel: '' };
  // Block colors are set inline from the theme, so redraw when it changes.
  document.addEventListener('hh-theme-change', function(){ if(loaded) renderAll(); });
})();
