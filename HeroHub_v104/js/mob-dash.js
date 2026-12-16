// Hero HQ phone dashboard (under 1024 px; css/mob-dash.css). Replaces the old phone home sections with:
//  Techs and sales, before Start my day: a blue hero with the morning checklist (truck inspected this week, gear
//    checked out, Start my day), the week strip, the chosen day's timeline (company calendar + who's off), then
//    At a glance: the Weather card (js/weather-card.js), leaderboard rank and the My upsells trend.
//  Techs on the clock: the hero becomes a live clock and day bar with End my day; "Up next" lists the rest of today;
//    At a glance: checks to hand in, shout outs this week and My upsells.
//  Managers and admins: a dark hero with how their board is moving this week and the one item that most needs them,
//    then Checks to collect (Mark received), Gear for tomorrow (only when there are requests), Recent quotes and the
//    team upsell goal.
// Everything is read from tables and caches the other screens already use; nothing new is stored. Jobs live in
// ServiceMinder, so none are shown. Laptops and desktops keep the desktop dashboard (js/dash-desk.js).
(function(){
  'use strict';
  var PHONE = '(max-width: 1023px)';
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; }
  function me(){ return window.authUser || {}; }
  function db(){ return window.HubDB && window.HubDB.client; }
  function norm(v){ return String(v || '').trim().toLowerCase(); }
  function isMgr(){ var r = norm(me().role); return r === 'manager' || r === 'admin'; }
  function ymd(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ if(typeof window.assetToday === 'function') try{ return window.assetToday(); }catch(e){} return ymd(new Date()); }
  function dayOf(key){ var p = String(key).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(key, n){ var d = dayOf(key); d.setDate(d.getDate() + n); return ymd(d); }
  function money(n){ return '$' + Math.round(Number(n || 0)).toLocaleString('en-US'); }
  function kmoney(n){ n = Number(n || 0); return n >= 10000 ? '$' + (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : money(n); }
  function plural(n, a, b){ return n + ' ' + (n === 1 ? a : (b || a + 's')); }
  function initials(n){ return String(n || '').trim().split(/\s+/).map(function(p){ return p.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?'; }
  function first(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }
  function hm(ts){ return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function hm24(s){ if(!s) return ''; var p = String(s).split(':'), h = +p[0], m = +p[1] || 0; return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' AM' : ' PM'); }
  // Timeline times, as in the approved Home: 7:30, 12:30, but 6 PM on the hour.
  function tlTime(s){ var p = String(s).split(':'), h = +p[0], m = +p[1] || 0; return m ? (h % 12 || 12) + ':' + String(m).padStart(2, '0') : (h % 12 || 12) + (h < 12 ? ' AM' : ' PM'); }
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var TINTS = ['#CFE5F6', '#FBE4D6', '#DCF2E8', '#FAF0CC', '#DCEBF7'];
  function tint(s){ var h = 0; s = String(s || ''); for(var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return TINTS[h % TINTS.length]; }
  function go(screen, then){
    if(typeof window.hubSwitchTab === 'function') try{ window.hubSwitchTab('operations'); }catch(e){}
    setTimeout(function(){ if(typeof window.goTo === 'function') window.goTo(screen); if(then) setTimeout(then, 250); }, 120);
  }
  function snack(m, o){ if(window.hhSnack) window.hhSnack(m, o || {}); else if(window.pwShowToast) window.pwShowToast(m); }
  function phone(){ try{ return window.matchMedia(PHONE).matches; }catch(e){ return false; } }
  // Wide phones (a foldable's inner screen): two cards across the top, each with a corner cut out of it (the account
  // button in the left one, search and the bell in the right one), then two columns.
  var WIDE = '(min-width: 720px) and (max-width: 1023px)', W = false;
  function wideNow(){ try{ return window.matchMedia(WIDE).matches; }catch(e){ return false; } }

  // ---------- data ----------
  var S = { day: null, pw: null, insp: null, cal: null, off: null, lb: null, ups: null, goal: null, recog: null, quotes: null, board: null, at: 0 };
  async function safe(p){ try{ return await p; }catch(e){ return null; } }
  function getMap(t, o){ return window.HubDB && window.HubDB.getMap ? window.HubDB.getMap(t, o || {}) : Promise.resolve({}); }
  function vals(m){ return m ? Object.keys(m).map(function(k){ var r = m[k]; if(r && !r.id) r.id = k; return r; }) : []; }
  function mine(r){ var u = me(); return (r.staff_id && r.staff_id === u.uid) || (!r.staff_id && norm(r.employee) === norm(u.username)); }

  // Start my day state: the newest Start today with no End after it on the same truck.
  function shift(){
    var t = today(), rows = (S.pw || []).filter(function(r){ return r && r.date === t && mine(r); }).sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); });
    var start = rows.filter(function(r){ return r.type === 'Start'; })[0] || null;
    if(!start) return { state: 'none' };
    var end = rows.filter(function(r){ return r.type === 'End' && (r.ts || 0) > (start.ts || 0) && (!r.truck || !start.truck || r.truck === start.truck); })[0];
    return { state: end ? 'ended' : 'on', start: start, end: end || null };
  }
  function lastTruck(){
    try{ if(typeof window.hhMyTruck === 'function'){ var t = window.hhMyTruck(me().uid, me().username); if(t && t.truck) return t.truck; } }catch(e){}
    var r = (S.pw || []).filter(function(x){ return x && x.truck && mine(x); }).sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); })[0];
    return r ? r.truck : '';
  }
  function myGear(){
    try{ if(typeof window.assetBuildInventory === 'function') return window.assetBuildInventory().filter(function(a){ return a.status === 'Checked Out' && norm(a.employee) === norm(me().username); }); }catch(e){}
    return (window.hqTodayData && window.hqTodayData.mine) || [];
  }
  function truckInspected(truck){
    if(!truck || !window.hqTruckWeek || typeof window.hqTruckWeek.compute !== 'function') return false;
    try{ var w = window.hqTruckWeek.compute([{ name: truck }], vals(S.insp), S.pw || [], today())[0]; return !!w && ['done', 'late', 'failed'].indexOf(w.key) >= 0; }catch(e){ return false; }
  }

  async function loadCommon(){
    var c = db(); if(!c) return;
    var t = today(), mon = monday(t), weekEnd = addDays(mon, 6);
    var res = await Promise.all([
      safe(getMap('hub_pw_logs', { limit: 120 })),
      safe(getMap('hub_truck_inspections', { limit: 200 })),
      safe(window.HubDB.list ? window.HubDB.list('hub_calendar_events') : null),
      safe(c.rpc('hub_team_time_off', { p_from: mon, p_to: weekEnd })),
      safe(c.rpc('hub_upsell_goal', { p_month: t.slice(0, 7) }))
    ]);
    S.pw = vals(res[0]); S.insp = res[1] || {};
    S.cal = Array.isArray(res[2]) ? res[2] : vals(res[2]);
    S.off = res[3] && !res[3].error ? (res[3].data || []) : (S.off || []);
    var g = res[4] && !res[4].error ? res[4].data : null; S.goal = Array.isArray(g) ? g[0] : g;
  }
  async function loadTech(){
    var c = db(); if(!c) return;
    var res = await Promise.all([
      safe(window.hqPoints && window.hqPointRange ? (function(r){ return window.hqPoints(r.from, r.to); })(window.hqPointRange('month')) : null),
      safe(c.from('hub_upsells').select('id, data, created_by, created_at').order('created_at', { ascending: false }).limit(1000)),
      safe(getMap('hub_recognition', { limit: 300 }))
    ]);
    S.pts = Array.isArray(res[0]) ? res[0] : (S.pts || []);
    S.ups = res[1] && !res[1].error ? (res[1].data || []).map(function(r){ var x = Object.assign({}, r.data || {}); x.by = r.created_by; x.at = r.created_at; return x; }) : (S.ups || []);
    S.recog = vals(res[2]);
  }
  async function loadMgr(){
    var c = db(); if(!c) return;
    // Recent quotes: the same list as the desktop widget (js/calc.js hqRecentQuotes).
    var res = await Promise.all([loadBoard(), safe(window.hqRecentQuotes ? window.hqRecentQuotes() : null)]);
    S.quotes = Array.isArray(res[1]) ? res[1] : (S.quotes || []);
    if(W){   // the inner screen's team upsells card needs every upsell, not only mine
      var u = await safe(c.from('hub_upsells').select('id, data, created_by, created_at').order('created_at', { ascending: false }).limit(1000));
      if(u && !u.error) S.ups = (u.data || []).map(function(r){ var x = Object.assign({}, r.data || {}); x.by = r.created_by; x.at = r.created_at; return x; });
    }
  }

  // Board items assigned to me: open ones by status, plus the ones finished this week.
  async function loadBoard(){
    var c = db(), uid = me().uid, mon = monday(today());
    try{
      var res = await Promise.all([
        c.from('hub_boards').select('id, name, archived'),
        c.from('hub_board_columns').select('id, board_id, builtin, type, settings, pos'),
        c.from('hub_board_items').select('id, board_id, title, vals, done_at, updated_at').is('done_at', null).limit(3000),
        c.from('hub_board_items').select('id, board_id, title, vals, done_at, updated_at').gte('done_at', dayOf(mon).toISOString()).limit(1000)
      ]);
      res.forEach(function(r){ if(r.error) throw r.error; });
      var boards = {}; (res[0].data || []).forEach(function(b){ if(!b.archived) boards[b.id] = { id: b.id, name: b.name, cols: [] }; });
      (res[1].data || []).forEach(function(col){ var b = boards[col.board_id]; if(b) b.cols.push(col); });
      Object.keys(boards).forEach(function(id){
        var b = boards[id], by = function(k){ return b.cols.filter(function(x){ return x.builtin === k; })[0] || null; };
        b.st = by('status'); b.pr = by('priority'); b.du = by('due');
        b.person = b.cols.filter(function(x){ return x.type === 'person'; }).sort(function(x, y){ return (x.pos || 0) - (y.pos || 0); })[0] || null;
      });
      function label(col, v){ var ls = (col && col.settings && col.settings.labels) || []; for(var i = 0; i < ls.length; i++) if(ls[i].id === v) return ls[i]; return null; }
      var t = today(), out = { done: 0, working: 0, stuck: 0, todo: 0, items: [] };
      var seen = {};
      (res[2].data || []).concat(res[3].data || []).forEach(function(it){
        if(seen[it.id]) return; seen[it.id] = 1;
        var b = boards[it.board_id]; if(!b) return;
        var v = it.vals || {}, who = b.person ? v[b.person.id] : null;
        var whos = Array.isArray(who) ? who : [who]; if(whos.indexOf(uid) < 0) return;
        var st = label(b.st, b.st && v[b.st.id]);
        if(it.done_at || (st && st.done)){ out.done++; return; }
        var nm = st ? String(st.name || '') : '';
        if(!st) out.todo++; else if(/stuck|blocked/i.test(nm)) out.stuck++; else if(/not started|to ?do|new/i.test(nm)) out.todo++; else out.working++;
        var pr = label(b.pr, b.pr && v[b.pr.id]), due = b.du ? v[b.du.id] : null;
        if(due && typeof due === 'object') due = due.date || due.value || null;
        due = typeof due === 'string' ? due.slice(0, 10) : null;
        out.items.push({ id: it.id, title: it.title, board: b.name, pri: pr ? String(pr.name || '') : '', due: due, late: !!(due && due < t), stuck: /stuck|blocked/i.test(nm) });
      });
      out.items.sort(function(a, b){ return (b.late - a.late) || (priRank(a.pri) - priRank(b.pri)) || (b.stuck - a.stuck) || String(a.due || '9').localeCompare(String(b.due || '9')); });
      S.board = out;
    }catch(e){ console.warn('Hero HQ: phone dashboard could not read the board', e); S.board = S.board || { done: 0, working: 0, stuck: 0, todo: 0, items: [], failed: true }; }
  }
  function priRank(p){ var i = ['urgent', 'high', 'medium', 'low'].indexOf(norm(p)); return i < 0 ? 4 : i; }
  function monday(key){ var d = dayOf(key), w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return ymd(d); }

  // ---------- pieces ----------
  function notch(){
    var n = 0; try{ n = window.hhNotify && typeof window.hhNotify.unread === 'function' ? window.hhNotify.unread() : 0; }catch(e){}
    return '<div class="md-notch"><button type="button" class="md-rb" data-md="search" aria-label="Search">' + ic('search', 20) + '</button>' +
      '<button type="button" class="md-rb" data-md="bell" aria-label="Notifications' + (n ? ', ' + n + ' unread' : '') + '">' + ic('bell', 20) + (n ? '<i class="md-dot"></i>' : '') + '</button></div>';
  }
  function who(title, sub){
    var u = me(), name = u.username || u.displayName || '';
    var av = '<button type="button" class="md-av" data-md="account" aria-haspopup="menu" aria-expanded="false" aria-label="Account and settings">' + esc(initials(name)) + '</button>';
    if(W) return '<div class="md-lnotch">' + av + '</div><div class="md-who is-w"><div><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></div></div>';
    return '<div class="md-who">' + av + '<div><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></div></div>';
  }
  function sh(title, link, act){ return '<div class="md-sh"><h3>' + esc(title) + '</h3>' + (link ? '<button type="button" data-md="' + act + '">' + esc(link) + '</button>' : '') + '</div>'; }
  function goArrow(){ return '<span class="md-go" aria-hidden="true">' + ic('chevron-right', 15) + '</span>'; }

  function heroTechBefore(sh0){
    var truck = lastTruck(), gear = myGear(), insp = truckInspected(truck);
    var steps = [['Truck inspected', insp], ['Gear checked out', gear.length > 0], ['Start My Day', false]];
    var done = steps.filter(function(s){ return s[1]; }).length, next = steps.filter(function(s){ return !s[1]; })[0];
    var pill = sh0.state === 'ended' ? '<span class="md-spill"><i></i>Day ended at ' + esc(hm(sh0.end.ts)) + '</span>' : '<span class="md-spill"><i></i>Not started yet</span>';
    return '<section class="md-hero" aria-label="Morning checklist">' + (W ? '' : notch()) + who(dateLine(), truck ? truck + ' today' : first(me().username)) + pill +
      '<div class="md-htitle">Morning checklist</div><div class="md-segs" role="img" aria-label="' + done + ' of ' + steps.length + ' done">' +
      steps.map(function(s){ return '<b' + (s[1] ? ' class="on"' : '') + '></b>'; }).join('') + '</div>' +
      '<div class="md-segl"><span>' + done + ' of ' + steps.length + ' done</span><span>' + esc(next ? 'Next: ' + next[0] : '') + '</span></div>' +
      '<button type="button" class="md-hbtn" data-md="start">' + ic('sunrise', 20) + 'Start my day</button></section>';
  }
  function dateLine(){ return new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }); }
  function heroClock(sh0){
    var st = sh0.start, t0 = new Date(st.ts), dayS = new Date(t0); dayS.setHours(Math.min(7, t0.getHours()), 0, 0, 0);
    var dayE = new Date(dayS); dayE.setHours(Math.max(17, new Date().getHours() + 1), 0, 0, 0);
    var span = dayE - dayS, l = Math.max(0, (t0 - dayS) / span * 100), w = Math.max(1, (Date.now() - t0) / span * 100), now = Math.min(99.5, l + w);
    var hrs = st.start != null && st.start !== '' ? Number(st.start).toLocaleString('en-US') + ' hours' : '';
    var marks = [dayS, new Date(+dayS + span / 3), new Date(+dayS + span * 2 / 3), dayE].map(function(d){ return d.toLocaleTimeString([], { hour: 'numeric' }); });
    return '<section class="md-hero" aria-label="On the clock">' + (W ? '' : notch()) + who(me().username || '', [st.truck, hrs].filter(Boolean).join(', ') || dateLine()) +
      '<span class="md-spill is-live"><i></i>On the clock since ' + esc(hm(st.ts)) + '</span>' +
      '<div class="md-clock" data-md-clock="' + st.ts + '" aria-live="off">' + clockText(st.ts) + '</div>' +
      '<div class="md-tl" aria-hidden="true"><b style="left:' + l.toFixed(1) + '%;width:' + w.toFixed(1) + '%"></b><span class="now" style="left:' + now.toFixed(1) + '%"></span></div>' +
      '<div class="md-tlx" aria-hidden="true">' + marks.map(function(m){ return '<span>' + esc(m) + '</span>'; }).join('') + '</div>' +
      '<button type="button" class="md-hbtn" data-md="end">' + ic('sunset', 20) + 'End my day</button></section>';
  }
  function clockText(ts){ var s = Math.max(0, Math.floor((Date.now() - ts) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h + ':' + String(m).padStart(2, '0') + '<span>:' + String(s % 60).padStart(2, '0') + '</span>'; }

  function onDot(uid, name){ return window.hqOnline ? window.hqOnline.dot(uid, name) : ''; }
  function heroMgr(sh0){
    var b = S.board, sub = first(me().username) + '\u2019s board', body;
    var onl = window.hqOnline ? window.hqOnline.faces('is-hero') : '';
    function brow(t){ return onl ? '<div class="md-brow"><div class="md-blabel">' + t + '</div>' + onl + '</div>' : '<div class="md-blabel">' + t + '</div>'; }
    if(!b) body = brow('This week') + '<div class="md-htitle" style="margin-top:4px">Loading…</div>';
    else {
      var total = b.done + b.working + b.stuck + b.todo;
      var parts = [['Done', b.done, '#5EE3A1'], ['Working', b.working, '#3FA2E8'], ['Stuck', b.stuck, '#FF6B55'], ['Not started', b.todo, 'rgba(255,255,255,.35)']];
      body = brow('This week') +
        (b.failed || total ? '<div class="md-htitle" style="margin-top:4px">' + (b.failed ? 'Couldn\u2019t load your board' : b.done + ' of ' + total + ' done') + '</div>'
          : '<div class="md-htitle is-calm">You\u2019re all clear</div><div class="md-hsub">Nothing is assigned to you right now.</div>') +
        (total ? '<div class="md-sbar is-one" role="img" aria-label="' + b.done + ' of ' + total + ' done"><b style="flex:' + b.done + ';background:#5EE3A1"></b><b style="flex:' + (total - b.done) + ';background:rgba(255,255,255,.14)"></b></div>' +
          '<div class="md-lg is-text">' + parts.slice(1).filter(function(p){ return p[1]; }).map(function(p){ return '<span' + (p[0] === 'Stuck' ? ' class="is-stuck"' : '') + '>' + p[1] + ' ' + p[0].toLowerCase() + '</span>'; }).join(', ') + '</div>' : '');
      var top = b.items[0];
      if(top){
        var pc = priRank(top.pri) === 0 ? 'u' : priRank(top.pri) === 1 ? 'h' : 'm';
        var why = top.late ? 'Overdue since ' + DOW[dayOf(top.due).getDay()] : top.stuck ? 'Stuck, ' + top.board : top.due ? 'Due ' + (top.due === today() ? 'today' : DOW[dayOf(top.due).getDay()]) : top.board;
        body += '<button type="button" class="md-bi" data-md="item" data-id="' + esc(top.id) + '"><span class="ck" aria-hidden="true"></span><span class="t"><b>' + esc(top.title) + '</b><span>' + esc(why) + '</span></span>' + (top.pri ? '<span class="md-pr ' + pc + '">' + esc(top.pri) + '</span>' : '') + '</button>';
      }
    }
    var on = sh0.state === 'on';
    return '<section class="md-hero is-dark" aria-label="My board">' + (W ? '' : notch()) + who(dateLine(), sub) + body +
      '<div class="md-hbtns"><button type="button" class="md-hbtn" data-md="board">Open my board</button>' +
      '<button type="button" class="md-hbtn is-blue" data-md="' + (on ? 'end' : 'start') + '">' + ic(on ? 'sunset' : 'sunrise', 20) + (on ? 'End my day' : 'Start my day') + '</button></div></section>';
  }

  // Week strip (Mon to Sat) and the timeline of the chosen day.
  function dayEvents(key){
    var ev = (S.cal || []).filter(function(e){ return e && e.date === key; }).map(function(e){
      return { time: e.startTime || '', sort: e.startTime || (e.scope === 'full' ? '00:00' : '99'), title: e.title || 'Event', sub: e.note || (e.type === 'weather' ? 'Weather call' : ''), tone: e.type === 'weather' ? 'md-butter' : '' };
    });
    // Calendar blocks alternate blue and green down the day, as in the approved Home; time off is peach, at the end.
    ev.sort(function(a, b){ return String(a.sort).localeCompare(String(b.sort)); });
    var n = 0; ev.forEach(function(e){ if(!e.tone) e.tone = n++ % 2 ? 'md-mint' : 'md-sky'; });
    var off = (S.off || []).filter(function(o){ return o && Array.isArray(o.dates) && o.dates.indexOf(key) >= 0; });
    if(key === today() && window.hqTodayData && Array.isArray(window.hqTodayData.off) && !off.length) off = window.hqTodayData.off.map(function(n){ return { name: n }; });
    off.forEach(function(o){ ev.push({ time: '', sort: '99:99', title: first(o.name) + ' off', sub: 'Approved time off', tone: 'md-peach' }); });
    return ev.sort(function(a, b){ return String(a.sort).localeCompare(String(b.sort)); });
  }
  function week(){
    var t = today(), mon = monday(t), sel = S.day || t, out = '';
    for(var i = 0; i < 6; i++){
      var k = addDays(mon, i), d = dayOf(k), has = dayEvents(k).length > 0;
      out += '<button type="button" data-md="day" data-day="' + k + '" class="' + (k === sel ? 'on' : '') + '" aria-pressed="' + (k === sel) + '" aria-label="' + esc(d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })) + (has ? ', has events' : '') + '">' + DOW[d.getDay()] + '<b>' + d.getDate() + '</b>' + (has ? '<i></i>' : '') + '</button>';
    }
    return '<div class="md-week">' + out + '</div>';
  }
  function timeline(key, upNext){
    var ev = dayEvents(key);
    if(upNext){
      var nowHM = new Date().toTimeString().slice(0, 5);
      ev = ev.filter(function(e){ return e.time && e.time >= nowHM; });
      var gear = myGear();
      if(gear.length) ev.push({ time: '', title: 'Return ' + plural(gear.length, 'tool'), sub: gear.slice(0, 3).map(function(g){ return g.name || g; }).join(', ') + (gear.length > 3 ? '…' : ''), tone: 'md-butter', label: 'End of day', act: 'gear' });
    }
    if(!ev.length) return '<div class="md-empty">' + (upNext ? 'Nothing else on the calendar today.' : 'Nothing on the calendar ' + (key === today() ? 'today' : 'this day') + '.') + '</div>';
    return '<div class="md-tline">' + ev.map(function(e, i){
      var cls = 'md-blk ' + (upNext && i === 0 && e.time ? 'now' : e.tone);
      return '<span class="tm">' + esc(e.label || (e.time ? tlTime(e.time) : 'All day')) + '</span><button type="button" class="' + cls + '" data-md="' + (e.act || 'calendar') + '"><b>' + esc(e.title) + '</b>' + (e.sub ? '<span>' + esc(e.sub) + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }

  // At a glance tiles.
  // The Weather card (js/weather-card.js): the same card as the desktop widget, its hours swiping sideways.
  function weatherCard(){
    var W = window.hqWeatherCard; if(!W) return '';
    var st = W.current();
    return W.html(st.p, { strip: true, offline: st.offline, id: 'md-wx-title' });
  }
  // This month's points from hub_points() (window.hqPoints, js/preload.js), best first.
  function rankInfo(){
    var rows = (S.pts || []).map(function(r){ return { k: 'id:' + r.staff_id, n: r.name, t: r.total }; }).filter(function(r){ return r.t > 0; });
    var uid = norm(me().uid);
    var i = rows.findIndex(function(r){ return uid && r.k === 'id:' + uid; });
    if(i < 0) i = rows.findIndex(function(r){ return norm(r.n) === norm(me().username); });
    return { rows: rows, i: i };
  }
  function rankTile(){
    var r = rankInfo(), sub, n;
    if(r.i < 0){ n = '—'; sub = r.rows.length ? 'Not on the board yet' : 'No points yet this month'; }
    else { n = '#' + (r.i + 1) + '<small>of ' + r.rows.length + '</small>'; sub = r.i === 0 ? 'Leading this month' : (r.rows[r.i - 1].t - r.rows[r.i].t) + ' pts behind ' + first(r.rows[r.i - 1].n); }
    var bars = r.rows.slice(0, 3).map(function(x, j){ return '<b style="height:' + [34, 24, 16][j] + 'px"' + (j === r.i ? ' class="me"' : '') + '></b>'; }).join('');
    return '<button type="button" class="md-t md-butter" data-md="leaderboard"><span class="md-ic">' + ic('trophy', 20) + '</span><span class="md-rankbars" aria-hidden="true">' + bars + '</span><div class="n">' + n + '</div><div class="m">' + esc(sub) + '</div>' + goArrow() + '</button>';
  }
  function upsellTrend(){
    var uid = me().uid, t = today(), mo = t.slice(0, 7), pm = ymd(new Date(dayOf(t).getFullYear(), dayOf(t).getMonth() - 1, 1)).slice(0, 7);
    var mineRows = (S.ups || []).filter(function(x){ return (x.staff_id === uid || x.by === uid) && x.status === 'approved'; });
    var dom = dayOf(t).getDate(), byDay = new Array(dom).fill(0), total = 0, prev = 0;
    mineRows.forEach(function(x){
      var k = String(x.date || x.at || '').slice(0, 10), a = Number(x.amount || 0);
      if(k.slice(0, 7) === mo){ total += a; var d = +k.slice(8, 10); if(d >= 1 && d <= dom) byDay[d - 1] += a; }
      else if(k.slice(0, 7) === pm && +k.slice(8, 10) <= dom) prev += a;
    });
    // Upsells per day this month as a smooth line, with a dot on the best day (the approved Home's trend tile).
    var pts = byDay.length > 1 ? byDay : [0, total], W = 170, H = 120, max = Math.max(1, Math.max.apply(null, pts));
    var xy = pts.map(function(v, i){ return [i / (pts.length - 1) * W, H - 12 - v / max * (H - 36)]; });
    var f = function(n){ return n.toFixed(1); }, line = 'M' + f(xy[0][0]) + ' ' + f(xy[0][1]);
    for(var i = 0; i < xy.length - 1; i++){
      var p0 = xy[i - 1] || xy[i], p1 = xy[i], p2 = xy[i + 1], p3 = xy[i + 2] || p2;
      line += ' C' + f(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + f(Math.min(H, p1[1] + (p2[1] - p0[1]) / 6)) + ' ' + f(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + f(Math.min(H, p2[1] - (p3[1] - p1[1]) / 6)) + ' ' + f(p2[0]) + ' ' + f(p2[1]);
    }
    var pk = pts.indexOf(Math.max.apply(null, pts)), dot = total > 0 ? '<i class="md-pk" style="left:' + f(xy[pk][0] / W * 100) + '%;top:' + f(xy[pk][1]) + 'px"></i>' : '';
    var tag = prev > 0 ? Math.round((total - prev) / prev * 100) : null;
    var month = new Date().toLocaleDateString([], { month: 'long' });
    return '<button type="button" class="md-t md-trend" data-md="upsells" aria-label="My upsells in ' + month + ': ' + money(total) + '"><div class="l">My Upsells</div><div class="s">' + month + '</div><div class="big">' + money(total) + '</div>' +
      (tag != null ? '<span class="tag" title="Compared with this point last month">' + (tag >= 0 ? '+' : '') + tag + '%<span class="m-sr"> vs last month</span></span>' : '') +
      '<div class="md-area">' + dot + '<svg class="area" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="md-up-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3FA2E8" stop-opacity=".55"/><stop offset="1" stop-color="#3FA2E8" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + line + ' L' + W + ' ' + H + ' L0 ' + H + 'Z" fill="url(#md-up-g)"/><path d="' + line + '" fill="none" stroke="#3FA2E8" stroke-width="3" vector-effect="non-scaling-stroke"/></svg></div></button>';
  }
  function checksTile(){
    var uid = me().uid, rows = (window.hqChecks && window.hqChecks.rows ? window.hqChecks.rows() : []) || [];
    var out = rows.filter(function(r){ return r.status === 'out' && r.created_by === uid; });
    var sum = out.reduce(function(a, r){ return a + Number(r.amount || 0); }, 0);
    var oldest = out.reduce(function(a, r){ var t = Date.parse(r.created_at) || 0; return !a || (t && t < a) ? t : a; }, 0);
    var age = oldest ? Math.floor((Date.now() - oldest) / 86400000) : 0;
    var sub = !out.length ? 'All handed in' : 'Oldest ' + (age < 1 ? 'today' : plural(age, 'day'));
    return '<button type="button" class="md-t md-butter" data-md="checks"><div class="ttl">Checks to Hand In</div><div class="sub">' + esc(sub) + '</div><div class="n">' + money(sum) + '</div>' +
      '<div class="md-ckshape">' + out.slice(0, 4).map(function(){ return '<i aria-hidden="true"></i>'; }).join('') + '<span>' + plural(out.length, 'check') + '</span></div>' + goArrow() + '</button>';
  }
  function shoutTile(){
    var u = me(), from = dayOf(monday(today())).getTime();
    var n = (S.recog || []).filter(function(r){ return r && r.kind !== 'tech_of_month' && (r.ts || 0) >= from && (r.to_id === u.uid || norm(r.to) === norm(u.username)); }).length;
    return '<button type="button" class="md-t md-sky" data-md="shout"><span class="md-ic">' + ic('star', 20) + '</span><div class="n">' + n + '</div><div class="m">' + (n === 1 ? 'Shout out' : 'Shout outs') + ' this week</div>' + goArrow() + '</button>';
  }

  // Manager sections.
  // Hero-style cards (phone and Duo folded): a small label with a link pill, one big headline, a short line or a
  // dot legend, then rows in soft panels. tone: g green, b blue, p peach, y amber.
  function pcard(tone, label, link, act, head, sub, inner){
    return '<section class="pc pc-' + tone + '" aria-label="' + esc(label) + '"><div class="pc-top"><span class="pc-l">' + esc(label) + '</span>' +
      (link ? '<button type="button" class="pc-go" data-md="' + act + '">' + esc(link) + ic('chevron-right', 15) + '</button>' : '') + '</div>' +
      '<div class="pc-h">' + head + '</div>' + (sub ? '<div class="pc-s">' + sub + '</div>' : '') + (inner || '') + '</section>';
  }
  function legend(items){ return '<div class="pc-lg">' + items.map(function(x){ return '<span><i class="pc-d ' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + '</div>'; }
  function checksCard(){
    var rows = ((window.hqChecks && window.hqChecks.rows ? window.hqChecks.rows() : []) || []).filter(function(r){ return r.status === 'out'; });
    if(!rows.length) return pcard('g', 'Checks to collect', 'Checks', 'checks', 'All checks are in', 'Every check has been handed in.');
    var by = {};
    rows.forEach(function(r){ var k = r.created_by || r.created_by_name; if(!by[k]) by[k] = { uid: r.created_by, name: r.created_by_name || 'Someone', n: 0, amt: 0, oldest: 0, ids: [] }; var g = by[k], t = Date.parse(r.created_at) || 0; g.n++; g.amt += Number(r.amount || 0); g.ids.push(r.id); if(t && (!g.oldest || t < g.oldest)) g.oldest = t; });
    var groups = Object.keys(by).map(function(k){ return by[k]; }).sort(function(a, b){ return a.oldest - b.oldest; });
    var sum = rows.reduce(function(a, r){ return a + Number(r.amount || 0); }, 0);
    return pcard('g', 'Checks to collect', 'Checks', 'checks', money(sum), plural(rows.length, 'check') + ' still with techs',
      '<div class="pc-rows">' + groups.map(function(g){
        var age = g.oldest ? Math.floor((Date.now() - g.oldest) / 86400000) : 0;
        return '<div class="pc-r"><span class="md-ra" style="background:' + tint(g.name) + '">' + esc(initials(g.name)) + onDot(g.uid, g.name) + '</span><div class="pc-t"><b>' + esc(first(g.name)) + '</b><span>' + plural(g.n, 'check') + (age >= 5 ? ', <em>' + plural(age, 'day') + '</em>' : '') + '</span></div>' +
          '<span class="pc-amt">' + money(g.amt) + '</span>' + chkBtn(g.ids, first(g.name)) + '</div>';
      }).join('') + '</div>');
  }
  // Quiet outlined check circle (34px look, 44px tap area); data-md="receive" keeps the mark-received + Undo flow.
  function chkBtn(ids, name){
    return '<button type="button" class="md-chk" data-md="receive" data-ids="' + esc(ids.join(',')) + '" aria-label="Mark received for ' + esc(name) + '"><span aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span></button>';
  }
  function equipState(r){
    if(r.status === 'seen') return 'seen';
    var cut = dayOf(addDays(r.job_date, -1)); cut.setHours(18, 0, 0, 0);
    return r.reminded_at || Date.now() >= cut.getTime() ? 'overdue' : 'waiting';
  }
  function gearCard(old){
    var tm = addDays(today(), 1), rows = ((window.hqEquip && window.hqEquip.rows ? window.hqEquip.rows() : []) || []).filter(function(r){ return r.job_date === tm && r.status !== 'cancelled'; });
    if(!rows.length) return '';
    var c = { seen: 0, waiting: 0, overdue: 0 }; rows.forEach(function(r){ c[equipState(r)]++; });
    var list = rows.filter(function(r){ return equipState(r) !== 'seen'; }).sort(function(a, b){ return (equipState(a) === 'overdue' ? 0 : 1) - (equipState(b) === 'overdue' ? 0 : 1); });
    if(!old){
      var chev = ic('chevron-right', 16);
      return pcard('p', 'Gear for tomorrow', 'Requests', 'requests', c.overdue ? c.overdue + ' <small>overdue</small>' : c.waiting ? c.waiting + ' <small>waiting</small>' : 'All seen', '',
        legend([['is-g', c.seen + ' seen'], ['is-y', c.waiting + ' waiting'], ['is-r', c.overdue + ' overdue']]) +
        (list.length ? '<div class="pc-rows">' + list.slice(0, 4).map(function(r){
          var st = equipState(r), items = (r.items || []).map(function(i){ return i && (i.name || i); }).filter(Boolean);
          return '<button type="button" class="pc-r" data-md="requests"><span class="md-ra" style="background:' + tint(r.assignee_name) + '">' + esc(initials(r.assignee_name)) + onDot('', r.assignee_name) + '</span><span class="pc-t"><b>' + esc(items[0] || 'Equipment') + (items.length > 1 ? ' +' + (items.length - 1) : '') + '</b><span><em class="' + (st === 'overdue' ? 'is-r' : 'is-y') + '">' + (st === 'overdue' ? 'Overdue' : 'Waiting') + '</em>, ' + esc([first(r.assignee_name), r.job].filter(Boolean).join(', ')) + '</span></span>' + chev + '</button>';
        }).join('') + '</div>' : ''));
    }
    return sh('Gear for tomorrow', 'Requests', 'requests') +
      '<div class="md-seg3"><div class="md-mint"><b>' + c.seen + '</b><span>Seen</span></div><div class="md-butter"><b>' + c.waiting + '</b><span>Waiting</span></div><div class="is-bad"><b>' + c.overdue + '</b><span>Overdue</span></div></div>' +
      (list.length ? '<div class="md-card">' + list.slice(0, 4).map(function(r){
        var st = equipState(r), items = (r.items || []).map(function(i){ return i && (i.name || i); }).filter(Boolean);
        return '<div class="md-row"><span class="md-ra" style="background:' + tint(r.assignee_name) + '">' + esc(initials(r.assignee_name)) + onDot('', r.assignee_name) + '</span><div class="md-rt"><b>' + esc(items[0] || 'Equipment') + (items.length > 1 ? ' +' + (items.length - 1) : '') + '<span class="md-pill ' + (st === 'overdue' ? 'r' : 'y') + '">' + (st === 'overdue' ? 'Overdue' : 'Waiting') + '</span></b><span>' + esc([first(r.assignee_name), r.job].filter(Boolean).join(', ')) + '</span></div><button type="button" class="md-act" data-md="requests">Open</button></div>';
      }).join('') + '</div>' : '');
  }
  // Inner screen: the same card as a headed panel (peach band).
  function wGear(){
    var h = gearCard(true); if(!h) return '';
    return '<section class="md-pn is-p" aria-label="Gear for tomorrow">' + pnHead('p', 'tool', 'Gear for tomorrow', '', 'Requests', 'requests') + h.replace(/^[\s\S]*?(<div class="md-seg3">)/, '$1') + '</section>';
  }
  function quotesCard(){
    var q = S.quotes; if(!q) return sh('Recent quotes', 'Quotes', 'quotes') + '<div class="md-skel"></div>';
    if(!q.length) return pcard('b', 'Recent quotes', 'Quotes', 'quotes', 'No quotes yet', 'Quotes you and the team save show up here.');
    var from = dayOf(monday(today())).getTime(), wk = q.filter(function(x){ return x.at >= from; });
    var sum = wk.reduce(function(a, x){ return a + x.total; }, 0), big = wk.filter(function(x){ return x.total >= 1000; }).length;
    function when(t){ var d = new Date(t), k = ymd(d); return k === today() ? 'Today' : k === addDays(today(), -1) ? 'Yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
    var chev = ic('chevron-right', 16);
    return pcard('b', 'Recent Quotes, This Week', 'Quotes', 'quotes', kmoney(sum) + ' <small>quoted</small>', '',
      legend([['is-b', plural(wk.length, 'quote')], ['is-y', big + ' over $1k']]) +
      '<div class="pc-rows">' + q.slice(0, 3).map(function(x){
        return '<button type="button" class="pc-r" data-md="quote" data-kind="' + x.kind + '" data-id="' + esc(x.id) + '"><span class="pc-ic">' + ic('dollar', 20) + '</span><span class="pc-t"><b>' + esc(x.title) + '</b><span>' + (x.at ? when(x.at) : '') + '</span></span><span class="pc-amt">' + money(x.total) + '</span>' + chev + '</button>';
      }).join('') + '</div>');
  }
  function goalCard(){
    var g = S.goal || {}, sold = Number(g.sold || 0), goal = Number(g.goal || 0), t = dayOf(today());
    var left = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() - t.getDate(), pct = goal ? Math.min(100, Math.round(sold / goal * 100)) : 0;
    var month = t.toLocaleDateString([], { month: 'long' });
    return '<button type="button" class="md-goal pc pc-y" data-md="upsells"><div class="l">Team Upsells, ' + month + '</div><div class="v">' + money(sold) + (goal ? ' <small>of ' + money(goal) + '</small>' : '') + '</div>' +
      (goal ? '<div class="md-bar"><b style="width:' + pct + '%"></b></div><div class="md-barl"><span>' + pct + '% of goal</span><span>' + plural(left, 'day') + ' left</span></div>' : '<div class="md-barl" style="margin-top:8px"><span>No goal set this month</span><span>' + plural(left, 'day') + ' left</span></div>') +
      '<span class="md-go" aria-hidden="true">' + ic('chevron-right', 18) + '</span></button>';
  }

  // ---------- inner screen (manager): headed panels ----------
  // Each section is one card whose top is a band in its own colour (green checks, blue schedule, amber quotes).
  function pnHead(tone, icon, title, badge, link, act){
    return '<div class="md-pnh"><span class="md-pni" aria-hidden="true">' + ic(icon, 18) + '</span><h3>' + esc(title) + '</h3>' + (badge || '') +
      '<button type="button" class="md-pnl" data-md="' + act + '">' + esc(link) + ic('chevron-right', 15) + '</button></div>';
  }
  function daysOld(t){ return t ? Math.max(0, Math.floor((Date.now() - t) / 86400000)) : 0; }
  function wChecks(){
    var rows = ((window.hqChecks && window.hqChecks.rows ? window.hqChecks.rows() : []) || []).filter(function(r){ return r.status === 'out'; })
      .sort(function(a, b){ return (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0); });
    var sum = rows.reduce(function(a, r){ return a + Number(r.amount || 0); }, 0);
    var head = pnHead('g', 'cheque', 'Checks to collect', rows.length ? '<span class="md-pnb is-due">' + money(sum) + ' out</span>' : '<span class="md-pnb">0</span>', 'Checks', 'checks');
    if(!rows.length) return '<section class="md-pn is-g" aria-label="Checks to collect">' + head + '<div class="md-pne">' + ic('check-circle', 20) + 'Every check has been handed in.</div></section>';
    var list = rows.slice(0, 2).map(function(r){
      var age = daysOld(Date.parse(r.created_at)), sub = [first(r.created_by_name || 'Someone'), r.check_no ? 'check ' + r.check_no : ''].filter(Boolean).join(', ');
      return '<div class="md-pr2 md-ckr"><button type="button" class="md-ckgo" data-md="checks"><span class="md-ra" style="background:' + tint(r.created_by_name || '') + '">' + esc(initials(r.created_by_name || '?')) + onDot(r.created_by, r.created_by_name) + '</span>' +
        '<span class="md-rt"><b>' + esc(r.customer || 'Check') + '</b><span>' + esc(sub) + '</span></span>' +
        '<span class="md-amt">' + money(r.amount) + '<small' + (age >= 4 ? ' class="is-old"' : '') + '>' + (age < 1 ? 'Today' : plural(age, 'day')) + '</small></span></button>' + chkBtn([r.id], r.customer || first(r.created_by_name || 'this check')) + '</div>';
    }).join('');
    var more = rows.length > 2 ? '<button type="button" class="md-pnm" data-md="checks">' + plural(rows.length - 2, 'more check') + '</button>' : '';
    return '<section class="md-pn is-g" aria-label="Checks to collect">' + head + '<div class="md-pnlist">' + list + '</div>' + more + '</section>';
  }
  function wSchedule(max){
    var ev = dayEvents(today());
    var head = pnHead('b', 'calendar-event', 'Today’s Schedule', '<span class="md-pnb">' + ev.length + '</span>', 'Calendar', 'calendar');
    if(!ev.length) return '<section class="md-pn is-b md-grow" aria-label="Today’s schedule">' + head + '<div class="md-pne">' + ic('calendar-event', 20) + 'Nothing on the calendar today.</div></section>';
    var icon = { 'md-butter': 'cloud-rain', 'md-peach': 'sun', 'md-mint': 'users', 'md-sky': 'users' };
    var shown = ev.length > max ? ev.slice(0, max - 1) : ev;
    var list = shown.map(function(e){
      return '<button type="button" class="md-pr2" data-md="calendar"><span class="md-ri ' + (e.tone === 'md-peach' ? 'md-mint' : e.tone) + '">' + ic(icon[e.tone] || 'calendar-event', 19) + '</span>' +
        '<span class="md-rt"><b>' + esc(e.title) + '</b>' + (e.sub ? '<span>' + esc(e.sub) + '</span>' : '') + '</span><span class="md-tchip">' + esc(e.time ? tlTime(e.time) : 'All day') + '</span></button>';
    }).join('');
    var more = ev.length > shown.length ? '<button type="button" class="md-pnm" data-md="calendar">' + (ev.length - shown.length) + ' more today</button>' : '';
    return '<section class="md-pn is-b md-grow" aria-label="Today’s schedule">' + head + '<div class="md-pnlist">' + list + '</div>' + more + '</section>';
  }
  function wQuotes(){
    var head = pnHead('y', 'document', 'Recent quotes', '', 'Quotes', 'quotes'), q = S.quotes;
    var foot = '<button type="button" class="md-pnf" data-md="quotes">' + ic('plus', 18) + 'New quote</button>';
    if(!q) return '<section class="md-pn is-y md-grow" aria-label="Recent quotes">' + head + '<div class="md-skel"></div></section>';
    if(!q.length) return '<section class="md-pn is-y md-grow" aria-label="Recent quotes">' + head + '<div class="md-pne">' + ic('document', 20) + 'No quotes saved yet.</div>' + foot + '</section>';
    var from = dayOf(monday(today())).getTime(), wk = q.filter(function(x){ return x.at >= from; });
    var sum = wk.reduce(function(a, x){ return a + x.total; }, 0), big = wk.filter(function(x){ return x.total >= 1000; }).length;
    function when(t){ var d = new Date(t), k = ymd(d); return k === today() ? 'today' : k === addDays(today(), -1) ? 'yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
    return '<section class="md-pn is-y md-grow" aria-label="Recent quotes">' + head +
      '<div class="md-seg3"><div class="md-sky"><b>' + wk.length + '</b><span>This week</span></div><div class="md-mint"><b>' + kmoney(sum) + '</b><span>Quoted</span></div><div class="md-butter"><b>' + big + '</b><span>Over $1k</span></div></div>' +
      '<div class="md-pnlist">' + q.slice(0, 3).map(function(x){
        return '<div class="md-pr2"><span class="md-ri ' + (x.kind === 'r' ? 'md-mint' : 'md-sky') + '">' + ic('dollar', 20) + '</span><span class="md-rt"><b><i>' + esc(x.title) + '</i></b><span>' + esc([money(x.total), x.at ? when(x.at) : ''].filter(Boolean).join(', ')) + '</span></span>' +
          '<button type="button" class="md-act" data-md="quote" data-kind="' + x.kind + '" data-id="' + esc(x.id) + '">Open</button></div>';
      }).join('') + '</div>' + foot + '</section>';
  }
  // Team upsells (inner screen): the month's total, change on last month, approved vs waiting, a daily line that runs
  // off the card's right edge, the top three sellers, then the goal bar (or last month's total when no goal is set).
  function wTeamUps(){
    var t = today(), mo = t.slice(0, 7), td = dayOf(t), dom = td.getDate();
    var pm = ymd(new Date(td.getFullYear(), td.getMonth() - 1, 1)).slice(0, 7), pmName = new Date(td.getFullYear(), td.getMonth() - 1, 1).toLocaleDateString([], { month: 'short' });
    var all = S.ups || [], byDay = new Array(dom).fill(0), total = 0, prev = 0, ok = 0, wait = 0, who = {};
    all.forEach(function(x){
      var k = String(x.date || x.at || '').slice(0, 10), a = Number(x.amount || 0);
      if(k.slice(0, 7) === mo){
        if(x.status === 'approved'){ ok++; total += a; var d = +k.slice(8, 10); if(d >= 1 && d <= dom) byDay[d - 1] += a;
          var n = x.employee || 'Someone'; who[n] = (who[n] || 0) + a; }
        else if(x.status === 'submitted') wait++;
      } else if(k.slice(0, 7) === pm && x.status === 'approved' && +k.slice(8, 10) <= dom) prev += a;
    });
    var g = S.goal || {}, goal = Number(g.goal || 0); if(!S.ups && g.sold) total = Number(g.sold);
    var left = new Date(td.getFullYear(), td.getMonth() + 1, 0).getDate() - dom, month = td.toLocaleDateString([], { month: 'long' });
    var tag = prev > 0 ? Math.round((total - prev) / prev * 100) : null;
    // cumulative line, so it climbs through the month
    var run = 0, pts = byDay.map(function(v){ run += v; return run; }); if(pts.length < 2) pts = [0, total];
    var W2 = 172, H = 54, mx = Math.max(1, pts[pts.length - 1]);
    var xy = pts.map(function(v, i){ return [i / (pts.length - 1) * W2, H - 6 - v / mx * (H - 14)]; }), f = function(n){ return n.toFixed(1); };
    var line = 'M' + f(xy[0][0]) + ' ' + f(xy[0][1]);
    for(var i = 0; i < xy.length - 1; i++){ var mxp = (xy[i][0] + xy[i + 1][0]) / 2; line += ' C' + f(mxp) + ' ' + f(xy[i][1]) + ' ' + f(mxp) + ' ' + f(xy[i + 1][1]) + ' ' + f(xy[i + 1][0]) + ' ' + f(xy[i + 1][1]); }
    var top = Object.keys(who).sort(function(a, b){ return who[b] - who[a]; }).slice(0, 3);
    var pct = goal ? Math.min(100, Math.round(total / goal * 100)) : 0;
    return '<div class="md-tup"><button type="button" class="md-tup-hit" data-md="upsells" aria-label="Team upsells in ' + month + ': ' + money(total) + '"></button>' +
      '<div class="l">Team Upsells, ' + month + '</div>' +
      '<div class="md-tup-m"><div><div class="md-tup-v"><span class="v">' + money(total) + '</span>' + (tag != null ? '<span class="md-tup-tag' + (tag < 0 ? ' is-down' : '') + '" title="Compared with this point last month">' + '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (tag < 0 ? '<path d="M7 7l10 10M17 9v8H9"/>' : '<path d="M7 17L17 7M9 7h8v8"/>') + '</svg>' + Math.abs(tag) + '%<span class="m-sr"> vs last month</span></span>' : '') + '</div>' +
      '<div class="md-tup-s">' + ok + ' approved' + (wait ? ', <button type="button" class="md-tup-w" data-md="upsells">' + wait + ' waiting</button> on you' : '') + '</div></div>' +
      '<svg class="md-tup-c" viewBox="0 0 ' + W2 + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="md-tup-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0074BA" stop-opacity=".28"/><stop offset="1" stop-color="#0074BA" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + line + ' L' + W2 + ' ' + H + ' L0 ' + H + 'Z" fill="url(#md-tup-g)"/><path d="' + line + '" fill="none" stroke="#0074BA" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg></div>' +
      '<div class="md-tup-p">' + (top.length ? top.map(function(n){ return '<span class="md-tup-who"><i style="background:' + tint(n) + '">' + esc(initials(n)) + '</i>' + money(who[n]) + '</span>'; }).join('') : '<span class="md-tup-none">No upsells approved yet this month</span>') +
      (goal ? '' : (prev ? '<span class="md-tup-vs">vs ' + money(prev) + ' by ' + pmName + ' ' + dom + '</span>' : '')) + '</div>' +
      (goal ? '<div class="md-bar"><b style="width:' + pct + '%"></b></div>' : '') +
      '<div class="md-tup-f"><span>' + (goal ? pct + '% of ' + money(goal) + ', ' : '') + plural(left, 'day') + ' left</span>' + (goal ? '' : '<button type="button" class="md-tup-goal" data-md="upsells">Set a goal</button>') + '</div></div>';
  }

  // ---------- Edit Home: which sections show and in what order ----------
  // Phones and the Duo have their own Home (this file), so "Edit dashboard" opens this picker there: add, remove and
  // reorder the sections under the header, like Customize on the desktop dashboard. Saved per person
  // (hub_user_prefs.data.mdash, cached in localStorage). The header (hero) always stays first.
  // id: [name, what it shows, icon, tone]
  var SEC = {
    checks:   ['Checks', 'Checks still out', 'cheque', 'wa'],
    gear:     ['Gear for tomorrow', 'Equipment requests for tomorrow (shows when there are some)', 'tool', 'pr'],
    quotes:   ['Recent quotes', 'Residential and commercial quotes', 'dollar', 'pr'],
    goal:     ['Team upsells', 'The month’s upsells and the team goal', 'trophy', 'ok'],
    schedule: ['Today’s Schedule', 'Calendar and who’s off today', 'calendar-event', 'pr'],
    day:      ['My Day', 'The week strip and the day’s calendar', 'calendar-event', 'pr'],
    weather:  ['Weather', 'Now and the next hours (before you start your day)', 'w-partly', 'pr'],
    upsells:  ['My upsells', 'Your upsells this month', 'dollar', 'ok'],
    rank:     ['Leaderboard rank', 'Where you stand this month (before you start your day)', 'trophy', 'wa'],
    shout:    ['Shout outs', 'Shout outs you got this week (while you’re on the clock)', 'star', 'ok']
  };
  function secIds(){
    if(isMgr()) return W ? ['checks', 'schedule', 'quotes', 'gear', 'goal'] : ['checks', 'gear', 'quotes', 'goal'];
    return ['day', 'weather', 'upsells', 'rank', 'checks', 'shout'];
  }
  function secName(id){ return id === 'checks' && !isMgr() ? 'Checks to hand in' : id === 'checks' ? 'Checks to collect' : SEC[id][0]; }
  var L = null;
  function layKey(){ return 'hq-mdash-' + (me().uid || 'anon'); }
  function cleanLay(l){
    l = l && typeof l === 'object' ? l : {};
    var ok = function(id, i, a){ return !!SEC[id] && a.indexOf(id) === i; };
    return { order: (Array.isArray(l.order) ? l.order : []).filter(ok), hidden: (Array.isArray(l.hidden) ? l.hidden : []).filter(ok) };
  }
  function lay(){
    if(L && L.uid === me().uid) return L;
    var c = null; try{ c = JSON.parse(localStorage.getItem(layKey()) || 'null'); }catch(e){}
    L = cleanLay(c); L.uid = me().uid; return L;
  }
  // The ids given, in the saved order (ones never moved keep their built-in place), without the hidden ones.
  function arrange(ids){
    var l = lay(), at = function(id){ var i = l.order.indexOf(id); return i < 0 ? 1000 + ids.indexOf(id) : i; };
    return ids.filter(function(id){ return l.hidden.indexOf(id) < 0; }).sort(function(a, b){ return at(a) - at(b); });
  }
  function shows(id){ return lay().hidden.indexOf(id) < 0; }
  var laySaveT = 0, layLoaded = false;
  function saveLay(reset){
    var l = lay(), out = reset ? null : { order: l.order.slice(), hidden: l.hidden.slice() };
    try{ localStorage.setItem(layKey(), JSON.stringify(out)); }catch(e){}
    clearTimeout(laySaveT);
    laySaveT = setTimeout(async function(){
      var c = db(); if(!c || !me().uid) return;
      try{
        var cur = await c.from('hub_user_prefs').select('data').eq('user_id', me().uid).maybeSingle();
        var data = (cur.data && cur.data.data) || {};
        if(out) data.mdash = out; else delete data.mdash;
        var res = await c.from('hub_user_prefs').upsert({ user_id: me().uid, data: data, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
        if(res.error) throw res.error;
      }catch(e){ console.warn('Hero HQ: could not save your Home layout', e); }
    }, 500);
  }
  async function loadLay(){
    if(layLoaded || !db() || !me().uid) return; layLoaded = true;
    try{
      var r = await db().from('hub_user_prefs').select('data').eq('user_id', me().uid).maybeSingle();
      var saved = r.data && r.data.data && r.data.data.mdash;
      if(saved && !editor){ L = cleanLay(saved); L.uid = me().uid; try{ localStorage.setItem(layKey(), JSON.stringify(saved)); }catch(e){} render(); }
    }catch(e){}
  }
  var editor = null;
  function openEditor(){
    if(!window.hhSheet || !phone()) return;
    if(editor) return;
    var body = document.createElement('div'); body.className = 'hq-tp md-edit';
    function paint(){
      var ids = secIds(), l = lay(), on = arrange(ids), off = ids.filter(function(id){ return l.hidden.indexOf(id) >= 0; });
      body.innerHTML = '<p class="hq-tp-lead">Choose what shows on your Home and in what order. The header always stays at the top.</p>' +
        '<ol class="hq-tp-slots">' + on.map(function(id, i){ var t = SEC[id], nm = secName(id);
          return '<li data-id="' + id + '"><span class="hq-tile-ic is-' + t[3] + '" aria-hidden="true">' + ic(t[2], 17) + '</span><span class="hq-tp-n">' + esc(nm) + '</span>' +
            '<span class="hq-tp-mv"><button type="button" data-up="' + id + '" aria-label="Move ' + esc(nm) + ' up"' + (i ? '' : ' disabled') + '>' + ic('chevron-down', 18).replace('<svg', '<svg style="transform:rotate(180deg)"') + '</button>' +
            '<button type="button" data-down="' + id + '" aria-label="Move ' + esc(nm) + ' down"' + (i < on.length - 1 ? '' : ' disabled') + '>' + ic('chevron-down', 18) + '</button></span>' +
            '<button type="button" class="hq-tp-x" data-rm="' + id + '" aria-label="Remove ' + esc(nm) + '">' + ic('x', 18) + '</button></li>'; }).join('') +
        (on.length ? '' : '<li class="is-empty">Only the header shows. Add a section below.</li>') + '</ol>' +
        (off.length ? '<h4 class="hq-tp-h">Add a section</h4><div class="hq-tp-opts">' + off.map(function(id){ var t = SEC[id];
          return '<button type="button" class="hq-tp-opt" data-add="' + id + '"><span class="hq-tile-ic is-' + t[3] + '">' + ic(t[2], 16) + '</span><span>' + esc(secName(id)) + '<small class="md-edit-d" data-no-tc>' + esc(t[1]) + '</small></span>' + ic('plus', 16) + '</button>'; }).join('') + '</div>' : '');
    }
    function change(fn, focusSel){
      var l = lay(), ids = secIds();
      // Moves work on the full list, so a section shown only at some times keeps its place.
      l.order = arrange(ids).concat(l.order.filter(function(id){ return ids.indexOf(id) < 0 || l.hidden.indexOf(id) >= 0; }));
      ids.forEach(function(id){ if(l.order.indexOf(id) < 0) l.order.push(id); });
      fn(l); saveLay(); paint(); render();
      var f = focusSel && body.querySelector(focusSel); if(f && !f.disabled) try{ f.focus(); }catch(e){}
    }
    body.addEventListener('click', function(e){
      var b = e.target.closest('button'); if(!b) return;
      var id;
      if((id = b.getAttribute('data-rm'))) change(function(l){ l.hidden.push(id); }, '[data-add="' + id + '"]');
      else if((id = b.getAttribute('data-add'))) change(function(l){ l.hidden = l.hidden.filter(function(x){ return x !== id; }); var v = arrange(secIds()), o = l.order.filter(function(x){ return x !== id; }), last = v.filter(function(x){ return x !== id; }).pop(); o.splice(last ? o.indexOf(last) + 1 : 0, 0, id); l.order = o; }, '[data-rm="' + id + '"]');
      else if((id = b.getAttribute('data-up') || b.getAttribute('data-down'))){
        var up = b.hasAttribute('data-up');
        change(function(l){ var v = arrange(secIds()), i = v.indexOf(id), j = up ? i - 1 : i + 1; if(j < 0 || j >= v.length) return; var a = l.order.indexOf(id), c = l.order.indexOf(v[j]); l.order[a] = v[j]; l.order[c] = id; }, '[data-' + (up ? 'up' : 'down') + '="' + id + '"]');
      }
    });
    paint();
    editor = window.hhSheet({ title: 'Edit home', body: body, wide: 520, onClose: function(){ editor = null; document.body.classList.remove('mdash-editing'); }, actions: [
      { label: 'Reset', kind: 'text', run: function(){ L = cleanLay(null); L.uid = me().uid; saveLay(true); paint(); render(); snack('Home reset'); return false; } },
      { label: 'Done', kind: 'filled', run: function(){ snack('Home saved'); } }
    ] });
    document.body.classList.add('mdash-editing');
  }

  // ---------- render ----------
  var host = null, tick = null;
  function ensureHost(){
    var dash = $('employee-dashboard'); if(!dash) return null;
    if(!host || !host.isConnected){ host = document.createElement('div'); host.id = 'mdash'; host.setAttribute('aria-label', 'Dashboard'); dash.insertBefore(host, dash.firstChild); host.addEventListener('click', onClick); }
    return host;
  }
  // Managers: this week's money, what needs them, trucks and the last 8 weeks (js/hq-hub.js), under the header.
  function hub(){ try{ return window.hqHub && window.hqHub.phone ? window.hqHub.phone() : ''; }catch(e){ return ''; } }
  function render(){
    if(!me().uid || !phone()){ document.body.classList.remove('mdash-on'); return; }
    var h = ensureHost(); if(!h) return;
    document.body.classList.add('mdash-on');
    paintHome();
    var sh0 = shift(), html, eq = $('eq-home'), dash = $('employee-dashboard');
    // The "bring these items" card (js/equip-requests.js) is a tech's to-do: keep it, under the hero.
    if(eq && dash && h.contains(eq)) dash.appendChild(eq);
    var slot = '<div class="md-eq-slot"></div>';
    W = wideNow();
    document.body.classList.toggle('mdash-wide', W);
    function two(hero, side, left, right){
      return '<div class="md-top">' + hero + '<div class="md-side">' + notch() + side + '</div></div>' +
        '<div class="md-cols"><div class="md-col">' + left + '</div><div class="md-col">' + right + '</div></div>';
    }
    // The sections under the header follow the person's Edit Home choices (arrange); tiles that sit side by side share
    // one bento, under one "At a glance" heading.
    var MG = { checks: checksCard, gear: function(){ return gearCard(); }, quotes: quotesCard, goal: goalCard };
    var TILE = { checks: checksTile, upsells: upsellTrend, shout: shoutTile, rank: rankTile };
    function techBody(ids, dayHtml){
      var out = '', run = [], glance = false;
      function flush(){ if(run.length) out += '<div class="md-bento' + (run.length === 2 ? ' is-two' : '') + '">' + run.join('') + '</div>'; run = []; }
      arrange(ids).forEach(function(id){
        if(id === 'day'){ flush(); out += dayHtml; glance = false; return; }
        if(!glance){ flush(); out += sh('At a glance'); glance = true; }
        if(id === 'weather'){ flush(); out += weatherCard(); return; }
        run.push(TILE[id]());
      });
      flush(); return out;
    }
    var on = sh0.state === 'on', dw = S.day || today();
    var dayHtml = on ? week() + sh('Up next', 'Calendar', 'calendar') + timeline(today(), true)
      : week() + sh(dw === today() ? 'Today' : dayOf(dw).toLocaleDateString([], { weekday: 'long' }), 'Calendar', 'calendar') + timeline(dw, false);
    var techIds = on ? ['day', 'checks', 'upsells', 'shout'] : ['day', 'weather', 'upsells', 'rank'];
    if(W){
      if(isMgr()){ var ckOut = shows('checks') && ((window.hqChecks && window.hqChecks.rows ? window.hqChecks.rows() : []) || []).some(function(r){ return r.status === 'out'; });
        var gr = shows('gear') ? wGear() : '';   // gear sits under quotes; when it's there the left column has room for more of the day
        var WM = { checks: wChecks, schedule: function(){ return wSchedule(gr ? 5 : ckOut ? 2 : 3); }, quotes: wQuotes, gear: function(){ return gr; } };
        var col = function(ids){ return arrange(ids).map(function(id){ return WM[id](); }).join(''); };
        html = two(heroMgr(sh0), shows('goal') ? wTeamUps() : '', col(['checks', 'schedule']), col(['quotes', 'gear'])).replace('<div class="md-cols">', hub() + '<div class="md-cols">'); }
      else html = two(on ? heroClock(sh0) : heroTechBefore(sh0), shows('upsells') ? upsellTrend() : '', slot + (shows('day') ? dayHtml : ''),
        techBody(techIds.filter(function(id){ return id !== 'day' && id !== 'upsells'; }), ''));
    } else if(isMgr()){
      html = heroMgr(sh0) + hub() + arrange(['checks', 'gear', 'quotes', 'goal']).map(function(id){ return MG[id](); }).join('');
    } else {
      html = (on ? heroClock(sh0) : heroTechBefore(sh0)) + slot + techBody(techIds, dayHtml);
    }
    // a refresh rebuilds the page; keep each inner-screen column where the user scrolled it
    var keep = [].map.call(h.querySelectorAll('.md-cols > .md-col'), function(c){ return c.scrollTop; });
    h.innerHTML = html;
    [].forEach.call(h.querySelectorAll('.md-cols > .md-col'), function(c, i){ if(keep[i]) c.scrollTop = keep[i]; });
    var sl = h.querySelector('.md-eq-slot'); if(sl && eq) sl.appendChild(eq);
    if(window.hqProducts) window.hqProducts.homeCard(sl);   // morning truck top-up (js/products.js); techs only have the slot
    clearInterval(tick); tick = null;
    var clk = h.querySelector('[data-md-clock]');
    if(clk) tick = setInterval(function(){ if(!clk.isConnected){ clearInterval(tick); return; } clk.innerHTML = clockText(+clk.getAttribute('data-md-clock')); }, 1000);
  }
  function paintHome(){ var hs = $('home'); document.body.classList.toggle('mdash-home', !!(hs && getComputedStyle(hs).display !== 'none')); }
  var loading = null;
  function refresh(force){
    if(!me().uid || !phone()){ render(); return; }
    loadLay();
    if(loading) return loading;
    if(!force && Date.now() - S.at < 20000){ render(); return; }
    render();
    loading = (async function(){
      try{ await loadCommon(); render(); await (isMgr() ? loadMgr() : loadTech()); S.at = Date.now(); }catch(e){ console.warn('Hero HQ: phone dashboard', e); }
      loading = null; render();
    })();
    return loading;
  }

  function onClick(e){
    var b = e.target.closest('[data-md]'); if(!b) return;
    var a = b.getAttribute('data-md');
    if(a === 'search'){ var p = $('m-search-pill'); if(p) p.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, metaKey: true, bubbles: true })); }
    else if(a === 'account'){ if(window.hhAccountMenu) window.hhAccountMenu(b); else go('settings'); }
    else if(a === 'bell'){ if(window.hhNotify && window.hhNotify.togglePanel) window.hhNotify.togglePanel(b); else go('announcements'); }
    else if(a === 'start' || a === 'end'){ if(typeof window.foOpenMyDay === 'function') window.foOpenMyDay(a); }
    else if(a === 'day'){ S.day = b.getAttribute('data-day'); render(); var nb = host.querySelector('[data-day="' + S.day + '"]'); if(nb) nb.focus(); }
    else if(a === 'calendar') go('calendar');
    else if(a === 'gear') go('assets', function(){ if(typeof window.assetTab === 'function') window.assetTab('my-tools'); });
    else if(a === 'leaderboard') go('leaderboard');
    else if(a === 'upsells') go('upsells');
    else if(a === 'checks') go('checks');
    else if(a === 'shout'){ if(typeof window.hhShoutOpen === 'function') window.hhShoutOpen(); }
    else if(a === 'requests') go('assets', function(){ if(typeof window.assetTab === 'function') window.assetTab('requests'); });
    else if(a === 'quotes') go('calc');
    else if(a === 'quote'){ var id = b.getAttribute('data-id'); if(b.getAttribute('data-kind') === 'c'){ go('calc', function(){ if(typeof window.hqCalcOpen === 'function') window.hqCalcOpen('/quotes/' + id); }); } else go('pricing'); }
    else if(a === 'board') go('boards');
    else if(a === 'item'){ var iid = b.getAttribute('data-id'); go('boards', function(){ if(window.hqBoards && window.hqBoards.openItem) window.hqBoards.openItem(iid); }); }
    else if(a === 'receive') receive(b);
  }
  async function receive(btn){
    var ids = String(btn.getAttribute('data-ids') || '').split(',').filter(Boolean), c = db(); if(!ids.length || !c) return;
    btn.disabled = true;
    try{
      for(var i = 0; i < ids.length; i++){ var r = await c.rpc('hub_check_receive', { p_id: ids[i] }); if(r.error) throw r.error; }
      if(window.hqChecks && window.hqChecks.reload) await window.hqChecks.reload();
      render();
      snack(plural(ids.length, 'check') + ' marked received', { kind: 'ok', action: 'Undo', onAction: async function(){
        for(var j = 0; j < ids.length; j++) await c.rpc('hub_check_receive', { p_id: ids[j], p_undo: true });
        if(window.hqChecks && window.hqChecks.reload) await window.hqChecks.reload(); render();
      } });
    }catch(err){ btn.disabled = false; snack('Couldn’t mark those checks received. Check your connection and try again.', { kind: 'error' }); }
  }

  // ---------- wiring ----------
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} S.at = 0; setTimeout(function(){ refresh(true); }, 300); };
  if(window.authUser) setTimeout(function(){ refresh(true); }, 300);
  document.addEventListener('hq:today', function(){ render(); });
  var reTimer = null;
  function soon(){ clearTimeout(reTimer); reTimer = setTimeout(render, 150); }
  ['hq:checks', 'hq:equip', 'hq:weather'].forEach(function(n){ document.addEventListener(n, soon); });
  // Checks: a check logged or marked received (js/checks.js sends hq:checks-changed) shows on Home right away; coming
  // back to Home or to the app reloads them too, so the tiles are right even without the event.
  var ckAt = 0;
  function checksAgain(force){
    var C = window.hqChecks; if(!C || !C.reload || !me().uid) return;
    if(!force && Date.now() - ckAt < 10000) return;
    ckAt = Date.now();
    Promise.resolve(C.reload()).then(soon, function(){});
  }
  document.addEventListener('hq:checks-changed', function(){ soon(); setTimeout(function(){ checksAgain(true); }, 300); });
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible' && host && host.isConnected && phone()){ checksAgain(); refresh(false); } });
  var og = window.goTo;
  if(typeof og === 'function'){ window.goTo = function(s){ var r = og.apply(this, arguments); setTimeout(paintHome, 0); if(s === 'home') setTimeout(function(){ refresh(false); checksAgain(); }, 260); return r; }; }
  var ld = window.employeeDashboardLoad;
  if(typeof ld === 'function'){ window.employeeDashboardLoad = function(){ var r = ld.apply(this, arguments); setTimeout(function(){ refresh(false); }, 400); return r; }; }
  function watchHome(){ var hs = $('home'); if(!hs || hs.__mdw) return; hs.__mdw = 1; try{ new MutationObserver(function(){ paintHome(); }).observe(hs, { attributes: true, attributeFilter: ['style', 'class'] }); }catch(e){} }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchHome); else watchHome();
  try{ window.matchMedia(PHONE).addEventListener('change', function(){ refresh(false); }); window.matchMedia(WIDE).addEventListener('change', function(){ render(); }); }catch(e){}
  setInterval(function(){ if(document.visibilityState === 'visible' && host && host.isConnected && phone()) refresh(false); }, 60000);
  window.hqMobDash = { refresh: function(){ return refresh(true); }, render: render, state: S, edit: openEditor, layout: function(){ return lay(); } };
})();
