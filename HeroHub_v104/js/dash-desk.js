// Hero HQ dashboard on laptops and desktops (1024 px and wider; css/desk.css):
//  - a short greeting line replaces the big blue banner, and Start / End my day stays off the desktop dashboard
//    (phones keep both);
//  - "At a glance": four number tiles each person picks for themselves (hub_user_prefs.data.tiles, cached locally);
//  - the High priority card (#hq-prio-card, a dashboard widget for managers): Urgent / High board items that aren't
//    done, from every board. Managers set what it shows for everyone (hub_content 'dash.priority', saved through
//    hub_dash_priority_set); each person switches between Everyone and Mine.
// Also: the N key runs the page's main "new" button (the floating button) on any screen.
(function(){
  'use strict';
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 18) : ''; }
  function me(){ return window.authUser || {}; }
  function db(){ return window.HubDB && window.HubDB.client; }
  function isMgr(){ var r = String(me().role || '').toLowerCase(); return r === 'manager' || r === 'admin'; }
  function ymd(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function todayYmd(){ return ymd(new Date()); }
  function addDays(n){ var d = new Date(); d.setDate(d.getDate() + n); return ymd(d); }
  function money(n){ return '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  function num(id){ var el = $(id); if(!el) return null; var n = parseInt(String(el.textContent || '').replace(/[^\d-]/g, ''), 10); return isNaN(n) ? null : n; }
  function plural(n, a, b){ return n + ' ' + (n === 1 ? a : (b || a + 's')); }
  function initials(n){ return String(n || '').trim().split(/\s+/).map(function(p){ return p.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?'; }
  function go(screen, then){
    if(typeof window.hubSwitchTab === 'function') try{ window.hubSwitchTab('operations'); }catch(e){}
    setTimeout(function(){ if(typeof window.goTo === 'function') window.goTo(screen); if(then) setTimeout(then, 250); }, 120);
  }
  function snack(m, kind){ if(window.hhSnack) window.hhSnack(m, { kind: kind }); else if(window.pwShowToast) window.pwShowToast(m); }

  // ---------- data the tiles and the High priority card share ----------
  var D = { checks: null, equip: null, board: null };
  async function loadChecks(){
    try{
      var r = await db().from('hub_checks').select('amount, remind_on, created_by').eq('status', 'out');
      if(r.error) throw r.error;
      var rows = r.data || [], t = todayYmd();
      D.checks = { n: rows.length, sum: rows.reduce(function(a, x){ return a + Number(x.amount || 0); }, 0),
        late: rows.filter(function(x){ return x.remind_on && x.remind_on < t; }) };
    }catch(e){ D.checks = D.checks || null; }
  }
  async function loadEquip(){
    try{
      var r = await db().from('hub_equipment_requests').select('status, assignee').eq('status', 'waiting');
      if(r.error) throw r.error;
      var uid = me().uid; D.equip = (r.data || []).filter(function(x){ return isMgr() || x.assignee === uid; }).length;
    }catch(e){}
  }
  var staffNames = {};
  async function loadBoard(){
    if(!isMgr()) { D.board = null; return; }
    try{
      var c = db();
      var res = await Promise.all([
        c.from('hub_boards').select('id, name, archived'),
        c.from('hub_board_columns').select('id, board_id, builtin, type, settings, pos'),
        c.from('hub_board_groups').select('id, name, board_id'),
        c.from('hub_board_items').select('id, board_id, group_id, title, vals, done_at, updated_at').is('done_at', null).limit(3000),
        c.from('hub_staff').select('user_id, display_name')
      ]);
      res.forEach(function(r){ if(r.error) throw r.error; });
      (res[4].data || []).forEach(function(s){ staffNames[s.user_id] = s.display_name; });
      var boards = {}; (res[0].data || []).forEach(function(b){ if(!b.archived) boards[b.id] = { id: b.id, name: b.name, cols: [] }; });
      (res[1].data || []).forEach(function(col){ var b = boards[col.board_id]; if(b) b.cols.push(col); });
      var groups = {}; (res[2].data || []).forEach(function(g){ groups[g.id] = g; if(typeof g.name === 'string' && window.hqTitleCase) g.name = window.hqTitleCase(g.name); });
      var t = todayYmd(), items = [];
      Object.keys(boards).forEach(function(id){
        var b = boards[id], by = function(k){ return b.cols.filter(function(x){ return x.builtin === k; })[0] || null; };
        b.st = by('status'); b.pr = by('priority'); b.du = by('due');
        b.person = b.cols.filter(function(x){ return x.type === 'person'; }).sort(function(x, y){ return (x.pos || 0) - (y.pos || 0); })[0] || null;
      });
      function label(col, v){ var ls = (col && col.settings && col.settings.labels) || []; for(var i = 0; i < ls.length; i++){ if(ls[i].id === v) return ls[i]; } return null; }
      (res[3].data || []).forEach(function(it){
        var b = boards[it.board_id]; if(!b) return;
        var v = it.vals || {}, st = label(b.st, b.st && v[b.st.id]);
        if(st && st.done) return;
        var pr = label(b.pr, b.pr && v[b.pr.id]), due = b.du ? v[b.du.id] : null;
        if(due && typeof due === 'object') due = due.date || due.value || null;
        due = typeof due === 'string' ? due.slice(0, 10) : null;
        var who = b.person ? v[b.person.id] : null; if(Array.isArray(who)) who = who[0];
        var g = groups[it.group_id];
        items.push({ id: it.id, title: it.title, board: b.id, boardName: b.name, group: g && g.kind !== 'inbox' ? g.name : (g ? 'Inbox' : ''),
          pri: pr ? String(pr.name || '') : '', priColor: pr && pr.color, status: st ? String(st.name || '') : '', stColor: st && st.color,
          due: due, late: !!(due && due < t), who: typeof who === 'string' ? who : null, at: it.updated_at });
      });
      D.board = { boards: boards, items: items };
    }catch(e){ console.warn('Hero HQ: could not load board items for the dashboard', e); D.board = D.board || null; }
  }
  function priRank(p){ var i = ['urgent', 'high', 'medium', 'low'].indexOf(String(p || '').toLowerCase()); return i < 0 ? 4 : i; }

  // ---------- At a glance tiles ----------
  // id: [title, icon, tone, who ('all' | 'mgr' | 'field'), value() -> { v, sub, hot } | null, go()]
  function todayD(){ return window.hqTodayData || null; }
  var TILES = {
    checks_out: ['Checks not received', 'cheque', 'wa', 'mgr', function(){ var c = D.checks; return c && { v: money(c.sum), sub: plural(c.n, 'check') + ' not received', hot: c.n > 0 }; }, function(){ go('checks'); }],
    my_checks: ['My checks to turn in', 'cheque', 'wa', 'field', function(){ var c = D.checks; return c && { v: String(c.n), sub: c.n ? money(c.sum) + ' to bring to the office' : 'Checks to turn in', hot: c.late.length > 0 }; }, function(){ go('checks'); }],
    checks_late: ['Overdue checks', 'alert-triangle', 'er', 'mgr', function(){ var c = D.checks; if(!c) return null; var s = c.late.reduce(function(a, x){ return a + Number(x.amount || 0); }, 0); return { v: String(c.late.length), sub: c.late.length ? money(s) + ' past reminder date' : 'Overdue checks', hot: c.late.length > 0 }; }, function(){ go('checks'); }],
    upsells: ['Upsells to approve', 'check-circle', 'ok', 'mgr', function(){ var n = num('hq-upq-count'); return n == null ? { v: '0', sub: 'Upsells to approve' } : { v: String(n), sub: 'Upsells to approve', hot: n > 0 }; }, function(){ go('upsells'); }],
    pto_review: ['Time Off to review', 'calendar-event', 'pr', 'mgr', function(){ var n = num('ed-admin-pto'); return n == null ? null : { v: String(n), sub: 'Time off to review', hot: n > 0 }; }, function(){ go('timeoff', function(){ if(typeof window.showManagerEntry === 'function') window.showManagerEntry(); }); }],
    truck_issues: ['Open truck issues', 'truck', 'er', 'mgr', function(){ var d = todayD(); return d && d.issues ? { v: String(d.issues.length), sub: 'Open truck issues', hot: d.issues.length > 0 } : null; }, function(){ go('truckinspect'); }],
    insp_week: ['Truck inspections this week', 'clipboard-check', 'ok', 'mgr', function(){ var d = todayD(), w = d && d.weekSum; if(!w) return null; var bad = w.failed + w.missed; return { v: w.need ? w.done + '/' + w.need : '0', sub: bad ? [w.failed ? w.failed + ' with issues' : '', w.missed ? w.missed + ' missed' : ''].filter(Boolean).join(', ') : 'Inspections done this week', hot: bad > 0 }; }, function(){ go('truckinspect'); }],
    trucks_out: ['Trucks out today', 'truck', 'pr', 'mgr', function(){ var d = todayD(); return d && d.rolling ? { v: String(d.rolling.length), sub: 'Trucks out today' } : null; }, function(){ go('truckinspect'); }],
    tools_repair: ['Tools that need repair', 'tool', 'wa', 'mgr', function(){ var d = todayD(); return d && d.repair ? { v: String(d.repair.length), sub: 'Tools need repair', hot: d.repair.length > 0 } : null; }, function(){ go('assets'); }],
    tools_out: ['Tools checked out', 'tool', 'pr', 'mgr', function(){ var n = num('ed-admin-checked'); return n == null ? null : { v: String(n), sub: 'Tools checked out' }; }, function(){ go('assets'); }],
    equip: ['Equipment requests', 'clipboard-check', 'pr', 'all', function(){ return D.equip == null ? null : { v: String(D.equip), sub: isMgr() ? 'Requests waiting' : 'Requests for you', hot: D.equip > 0 }; }, function(){ go('assets', function(){ if(typeof window.assetTab === 'function') window.assetTab('requests'); }); }],
    off_today: ['Off today', 'calendar-event', 'pr', 'all', function(){ var d = todayD(); return d && d.off ? { v: String(d.off.length), sub: d.off.length === 1 ? 'Person off today' : 'People off today' } : null; }, function(){ go('calendar'); }],
    my_tools: ['My tools out', 'tool', 'pr', 'all', function(){ var n = num('ed-my-tools'); return n == null ? null : { v: String(n), sub: 'Tools checked out to me' }; }, function(){ go('assets', function(){ if(typeof window.assetTab === 'function') window.assetTab('my-tools'); }); }],
    ack: ['Announcements to read', 'speakerphone', 'pr', 'all', function(){ var n = num('ed-ack-needed'); return n == null ? null : { v: String(n), sub: 'Announcements to acknowledge', hot: n > 0 }; }, function(){ if(typeof window.hubSwitchTab === 'function') window.hubSwitchTab('chat'); setTimeout(function(){ window.goTo && window.goTo('announcements'); }, 120); }],
    board_urgent: ['Urgent board items', 'layout-kanban', 'er', 'mgr', function(){ var b = D.board; if(!b) return null; var n = b.items.filter(function(i){ return priRank(i.pri) === 0; }).length; return { v: String(n), sub: 'Urgent board items', hot: n > 0 }; }, function(){ go('boards'); }],
    board_late: ['Overdue board items', 'clock-hour-4', 'er', 'mgr', function(){ var b = D.board; if(!b) return null; var n = b.items.filter(function(i){ return i.late; }).length; return { v: String(n), sub: 'Overdue board items', hot: n > 0 }; }, function(){ go('boards'); }],
    board_week: ['Board items due this week', 'clock-hour-4', 'wa', 'mgr', function(){ var b = D.board; if(!b) return null; var t = todayYmd(), e = addDays(7), n = b.items.filter(function(i){ return i.due && i.due >= t && i.due <= e; }).length; return { v: String(n), sub: 'Due in the next 7 days' }; }, function(){ go('boards'); }],
    board_mine: ['Board items assigned to me', 'user', 'pr', 'mgr', function(){ var b = D.board; if(!b) return null; var u = me().uid, n = b.items.filter(function(i){ return i.who === u; }).length; return { v: String(n), sub: 'Assigned to me' }; }, function(){ go('boards'); }]
  };
  var GROUPS = [['Money & office', ['checks_out', 'my_checks', 'checks_late', 'upsells']], ['Boards', ['board_urgent', 'board_late', 'board_week', 'board_mine']], ['Team & equipment', ['pto_review', 'off_today', 'insp_week', 'truck_issues', 'trucks_out', 'tools_repair', 'tools_out', 'my_tools', 'equip', 'ack']]];
  function tileOk(id){ var t = TILES[id]; if(!t) return false; return t[3] === 'all' || (t[3] === 'mgr' ? isMgr() : !isMgr()); }
  function defaultTiles(){ return isMgr() ? ['checks_out', 'board_urgent', 'pto_review', 'truck_issues'] : ['my_checks', 'my_tools', 'ack', 'off_today']; }
  var tiles = null;
  function tilesKey(){ return 'hq-tiles-' + (me().uid || 'anon'); }
  function cleanTiles(a){ return (Array.isArray(a) ? a : []).filter(function(id, i, x){ return tileOk(id) && x.indexOf(id) === i; }).slice(0, 4); }
  function myTiles(){ if(tiles) return tiles; try{ var c = JSON.parse(localStorage.getItem(tilesKey()) || 'null'); if(c){ tiles = cleanTiles(c); return tiles; } }catch(e){} return defaultTiles(); }
  async function loadTiles(){
    try{
      var t;
      if(window.hqPrefs) t = await window.hqPrefs.get('tiles', true);
      else { var r = await db().from('hub_user_prefs').select('data').eq('user_id', me().uid).maybeSingle(); t = r.data && r.data.data && r.data.data.tiles; }
      tiles = Array.isArray(t) ? cleanTiles(t) : null;
      try{ localStorage.setItem(tilesKey(), JSON.stringify(tiles)); }catch(e){}
      paintTiles();
    }catch(e){}
  }
  async function saveTiles(list){
    tiles = list;
    try{ localStorage.setItem(tilesKey(), JSON.stringify(list)); }catch(e){}
    paintTiles();
    try{
      if(window.hqPrefs){ await window.hqPrefs.set('tiles', list || null); return; }
      var c = db(), cur = await c.from('hub_user_prefs').select('data').eq('user_id', me().uid).maybeSingle();
      var data = (cur.data && cur.data.data) || {};
      if(list) data.tiles = list; else delete data.tiles;
      var res = await c.from('hub_user_prefs').upsert({ user_id: me().uid, data: data, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      if(res.error) throw res.error;
    }catch(e){ snack('Couldn’t save your tiles. They’ll stay on this device.', 'error'); }
  }
  // Calm summary: when the tiles are loaded, one card says what's clear in a sentence and shows only the figures above
  // zero, as chips that open their pages. [chip text for n, the "clear" words for 0]
  var SAY = {
    checks_out: [function(n){ return plural(n, 'check') + ' not received'; }, 'no checks waiting'],
    my_checks: [function(n){ return plural(n, 'check') + ' to turn in'; }, 'no checks to turn in'],
    checks_late: [function(n){ return plural(n, 'overdue check'); }, 'no overdue checks'],
    upsells: [function(n){ return plural(n, 'upsell') + ' to approve'; }, 'no upsells to approve'],
    pto_review: [function(n){ return plural(n, 'time off request') + ' to review'; }, 'no time off to review'],
    truck_issues: [function(n){ return plural(n, 'open truck issue'); }, 'no truck issues'],
    insp_week: [function(n){ return plural(n, 'missed or failed inspection'); }, 'no missed inspections'],
    trucks_out: [function(n){ return plural(n, 'truck') + ' out today'; }, 'no trucks out'],
    tools_repair: [function(n){ return n === 1 ? '1 tool needs repair' : n + ' tools need repair'; }, 'no tools need repair'],
    tools_out: [function(n){ return plural(n, 'tool') + ' checked out'; }, 'no tools checked out'],
    equip: [function(n){ return plural(n, 'equipment request'); }, 'no equipment requests'],
    off_today: [function(n){ return n + ' off today'; }, 'no one off today'],
    my_tools: [function(n){ return plural(n, 'tool') + ' checked out to you'; }, 'no tools checked out to you'],
    ack: [function(n){ return plural(n, 'announcement') + ' to read'; }, 'no announcements to read'],
    board_urgent: [function(n){ return plural(n, 'urgent board item'); }, 'no urgent board items'],
    board_late: [function(n){ return plural(n, 'overdue board item'); }, 'no overdue board items'],
    board_week: [function(n){ return plural(n, 'board item') + ' due this week'; }, 'nothing due on boards this week'],
    board_mine: [function(n){ return plural(n, 'board item') + ' for you'; }, 'no board items for you']
  };
  function tileCount(id, val){
    if(id === 'checks_out' || id === 'my_checks') return D.checks ? D.checks.n : 0;
    if(id === 'insp_week'){ var w = todayD() && todayD().weekSum; return w ? (w.failed || 0) + (w.missed || 0) : 0; }
    var n = parseInt(String(val.v).replace(/[^\d-]/g, ''), 10); return isNaN(n) ? 0 : n;
  }
  var startedAt = 0, WAIT_MS = 6000;   // how long to show loading tiles before summing up what has loaded
  function dayPart(){ var h = new Date().getHours(); return h < 12 ? 'this morning' : h < 17 ? 'this afternoon' : 'this evening'; }
  function calmHtml(list){
    var hot = [], clear = [];
    list.forEach(function(x){ if(!x.val || !SAY[x.id]) return; var n = tileCount(x.id, x.val); if(n > 0) hot.push({ id: x.id, n: n }); else clear.push(SAY[x.id][1]); });
    var head = !hot.length ? 'Nothing needs you ' + dayPart() : clear.length ? 'Nothing else needs you ' + dayPart() : 'A few things need you ' + dayPart();
    var line = clear.length ? clear.join(', ') + '.' : 'Open one to get started.';
    line = line.charAt(0).toUpperCase() + line.slice(1);
    return '<div class="hq-calm' + (hot.length ? ' has-chips' : '') + '"><span class="hq-calm-ok" aria-hidden="true">' + ic('check', 22) + '</span>' +
      '<div class="hq-calm-tx"><b>' + esc(head) + '</b><small>' + esc(line) + '</small></div>' +
      (hot.length ? '<div class="hq-calm-chips">' + hot.map(function(x){ return '<button type="button" class="hq-calm-chip" data-tile="' + x.id + '">' + esc(SAY[x.id][0](x.n)) + '</button>'; }).join('') + '</div>' : '') + '</div>';
  }
  function paintTiles(){
    var box = $('hq-glance-tiles'); if(!box || !me().uid) return;
    var list = myTiles();
    var vals = list.map(function(id){ var v = null; try{ v = TILES[id][4](); }catch(e){} return { id: id, val: v }; });
    var waiting = vals.some(function(x){ return !x.val; }) && (!startedAt || Date.now() - startedAt < WAIT_MS);
    var any = vals.some(function(x){ return x.val && SAY[x.id]; });
    if(list.length && !waiting && any){
      var html = calmHtml(vals);
      box.classList.add('is-calm');
      if(box.__calm !== html){ box.innerHTML = html; box.__calm = html; }
      return;
    }
    box.classList.remove('is-calm'); box.__calm = null;
    box.innerHTML = list.map(function(id){
      var t = TILES[id], val = null; try{ val = t[4](); }catch(e){}
      return '<button type="button" class="hq-tile' + (val && val.hot ? ' is-hot' : '') + (val ? '' : ' is-loading') + '" data-tile="' + id + '">' +
        '<span class="hq-tile-ic is-' + t[2] + '" aria-hidden="true">' + ic(t[1], 20) + '</span>' +
        '<span class="hq-tile-tx"><strong>' + (val ? esc(val.v) : '<i class="hq-sk"></i>') + '</strong><small>' + esc(val ? val.sub : t[0]) + '</small></span></button>';
    }).join('');
  }
  function openTilePicker(){
    if(!window.hhSheet) return;
    var pick = myTiles().slice(), dragI = -1;
    var body = document.createElement('div'); body.className = 'hq-tp';
    function render(){
      body.innerHTML = '<p class="hq-tp-lead">Choose up to 4. Drag to reorder. Only you see your choice.</p>' +
        '<ol class="hq-tp-slots">' + pick.map(function(id, i){ var t = TILES[id]; return '<li draggable="true" data-i="' + i + '"><span class="hq-tp-grip" aria-hidden="true">⠿</span><span class="hq-tile-ic is-' + t[2] + '">' + ic(t[1], 17) + '</span><span class="hq-tp-n">' + esc(t[0]) + '</span>' +
          '<span class="hq-tp-mv"><button type="button" data-up="' + i + '" aria-label="Move ' + esc(t[0]) + ' earlier"' + (i ? '' : ' disabled') + '>' + ic('chevron-left', 16) + '</button><button type="button" data-down="' + i + '" aria-label="Move ' + esc(t[0]) + ' later"' + (i < pick.length - 1 ? '' : ' disabled') + '>' + ic('chevron-right', 16) + '</button></span>' +
          '<button type="button" class="hq-tp-x" data-rm="' + i + '" aria-label="Remove ' + esc(t[0]) + '">' + ic('x', 16) + '</button></li>'; }).join('') +
        (pick.length < 4 ? '<li class="is-empty">' + (4 - pick.length) + ' open ' + (4 - pick.length === 1 ? 'spot' : 'spots') + ': add one below</li>' : '') + '</ol>' +
        GROUPS.map(function(g){
          var ids = g[1].filter(tileOk); if(!ids.length) return '';
          return '<h4 class="hq-tp-h">' + esc(g[0]) + '</h4><div class="hq-tp-opts">' + ids.map(function(id){
            var t = TILES[id], on = pick.indexOf(id) >= 0;
            return '<button type="button" class="hq-tp-opt" data-add="' + id + '" aria-pressed="' + on + '"' + (!on && pick.length >= 4 ? ' disabled' : '') + '><span class="hq-tile-ic is-' + t[2] + '">' + ic(t[1], 16) + '</span><span>' + esc(t[0]) + '</span>' + ic(on ? 'check' : 'plus', 16) + '</button>';
          }).join('') + '</div>';
        }).join('');
    }
    body.addEventListener('click', function(e){
      var b = e.target.closest('button'); if(!b) return;
      if(b.hasAttribute('data-add')){ var id = b.getAttribute('data-add'), i = pick.indexOf(id); if(i >= 0) pick.splice(i, 1); else if(pick.length < 4) pick.push(id); }
      else if(b.hasAttribute('data-rm')) pick.splice(+b.getAttribute('data-rm'), 1);
      else if(b.hasAttribute('data-up')){ var u = +b.getAttribute('data-up'); pick.splice(u - 1, 0, pick.splice(u, 1)[0]); }
      else if(b.hasAttribute('data-down')){ var d = +b.getAttribute('data-down'); pick.splice(d + 1, 0, pick.splice(d, 1)[0]); }
      else return;
      render();
    });
    body.addEventListener('dragstart', function(e){ var li = e.target.closest('li[data-i]'); if(!li) return; dragI = +li.getAttribute('data-i'); li.classList.add('is-drag'); try{ e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragI)); }catch(x){} });
    body.addEventListener('dragover', function(e){ if(dragI >= 0 && e.target.closest('li[data-i]')) e.preventDefault(); });
    body.addEventListener('drop', function(e){ var li = e.target.closest('li[data-i]'); if(!li || dragI < 0) return; e.preventDefault(); var to = +li.getAttribute('data-i'); pick.splice(to, 0, pick.splice(dragI, 1)[0]); dragI = -1; render(); });
    body.addEventListener('dragend', function(){ dragI = -1; render(); });
    render();
    window.hhSheet({ title: 'Customize your tiles', body: body, wide: 560, actions: [
      { label: 'Reset to default', kind: 'text', run: function(){ saveTiles(null); snack('Tiles reset'); } },
      { label: 'Cancel', kind: 'text' },
      { label: 'Save', kind: 'filled', run: function(){ if(!pick.length){ snack('Pick at least one tile', 'error'); return false; } saveTiles(pick.slice()); snack('Tiles saved'); } }
    ] });
  }

  // ---------- greeting + tiles markup ----------
  function partOfDay(){ var h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
  function first(){ return String(me().username || '').trim().split(/\s+/)[0]; }
  function paintHead(){
    var h = $('hq-desk-hello'); if(!h || !me().uid) return;
    h.textContent = partOfDay() + (first() ? ', ' + first() : '');
    var d = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    $('hq-desk-sub').textContent = d;   // just the date: the forecast has its own card
  }
  function build(){
    var dash = $('employee-dashboard'); if(!dash || $('hq-desk-head')) return !!dash;
    var head = document.createElement('header'); head.id = 'hq-desk-head'; head.className = 'hq-desk-head';
    head.innerHTML = '<div><h1 id="hq-desk-hello">' + partOfDay() + '</h1><p id="hq-desk-sub"></p></div>';
    var glance = document.createElement('section'); glance.id = 'hq-glance'; glance.className = 'hq-glance'; glance.setAttribute('aria-label', 'At a glance');
    glance.innerHTML = '<div class="hq-glance-bar"><span>At a Glance</span><button type="button" id="hq-glance-edit">' + ic('edit', 14) + 'Customize</button></div><div id="hq-glance-tiles" class="hq-glance-tiles"></div>';
    dash.insertBefore(glance, dash.firstChild); dash.insertBefore(head, glance);
    $('hq-glance-edit').onclick = function(){ if(typeof window.hhDashEdit === 'function' && document.querySelector('.hq-w')) window.hhDashEdit(true); else openTilePicker(); };
    $('hq-glance-tiles').addEventListener('click', function(e){ var b = e.target.closest('[data-tile]'); if(b && TILES[b.getAttribute('data-tile')]) TILES[b.getAttribute('data-tile')][5](); });
    // Numbers other parts of the dashboard already keep up to date.
    var mo = new MutationObserver(function(){ clearTimeout(mo.t); mo.t = setTimeout(function(){ paintTiles(); paintHead(); }, 120); });
    ['hq-upq-count', 'ed-admin-pto', 'ed-admin-checked', 'ed-my-tools', 'ed-ack-needed'].forEach(function(id){ var el = $(id); if(el) mo.observe(el, { childList: true, characterData: true, subtree: true }); });
    document.addEventListener('hq:today', function(){ paintTiles(); });
    return true;
  }

  // ---------- High priority card ----------
  var PDEF = { title: 'High priority', boards: 'all', pri: ['urgent', 'high'], overdue: true, soon: false, stuck: false, max: 5 };
  var pset = JSON.parse(JSON.stringify(PDEF));
  function whoMode(){ try{ return localStorage.getItem('hq-prio-who') === 'me' ? 'me' : 'all'; }catch(e){ return 'all'; } }
  async function loadPrioSettings(){
    try{
      var r = await db().from('hub_content').select('data').eq('id', 'dash.priority').maybeSingle();
      var b = r.data && r.data.data && r.data.data.body;
      pset = Object.assign(JSON.parse(JSON.stringify(PDEF)), b ? JSON.parse(b) : {});
    }catch(e){}
  }
  function prioItems(){
    var b = D.board; if(!b) return null;
    var t = todayYmd(), soon = addDays(3), u = me().uid, mine = whoMode() === 'me';
    var pri = (pset.pri || []).map(function(x){ return String(x).toLowerCase(); });
    return b.items.filter(function(i){
      if(pset.boards !== 'all' && Array.isArray(pset.boards) && pset.boards.indexOf(i.board) < 0) return false;
      if(mine && i.who !== u) return false;
      return pri.indexOf(i.pri.toLowerCase()) >= 0 || (pset.overdue && i.late) || (pset.soon && i.due && i.due >= t && i.due <= soon) || (pset.stuck && /stuck/i.test(i.status));
    }).sort(function(x, y){ return priRank(x.pri) - priRank(y.pri) || (y.late - x.late) || String(x.due || '9999').localeCompare(String(y.due || '9999')) || String(x.title).localeCompare(String(y.title)); });
  }
  function fmtDue(d){
    if(!d) return '';
    var t = todayYmd(); if(d < t) return 'Overdue'; if(d === t) return 'Today'; if(d === addDays(1)) return 'Tomorrow';
    var x = new Date(d + 'T12:00:00'); if(d <= addDays(6)) return x.toLocaleDateString('en-US', { weekday: 'short' });
    return x.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  // The line under the title, in plain words. Items show when their priority is picked OR they match an extra
  // (overdue / due in 3 days / stuck), from the picked boards: "Showing urgent and high items, plus anything overdue,
  // from all boards"; "Showing anything stuck from the Field board".
  function andList(a, w){ return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' ' + (w || 'and') + ' ' + a[a.length - 1]; }
  function prioSummary(st){
    var pri = ['urgent', 'high', 'medium', 'low'].filter(function(p){ return (st.pri || []).map(function(x){ return String(x).toLowerCase(); }).indexOf(p) >= 0; });
    var ex = []; if(st.overdue) ex.push('overdue'); if(st.soon) ex.push('due in the next 3 days'); if(st.stuck) ex.push('stuck');
    var what;
    if(pri.length === 4) what = 'items of every priority';
    else if(pri.length) what = andList(pri) + ' items';
    if(!what && !ex.length) return 'No filters set. Open Settings to choose what shows here.';
    if(!what) what = 'anything ' + andList(ex, 'or');
    else if(ex.length) what += ', plus anything ' + andList(ex, 'or') + ',';
    var from;
    if(st.boards === 'all' || !Array.isArray(st.boards) || !st.boards.length) from = 'all boards';
    else {
      var bs = D.board && D.board.boards, names = st.boards.map(function(id){ return bs && bs[id] && bs[id].name; });
      if(names.every(Boolean) && names.length <= 3) from = 'the ' + andList(names) + ' board' + (names.length === 1 ? '' : 's');
      else from = plural(st.boards.length, 'board');
    }
    return 'Showing ' + what + ' from ' + from;
  }
  function paintPrio(){
    var card = $('hq-prio-card'); if(!card) return;
    card.hidden = !isMgr(); if(!isMgr()) return;
    $('hq-prio-title').textContent = pset.title || 'High priority';
    var gear = $('hq-prio-gear'); gear.hidden = false;
    if(!gear.innerHTML){ gear.innerHTML = ic('settings', 18) + '<span class="hq-prio-gear-t">Settings</span>'; gear.setAttribute('aria-label', 'High priority settings'); gear.title = 'High priority settings'; }
    card.querySelectorAll('[data-prio-who]').forEach(function(b){ b.setAttribute('aria-pressed', String(b.getAttribute('data-prio-who') === whoMode())); });
    $('hq-prio-sub').textContent = prioSummary(pset);
    var list = $('hq-prio-list'), items = prioItems();
    list.setAttribute('aria-busy', String(!items));
    if(!items){ list.innerHTML = '<div class="hq-prio-sk"><i></i><i></i><i></i></div>'; return; }
    if(!items.length){ list.innerHTML = '<div class="hq-prio-empty">' + ic('check-circle', 20) + '<span>' + (whoMode() === 'me' ? 'Nothing high priority assigned to you.' : 'Nothing high priority right now.') + '</span></div>'; return; }
    var max = Math.max(1, Math.min(20, +pset.max || 5));
    list.innerHTML = items.slice(0, max).map(function(i){
      var bar = i.priColor || (i.late ? '#D1345B' : '#8696AA'), who = i.who && staffNames[i.who];
      return '<button type="button" class="hq-prio-row" data-prio-item="' + esc(i.id) + '" style="--bar:' + esc(bar) + '">' +
        '<span class="hq-prio-main"><strong>' + esc(i.title) + '</strong><small>' + esc(i.boardName + (i.group ? ', ' + i.group : '')) + (i.pri ? ', <b class="hq-prio-tag"><i aria-hidden="true" style="background:' + esc(bar) + '"></i>' + esc(i.pri) + '</b>' : '') + '</small></span>' +
        '<span class="hq-prio-st">' + (i.status ? '<span style="--c:' + esc(i.stColor || '#757575') + '">' + esc(i.status) + '</span>' : '') + '</span>' +
        '<span class="hq-prio-due' + (i.late ? ' is-late' : i.due === todayYmd() ? ' is-today' : '') + '">' + esc(fmtDue(i.due)) + '</span>' +
        '<span class="hq-prio-av" title="' + esc(who || 'Unassigned') + '">' + (who ? esc(initials(who)) : '') + '</span>' +
        '<span class="hq-prio-go" aria-hidden="true">' + ic('chevron-right', 16) + '</span></button>';
    }).join('') + (items.length > max ? '<button type="button" class="hq-prio-more" data-prio-all>See all ' + items.length + ' on Boards</button>' : '');
  }
  function openPrioSettings(){
    if(!window.hhSheet || !isMgr()) return;
    var s = JSON.parse(JSON.stringify(pset)), bl = D.board ? Object.keys(D.board.boards).map(function(k){ return D.board.boards[k]; }).sort(function(a, b){ return a.name.localeCompare(b.name); }) : [];
    var body = document.createElement('div'); body.className = 'hq-ps';
    function chip(attr, val, on, label){ return '<button type="button" class="m3-chip" ' + attr + '="' + esc(val) + '" aria-pressed="' + !!on + '">' + (on ? ic('check', 14) : '') + esc(label) + '</button>'; }
    function render(){
      var all = s.boards === 'all';
      body.innerHTML = '<p class="hq-tp-lead">Choose which board items show on the dashboard. This applies to every manager; each person can still switch between Everyone and Mine.</p>' +
        '<label class="m3-field"><span>Title</span><input type="text" id="hq-ps-title" maxlength="40" value="' + esc(s.title) + '"></label>' +
        '<h4 class="hq-tp-h">Boards</h4><div class="m3-chips">' + chip('data-b', 'all', all, 'All boards') + bl.map(function(b){ return chip('data-b', b.id, !all && s.boards.indexOf(b.id) >= 0, b.name); }).join('') + '</div>' +
        '<h4 class="hq-tp-h">Priority</h4><div class="m3-chips">' + ['urgent', 'high', 'medium', 'low'].map(function(p){ return chip('data-p', p, s.pri.indexOf(p) >= 0, p.charAt(0).toUpperCase() + p.slice(1)); }).join('') + '</div>' +
        '<h4 class="hq-tp-h">Also include</h4><div class="m3-chips">' + chip('data-x', 'overdue', s.overdue, 'Anything overdue') + chip('data-x', 'soon', s.soon, 'Due in the next 3 days') + chip('data-x', 'stuck', s.stuck, 'Stuck') + '</div>' +
        '<h4 class="hq-tp-h">Show at most</h4><div class="m3-chips">' + [3, 5, 8, 12].map(function(n){ return chip('data-m', n, +s.max === n, n + ' items'); }).join('') + '</div>' +
        '<p class="hq-tp-note">Items marked Done are always hidden.</p>';
    }
    body.addEventListener('input', function(e){ if(e.target.id === 'hq-ps-title') s.title = e.target.value; });
    body.addEventListener('click', function(e){
      var b = e.target.closest('button'); if(!b) return;
      if(b.hasAttribute('data-b')){ var v = b.getAttribute('data-b'); if(v === 'all') s.boards = 'all'; else { var a = s.boards === 'all' ? [] : s.boards, i = a.indexOf(v); if(i >= 0) a.splice(i, 1); else a.push(v); s.boards = a.length ? a : 'all'; } }
      else if(b.hasAttribute('data-p')){ var p = b.getAttribute('data-p'), j = s.pri.indexOf(p); if(j >= 0) s.pri.splice(j, 1); else s.pri.push(p); }
      else if(b.hasAttribute('data-x')){ var k = b.getAttribute('data-x'); s[k] = !s[k]; }
      else if(b.hasAttribute('data-m')) s.max = +b.getAttribute('data-m');
      else return;
      render();
    });
    render();
    window.hhSheet({ title: 'High priority card', body: body, wide: 520, actions: [
      { label: 'Cancel', kind: 'text' },
      { label: 'Save', kind: 'filled', run: async function(){
        s.title = String(s.title || '').trim().slice(0, 40) || 'High priority';
        if(!s.pri.length && !s.overdue && !s.soon && !s.stuck){ snack('Pick at least one priority or extra', 'error'); return false; }
        try{ var r = await db().rpc('hub_dash_priority_set', { p_body: JSON.stringify(s) }); if(r.error) throw r.error; pset = s; paintPrio(); snack('Saved for everyone'); }
        catch(e){ snack('Couldn’t save: ' + (e.message || e), 'error'); return false; }
      } }
    ] });
  }
  function wirePrio(){
    var card = $('hq-prio-card'); if(!card || card._wired) return; card._wired = true;
    card.addEventListener('click', function(e){
      var w = e.target.closest('[data-prio-who]');
      if(w){ try{ localStorage.setItem('hq-prio-who', w.getAttribute('data-prio-who')); }catch(x){} paintPrio(); return; }
      if(e.target.closest('#hq-prio-gear')){ openPrioSettings(); return; }
      if(e.target.closest('[data-prio-all]')){ go('boards'); return; }
      var r = e.target.closest('[data-prio-item]');
      if(r){ var id = r.getAttribute('data-prio-item'); go('boards', function(){ if(window.hqBoards && window.hqBoards.openItem) window.hqBoards.openItem(id); }); }
    });
  }

  // ---------- refresh ----------
  var busy = false, lastAt = 0;
  async function refresh(){
    if(busy || !me().uid || !db()) return; busy = true; lastAt = Date.now();
    try{
      await Promise.all([loadChecks(), loadEquip(), loadBoard(), isMgr() ? loadPrioSettings() : null]);
    }finally{ busy = false; }
    // The wide menu's red counts: checks waiting and overdue board items (managers).
    if(window.hhNavDeskCount && isMgr()){
      if(D.checks) window.hhNavDeskCount('checks', D.checks.n);
      if(D.board) window.hhNavDeskCount('boards', D.board.items.filter(function(i){ return i.late; }).length);
    }
    paintHead(); paintTiles(); paintPrio();
  }
  function start(){
    if(!build()) return;
    startedAt = Date.now(); setTimeout(paintTiles, WAIT_MS + 50);
    wirePrio(); paintHead(); paintTiles(); paintPrio();
    loadTiles(); refresh();
  }
  setInterval(function(){ if(document.visibilityState === 'visible' && Date.now() - lastAt > 120000) refresh(); }, 30000);
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible' && Date.now() - lastAt > 10000) refresh(); });
  // A check logged or marked received (js/checks.js sends hq:checks-changed): the tiles and the menu's Checks count
  // follow right away. Coming back to Home refreshes too, so they are right even without the event.
  var again = false;
  function refreshNow(){ if(busy){ again = true; return; } refresh().then(function(){ if(again){ again = false; refreshNow(); } }); }
  document.addEventListener('hq:checks-changed', function(){ clearTimeout(refreshNow.t); refreshNow.t = setTimeout(refreshNow, 150); });
  (function watchHome(){
    var hs = $('home'); if(!hs){ if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchHome); return; }
    var was = hs.classList.contains('active');
    new MutationObserver(function(){ var on = hs.classList.contains('active'); if(on && !was && me().uid && Date.now() - lastAt > 3000) refreshNow(); was = on; })
      .observe(hs, { attributes: true, attributeFilter: ['class'] });
  })();
  if(window.hqBoards && window.hqBoards.onChange) window.hqBoards.onChange(function(){ clearTimeout(refresh.t); refresh.t = setTimeout(refresh, 800); });
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} tiles = null; start(); };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ build(); wirePrio(); if(me().uid) start(); });
  else { build(); wirePrio(); if(me().uid) start(); }

  // ---------- N: the page's main "new" action ----------
  document.addEventListener('keydown', function(e){
    if(e.key !== 'n' && e.key !== 'N') return;
    if(e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    var t = e.target, tag = t && t.tagName;
    if(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    if(document.querySelector('.m3-sheet, .sa-dialog:not([hidden]), .m-cmdk:not([hidden])')) return;
    var fab = document.querySelector('.m3-fab:not([hidden])');
    if(fab && fab.offsetParent !== null){ e.preventDefault(); fab.click(); }
  });
  window.hqDashDesk = { refresh: refresh, tiles: TILES, openTiles: openTilePicker, openPrioSettings: openPrioSettings, prioSummary: prioSummary };
})();
