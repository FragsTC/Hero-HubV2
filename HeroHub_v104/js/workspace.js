/* Workspace (the Boards page, reshaped): Today, Tasks and Projects across every manager's board.
   Projects are real records (hub_projects, step 2); any task can be tagged to one. Goals are hub_goals.
   Spec: docs/superpowers/specs/2026-12-15-boards-workspace-design.md. Model: js/workspace-model.js (hqWsModel).
   Writes go through hqBoards.markDone / setDue / markSeen (js/boards.js), so the board and the Workspace agree.
   window.hqWs = { show(tab), refresh(), state }. Managers and admins only; techs never see it. */
(function(){
  'use strict';
  var M = window.hqWsModel;
  var DESK_MQ = '(min-width: 1024px)';
  var TABS = [['today', 'Today'], ['tasks', 'Tasks'], ['projects', 'Projects']];
  var S = { loaded: false, loading: false, err: '', tab: 'today', mine: 'me',
    boards: [], columns: [], groups: [], items: [], activity: [], seen: [], staff: [], jobs: null,
    tasks: [], newItems: [], cleared: {}, sheet: null, by: 'date',
    projects: [], goals: [], projOk: false, proj: null, boardView: false };
  var timer = null, lastLoad = 0;
  try{ var t0 = localStorage.getItem('hq-ws-tab'); if(t0 === 'tasks' || t0 === 'projects') S.tab = t0; var m0 = localStorage.getItem('hq-ws-mine'); if(m0 === 'team') S.mine = 'team'; var b0 = localStorage.getItem('hq-ws-by'); if(b0 === 'list' || b0 === 'project') S.by = b0; }catch(e){}

  // ---------- small helpers ----------
  function me(){ return (window.authUser && window.authUser.uid) || ''; }
  function role(){ return String((window.authUser && window.authUser.role) || '').toLowerCase(); }
  function allowed(){ var r = role(); return r === 'admin' || r === 'manager'; }
  function db(){ return window.HubDB && window.HubDB.client; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 18) : ''; }
  function desk(){ return !!(window.matchMedia && window.matchMedia(DESK_MQ).matches); }
  function reduced(){ return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function pad(n){ return String(n).padStart(2, '0'); }
  // While html.hq-rboards is set (src/boards/mode.js) the React page (src/boards) draws the Workspace: this file
  // keeps loading the data, keeps the state in S and does the saves, draws nothing, and tells the page to redraw
  // with the hq:ws-changed event. Sheets this file would open go to the React page (window.hqBoardsUI).
  function reactOn(){ return document.documentElement.classList.contains('hq-rboards'); }
  function emit(){ try{ document.dispatchEvent(new CustomEvent('hq:ws-changed')); }catch(e){} }
  function today(){ if(window.__hqToday) return window.__hqToday; var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dateOf(s){ var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function longDate(s){ var d = dateOf(s); return DAYS[d.getDay()] + ', ' + MONTHS[d.getMonth()] + ' ' + d.getDate(); }
  function shortDate(s){ var d = dateOf(s); return MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate(); }
  function dueLabel(t){
    if(!t.due) return 'No date';
    if(t.bucket === 'late') return t.daysLate === 1 ? '1 day late' : t.daysLate + ' days late';
    if(t.bucket === 'today') return 'Today';
    if(t.due === M.addDays(today(), 1)) return 'Tomorrow';
    if(t.bucket === 'week') return DAYS[dateOf(t.due).getDay()];
    return shortDate(t.due);
  }
  function ago(iso){
    var m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if(m < 1) return 'Just now'; if(m < 60) return m + 'm ago';
    var h = Math.round(m / 60); if(h < 24) return h + 'h ago';
    var d = Math.round(h / 24); return d === 1 ? 'Yesterday' : d + 'd ago';
  }
  function staffBy(uid){ return S.staff.filter(function(s){ return s.user_id === uid; })[0] || null; }
  function nameOf(uid, fallback){ var s = staffBy(uid); return (s && s.display_name) || fallback || ''; }
  function firstName(uid, fallback){ return String(nameOf(uid, fallback) || '').split(' ')[0]; }
  function initials(uid, fallback){ var n = String(nameOf(uid, fallback) || '').trim(); return n.split(/\s+/).map(function(p){ return p.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?'; }
  function avatar(t){ return '<span class="ws-av" title="' + esc(nameOf(t.ownerUid, t.ownerName)) + '" aria-hidden="true">' + esc(initials(t.ownerUid, t.ownerName)) + '</span>'; }
  function boardOf(id){ return S.boards.filter(function(b){ return b.id === id; })[0] || null; }
  function taskById(id){ return S.tasks.filter(function(t){ return t.id === id; })[0] || null; }
  function canEdit(t){ var b = boardOf(t.boardId); return !!b && (b.owner === me() || (t.raw && t.raw.created_by === me())); }
  function readOnlyWhy(t){ var b = boardOf(t.boardId); return 'Only ' + (firstName(b && b.owner, b && b.owner_name) || 'the board’s owner') + ' can change this'; }
  function hasDone(t){
    var st = S.columns.filter(function(c){ return c.board_id === t.boardId && c.builtin === 'status'; })[0];
    return !!(st && !st.hidden && st.settings && (st.settings.labels || []).some(function(l){ return l && l.done; }));
  }
  function ctxOf(t){
    var b = boardOf(t.boardId), owner = b && staffBy(b.owner);
    return { item: t.raw, board: b, columns: S.columns.filter(function(c){ return c.board_id === t.boardId; }),
      groups: S.groups.filter(function(g){ return g.board_id === t.boardId; }), items: S.items.filter(function(i){ return i.board_id === t.boardId; }),
      ownerGone: !owner || owner.active === false || (owner.role !== 'admin' && owner.role !== 'manager') };
  }
  function snack(msg, o){ if(window.hhSnack) return window.hhSnack(msg, o || {}); if(window.hhToast) window.hhToast(msg); }
  function weekStart(){ return M.weekStartOf(today()); }

  // ---------- data ----------
  function rows(res){ return res && !res.error && Array.isArray(res.data) ? res.data : []; }
  function safe(p){ return Promise.resolve(p).then(function(r){ return r || { data: null, error: null }; }, function(e){ return { data: null, error: { message: (e && e.message) || 'Could not reach the server.' } }; }); }
  // The API caps rows per request (1000 by default), so page through every item, ordered by id so pages don't
  // overlap, until a page comes back empty. Works whatever the cap is.
  async function allItems(c){
    var out = [], PAGE = 1000;
    for(var from = 0; from < 50000;){
      var r = await safe(c.from('hub_board_items').select('*').order('id', { ascending: true }).range(from, from + PAGE - 1));
      if(r.error) return r;
      var got = rows(r); if(!got.length) break;
      out = out.concat(got); from += got.length;
    }
    return { data: out, error: null };
  }
  async function load(){
    if(!allowed() || !db() || S.loading) return;
    S.loading = true; lastLoad = Date.now();
    var since = new Date(Date.now() - 14 * 864e5).toISOString(), c = db();
    var res = await Promise.all([
      safe(c.from('hub_boards').select('*').eq('archived', false)),
      safe(c.from('hub_board_columns').select('*')),
      safe(c.from('hub_board_groups').select('*')),
      allItems(c),
      safe(c.from('hub_board_activity').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(800)),
      safe(c.from('hub_board_item_seen').select('item_id, seen_at').eq('user_id', me())),
      Promise.resolve(window.HubDB && HubDB.staffDirectory ? HubDB.staffDirectory() : []).catch(function(){ return []; }),
      safe(c.from('hub_projects').select('*').neq('status', 'archived')),
      safe(c.from('hub_goals').select('*').eq('month', today().slice(0, 8) + '01'))
    ]);
    S.loading = false;
    if(res[0].error || res[3].error){ S.err = 'Couldn’t load the Workspace. Pull down or reopen to try again.'; render(); return; }
    S.err = '';
    S.boards = rows(res[0]).filter(function(b){ return !b.archived; });
    var ids = {}; S.boards.forEach(function(b){ ids[b.id] = 1; });
    S.columns = rows(res[1]).filter(function(x){ return ids[x.board_id]; });
    S.groups = rows(res[2]).filter(function(x){ return ids[x.board_id]; });
    // Open items, and items finished in the last 7 days (for Done this week and Done today).
    var weekAgo = Date.now() - 7 * 864e5;
    S.items = rows(res[3]).filter(function(x){ return ids[x.board_id]; });
    S.activity = rows(res[4]);
    S.seen = rows(res[5]);
    S.staff = Array.isArray(res[6]) ? res[6] : [];
    // Projects and goals: if the tables aren't there yet (older database) the Projects tab says so and Today falls back to lists.
    S.projOk = !res[7].error; S.projects = rows(res[7]); S.goals = rows(res[8]);
    // allTasks keeps every finished item for project progress (done over all items); tasks drops ones finished over a week ago.
    S.allTasks = M.toTasks({ boards: S.boards, columns: S.columns, groups: S.groups, items: S.items, me: me(), today: today() });
    S.tasks = S.allTasks
      .filter(function(t){ return !t.done || !t.raw.done_at || Date.parse(t.raw.done_at) >= weekAgo; });
    S.tasks.forEach(function(t){ if(!t.ownerName) t.ownerName = nameOf(t.ownerUid); });
    S.newItems = M.newFor({ me: me(), tasks: S.tasks, activity: S.activity, seen: S.seen, now: new Date().toISOString() })
      .filter(function(n){ return !S.cleared[n.task.id]; });
    S.newIds = {}; S.newItems.forEach(function(n){ S.newIds[n.task.id] = 1; });
    S.loaded = true;
    if(S.jobs === null) loadJobs();
    paint();
  }
  async function loadJobs(){
    S.jobs = [];
    var r = await safe(db().rpc('hub_sm_jobs', { p_from: today(), p_to: today(), p_as: null }));
    S.jobs = rows(r);
    if(S.tab === 'today') paint();
  }

  // ---------- shell ----------
  function screen(){ return document.getElementById('boards'); }
  function rootEl(){
    var scr = screen(); if(!scr) return null;
    var r = document.getElementById('ws-root');
    if(!r){
      var br = document.getElementById('boards-root'); if(!br) return null;
      r = document.createElement('div'); r.id = 'ws-root'; r.className = 'ws';
      br.parentNode.insertBefore(r, br);
      wire(r);
    }
    return r;
  }
  function counts(){
    var mine = S.tasks.filter(function(t){ return !t.done && t.ownerUid === me(); });
    return { nw: S.newItems.length, today: mine.filter(function(t){ return t.bucket === 'today'; }).length, late: mine.filter(function(t){ return t.bucket === 'late'; }).length };
  }
  function countLine(){ var n = counts(); return n.nw + ' new, ' + n.today + ' today, ' + n.late + ' late'; }
  function seg(items, cur, attr, label){
    var i = Math.max(0, items.map(function(x){ return x[0]; }).indexOf(cur));
    return '<div class="hq-seg ws-seg" role="tablist" aria-label="' + esc(label) + '" style="--n:' + items.length + ';--i:' + i + '">' +
      items.map(function(x){ return '<button type="button" role="tab" ' + attr + '="' + x[0] + '" aria-selected="' + (x[0] === cur) + '" aria-pressed="' + (x[0] === cur) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
  }
  function head(){
    if(desk()){
      return '<div class="ws-top"><nav class="ws-tabs" role="tablist" aria-label="Workspace">' +
        TABS.map(function(x){ return '<button type="button" role="tab" data-ws-tab="' + x[0] + '" aria-selected="' + (x[0] === S.tab) + '"' + (x[0] === S.tab ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') +
        '</nav><span class="ws-date">' + esc(longDate(today())) + '</span>' +
        (S.tab === 'projects' ? '<button type="button" class="ws-newbtn" data-ws-newproj>' + ic('plus', 16) + '<span>New project</span></button>' : '<button type="button" class="ws-newbtn" data-ws-new>' + ic('plus', 16) + '<span>New task</span></button>') + '</div>';
    }
    var hero = window.hqHero ? window.hqHero({ icon: 'layout-kanban', title: 'Workspace', sub: S.loaded ? countLine() : (S.err ? 'Couldn’t load' : 'Loading…'), body: '', cls: 'ws-hero', label: 'Workspace' }) : '';
    return hero + '<div class="ws-tabrow">' + seg(TABS, S.tab, 'data-ws-tab', 'Workspace') + '</div><button type="button" hidden data-ws-new aria-label="New task"></button>';
  }
  // Background refreshes (timer, board changes) wait while a sheet is open, so typing and pickers aren't wiped.
  function paint(){ if(reactOn()){ if(window.hqFlow && window.hqFlow.dragging){ window.hqFlow.missed = true; return; } emit(); return; } if(S.sheet && document.querySelector('#ws-root .ws-sheet')) return; if(window.hqFlow && window.hqFlow.dragging){ window.hqFlow.missed = true; return; } render(); }
  function scroller(el){
    for(var p = el.parentElement; p && p !== document.body; p = p.parentElement){ var o = getComputedStyle(p).overflowY; if((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p; }
    return document.scrollingElement;
  }
  function render(){
    if(reactOn()){ var r0 = document.getElementById('ws-root'); if(r0) r0.hidden = true; emit(); return; }
    var r = rootEl(); if(!r) return;
    var br = document.getElementById('boards-root');
    if(!allowed()){ r.innerHTML = ''; r.hidden = true; if(br) br.style.display = ''; return; }
    r.hidden = false;
    r.classList.toggle('is-desk', desk());
    var board = S.tab === 'projects' && S.boardView;
    r.classList.toggle('is-projects', board);
    if(br) br.style.display = board ? '' : 'none';
    var body = '';
    if(S.err) body = '<div class="ws-err" role="alert">' + esc(S.err) + '</div>';
    else if(!S.loaded) body = '<div class="ws-loading" aria-busy="true">Loading…</div>';
    else body = S.tab === 'today' ? todayHtml() : S.tab === 'tasks' ? tasksHtml() : projectsHtml();
    // Keep the page where it is: hold the old height while the content is swapped, then put the scroll back.
    var sc = scroller(r), top = sc ? sc.scrollTop : 0, keep = r.querySelector('.ws-body') ? r.querySelector('.ws-body').scrollTop : 0;
    r.style.minHeight = r.offsetHeight ? r.offsetHeight + 'px' : '';
    // Lists that scroll inside a fixed-height card keep their place too.
    var inner = {}; [].forEach.call(r.querySelectorAll('.ws-drow > .ws-card'), function(c){ var l = c.querySelector('.ws-list, .ws-bars'); if(l && l.scrollTop) inner[c.className.split(' ')[1]] = l.scrollTop; });
    // A form in an open sheet keeps what was typed when it re-renders (an error message, a refresh).
    var kept = null, of = r.querySelector('.ws-sheet form');
    if(of && S.sheet && of.getAttribute('data-ws-kind') === S.sheet.kind){ kept = [].map.call(of.elements, function(el){ return el.name ? { n: el.name, v: el.value, t: el.type, c: el.checked } : null; }).filter(Boolean); }
    r.innerHTML = head() + '<div class="ws-body" data-ws-view="' + S.tab + '">' + body + '</div>' + sheetHtml();
    var nf = kept && r.querySelector('.ws-sheet form');
    if(nf) kept.forEach(function(k){ [].forEach.call(nf.elements, function(el){ if(el.name !== k.n) return; if(el.type === 'checkbox' || el.type === 'radio'){ if(el.value === k.v) el.checked = k.c; } else el.value = k.v; }); });
    Object.keys(inner).forEach(function(k){ var l = r.querySelector('.ws-drow > .ws-card.' + k + ' .ws-list'); if(l) l.scrollTop = inner[k]; });
    if(keep) r.querySelector('.ws-body').scrollTop = keep;
    if(sc) sc.scrollTop = top;
    requestAnimationFrame(function(){ snapRows(); r.style.minHeight = ''; if(sc && Math.abs(sc.scrollTop - top) > 1) sc.scrollTop = top; });
    // The project flow (src/flow) is a React view that lives in the slot projDetailHtml leaves for it.
    if(window.hqFlow && window.hqFlow.attach) try{ window.hqFlow.attach(); }catch(e){}
  }

  // ---------- row height (desktop Today): the cards in a row share one fixed height; long lists scroll inside the card ----------
  var DROW_H = 540;
  function snapRows(){
    var r = document.getElementById('ws-root'); if(!r || !desk()) return;
    [].forEach.call(r.querySelectorAll('.ws-drow'), function(row){
      var cards = row.querySelectorAll(':scope > .ws-card');
      var snap = DROW_H;
      [].forEach.call(cards, function(c){ c.style.height = snap + 'px'; });
      row.setAttribute('data-ws-h', snap);
    });
  }

  // ---------- Today ----------
  function myOpen(){ return S.tasks.filter(function(t){ return !t.done && t.ownerUid === me(); }); }
  var TICK = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7.5l2.6 2.6L11 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function checkBtn(t, cls){
    if(t.done) return '<span class="ws-chk is-on" aria-hidden="true">' + TICK + '</span>';
    var why = !hasDone(t) ? 'This board has no Done status' : !canEdit(t) ? readOnlyWhy(t) : '';
    return '<button type="button" class="ws-chk' + (cls ? ' ' + cls : '') + '" data-ws-done="' + esc(t.id) + '"' + (why ? ' aria-disabled="true" title="' + esc(why) + '" aria-label="' + esc(why) + '"' : ' aria-label="Mark ' + esc(t.title) + ' done"') + '>' + TICK + '</button>';
  }
  // Status in the board's own color: a dot plus the word. Tap it (tasks I can change) to pick another.
  function stBadge(t){
    if(!t.hasStatus || t.done) return '';
    var s = t.status, name = s ? s.name : 'No status', col = s && /^#[0-9a-f]{3,8}$/i.test(s.color) ? s.color : '';
    var inner = '<i aria-hidden="true"' + (col ? ' style="background:' + col + '"' : '') + '></i>' + esc(name);
    var cls = 'ws-st' + (t.stuck ? ' is-stuck' : '') + (s ? '' : ' is-none');
    return canEdit(t) ? '<button type="button" class="' + cls + '" data-ws-status="' + esc(t.id) + '" aria-label="Status: ' + esc(name) + '. Change status">' + inner + '</button>'
      : '<span class="' + cls + '">' + inner + '</span>';
  }
  // The same status, read-only, for places inside another button (week cards).
  function stDot(t){
    if(!t.hasStatus || t.done || !t.status) return '';
    var c = /^#[0-9a-f]{3,8}$/i.test(t.status.color) ? t.status.color : '';
    return '<span class="ws-st' + (t.stuck ? ' is-stuck' : '') + '"><i aria-hidden="true"' + (c ? ' style="background:' + c + '"' : '') + '></i><span class="ws-st-n">' + esc(t.status.name) + '</span></span>';
  }
  function firstCard(){
    var t = M.topTask(S.tasks, me());
    if(!t) return '<section class="ws-card ws-first is-empty"><h3>Do this first</h3><p class="ws-empty-say">You’re clear</p><p class="ws-muted">Nothing of yours is open.</p></section>';
    var meta = [t.project, dueLabel(t), t.priName].filter(Boolean).map(esc).join(' · ');
    return '<section class="ws-card ws-first"><h3>Do this first</h3>' +
      '<button type="button" class="ws-first-t" data-ws-open="' + esc(t.id) + '">' + esc(t.title) + '</button>' +
      '<p class="ws-first-m">' + stBadge(t) + meta + (t.steps.total ? ' · ' + t.steps.done + '/' + t.steps.total + ' steps' : '') + '</p>' +
      '<div class="ws-first-a">' + '<button type="button" class="ws-btn-on" data-ws-done="' + esc(t.id) + '"' + (canEdit(t) && hasDone(t) ? '' : ' aria-disabled="true" title="' + esc(!hasDone(t) ? 'This board has no Done status' : readOnlyWhy(t)) + '"') + '>Mark done</button>' +
      '<button type="button" class="ws-btn-ghost" data-ws-open="' + esc(t.id) + '">Open</button></div></section>';
  }
  function row(t, o){
    o = o || {};
    var ro = !canEdit(t);
    // Status, then the date, then the list (the list name gives way first when the row is narrow).
    var dl = o.noDue ? '' : dueLabel(t);
    var meta = [dl, o.noProject ? '' : t.project, o.owner ? firstName(t.ownerUid, t.ownerName) : ''].filter(Boolean);
    return '<li class="ws-row' + (t.done ? ' is-done' : '') + (ro ? ' is-ro' : '') + '" data-ws-row="' + esc(t.id) + '"' + (ro ? ' title="' + esc(readOnlyWhy(t)) + '"' : '') + '>' +
      checkBtn(t) +
      '<div class="ws-row-main"><button type="button" class="ws-row-go" data-ws-open="' + esc(t.id) + '"><span class="ws-row-t">' + esc(t.title) + '</span></button>' +
      '<span class="ws-row-m">' + stBadge(t) + meta.map(function(m, i){ return '<span' + (i === 0 && dl && m === dl ? ' class="ws-due-l' + (t.bucket === 'late' ? ' ws-late' : '') + '"' : '') + '>' + esc(m) + '</span>'; }).join('') +
      (t.steps.total ? '<span>' + t.steps.done + '/' + t.steps.total + '</span>' : '') + '</span></div>' +
      (t.pri <= 1 ? '<span class="ws-pri ws-pri-' + t.pri + '">' + esc(t.priName) + '</span>' : '') +
      '</li>';
  }
  function dueCard(){
    var list = M.sortTasks(myOpen().filter(function(t){ return t.bucket === 'late' || t.bucket === 'today'; }));
    var late = list.filter(function(t){ return t.bucket === 'late' && canEdit(t); }).length;
    return '<section class="ws-card ws-due"><div class="ws-card-h"><h3>Due today and late <span class="ws-n">' + list.length + '</span></h3>' +
      (late ? '<button type="button" class="ws-link" data-ws-movelate>Move late to today</button>' : '') + '</div>' +
      (list.length ? '<ul class="ws-list">' + list.map(function(t){ return row(t); }).join('') + '</ul>' : '<p class="ws-empty-say">Nothing else due today</p>') + '</section>';
  }
  function newCard(){
    var list = S.newItems;
    return '<section class="ws-card ws-new"><div class="ws-card-h"><h3>New for you <span class="ws-n">' + list.length + '</span></h3>' +
      (list.length ? '<button type="button" class="ws-link" data-ws-clearall>Clear all</button>' : '') + '</div>' +
      (list.length ? '<ul class="ws-list">' + list.map(function(n){
        var t = n.task;
        return '<li class="ws-row ws-nrow" data-ws-nrow="' + esc(t.id) + '"><span class="ws-dot" aria-hidden="true"></span>' +
          '<button type="button" class="ws-row-main" data-ws-open="' + esc(t.id) + '"><span class="ws-row-t">' + esc(t.title) + '</span>' +
          '<span class="ws-row-m"><span>' + esc(n.why) + '</span><span>' + esc(ago(n.at)) + '</span></span></button>' +
          '<button type="button" class="ws-x" data-ws-clear="' + esc(t.id) + '" aria-label="Clear ' + esc(t.title) + '">' + ic('x', 16) + '</button></li>';
      }).join('') + '</ul>' : '<p class="ws-empty-say">You’re caught up</p>') + '</section>';
  }
  function jobsCard(){
    var j = S.jobs || [];
    var time = function(s){ var d = new Date(s); if(isNaN(d)) return ''; var h = d.getHours(), m = d.getMinutes(); return ((h + 11) % 12 + 1) + ':' + pad(m) + ' ' + (h < 12 ? 'AM' : 'PM'); };
    return '<section class="ws-card ws-jobs"><div class="ws-card-h"><h3>Today’s jobs <span class="ws-n">' + j.length + '</span></h3></div>' +
      (j.length ? '<ul class="ws-list">' + j.slice(0, 30).map(function(x){
        var c = x.cust || {};
        return '<li class="ws-row ws-jrow"><span class="ws-time">' + esc(time(x.start)) + '</span><span class="ws-row-main is-static"><span class="ws-row-t">' + esc(c.name || 'Job') + '</span>' +
          '<span class="ws-row-m">' + (x.acct === 'cary' ? '<span>Cary</span>' : '') + '<span>' + esc(x.service || '') + '</span>' + (c.street ? '<span>' + esc(c.street) + '</span>' : '') + '</span></span></li>';
      }).join('') + '</ul>' : '<p class="ws-empty-say">No jobs today</p>') + '</section>';
  }
  function doneWeekCard(){
    var team = M.doneThisWeek(S.tasks, weekStart());
    var done = team.reduce(function(a, r){ return a + r.done; }, 0), all = team.reduce(function(a, r){ return a + r.done + r.open; }, 0);
    var pct = all ? Math.round(done * 100 / all) : 0;
    return '<section class="ws-card ws-dw"><div class="ws-card-h"><h3>Done this week</h3></div>' +
      '<p class="ws-inl"><b>' + pct + '% done</b>, ' + done + ' of ' + all + ' team tasks</p>' +
      '<ul class="ws-bars">' + team.map(function(r){
        var tot = r.done + r.open, w = tot ? Math.round(r.done * 100 / tot) : 0;
        return '<li title="' + r.priName + ': ' + r.done + ' done, ' + r.open + ' open"><span class="ws-bar-l">' + r.priName + '</span><span class="ws-bar"><i style="width:' + w + '%"></i></span><span class="ws-bar-n">' + r.done + '/' + tot + '</span></li>';
      }).join('') + '</ul></section>';
  }
  function projName(gid, name){ var g = S.groups.filter(function(x){ return x.id === gid; })[0], b = g && boardOf(g.board_id); return b && b.owner !== me() ? name + ' (' + firstName(b.owner, b.owner_name) + ')' : name; }
  // Project progress, full width on desktop: one ring for all open projects, then a row per project with a
  // three-part bar (done, on track, late), the numbers beside it, the next date, and who's on it.
  function ring(done, onTrack, late){
    var tot = done + onTrack + late, R = 52, C = 2 * Math.PI * R, gap = tot > 1 ? 3 : 0, off = 0;
    var segs = [[done, 'ws-seg-done'], [onTrack, 'ws-seg-on'], [late, 'ws-seg-late']].filter(function(x){ return x[0] > 0; }).map(function(x){
      var len = Math.max(0, C * x[0] / tot - gap), el = '<circle class="' + x[1] + '" r="' + R + '" cx="64" cy="64" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '"/>';
      off += C * x[0] / tot; return el;
    }).join('');
    var pct = tot ? Math.round(done * 100 / tot) : 0;
    return '<div class="ws-ring" role="img" aria-label="' + pct + '% done across open projects: ' + done + ' done, ' + onTrack + ' on track, ' + late + ' late">' +
      '<svg viewBox="0 0 128 128" aria-hidden="true"><circle class="ws-seg-bg" r="' + R + '" cx="64" cy="64"/><g transform="rotate(-90 64 64)">' + segs + '</g></svg>' +
      '<div class="ws-ring-c"><b>' + pct + '%</b><span>done</span></div></div>';
  }
  function projCard(){
    if(S.projOk) return realProjCard();
    var gs = S.groups.filter(function(g){ var b = boardOf(g.board_id); return !!b; });
    var st = M.projectStats(gs, (S.allTasks || S.tasks).filter(function(t){ return t.groupId; })).filter(function(p){ return p.open; })
      .sort(function(a, b){ return b.late - a.late || b.open - a.open; });
    var head = '<div class="ws-card-h"><h3>Project progress</h3><div class="ws-legend" aria-hidden="true"><span><i class="ws-seg-done"></i>Done</span><span><i class="ws-seg-on"></i>On track</span><span><i class="ws-seg-late"></i>Late</span></div><button type="button" class="ws-link" data-ws-tab="projects">All projects</button></div>';
    if(!st.length) return '<section class="ws-card ws-proj">' + head + '<p class="ws-empty-say">No open projects</p></section>';
    var shown = st.slice(0, 8), sum = function(k){ return shown.reduce(function(a, p){ return a + p[k]; }, 0); };
    var D = sum('done'), O = sum('onTrack'), L = sum('late');
    var side = '<div class="ws-proj-sum">' + ring(D, O, L) +
      '<dl class="ws-proj-kpi"><div><dt>Projects</dt><dd>' + shown.length + '</dd></div><div><dt>Open tasks</dt><dd>' + (O + L) + '</dd></div><div><dt>Late</dt><dd class="' + (L ? 'ws-late' : '') + '">' + L + '</dd></div></dl></div>';
    var rowsHtml = shown.map(function(p){
      var w = function(n){ return (n * 100 / p.total).toFixed(2) + '%'; };
      var bar = '<span class="ws-sbar" role="img" aria-label="' + p.done + ' done, ' + p.onTrack + ' on track, ' + p.late + ' late">' +
        (p.done ? '<i class="ws-seg-done" style="width:' + w(p.done) + '"></i>' : '') + (p.onTrack ? '<i class="ws-seg-on" style="width:' + w(p.onTrack) + '"></i>' : '') + (p.late ? '<i class="ws-seg-late" style="width:' + w(p.late) + '"></i>' : '') + '</span>';
      var next = p.late ? '<span class="ws-late">' + p.late + ' late</span>' : p.next ? esc(shortDate(p.next)) : '<span class="ws-muted">No date</span>';
      return '<li class="ws-prow' + (p.late ? ' is-late' : '') + '" role="row" title="' + esc(p.name) + ': ' + p.pct + '% done">' +
        '<span class="ws-prow-n" role="cell">' + esc(projName(p.groupId, p.name)) + '</span>' +
        '<span class="ws-prow-b" role="cell">' + bar + '</span>' +
        '<span class="ws-prow-p" role="cell"><b>' + p.pct + '%</b><span>' + p.done + ' of ' + p.total + '</span></span>' +
        '<span class="ws-prow-x" role="cell">' + next + '</span>' +
        '<span class="ws-avs" role="cell">' + p.ownerUids.slice(0, 3).map(function(u){ return '<span class="ws-av" title="' + esc(nameOf(u)) + '">' + esc(initials(u)) + '</span>'; }).join('') + '</span></li>';
    }).join('');
    return '<section class="ws-card ws-proj">' + head + '<div class="ws-proj-body">' + side +
      '<ul class="ws-ptable" role="table" aria-label="Open projects"><li class="ws-prow ws-prow-h" role="row"><span role="columnheader">Project</span><span role="columnheader">Progress</span><span role="columnheader">Done</span><span role="columnheader">Next</span><span role="columnheader">Team</span></li>' + rowsHtml + '</ul></div></section>';
  }
  // ---------- Projects (step 2): real projects and this month's goals ----------
  function projById(id){ return S.projects.filter(function(p){ return p.id === id; })[0] || null; }
  function projStats(){ return M.toProjects(S.projects, S.allTasks || S.tasks, S.newIds || {}); }
  function canEditProj(p){ var r = p && (p.raw || p); return !!r && (r.owner === me() || r.created_by === me() || role() === 'admin'); }
  function managers(){
    return S.staff.filter(function(s){ return s.active !== false && (s.role === 'admin' || s.role === 'manager'); })
      .sort(function(a, b){ return (a.user_id === me() ? -1 : b.user_id === me() ? 1 : String(a.display_name).localeCompare(String(b.display_name))); });
  }
  function avs(uids, n){
    return '<span class="ws-avs">' + uids.slice(0, n || 4).map(function(u){ return '<span class="ws-av" title="' + esc(nameOf(u)) + '">' + esc(initials(u)) + '</span>'; }).join('') +
      (uids.length > (n || 4) ? '<span class="ws-av ws-av-more">+' + (uids.length - (n || 4)) + '</span>' : '') + '</span>';
  }
  function sbar(p){
    if(!p.total) return '<span class="ws-sbar is-empty" role="img" aria-label="No tasks yet"></span>';
    var w = function(n){ return (n * 100 / p.total).toFixed(2) + '%'; };
    return '<span class="ws-sbar" role="img" aria-label="' + p.done + ' done, ' + p.onTrack + ' on track, ' + p.late + ' late">' +
      (p.done ? '<i class="ws-seg-done" style="width:' + w(p.done) + '"></i>' : '') + (p.onTrack ? '<i class="ws-seg-on" style="width:' + w(p.onTrack) + '"></i>' : '') + (p.late ? '<i class="ws-seg-late" style="width:' + w(p.late) + '"></i>' : '') + '</span>';
  }
  function num(v, unit){
    var n = Number(v) || 0, s = Math.round(n) === n ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 1 });
    return unit === '$' ? '$' + s : s + (unit ? ' ' + unit : '');
  }
  function goalsHtml(){
    var gs = M.goalRows(S.goals, today()), month = MONTHS[dateOf(today()).getMonth()];
    var list = gs.length ? '<ul class="ws-goals">' + gs.map(function(g){
      return '<li><button type="button" class="ws-goal" data-ws-goal="' + esc(g.id) + '" aria-label="' + esc(g.title + ': ' + num(g.current, g.unit) + ' of ' + num(g.target, g.unit) + '. Edit') + '">' +
        '<span class="ws-goal-t">' + esc(g.title) + '</span><span class="ws-goal-n"><b>' + esc(num(g.current, g.unit)) + '</b> of ' + esc(num(g.target, g.unit)) + '</span>' +
        '<span class="ws-goal-bar' + (g.pct >= 100 ? ' is-met' : '') + '" aria-hidden="true"><i style="width:' + g.pct + '%"></i></span><span class="ws-goal-p">' + g.pct + '%</span></button></li>';
    }).join('') + '</ul>' : '<p class="ws-empty-say">No goals set for ' + esc(month) + '</p>';
    return '<section class="ws-card ws-goalcard"><div class="ws-card-h"><h3>' + esc(month) + ' goals</h3><button type="button" class="ws-link" data-ws-newgoal>Add goal</button></div>' + list + '</section>';
  }
  function pcard(p){
    var lead = p.owner ? firstName(p.owner) : '';
    var meta = [lead ? 'Led by ' + lead : '', p.due ? 'Due ' + shortDate(p.due) : ''].filter(Boolean);
    return '<li class="ws-pcard' + (p.late ? ' is-late' : '') + (p.status === 'done' ? ' is-done' : '') + '"><button type="button" class="ws-pcard-go" data-ws-proj="' + esc(p.id) + '">' +
      '<span class="ws-pcard-h"><span class="ws-pcard-n">' + esc(p.name) + '</span>' + (p.newCount ? '<span class="ws-tag-new">' + p.newCount + ' new</span>' : '') + '</span>' +
      (meta.length ? '<span class="ws-pcard-m">' + meta.map(function(m){ return '<span>' + esc(m) + '</span>'; }).join('') + '</span>' : '') +
      sbar(p) +
      '<span class="ws-pcard-f"><span class="ws-pcard-p"><b>' + p.pct + '%</b> ' + (p.total ? p.done + ' of ' + p.total + ' done' : 'No tasks yet') + '</span>' +
      (p.late ? '<span class="ws-late">' + p.late + ' late</span>' : '') + avs(p.team, 4) + '</span></button></li>';
  }
  function projectsHtml(){
    if(!S.projOk) return '<p class="ws-empty-say">Projects aren’t switched on yet. They’ll show here once the update is finished.</p>';
    if(S.proj && projById(S.proj)) return projDetailHtml(S.proj);
    S.proj = null;
    var ps = projStats(), act = ps.filter(function(p){ return p.status === 'active'; }), done = ps.filter(function(p){ return p.status === 'done'; });
    var out = goalsHtml();
    out += '<div class="ws-ph"><h2>Projects <span class="ws-n">' + act.length + '</span></h2>' + (desk() ? '' : '<button type="button" class="ws-link" data-ws-newproj>New project</button>') + '</div>';
    out += act.length ? '<ul class="ws-pgrid">' + act.map(pcard).join('') + '</ul>'
      : '<div class="ws-empty-box"><p>No projects yet. Start one for anything bigger than a single task.</p><button type="button" class="ws-btn-on" data-ws-newproj>New project</button></div>';
    if(done.length) out += '<details class="ws-pdone"><summary>Finished <span class="ws-n">' + done.length + '</span></summary><ul class="ws-pgrid">' + done.map(pcard).join('') + '</ul></details>';
    out += '<p class="ws-boardlink"><button type="button" class="ws-link" data-ws-boardview aria-pressed="' + !!S.boardView + '">' + (S.boardView ? 'Hide the board view' : 'Show the board view') + '</button></p>';
    return out;
  }
  function projDetailHtml(id){
    var p = projStats().filter(function(x){ return x.id === id; })[0]; if(!p) return '';
    var ts = M.sortTasks((S.allTasks || S.tasks).filter(function(t){ return t.projectId === id; }));
    var open = ts.filter(function(t){ return !t.done; }), fin = ts.filter(function(t){ return t.done; });
    var ed = canEditProj(p);
    if(window.hqFlow && window.hqFlow.on && window.hqFlow.on()) return '<div class="ws-pd ws-pd-flow"><button type="button" class="ws-back" data-ws-back>' + ic('chevron-left', 16) + '<span>All projects</span></button><div id="hq-flow-slot" data-project="' + esc(p.id) + '"></div></div>';
    var meta = [p.owner ? 'Led by ' + nameOf(p.owner) : '', p.due ? 'Due ' + longDate(p.due) : 'No due date', p.status === 'done' ? 'Finished' : ''].filter(Boolean);
    var out = '<div class="ws-pd"><button type="button" class="ws-back" data-ws-back>' + ic('chevron-left', 16) + '<span>All projects</span></button>' +
      '<div class="ws-pd-h"><div><h2>' + esc(p.name) + '</h2><p class="ws-pd-m">' + meta.map(function(m){ return '<span>' + esc(m) + '</span>'; }).join('') + '</p></div>' +
      '<div class="ws-pd-a">' + (ed ? '<button type="button" class="ws-btn-ghost" data-ws-editproj="' + esc(p.id) + '">Edit</button>' : '') +
      '<button type="button" class="ws-btn-on" data-ws-newin="' + esc(p.id) + '">' + ic('plus', 16) + '<span>Add task</span></button></div></div>' +
      '<div class="ws-pd-prog">' + sbar(p) + '<span class="ws-pd-n"><b>' + p.pct + '%</b> ' + p.done + ' of ' + p.total + ' done' + (p.late ? ', <span class="ws-late">' + p.late + ' late</span>' : '') + '</span>' + avs(p.team, 6) + '</div>';
    out += open.length ? '<section class="ws-card"><div class="ws-card-h"><h3>Open <span class="ws-n">' + open.length + '</span></h3></div><ul class="ws-list">' + open.map(function(t){ return row(t, { owner: true }); }).join('') + '</ul></section>'
      : '<div class="ws-empty-box"><p>' + (p.total ? 'Everything in this project is done.' : 'No tasks in this project yet. Add one here, or pick this project on any task.') + '</p></div>';
    if(fin.length) out += '<details class="ws-pdone"><summary>Done <span class="ws-n">' + fin.length + '</span></summary><ul class="ws-list">' + fin.map(function(t){ return row(t, { owner: true }); }).join('') + '</ul></details>';
    return out + '</div>';
  }
  // Today, desktop: the Project progress card over real projects (active ones that have tasks).
  function realProjCard(){
    var st = projStats().filter(function(p){ return p.status === 'active'; }).sort(function(a, b){ return b.late - a.late || b.open - a.open || a.name.localeCompare(b.name); });
    var head = '<div class="ws-card-h"><h3>Project progress</h3><div class="ws-legend" aria-hidden="true"><span><i class="ws-seg-done"></i>Done</span><span><i class="ws-seg-on"></i>On track</span><span><i class="ws-seg-late"></i>Late</span></div><button type="button" class="ws-link" data-ws-tab="projects">All projects</button></div>';
    if(!st.length) return '<section class="ws-card ws-proj">' + head + '<p class="ws-empty-say">No projects yet. <button type="button" class="ws-link" data-ws-newproj>Start one</button></p></section>';
    var shown = st.slice(0, 8), sum = function(k){ return shown.reduce(function(a, p){ return a + p[k]; }, 0); };
    var D = sum('done'), O = sum('onTrack'), L = sum('late');
    var side = '<div class="ws-proj-sum">' + ring(D, O, L) +
      '<dl class="ws-proj-kpi"><div><dt>Projects</dt><dd>' + st.length + '</dd></div><div><dt>Open tasks</dt><dd>' + (O + L) + '</dd></div><div><dt>Late</dt><dd class="' + (L ? 'ws-late' : '') + '">' + L + '</dd></div></dl></div>';
    var rowsHtml = shown.map(function(p){
      var next = p.late ? '<span class="ws-late">' + p.late + ' late</span>' : p.next ? esc(shortDate(p.next)) : '<span class="ws-muted">No date</span>';
      return '<li class="ws-prow' + (p.late ? ' is-late' : '') + '" role="row" title="' + esc(p.name) + ': ' + p.pct + '% done">' +
        '<span class="ws-prow-n" role="cell"><button type="button" class="ws-prow-go" data-ws-proj="' + esc(p.id) + '">' + esc(p.name) + '</button></span>' +
        '<span class="ws-prow-b" role="cell">' + sbar(p) + '</span>' +
        '<span class="ws-prow-p" role="cell"><b>' + p.pct + '%</b><span>' + p.done + ' of ' + p.total + '</span></span>' +
        '<span class="ws-prow-x" role="cell">' + next + '</span>' +
        '<span role="cell">' + avs(p.team, 3) + '</span></li>';
    }).join('');
    return '<section class="ws-card ws-proj">' + head + '<div class="ws-proj-body">' + side +
      '<ul class="ws-ptable" role="table" aria-label="Projects"><li class="ws-prow ws-prow-h" role="row"><span role="columnheader">Project</span><span role="columnheader">Progress</span><span role="columnheader">Done</span><span role="columnheader">Next</span><span role="columnheader">Team</span></li>' + rowsHtml + '</ul></div></section>';
  }
  function projFormHtml(s){
    var p = s.id ? projById(s.id) : null, owner = p ? p.owner : me(), members = (p && p.members) || [], ms = managers();
    if(owner && !ms.some(function(m){ return m.user_id === owner; })) ms.unshift({ user_id: owner, display_name: nameOf(owner) || 'Lead' });
    return '<h2 id="ws-sheet-h">' + (p ? 'Edit project' : 'New project') + '</h2><form data-ws-projform data-ws-kind="project">' +
      '<label class="ws-f"><span>Name</span><input name="name" required maxlength="80" autocomplete="off" placeholder="What’s the project?" value="' + esc(p ? p.name : '') + '"></label>' +
      '<label class="ws-f"><span>Lead</span><select name="owner">' + ms.map(function(m){ return '<option value="' + esc(m.user_id) + '"' + (m.user_id === owner ? ' selected' : '') + '>' + esc(m.user_id === me() ? 'Me' : m.display_name) + '</option>'; }).join('') + '</select></label>' +
      '<fieldset class="ws-f"><legend>Team</legend><div class="ws-chips">' + ms.map(function(m){ return '<label class="ws-pickc"><input type="checkbox" name="members" value="' + esc(m.user_id) + '"' + (members.indexOf(m.user_id) >= 0 ? ' checked' : '') + '><span>' + esc(m.user_id === me() ? 'Me' : String(m.display_name).split(' ')[0]) + '</span></label>'; }).join('') + '</div></fieldset>' +
      '<label class="ws-f"><span>Due</span><input type="date" name="due" value="' + esc((p && M.ymd(p.due)) || '') + '"></label>' +
      (p ? '<label class="ws-f ws-f-row"><input type="checkbox" name="finished"' + (p.status === 'done' ? ' checked' : '') + '><span>Finished</span></label>' : '') +
      (s.err ? '<p class="ws-err" role="alert">' + esc(s.err) + '</p>' : '') +
      '<div class="ws-sheet-a">' + (p ? '<button type="button" class="ws-btn-ghost ws-btn-danger" data-ws-delproj="' + esc(p.id) + '">' + (s.confirmDel ? 'Tap again to delete' : 'Delete') + '</button>' : '') +
      '<button type="button" class="ws-btn-ghost" data-ws-close>Cancel</button><button type="submit" class="ws-btn-on">' + (p ? 'Save' : 'Create project') + '</button></div></form>' +
      (p && s.confirmDel ? '<p class="ws-muted ws-del-note">Its tasks stay. They just leave the project.</p>' : '');
  }
  function goalFormHtml(s){
    var g = s.id ? S.goals.filter(function(x){ return x.id === s.id; })[0] : null;
    return '<h2 id="ws-sheet-h">' + (g ? 'Edit goal' : 'New goal for ' + MONTHS[dateOf(today()).getMonth()]) + '</h2><form data-ws-goalform data-ws-kind="goal">' +
      '<label class="ws-f"><span>Goal</span><input name="title" required maxlength="80" autocomplete="off" placeholder="Revenue, HOA renewals, quotes closed" value="' + esc(g ? g.title : '') + '"></label>' +
      '<div class="ws-f2"><label class="ws-f"><span>Target</span><input name="target" required inputmode="decimal" autocomplete="off" value="' + esc(g ? g.target : '') + '"></label>' +
      '<label class="ws-f"><span>So far</span><input name="current" inputmode="decimal" autocomplete="off" value="' + esc(g ? g.current : '0') + '"></label>' +
      '<label class="ws-f"><span>Unit</span><input name="unit" maxlength="12" autocomplete="off" placeholder="$ or jobs" value="' + esc(g && g.unit ? g.unit : '') + '"></label></div>' +
      (s.err ? '<p class="ws-err" role="alert">' + esc(s.err) + '</p>' : '') +
      '<div class="ws-sheet-a">' + (g ? '<button type="button" class="ws-btn-ghost ws-btn-danger" data-ws-delgoal="' + esc(g.id) + '">' + (s.confirmDel ? 'Tap again to delete' : 'Delete') + '</button>' : '') +
      '<button type="button" class="ws-btn-ghost" data-ws-close>Cancel</button><button type="submit" class="ws-btn-on">' + (g ? 'Save' : 'Add goal') + '</button></div></form>';
  }
  async function saveProject(form){
    var f = new FormData(form), s = S.sheet;
    var r = await saveProjectData({ id: s.id, name: f.get('name'), owner: f.get('owner'), members: f.getAll('members'), due: f.get('due'), finished: !!f.get('finished') });
    if(r.error){ s.err = r.error; render(); return; }
    S.sheet = null; render();
  }
  // Shared with the React page. { id (to edit) , name, owner, members [uid], due, finished }. Resolves { id } or { error }.
  async function saveProjectData(o){
    var name = String(o.name || '').trim(), p = o.id ? projById(o.id) : null;
    if(!name) return { error: 'Give the project a name.' };
    var status = p ? (o.finished ? 'done' : (p.status === 'done' ? 'active' : p.status)) : 'active';
    var res = await safe(db().rpc('hub_project_save', { p_id: p ? p.id : null, p_name: name, p_owner: String(o.owner || me()),
      p_members: (o.members || []).map(String), p_due: M.ymd(String(o.due || '')) || null, p_status: status }));
    if(res.error) return { error: res.error.message || 'Couldn’t save the project. Try again.' };
    if(!p && res.data) S.proj = res.data;
    await load();
    snack(p ? 'Saved.' : 'Project created.');
    return { id: p ? p.id : res.data };
  }
  async function delProject(id){
    var s = S.sheet; if(!s) return;
    if(!s.confirmDel){ s.confirmDel = true; render(); return; }
    var r = await delProjectData(id);
    if(r.error){ s.err = r.error; s.confirmDel = false; render(); return; }
    S.sheet = null; render();
  }
  async function delProjectData(id){
    var res = await safe(db().rpc('hub_project_delete', { p_id: id }));
    if(res.error) return { error: res.error.message || 'Couldn’t delete it. Try again.' };
    S.proj = null;
    await load();
    snack('Project deleted. Its tasks are still there.');
    return {};
  }
  function parseNum(v){ var n = Number(String(v == null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(n) ? n : NaN; }
  async function saveGoal(form){
    var f = new FormData(form), s = S.sheet;
    var r = await saveGoalData({ id: s.id, title: f.get('title'), target: f.get('target'), current: f.get('current'), unit: f.get('unit') });
    if(r.error){ s.err = r.error; render(); return; }
    S.sheet = null; render();
  }
  // Shared with the React page. { id, title, target, current, unit } as typed. Resolves {} or { error }.
  async function saveGoalData(o){
    var title = String(o.title || '').trim();
    var target = parseNum(o.target), cur = String(o.current == null ? '' : o.current).trim() === '' ? 0 : parseNum(o.current);
    if(!title) return { error: 'Give the goal a name.' };
    if(!(target > 0)) return { error: 'Set a target above zero.' };
    if(!(cur >= 0)) return { error: 'So far has to be a number, zero or more.' };
    var res = await safe(db().rpc('hub_goal_save', { p_id: o.id || null, p_title: title, p_month: today().slice(0, 8) + '01', p_target: target, p_current: cur, p_unit: String(o.unit || '').trim() || null }));
    if(res.error) return { error: res.error.message || 'Couldn’t save the goal. Try again.' };
    await load();
    snack(o.id ? 'Saved.' : 'Goal added.');
    return {};
  }
  async function delGoal(id){
    var s = S.sheet; if(!s) return;
    if(!s.confirmDel){ s.confirmDel = true; render(); return; }
    var r = await delGoalData(id);
    if(r.error){ s.err = r.error; s.confirmDel = false; render(); return; }
    S.sheet = null; render();
  }
  async function delGoalData(id){
    var res = await safe(db().rpc('hub_goal_delete', { p_id: id }));
    if(res.error) return { error: res.error.message || 'Couldn’t delete it. Try again.' };
    await load();
    snack('Goal deleted.');
    return {};
  }

  var TL_MAX = 4, TL_DAYS = 5;   // work week only: Monday to Friday
  var GRIP = '<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="2.5" cy="3" r="1.3"/><circle cx="7.5" cy="3" r="1.3"/><circle cx="2.5" cy="8" r="1.3"/><circle cx="7.5" cy="8" r="1.3"/><circle cx="2.5" cy="13" r="1.3"/><circle cx="7.5" cy="13" r="1.3"/></g></svg>';
  function timeline(){
    var ws = weekStart(), we = M.addDays(ws, 6), pool = S.tasks.filter(function(t){ return t.ownerUid === me() || S.mine === 'team'; });
    var lanes = M.weekLanes(pool, ws, { max: TL_MAX, days: TL_DAYS }), more = lanes.more || {};
    var top = M.topTask(S.tasks, me()), nLanes = lanes.reduce(function(a, l){ return Math.max(a, l.lane + 1); }, 0) + (Object.keys(more).length ? 1 : 0);
    var tIdx = M.ymd(today()) ? (Date.parse(today()) - Date.parse(ws)) / 864e5 : -1;
    // Day header: weekday, big date (today in a blue circle), what's open and late that day, and a thin bar of
    // how much of that day's work is done. Each day sits on its own column panel; today's is tinted blue.
    var days = [0, 1, 2, 3, 4].map(function(i){
      var ymd = M.addDays(ws, i), d = dateOf(ymd), mine = pool.filter(function(t){ return t.due === ymd; });
      var open = mine.filter(function(t){ return !t.done; }), late = open.filter(function(t){ return t.bucket === 'late'; }).length, done = mine.length - open.length;
      var pct = mine.length ? Math.round(done * 100 / mine.length) : 0;
      var cnt = mine.length ? (open.length ? open.length + ' open' : 'All done') + (late ? ' <b class="ws-late">' + late + ' late</b>' : '') : '<span class="ws-muted">Clear</span>';
      return '<div class="ws-tl-d' + (i === tIdx ? ' is-today' : '') + (tIdx > i ? ' is-past' : '') + '" style="grid-column:' + (i + 1) + '">' +
        '<div class="ws-tl-dh"><span class="ws-tl-dw">' + (i === tIdx ? 'Today' : DAYS[d.getDay()].slice(0, 3)) + '</span><span class="ws-tl-dn">' + d.getDate() + '</span></div>' +
        '<span class="ws-tl-dc">' + cnt + '</span>' +
        '<span class="ws-tl-prog" role="img" aria-label="' + done + ' of ' + mine.length + ' done"><i style="width:' + pct + '%"></i></span></div>';
    }).join('');
    var lines = [0, 1, 2, 3, 4].map(function(i){ return '<i class="ws-tl-col' + (i === tIdx ? ' is-today' : '') + '" style="grid-column:' + (i + 1) + ';grid-row:2 / span ' + Math.max(1, nLanes) + '"></i>'; }).join('');
    var chips = lanes.map(function(l){
      var t = l.task, isTop = top && top.id === t.id, mv = canEdit(t);
      // A chip is a box with a drag handle (tasks I can change) and a button that opens the task.
      return '<div class="ws-chip' + (isTop ? ' is-top' : '') + (t.bucket === 'late' ? ' is-late' : '') + (mv ? '' : ' is-ro') + '" data-ws-open="' + esc(t.id) + '" title="' + esc(t.title) + '" style="grid-column:' + (l.day + 1) + ';grid-row:' + (l.lane + 2) + '">' +
        (mv ? '<button type="button" class="ws-grip" data-ws-drag="' + esc(t.id) + '" aria-label="Move ' + esc(t.title) + ' to another day" aria-roledescription="drag handle" aria-keyshortcuts="ArrowLeft ArrowRight" title="Drag to another day, or use the left and right arrow keys">' + GRIP + '</button>' : '') +
        '<button type="button" class="ws-chip-go" data-ws-open="' + esc(t.id) + '">' +
        (S.mine === 'team' ? avatar(t) : '') + '<span class="ws-chip-b"><span class="ws-chip-t">' + esc(t.title) + '</span><span class="ws-chip-s">' +
        stDot(t) + (t.bucket === 'late' ? '<span class="ws-late">' + esc(dueLabel(t)) + '</span>' : (t.status ? '' : '<span>' + esc(t.project || '') + '</span>')) + (t.steps.total ? '<span>' + t.steps.done + '/' + t.steps.total + '</span>' : '') + '</span></span></button></div>';
    }).join('') + Object.keys(more).map(function(d){
      return '<button type="button" class="ws-chip-more" data-ws-tab="tasks" style="grid-column:' + (+d + 1) + ';grid-row:' + (TL_MAX + 2) + '">' + more[d] + ' more</button>';
    }).join('');
    var tl = '<div class="ws-tl-grid" style="--lanes:' + Math.max(1, nLanes) + '">' + days + lines + chips + '</div>';
    return '<section class="ws-card ws-tl"><div class="ws-card-h"><h3>This week, ' + esc(shortDate(ws)) + ' to ' + esc(shortDate(M.addDays(ws, TL_DAYS - 1))) + '</h3></div>' +
      '<div class="ws-tl-main">' + (lanes.length ? tl : '<div class="ws-tl-grid" style="--lanes:1">' + days + lines + '</div><p class="ws-empty-say">Nothing due this week</p>') + '</div></section>';
  }
  function todayHtml(){
    if(desk()){
      return timeline() +
        '<div class="ws-drow">' + dueCard() + newCard() + doneWeekCard() + '</div>' +
        projCard();
    }
    return '<div class="ws-stack">' + firstCard() + newCard() + dueCard() + jobsCard() + '</div>';
  }

  // ---------- Tasks ----------
  var GROUPS = [['late', 'Overdue'], ['today', 'Today'], ['week', 'This week'], ['later', 'Later'], ['none', 'No date']];
  // Sections for the Tasks tab. By date: the fixed buckets. By list: each board section (the old columns), in board order,
  // tasks inside sorted the usual way (late first, then by date and priority).
  function sections(open){
    if(S.by === 'project' && S.projOk){
      var pj = M.toProjects(S.projects, []).map(function(p){ return p.id; }), byP = {};
      open.forEach(function(t){ var k = t.projectId && pj.indexOf(t.projectId) >= 0 ? t.projectId : ''; (byP[k] = byP[k] || []).push(t); });
      return pj.filter(function(id){ return byP[id]; }).map(function(id){ return ['proj-' + id, projById(id).name, byP[id]]; })
        .concat(byP[''] ? [['proj-none', 'No project', byP['']]] : []);
    }
    if(S.by !== 'list') return GROUPS.map(function(g){ return [g[0], g[1], open.filter(function(t){ return t.bucket === g[0]; })]; });
    var by = {}, order = [];
    open.forEach(function(t){ var k = t.project || 'No list'; if(!by[k]){ by[k] = []; order.push({ k: k, pos: t.project ? t.groupPos : 1e9 }); } by[k].push(t); });
    return order.sort(function(a, b){ return a.pos - b.pos || a.k.localeCompare(b.k); }).map(function(o, i){ return ['list-' + i, o.k, by[o.k]]; });
  }
  function visibleTasks(){ return S.tasks.filter(function(t){ return S.mine === 'team' || t.ownerUid === me(); }); }
  function rowD(t){
    var ro = !canEdit(t);
    return '<div class="ws-trow' + (ro ? ' is-ro' : '') + (t.done ? ' is-done' : '') + '" role="row" data-ws-row="' + esc(t.id) + '"' + (ro ? ' title="' + esc(readOnlyWhy(t)) + '"' : '') + '>' +
      '<span role="cell">' + checkBtn(t) + '</span>' +
      '<span role="cell" class="ws-tc-t"><button type="button" class="ws-row-main" data-ws-open="' + esc(t.id) + '"><span class="ws-row-t">' + esc(t.title) + '</span></button>' +
      (!ro && !t.done ? '<button type="button" class="ws-hov" data-ws-resched="' + esc(t.id) + '">Change date</button>' : '') + '</span>' +
      '<span role="cell" class="ws-tc-st">' + (t.done ? '' : stBadge(t)) + '</span>' +
      '<span role="cell" class="' + (t.bucket === 'late' && !t.done ? 'ws-late' : '') + '">' + esc(t.done ? 'Done' : dueLabel(t)) + '</span>' +
      '<span role="cell">' + (t.priName ? '<span class="ws-pri ws-pri-' + t.pri + '">' + esc(t.priName) + '</span>' : '') + '</span>' +
      '<span role="cell" class="ws-muted">' + esc(t.project) + '</span>' +
      '<span role="cell" class="ws-own">' + avatar(t) + '<span>' + esc(firstName(t.ownerUid, t.ownerName)) + '</span></span></div>';
  }
  function tasksHtml(){
    var all = visibleTasks(), open = M.sortTasks(all.filter(function(t){ return !t.done; }));
    var doneToday = all.filter(function(t){ return t.done && t.raw.done_at && t.raw.done_at.slice(0, 10) >= today(); });
    var team = S.mine === 'team', d = desk();
    var out = '<div class="ws-tasks-h">' + seg([['me', 'Mine'], ['team', 'Team']], S.mine, 'data-ws-mine', 'Whose tasks') +
      seg(S.projOk ? [['date', 'By date'], ['list', 'By list'], ['project', 'By project']] : [['date', 'By date'], ['list', 'By list']], S.by, 'data-ws-by', 'Group tasks') + '</div>';
    if(d) out += '<div class="ws-table" role="table" aria-label="Tasks"><div class="ws-thead" role="row"><span role="columnheader"><span class="m-sr">Done</span></span><span role="columnheader">Task</span><span role="columnheader">Status</span><span role="columnheader">Due</span><span role="columnheader">Priority</span><span role="columnheader">List</span><span role="columnheader">Owner</span></div>';
    var any = false;
    sections(open).forEach(function(g){
      var list = g[2]; if(!list.length) return; any = true;
      var movable = g[0] === 'late' && list.some(canEdit);
      var h = '<div class="ws-grp-h" data-ws-grp="' + g[0] + '"><h3>' + g[1] + ' <span class="ws-n">' + list.length + '</span></h3>' + (movable ? '<button type="button" class="ws-link" data-ws-movelate>Move all to today</button>' : '') + '</div>';
      out += d ? '<div class="ws-tgrp" role="rowgroup">' + h + list.map(rowD).join('') + '</div>'
        : '<section class="ws-grp">' + h + '<ul class="ws-list">' + list.map(function(t){ return row(t, { owner: team }); }).join('') + '</ul></section>';
    });
    if(doneToday.length){
      var h2 = '<div class="ws-grp-h" data-ws-grp="done"><h3>Done today <span class="ws-n">' + doneToday.length + '</span></h3></div>';
      out += d ? '<div class="ws-tgrp is-done" role="rowgroup">' + h2 + doneToday.map(rowD).join('') + '</div>'
        : '<section class="ws-grp is-done">' + h2 + '<ul class="ws-list">' + doneToday.map(function(t){ return row(t, { owner: team }); }).join('') + '</ul></section>';
    }
    if(d) out += '</div>';
    if(!any && !doneToday.length) out += '<p class="ws-empty-say">' + (team ? 'Nothing open on the team' : 'You’re clear') + '</p>';
    if(!d && any) out += '<p class="ws-hint">Swipe right to finish, left to change the date.</p>';
    return out;
  }

  // ---------- sheets: change date, new task ----------
  function sheetHtml(){
    var s = S.sheet; if(!s) return '';
    var inner = '';
    if(s.kind === 'date'){
      var t = taskById(s.id), td = today(), fri = M.addDays(M.weekStartOf(td), 4), mon = M.addDays(M.weekStartOf(td), 7);
      if(fri <= td) fri = M.addDays(fri, 7);
      var opts = [['Today', td], ['Tomorrow', M.addDays(td, 1)], ['This week', fri], ['Next week', mon]];
      inner = '<h2 id="ws-sheet-h">Change date</h2><p class="ws-muted">' + esc(t ? t.title : '') + '</p><div class="ws-opts">' +
        opts.map(function(o){ return '<button type="button" class="ws-opt" data-ws-setdue="' + o[1] + '"><span>' + o[0] + '</span><span class="ws-muted">' + esc(shortDate(o[1])) + '</span></button>'; }).join('') +
        '<label class="ws-opt ws-pick"><span>Pick a date</span><input type="date" data-ws-pickdue value="' + esc((t && t.due) || '') + '"></label>' +
        (t && t.due ? '<button type="button" class="ws-opt" data-ws-setdue=""><span>No date</span></button>' : '') + '</div>';
    } else if(s.kind === 'status'){
      var ts = taskById(s.id), col = ts && S.columns.filter(function(c){ return c.board_id === ts.boardId && c.builtin === 'status'; })[0];
      var labs = ((col && col.settings && col.settings.labels) || []).filter(function(l){ return l && !l.done; });
      inner = '<h2 id="ws-sheet-h">Change status</h2><p class="ws-muted">' + esc(ts ? ts.title : '') + '</p><div class="ws-opts">' +
        labs.map(function(l){ var on = ts && ts.status && ts.status.id === l.id, c = /^#[0-9a-f]{3,8}$/i.test(l.color || '') ? l.color : '';
          return '<button type="button" class="ws-opt ws-opt-st' + (on ? ' is-on' : '') + '" data-ws-setstatus="' + esc(l.id) + '" aria-pressed="' + !!on + '"><span><i aria-hidden="true"' + (c ? ' style="background:' + c + '"' : '') + '></i>' + esc(l.name || '') + '</span>' + (on ? '<span class="ws-muted">Now</span>' : '') + '</button>'; }).join('') +
        '</div>';
    } else if(s.kind === 'new'){
      var mgrs = S.boards.map(function(b){ return { uid: b.owner, name: b.owner === me() ? 'Me' : (nameOf(b.owner, b.owner_name) || 'Board') }; })
        .filter(function(x, i, a){ return a.map(function(y){ return y.uid; }).indexOf(x.uid) === i; })
        .sort(function(a, b){ return (a.uid === me() ? -1 : b.uid === me() ? 1 : a.name.localeCompare(b.name)); });
      inner = '<h2 id="ws-sheet-h">New task</h2><form data-ws-newform data-ws-kind="new">' +
        '<label class="ws-f"><span>Task</span><input name="title" required maxlength="300" autocomplete="off" placeholder="What needs doing?"></label>' +
        '<fieldset class="ws-f"><legend>Due</legend><div class="ws-chips">' + [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['', 'No date']].map(function(o, i){ return '<label class="ws-pickc"><input type="radio" name="due" value="' + o[0] + '"' + (i === 0 ? ' checked' : '') + '><span>' + o[1] + '</span></label>'; }).join('') +
        '</div><input type="date" name="dueday" aria-label="Or pick a date"></fieldset>' +
        '<fieldset class="ws-f"><legend>Priority</legend><div class="ws-chips">' + ['Urgent', 'High', 'Medium', 'Low', 'None'].map(function(p){ return '<label class="ws-pickc"><input type="radio" name="pri" value="' + (p === 'None' ? '' : p) + '"' + (p === 'None' ? ' checked' : '') + '><span>' + p + '</span></label>'; }).join('') + '</div></fieldset>' +
        '<label class="ws-f"><span>Who’s on it</span><select name="owner">' + mgrs.map(function(m){ return '<option value="' + esc(m.uid) + '">' + esc(m.name) + '</option>'; }).join('') + '</select></label>' +
        (S.projOk ? '<label class="ws-f"><span>Project</span><select name="project"><option value="">No project</option>' + S.projects.filter(function(p){ return p.status === 'active'; }).sort(function(a, b){ return String(a.name).localeCompare(String(b.name)); }).map(function(p){ return '<option value="' + esc(p.id) + '"' + (s.project === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></label>' : '') +
        (s.err ? '<p class="ws-err" role="alert">' + esc(s.err) + '</p>' : '') +
        '<div class="ws-sheet-a"><button type="button" class="ws-btn-ghost" data-ws-close>Cancel</button><button type="submit" class="ws-btn-on">Add task</button></div></form>';
    }
    else if(s.kind === 'project') inner = projFormHtml(s);
    else if(s.kind === 'goal') inner = goalFormHtml(s);
    return '<div class="ws-scrim" data-ws-close></div><div class="ws-sheet" role="dialog" aria-modal="true" aria-labelledby="ws-sheet-h">' + inner + '</div>';
  }
  function openSheet(s){ if(reactOn()){ S.sheet = null; if(window.hqBoardsUI) window.hqBoardsUI.wsSheet(s); return; } S.sheet = s; render(); var f = document.querySelector('#ws-root .ws-sheet input:not([type=radio]), #ws-root .ws-sheet button'); if(f) try{ f.focus(); }catch(e){} }
  function closeSheet(){ if(!S.sheet) return; S.sheet = null; if(!reactOn()) render(); }

  // ---------- actions ----------
  // One write per item at a time: a second tap while the first is saving does nothing.
  var busy = {};
  async function guard(key, fn){ if(busy[key]) return; busy[key] = 1; try{ return await fn(); } finally{ delete busy[key]; } }
  function finish(id, rowEl){ return guard('t:' + id, function(){ return finishNow(id, rowEl); }); }
  async function finishNow(id, rowEl){
    var t = taskById(id); if(!t || t.done) return;
    if(!hasDone(t)){ snack('This board has no Done status'); return; }
    if(!canEdit(t)){ snack(readOnlyWhy(t)); return; }
    if(rowEl && !reduced()){ rowEl.classList.add('is-finishing'); await new Promise(function(r){ setTimeout(r, 200); }); }
    var r = await window.hqBoards.markDone(ctxOf(t), true);
    if(r.error){ snack('Couldn’t finish it: ' + r.error); render(); return; }
    await load();
    snack('Done.' + (r.moved ? ' Moved to ' + r.moved.name + '.' : ''), { action: 'Undo', duration: 4000, onAction: async function(){ await r.undo(); load(); } });
  }
  function setDue(id, day){ return guard('t:' + id, function(){ return setDueNow(id, day); }); }
  async function setDueNow(id, day){
    var t = taskById(id); if(!t) return;
    var r = await window.hqBoards.setDue(ctxOf(t), day);
    closeSheet();
    if(r.error){ snack('Couldn’t change the date: ' + r.error); return; }
    await load();
    snack(day ? 'Moved to ' + (day === today() ? 'today' : shortDate(day)) + '.' : 'Date cleared.', { action: 'Undo', duration: 4000, onAction: async function(){ await r.undo(); load(); } });
  }
  function setStatus(id, labelId){ return guard('t:' + id, function(){ return setStatusNow(id, labelId); }); }
  async function setStatusNow(id, labelId){
    var t = taskById(id); if(!t) return;
    if(!canEdit(t)){ closeSheet(); snack(readOnlyWhy(t)); return; }
    var r = await window.hqBoards.setStatus(ctxOf(t), labelId);
    closeSheet();
    if(r.error){ snack('Couldn’t change the status: ' + r.error); return; }
    var col = S.columns.filter(function(c){ return c.board_id === t.boardId && c.builtin === 'status'; })[0];
    var lab = ((col && col.settings && col.settings.labels) || []).filter(function(l){ return l && l.id === labelId; })[0];
    await load();
    snack('Status: ' + ((lab && lab.name) || 'changed') + '.', { action: 'Undo', duration: 4000, onAction: async function(){ await r.undo(); load(); } });
  }
  function moveLate(){ return guard('late', moveLateNow); }
  async function moveLateNow(){
    var late = myOpen().filter(function(t){ return t.bucket === 'late' && canEdit(t); });
    if(S.tab === 'tasks') late = visibleTasks().filter(function(t){ return !t.done && t.bucket === 'late' && canEdit(t); });
    if(!late.length) return;
    var undos = [];
    for(var i = 0; i < late.length; i++){ var r = await window.hqBoards.setDue(ctxOf(late[i]), today()); if(!r.error) undos.push(r.undo); }
    await load();
    snack('Moved ' + undos.length + (undos.length === 1 ? ' task' : ' tasks') + ' to today.', { action: 'Undo', duration: 4000, onAction: async function(){ for(var j = 0; j < undos.length; j++) await undos[j](); load(); } });
  }
  function clearNew(ids){
    ids = ids.filter(Boolean); if(!ids.length) return;
    var checkin = ids.filter(function(id){ var t = taskById(id); return t && t.raw.checkin_new && boardOf(t.boardId) && boardOf(t.boardId).owner === me(); });
    ids.forEach(function(id){ S.cleared[id] = 1; });
    var at = new Date().toISOString();
    ids.forEach(function(id){ S.seen = S.seen.filter(function(s){ return s.item_id !== id; }).concat([{ item_id: id, seen_at: at }]); });
    checkin.forEach(function(id){ var t = taskById(id); if(t) t.raw.checkin_new = false; });
    S.newItems = S.newItems.filter(function(n){ return ids.indexOf(n.task.id) < 0; });
    render();
    return window.hqBoards.markSeen(ids, checkin);
  }
  function openTask(id){
    var t = taskById(id); if(!t) return;
    if(S.newItems.some(function(n){ return n.task.id === id; })) clearNew([id]);
    if(window.hqBoards && window.hqBoards.openItem) window.hqBoards.openItem(id);
  }
  async function addTask(form){
    var f = new FormData(form);
    var r = await addTaskData({ title: f.get('title'), owner: f.get('owner'), due: f.get('due'), dueDay: f.get('dueday'), pri: f.get('pri'), project: f.get('project') });
    if(r.error){ S.sheet.err = r.error; render(); return; }
    S.sheet = null; render();
  }
  // The save itself, shared with the React page: { title, owner, due ('today' | 'tomorrow' | 'week' | ''), dueDay
  // (a picked yyyy-mm-dd, wins over due), pri ('Urgent' ... or ''), project (id or '') }. Resolves {} or { error }.
  async function addTaskData(o){
    var title = String(o.title || '').trim();
    if(!title) return { error: 'Give the task a name.' };
    var owner = String(o.owner || me()), b = S.boards.filter(function(x){ return x.owner === owner; })[0];
    if(!b) return { error: 'That person has no board yet.' };
    var td = today(), dueKey = String(o.due || ''), pick = M.ymd(String(o.dueDay || ''));
    var due = pick || (dueKey === 'today' ? td : dueKey === 'tomorrow' ? M.addDays(td, 1) : dueKey === 'week' ? (function(){ var fr = M.addDays(M.weekStartOf(td), 4); return fr < td ? M.addDays(fr, 7) : fr; })() : '');
    var cols = S.columns.filter(function(c){ return c.board_id === b.id; }), vals = {};
    var du = cols.filter(function(c){ return c.builtin === 'due'; })[0], pr = cols.filter(function(c){ return c.builtin === 'priority'; })[0];
    if(du && due) vals[du.id] = due;
    var priName = String(o.pri || '');
    if(pr && priName){ var l = (pr.settings && pr.settings.labels || []).filter(function(x){ return x && String(x.name).toLowerCase() === priName.toLowerCase(); })[0]; if(l) vals[pr.id] = l.id; }
    var mine = b.owner === me();
    var g = mine ? S.groups.filter(function(x){ return x.board_id === b.id && x.kind !== 'inbox' && !M.isDoneGroup(x); }).sort(function(a, c){ return (a.pos || 0) - (c.pos || 0); })[0] : null;
    var res = await safe(db().rpc('hub_board_add_item', { p_board: b.id, p_title: title, p_group: g ? g.id : null, p_vals: vals }));
    if(res.error) return { error: 'Couldn’t add it: ' + (res.error.message || 'try again') };
    var pid = String(o.project || ''), newId = res.data;
    if(pid && newId){ var pr2 = await safe(db().rpc('hub_board_set', { p_item: newId, p_field: 'project', p_value: pid })); if(pr2.error) snack('Added, but couldn’t put it in the project: ' + (pr2.error.message || 'try again')); }
    await load();
    snack(mine ? 'Added.' : 'Sent to ' + firstName(owner) + '.');
    return {};
  }

  // ---------- events ----------
  function wire(r){
    r.addEventListener('click', function(e){
      var el = e.target.closest('[data-ws-tab],[data-ws-mine],[data-ws-done],[data-ws-open],[data-ws-clear],[data-ws-clearall],[data-ws-movelate],[data-ws-resched],[data-ws-setdue],[data-ws-new],[data-ws-close],[data-ws-status],[data-ws-setstatus],[data-ws-by],[data-ws-newproj],[data-ws-proj],[data-ws-editproj],[data-ws-goal],[data-ws-newgoal],[data-ws-back],[data-ws-boardview],[data-ws-newin],[data-ws-delproj],[data-ws-delgoal]');
      if(e.target.closest('[data-ws-drag]')) return;
      if(!el || el.disabled) return;
      if(el.hasAttribute('data-ws-tab')){ show(el.getAttribute('data-ws-tab')); return; }
      if(el.hasAttribute('data-ws-mine')){ S.mine = el.getAttribute('data-ws-mine'); try{ localStorage.setItem('hq-ws-mine', S.mine); }catch(x){} render(); return; }
      if(el.hasAttribute('data-ws-by')){ S.by = el.getAttribute('data-ws-by'); try{ localStorage.setItem('hq-ws-by', S.by); }catch(x){} render(); return; }
      if(el.hasAttribute('data-ws-status')){ if(swiped){ swiped = false; return; } openSheet({ kind: 'status', id: el.getAttribute('data-ws-status') }); return; }
      if(el.hasAttribute('data-ws-setstatus')){ setStatus(S.sheet && S.sheet.id, el.getAttribute('data-ws-setstatus')); return; }
      if(el.hasAttribute('data-ws-done')){ e.preventDefault(); finish(el.getAttribute('data-ws-done'), el.closest('.ws-row, .ws-trow')); return; }
      if(el.hasAttribute('data-ws-open')){ if(swiped){ swiped = false; return; } openTask(el.getAttribute('data-ws-open')); return; }
      if(el.hasAttribute('data-ws-clear')){ clearNew([el.getAttribute('data-ws-clear')]); return; }
      if(el.hasAttribute('data-ws-clearall')){ clearNew(S.newItems.map(function(n){ return n.task.id; })); return; }
      if(el.hasAttribute('data-ws-movelate')){ moveLate(); return; }
      if(el.hasAttribute('data-ws-resched')){ openSheet({ kind: 'date', id: el.getAttribute('data-ws-resched') }); return; }
      if(el.hasAttribute('data-ws-setdue')){ setDue(S.sheet && S.sheet.id, el.getAttribute('data-ws-setdue')); return; }
      if(el.hasAttribute('data-ws-new')){ openSheet({ kind: 'new' }); return; }
      if(el.hasAttribute('data-ws-newin')){ openSheet({ kind: 'new', project: el.getAttribute('data-ws-newin') }); return; }
      if(el.hasAttribute('data-ws-newproj')){ openSheet({ kind: 'project' }); return; }
      if(el.hasAttribute('data-ws-editproj')){ openSheet({ kind: 'project', id: el.getAttribute('data-ws-editproj') }); return; }
      if(el.hasAttribute('data-ws-delproj')){ delProject(el.getAttribute('data-ws-delproj')); return; }
      if(el.hasAttribute('data-ws-proj')){ S.proj = el.getAttribute('data-ws-proj'); if(S.tab !== 'projects') show('projects'); else render(); var top = document.querySelector('#ws-root .ws-body'); if(top) try{ top.scrollIntoView({ block: 'start' }); }catch(x){} return; }
      if(el.hasAttribute('data-ws-back')){ S.proj = null; render(); return; }
      if(el.hasAttribute('data-ws-newgoal')){ openSheet({ kind: 'goal' }); return; }
      if(el.hasAttribute('data-ws-goal')){ openSheet({ kind: 'goal', id: el.getAttribute('data-ws-goal') }); return; }
      if(el.hasAttribute('data-ws-delgoal')){ delGoal(el.getAttribute('data-ws-delgoal')); return; }
      if(el.hasAttribute('data-ws-boardview')){ S.boardView = !S.boardView; render(); return; }
      if(el.hasAttribute('data-ws-close')){ closeSheet(); return; }
    });
    r.addEventListener('change', function(e){ var p = e.target.closest('[data-ws-pickdue]'); if(p && M.ymd(p.value) && S.sheet) setDue(S.sheet.id, p.value); });
    r.addEventListener('submit', function(e){
      var f = e.target.closest('[data-ws-newform]'); if(f){ e.preventDefault(); addTask(f); return; }
      var pf = e.target.closest('[data-ws-projform]'); if(pf){ e.preventDefault(); saveProject(pf); return; }
      var gf = e.target.closest('[data-ws-goalform]'); if(gf){ e.preventDefault(); saveGoal(gf); }
    });
    r.addEventListener('keydown', function(e){ if(e.key === 'Escape' && S.sheet){ e.preventDefault(); closeSheet(); } });
    // Phone rows: swipe right to finish (or clear a New row), left to change the date. Past 80px it commits.
    var sw = null, swiped = false;
    r.addEventListener('pointerdown', function(e){
      if(desk() || e.pointerType === 'mouse' && e.button !== 0) return;
      var rowEl = e.target.closest('.ws-row'); if(!rowEl || rowEl.classList.contains('is-done') || rowEl.classList.contains('ws-jrow')) return;
      sw = { ro: rowEl.classList.contains('is-ro'), el: rowEl, x: e.clientX, y: e.clientY, dx: 0, on: false, id: rowEl.getAttribute('data-ws-row') || rowEl.getAttribute('data-ws-nrow'), isNew: rowEl.hasAttribute('data-ws-nrow') };
    });
    r.addEventListener('pointermove', function(e){
      if(!sw) return;
      var dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if(!sw.on){ if(Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)){ sw = null; return; } if(Math.abs(dx) < 10) return; sw.on = true; sw.el.classList.add('is-swiping'); }
      var lim = 80, x = Math.abs(dx) > lim ? Math.sign(dx) * (lim + (Math.abs(dx) - lim) * 0.25) : dx;
      if(sw.isNew && dx < 0 || sw.ro) x = 0;
      sw.dx = dx; sw.el.style.transform = 'translateX(' + x + 'px)';
      sw.el.classList.toggle('is-go-r', dx > lim); sw.el.classList.toggle('is-go-l', dx < -lim && !sw.isNew);
    });
    function endSwipe(){
      if(!sw) return; var s = sw; sw = null;
      if(!s.on) return;
      swiped = true; setTimeout(function(){ swiped = false; }, 50);
      s.el.style.transform = ''; s.el.classList.remove('is-swiping', 'is-go-r', 'is-go-l');
      if(s.ro){ if(Math.abs(s.dx) > 80){ var rt = taskById(s.id); if(rt) snack(readOnlyWhy(rt)); } return; }
      if(s.dx > 80){ if(s.isNew) clearNew([s.id]); else finish(s.id, s.el); }
      else if(s.dx < -80 && !s.isNew) openSheet({ kind: 'date', id: s.id });
    }
    r.addEventListener('pointerup', endSwipe);
    wireDrag(r);
    r.addEventListener('pointercancel', function(){ if(sw){ sw.el.style.transform = ''; sw.el.classList.remove('is-swiping', 'is-go-r', 'is-go-l'); sw = null; } });
  }

  // ---------- week timeline: drag a chip to another day ----------
  // Pointer drag from the handle only. A preview follows the pointer, the day under it is outlined with its name,
  // the page scrolls when the pointer nears the top or bottom edge, Escape cancels. Arrow keys on the handle move a day.
  function wireDrag(r){
    var d = null;
    function dayAt(x){
      var g = r.querySelector('.ws-tl-grid'); if(!g) return -1;
      var b = g.getBoundingClientRect(); if(x < b.left || x > b.right) return -1;
      return Math.max(0, Math.min(TL_DAYS - 1, Math.floor((x - b.left) / (b.width / TL_DAYS))));
    }
    function indicator(day){
      var g = r.querySelector('.ws-tl-grid'), el = r.querySelector('.ws-tl-drop');
      [].forEach.call(r.querySelectorAll('.ws-tl-d.is-drop'), function(n){ n.classList.remove('is-drop'); });
      if(day < 0 || !g){ if(el) el.remove(); return; }
      if(!el){ el = document.createElement('div'); el.className = 'ws-tl-drop'; el.setAttribute('aria-hidden', 'true'); g.appendChild(el); }
      el.style.gridColumn = String(day + 1); el.style.gridRow = '2 / -1';
      var hd = g.querySelectorAll('.ws-tl-d')[day]; if(hd) hd.classList.add('is-drop');
    }
    function autoScroll(){
      if(!d) return;
      var sc = scroller(r), vh = sc === document.scrollingElement ? window.innerHeight : sc.getBoundingClientRect().bottom, vt = sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top, edge = 60, v = 0;
      if(d.y > vh - edge) v = Math.ceil((d.y - (vh - edge)) / 4) + 2;
      else if(d.y < vt + edge) v = -(Math.ceil((vt + edge - d.y) / 4) + 2);
      if(v){ sc.scrollTop += v; d.day = dayAt(d.x); indicator(d.day); }
      d.raf = requestAnimationFrame(autoScroll);
    }
    function stop(commit){
      if(!d) return; var s = d; d = null;
      cancelAnimationFrame(s.raf);
      if(s.ghost) s.ghost.remove();
      s.chip.classList.remove('is-dragging'); document.body.classList.remove('ws-dragging');
      indicator(-1);
      if(commit && s.on && s.day >= 0){ var day = M.addDays(weekStart(), s.day), t = taskById(s.id); if(t && t.due !== day) setDue(s.id, day); }
    }
    r.addEventListener('pointerdown', function(e){
      var h = e.target.closest('[data-ws-drag]'); if(!h || e.button !== 0) return;
      e.preventDefault();
      var chip = h.closest('.ws-chip');
      d = { id: h.getAttribute('data-ws-drag'), chip: chip, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, on: false, day: -1, pid: e.pointerId };
      try{ h.setPointerCapture(e.pointerId); }catch(x){}
    });
    r.addEventListener('pointermove', function(e){
      if(!d || e.pointerId !== d.pid) return;
      d.x = e.clientX; d.y = e.clientY;
      if(!d.on){
        if(Math.abs(d.x - d.sx) + Math.abs(d.y - d.sy) < 4) return;
        d.on = true;
        var b = d.chip.getBoundingClientRect();
        d.ox = d.sx - b.left; d.oy = d.sy - b.top;
        d.ghost = d.chip.cloneNode(true); d.ghost.removeAttribute('data-ws-open'); d.ghost.classList.add('ws-drag-ghost');
        [].forEach.call(d.ghost.querySelectorAll('[data-ws-open],[data-ws-drag]'), function(n){ n.removeAttribute('data-ws-open'); n.removeAttribute('data-ws-drag'); });
        d.ghost.style.width = b.width + 'px'; d.ghost.style.height = b.height + 'px';
        document.body.appendChild(d.ghost);
        d.chip.classList.add('is-dragging'); document.body.classList.add('ws-dragging');
        d.raf = requestAnimationFrame(autoScroll);
      }
      d.ghost.style.transform = 'translate(' + (d.x - d.ox) + 'px,' + (d.y - d.oy) + 'px)';
      d.day = dayAt(d.x); indicator(d.day);
    });
    r.addEventListener('pointerup', function(e){ if(d && e.pointerId === d.pid) stop(true); });
    r.addEventListener('pointercancel', function(){ stop(false); });
    r.addEventListener('lostpointercapture', function(){ if(d && !d.on) d = null; });
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && d){ e.preventDefault(); stop(false); } });
    r.addEventListener('keydown', function(e){
      var h = e.target.closest && e.target.closest('[data-ws-drag]'); if(!h || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      var t = taskById(h.getAttribute('data-ws-drag')); if(!t || !t.due) return;
      setDue(t.id, M.addDays(t.due, e.key === 'ArrowRight' ? 1 : -1));
    });
  }

  // ---------- show / hooks ----------
  function show(tab){
    if(tab && (tab === 'today' || tab === 'tasks' || tab === 'projects')){ S.tab = tab; try{ localStorage.setItem('hq-ws-tab', tab); }catch(e){} }
    render();
    if(!S.loaded || Date.now() - lastLoad > 15000) load();
  }
  function onScreen(){
    if(!window.authUser || !allowed()){ render(); return; }
    show();
    clearInterval(timer);
    timer = setInterval(function(){ var s = screen(); if(!s || !s.classList.contains('active')){ clearInterval(timer); return; } if(!document.hidden) load(); }, 60000);
  }
  var hook = setInterval(function(){
    if(typeof window.goTo === 'function' && window.goTo.__hqBoards && !window.goTo.__hqWs){
      var prior = window.goTo;
      window.goTo = function(id){
        var r = prior.apply(this, arguments);
        var scr = screen();
        if(id === 'boards' && scr && scr.classList.contains('active')) onScreen();
        else if(S.sheet) S.sheet = null;
        return r;
      };
      for(var k in prior) if(Object.prototype.hasOwnProperty.call(prior, k)) window.goTo[k] = prior[k];
      window.goTo.__hqWs = true;
      clearInterval(hook);
      var scr = screen(); if(scr && scr.classList.contains('active')) onScreen();
    }
  }, 100);
  if(window.hqBoards && typeof window.hqBoards.onChange === 'function') window.hqBoards.onChange(function(){ var s = screen(); if(s && s.classList.contains('active') && Date.now() - lastLoad > 1500) load(); });
  if(window.matchMedia){ var mq = window.matchMedia(DESK_MQ), onMq = function(){ var s = screen(); if(s && s.classList.contains('active')) render(); }; if(mq.addEventListener) mq.addEventListener('change', onMq); }
  window.addEventListener('resize', function(){ requestAnimationFrame(snapRows); });
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(function(){ requestAnimationFrame(snapRows); });

  // ---------- project flow (src/flow): one plain object per project, and the actions its nodes can take ----------
  function roleWord(uid, p){
    if(uid === p.owner) return 'Project lead';
    var s = staffBy(uid), r = String((s && s.role) || '').toLowerCase();
    var w = r === 'admin' || r === 'manager' ? 'Manager' : r === 'sales' ? 'Sales' : r === 'office' ? 'Office' : r ? 'Tech' : 'Team';
    return (p.members || []).indexOf(uid) >= 0 ? w : w + ', has tasks';
  }
  function flowData(id){
    var p = projStats().filter(function(x){ return x.id === id; })[0]; if(!p) return null;
    var ts = M.sortTasks((S.allTasks || S.tasks).filter(function(t){ return t.projectId === id; })), byId = {};
    ts.forEach(function(t){ byId[t.id] = t; });
    return {
      id: p.id, name: p.name, status: p.status, lead: nameOf(p.owner), due: p.due || '', dueText: p.due ? shortDate(p.due) : '',
      total: p.total, done: p.done, open: p.open, late: p.late, pct: p.pct, canEdit: canEditProj(p),
      tasks: ts.map(function(t){
        var b = boardOf(t.boardId);
        return { id: t.id, title: t.title, done: t.done, late: !t.done && t.bucket === 'late', stuck: t.stuck, due: t.due || '', dueText: t.due ? dueLabel(t) : '',
          status: t.status ? t.status.name : '', statusColor: t.status ? t.status.color : '', pri: t.pri, priName: t.priName,
          owner: t.ownerUid || '', ownerName: nameOf(t.ownerUid, t.ownerName), steps: t.steps, list: (b && b.name) || '', section: t.project || '',
          canEdit: canEdit(t), canDone: canEdit(t) && hasDone(t), hasStatus: t.hasStatus };
      }),
      team: p.team.map(function(uid){
        var mine = ts.filter(function(t){ return t.ownerUid === uid && !t.done; });
        return { uid: uid, name: nameOf(uid) || 'Teammate', role: roleWord(uid, p), lead: uid === p.owner, open: mine.length, late: mine.filter(function(t){ return t.bucket === 'late'; }).length };
      }).sort(function(a, b){ return (b.lead ? 1 : 0) - (a.lead ? 1 : 0) || b.open - a.open || a.name.localeCompare(b.name); }),
      updates: S.activity.filter(function(a){ return byId[a.item_id]; }).slice(0, 12).map(function(a){
        return { id: a.id, task: a.item_id, title: byId[a.item_id].title, text: M.describe ? M.describe(a) : (a.actor_name || 'Someone') + ' ' + a.kind, when: ago(a.created_at) };
      })
    };
  }
  var flowActs = {
    open: openTask,
    done: function(id){ return finish(id, null); },
    status: function(id){ openSheet({ kind: 'status', id: id }); },
    date: function(id){ openSheet({ kind: 'date', id: id }); },
    addTask: function(pid){ openSheet({ kind: 'new', project: pid }); },
    edit: function(pid){ openSheet({ kind: 'project', id: pid }); }
  };

  // For the React page (src/boards): the same state, the same saves, and small UI-state setters that remember
  // the choice the way the legacy page does.
  function setUi(k, v){
    if(k === 'mine'){ S.mine = v === 'team' ? 'team' : 'me'; try{ localStorage.setItem('hq-ws-mine', S.mine); }catch(x){} }
    else if(k === 'by'){ S.by = v === 'list' || v === 'project' ? v : 'date'; try{ localStorage.setItem('hq-ws-by', S.by); }catch(x){} }
    else if(k === 'proj'){ S.proj = v || null; if(v && S.tab !== 'projects'){ show('projects'); return; } }
    else if(k === 'boardView'){ S.boardView = !!v; }
    render();
  }
  var data = {
    show: show, set: setUi, load: load,
    finish: function(id){ return finish(id, null); }, setDue: setDue, setStatus: setStatus, moveLate: moveLate, clearNew: clearNew, openTask: openTask,
    addTask: addTaskData, saveProject: saveProjectData, delProject: delProjectData, saveGoal: saveGoalData, delGoal: delGoalData
  };
  var helpers = {
    me: me, today: today, dueLabel: dueLabel, ago: ago, nameOf: nameOf, firstName: firstName, initials: initials, boardOf: boardOf,
    taskById: taskById, canEdit: canEdit, readOnlyWhy: readOnlyWhy, hasDone: hasDone, projStats: projStats, projById: projById,
    canEditProj: canEditProj, managers: managers, weekStart: weekStart, longDate: longDate, shortDate: shortDate, myOpen: myOpen,
    visibleTasks: visibleTasks, sections: sections, counts: counts, countLine: countLine, projName: projName, num: num, dateOf: dateOf,
    DAYS: DAYS, MONTHS: MONTHS, allowed: allowed, role: role, TL_DAYS: TL_DAYS, TL_MAX: TL_MAX
  };
  window.hqWs = { show: show, refresh: load, state: S, snapRows: snapRows, repaint: render, flow: flowData, act: flowActs, data: data, h: helpers, reactOn: reactOn };
})();
