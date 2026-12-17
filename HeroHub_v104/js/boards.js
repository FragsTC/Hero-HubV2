// Hero HQ Boards (management only: admin + manager). One board per manager, monday.com style: sections (groups) with
// items in a table (a list on phones) or in Cards (kanban: a column per section, drag and drop), a filter (All / From others /
// Sent to others), inline editing, an item panel with
// every field and a comment thread (text, photos, @mentions).
//
// Data (Supabase, migrations 20261202190000_hub_boards.sql / 20261202200000_hub_board_rpcs.sql in the calculator repo):
//   hub_boards, hub_board_groups, hub_board_columns, hub_board_items (values per column in `vals`, key = column id),
//   hub_board_comments; photos in the private hub-board-media bucket at <item id>/<ts>.jpg.
// Every item write goes through a security-definer RPC that checks the rules (hub_board_add_item / _set / _move /
// _delete_item); this page only mirrors them (owner edits everything; the sender edits items they sent; everyone else
// reads, comments and adds to From others) and shows the server's message when it refuses. Comments are inserted
// directly (RLS: author = me). Board settings (sections, columns, labels) live in js/boards-admin.js
// (window.hqBoardsAdmin.open), shown to the owner when that file is loaded.
// Styles: css/boards.css. Used by other files through window.hqBoards (see the bottom of this file).
(function(){
  'use strict';
  var BUCKET = 'hub-board-media', MAX_SIDE = 1600, MAX_PHOTOS = 6, MAX_BODY = 4000;
  var PHONE_MQ = '(max-width: 640px)';
  // Table / Cards view: remembered per board (localStorage); until picked, Cards below 600px and Table above.
  var NARROW_MQ = '(max-width: 599px)', VIEW_KEY = 'hq-bd-view:';
  // Phones and small tablets (under 1024px) get the page hero (js/page-hero.js): the board name is its title (tap to switch),
  // with open / due today / overdue under it, coloured columns and a tick on each card. Laptops keep the toolbar switcher.
  var HERO_MQ = '(max-width: 1023px)';
  var esc = function(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var icon = function(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; };
  function me(){ return (window.authUser && window.authUser.uid) || ''; }
  function myName(){ return (window.authUser && window.authUser.username) || ''; }
  function myRole(){ return String((window.authUser && window.authUser.role) || '').toLowerCase(); }
  function allowed(){ var r = myRole(); return r === 'admin' || r === 'manager'; }
  function $(id){ return document.getElementById(id); }
  // While html.hq-rboards is set (src/boards/mode.js) the React page draws Boards, the item panel and every dialog.
  // This file keeps loading, keeps `state`, and does every save; render() draws nothing and sends hq:boards-changed.
  function reactOn(){ return document.documentElement.classList.contains('hq-rboards'); }
  function ui(){ return reactOn() ? window.hqBoardsUI || null : null; }
  function emitB(){ try{ document.dispatchEvent(new CustomEvent('hq:boards-changed')); }catch(e){} }

  var state = {
    boards: [], mine: null, current: null, groups: [], columns: [], items: [], comments: [],
    sent: [], sentColumns: [], staff: [], filter: 'all', loaded: false, loading: false, loadErr: '', err: ''
  };
  var listeners = [], collapsed = {}, adding = null, editing = null, pendingRender = false;
  // Quick filter chips (Mine / Due today / Overdue / Done): narrow what the board shows, on top of the filter menu.
  // Not remembered, like the filter menu. showDone false hides finished items.
  // archived: show items that have sat in Done for over a day (see isArchived).
  var quick = { mine: false, today: false, overdue: false, showDone: true, archived: false, added: '' };
  // Date added: '' (any time) or a number of days back, counted in whole local days (1 = added today).
  // Column filters: column id -> the values to show ('' = blank). Not remembered, cleared on switching boards.
  var colf = {}, tmenuLive = false;
  var ADDED = [['', 'Any time'], ['1', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']];
  // Selected items (id -> true) for the bulk actions in the floating toolbar.
  var sel = {}, ftbKey = '';
  // Deletes wait UNDO_MS behind an Undo snackbar before hub_board_delete_item runs (see hideItems).
  var UNDO_MS = 6000, delQ = null, gone = {};
  // Search box and the view chips (All / My overdue / This week / Urgent). Saved views live in localStorage per user per board.
  var search = '', bview = 'all', qaText = '';
  // hub_board_counts per item: { comments, photos, last_photo } (null when the RPC isn't there; the loaded comments fill in).
  var counts = null;
  // Narrow screens show one section at a time (board id -> section id).
  var phoneCol = {};
  var loading = null, loadingAll = null, reloadQueued = false, gen = 0, subscribed = false, dataGen = 0, writeSeq = {};

  // ---------- small helpers ----------
  function safe(p){ return Promise.resolve(p).then(function(r){ return r || { data: null, error: null }; }, function(e){ return { data: null, error: { message: (e && e.message) || 'Could not reach the server.' } }; }); }
  function errMsg(res){ return res && res.error ? (res.error.message || 'Something went wrong') : ''; }
  function rows(res){ return Array.isArray(res && res.data) ? res.data : []; }
  function color(c){ return /^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : '#757575'; }
  // Dark text on light label colours (yellow, light blue), white on the rest.
  function ink(c){
    var h = color(c).slice(1); if(h.length < 6) h = h.split('').map(function(x){ return x + x; }).join('');
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 170 ? '#1b2533' : '#fff';
  }
  function initials(n){ var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function firstName(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }
  function byPos(a, b){ return (Number(a.pos) || 0) - (Number(b.pos) || 0) || String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id)); }
  function ymd(v){ return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; }
  function dateOf(v){ var m = ymd(v); if(!m) return null; var p = m.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function todayYmd(){ var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fmtDay(v){
    var d = dateOf(v); if(!d) return '';
    var o = { month: 'short', day: 'numeric' }; if(d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString('en-US', o);
  }
  function fmtWhen(iso){
    var d = iso ? new Date(iso) : null; if(!d || isNaN(d)) return '';
    var now = new Date(), t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    if(d.toDateString() === now.toDateString()) return t;
    var o = { month: 'short', day: 'numeric' }; if(d.getFullYear() !== now.getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString('en-US', o) + ', ' + t;
  }
  function staffBy(uid){ return state.staff.filter(function(s){ return s.user_id === uid; })[0] || null; }
  function managers(){ return state.staff.filter(function(s){ return s && s.active !== false && (s.role === 'admin' || s.role === 'manager'); }); }
  // Section names and label names (Status, Priority, label columns) are names on screen, so every view (Table, Cards,
  // phone list, item sheet, filters, Sent to others) shows them in Title Case: they are mapped once as they load,
  // whatever case they were typed or seeded in ("Working on it" shows as "Working on it").
  function tcName(s){ return typeof s === 'string' && s && window.hqTitleCase ? window.hqTitleCase(s) : s; }
  function titled(groups){ groups.forEach(function(g){ if(g) g.name = tcName(g.name); }); return groups; }
  function titledCols(cols){ cols.forEach(function(c){ labelsOf(c).forEach(function(l){ if(l) l.name = tcName(l.name); }); }); return cols; }
  var TITLE_MAX = 200;   // the longest item name (createItem, every name field's maxlength)
  function labelsOf(col){ return (col && col.settings && Array.isArray(col.settings.labels)) ? col.settings.labels : []; }
  function labelOf(col, id){ return labelsOf(col).filter(function(l){ return l && l.id === id; })[0] || null; }
  function visibleCols(){ return state.columns.filter(function(c){ return !c.hidden; }).sort(byPos); }
  function builtin(cols, b){ return cols.filter(function(c){ return c.builtin === b; })[0] || null; }
  function itemById(id){ return state.items.filter(function(i){ return i.id === id; })[0] || null; }
  function groupById(id){ return state.groups.filter(function(g){ return g.id === id; })[0] || null; }
  function inbox(){ return state.groups.filter(function(g){ return g.kind === 'inbox'; })[0] || null; }
  function sortedGroups(){ return state.groups.slice().sort(function(a, b){ return (a.kind === 'inbox' ? 0 : 1) - (b.kind === 'inbox' ? 0 : 1) || byPos(a, b); }); }
  // Items whose section is gone show in the first section rather than vanishing.
  // Items whose section is gone (group_id null) show in a trailing "No section" block until the owner moves them.
  var NONE = '__none', noneGroup = { id: NONE, name: 'No section', kind: 'none', color: '#8a94a6', pos: 1e9 };
  function groupOfItem(it){ return groupById(it.group_id) || noneGroup; }
  function anyGroup(id){ return id === NONE ? noneGroup : groupById(id); }
  function hasOrphans(){ return state.items.some(function(i){ return !groupById(i.group_id); }); }
  function itemsIn(g){ return state.items.filter(function(i){ var x = groupOfItem(i); return x && x.id === g.id; }).sort(byPos); }
  function isDoneVal(cols, it){ var st = builtin(cols, 'status'), l = st && labelOf(st, (it.vals || {})[st.id]); return !!(l && l.done) || !!it.done_at && !st; }
  function commentsOf(id){ return state.comments.filter(function(c){ return c.item_id === id; }).sort(function(a, b){ return String(a.created_at || '').localeCompare(String(b.created_at || '')); }); }
  function notify(){ listeners.slice().forEach(function(fn){ try{ fn(state); }catch(e){} }); if(reactOn()) emitB(); }

  // ---------- permissions (the server decides; these only shape the page) ----------
  function isOwner(){ return !!(state.current && state.current.owner && state.current.owner === me()); }
  // Items the check-in routines added that the board's owner hasn't opened yet carry a New tag (only the owner sees it).
  function isNew(it){ return !!(it && it.checkin_new && isOwner()); }
  function newTag(it){ return isNew(it) ? '<span class="bd-newtag" data-bd-newtag="' + esc(it.id) + '">New<span class="m-sr"> from Claude</span></span>' : ''; }
  function markSeen(it){
    if(!isNew(it)) return;
    it.checkin_new = false;
    [].forEach.call(document.querySelectorAll('#boards-root [data-bd-newtag="' + it.id + '"]'), function(t){ t.remove(); });
    safe(db().rpc('hub_board_seen', { p_item: it.id }));
  }
  // A board whose owner left management: admins can move and remove its items.
  function ownerGone(){
    if(!state.current || !state.staff.length) return false;
    var s = staffBy(state.current.owner);
    return !s || s.active === false || (s.role !== 'admin' && s.role !== 'manager');
  }
  function adminCare(){ return myRole() === 'admin' && ownerGone(); }
  function canEdit(it){ return !!it && (isOwner() || (!!it.created_by && it.created_by === me())); }
  function canMove(){ return isOwner() || adminCare(); }
  // Delete: the board owner, or the sender for an item they sent (hub_board_delete_item); admins only move.
  function canDelete(it){ return !!it && (isOwner() || (!!it.created_by && it.created_by === me())); }
  function canAddTo(g){ if(!g || g.kind === 'none') return false; return isOwner() ? true : g.kind === 'inbox'; }
  function sentBySomeoneElse(it){ return !!(it && it.created_by && state.current && it.created_by !== state.current.owner); }

  // ---------- values ----------
  // HTML for a value as the table/panel shows it. `item` (optional) lets a due date show as overdue.
  function fmtValue(col, v, item){
    if(!col) return '';
    var t = col.type;
    if(v == null || v === '') return '';
    if(t === 'label'){
      var l = labelOf(col, v); if(!l) return '';
      // Status and priority are soft tinted chips (the same look as the Cards view); other label columns stay solid.
      if(col.builtin === 'status' || col.builtin === 'priority') return '<span class="bd-label bd-soft" style="--bd-c:' + color(l.color) + '">' + esc(l.name || '') + '</span>';
      return '<span class="bd-label" style="background:' + color(l.color) + ';color:' + ink(l.color) + '">' + esc(l.name || '') + '</span>';
    }
    if(t === 'dropdown'){
      var ids = Array.isArray(v) ? v : [];
      return ids.map(function(id){ var x = labelOf(col, id); return x ? '<span class="bd-chip" style="--bd-c:' + color(x.color) + '">' + esc(x.name || '') + '</span>' : ''; }).join('');
    }
    if(t === 'person'){
      var s = staffBy(v); if(!s) return '';
      return '<span class="bd-person"><span class="bd-av" aria-hidden="true">' + esc(initials(s.display_name)) + '</span><span>' + esc(s.display_name) + '</span></span>';
    }
    if(t === 'date'){
      if(!ymd(v)) return '';
      var late = item && !isDoneVal(state.columns, item) && v < todayYmd();
      var today = v === todayYmd();
      return '<span class="bd-date' + (late ? ' is-late' : today ? ' is-today' : '') + '">' + esc(fmtDay(v)) + '</span>';
    }
    if(t === 'daterange'){
      var f = v && ymd(v.from), to = v && ymd(v.to); if(!f && !to) return '';
      return '<span class="bd-date">' + esc(fmtDay(f)) + (to && to !== f ? ' – ' + esc(fmtDay(to)) : '') + '</span>';
    }
    if(t === 'number'){
      var n = Number(v); if(!isFinite(n)) return '';
      return '<span class="bd-num">' + esc(n.toLocaleString('en-US', { maximumFractionDigits: 2 })) + '</span>';
    }
    if(t === 'checkbox') return v === true ? '<span class="bd-tick" aria-label="Yes">' + icon('check', 18) + '</span>' : '';
    if(t === 'link'){
      var u = v && typeof v === 'object' ? String(v.url || '') : String(v);
      if(!/^https?:\/\//i.test(u)) return '';
      var txt = (v && v.text) || u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
      return '<a class="bd-link" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(txt) + '</a>';
    }
    return '<span class="bd-text">' + esc(String(v)) + '</span>';
  }

  // ---------- data ----------
  function db(){ return window.HubDB && window.HubDB.client; }
  async function loadStaff(){
    try{ var r = window.HubDB && HubDB.staffDirectory ? await HubDB.staffDirectory() : []; state.staff = Array.isArray(r) ? r : []; }catch(e){ state.staff = state.staff || []; }
  }
  async function loadBoardList(){
    var mine = await safe(db().rpc('hub_board_mine', {}));
    if(mine.error) throw new Error(errMsg(mine));
    var id = mine.data; if(Array.isArray(id)) id = id[0]; if(id && typeof id === 'object') id = id.hub_board_mine || id.id;
    state.mine = id || null;
    var res = await safe(db().from('hub_boards').select('*'));
    if(res.error) throw new Error(errMsg(res));
    // Archived boards aren't shown; their owners are remembered so Add to… can say why they can't be picked.
    var all = rows(res), list = all.filter(function(b){ return b.archived !== true; });
    state.archivedOwners = all.filter(function(b){ return b.archived === true && b.owner; }).map(function(b){ return b.owner; });
    list.sort(function(a, b){
      var am = a.id === state.mine ? 0 : 1, bm = b.id === state.mine ? 0 : 1;
      return am - bm || String(a.owner_name || a.name || '').localeCompare(String(b.owner_name || b.name || '')) || String(a.name || '').localeCompare(String(b.name || ''));
    });
    state.boards = list;
  }
  async function loadBoard(boardId, myGen){
    var c = db();
    var r = await Promise.all([
      safe(c.from('hub_board_groups').select('*').eq('board_id', boardId).order('pos', { ascending: true })),
      safe(c.from('hub_board_columns').select('*').eq('board_id', boardId).order('pos', { ascending: true })),
      safe(c.from('hub_board_items').select('*').eq('board_id', boardId).order('pos', { ascending: true }))
    ]);
    var e = errMsg(r[0]) || errMsg(r[1]) || errMsg(r[2]); if(e) throw new Error(e);
    var items = rows(r[2]).filter(function(i){ return !gone[i.id]; }).map(function(i){ if(!i.vals || typeof i.vals !== 'object' || Array.isArray(i.vals)) i.vals = {}; return i; });
    var ids = items.map(function(i){ return i.id; }), comments = [];
    // Comment and photo counts per item; fail soft if the RPC isn't there yet (the loaded comments fill in).
    var countsP = safe(c.rpc('hub_board_counts', { p_board: boardId })).then(function(res){
      if(res.error) return null;
      var m = {}, d = res.data; if(d && !Array.isArray(d) && Array.isArray(d.hub_board_counts)) d = d.hub_board_counts;
      (Array.isArray(d) ? d : []).forEach(function(x){ if(x && x.item_id) m[x.item_id] = { comments: Number(x.comments) || 0, photos: Number(x.photos) || 0, last_photo: typeof x.last_photo === 'string' ? x.last_photo : null }; });
      return m;
    });
    if(ids.length){
      // In chunks of 100 ids, so the request URL stays short on big boards.
      var chunks = []; for(var k = 0; k < ids.length; k += 100) chunks.push(ids.slice(k, k + 100));
      var crs = await Promise.all(chunks.map(function(ch){ return safe(c.from('hub_board_comments').select('*').in('item_id', ch).order('created_at', { ascending: true })); }));
      crs.forEach(function(cr){ comments = comments.concat(rows(cr)); });
    }
    // Sent to others: what I added to other people's boards (only on my own board).
    var sent = [], sentCols = [];
    if(boardId === state.mine && me()){
      var sr = await safe(c.from('hub_board_items').select('*').eq('created_by', me()).order('created_at', { ascending: false }));
      var live = {}; state.boards.forEach(function(b){ live[b.id] = 1; });   // archived boards are left out
      sent = rows(sr).filter(function(i){ return i.board_id !== boardId && live[i.board_id] && !gone[i.id]; });
      var bids = sent.map(function(i){ return i.board_id; }).filter(function(x, i, a){ return a.indexOf(x) === i; });
      if(bids.length) sentCols = rows(await safe(c.from('hub_board_columns').select('*').in('board_id', bids)));
    }
    var cmap = await countsP;
    if(myGen !== gen) return false;   // a newer load (another board) took over
    dataGen++;
    counts = cmap;
    state.groups = titled(rows(r[0])); state.columns = titledCols(rows(r[1])); state.items = items; state.comments = comments;
    state.sent = sent; state.sentColumns = titledCols(sentCols);
    return true;
  }
  function load(){
    if(!allowed() || !db()) return Promise.resolve();
    // While a load runs, ask for one more and hand back the promise that also covers it (a write made during a
    // live reload must see its own change once this resolves).
    if(loading){ reloadQueued = true; return loadingAll; }
    state.loading = true;
    loading = (async function(){
      try{
        await Promise.all([loadBoardList(), loadStaff()]);
        var cur = state.current && state.boards.filter(function(b){ return b.id === state.current.id; })[0];
        if(!cur) cur = state.boards.filter(function(b){ return b.id === state.mine; })[0] || state.boards[0] || null;
        state.current = cur || null;
        if(!cur){ state.groups = []; state.columns = []; state.items = []; state.comments = []; }
        else await loadBoard(cur.id, ++gen);
        if(state.filter === 'sent' && (!state.current || state.current.id !== state.mine)) state.filter = 'all';
        state.loadErr = ''; state.loaded = true;
      }catch(e){ state.loadErr = (e && e.message) || 'Couldn’t load boards.'; }
      state.loading = false;
    })();
    loadingAll = loading.then(function(){
      loading = null; render(); notify();
      if(reloadQueued){ reloadQueued = false; return load(); }
    });
    return loadingAll;
  }
  function ensureLoaded(){ return loading || (state.loaded ? Promise.resolve() : load()); }
  async function open(boardId){
    if(!allowed()) return;
    await ensureLoaded();
    var b = boardId ? state.boards.filter(function(x){ return x.id === boardId; })[0] : state.boards.filter(function(x){ return x.id === state.mine; })[0];
    if(!b) return;
    if(state.current && state.current.id !== b.id){ closePanel(true); adding = null; commitDeletes(); sel = {}; colf = {}; search = ''; bview = 'all'; qaText = ''; counts = null; }
    state.current = b;
    if(state.filter === 'sent' && b.id !== state.mine) state.filter = 'all';
    var g = ++gen;
    render();
    try{ if(await loadBoard(b.id, g)){ state.loadErr = ''; } }catch(e){ state.loadErr = e.message; }
    render(); notify();
  }

  // ---------- rendering ----------
  function root(){ return $('boards-root'); }
  function phone(){ return !!(window.matchMedia && window.matchMedia(PHONE_MQ).matches); }
  function busy(){ return !!(editing || (pop && !pop.hidden) || (menu && !menu.hidden) || (tmenu && !tmenu.hidden && !tmenuLive) || dd || (sw && sw.on)); }
  function render(){
    if(reactOn()){ var r0 = root(); if(r0 && r0.firstChild) r0.innerHTML = ''; emitB(); return; }
    var r = root(); if(!r) return;
    if(!allowed()){ r.innerHTML = ''; return; }
    if(busy()){ pendingRender = true; return; }
    pendingRender = false;
    var keep = captureView();
    if(!state.loaded){
      r.innerHTML = heroHtml() + (state.loadErr
        ? '<div class="m-card bd-empty"><p class="bd-err">' + esc(state.loadErr) + '</p><button type="button" class="btn-secondary" data-bd-retry>Try again</button></div>'
        : '<div class="m-card bd-empty"><p class="bd-muted">Loading boards…</p></div>');
      return;
    }
    pruneSel();
    var html = '<div class="bd-page">' + heroHtml() + headHtml();
    html += '<div class="bd-err bd-err-bar" id="bd-err" role="alert"' + (state.err ? '' : ' hidden') + '><span>' + esc(state.err) + '</span><button type="button" class="m-icon-btn" data-bd-err-x aria-label="Dismiss">' + icon('x', 18) + '</button></div>';
    if(state.loadErr) html += '<p class="bd-err">' + esc(state.loadErr) + '</p>';
    if(!state.current){
      var mgrRole = myRole() === 'admin' || myRole() === 'manager';
      html += window.hqEmpty({ icon: 'layout-kanban', card: true, title: 'No boards yet',
        text: mgrRole ? 'Your board keeps your to-dos, and the team can send items to it.' : 'Managers’ boards show up here once they make one.',
        action: mgrRole ? { label: 'Create a board', attrs: 'data-bd-retry' } : null });
    }
    else if(state.filter === 'sent') html += sentHtml();
    else {
      var vw = viewOf(), body = vw === 'cards' ? kanbanHtml() : phone() ? cardsHtml() : tableHtml();
      html += qaHtml() + body;
      if((vw === 'cards' || phone()) && coarse() && doneLabel() && !swipedOnce()) html += '<p class="bd-swipe-hint">Swipe a card right for Done, left for Tomorrow.</p>';
    }
    html += '</div>';
    // js/hq-motion.js: cards that stay on the board glide to their new spots (a done card leaving, a new one landing).
    var glide = window.hqMotion && window.hqMotion.boardBefore ? window.hqMotion.boardBefore(r) : null;
    r.innerHTML = html;
    paintHeroCounts();
    // Columns / List: the blue thumb slides from the last view shown to the new one.
    var vt = document.querySelector('#boards-root .bdv');
    if(vt){ var isL = vt.classList.contains('is-list'); if(vShown != null && vShown !== isL){ vt.classList.toggle('is-list', vShown); void vt.offsetWidth; vt.classList.toggle('is-list', isL); } vShown = isL; }
    landId = null;
    restoreView(keep);
    if(glide) window.hqMotion.boardAfter(r, glide);
    topAction();
    paintSel();
    fillCovers(r);
    if(panelItem) paintPanel();
  }
  // Keep sideways scroll, focus and an open add box across re-renders.
  function captureView(){
    var sc = document.querySelector('#boards-root .bd-scroll'), kb = document.querySelector('#boards-root .bd-kanban'), a = document.activeElement, f = null;
    if(a && root() && root().contains(a)){
      var row = a.closest('[data-bd-item],[data-bd-card]');
      f = { item: row && (row.getAttribute('data-bd-item') || row.getAttribute('data-bd-card')), attrs: ['data-bd-menu', 'data-bd-edit', 'data-bd-open', 'data-bd-title-edit', 'data-bd-fbtn', 'data-bd-more', 'data-bd-new', 'data-bd-add', 'data-bd-quick', 'data-bd-added-btn', 'data-bd-fx', 'data-bd-fclear', 'data-bd-thf', 'data-bd-sel', 'data-bd-selall', 'data-bd-drag'].filter(function(k){ return a.hasAttribute(k); }), cell: a.closest('[data-bd-cell]') && a.closest('[data-bd-cell]').getAttribute('data-bd-cell'), id: a.id };
      f.val = f.attrs[0] ? a.getAttribute(f.attrs[0]) : '';
      if(a.tagName === 'INPUT' && /^(text|search)$/.test(a.type)) try{ f.caret = [a.selectionStart, a.selectionEnd]; }catch(e){}
    }
    return { left: sc ? sc.scrollLeft : 0, kleft: kb ? kb.scrollLeft : 0, focus: f };
  }
  function restoreView(k){
    if(k.left) document.querySelectorAll('#boards-root .bd-scroll').forEach(function(s){ s.scrollLeft = k.left; });
    var kb = document.querySelector('#boards-root .bd-kanban'); if(kb && k.kleft) kb.scrollLeft = k.kleft;
    if(adding){ var inp = document.querySelector('#boards-root [data-bd-group="' + adding.group + '"] .bd-add-input'); if(inp){ inp.value = adding.text || ''; inp.focus(); return; } }
    var f = k.focus; if(!f) return;
    var el = null;
    if(f.id) el = $(f.id);
    else if(f.item){
      var row = document.querySelector('#boards-root [data-bd-item="' + f.item + '"], #boards-root [data-bd-card="' + f.item + '"]');
      if(!row && f.attrs[0] === 'data-bd-sel') row = document.querySelector('#boards-root [data-bd-sel="' + f.item + '"]');
      if(row && row.matches('[data-bd-sel]')) el = row;
      else if(row) el = f.cell ? row.querySelector('[data-bd-cell="' + f.cell + '"] [data-bd-edit], [data-bd-cell="' + f.cell + '"] input') : (f.attrs[0] ? row.querySelector('[' + f.attrs[0] + ']') : null) || (row.matches('[data-bd-card]') ? row : null);
    } else if(f.attrs[0]) el = document.querySelector('#boards-root [' + f.attrs[0] + (f.val ? '="' + f.val + '"' : '') + ']');
    if(el) try{ el.focus({ preventScroll: true }); if(f.caret && el.setSelectionRange) el.setSelectionRange(f.caret[0], f.caret[1]); }catch(e){}
  }
  function coarse(){ return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); }
  function boardLabel(b){
    var s = staffBy(b.owner), gone = state.staff.length && b.owner && (!s || s.active === false);
    return (b.name || 'Board') + (gone ? ' (inactive)' : '');
  }
  function headHtml(){
    var cur = state.current;
    // No boards yet: no empty switcher (the page body explains what to do). Phones: the switcher is the hero's title.
    // Laptops: the board's name, big, is the switcher (the select sits over it), with thin counts beside it.
    var sel = !state.boards.length || heroOn() ? '' : (cur ? '<span class="bd-name-pick"><span class="bd-name">' + esc(boardLabel(cur)) + '</span>' + icon('chevron-down', 20) +
      '<select id="bd-switch" aria-label="Board: ' + esc(boardLabel(cur)) + '. Switch to another board">' + boardOptions() + '</select></span>' + thinCounts() : '');
    var who = '';
    // Someone else's board: no "you can comment" note (owner's call). Admins on an inactive owner's board still see why they can move items.
    if(cur && !isOwner() && adminCare()) who = '<span class="bd-ro-chip">' + icon('users', 16) + '<span>Owner inactive: you can move items</span></span>';
    // One row: board, Table / Cards, filter menu, then ⋯ (Add to another board, Board settings) and + New.
    var view = '';
    if(cur && state.filter !== 'sent'){
      var vw = viewOf();
      var hv = heroOn(), vs = hv ? [['cards', 'Columns', SVG.cols], ['table', 'List', SVG.list]] : [['table', 'Table', SVG.list], ['cards', 'Cards', SVG.cols]];
      view = '<div class="bd-view' + (hv ? ' bdv' + (vw === 'table' ? ' is-list' : '') : '') + '" role="group" aria-label="View">' + (hv ? '<i class="bdv-th" aria-hidden="true"></i>' : '') + vs.map(function(x){
        return '<button type="button" class="bd-view-btn' + (vw === x[0] ? ' on' : '') + '" data-bd-view="' + x[0] + '" aria-pressed="' + (vw === x[0]) + '" aria-label="' + x[1] + '" title="' + x[1] + '">' + x[2] + '<span class="bd-view-l">' + x[1] + '</span></button>';
      }).join('') + '</div>';
    }
    var f = filters().filter(function(t){ return t[0] === state.filter; })[0] || filters()[0];
    // Filter: what to show (All / From others / Sent to others), quick filters and column filters. The badge counts what's on.
    var fn = state.filter === 'sent' ? 0 : activeFilters().length, fl = state.filter === 'sent' ? f[1] : 'Filter';
    var fbtn = cur ? '<button type="button" class="bd-tbtn bd-fbtn' + (fn ? ' is-on' : '') + '" data-bd-fbtn aria-haspopup="menu" aria-expanded="false" aria-label="' + esc(fl) + (fn ? ', ' + fn + ' on' : '') + '">' +
      icon('filter', 18) + '<span class="bd-fbtn-l">' + esc(fl) + '</span>' + (fn ? '<span class="bd-tab-n is-q" aria-hidden="true">' + fn + '</span>' : '') + icon('chevron-down', 16) + '</button>' : '';
    var more = moreItems().length ? '<button type="button" class="bd-tbtn bd-sq" data-bd-more aria-haspopup="menu" aria-expanded="false" aria-label="More board actions" title="More">' + icon('menu-dots', 20) + '</button>' : '';
    var nw = cur && state.filter !== 'sent' ? '<button type="button" class="btn-primary bd-new" data-bd-new>' + icon('plus', 18) + '<span>' + (heroOn() ? 'New' : 'New item') + '</span></button>' : '';
    var selbar = cur && state.filter !== 'sent' ? '<div class="bd-selbar" role="region" aria-label="Selected items" hidden>' +
      '<button type="button" class="m-icon-btn bd-selbar-x" data-bd-selclear aria-label="Clear selection" title="Clear selection">' + icon('x', 22) + '</button>' +
      '<span class="bd-selbar-n" aria-live="polite"></span><span class="bd-bar-sp"></span>' +
      '<button type="button" class="bd-selbar-all" data-bd-selall>Select all</button></div>' : '';
    return '<div class="bd-head"><div class="bd-barwrap"><div class="bd-bar">' + sel + view + fbtn + '<span class="bd-bar-sp"></span>' + more + nw + '</div>' + selbar + '</div>' + who + '</div>' + toolsHtml() + chipsHtml();
  }
  // Open / due today / overdue as thin numbers next to the board name (laptops). All at 0: one short sentence.
  function thinCounts(){
    var n = heroCounts();
    if(!n.open && !n.today && !n.late) return '<span class="bd-thin is-none">Nothing open</span>';
    var c = function(v, l, cls){ return '<span class="bd-thin-c' + (cls ? ' ' + cls : '') + '" title="' + v + ' ' + l + ' on this board, anyone’s"><b>' + v + '</b><small>' + l + '</small></span>'; };
    return '<span class="bd-thin" aria-live="polite" aria-label="On this board, anyone’s: ' + n.open + ' open, ' + n.today + ' due today, ' + n.late + ' overdue">' + c(n.open, 'open') + c(n.today, 'due today', n.today ? 'is-today' : '') + c(n.late, 'overdue', n.late ? 'is-late' : '') + '</span>';
  }
  function boardOptions(){
    var cur = state.current, mineB = state.boards.filter(function(b){ return b.id === state.mine; }), others = state.boards.filter(function(b){ return b.id !== state.mine; });
    var opt = function(b){ return '<option value="' + esc(b.id) + '"' + (cur && cur.id === b.id ? ' selected' : '') + '>' + esc(boardLabel(b)) + '</option>'; };
    return (mineB.length ? '<optgroup label="Your board">' + mineB.map(opt).join('') + '</optgroup>' : '') +
      (others.length ? '<optgroup label="Team boards">' + others.map(opt).join('') + '</optgroup>' : '');
  }
  // ---------- page hero (phones and small tablets) ----------
  function heroOn(){ return !!(window.hqHero && window.hqHero.phone && window.hqHero.phone()); }
  function reducedMotion(){ return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function heroCounts(){
    var n = { open: 0, today: 0, late: 0 };
    state.items.forEach(function(it){ if(isDoneVal(state.columns, it)) return; n.open++; if(isDueToday(it)) n.today++; else if(isOverdue(it)) n.late++; });
    return n;
  }
  function heroHtml(){
    if(!heroOn()) return '';
    var cur = state.current, name = cur ? boardLabel(cur) : 'Boards';
    // The page title is "Boards", like every other page; the board's own name sits under it as the switcher,
    // where a long name ("Tim's board", "Sales pipeline") has room instead of being cut to "Tim's bo...".
    var pick = cur && state.boards.length
      ? '<span class="bdh-pick"><span class="bdh-name">' + esc(name) + '</span>' + icon('chevron-down', 16) +
        '<select id="bd-switch" class="bdh-select" aria-label="Board: ' + esc(name) + '. Switch to another board">' + boardOptions() + '</select></span>'
      : '';
    var sub = !state.loaded ? (state.loadErr ? 'Couldn’t load' : 'Loading…') : !cur ? 'No boards yet' : name;
    var body = '';
    if(cur){
      var n = heroCounts();
      // Thin numbers, as in the mockup: "6 open  1 due today  1 overdue".
      var tile = function(k, v, label, cls){ return '<div class="bdh-tc' + (cls ? ' ' + cls : '') + '" title="' + label + ' on this board, anyone’s"><b data-bdh="' + k + '">' + v + '</b><small>' + label + '</small></div>'; };
      // All three at 0: one sentence instead of three zero tiles. Any count above 0 brings all three back.
      body = n.open || n.today || n.late
        ? '<div class="bdh-cnts bdh-thin" aria-live="polite">' + tile('open', n.open, 'open') + tile('today', n.today, 'due today') + tile('late', n.late, 'overdue', n.late ? 'is-late' : '') + '</div>'
        : '<div class="bdh-none" aria-live="polite"><div class="bdh-say">Nothing open</div><div class="pgh-sub">Items you add, or that others send you, show up here.</div></div>';
    }
    // On the Duo (css/dock.css) the hero shows "9 open" over a bar of the board's statuses instead of the three
    // tiles, and a "Needs you today" card joins it: beside it on the inner screen, under it on the cover screen.
    var aside = null;
    // The Duo used to add a status bar and a "Needs you today" card here; dropped so the board shows first.
    // The hero comes in once per visit; later re-renders (a filter, a tick, a reload) keep it still.
    var cls = 'bdh' + (heroSettled ? ' is-settled' : ''); heroSettled = true;
    return window.hqHero({ icon: 'layout-kanban', title: 'Boards', sub: sub, subHtml: pick, body: body, cls: cls, label: 'Boards', aside: aside });
  }
  function duoBody(open){
    var st = builtin(state.columns, 'status'), segs = [], tot = state.items.length;
    if(st && tot){
      var m = {};
      state.items.forEach(function(it){ var l = labelOf(st, (it.vals || {})[st.id]); var k = l ? l.id : ''; (m[k] = m[k] || { n: 0, l: l }).n++; });
      labelsOf(st).forEach(function(l){ if(l && m[l.id]) segs.push({ name: l.name || '', c: color(l.color), n: m[l.id].n }); });
      if(m['']) segs.push({ name: 'No status', c: 'rgba(255,255,255,.35)', n: m[''].n });
    }
    var bar = segs.length ? '<div class="bdh-sbar" role="img" aria-label="' + esc(segs.map(function(g){ return g.n + ' ' + g.name; }).join(', ')) + '">' +
      segs.map(function(g){ return '<i style="flex:' + g.n + ';background:' + g.c + '"></i>'; }).join('') + '</div>' +
      '<div class="bdh-slg" aria-hidden="true">' + segs.filter(function(g){ return g.name !== 'No status'; }).slice(0, 4).map(function(g){ return '<span><i style="background:' + g.c + '"></i>' + esc(g.name) + ' ' + g.n + '</span>'; }).join('') + '</div>' : '';
    return '<div class="bdh-duo"><div class="bdh-big"><b>' + open + '</b> open</div>' + bar + '</div>';
  }
  // Not done and due today or overdue, overdue first.
  function needsAside(){
    var need = state.items.filter(function(it){ return !isDoneVal(state.columns, it) && (isDueToday(it) || isOverdue(it)); })
      .sort(function(a, b){ return dueOf(a).localeCompare(dueOf(b)); });
    var tickable = !!doneLabel();
    var rows = need.slice(0, 3).map(function(it){
      var late = isOverdue(it), g = groupOfItem(it);
      return '<div class="pgh-ar bdn-row">' + (tickable && canEdit(it) ? '<button type="button" class="bdn-tick" data-bd-ntick="' + esc(it.id) + '" aria-label="Mark ' + esc(it.title) + ' done"></button>' : '<span class="bdn-tick is-off" aria-hidden="true"></span>') +
        '<button type="button" class="pgh-am bdn-open" data-bd-need="' + esc(it.id) + '"><b>' + esc(it.title || 'Untitled') + '</b><small>' + esc((g && g.name) || '') + (late ? ', due ' + esc(fmtDay(dueOf(it))) : '') + '</small></button>' +
        '<span class="pgh-tag ' + (late ? 'is-red' : 'is-amber') + '">' + (late ? 'Overdue' : 'Today') + '</span></div>';
    }).join('');
    return { title: 'Needs you today', meta: need.length > 3 ? '3 of ' + need.length : '', label: 'Needs you today', cls: 'bdh-split',
      html: rows ? '<div class="pgh-al">' + rows + '</div>' : '<p class="pgh-aq">Nothing due today or overdue.</p>' };
  }
  // The counts move from what was last shown on this board to the new number (a tick, a new item, a reload).
  var heroShown = { board: null }, heroSettled = false, vShown = null;
  function paintHeroCounts(){
    var els = document.querySelectorAll('#boards-root .bdh [data-bdh]');
    if(!els.length){ heroShown.open = heroShown.today = heroShown.late = 0; return; }
    var cur = state.current, fresh = !cur || heroShown.board !== cur.id;
    heroShown.board = cur ? cur.id : null;
    els.forEach(function(el){
      var k = el.getAttribute('data-bdh'), to = Number(el.textContent) || 0, from = fresh ? 0 : heroShown[k];
      heroShown[k] = to;
      if(from == null || from === to || reducedMotion()) return;
      el.textContent = String(from);
      window.hqHero.count(el, to, function(v){ return String(Math.round(v)); }, from);
      if(!fresh){ var t = el.parentNode; t.classList.remove('is-bump'); void t.offsetWidth; t.classList.add('is-bump'); }
    });
  }
  function isDoneGroup(g){ return !!g && g.kind !== 'inbox' && g.kind !== 'none' && /\bdone\b|finished|complete/i.test(String(g.name || '')); }
  // A section's dot on phones: violet becomes Hero blue (no violet on the phone pages).
  function phoneDot(c){
    var m = /^#([0-9a-f]{6})$/i.exec(color(c)); if(!m) return color(c);
    var r = parseInt(m[1].slice(0, 2), 16) / 255, g = parseInt(m[1].slice(2, 4), 16) / 255, b = parseInt(m[1].slice(4, 6), 16) / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if(d < .12) return color(c);
    if(mx === r) h = ((g - b) / d) % 6; else if(mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    return h >= 250 && h <= 320 ? '#0074BA' : color(c);
  }
  function groupStyle(g){ return 'style="--bd-gc:' + phoneDot(g.color) + '"'; }
  // Tick an item: its status becomes the board's done label and, for the owner, it moves to the Done section.
  var landId = null, holding = {};
  function doneLabel(){ var st = builtin(state.columns, 'status'); if(!st || st.hidden) return null; var l = labelsOf(st).filter(function(x){ return x && x.done; })[0]; return l ? { col: st, label: l } : null; }
  // The tick: a ring that fills green and draws its check. Shown on cards and table rows wherever you may mark the item done.
  var TICK = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7.5l2.6 2.6L11 4.5"/></svg>';
  function tickHtml(it, done){
    if(done) return '<span class="bd-bt is-on" aria-hidden="true">' + TICK + '</span>';
    if(!doneLabel() || !canEdit(it)) return '';
    return '<button type="button" class="bd-bt" data-bd-tick="' + esc(it.id) + '" aria-label="Mark ' + esc(it.title) + ' done">' + TICK + '</button>';
  }
  // Tick (or swipe right): the status becomes the board's done label and, when you may rearrange the board, the item
  // moves to the Done section. The snackbar's Undo writes the old status back and puts it where it was.
  async function tickItem(id, btn){
    var it = itemById(id), d = doneLabel();
    if(!it || !d || !canEdit(it) || isDoneVal(state.columns, it) || busy()) return;
    var target = canMove() ? sortedGroups().filter(isDoneGroup)[0] : null;
    if(target && target.id === it.group_id) target = null;
    var prevSt = (it.vals || {})[d.col.id], from = { g: it.group_id, p: it.pos };
    if(prevSt === undefined) prevSt = null;
    var host = btn && btn.closest('.bd-kitem, .bd-citem, tr[data-bd-item]');
    if(host && !reducedMotion()){
      host.classList.add('is-ticking');
      if(target && !host.matches('tr')) setTimeout(function(){ host.classList.add('is-leaving'); }, 380);
      await new Promise(function(r){ setTimeout(r, target ? 700 : 420); });
    }
    // While the status saves, the card stays out of sight so it doesn't flash back into its old column.
    if(target) holding[id] = true;
    var ok = await setField(id, d.col.id, d.label.id);
    if(!ok){ delete holding[id]; render(); return; }
    if(target){
      delete holding[id]; landId = id;
      await moveItem(id, target.id, endPos(target.id));
      var col = document.querySelector('#boards-root .bd-kanban [data-bd-group="' + target.id + '"]'), kb = col && col.closest('.bd-kanban');
      if(kb && kb.scrollWidth > kb.clientWidth && !kb.classList.contains('is-one')) try{ kb.scrollTo({ left: col.offsetLeft - parseFloat(getComputedStyle(kb).paddingLeft || 0), behavior: reducedMotion() ? 'auto' : 'smooth' }); }catch(e){}
    }
    snack(target ? 'Done. Moved to ' + target.name + '.' : 'Marked done.', { action: 'Undo', onAction: function(){
      setField(id, d.col.id, prevSt);
      if(target) moveItem(id, from.g, from.p);
    } });
  }
  // Marking an item done (from the status picker, the panel or a bulk change) moves it to the board's Done section,
  // like the tick does, when you may rearrange this board. Resolves with where it came from, for Undo; null if it
  // didn't move.
  async function toDone(id){
    var it = itemById(id), g = canMove() ? sortedGroups().filter(isDoneGroup)[0] : null;
    if(!it || !g || it.group_id === g.id) return null;
    var from = { g: it.group_id, p: it.pos, to: g.name };
    landId = id;
    await moveItem(id, g.id, endPos(g.id));
    return from;
  }
  // ---------- Workspace writes (any board) ----------
  // The Workspace shows items from every manager's board at once, so these take the item and its board's rows
  // ({ item, board, columns, groups, items }) instead of the open board. They write through the same RPCs as the
  // board (hub_board_set / hub_board_move), so repeats and activity happen exactly as when ticking on the board.
  // Each resolves { undo } or { error }; the caller shows the motion and the Undo snackbar.
  function wsByPos(a, b){ return (Number(a.pos) || 0) - (Number(b.pos) || 0); }
  function wsAfterWrite(boardId){ if(state.current && state.current.id === boardId) load(); notify(); }
  async function wsSet(id, field, value){ return errMsg(await safe(db().rpc('hub_board_set', { p_item: id, p_field: field, p_value: value }))); }
  async function wsMove(id, g, pos){ return errMsg(await safe(db().rpc('hub_board_move', { p_item: id, p_group: g, p_pos: pos }))); }
  async function wsMarkDone(ctx, done){
    var it = ctx && ctx.item; if(!it) return { error: 'That item is gone.' };
    var cols = ctx.columns || [], st = builtin(cols, 'status');
    var dl = st && !st.hidden ? labelsOf(st).filter(function(x){ return x && x.done; })[0] : null;
    if(!dl) return { error: 'This board has no Done status' };
    var prev = (it.vals || {})[st.id]; if(prev === undefined) prev = null;
    var back = it.done_prev && labelOf(st, it.done_prev) && !labelOf(st, it.done_prev).done ? it.done_prev : null;
    var to = done ? dl.id : back;
    if(prev === to) return { undo: async function(){} };
    var e = await wsSet(it.id, st.id, to); if(e) return { error: e };
    it.vals = Object.assign({}, it.vals); if(to == null) delete it.vals[st.id]; else it.vals[st.id] = to;
    var from = { g: it.group_id, p: it.pos }, moved = false;
    var mayMove = !!ctx.board && (ctx.board.owner === me() || (myRole() === 'admin' && ctx.ownerGone));
    if(done && mayMove){
      var g = (ctx.groups || []).slice().sort(wsByPos).filter(isDoneGroup)[0];
      if(g && g.id !== it.group_id){
        var inG = (ctx.items || []).filter(function(x){ return x.group_id === g.id; });
        var pos = inG.length ? Math.max.apply(null, inG.map(function(x){ return Number(x.pos) || 0; })) + 1 : 1;
        if(!(await wsMove(it.id, g.id, pos))){ moved = true; it.group_id = g.id; it.pos = pos; }
      }
    }
    wsAfterWrite(it.board_id);
    return { moved: moved ? (ctx.groups || []).filter(function(x){ return x.id === it.group_id; })[0] || null : null, undo: async function(){
      var e1 = await wsSet(it.id, st.id, prev);
      it.vals = Object.assign({}, it.vals); if(prev == null) delete it.vals[st.id]; else it.vals[st.id] = prev;
      if(moved && !(await wsMove(it.id, from.g, from.p))){ it.group_id = from.g; it.pos = from.p; }
      wsAfterWrite(it.board_id);
      return e1 ? { error: e1 } : {};
    } };
  }
  async function wsSetDue(ctx, day){
    var it = ctx && ctx.item; if(!it) return { error: 'That item is gone.' };
    var du = builtin(ctx.columns || [], 'due'); if(!du) return { error: 'This board has no due date' };
    var prev = ymd((it.vals || {})[du.id]) || null, to = ymd(day) || null;
    if(prev === to) return { undo: async function(){} };
    var e = await wsSet(it.id, du.id, to); if(e) return { error: e };
    it.vals = Object.assign({}, it.vals); if(to == null) delete it.vals[du.id]; else it.vals[du.id] = to;
    wsAfterWrite(it.board_id);
    return { undo: async function(){
      var e1 = await wsSet(it.id, du.id, prev);
      it.vals = Object.assign({}, it.vals); if(prev == null) delete it.vals[du.id]; else it.vals[du.id] = prev;
      wsAfterWrite(it.board_id);
      return e1 ? { error: e1 } : {};
    } };
  }
  // Status from the workspace row: any label but Done (the check circle does Done, with its own move to the Done section).
  async function wsSetStatus(ctx, labelId){
    var it = ctx && ctx.item; if(!it) return { error: 'That item is gone.' };
    var st = builtin(ctx.columns || [], 'status'); if(!st || st.hidden) return { error: 'This board has no status' };
    var l = labelOf(st, labelId); if(!l || l.done) return { error: 'Pick a status' };
    var prev = (it.vals || {})[st.id]; if(prev === undefined) prev = null;
    if(prev === labelId) return { undo: async function(){} };
    var e = await wsSet(it.id, st.id, labelId); if(e) return { error: e };
    it.vals = Object.assign({}, it.vals); it.vals[st.id] = labelId;
    wsAfterWrite(it.board_id);
    return { undo: async function(){
      var e1 = await wsSet(it.id, st.id, prev);
      it.vals = Object.assign({}, it.vals); if(prev == null) delete it.vals[st.id]; else it.vals[st.id] = prev;
      wsAfterWrite(it.board_id);
      return e1 ? { error: e1 } : {};
    } };
  }
  // Seen: one row per (me, item) in hub_board_item_seen. checkinIds are my own items Claude's check-ins added,
  // whose New tag the board shows; hub_board_seen clears that too.
  async function wsMarkSeen(ids, checkinIds){
    var u = me(); ids = (ids || []).filter(Boolean); if(!u || !ids.length) return;
    var at = new Date().toISOString();
    await safe(db().from('hub_board_item_seen').upsert(ids.map(function(id){ return { user_id: u, item_id: id, seen_at: at }; }), { onConflict: 'user_id,item_id' }));
    (checkinIds || []).forEach(function(id){
      var it = itemById(id); if(it) it.checkin_new = false;
      safe(db().rpc('hub_board_seen', { p_item: id }));
    });
  }
  // [key, label, count] for the filter menu. Sent to others is a view of my own board only.
  function filters(){
    var cur = state.current, inb = inbox();
    var t = [['all', 'All', state.items.length], ['inbox', 'From others', inb ? itemsIn(inb).length : 0]];
    if(cur && cur.id === state.mine) t.push(['sent', 'Sent to others', state.sent.length]);
    return t;
  }
  // ---------- quick filter chips ----------
  function isMine(it){ var u = me(); return !!u && peopleOf(it).some(function(p){ return p.uid === u; }); }
  function dueOf(it){ var du = builtin(state.columns, 'due'); return du ? ymd((it.vals || {})[du.id]) : ''; }
  function isOverdue(it){ var d = dueOf(it); return !!d && d < todayYmd() && !isDoneVal(state.columns, it); }
  function isDueToday(it){ return dueOf(it) === todayYmd(); }
  function quickOn(){ return quick.mine || quick.today || quick.overdue || !quick.showDone || quick.archived || !!quick.added || colOn().length > 0; }
  function localYmd(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function addedYmd(it){ var d = it && it.created_at ? new Date(it.created_at) : null; return d && !isNaN(d) ? localYmd(d) : ''; }
  function addedFrom(){ var d = new Date(); d.setDate(d.getDate() - (Number(quick.added) - 1)); return localYmd(d); }
  function addedLabel(){ var a = ADDED.filter(function(x){ return x[0] === quick.added; })[0]; return a ? a[1] : 'Any time'; }
  function passAdded(it){ if(!quick.added) return true; var y = addedYmd(it); return !!y && y >= addedFrom(); }
  // Due today + Overdue together show both kinds; every other chip narrows further.
  function passQuick(it){
    if(quick.mine && !isMine(it)) return false;
    if(quick.today || quick.overdue){ if(!((quick.today && isDueToday(it)) || (quick.overdue && isOverdue(it)))) return false; }
    if(!quick.showDone && isDoneVal(state.columns, it)) return false;
    if(!quick.archived && isArchived(it)) return false;
    if(!passAdded(it)) return false;
    if(!passCols(it)) return false;
    if(!passSearch(it) || !passView(it)) return false;
    return true;
  }
  function shownItems(g){ return itemsIn(g).filter(passQuick); }
  // ---------- archive ----------
  // A done item archives itself a day after it was finished (done_at, set by hub_board_set): it drops off the board
  // but nothing is deleted. "N archived" at the foot of a section (or Show archived in the Filter menu) brings them
  // back into view; marking one not done puts it back on the board for good.
  var ARCHIVE_MS = 24 * 60 * 60 * 1000;
  function isArchived(it){ if(!it || !it.done_at || !isDoneVal(state.columns, it)) return false; var t = Date.parse(it.done_at); return isFinite(t) && Date.now() - t > ARCHIVE_MS; }
  function liveIn(g){ return quick.archived ? itemsIn(g) : itemsIn(g).filter(function(it){ return !isArchived(it); }); }
  function archNote(g){
    var n = itemsIn(g).filter(isArchived).length; if(!n) return '';
    return '<button type="button" class="bd-arch" data-bd-quick="archived" aria-pressed="' + quick.archived + '">' + icon('history', 16) + '<span>' + (quick.archived ? 'Hide ' + plural(n, 'archived item', 'archived items') : plural(n, 'item', 'items') + ' archived after a day in ' + esc(g.name)) + '</span><b>' + (quick.archived ? 'Hide' : 'Show') + '</b></button>';
  }
  // When the board is open across the 24-hour mark, items archive without waiting for the next change.
  var archSeen = -1;
  setInterval(function(){
    var scr = document.getElementById('boards'); if(!scr || !scr.classList.contains('active') || !state.loaded || busy()) return;
    var n = state.items.filter(isArchived).length; if(archSeen >= 0 && n !== archSeen) render(); archSeen = n;
  }, 5 * 60 * 1000);
  // ---------- column filters ----------
  function filterCols(){ return visibleCols().filter(function(c){ return (c.type === 'label' && labelsOf(c).length) || c.type === 'person'; }); }
  function colById(id){ return state.columns.filter(function(c){ return c.id === id; })[0] || null; }
  function cellVal(it, col){ var v = (it.vals || {})[col.id]; return v == null ? '' : String(v); }
  // [value, name, colour] for each choice, then Blank.
  function colOpts(col){
    var o;
    if(col.type === 'label') o = labelsOf(col).map(function(l){ return [String(l.id), l.name || 'Untitled', l.color]; });
    else {
      var seen = {}; o = [];
      state.items.forEach(function(it){ var v = cellVal(it, col); if(v && !seen[v]){ seen[v] = 1; var st = staffBy(v); o.push([v, (st && st.display_name) || 'Someone', null]); } });
      o.sort(function(a, b){ return a[1].localeCompare(b[1]); });
    }
    return o.concat([['', 'Blank', null]]);
  }
  function colOn(){ return Object.keys(colf).filter(function(k){ return colf[k] && colf[k].length && colById(k); }); }
  function passCols(it){ return colOn().every(function(k){ return colf[k].indexOf(cellVal(it, colById(k))) >= 0; }); }
  function colSummary(col){ var on = colf[col.id] || []; return colOpts(col).filter(function(o){ return on.indexOf(o[0]) >= 0; }).map(function(o){ return o[1]; }).join(', '); }
  function toggleColVal(id, v){ var a = (colf[id] || []).slice(), i = a.indexOf(v); if(i >= 0) a.splice(i, 1); else a.push(v); if(a.length) colf[id] = a; else delete colf[id]; }
  // Everything that narrows the board, for the Filter button's count and the removable chips.
  function activeFilters(){
    var out = [];
    if(state.filter === 'inbox') out.push(['view', 'From others']);
    if(quick.mine) out.push(['q:mine', 'Mine']);
    if(quick.today) out.push(['q:today', 'Due today']);
    if(quick.overdue) out.push(['q:overdue', 'Overdue']);
    if(!quick.showDone) out.push(['q:done', 'Done hidden']);
    if(quick.archived) out.push(['q:archived', 'Archived shown']);
    if(quick.added) out.push(['added', 'Added: ' + addedLabel()]);
    colOn().forEach(function(k){ var c = colById(k); out.push(['c:' + k, c.title + ': ' + colSummary(c)]); });
    return out;
  }
  function dropFilter(k){
    if(k === 'view') state.filter = 'all';
    else if(k === 'q:done') quick.showDone = true;
    else if(k.indexOf('q:') === 0) quick[k.slice(2)] = false;
    else if(k === 'added') quick.added = '';
    else if(k.indexOf('c:') === 0) delete colf[k.slice(2)];
    adding = null; render();
  }
  function clearFilters(){ quick = { mine: false, today: false, overdue: false, showDone: true, archived: false, added: '' }; colf = {}; if(state.filter === 'inbox') state.filter = 'all'; adding = null; render(); }
  function quickCount(){ return (quick.mine ? 1 : 0) + (quick.today ? 1 : 0) + (quick.overdue ? 1 : 0) + (quick.showDone ? 0 : 1) + (quick.archived ? 1 : 0) + (quick.added ? 1 : 0) + colOn().length; }
  function chipsHtml(){
    if(!state.current || state.filter === 'sent') return '';
    // Phones (under 600px): the quick filters live in the Filter sheet; only what's on shows here, each removable.
    var act = activeFilters(), x = '<span class="bd-achip-x" aria-hidden="true">' + icon('x', 14) + '</span>';
    var achips = function(list){ return list.map(function(a){ return '<button type="button" class="m3-chip bd-achip" data-bd-fx="' + esc(a[0]) + '" aria-label="Remove filter ' + esc(a[1]) + '"><span>' + esc(a[1]) + '</span>' + x + '</button>'; }).join(''); };
    var clearBtn = '<button type="button" class="bd-fclear" data-bd-fclear>Clear all</button>';
    // The quick filters (Mine, Due today, Overdue, Done, Date added) live in the Filter menu; only what's on shows here,
    // each removable.
    return act.length ? '<div class="m3-chips bd-chips bd-chips-on" role="group" aria-label="Filters on">' + achips(act) + (act.length > 1 ? clearBtn : '') + '</div>' : '';
  }
  function toggleQuick(k){
    if(k === 'done') quick.showDone = !quick.showDone;
    else if(Object.prototype.hasOwnProperty.call(quick, k)) quick[k] = !quick[k];
    else return;
    adding = null; render();
  }
  function setAdded(v){ quick.added = ADDED.some(function(x){ return x[0] === v; }) ? v : ''; adding = null; render(); }
  function addedItems(){ return ADDED.map(function(a){ var on = quick.added === a[0]; return '<button type="button" role="menuitemradio" aria-checked="' + on + '" class="bd-mi bd-mi-q' + (on ? ' on' : '') + '" data-bd-added="' + a[0] + '"><span>' + esc(a[1]) + '</span><span class="bd-mi-ck" aria-hidden="true">' + SVG.tick + '</span></button>'; }).join(''); }
  function noneMatch(){ return '<span class="bd-muted">Nothing here matches the filters.</span>'; }

  // ---------- search and views ----------
  // The search box narrows the board by item name (and notes). The view chips: All, My overdue (assigned to me and past
  // due), This week (due in the next 7 days, overdue included, not done), Urgent. "Save view" keeps the search, the view
  // and the filters under a name, in localStorage per user per board.
  var VIEWS = [['all', 'All', 'Every item on this board'], ['overdue', 'My overdue', 'Past due and assigned to you (the counts at the top are the whole board)'], ['week', 'This week', 'Due in the next 7 days, overdue included'], ['urgent', 'Urgent', 'Urgent priority, not done']];
  function passSearch(it){
    var q = search.trim().toLowerCase(); if(!q) return true;
    var no = builtin(state.columns, 'notes'), nv = no ? (it.vals || {})[no.id] : '';
    return ((it.title || '') + ' ' + (typeof nv === 'string' ? nv : '')).toLowerCase().indexOf(q) >= 0;
  }
  function passView(it){
    if(bview === 'overdue') return isMine(it) && isOverdue(it);
    if(bview === 'week'){
      var d = dueOf(it); if(!d || isDoneVal(state.columns, it)) return false;
      var e = new Date(); e.setDate(e.getDate() + 6); return d <= localYmd(e);
    }
    if(bview === 'urgent'){ var p = prioOf(it); return !!(p && p.urgent) && !isDoneVal(state.columns, it); }
    return true;
  }
  function viewsKey(){ return 'hq-bd-views:' + me() + ':' + (state.current ? state.current.id : ''); }
  function savedViews(){
    try{ var a = JSON.parse(localStorage.getItem(viewsKey()) || '[]'); return Array.isArray(a) ? a.filter(function(v){ return v && typeof v.name === 'string' && v.name; }) : []; }
    catch(e){ return []; }
  }
  function storeViews(a){ try{ localStorage.setItem(viewsKey(), JSON.stringify(a.slice(0, 12))); return true; }catch(e){ return false; } }
  function defQuick(){ return { mine: false, today: false, overdue: false, showDone: true, archived: false, added: '' }; }
  // A view as plain data with a fixed key order, so two of them compare as strings.
  function viewSnap(v){
    v = v || { search: search, view: bview, quick: quick, colf: colf, filter: state.filter };
    var q = Object.assign(defQuick(), v.quick || {}), cf = {};
    Object.keys(v.colf || {}).sort().forEach(function(k){ var a = v.colf[k]; if(Array.isArray(a) && a.length) cf[k] = a.map(String).sort(); });
    return { search: String(v.search || '').trim(), view: VIEWS.some(function(x){ return x[0] === v.view; }) ? v.view : 'all',
      quick: { mine: !!q.mine, today: !!q.today, overdue: !!q.overdue, showDone: q.showDone !== false, archived: !!q.archived, added: String(q.added || '') },
      colf: cf, filter: v.filter === 'inbox' ? 'inbox' : 'all' };
  }
  function isDefaultView(){ return JSON.stringify(viewSnap()) === JSON.stringify(viewSnap({})); }
  function sameView(v){ return JSON.stringify(viewSnap()) === JSON.stringify(viewSnap(v)); }
  function applyView(v){
    var x = viewSnap(v);
    search = x.search; bview = x.view; quick = x.quick;
    colf = {}; Object.keys(x.colf).forEach(function(k){ if(colById(k)) colf[k] = x.colf[k]; });
    state.filter = x.filter === 'inbox' && inbox() ? 'inbox' : (state.filter === 'sent' ? 'sent' : 'all');
    if(state.filter === 'sent') state.filter = 'all';
    adding = null; render();
  }
  function saveViewAsk(anchor){
    if(isDefaultView()){ snack('Search or pick a view or filters first, then save them.'); return; }
    openPop(anchor, '<p class="bd-pop-h"><label for="bd-view-name">Name this view</label></p><div class="bd-pop-grid bd-pop-1"><input type="text" id="bd-view-name" maxlength="40" autocomplete="off" placeholder="View name"></div>' +
      '<p class="bd-pop-err" hidden></p><div class="bd-pop-acts"><button type="button" class="btn-secondary" data-bd-cancel>Cancel</button><button type="button" class="btn-primary" data-bd-save>Save view</button></div>',
      function(p){
        var inp = p.querySelector('#bd-view-name'), er = p.querySelector('.bd-pop-err');
        var save = function(){
          var n = inp.value.replace(/\s+/g, ' ').trim();
          if(!n){ er.textContent = 'Give the view a name.'; er.hidden = false; return; }
          if(VIEWS.some(function(x){ return x[1].toLowerCase() === n.toLowerCase(); })){ er.textContent = 'That name is taken by a built-in view.'; er.hidden = false; return; }
          var a = savedViews().filter(function(v){ return v.name.toLowerCase() !== n.toLowerCase(); });
          a.push(Object.assign({ name: n }, viewSnap()));
          closePop();
          if(!storeViews(a)){ snack('Couldn’t save the view on this device.', { kind: 'error' }); return; }
          render(); snack('View saved');
        };
        p.querySelector('[data-bd-save]').onclick = save;
        p.querySelector('[data-bd-cancel]').onclick = function(){ closePop(true); };
        inp.addEventListener('keydown', function(e){ if(e.key === 'Enter'){ e.preventDefault(); save(); } });
        setTimeout(function(){ inp.focus(); }, 0);
      });
  }
  function dropView(i){
    var a = savedViews(), v = a[i]; if(!v) return;
    a.splice(i, 1); storeViews(a); render();
    snack('Removed “' + v.name + '”', { action: 'Undo', onAction: function(){ var b = savedViews(); b.splice(Math.min(i, b.length), 0, v); storeViews(b); render(); } });
  }
  var SEARCH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>';
  function toolsHtml(){
    if(!state.current || state.filter === 'sent') return '';
    var chip = function(attr, label, on, extra){ return '<button type="button" class="bd-vchip" ' + attr + ' aria-pressed="' + on + '">' + esc(label) + '</button>' + (extra || ''); };
    var saved = savedViews().map(function(v, i){
      var on = sameView(v);
      return '<span class="bd-vsaved' + (on ? ' on' : '') + '">' + chip('data-bd-vsaved="' + i + '"', v.name, on) +
        (on ? '<button type="button" class="bd-vx" data-bd-vdel="' + i + '" aria-label="Remove view ' + esc(v.name) + '">' + icon('x', 14) + '</button>' : '') + '</span>';
    }).join('');
    return '<div class="bd-tools"><label class="bd-search">' + SEARCH_SVG + '<span class="m-sr">Search this board</span>' +
        '<input type="search" id="bd-search" value="' + esc(search) + '" placeholder="Search this board" autocomplete="off" enterkeyhint="search" maxlength="80">' +
        (search ? '<button type="button" class="bd-search-x" data-bd-search-x aria-label="Clear the search">' + icon('x', 16) + '</button>' : (heroOn() ? '' : '<kbd class="bd-kbd" aria-hidden="true">/</kbd>')) + '</label>' +
      '<div class="bd-views" role="group" aria-label="Views">' + VIEWS.map(function(v){ return chip('data-bd-bview="' + v[0] + '" title="' + esc(v[2]) + '"', v[1], bview === v[0]); }).join('') + saved +
        '<button type="button" class="bd-vchip bd-vsave" data-bd-vsave>Save view</button></div></div>';
  }
  var searchTimer = null;
  function onSearch(v){ search = String(v || '').slice(0, 80); clearTimeout(searchTimer); searchTimer = setTimeout(function(){ adding = null; render(); }, 140); }
  function resetView(){ search = ''; bview = 'all'; quick = defQuick(); colf = {}; if(state.filter === 'inbox') state.filter = 'all'; adding = null; render(); }

  // ---------- quick add: "Order rubbers fri !urgent @maria" ----------
  // Day words (today, tomorrow, mon..sun), !urgent / !high and @name fill the due date, priority and person; a preview
  // line of chips shows what will be set. Tokens the board can't use (no due column, no such person) stay in the name.
  var WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var DAY_RE = /(^|\s)(today|tomorrow|tmrw|mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)(?=[\s.,;!]|$)/i;
  var PRI_RE = /(^|\s)!(urgent|high)(?=[\s.,;]|$)/i, WHO_RE = /(^|\s)@([A-Za-z][\w'-]{0,30})(?=[\s.,;]|$)/;
  function dayFor(w){
    w = w.toLowerCase(); var d = new Date();
    if(w === 'today') return localYmd(d);
    if(/^(tomorrow|tmrw)$/.test(w)){ d.setDate(d.getDate() + 1); return localYmd(d); }
    var i = WEEK.indexOf(w.slice(0, 3)); if(i < 0) return '';
    d.setDate(d.getDate() + (((i - d.getDay()) + 7) % 7 || 7));
    return localYmd(d);
  }
  function dayText(y){ var t = todayYmd(); if(y === t) return 'Today'; var n = Math.round((dateOf(y) - dateOf(t)) / 864e5); return n === 1 ? 'Tomorrow' : dateOf(y).toLocaleDateString('en-US', { weekday: 'short' }); }
  function whoFor(n){
    n = n.toLowerCase(); var list = managers();
    if(n === 'me') return staffBy(me()) || null;
    var exact = list.filter(function(s){ return firstName(s.display_name).toLowerCase() === n; });
    if(exact.length) return exact[0];
    var pre = n.length >= 2 ? list.filter(function(s){ return String(s.display_name || '').toLowerCase().split(/\s+/).some(function(w){ return w.indexOf(n) === 0; }); }) : [];
    return pre.length === 1 ? pre[0] : null;
  }
  function parseQuick(raw){
    var s = ' ' + String(raw || '') + ' ', out = { vals: {}, due: '', pri: null, urgent: false, who: null };
    var du = builtin(state.columns, 'due'), pr = builtin(state.columns, 'priority'), pc = personCol();
    if(du){ var m = DAY_RE.exec(s); if(m){ var y = dayFor(m[2]); if(y){ out.due = y; out.vals[du.id] = y; s = s.slice(0, m.index) + m[1] + s.slice(m.index + m[0].length); } } }
    if(pr){
      var mp = PRI_RE.exec(s);
      if(mp){
        var urg = mp[2].toLowerCase() === 'urgent', ls = labelsOf(pr);
        var l = ls.filter(function(x){ return x && (urg ? /urgent|critical/i : /high/i).test(x.name || ''); })[0];
        if(l){ out.pri = l; out.urgent = urg; out.vals[pr.id] = l.id; s = s.slice(0, mp.index) + mp[1] + s.slice(mp.index + mp[0].length); }
      }
    }
    if(pc){
      var mw = WHO_RE.exec(s);
      if(mw){ var w = whoFor(mw[2]); if(w){ out.who = w; out.vals[pc.id] = w.user_id; s = s.slice(0, mw.index) + mw[1] + s.slice(mw.index + mw[0].length); } }
    }
    out.title = s.replace(/\s+/g, ' ').trim();
    return out;
  }
  function previewHtml(p){
    var c = [];
    if(p.due) c.push('<span class="bd-pv is-due">Due ' + esc(dayText(p.due)) + '</span>');
    if(p.pri) c.push('<span class="bd-pv ' + (p.urgent ? 'is-urgent' : 'is-high') + '">' + esc(p.pri.name || '') + '</span>');
    if(p.who) c.push('<span class="bd-pv">For ' + esc(firstName(p.who.display_name)) + '</span>');
    return c.join('');
  }
  // Where the quick add puts things: the section showing on a narrow screen, else your first section that isn't Done
  // (From others when it isn't your board).
  function qaGroup(){
    var cur = state.current; if(!cur) return null;
    var pc = phoneCol[cur.id] && groupById(phoneCol[cur.id]);
    if(pc && canAddTo(pc) && !isDoneGroup(pc) && viewOf() === 'cards' && sheet()) return pc;
    return sortedGroups().filter(function(g){ return canAddTo(g) && (isOwner() ? g.kind !== 'inbox' && !isDoneGroup(g) : true); })[0] ||
      sortedGroups().filter(canAddTo)[0] || null;
  }
  function qaHtml(){
    if(!heroOn() || !state.current || state.filter === 'sent' || !qaGroup()) return '';
    var p = parseQuick(qaText), has = !!qaText.trim();
    return '<div class="bd-qa"><label class="bd-qa-row"><span class="bd-qa-plus" aria-hidden="true">' + SVG.plus + '</span><span class="m-sr">Add an item</span>' +
      '<input type="text" id="bd-qa-input" class="bd-qa-input" value="' + esc(qaText) + '" maxlength="' + TITLE_MAX + '" placeholder="Add an item" autocomplete="off" enterkeyhint="done" aria-describedby="bd-qa-hint"></label>' +
      '<div class="bd-qa-pv"' + (has ? '' : ' hidden') + '><div class="bd-qa-title">' + (p.title ? esc(p.title) : '<span class="bd-muted">Add a name</span>') + '</div>' +
        '<div class="bd-qa-chips"><span class="bd-qa-cs" aria-live="polite">' + previewHtml(p) + '</span><span class="bd-bar-sp"></span><button type="button" class="btn-primary bd-qa-add" data-bd-qa-add>Add</button></div></div>' +
      '<p class="bd-qa-hint" id="bd-qa-hint"' + (has ? ' hidden' : '') + '>Add a day, !urgent or @name and it fills those in.</p></div>';
  }
  // Typing updates the preview in place (no re-render, so the keyboard stays up).
  function paintQa(inp){
    qaText = inp.value;
    var box = inp.closest('.bd-qa'); if(!box) return;
    var p = parseQuick(qaText), has = !!qaText.trim(), pv = box.querySelector('.bd-qa-pv');
    pv.hidden = !has; box.querySelector('.bd-qa-hint').hidden = has;
    pv.querySelector('.bd-qa-title').innerHTML = p.title ? esc(p.title) : '<span class="bd-muted">Add a name</span>';
    pv.querySelector('.bd-qa-cs').innerHTML = previewHtml(p);
  }
  function paintAddPv(inp){
    var pv = inp.parentNode.querySelector('.bd-add-pv'); if(!pv) return;
    var p = parseQuick(inp.value); pv.innerHTML = previewHtml(p); pv.hidden = !pv.innerHTML;
  }
  async function quickAdd(){
    var g = qaGroup(), p = parseQuick(qaText);
    if(!g) return;
    if(!p.title){ setErr('Give the item a name.'); return; }
    var id = await createItem(g, p.title, p.vals);
    if(!id) return;
    qaText = ''; render();
    var inp = $('bd-qa-input'); if(inp) try{ inp.focus({ preventScroll: true }); }catch(e){}
    var it = itemById(id);
    snack(it && !passQuick(it) ? 'Added to ' + g.name + '. The search or filters hide it.' : 'Added to ' + g.name);
  }

  // ---------- card parts ----------
  function statusOf(it){ var st = builtin(state.columns, 'status'); return st && !st.hidden ? labelOf(st, (it.vals || {})[st.id]) : null; }
  function prioOf(it){
    var pr = builtin(state.columns, 'priority'); if(!pr || pr.hidden) return null;
    var l = labelOf(pr, (it.vals || {})[pr.id]); if(!l || !l.name) return null;
    return { name: l.name, urgent: /urgent|critical/i.test(l.name), high: /high/i.test(l.name) };
  }
  var REPEAT = { day: 'Every day', week: 'Every week', '2weeks': 'Every 2 weeks', month: 'Every month' };
  function hqItem(){ return window.hqBoardsItem || null; }
  function repeatText(it){
    var hi = hqItem(); if(hi && typeof hi.repeatLabel === 'function') try{ var lb = hi.repeatLabel(it); if(typeof lb === 'string') return lb; }catch(e){}
    var r = it && it.repeat; if(!r || typeof r !== 'object' || !REPEAT[r.every]) return '';
    if(r.every === 'week'){ var d = dateOf(dueOf(it)); if(d) return 'Every ' + d.toLocaleDateString('en-US', { weekday: 'long' }); }
    return REPEAT[r.every];
  }
  function checklistOf(it){
    var hi = hqItem(); if(hi && typeof hi.checklistInfo === 'function') try{ var ci = hi.checklistInfo(it); if(ci && ci.total > 0) return { done: Number(ci.done) || 0, total: Number(ci.total) }; if(ci && ci.total === 0) return null; }catch(e){}
    var c = it && Array.isArray(it.checklist) ? it.checklist.filter(function(x){ return x && typeof x === 'object'; }) : [];
    return c.length ? { done: c.filter(function(x){ return !!x.done; }).length, total: c.length } : null;
  }
  // Not done and not changed for 7 days or more: the number of days, else 0.
  function staleDays(it){
    if(!it || isDoneVal(state.columns, it)) return 0;
    var t = Date.parse(it.updated_at || it.created_at || ''); if(!isFinite(t)) return 0;
    var d = Math.floor((Date.now() - t) / 864e5); return d >= 7 ? d : 0;
  }
  // The due chip: Today / Overdue 2d / Thu / Dec 12, or Done today once finished.
  function dueInfo(it, done){
    if(done){ var w = pdoneWhen(it); return { t: w ? 'Done ' + w : 'Done', k: 'done' }; }
    var du = builtin(state.columns, 'due'); if(!du || du.hidden) return null;
    var d = ymd((it.vals || {})[du.id]); if(!d) return null;
    var t = todayYmd(), n = Math.round((dateOf(d) - dateOf(t)) / 864e5);
    if(n < 0) return { t: 'Overdue ' + (-n) + 'd', k: 'late', sr: ', due ' + fmtDay(d) };
    if(n === 0) return { t: 'Today', k: 'today' };
    if(n === 1) return { t: 'Tomorrow', k: 'day' };
    return { t: n < 7 ? dateOf(d).toLocaleDateString('en-US', { weekday: 'short' }) : fmtDay(d), k: 'day', sr: n < 7 ? ', ' + fmtDay(d) : '' };
  }
  // Comments, photos and the newest photo: the loaded comments, topped up by hub_board_counts.
  function countsOf(it){
    var n = 0, ph = 0, last = null;
    commentsOf(it.id).forEach(function(c){
      n++;
      (Array.isArray(c.attachments) ? c.attachments : []).forEach(function(a){ if(a && a.path && !/^(video|application)\//.test(a.type || '')){ ph++; last = a.path; } });
    });
    var r = counts && counts[it.id];
    if(r){ n = Math.max(n, r.comments); ph = Math.max(ph, r.photos); if(!last && r.last_photo) last = r.last_photo; }
    return { comments: n, photos: ph, last: last };
  }
  function coverPath(it){
    var c = it && it.cover;
    if(c === 'none') return '';
    if(typeof c === 'string' && c) return c;
    return countsOf(it).last || '';
  }
  // Signed URLs for card photos (private hub-board-media bucket), one batch per render, cached for most of their hour.
  var coverUrls = {}, coverBusy = false;
  async function fillCovers(r){
    var imgs = [].slice.call((r || document).querySelectorAll('img[data-bd-cover]')); if(!imgs.length || !db()) return;
    var now = Date.now(), put = function(){
      imgs.forEach(function(i){ var c = coverUrls[i.getAttribute('data-bd-cover')]; if(!c) return; if(c.bad){ i.closest('.bd-bci') && i.closest('.bd-bci').classList.add('no-photo'); return; } if(i.getAttribute('src') !== c.url) i.src = c.url; });
    };
    put();
    var need = imgs.map(function(i){ return i.getAttribute('data-bd-cover'); }).filter(function(p, i, a){ var c = coverUrls[p]; return a.indexOf(p) === i && (!c || (!c.bad && c.until < now + 6e5)); });
    if(!need.length || coverBusy) return;
    coverBusy = true;
    var res = await safe(db().storage.from(BUCKET).createSignedUrls(need, 3600));
    coverBusy = false;
    var got = {};
    rows(res).forEach(function(d){ if(d && d.path){ got[d.path] = 1; coverUrls[d.path] = d.signedUrl ? { url: d.signedUrl, until: Date.now() + 36e5 } : { bad: true }; } });
    if(!res.error) need.forEach(function(p){ if(!got[p]) coverUrls[p] = { bad: true }; });
    imgs = [].slice.call(document.querySelectorAll('#boards-root img[data-bd-cover]'));
    put();
  }
  var FACE = ['#0067A6', '#0B7A65', '#9A5B00', '#B8285A', '#4A6172', '#1F6F8B', '#7A4A00', '#00806F'];
  function faceColor(uid){ var h = 0, s = String(uid || ''); for(var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return FACE[h % FACE.length]; }
  function facesHtml(it){
    var ppl = peopleOf(it); if(!ppl.length) return '';
    var names = ppl.map(function(p){ return p.name; }).join(', ');
    return '<span class="bd-faces" title="' + esc(names) + '">' + ppl.slice(0, 3).map(function(p){ return '<span class="bd-face" style="background:' + faceColor(p.uid) + '" aria-hidden="true">' + esc(initials(p.name)) + '</span>'; }).join('') +
      (ppl.length > 3 ? '<span class="bd-face is-more" aria-hidden="true">+' + (ppl.length - 3) + '</span>' : '') + '<span class="m-sr">People: ' + esc(names) + '</span></span>';
  }
  // Status mix: a thin bar of the section's statuses in their colours (no status: grey).
  function mixBar(list, cls){
    var st = builtin(state.columns, 'status'); if(!st || st.hidden || !list.length) return '';
    var m = {};
    list.forEach(function(it){ var l = labelOf(st, (it.vals || {})[st.id]), k = l ? l.id : ''; m[k] = (m[k] || 0) + 1; });
    var segs = labelsOf(st).filter(function(l){ return l && m[l.id]; }).map(function(l){ return { c: phoneDot(l.color), n: m[l.id], name: l.name || '' }; });
    if(m['']) segs.push({ c: 'var(--m-border-strong)', n: m[''], name: 'No status' });
    return '<span class="bd-mix' + (cls ? ' ' + cls : '') + '" role="img" aria-label="Status mix: ' + esc(segs.map(function(s){ return s.n + ' ' + s.name; }).join(', ')) + '">' +
      segs.map(function(s){ return '<i style="flex:' + s.n + ';background:' + s.c + '"></i>'; }).join('') + '</span>';
  }
  var EMPTY_ART = '<svg class="bd-empty-art" viewBox="0 0 72 56" aria-hidden="true"><rect x="10" y="8" width="52" height="40" rx="8"/><path d="M22 22h28M22 30h18"/><circle class="o" cx="52" cy="40" r="9"/><path class="k" d="M48 40l3 3 5-6"/></svg>';
  function emptyHtml(g, hid){
    var t, s, act = '';
    if(hid){ t = 'Nothing waiting here'; s = 'Clear the search or pick another view.'; act = '<button type="button" class="bd-empty-btn" data-bd-reset>Show everything</button>'; }
    else if(g.kind === 'inbox'){ t = 'Nothing waiting on you'; s = isOwner() ? 'Items others send you land here.' : 'Items you send land here.'; }
    else if(g.kind === 'none'){ t = 'Nothing here'; s = 'Items whose section was deleted show here.'; }
    else if(isDoneGroup(g)){ t = 'Nothing finished yet'; s = 'Tick an item and it lands here.'; }
    else { t = 'Nothing waiting here'; s = canAddTo(g) ? 'Add an item below.' : 'New items show up here.'; }
    return '<div class="bd-kempty-st">' + EMPTY_ART + '<div class="bd-kempty-t">' + esc(t) + '</div><div class="bd-kempty-s">' + esc(s) + '</div>' + act + '</div>';
  }
  var ICO = {
    rep: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/></svg>',
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    photo: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg>',
    flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4"/><path class="f" d="M5 4h11l-2 4 2 4H5"/></svg>',
    done: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>'
  };
  // The card (Card.dc.html): photo strip, tick, two-line title (urgent flag), a meta line (due chip, status dot, repeat),
  // checklist progress, an "Untouched 9d" chip, then faces and comment / photo counts. Swipe layers sit under it.
  function bcardHtml(it, wrap){
    var done = isDoneVal(state.columns, it), dn = dueInfo(it, done), sl = statusOf(it), pr = prioOf(it), rp = repeatText(it);
    var ck = checklistOf(it), stale = staleDays(it), cn = countsOf(it), cover = coverPath(it), tk = tickHtml(it, done), sb = selBox(it);
    var flag = pr && !done && (pr.urgent || pr.high) ? '<span class="bd-bc-flag' + (pr.urgent ? '' : ' is-high') + '" title="' + esc(pr.name) + '">' + ICO.flag + '<span class="m-sr">Priority ' + esc(pr.name) + '</span></span>' : '';
    var meta = '';
    if(dn) meta += '<span class="bd-due is-' + dn.k + '">' + esc(dn.t) + (dn.sr ? '<span class="m-sr">' + esc(dn.sr) + '</span>' : '') + '</span>';
    if(sl && sl.name && !(done && dn)) meta += '<span class="bd-bc-st"><i style="background:' + phoneDot(sl.color) + '" aria-hidden="true"></i>' + esc(sl.name) + '</span>';
    if(rp) meta += '<span class="bd-bc-rep">' + ICO.rep + esc(rp) + '</span>';
    meta += fromChip(it);
    var faces = facesHtml(it), hasFoot = !!(faces || cn.comments || cn.photos);
    var foot = faces + '<span class="bd-bar-sp"></span>' +
      (cn.comments ? '<span class="bd-bc-n">' + ICO.chat + cn.comments + '<span class="m-sr">' + (cn.comments === 1 ? ' comment' : ' comments') + '</span></span>' : '') +
      (cn.photos ? '<span class="bd-bc-n">' + ICO.photo + cn.photos + '<span class="m-sr">' + (cn.photos === 1 ? ' photo' : ' photos') + '</span></span>' : '');
    var cls = wrap + ' bd-bci' + (done ? ' is-done' : '') + (stale ? ' is-stale' : '') + (cover ? ' has-photo' : '') + (tk ? ' has-bt' : '') + (sb ? ' has-sel' : '') + (canMove() ? ' has-dd' : '') +
      (sel[it.id] ? ' is-sel' : '') + (landId === it.id ? ' is-land' : '') + (holding[it.id] ? ' is-hold' : '');
    return '<div class="' + cls + '" data-bd-sw="' + esc(it.id) + '"' + (wrap === 'bd-kitem' ? ' role="listitem"' : '') + '>' +
      '<div class="bd-bc-under" aria-hidden="true"><span class="bd-bc-ul">' + ICO.done + 'Done</span><span class="bd-bc-ur">Tomorrow' + ICO.cal + '</span></div>' +
      '<div class="bd-bc-face">' + (canMove() ? gripHtml(it, 'bd-cdrag') : '') + tk + sb +
      '<button type="button" class="bd-bc' + (done ? ' is-done' : '') + '" data-bd-card="' + esc(it.id) + '">' +
        (cover ? '<span class="bd-bc-photo"><img alt="" data-bd-cover="' + esc(cover) + '" decoding="async"></span>' : '') +
        '<span class="bd-bc-body"><span class="bd-bc-row"><span class="bd-bc-title">' + esc(it.title) + '</span>' + newTag(it) + flag + '</span>' +
        (meta ? '<span class="bd-bc-meta">' + meta + '</span>' : '') +
        (ck ? '<span class="bd-bc-ck"><b>' + ck.done + ' of ' + ck.total + '</b><span class="bd-bc-bar"><i style="width:' + Math.round(ck.done / ck.total * 100) + '%"></i></span><span class="m-sr"> checklist steps done</span></span>' : '') +
        (it.done_by_name ? '<span class="bd-bc-stale"><span class="bd-doneby">' + esc(doneByTxt(it)) + '</span></span>' : '') +
        (stale ? '<span class="bd-bc-stale"><span class="bd-stale">Untouched ' + stale + 'd</span></span>' : '') +
        (hasFoot ? '<span class="bd-bc-foot">' + foot + '</span>' : '') +
      '</span></button></div></div>';
  }

  // ---------- swipe (touch): right = Done, left = Tomorrow ----------
  // Starts only on a clear sideways move (so the page still scrolls and a long press still drags), not where the columns
  // themselves scroll sideways. Past 90px it acts on release; it never goes past 140px. Undo is in the snackbar.
  var sw = null, swSuppress = false, SW_AT = 90, SW_MAX = 140;
  function swipeActs(it){
    var done = isDoneVal(state.columns, it), du = builtin(state.columns, 'due');
    return { right: !done && !!doneLabel() && canEdit(it), left: !done && !!du && !du.hidden && canEdit(it) };
  }
  function swPaint(s){
    s.face.style.transform = 'translate3d(' + s.dx + 'px,0,0)';
    s.w.setAttribute('data-sw', s.dx > 0 ? 'r' : s.dx < 0 ? 'l' : '');
    s.w.style.setProperty('--swp', Math.min(1, Math.abs(s.dx) / SW_AT).toFixed(2));
  }
  function swClean(s){ s.w.classList.remove('is-swiping'); s.w.removeAttribute('data-sw'); s.w.style.removeProperty('--swp'); s.face.style.transform = ''; s.face.style.transition = ''; }
  // The "Swipe a card right for Done" hint shows until the first real swipe on this device.
  var SWIPED_KEY = 'hq-bd-swiped', swipedMem = false;
  function swipedOnce(){ if(swipedMem) return true; try{ swipedMem = localStorage.getItem(SWIPED_KEY) === '1'; }catch(e){} return swipedMem; }
  function noteSwiped(){
    if(swipedOnce()) return;
    swipedMem = true; try{ localStorage.setItem(SWIPED_KEY, '1'); }catch(e){}
    var h = document.querySelector('#boards-root .bd-swipe-hint'); if(h && h.parentNode) h.parentNode.removeChild(h);
  }
  function swEnd(){
    var s = sw; sw = null; if(!s || !s.on) return;
    swSuppress = true; setTimeout(function(){ swSuppress = false; }, 400);
    var dir = s.dx >= SW_AT && s.acts.right ? 'right' : s.dx <= -SW_AT && s.acts.left ? 'left' : '';
    if(dir) noteSwiped();
    var after = function(){
      swClean(s);
      if(dir === 'right') tickItem(s.id, s.w.querySelector('[data-bd-tick]') || s.face);
      else if(dir === 'left') snoozeItem(s.id);
      else if(pendingRender) render();
    };
    if(reducedMotion()){ after(); return; }
    if(window.gsap){ window.gsap.fromTo(s.face, { x: s.dx }, { x: 0, duration: dir ? .34 : .26, ease: dir ? 'back.out(1.4)' : 'power2.out', clearProps: 'transform', onUpdate: function(){ var x = Number(window.gsap.getProperty(s.face, 'x')) || 0; s.w.style.setProperty('--swp', Math.min(1, Math.abs(x) / SW_AT).toFixed(2)); }, onComplete: after }); s.face.style.transform = ''; return; }
    s.face.style.transition = 'transform .24s cubic-bezier(.2,.8,.2,1)'; s.face.style.transform = 'translate3d(0,0,0)';
    setTimeout(after, 250);
  }
  async function snoozeItem(id){
    var it = itemById(id), du = builtin(state.columns, 'due');
    if(!it || !du || !canEdit(it)) return;
    var prev = (it.vals || {})[du.id]; if(prev === undefined) prev = null;
    var t = new Date(); t.setDate(t.getDate() + 1);
    var ok = await setField(id, du.id, localYmd(t));
    if(ok) snack('Due tomorrow', { action: 'Undo', onAction: function(){ setField(id, du.id, prev); } });
  }
  function wireSwipe(r){
    r.addEventListener('touchstart', function(e){
      sw = null;
      if(e.touches.length !== 1) return;
      var w = e.target.closest && e.target.closest('.bd-bci'); if(!w || !r.contains(w) || e.target.closest('.bd-sel, [data-bd-drag]')) return;
      if(editing || (pop && !pop.hidden) || (menu && !menu.hidden)) return;
      var it = itemById(w.getAttribute('data-bd-sw')); if(!it) return;
      var acts = swipeActs(it); if(!acts.right && !acts.left) return;
      var kb = w.closest('.bd-kanban'), t = e.touches[0];
      sw = { id: it.id, w: w, face: w.querySelector('.bd-bc-face'), sx: t.clientX, sy: t.clientY, dx: 0, on: false, dead: false, acts: acts,
        ok: !(kb && !kb.classList.contains('is-one') && kb.scrollWidth > kb.clientWidth + 2) };
    }, { passive: true });
    document.addEventListener('touchmove', function(e){
      var s = sw; if(!s || s.dead) return;
      if(dd && dd.started){ if(s.on){ swClean(s); } sw = null; return; }
      var t = e.touches[0], dx = t.clientX - s.sx, dy = t.clientY - s.sy;
      if(!s.on){
        if(Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)){ s.dead = true; return; }
        if(Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
        if(!s.ok){ s.dead = true; return; }
        s.on = true; s.x0 = dx > 0 ? 12 : -12;
        s.w.classList.add('is-swiping');
      }
      if(e.cancelable) e.preventDefault();
      var x = dx - s.x0;
      // A side with no action (no due column, or you can't mark it done) only gives a little.
      if((x > 0 && !s.acts.right) || (x < 0 && !s.acts.left)) x = Math.max(-24, Math.min(24, x * .2));
      s.dx = Math.max(-SW_MAX, Math.min(SW_MAX, x));
      swPaint(s);
    }, { passive: false });
    var end = function(){ if(sw && sw.on) swEnd(); else sw = null; };
    document.addEventListener('touchend', end, true);
    document.addEventListener('touchcancel', function(){ if(sw && sw.on){ sw.dx = 0; swEnd(); } else sw = null; }, true);
    r.addEventListener('click', function(e){ if(swSuppress){ e.preventDefault(); e.stopPropagation(); swSuppress = false; } }, true);
  }

  // ---------- selection and bulk actions ----------
  function selIds(){ return Object.keys(sel).filter(function(id){ return !!itemById(id); }); }
  function selBox(it){
    if(!canEdit(it)) return '';
    return '<label class="bd-sel"><input type="checkbox" class="bd-sel-cb" data-bd-sel="' + esc(it.id) + '"' + (sel[it.id] ? ' checked' : '') + ' aria-label="Select ' + esc(it.title) + '"></label>';
  }
  // Selected items stay selected only while they're on screen and editable (a filter or chip that hides one unselects it).
  function pruneSel(){
    var keep = {};
    if(state.current && state.filter !== 'sent') shownGroups().forEach(function(g){ shownItems(g).forEach(function(it){ if(sel[it.id] && canEdit(it)) keep[it.id] = true; }); });
    sel = keep;
  }
  function clearSel(){ sel = {}; paintSel(); }
  function personCol(){ return state.columns.filter(function(c){ return c.type === 'person'; }).sort(function(a, b){ return (a.hidden ? 1 : 0) - (b.hidden ? 1 : 0) || byPos(a, b); })[0] || null; }
  function paintSel(){
    var ids = selIds(), n = ids.length, r = root();
    if(r){
      r.classList.toggle('bd-selecting', n > 0);
      r.querySelectorAll('[data-bd-sel]').forEach(function(cb){
        var on = !!sel[cb.getAttribute('data-bd-sel')]; cb.checked = on;
        var host = cb.closest('tr[data-bd-item], .bd-kitem, .bd-citem'); if(host) host.classList.toggle('is-sel', on);
      });
      var sb = r.querySelector('.bd-selbar');
      if(sb){ sb.hidden = !n; sb.querySelector('.bd-selbar-n').textContent = n + ' selected'; }
    }
    var on = n > 0 && !!state.current && state.filter !== 'sent';
    document.body.classList.toggle('bd-selecting', on);
    var key = on ? [state.current.id, !!personCol(), !!builtin(state.columns, 'status'), !!builtin(state.columns, 'due')].join() : '';
    if(key !== ftbKey){ ftbKey = key; if(typeof window.hhToolbar === 'function') try{ window.hhToolbar(on ? toolbarItems() : null); }catch(e){} }
  }
  function toolbarItems(){
    var a = [];
    if(personCol()) a.push({ label: 'Assign', icon: 'user', run: function(e, b){ bulkPick('person', b); } });
    if(builtin(state.columns, 'status')) a.push({ label: 'Status', icon: 'tag', run: function(e, b){ bulkPick('status', b); } });
    if(builtin(state.columns, 'due')) a.push({ label: 'Due', icon: 'calendar-event', run: function(e, b){ bulkPick('due', b); } });
    a.push({ label: 'Delete', icon: 'trash', danger: true, run: function(){ bulkDelete(); } });
    return a;
  }
  function selectAll(){
    if(!state.current || state.filter === 'sent') return;
    shownGroups().forEach(function(g){ shownItems(g).forEach(function(it){ if(canEdit(it)) sel[it.id] = true; }); });
    paintSel();
  }
  function snack(msg, o){
    if(typeof window.hhSnack === 'function') try{ return window.hhSnack(msg, o); }catch(e){}
    if(window.hhToast) try{ window.hhToast(msg); }catch(e){}
    return null;
  }
  // "I did this": finish an item on someone else's board. The owner is told and can undo it.
  function ownerFirst(){ var o = state.current && state.current.owner, s = (state.staff || []).filter(function(x){ return x.user_id === o; })[0]; var n = s && (s.display_name || s.name) || ''; return n.split(' ')[0] || 'their'; }
  function canDidIt(it){ return !!it && !!state.current && !isOwner() && !it.done_at && !isDoneVal(state.columns, it) && !!builtin(state.columns, 'status'); }
  function canUndoDone(it){ return !!it && !!it.done_by && (isOwner() || it.done_by === me()); }
  function doneByTxt(it){ if(!it || !it.done_by_name) return ''; var t = it.done_at ? new Date(it.done_at) : null; return 'Done by ' + it.done_by_name + (t && !isNaN(t) ? ', ' + t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''); }
  function didIt(it){
    if(!window.hhSheet || !canDidIt(it)) return;
    var who = ownerFirst();
    var body = document.createElement('div'); body.className = 'bd-did';
    body.innerHTML = '<div class="bd-did-item"><strong>' + esc(it.title) + '</strong><span>On ' + esc(who) + '’s board</span></div>' +
      '<label class="m3-field"><span>What did you do? (optional)</span><textarea id="bd-did-note" rows="3" maxlength="1000"></textarea></label>' +
      '<p class="bd-did-hint">' + esc(who) + ' gets a notification and can undo it. Your note goes in the item’s comments.</p>';
    window.hhSheet({ title: 'Mark Done for ' + who, body: body, wide: 480, actions: [
      { label: 'Cancel', kind: 'text', run: function(){} },
      { label: 'Mark done', kind: 'filled', run: async function(){
        var note = body.querySelector('#bd-did-note').value.trim();
        var res = await safe(db().rpc('hub_board_done_for', { p_item: it.id, p_note: note || null }));
        var e = errMsg(res);
        if(e){ snack('Couldn’t mark it done: ' + e, { kind: 'error' }); return false; }
        snack('Marked done on ' + who + '’s board', { action: 'Undo', onAction: function(){ undoDone(it.id); } });
        load(); return true;
      } }
    ] });
  }
  async function undoDone(id){
    var res = await safe(db().rpc('hub_board_done_undo', { p_item: id }));
    var e = errMsg(res);
    if(e){ snack('Couldn’t undo: ' + e, { kind: 'error' }); return; }
    snack('Reopened'); load();
  }
  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : many); }
  // Status / Assign / Due for the selection: a picker over the toolbar button, then hub_board_set per item.
  function bulkPick(kind, anchor){
    var ids = selIds(); if(!ids.length) return;
    var col = kind === 'person' ? personCol() : builtin(state.columns, kind);
    if(!col) return;
    var head = '<p class="bd-pop-h">' + esc(col.title) + ' \u00b7 ' + esc(plural(ids.length, 'item', 'items')) + '</p>';
    var go = function(val){ closePop(); bulkSet(ids, col, val); };
    var wirePicks = function(p){ p.querySelectorAll('[data-bd-pick]').forEach(function(b){ b.onclick = function(){ go(b.getAttribute('data-bd-pick') || null); }; }); };
    if(kind === 'status'){
      openPop(anchor, head + pickList(labelsOf(col).map(function(l){ return { id: l.id, html: '<span class="bd-label" style="background:' + color(l.color) + ';color:' + ink(l.color) + '">' + esc(l.name || '') + '</span>' }; }), null), wirePicks);
    } else if(kind === 'person'){
      openPop(anchor, head + pickList(managers().map(function(s){ return { id: s.user_id, html: '<span class="bd-person"><span class="bd-av" aria-hidden="true">' + esc(initials(s.display_name)) + '</span><span>' + esc(s.display_name) + '</span></span>' }; }), null) +
        '<div class="bd-pick"><button type="button" role="menuitem" class="bd-pick-clear" data-bd-pick="">' + icon('x', 16) + '<span>Unassign</span></button></div>', wirePicks);
    } else {
      openPop(anchor, '<p class="bd-pop-h">' + esc(col.title) + ' \u00b7 ' + esc(plural(ids.length, 'item', 'items')) + '</p><div class="bd-pop-cal"></div>' +
        '<div class="bd-pop-acts"><button type="button" class="btn-secondary" data-bd-today>Today</button><button type="button" class="btn-secondary" data-bd-pick="">Clear</button></div>',
        function(p){
          window.hqDatePick(p.querySelector('.bd-pop-cal'), { onPick: function(x){ go(x); } });
          p.querySelector('[data-bd-today]').onclick = function(){ go(todayYmd()); };
          p.querySelector('[data-bd-pick=""]').onclick = function(){ go(null); };
        });
    }
  }
  // Writes one field on several items through setField (hub_board_set, the same call a single edit makes), then
  // offers Undo, which writes each item's old value back the same way.
  async function bulkSet(ids, col, val){
    var its = ids.map(itemById).filter(function(it){ return it && canEdit(it); });
    var prev = its.map(function(it){ var v = (it.vals || {})[col.id]; return { id: it.id, v: v === undefined ? null : v }; });
    sel = {}; paintSel();
    if(!its.length) return;
    var res = await Promise.all(its.map(function(it){ return setField(it.id, col.id, val); }));
    var ok = prev.filter(function(p, i){ return res[i] !== false; }), bad = its.length - ok.length;
    // Setting a done status moves those items into the Done section too (one at a time, so each lands at its end).
    var dl = col.builtin === 'status' && labelOf(col, val), moved = {};
    if(dl && dl.done) for(var mi = 0; mi < ok.length; mi++){ var bk = await toDone(ok[mi].id); if(bk) moved[ok[mi].id] = bk; }
    if(!ok.length){ snack(bad === 1 ? 'Couldn\u2019t change it.' : 'Couldn\u2019t change those items.', { kind: 'error' }); return; }
    var what;
    if(col.builtin === 'status'){ var l = labelOf(col, val); what = l ? 'set to ' + (l.name || '') : 'status cleared'; }
    else if(col.type === 'person'){ var s = staffBy(val); what = s ? 'assigned to ' + s.display_name : 'unassigned'; }
    else what = val ? 'due ' + fmtDay(val) : 'due date cleared';
    var msg = plural(ok.length, 'item', 'items') + ' ' + what + (bad ? ' (' + bad + ' couldn\u2019t be changed)' : '');
    snack(msg, { action: 'Undo', onAction: function(){ ok.forEach(function(p){ setField(p.id, col.id, p.v); var bk = moved[p.id]; if(bk) moveItem(p.id, bk.g, bk.p); }); } });
  }
  function bulkDelete(){
    var its = selIds().map(itemById).filter(function(it){ return it && canDelete(it); });
    sel = {}; paintSel();
    if(its.length) hideItems(its);
  }

  // ---------- delete with Undo ----------
  // Deleting hides the items at once and shows an Undo snackbar; hub_board_delete_item (a hard delete, comments
  // included) only runs when the snackbar runs out, another delete starts, the board changes, you leave Boards or the
  // page is hidden. Undo just puts the items back, so nothing has to be re-created.
  function hideItems(list){
    commitDeletes();
    var ids = list.map(function(it){ return it.id; });
    var batch = { items: list.slice(), board: state.current && state.current.id, sent: state.sent.filter(function(x){ return ids.indexOf(x.id) >= 0; }) };
    ids.forEach(function(id){ gone[id] = true; delete sel[id]; });
    state.items = state.items.filter(function(x){ return ids.indexOf(x.id) < 0; });
    state.sent = state.sent.filter(function(x){ return ids.indexOf(x.id) < 0; });
    if(panelItem && ids.indexOf(panelItem) >= 0) closePanel(true);
    delQ = batch;
    render(); notify();
    batch.snack = snack(list.length === 1 ? 'Deleted \u201c' + list[0].title + '\u201d' : plural(list.length, 'item', 'items') + ' deleted', { action: 'Undo', ms: UNDO_MS, onAction: function(){ undoDelete(batch); } });
    batch.timer = setTimeout(function(){ if(delQ === batch) commitDeletes(); }, UNDO_MS);
  }
  function putBack(batch, list){
    var ids = list.map(function(it){ return it.id; });
    ids.forEach(function(id){ delete gone[id]; });
    if(state.current && state.current.id === batch.board) list.forEach(function(it){ if(!itemById(it.id)) state.items.push(it); });
    batch.sent.forEach(function(it){ if(ids.indexOf(it.id) >= 0 && !state.sent.some(function(x){ return x.id === it.id; })) state.sent.push(it); });
    render(); notify();
  }
  function undoDelete(batch){
    if(delQ !== batch) return;
    clearTimeout(batch.timer); delQ = null;
    putBack(batch, batch.items);
  }
  async function commitDeletes(){
    var b = delQ; if(!b) return;
    delQ = null; clearTimeout(b.timer);
    if(b.snack && b.snack.dismiss) try{ b.snack.dismiss(true); }catch(e){}
    if(!db()) return;
    var failed = [], why = '';
    await Promise.all(b.items.map(function(it){
      return safe(db().rpc('hub_board_delete_item', { p_item: it.id })).then(function(res){ var e = errMsg(res); if(e){ failed.push(it); why = e; } });
    }));
    var ok = b.items.filter(function(it){ return failed.indexOf(it) < 0; }).map(function(it){ return it.id; });
    if(ok.length) state.comments = state.comments.filter(function(c){ return ok.indexOf(c.item_id) < 0; });
    if(failed.length){
      putBack(b, failed);
      snack('Couldn\u2019t delete ' + (failed.length === 1 ? '\u201c' + failed[0].title + '\u201d' : plural(failed.length, 'item', 'items')) + ': ' + why, { kind: 'error' });
    }
  }
  window.addEventListener('pagehide', function(){ commitDeletes(); });
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'hidden') commitDeletes(); });

  function canSettings(){ return isOwner() && !!(window.hqBoardsAdmin && typeof window.hqBoardsAdmin.open === 'function'); }
  function moreItems(){ var a = []; if(otherManagers().length) a.push('addto'); if(canSettings()) a.push('settings'); return a; }
  // "+ New": same as the menu's New item, on the board that is showing.
  function newHere(){ var g = sortedGroups().filter(function(x){ return isOwner() ? x.kind !== 'inbox' : x.kind === 'inbox'; })[0]; if(g) addItem(g.id); }
  function shownGroups(){
    var gs = sortedGroups();
    if(state.filter === 'inbox') return gs.filter(function(g){ return g.kind === 'inbox'; });
    return hasOrphans() ? gs.concat([noneGroup]) : gs;
  }
  function isCollapsed(g){ return Object.prototype.hasOwnProperty.call(collapsed, g.id) ? collapsed[g.id] : !!g.collapsed_default; }
  function groupHead(g, list){
    var c = isCollapsed(g), n = list.length;
    return '<div class="bd-group-head">' +
      '<button type="button" class="bd-collapse" data-bd-collapse="' + esc(g.id) + '" aria-expanded="' + !c + '">' +
        '<span class="bd-chev" aria-hidden="true">' + icon('chevron-right', 18) + '</span>' +
        '<span class="bd-gdot" style="background:' + phoneDot(g.color) + '" aria-hidden="true"></span>' +
        '<span class="bd-group-name">' + esc(g.name) + '</span>' +
        '<span class="bd-group-n">' + n + '<span class="m-sr">' + (n === 1 ? ' item' : ' items') + '</span></span></button>' +
      mixBar(list, 'bd-mix-head') +
      (g.kind === 'none' ? '<span class="bd-group-hint">Their section was deleted' + (canMove() ? '. Use ⋯ › Move to… to file them.' : '.') + '</span>' : '') +
      (g.kind === 'inbox' ? '<span class="bd-group-hint">Items other managers send ' + (isOwner() ? 'you' : esc(firstName(state.current && state.current.owner_name) || 'them')) + '</span>' : '') +
    '</div>';
  }
  // Column widths are kept tight so a laptop (1440 wide, sidebar open) shows every column, Checklist and Updated
  // included, without scrolling sideways; the Item column takes what is left (at least TITLE_COL_MIN).
  var COLW = { label: 124, dropdown: 170, person: 136, date: 96, daterange: 180, number: 90, checkbox: 90, link: 170, text: 170, longtext: 230 };
  var TITLE_COL_MIN = 300;
  // Two read-only columns after the board's own: Checklist (when any item has steps) and Updated.
  function extraCols(){ var a = []; if(state.items.some(function(it){ return !!checklistOf(it); })) a.push(['ck', 'Checklist', 108]); a.push(['up', 'Updated', 104]); return a; }
  function agoText(iso){
    var t = Date.parse(iso || ''); if(!isFinite(t)) return '';
    var m = Math.floor((Date.now() - t) / 6e4);
    if(m < 1) return 'Just now'; if(m < 60) return m + 'm ago'; if(m < 60 * 24) return Math.floor(m / 60) + 'h ago';
    var d = new Date(t), y = localYmd(d), n = Math.round((dateOf(todayYmd()) - dateOf(y)) / 864e5);
    return n === 1 ? 'Yesterday' : n < 7 ? d.toLocaleDateString('en-US', { weekday: 'short' }) : fmtDay(y);
  }
  function extraCell(it, k){
    if(k === 'ck'){ var ck = checklistOf(it); return '<td class="bd-td bd-t-x"><div class="bd-cell is-ro">' + (ck ? '<span class="bd-xck"><span>' + ck.done + ' of ' + ck.total + '</span><span class="bd-bc-bar"><i style="width:' + Math.round(ck.done / ck.total * 100) + '%"></i></span></span>' : '') + '</div></td>'; }
    var s = staleDays(it);
    return '<td class="bd-td bd-t-x"><div class="bd-cell is-ro">' + (s ? '<span class="bd-stale">Untouched ' + s + 'd</span>' : '<span class="bd-ago">' + esc(agoText(it.updated_at || it.created_at)) + '</span>') + '</div></td>';
  }
  // The Table's own columns: the notes (Next step) column stays in the item panel. A row repainted on its own uses the
  // same list, so it never gains a cell the header and colgroup don't have.
  function tableCols(){ return visibleCols().filter(function(c){ return c.builtin !== 'notes'; }); }
  function tableHtml(){
    // The notes (Next step) column stays in the item panel, not the table, so the table fits without scrolling sideways.
    var cols = tableCols(), ex = extraCols();
    var fixedW = cols.reduce(function(t, c){ return t + (COLW[c.type] || 160); }, 0) + ex.reduce(function(t, x){ return t + x[2]; }, 0);
    var colgroup = '<colgroup><col class="bd-col-title">' + cols.map(function(c){ return '<col style="width:' + (COLW[c.type] || 160) + 'px">'; }).join('') + ex.map(function(x){ return '<col style="width:' + x[2] + 'px">'; }).join('') + '</colgroup>';
    var thead = '<thead><tr><th scope="col" class="bd-th-title">Item</th>' + cols.map(function(c){
      var fc = filterCols().indexOf(c) >= 0 && state.filter !== 'sent', on = fc && !!(colf[c.id] && colf[c.id].length), lbl = esc(c.title);
      // A filterable column's header opens that column's filter, so it can be reached from anywhere down the board.
      if(fc) lbl = '<button type="button" class="bd-thf' + (on ? ' is-on' : '') + '" data-bd-thf="' + esc(c.id) + '" aria-haspopup="menu" aria-expanded="false" aria-label="Filter by ' + esc(c.title) + (on ? ', ' + esc(colSummary(c)) : '') + '"><span>' + esc(c.title) + '</span>' + icon('filter', 14) + '</button>';
      return '<th scope="col" data-bd-col="' + esc(c.id) + '" class="bd-th bd-t-' + esc(c.type) + (fc ? ' has-f' : '') + '">' + lbl + '</th>'; }).join('') +
      ex.map(function(x){ return '<th scope="col" class="bd-th bd-t-x">' + x[1] + '</th>'; }).join('') + '</tr></thead>';
    var blank = function(){ return cols.concat(ex).map(function(){ return '<td></td>'; }).join(''); };
    return '<div class="bd-board">' + shownGroups().map(function(g){
      var its = shownItems(g), c = isCollapsed(g), hid = its.length < liveIn(g).length;
      var body = '';
      if(!c){
        body = '<div class="bd-scroll"><table class="bd-table" data-bd-table="' + esc(g.id) + '" style="min-width:' + (fixedW + TITLE_COL_MIN) + 'px">' + colgroup + thead + '<tbody>' +
          (its.length ? its.map(function(it){ return rowHtml(it, cols); }).join('') : '<tr class="bd-empty-row" data-bd-drop-end="' + esc(g.id) + '"><td class="bd-td-title">' + (hid ? noneMatch() : '<span class="bd-muted">' + (g.kind === 'inbox' ? 'Nothing waiting on you. Items others send land here.' : 'Nothing waiting here.') + '</span>') + '</td>' + blank() + '</tr>') +
          '</tbody>' + (canAddTo(g) ? '<tfoot><tr data-bd-drop-end="' + esc(g.id) + '"><td class="bd-td-title bd-add-cell">' + addHtml(g) + '</td>' + blank() + '</tr></tfoot>' : '') + '</table></div>';
      }
      return '<section class="bd-group m-card' + (c ? ' is-collapsed' : '') + '" data-bd-group="' + esc(g.id) + '" ' + groupStyle(g) + '>' + groupHead(g, its) + body + (c ? '' : archNote(g)) + '</section>';
    }).join('') + '</div>';
  }
  function addHtml(g){
    if(adding && adding.group === g.id){
      return '<div class="bd-add-form"><label class="m-sr" for="bd-add-' + esc(g.id) + '">New item in ' + esc(g.name) + '</label><input type="text" id="bd-add-' + esc(g.id) + '" class="bd-add-input" maxlength="' + TITLE_MAX + '" placeholder="Name, then Enter. Add a day, !urgent or @name" autocomplete="off" enterkeyhint="done"><div class="bd-add-pv" aria-live="polite" hidden></div></div>';
    }
    return '<button type="button" class="bd-add-btn" data-bd-add="' + esc(g.id) + '">' + icon('plus', 18) + '<span>Add item</span></button>';
  }
  function fromChip(it){
    if(!sentBySomeoneElse(it)) return '';
    var who = it.created_by === me() ? 'you' : firstName(it.created_by_name);
    return '<span class="bd-from" title="Sent by ' + esc(it.created_by === me() ? 'you' : (it.created_by_name || '')) + '">' + esc(who ? 'from ' + who : 'sent') + '</span>';
  }
  function countHtml(it){
    var n = countsOf(it).comments;
    return '<button type="button" class="bd-open" data-bd-open aria-label="Open ' + esc(it.title) + (n ? ', ' + n + (n === 1 ? ' comment' : ' comments') : '') + '">' + icon('chat', 18) + (n ? '<span class="bd-open-n">' + n + '</span>' : '') + '</button>';
  }
  function rowHtml(it, cols){
    var ed = canEdit(it), mv = canMove(), done = isDoneVal(state.columns, it), rp = repeatText(it), ph = countsOf(it).photos;
    var title = ed
      ? '<button type="button" class="bd-title-text" data-bd-title-edit title="' + esc(it.title) + '"><span class="bd-tt">' + esc(it.title) + '</span>' + newTag(it) + '</button>'
      : '<button type="button" class="bd-title-text" data-bd-open title="' + esc(it.title) + '"><span class="bd-tt">' + esc(it.title) + '</span>' + newTag(it) + '</button>';
    var tm = (rp ? '<span class="bd-tm" title="' + esc(rp) + '">' + ICO.rep + esc(rp) + '</span>' : '') + (ph ? '<span class="bd-tm">' + ICO.photo + ph + '<span class="m-sr">' + (ph === 1 ? ' photo' : ' photos') + '</span></span>' : '');
    var cls = (done ? ' is-done' : '') + (sel[it.id] ? ' is-sel' : '') + (staleDays(it) ? ' is-stale' : '');
    var h = '<tr data-bd-item="' + esc(it.id) + '"' + (cls ? ' class="' + cls.slice(1) + '"' : '') + '><td class="bd-td-title"><div class="bd-title-wrap">' +
      (selBox(it) || '<span class="bd-sel-sp"></span>') +
      (mv ? gripHtml(it) : '<span class="bd-drag-sp"></span>') +
      (tickHtml(it, done) || '<span class="bd-bt-sp"></span>') +
      '<div class="bd-title-main">' + title + (tm || fromChip(it) ? '<span class="bd-tmeta">' + fromChip(it) + tm + '</span>' : '') + '</div>' + countHtml(it) +
      '<button type="button" class="m-icon-btn bd-menu-btn" data-bd-menu aria-haspopup="menu" aria-label="Actions for ' + esc(it.title) + '">' + icon('menu-dots', 18) + '</button>' +
      '</div></td>';
    cols.forEach(function(c){ h += cellHtml(it, c, ed); });
    extraCols().forEach(function(x){ h += extraCell(it, x[0]); });
    return h + '</tr>';
  }
  function cellHtml(it, c, ed){
    var v = (it.vals || {})[c.id];
    var cls = 'bd-td bd-t-' + esc(c.type);
    if(c.type === 'checkbox'){
      return '<td data-bd-cell="' + esc(c.id) + '" class="' + cls + '"><input type="checkbox" class="bd-check" data-bd-check aria-label="' + esc(c.title) + '"' + (v === true ? ' checked' : '') + (ed ? '' : ' disabled') + '></td>';
    }
    var inner = fmtValue(c, v, it);
    if(ed) return '<td data-bd-cell="' + esc(c.id) + '" class="' + cls + '"><button type="button" class="bd-cell" data-bd-edit aria-label="' + esc(c.title) + ': ' + esc(plain(c, v) || 'empty') + '">' + (inner || '<span class="bd-ph" aria-hidden="true">' + icon('plus', 14) + '</span>') + '</button></td>';
    return '<td data-bd-cell="' + esc(c.id) + '" class="' + cls + '"><div class="bd-cell is-ro">' + inner + '</div></td>';
  }
  function plain(c, v){ var d = document.createElement('div'); d.innerHTML = fmtValue(c, v); return d.textContent.trim(); }
  // List view on phones: each section's heading (dot, name, count, status mix), its cards, then a ghost Add item row.
  function cardsHtml(){
    return '<div class="bd-cards">' + shownGroups().map(function(g){
      var its = shownItems(g), c = isCollapsed(g), hid = its.length < liveIn(g).length;
      var list = c ? '' : '<div class="bd-card-list">' + (its.length ? its.map(function(it){ return bcardHtml(it, 'bd-citem'); }).join('') : emptyHtml(g, hid)) +
        (canAddTo(g) ? '<div class="bd-card-add bd-kadd">' + (adding && adding.group === g.id ? addHtml(g) : '<button type="button" class="bd-kadd-btn" data-bd-add="' + esc(g.id) + '">' + SVG.plus + '<span>Add item</span></button>') + '</div>' : '') + '</div>';
      return '<section class="bd-group bd-cgroup' + (c ? ' is-collapsed' : '') + '" data-bd-group="' + esc(g.id) + '" ' + groupStyle(g) + '>' + groupHead(g, its) + list + (c ? '' : archNote(g)) + '</section>';
    }).join('') + '</div>';
  }
  // ---------- Cards (kanban) view: a column per section, cards you can drag between them ----------
  function viewOf(){
    var b = state.current, v = null;
    try{ v = b ? localStorage.getItem(VIEW_KEY + b.id) : null; }catch(e){}
    if(v === 'table' || v === 'cards') return v;
    return window.matchMedia && window.matchMedia(NARROW_MQ).matches ? 'cards' : 'table';
  }
  function setView(v){
    if(!state.current || (v !== 'table' && v !== 'cards')) return;
    try{ localStorage.setItem(VIEW_KEY + state.current.id, v); }catch(e){}
    adding = null; render();
    var b = document.querySelector('#boards-root [data-bd-view="' + v + '"]'); if(b) try{ b.focus({ preventScroll: true }); }catch(e){}
  }
  var SVG = {
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    tick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4L18 8.5"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
    cols: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16M15 4v16"/></svg>',
    dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>'
  };
  function peopleOf(it){
    var out = [], add = function(uid, name){ if(!uid || out.some(function(p){ return p.uid === uid; })) return; var s = staffBy(uid); out.push({ uid: uid, name: (s && s.display_name) || name || '' }); };
    if(sentBySomeoneElse(it)) add(it.created_by, it.created_by_name);
    visibleCols().filter(function(c){ return c.type === 'person'; }).forEach(function(c){ add((it.vals || {})[c.id]); });
    if(state.current && !out.some(function(p){ return p.uid !== it.created_by || !sentBySomeoneElse(it); })) add(state.current.owner, state.current.owner_name);
    return out.filter(function(p){ return p.name; });
  }
  function pdoneWhen(it){
    var d = it.done_at ? new Date(it.done_at) : null; if(!d || isNaN(d)) return '';
    var k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), t = todayYmd();
    var n = Math.round((dateOf(t) - dateOf(k)) / 864e5);
    return n <= 0 ? 'today' : n === 1 ? 'yesterday' : fmtDay(k);
  }
  // The section a narrow screen shows: the one picked, else From others when something is waiting there, else the first
  // section that isn't Done.
  function narrowCol(gs){
    var cur = state.current, id = cur && phoneCol[cur.id];
    var g = gs.filter(function(x){ return x.id === id; })[0];
    if(g) return g;
    var inb = gs.filter(function(x){ return x.kind === 'inbox'; })[0];
    if(inb && shownItems(inb).length) return inb;
    return gs.filter(function(x){ return x.kind !== 'inbox' && !isDoneGroup(x); })[0] || gs[0] || null;
  }
  function kanbanHtml(){
    var settings = isOwner() && window.hqBoardsAdmin && typeof window.hqBoardsAdmin.open === 'function';
    var gs = shownGroups(), narrow = sheet(), pick = narrow ? narrowCol(gs) : null, top = '';
    if(narrow && pick){
      // Phones and the Duo's cover screen: one section at a time, picked from a segmented control (also a drop target
      // while dragging a card), with that section's status mix under it.
      top = '<div class="bd-kseg" role="group" aria-label="Sections">' + gs.map(function(g){
        var on = g.id === pick.id, n = shownItems(g).length;
        return '<button type="button" class="bd-kseg-b' + (on ? ' on' : '') + '" data-bd-coltab="' + esc(g.id) + '" aria-pressed="' + on + '"><span class="bd-kseg-l">' + esc(g.name) + '</span><span class="bd-kseg-n">' + n + '<span class="m-sr">' + (n === 1 ? ' item' : ' items') + '</span></span></button>';
      }).join('') + '</div>' + mixBar(shownItems(pick), 'bd-mix-seg');
      gs = [pick];
    }
    return top + '<div class="bd-kanban' + (narrow ? ' is-one' : '') + (canMove() ? ' can-drag' : '') + '">' + gs.map(function(g){
      var its = shownItems(g), add = canAddTo(g), hid = its.length < liveIn(g).length;
      var head = '<div class="bd-kcol-head"><span class="bd-gdot" style="background:' + phoneDot(g.color) + '" aria-hidden="true"></span><h2 class="bd-kcol-name" title="' + esc(g.name) + '">' + esc(g.name) + '</h2>' +
        '<span class="bd-kcol-n">' + its.length + '<span class="m-sr">' + (its.length === 1 ? ' item' : ' items') + '</span></span><span class="bd-kcol-acts">' +
        (add ? '<button type="button" class="bd-kib" data-bd-add="' + esc(g.id) + '" aria-label="Add to ' + esc(g.name) + '">' + SVG.plus + '</button>' : '') +
        (settings && g.kind !== 'none' ? '<button type="button" class="bd-kib" data-bd-gsettings="' + esc(g.id) + '" aria-label="Section options for ' + esc(g.name) + '" title="Rename, recolour or reorder sections">' + SVG.dots + '</button>' : '') +
        '</span></div>' + (mixBar(its, 'bd-mix-col') || '<span class="bd-mix bd-mix-col" aria-hidden="true"></span>');
      var list = '<div class="bd-klist" role="list" aria-label="' + esc(g.name) + '" data-bd-klist="' + esc(g.id) + '">' + its.map(function(it){ return bcardHtml(it, 'bd-kitem'); }).join('') + '</div>';
      var empty = its.length ? '' : emptyHtml(g, hid);
      var foot = add ? '<div class="bd-kadd">' + (adding && adding.group === g.id ? addHtml(g) : '<button type="button" class="bd-kadd-btn" data-bd-add="' + esc(g.id) + '">' + SVG.plus + '<span>Add item</span></button>') + '</div>' : '';
      return '<section class="bd-kcol" data-bd-group="' + esc(g.id) + '" ' + groupStyle(g) + '>' + head + list + empty + archNote(g) + foot + '</section>';
    }).join('') + '</div>';
  }
  function openSectionSettings(){
    if(!window.hqBoardsAdmin || typeof window.hqBoardsAdmin.open !== 'function') return;
    window.hqBoardsAdmin.open();
    setTimeout(function(){ var t = document.querySelector('#bda [data-bda-tab="sections"]'); if(t) t.click(); }, 0);
  }

  // ---------- drag and drop: one pointer engine (mouse, touch, pen) for table rows, Cards columns and the phone list ----------
  // A drag starts only from an item's grip ([data-bd-drag]); the rest of the row or card still opens it. Touch on the grip
  // drags at once (the grip has touch-action:none, so the page doesn't scroll). A lifted copy follows the pointer while
  // the item stays in place, faded; a 3px line shows where it will land; the section under the pointer lights up (an
  // empty one shows a dashed Drop Here area). Near an edge of the page, the columns or any inner scroller, one rAF loop
  // scrolls, faster the closer you get, and repaints the line as it goes. Keyboard: Space / Enter on the grip picks the
  // item up, the arrows move it, Space / Enter drops, Escape cancels; moves are announced in #bd-dd-live.
  // Nothing holds on to DOM nodes between frames: rows, cards, lists and sections are found again by item and section id
  // each frame, so a repaint mid-drag can't leave it working on nodes that are gone (it cancels instead). Drops go
  // through moveItem (hub_board_move), like the Move to… menu.
  var dd = null, ddSuppress = false;
  var DD_ITEM = 'tr[data-bd-item], .bd-kitem[data-bd-sw], .bd-citem[data-bd-sw]';
  var DD_GRIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
  function gripHtml(it, cls){
    return '<button type="button" class="bd-drag' + (cls ? ' ' + cls : '') + '" data-bd-drag="' + esc(it.id) + '" aria-label="Move ' + esc(it.title) + '" aria-roledescription="drag handle" aria-describedby="bd-dd-help" title="Drag to move">' + DD_GRIP + '</button>';
  }
  function ddId(n){ return n.getAttribute('data-bd-item') || n.getAttribute('data-bd-sw'); }
  function ddNode(id){ var r = root(); return r ? r.querySelector('tr[data-bd-item="' + id + '"], .bd-kitem[data-bd-sw="' + id + '"], .bd-citem[data-bd-sw="' + id + '"]') : null; }
  function ddZone(gid){ var r = root(); return r ? r.querySelector('section[data-bd-group="' + gid + '"]') : null; }
  function ddTab(gid){ var r = root(); return r ? r.querySelector('[data-bd-coltab="' + gid + '"]') : null; }
  function ddList(z){ return z ? z.querySelector('.bd-klist, .bd-card-list, table[data-bd-table] > tbody') : null; }
  function ddNodes(list){ return list ? [].slice.call(list.querySelectorAll(DD_ITEM)) : []; }
  function ddOk(gid){ var g = groupById(gid); return !!g && g.kind !== 'none'; }
  function ddView(){ var r = root(); return !r ? '' : r.querySelector('.bd-kanban') ? 'k' : r.querySelector('.bd-cards') ? 'c' : 't'; }
  // The lifted copy's face: the card, or the part of a table row you can see (its scroller clips it).
  function ddFace(n){
    if(n.tagName !== 'TR'){ var f = n.querySelector('.bd-bc-face') || n; return f.getBoundingClientRect(); }
    var r = n.getBoundingClientRect(), sc = n.closest('.bd-scroll'), s = sc ? sc.getBoundingClientRect() : r;
    var left = Math.max(r.left, s.left), right = Math.min(r.right, s.right);
    return { left: left, top: r.top, width: Math.max(0, right - left), height: r.height, right: right, bottom: r.bottom };
  }
  function ddLiveEl(){
    var l = $('bd-dd-live'); if(l) return l;
    var w = document.createElement('div'); w.className = 'm-sr';
    w.innerHTML = '<span id="bd-dd-help">Press Space or Enter to pick it up. Arrow keys move it, Space or Enter drops it, Escape cancels.</span><span id="bd-dd-live" aria-live="assertive" aria-atomic="true"></span>';
    document.body.appendChild(w);
    return $('bd-dd-live');
  }
  function ddSay(msg){ var l = ddLiveEl(); l.textContent = ''; setTimeout(function(){ l.textContent = msg; }, 30); }
  // The fixed-position bits live inside #boards-root (so its styles reach them); this finds what they are fixed to.
  function ddCb(){ var p = root() && root().querySelector('.bd-dd-probe'); if(!p) return { x: 0, y: 0 }; var r = p.getBoundingClientRect(); return { x: r.left, y: r.top }; }
  function ddEnsure(){
    var r = root(); if(!r) return;
    [['bd-dd-probe', ''], ['bd-dd-line', ''], ['bd-dd-empty', '<span>Drop Here</span>']].forEach(function(x){
      if(r.querySelector('.' + x[0])) return;
      var e = document.createElement('div'); e.className = x[0]; e.setAttribute('aria-hidden', 'true'); e.innerHTML = x[1]; e.hidden = x[0] !== 'bd-dd-probe';
      r.appendChild(e);
    });
  }
  function ddPlace(el, x, y, w, h){
    var cb = ddCb();
    el.style.translate = Math.round(x - cb.x) + 'px ' + Math.round((y - cb.y) * 2) / 2 + 'px';
    if(w != null) el.style.width = Math.round(w) + 'px';
    if(h != null) el.style.height = Math.round(h) + 'px';
  }
  function ddGhost(n){
    var r = ddFace(n), g;
    if(n.tagName === 'TR'){
      var tr = n.cloneNode(true), cells = n.children, i;
      g = document.createElement('div'); g.className = 'bd-dghost is-row';
      g.innerHTML = '<table class="bd-table"><tbody></tbody></table>';
      var tb = g.querySelector('table'); tb.style.width = Math.round(n.getBoundingClientRect().width) + 'px';
      for(i = 0; i < cells.length; i++) if(tr.children[i]) tr.children[i].style.width = Math.round(cells[i].getBoundingClientRect().width) + 'px';
      tr.className = (n.className || '').replace(/\bis-dd-src\b/g, '');
      g.querySelector('tbody').appendChild(tr);
    } else {
      g = n.cloneNode(true);
      g.className = (n.className || '').replace(/\b(bd-kitem|bd-citem|is-dd-src|is-land|is-swiping)\b/g, '') + ' bd-dghost is-card';
      g.querySelectorAll('.bd-bc-under, .bd-sel').forEach(function(x){ x.remove(); });
      var z = n.closest('section[data-bd-group]'); if(z) g.style.setProperty('--bd-gc', z.style.getPropertyValue('--bd-gc'));
    }
    [g].concat([].slice.call(g.querySelectorAll('*'))).forEach(function(x){
      ['id', 'data-bd-item', 'data-bd-sw', 'data-bd-card', 'data-bd-drag', 'data-bd-tick', 'data-bd-sel', 'data-flip-id', 'role'].forEach(function(a){ x.removeAttribute(a); });
      if(x.tabIndex >= 0 && x !== g) x.tabIndex = -1;
    });
    g.setAttribute('aria-hidden', 'true'); g.style.width = Math.round(r.width) + 'px';
    root().appendChild(g);
    return g;
  }

  // ----- where it would land -----
  // Pointer: the section under it (or a section tab on narrow screens), then before the first item whose middle is below.
  function ddHit(x, y){
    var r = root(), el = document.elementFromPoint(x, y);
    if(!r || !el || !r.contains(el)) return null;
    var tab = el.closest('[data-bd-coltab]');
    if(tab){ var tg = tab.getAttribute('data-bd-coltab'); return ddOk(tg) ? { gid: tg, before: null, tab: true } : null; }
    var z = el.closest('section[data-bd-group]'); if(!z) return null;
    var gid = z.getAttribute('data-bd-group'); if(!ddOk(gid)) return null;
    var ns = ddNodes(ddList(z));
    for(var i = 0; i < ns.length; i++){
      var id = ddId(ns[i]); if(id === dd.id) continue;
      var b = ns[i].getBoundingClientRect(); if(y < b.top + b.height / 2) return { gid: gid, before: id };
    }
    return { gid: gid, before: null };
  }
  // Keyboard: a section and an index among its other items.
  function ddKbGroups(){ return shownGroups().filter(function(g){ return ddOk(g.id); }); }
  function ddOthers(gid){ var g = groupById(gid); return g ? shownItems(g).filter(function(i){ return i.id !== dd.id; }) : []; }
  function ddKbTarget(){ var o = ddOthers(dd.kgid); dd.kidx = Math.max(0, Math.min(dd.kidx, o.length)); return { gid: dd.kgid, before: o[dd.kidx] ? o[dd.kidx].id : null }; }

  // ----- painting: the section ring, the line, the Drop Here area -----
  function ddPaint(t){
    var r = root(); if(!r) return;
    var zone = null, line = r.querySelector('.bd-dd-line'), box = r.querySelector('.bd-dd-empty');
    if(t){ zone = t.tab ? ddTab(t.gid) : (ddZone(t.gid) || ddTab(t.gid)); }
    r.querySelectorAll('.is-dd-zone').forEach(function(x){ if(x !== zone) x.classList.remove('is-dd-zone'); });
    if(zone) zone.classList.add('is-dd-zone');
    var ln = null, bx = null, under = null;
    if(t && zone && !t.tab && zone.matches('section')){
      var list = ddList(zone), all = ddNodes(list), others = all.filter(function(n){ return ddId(n) !== dd.id; });
      var lr = list ? list.getBoundingClientRect() : zone.getBoundingClientRect(), table = !!(list && list.tagName === 'TBODY');
      if(table){ var sc = list.closest('.bd-scroll'); if(sc){ var s = sc.getBoundingClientRect(); lr = { left: Math.max(lr.left, s.left), right: Math.min(lr.right, s.right), top: lr.top, bottom: lr.bottom }; } }
      var gap = table ? 0 : 6, inset = table ? 0 : 2;
      if(!list) ln = { x: lr.left + 12, w: lr.right - lr.left - 24, y: lr.bottom - 6 };
      else if(!others.length && !all.length){
        var ph = zone.querySelector('.bd-kempty-st, .bd-empty-row'), pr = ph ? ph.getBoundingClientRect() : lr;
        under = ph;   // the empty-state text steps aside while the Drop Here area sits on it
        if(table) pr = { left: lr.left, right: lr.right, top: pr.top, bottom: pr.bottom };
        var h = Math.max(56, pr.bottom - pr.top);
        bx = { x: pr.left + 4, y: pr.top + 2, w: pr.right - pr.left - 8, h: h - 4 };
        ln = { x: bx.x + 12, w: bx.w - 24, y: bx.y + 10 };
      } else {
        var at = t.before ? all.map(ddId).indexOf(t.before) : -1, y;
        if(at >= 0){ var nb = all[at].getBoundingClientRect(); y = at > 0 ? (all[at - 1].getBoundingClientRect().bottom + nb.top) / 2 : nb.top - gap / 2; }
        else { var last = all[all.length - 1]; y = last ? last.getBoundingClientRect().bottom + gap / 2 : lr.top; }
        ln = { x: lr.left + inset, w: lr.right - lr.left - inset * 2, y: y };
      }
    }
    if(line){ line.hidden = !ln; if(ln) ddPlace(line, ln.x, ln.y, Math.max(12, ln.w)); }
    if(box){ box.hidden = !bx; if(bx) ddPlace(box, bx.x, bx.y, bx.w, bx.h); }
    r.querySelectorAll('.is-dd-under').forEach(function(x){ if(x !== under) x.classList.remove('is-dd-under'); });
    if(under && bx) under.classList.add('is-dd-under');
  }

  // ----- autoscroll: the innermost scroller that can still move, the page last -----
  function ddCanScroll(el, ax){
    var cs = getComputedStyle(el), ov = ax === 'y' ? cs.overflowY : cs.overflowX;
    if(!/(auto|scroll)/.test(ov)) return false;
    return ax === 'y' ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1;
  }
  function ddSpeed(p, a, b){
    var band = Math.max(32, Math.min(96, (b - a) * .18)), t = 0;
    if(p < a + band) t = -Math.min(1, (a + band - p) / band);
    else if(p > b - band) t = Math.min(1, (p - (b - band)) / band);
    return t < 0 ? -26 * t * t : 26 * t * t;
  }
  function ddAuto(dt){
    if(dd.kb || dd.travel < 24) return;
    var k = Math.min(3, dt / 16.7), x = dd.x, y = dd.y, el = document.elementFromPoint(x, y), cands = [], r = root();
    for(var e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) cands.push(e);
    var kb = r && r.querySelector('.bd-kanban');
    if(kb && cands.indexOf(kb) < 0){ var kr = kb.getBoundingClientRect(); if(y >= kr.top && y <= kr.bottom) cands.push(kb); }
    var page = document.scrollingElement || document.documentElement, doneX = false, doneY = false;
    cands.forEach(function(c){
      var b = c.getBoundingClientRect();
      if(!doneY && ddCanScroll(c, 'y')){ var vy = ddSpeed(y, b.top, b.bottom); if(vy && (vy < 0 ? c.scrollTop > 0 : c.scrollTop + c.clientHeight < c.scrollHeight - 1)){ c.scrollTop += vy * k; doneY = true; } }
      // Table sections scroll sideways together; moving a row never needs that, and the grips sit at their left edge.
      if(!doneX && !c.classList.contains('bd-scroll') && ddCanScroll(c, 'x')){ var vx = ddSpeed(x, b.left, b.right); if(vx && (vx < 0 ? c.scrollLeft > 0 : c.scrollLeft + c.clientWidth < c.scrollWidth - 1)){ c.scrollLeft += vx * k; doneX = true; } }
    });
    if(!doneY){ var v = ddSpeed(y, 0, window.innerHeight); if(v && (v < 0 ? page.scrollTop > 0 : page.scrollTop + window.innerHeight < page.scrollHeight - 1)) window.scrollBy(0, v * k); }
  }

  // ----- the loop -----
  function ddFrame(ts){
    if(!dd || !dd.started) return;
    var dt = dd.ts ? ts - dd.ts : 16.7; dd.ts = ts;
    // A repaint swapped the DOM, or the item went away: cancel rather than carry on with what's left.
    var n = ddNode(dd.id);
    if(!itemById(dd.id) || !n || !n.classList.contains('is-dd-src')){ ddCancel(true); return; }
    if(!dd.kb){
      ddAuto(dt);
      var r = root(), g = r && r.querySelector('.bd-dghost');
      // The copy eases from where it was grabbed to hang just below and right of the pointer, so the line stays clear.
      var ease = reducedMotion() ? 1 : Math.min(1, .22 * dt / 16.7);
      dd.ox += (dd.oxT - dd.ox) * ease; dd.oy += (dd.oyT - dd.oy) * ease;
      if(g) ddPlace(g, dd.x - dd.ox, dd.y - dd.oy);
      dd.target = ddHit(dd.x, dd.y);
    } else dd.target = ddKbTarget();
    ddPaint(dd.target);
    dd.raf = requestAnimationFrame(ddFrame);
  }
  function ddStart(){
    var n = ddNode(dd.id), it = itemById(dd.id);
    if(!n || !it){ ddStop(); return; }
    dd.started = true; dd.from = it.group_id;
    ddEnsure(); ddLiveEl();
    n.classList.add('is-dd-src');
    document.body.classList.add('bd-dd-on');
    if(!dd.kb){
      var f = ddFace(n); dd.ox = dd.sx - f.left; dd.oy = dd.sy - f.top; dd.oxT = Math.min(dd.ox, 20); dd.oyT = -10;
      document.body.classList.add('bd-dd-ptr');
      var g = ddGhost(n); ddPlace(g, f.left, f.top);
      if(!reducedMotion()) requestAnimationFrame(function(){ g.classList.add('is-lifted'); });
      if(dd.ptr === 'touch' && navigator.vibrate) try{ navigator.vibrate(10); }catch(e){}
      ddSay('Picked up ' + it.title + '.');
    }
    dd.raf = requestAnimationFrame(ddFrame);
  }
  // Takes the drag down: listeners, the frame loop, the faded item, the ring and line. The lifted copy is handed back
  // (detached) so it can glide to where the item ends up.
  function ddStop(){
    if(!dd) return null;
    var d = dd; dd = null;
    if(d.raf) cancelAnimationFrame(d.raf);
    document.removeEventListener('pointermove', ddMove, true); document.removeEventListener('pointerup', ddUp, true); document.removeEventListener('pointercancel', ddPCancel, true);
    var r = root(), g = r && r.querySelector('.bd-dghost');
    if(r){
      r.querySelectorAll('.is-dd-zone').forEach(function(x){ x.classList.remove('is-dd-zone'); });
      r.querySelectorAll('.is-dd-under').forEach(function(x){ x.classList.remove('is-dd-under'); });
      r.querySelectorAll('.bd-dd-line, .bd-dd-empty').forEach(function(x){ x.hidden = true; });
    }
    if(g) g.parentNode.removeChild(g);
    document.body.classList.remove('bd-dd-on', 'bd-dd-ptr');
    if(d.started && !d.kb){ ddSuppress = true; setTimeout(function(){ ddSuppress = false; }, 80); }
    d.ghost = g;
    return d;
  }
  function ddUnfade(id){ var r = root(); if(r) r.querySelectorAll('.is-dd-src').forEach(function(x){ if(!id || ddId(x) === id) x.classList.remove('is-dd-src'); }); }
  // The copy glides (transform only) onto the item's node, looked up by id every frame, then goes; the node shows again.
  function ddLand(g, id, after){
    var done = function(){ if(g && g.parentNode) g.parentNode.removeChild(g); ddUnfade(id); var n = ddNode(id); if(n) n.classList.remove('is-dd-landing'); if(after) after(); };
    var r = root(), n = ddNode(id);
    if(!g || !r || !n || reducedMotion()){ done(); return; }
    ddEnsure(); r.appendChild(g); n.classList.add('is-dd-landing');
    g.classList.remove('is-lifted'); g.classList.add('is-landing');
    var cb = ddCb(), m = /(-?[\d.]+)px (-?[\d.]+)px/.exec(g.style.translate || '') || [0, 0, 0];
    var x0 = +m[1] + cb.x, y0 = +m[2] + cb.y, t0 = 0, DUR = 200;
    (function step(ts){
      if(!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / DUR), e = 1 - Math.pow(1 - p, 3), nn = ddNode(id);
      if(!nn || !g.isConnected){ done(); return; }
      var f = ddFace(nn); ddPlace(g, x0 + (f.left - x0) * e, y0 + (f.top - y0) * e);
      if(p < 1) requestAnimationFrame(step); else done();
    })(performance.now());
  }
  function ddCancel(quiet){
    var d = ddStop(); if(!d) return;
    if(!d.started){ if(pendingRender) render(); return; }
    var it = itemById(d.id);
    if(!quiet && it) ddSay('Move cancelled. ' + it.title + ' is back where it was.');
    ddLand(d.ghost, d.id, function(){
      if(pendingRender) render();
      if(d.kb){ var h = root() && root().querySelector('[data-bd-drag="' + d.id + '"]'); if(h) try{ h.focus({ preventScroll: true }); }catch(e){} }
    });
  }
  // Table rows glide to their new places (the cards view's glide is js/hq-motion.js, run by render()).
  function ddFlipBefore(){
    if(reducedMotion() || ddView() !== 't') return null;
    var m = {}; root().querySelectorAll('tr[data-bd-item]').forEach(function(tr){ m[tr.getAttribute('data-bd-item')] = tr.getBoundingClientRect().top; }); return m;
  }
  function ddFlipAfter(m, skip){
    if(!m) return;
    var moved = [];
    root().querySelectorAll('tr[data-bd-item]').forEach(function(tr){
      var id = tr.getAttribute('data-bd-item'); if(id === skip || m[id] == null) return;
      var dy = m[id] - tr.getBoundingClientRect().top; if(Math.abs(dy) < 1 || Math.abs(dy) > window.innerHeight) return;
      tr.style.transition = 'none'; tr.style.transform = 'translateY(' + dy + 'px)'; moved.push(tr);
    });
    if(!moved.length) return;
    void document.body.offsetHeight;
    moved.forEach(function(tr){
      tr.style.transition = 'transform .24s cubic-bezier(.2, .8, .2, 1)'; tr.style.transform = '';
      setTimeout(function(){ tr.style.transition = ''; }, 280);
    });
  }
  function ddDrop(){
    var t = dd && dd.started ? (dd.kb ? ddKbTarget() : ddHit(dd.x, dd.y)) : null;
    var id = dd && dd.id, it = id && itemById(id), g = t && groupById(t.gid);
    if(!dd || !dd.started || !t || !it || !g || !canMove()){ ddCancel(); return; }
    var its = itemsIn(g), pos = null, kb = dd.kb;
    if(t.before){
      var target = itemById(t.before);
      if(!target){ ddCancel(); return; }
      if(t.before !== id && its[its.indexOf(target) - 1] !== it) pos = beforePos(target);
    } else if(!(its.length && its[its.length - 1] === it)) pos = endPos(g.id);
    var others = shownItems(g).filter(function(i){ return i.id !== id; }), at = t.before ? others.map(function(i){ return i.id; }).indexOf(t.before) : others.length;
    var where = g.name + ', position ' + (at + 1) + ' of ' + (others.length + 1);
    var flip = pos == null ? null : ddFlipBefore(), prev = { g: it.group_id, p: it.pos }, d = ddStop();
    if(pos == null){ ddSay(it.title + ' dropped. No change.'); ddLand(d.ghost, id, function(){ if(pendingRender) render(); if(kb) ddFocus(id); }); return; }
    moveItem(id, g.id, pos);
    ddFlipAfter(flip, id);
    ddSay(it.title + ' moved to ' + where + '.');
    if(prev.g !== g.id) snack('Moved to ' + g.name, { action: 'Undo', onAction: function(){ if(itemById(id)) moveItem(id, prev.g, prev.p); } });
    ddLand(d.ghost, id, function(){ if(kb) ddFocus(id); });
    if(kb) ddFocus(id);
  }
  function ddFocus(id){ var h = root() && root().querySelector('[data-bd-drag="' + id + '"]'); if(h) try{ h.focus({ preventScroll: true }); }catch(e){} }

  // ----- pointer -----
  function ddMove(e){
    if(!dd || dd.kb || e.pointerId !== dd.pid) return;
    dd.travel = Math.max(dd.travel, Math.abs(e.clientX - dd.sx) + Math.abs(e.clientY - dd.sy));
    dd.x = e.clientX; dd.y = e.clientY;
    if(!dd.started){ if(dd.travel < 4) return; ddStart(); if(!dd) return; }
    if(e.cancelable) e.preventDefault();
  }
  function ddUp(e){ if(!dd || dd.kb || e.pointerId !== dd.pid) return; dd.x = e.clientX; dd.y = e.clientY; if(dd.started) ddDrop(); else ddCancel(); }
  function ddPCancel(e){ if(dd && !dd.kb && e.pointerId === dd.pid) ddCancel(); }
  // ----- keyboard -----
  function ddKbStart(id){
    var it = itemById(id); if(!it || !canMove()) return;
    dd = { id: id, kb: true, started: false, travel: 0 };
    dd.kgid = groupOfItem(it).id;
    if(!ddOk(dd.kgid)) dd.kgid = (ddKbGroups()[0] || {}).id;
    var o = ddOthers(dd.kgid), mine = shownItems(groupOfItem(it)).map(function(i){ return i.id; }).indexOf(id);
    dd.kidx = mine >= 0 && groupOfItem(it).id === dd.kgid ? mine : o.length;
    ddStart(); if(!dd) return;
    var g = groupById(dd.kgid);
    ddSay('Picked up ' + it.title + '. ' + (g ? g.name + ', position ' + (dd.kidx + 1) + ' of ' + (o.length + 1) + '. ' : '') + 'Use the arrow keys to move it, Space or Enter to drop it, Escape to cancel.');
  }
  function ddKbKey(e){
    var k = e.key, gs = ddKbGroups(), gi = gs.map(function(g){ return g.id; }).indexOf(dd.kgid), n = ddOthers(dd.kgid).length, cards = ddView() === 'k';
    if(k === 'ArrowUp'){ if(dd.kidx > 0) dd.kidx--; else if(!cards && gi > 0){ dd.kgid = gs[gi - 1].id; dd.kidx = ddOthers(dd.kgid).length; } }
    else if(k === 'ArrowDown'){ if(dd.kidx < n) dd.kidx++; else if(!cards && gi < gs.length - 1){ dd.kgid = gs[gi + 1].id; dd.kidx = 0; } }
    else if((k === 'ArrowLeft' || k === 'ArrowRight') && cards){ var to = gs[gi + (k === 'ArrowLeft' ? -1 : 1)]; if(to){ dd.kgid = to.id; dd.kidx = Math.min(dd.kidx, ddOthers(to.id).length); } }
    else return false;
    var t = ddKbTarget(), g = groupById(t.gid), m = ddOthers(t.gid).length;
    ddPaint(t);
    var tgt = t.before ? ddNode(t.before) : (ddList(ddZone(t.gid)) || ddZone(t.gid) || ddTab(t.gid));
    if(tgt && tgt.scrollIntoView) try{ tgt.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }catch(x){}
    ddSay(g.name + ', position ' + (dd.kidx + 1) + ' of ' + (m + 1) + '.');
    return true;
  }
  function wireDnd(r){
    r.addEventListener('pointerdown', function(e){
      if(dd || (e.pointerType === 'mouse' && e.button !== 0)) return;
      var h = e.target.closest && e.target.closest('[data-bd-drag]'); if(!h || !r.contains(h)) return;
      var id = h.getAttribute('data-bd-drag'); if(!canMove() || !itemById(id)) return;
      e.preventDefault();
      dd = { id: id, pid: e.pointerId, ptr: e.pointerType || 'mouse', sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, started: false, travel: 0 };
      document.addEventListener('pointermove', ddMove, true); document.addEventListener('pointerup', ddUp, true); document.addEventListener('pointercancel', ddPCancel, true);
    });
    r.addEventListener('keydown', function(e){
      if(dd || (e.key !== ' ' && e.key !== 'Enter') || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      var h = e.target.closest && e.target.closest('[data-bd-drag]'); if(!h) return;
      e.preventDefault(); ddKbStart(h.getAttribute('data-bd-drag'));
    });
    document.addEventListener('keydown', function(e){
      if(!dd) return;
      if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); ddCancel(); return; }
      if(!dd.kb || !dd.started) return;
      if(e.key === ' ' || e.key === 'Enter'){ e.preventDefault(); e.stopPropagation(); if(!e.repeat) ddDrop(); return; }
      if(e.key === 'Tab'){ ddCancel(); return; }
      if(/^Arrow/.test(e.key)){ e.preventDefault(); e.stopPropagation(); ddKbKey(e); }
    }, true);
    // A click or tap anywhere ends a keyboard move; leaving the page ends any drag.
    document.addEventListener('pointerdown', function(e){ if(dd && dd.kb && !(e.target.closest && e.target.closest('[data-bd-drag="' + dd.id + '"]'))) ddCancel(); }, true);
    window.addEventListener('blur', function(){ if(dd && !dd.kb) ddCancel(); });
    document.addEventListener('visibilitychange', function(){ if(document.hidden && dd) ddCancel(); });
    // Once a drag has started the finger moves the item, not the page.
    document.addEventListener('touchmove', function(e){ if(dd && dd.started && e.cancelable) e.preventDefault(); }, { passive: false });
    r.addEventListener('contextmenu', function(e){ if(dd || (e.target.closest && e.target.closest('[data-bd-drag]'))) e.preventDefault(); });
    r.addEventListener('click', function(e){
      if(ddSuppress){ e.preventDefault(); e.stopPropagation(); ddSuppress = false; return; }
      if(e.target.closest && e.target.closest('[data-bd-drag]')){ e.preventDefault(); e.stopPropagation(); }
    }, true);
  }

  function sentHtml(){
    var boards = {}; state.boards.forEach(function(b){ boards[b.id] = b; });
    var colsOf = function(bid){ return state.sentColumns.filter(function(c){ return c.board_id === bid; }); };
    var row = function(it){
      var b = boards[it.board_id] || {}, cols = colsOf(it.board_id), st = builtin(cols, 'status'), du = builtin(cols, 'due');
      var done = isDoneVal(cols, it), v = it.vals || {};
      return '<button type="button" class="bd-sent-row' + (done ? ' is-done' : '') + '" data-bd-sent="' + esc(it.id) + '">' +
        '<span class="bd-sent-tick" aria-hidden="true">' + (done ? icon('check-circle', 20) : '') + '</span>' +
        '<span class="bd-sent-main"><span class="bd-sent-title">' + esc(it.title) + '</span><span class="bd-sent-owner">' + icon('user', 14) + esc(b.owner_name || b.name || 'Someone') + '</span></span>' +
        '<span class="bd-sent-status">' + (st ? fmtValue(st, v[st.id]) : '') + '</span>' +
        '<span class="bd-sent-due">' + (du && v[du.id] ? fmtValue(du, v[du.id], done ? null : { vals: {}, done_at: null }) : '') + '</span></button>';
    };
    var open = state.sent.filter(function(i){ return !isDoneVal(colsOf(i.board_id), i); }), done = state.sent.filter(function(i){ return isDoneVal(colsOf(i.board_id), i); });
    if(!state.sent.length) return '<div class="m-card bd-sent bd-empty"><p class="bd-muted">Nothing sent yet. Items you add to other managers’ boards show here with their status.</p></div>';
    return '<div class="m-card bd-sent"><div class="bd-sent-list">' + (open.length ? open.map(row).join('') : '<p class="bd-muted">Everything you sent is done.</p>') + '</div>' +
      (done.length ? '<details class="bd-sent-done"><summary>Done (' + done.length + ')</summary><div class="bd-sent-list">' + done.map(row).join('') + '</div></details>' : '') + '</div>';
  }

  // The Boards top bar has no page action: "+ New" sits in the board's own toolbar. Drop one left by an older build.
  function topAction(){ var old = $('bd-new-top'); if(old && old.parentNode){ old.parentNode.removeChild(old); if(window.hhPaintCrumb) window.hhPaintCrumb(); } }

  // ---------- writes ----------
  function setErr(msg){
    state.err = msg || '';
    if(reactOn()) emitB();
    var el = $('bd-err'); if(el){ el.hidden = !state.err; el.querySelector('span').textContent = state.err; }
  }
  function panelErr(msg){ var el = $('bd-panel-err'); if(el){ el.textContent = msg || ''; el.hidden = !msg; } }
  function showErr(msg){ setErr(msg); if(panelItem) panelErr(msg); }
  function repaintItem(id){
    if(busy()){ pendingRender = true; return; }
    var it = itemById(id), cols = tableCols();
    var row = document.querySelector('#boards-root tr[data-bd-item="' + id + '"]');
    if(row && it){ var keep = captureView(); var t = document.createElement('tbody'); t.innerHTML = rowHtml(it, cols); row.parentNode.replaceChild(t.firstChild, row); restoreView(keep); }
    else render();
    if(document.querySelector('#boards-root [data-bd-card="' + id + '"]')) render();
    if(panelItem === id) paintPanel();
  }
  // One field of one item: hub_board_set(item, 'title' | column id, value). Shown at once; put back if refused.
  // Resolves true when saved (or nothing changed), false when refused.
  async function setField(id, field, value){
    var it = itemById(id); if(!it) return false;
    if(value === undefined || value === '') value = null;
    var prev = field === 'title' ? it.title : (it.vals || {})[field];
    if(JSON.stringify(prev == null ? null : prev) === JSON.stringify(value)) return true;
    if(field === 'title') it.title = value; else { it.vals = Object.assign({}, it.vals); if(value === null) delete it.vals[field]; else it.vals[field] = value; }
    repaintItem(id);
    // Roll back only if nothing newer touched this field meanwhile (a later write, or a reload); otherwise reload.
    var key = id + '|' + field, seq = writeSeq[key] = (writeSeq[key] || 0) + 1, startGen = dataGen;
    var res = await safe(db().rpc('hub_board_set', { p_item: id, p_field: field, p_value: value }));
    var e = errMsg(res);
    var now = itemById(id);
    if(e && (writeSeq[key] !== seq || dataGen !== startGen)){ showErr('Couldn\u2019t save: ' + e); load(); return false; }
    if(e){
      if(now){ if(field === 'title') now.title = prev; else { now.vals = Object.assign({}, now.vals); if(prev == null) delete now.vals[field]; else now.vals[field] = prev; } }
      showErr('Couldn’t save: ' + e); repaintItem(id);
      return false;
    }
    if(state.err) setErr(''); panelErr(''); notify();
    return true;
  }
  async function moveItem(id, groupId, pos){
    var it = itemById(id); if(!it) return;
    var prev = { g: it.group_id, p: it.pos };
    it.group_id = groupId; it.pos = pos;
    render();
    var res = await safe(db().rpc('hub_board_move', { p_item: id, p_group: groupId, p_pos: pos }));
    var e = errMsg(res);
    if(e){ var n = itemById(id); if(n){ n.group_id = prev.g; n.pos = prev.p; } showErr('Couldn’t move it: ' + e); render(); }
    else { if(state.err) setErr(''); notify(); }
    if(panelItem === id) paintPanel();
  }
  function endPos(gid){ var its = state.items.filter(function(i){ var g = groupOfItem(i); return g && g.id === gid; }); return its.length ? Math.max.apply(null, its.map(function(i){ return Number(i.pos) || 0; })) + 1 : 1; }
  function beforePos(target){
    var g = groupOfItem(target), its = itemsIn(g), i = its.indexOf(target), prev = its[i - 1];
    if(!prev) return (Number(target.pos) || 0) - 1;
    // Positions worn too close together: the item goes to the end of the section instead.
    if(Math.abs((Number(prev.pos) || 0) - (Number(target.pos) || 0)) < 1e-9) return endPos(g.id);
    return ((Number(prev.pos) || 0) + (Number(target.pos) || 0)) / 2;
  }
  function midOrEnd(a, b, g){ return Math.abs(a - b) < 1e-9 ? endPos(g.id) : (a + b) / 2; }
  function stepPos(it, dir){
    var its = itemsIn(groupOfItem(it)), i = its.indexOf(it);
    var g = groupOfItem(it);
    if(dir < 0){ var p = its[i - 1], p2 = its[i - 2]; if(!p) return null; return p2 ? midOrEnd(Number(p2.pos) || 0, Number(p.pos) || 0, g) : (Number(p.pos) || 0) - 1; }
    var n = its[i + 1], n2 = its[i + 2]; if(!n) return null; return n2 ? midOrEnd(Number(n.pos) || 0, Number(n2.pos) || 0, g) : (Number(n.pos) || 0) + 1;
  }
  // Adds an item to a section: opens the "+ Add item" box there, or with a title adds it straight away.
  function addItem(groupId, title){
    var g = groupById(groupId); if(!g || !canAddTo(g)) return Promise.resolve(null);
    if(title != null) return createItem(g, String(title));
    if(state.filter === 'sent') state.filter = 'all';
    if(state.filter === 'inbox' && g.kind !== 'inbox') state.filter = 'all';
    collapsed[g.id] = false;
    adding = { group: g.id, text: '' };
    render();
    var inp = document.querySelector('#boards-root [data-bd-group="' + g.id + '"] .bd-add-input');
    if(inp){ inp.focus(); try{ inp.scrollIntoView({ block: 'nearest' }); }catch(e){} }
    return Promise.resolve(null);
  }
  var creating = false;
  // An item name is one line of up to TITLE_MAX characters: every field that takes a name stops typing at the same
  // limit the error names, and a pasted line break becomes a space instead of the browser gluing the lines together.
  function oneLine(t){ return String(t || '').replace(/\s*[\r\n]+\s*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim(); }
  document.addEventListener('paste', function(e){
    var t = e.target;
    if(!t || !t.matches || !t.matches('#boards-root .bd-add-input, #bd-qa-input, .bd-title-input, #bd-panel-h, #bd-send-title')) return;
    var txt = e.clipboardData && e.clipboardData.getData('text/plain');
    if(!txt || !/[\r\n]/.test(txt) || typeof t.setRangeText !== 'function') return;
    e.preventDefault();
    var put = txt.replace(/\s*[\r\n]+\s*/g, ' ');
    // setRangeText isn't held to maxlength, so a long paste stays whole and Save says it's too long.
    t.setRangeText(put, t.selectionStart, t.selectionEnd, 'end');
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }, true);
  async function createItem(g, title, vals){
    title = String(title || '').trim();
    vals = vals && typeof vals === 'object' ? vals : {};
    if(!title || creating || !state.current) return null;
    title = oneLine(title);
    if(title.length > TITLE_MAX){ setErr('Item names can be up to ' + TITLE_MAX + ' characters. This one has ' + title.length + '.'); return null; }
    creating = true;
    var board = state.current;
    var res = await safe(db().rpc('hub_board_add_item', { p_board: board.id, p_title: title, p_group: isOwner() ? g.id : null, p_vals: vals }));
    creating = false;
    var e = errMsg(res);
    if(e){ setErr('Couldn’t add it: ' + e); return null; }
    if(state.err) setErr('');
    var id = res.data; if(Array.isArray(id)) id = id[0];
    if(id && typeof id === 'string' && !itemById(id) && state.current && state.current.id === board.id){
      var target = isOwner() ? g : (inbox() || g);
      state.items.push({ id: id, board_id: board.id, group_id: target.id, title: title, vals: Object.assign({}, vals), checklist: [], repeat: null, cover: null, pos: endPos(target.id), created_by: me(), created_by_name: myName(), created_at: new Date().toISOString() });
    }
    if(adding) adding.text = '';
    render(); notify();
    load();
    return id || null;
  }

  // ---------- popover editors ----------
  var pop = null, popAnchor = null, popClose = null, popOpenedAt = 0;
  function ensurePop(){
    if(pop) return pop;
    pop = document.createElement('div'); pop.id = 'bd-pop'; pop.className = 'bd-pop'; pop.hidden = true;
    document.body.appendChild(pop);
    document.addEventListener('mousedown', function(e){ if(pop && !pop.hidden && !pop.contains(e.target) && !(popAnchor && popAnchor.contains(e.target))) closePop(); }, true);
    // Scrolling the page (or anything but the table, which has its own rule) keeps the popup on its cell,
    // and closes it once the cell has gone out of sight.
    document.addEventListener('scroll', function(e){
      if(!pop || pop.hidden || !popAnchor) return;
      var t = e.target; if(t && t.nodeType === 1 && (pop.contains(t) || (t.classList && t.classList.contains('bd-scroll')))) return;
      if(!popAnchor.isConnected){ closePop(); return; }
      var r = popAnchor.getBoundingClientRect();
      if(r.bottom < 0 || r.top > window.innerHeight) closePop(); else placeFloat(pop, popAnchor);
    }, true);
    pop.addEventListener('keydown', function(e){
      if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); closePop(true); return; }
      var opts = [].slice.call(pop.querySelectorAll('[data-bd-pick], [data-bd-multi]'));
      var i = opts.indexOf(document.activeElement);
      if((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opts.length && (i >= 0 || !/INPUT|TEXTAREA/.test(document.activeElement.tagName))){
        e.preventDefault(); opts[(i + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length].focus();
      }
    });
    // Only a real width change (rotating, unfolding the Duo) closes the popups: iPhone Safari fires resize whenever its
    // toolbar slides in or out, which used to shut the date calendar the moment it opened or was tapped.
    var lastW = window.innerWidth;
    window.addEventListener('resize', function(){ if(Math.abs(window.innerWidth - lastW) < 2) return; lastW = window.innerWidth; closePop(); closeMenu(); closeTmenu(); });
    return pop;
  }
  // The safe-area insets (on the Duo the right one is the side dock), read once from a hidden probe.
  var insetProbe = null;
  function insets(){
    if(!insetProbe){ insetProbe = document.createElement('div'); insetProbe.setAttribute('aria-hidden', 'true');
      insetProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
      document.body.appendChild(insetProbe); }
    var cs = getComputedStyle(insetProbe);
    return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  }
  // Places a popup under (or above) its anchor, inside the screen and clear of the side dock and notches.
  function placeFloat(el, anchor){
    var r = anchor.getBoundingClientRect(), ins = insets();
    el.style.left = '0px'; el.style.top = '0px'; el.hidden = false;
    var w = el.offsetWidth, h = el.offsetHeight, x0 = ins.l + 8, x1 = window.innerWidth - ins.r - 8, y0 = ins.t + 8, y1 = window.innerHeight - ins.b - 8;
    var left = Math.min(Math.max(x0, r.left), Math.max(x0, x1 - w)), top = r.bottom + 6;
    if(top + h > y1 && r.top - h - 6 > y0) top = r.top - h - 6;
    el.style.left = left + 'px'; el.style.top = Math.max(y0, Math.min(top, y1 - h)) + 'px';
  }
  function openPop(anchor, html, setup, onClose){
    ensurePop(); closeMenu(); closeTmenu();
    if(!pop.hidden) closePop();
    popAnchor = anchor; popClose = onClose || null; popOpenedAt = Date.now();
    pop.innerHTML = html;
    placeFloat(pop, anchor);
    if(setup){ setup(pop); placeFloat(pop, anchor); }   // setup can grow the popup (the date calendar): place it again
    // The calendar starts on the chosen day (or today) so the arrow keys move between days straight away.
    var f = pop.querySelector('[data-hdp][tabindex="0"]') || pop.querySelector('[autofocus], [data-bd-pick], [data-bd-multi], input, textarea, button'); if(f) f.focus();
  }
  function closePop(refocus){
    if(!pop || pop.hidden) return;
    pop.hidden = true; pop.innerHTML = '';
    var a = popAnchor, cb = popClose; popAnchor = null; popClose = null;
    if(cb) try{ cb(); }catch(e){}
    if(pendingRender) render();
    if(refocus && a && document.body.contains(a)) a.focus();
  }
  function pickList(opts, cur, clearLabel){
    return '<div class="bd-pick" role="menu">' + opts.map(function(o){
      var on = o.id === cur;
      return '<button type="button" role="menuitemradio" aria-checked="' + on + '" class="bd-pick-opt' + (on ? ' on' : '') + '" data-bd-pick="' + esc(o.id) + '">' + o.html + '</button>';
    }).join('') + (cur != null && cur !== '' ? '<button type="button" role="menuitem" class="bd-pick-clear" data-bd-pick="">' + icon('x', 16) + '<span>' + esc(clearLabel || 'Clear') + '</span></button>' : '') + '</div>';
  }
  // Opens the editor for one field of an item next to `anchor` (a table cell button or a panel field button).
  function editField(id, colId, anchor){
    var it = itemById(id), col = state.columns.filter(function(c){ return c.id === colId; })[0];
    if(!it || !col || !canEdit(it)) return;
    var v = (it.vals || {})[col.id], t = col.type;
    var done = function(val){ closePop(); setField(id, col.id, val); refocus(anchor, id, colId); };
    if(t === 'label'){
      // Status changes offer Undo, which writes the old value back through the same hub_board_set.
      var pick = col.builtin !== 'status' ? done : function(val){
        var before = v == null ? null : v;
        closePop(); refocus(anchor, id, colId);
        if(before === val) return;
        setField(id, col.id, val).then(async function(ok){
          if(!ok) return;
          var l = labelOf(col, val), back = l && l.done ? await toDone(id) : null;
          snack(back ? 'Done. Moved to ' + back.to + '.' : l ? 'Status set to ' + (l.name || '') : 'Status cleared', { action: 'Undo', onAction: function(){ setField(id, col.id, before); if(back) moveItem(id, back.g, back.p); } });
        });
      };
      openPop(anchor, '<p class="bd-pop-h">' + esc(col.title) + '</p>' + pickList(labelsOf(col).map(function(l){ return { id: l.id, html: '<span class="bd-label" style="background:' + color(l.color) + ';color:' + ink(l.color) + '">' + esc(l.name || '') + '</span>' }; }), v),
        function(p){ p.querySelectorAll('[data-bd-pick]').forEach(function(b){ b.onclick = function(){ pick(b.getAttribute('data-bd-pick') || null); }; }); });
    } else if(t === 'person'){
      openPop(anchor, '<p class="bd-pop-h">' + esc(col.title) + '</p>' + pickList(managers().map(function(s){ return { id: s.user_id, html: '<span class="bd-person"><span class="bd-av" aria-hidden="true">' + esc(initials(s.display_name)) + '</span><span>' + esc(s.display_name) + '</span></span>' }; }), v),
        function(p){ p.querySelectorAll('[data-bd-pick]').forEach(function(b){ b.onclick = function(){ done(b.getAttribute('data-bd-pick') || null); }; }); });
    } else if(t === 'dropdown'){
      var sel = Array.isArray(v) ? v.slice() : [];
      openPop(anchor, '<p class="bd-pop-h">' + esc(col.title) + '</p><div class="bd-pick">' + labelsOf(col).map(function(l){
        return '<label class="bd-pick-opt bd-multi"><input type="checkbox" data-bd-multi="' + esc(l.id) + '"' + (sel.indexOf(l.id) >= 0 ? ' checked' : '') + '><span class="bd-chip" style="--bd-c:' + color(l.color) + '">' + esc(l.name || '') + '</span></label>';
      }).join('') + '</div>', function(p){
        p.querySelectorAll('[data-bd-multi]').forEach(function(b){ b.onchange = function(){
          var ids = [].slice.call(p.querySelectorAll('[data-bd-multi]:checked')).map(function(x){ return x.getAttribute('data-bd-multi'); });
          setField(id, col.id, ids.length ? ids : null);
        }; });
      });
    } else if(t === 'date'){
      // A month calendar: tap a day to save it (js/hq-datepick.js).
      openPop(anchor, '<p class="bd-pop-h">' + esc(col.title) + '</p><div class="bd-pop-cal"></div>' +
        '<div class="bd-pop-acts"><button type="button" class="btn-secondary" data-bd-today>Today</button>' + (ymd(v) ? '<button type="button" class="btn-secondary" data-bd-pick="">Clear</button>' : '') + '</div>',
        function(p){
          window.hqDatePick(p.querySelector('.bd-pop-cal'), { value: ymd(v) || '', onPick: function(x){ done(x); } });
          p.querySelector('[data-bd-today]').onclick = function(){ done(todayYmd()); };
          var c = p.querySelector('[data-bd-pick=""]'); if(c) c.onclick = function(){ done(null); };
        });
    } else if(t === 'daterange'){
      var f = v && ymd(v.from), to = v && ymd(v.to);
      // A month calendar: tap the first day, then the last; the second tap saves the range.
      openPop(anchor, '<p class="bd-pop-h">' + esc(col.title) + '</p><div class="bd-pop-cal"></div>' +
        '<div class="bd-pop-acts">' + (f || to ? '<button type="button" class="btn-secondary" data-bd-pick="">Clear</button>' : '') + '</div>',
        function(p){
          window.hqDatePick(p.querySelector('.bd-pop-cal'), { range: true, value: { from: f || '', to: to || '' }, onPick: function(r){ done(r); } });
          var c = p.querySelector('[data-bd-pick=""]'); if(c) c.onclick = function(){ done(null); };
        });
    } else if(t === 'link'){
      var u = v && typeof v === 'object' ? v.url || '' : '', tx = v && typeof v === 'object' ? v.text || '' : '';
      openPop(anchor, '<p class="bd-pop-h">' + esc(col.title) + '</p><div class="bd-pop-grid bd-pop-1"><label>Web address<input type="url" id="bd-pop-url" value="' + esc(u) + '" placeholder="https://"></label><label>Text to show<input type="text" id="bd-pop-txt" maxlength="120" value="' + esc(tx) + '" placeholder="Optional"></label></div>' +
        '<p class="bd-pop-err" hidden></p><div class="bd-pop-acts">' + (u ? '<button type="button" class="btn-secondary" data-bd-pick="">Clear</button>' : '') + '<button type="button" class="btn-primary" data-bd-save>Save</button></div>',
        function(p){
          var save = function(){
            var a = p.querySelector('#bd-pop-url').value.trim(), b = p.querySelector('#bd-pop-txt').value.trim(), er = p.querySelector('.bd-pop-err');
            if(!a){ done(null); return; }
            if(!/^https?:\/\//i.test(a)) a = 'https://' + a;
            if(!/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(a)){ er.textContent = 'That doesn’t look like a web address.'; er.hidden = false; return; }
            done(b ? { url: a, text: b } : { url: a });
          };
          p.querySelector('[data-bd-save]').onclick = save;
          p.querySelectorAll('input').forEach(function(i){ i.addEventListener('keydown', function(e){ if(e.key === 'Enter'){ e.preventDefault(); save(); } }); });
          var c = p.querySelector('[data-bd-pick=""]'); if(c) c.onclick = function(){ done(null); };
        });
    } else if(t === 'longtext'){
      openPop(anchor, '<p class="bd-pop-h"><label for="bd-pop-ta">' + esc(col.title) + '</label></p><textarea id="bd-pop-ta" rows="5" maxlength="4000">' + esc(v || '') + '</textarea><div class="bd-pop-acts"><button type="button" class="btn-secondary" data-bd-cancel>Cancel</button><button type="button" class="btn-primary" data-bd-save>Save</button></div>',
        function(p){
          var ta = p.querySelector('#bd-pop-ta');
          p.querySelector('[data-bd-save]').onclick = function(){ done(ta.value.trim() || null); };
          p.querySelector('[data-bd-cancel]').onclick = function(){ closePop(true); };
          ta.addEventListener('keydown', function(e){ if(e.key === 'Enter' && (e.ctrlKey || e.metaKey)){ e.preventDefault(); done(ta.value.trim() || null); } });
          setTimeout(function(){ ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
        });
    } else if(t === 'text' || t === 'number'){
      inlineInput(anchor, id, col);
    }
  }
  // After a pick, focus goes back to the same cell (the row may have been redrawn).
  function refocus(anchor, id, colId){
    if(anchor && document.body.contains(anchor)){ try{ anchor.focus({ preventScroll: true }); }catch(e){} return; }
    var el = document.querySelector('#boards-root tr[data-bd-item="' + id + '"] [data-bd-cell="' + colId + '"] [data-bd-edit], #bd-panel [data-bd-field="' + colId + '"] [data-bd-edit]');
    if(el) try{ el.focus({ preventScroll: true }); }catch(e){}
  }
  // Text and number cells (and the title) are edited in place: Enter or leaving saves, Escape cancels.
  function inlineInput(anchor, id, col){
    var it = itemById(id); if(!it) return;
    var isTitle = !col;
    var v = isTitle ? it.title : (it.vals || {})[col.id];
    var inp = document.createElement('input');
    inp.type = !isTitle && col.type === 'number' ? 'number' : 'text';
    if(inp.type === 'number'){ inp.step = 'any'; inp.inputMode = 'decimal'; }
    inp.className = isTitle ? 'bd-title-input' : 'bd-cell-input';
    inp.maxLength = isTitle ? TITLE_MAX : 500;
    inp.value = v == null ? '' : String(v);
    inp.setAttribute('aria-label', isTitle ? 'Item name' : col.title);
    editing = { id: id, field: isTitle ? 'title' : col.id };
    var holder = anchor;
    holder.hidden = true;
    holder.parentNode.insertBefore(inp, holder.nextSibling);
    inp.focus(); inp.select();
    var finished = false;
    var finish = function(save){
      if(finished) return; finished = true;
      var raw = inp.value;
      editing = null;
      if(inp.parentNode) inp.parentNode.removeChild(inp);
      holder.hidden = false;
      if(save){
        if(isTitle){ var t = raw.trim(); if(!t){ setErr('An item needs a name.'); } else if(t !== it.title) setField(id, 'title', t); }
        else if(col.type === 'number'){ var n = raw.trim() === '' ? null : Number(raw); if(n !== null && !isFinite(n)) setErr('That isn’t a number.'); else setField(id, col.id, n); }
        else setField(id, col.id, raw.trim() || null);
      }
      if(pendingRender) render();
      refocusField(id, isTitle ? null : col.id);
    };
    inp.addEventListener('keydown', function(e){
      if(e.key === 'Enter'){ e.preventDefault(); finish(true); }
      else if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    inp.addEventListener('blur', function(){ finish(true); });
  }
  function refocusField(id, colId){
    var row = document.querySelector('#boards-root tr[data-bd-item="' + id + '"]'); if(!row) return;
    var el = colId ? row.querySelector('[data-bd-cell="' + colId + '"] [data-bd-edit]') : row.querySelector('[data-bd-title-edit]');
    if(el && document.activeElement === document.body) try{ el.focus({ preventScroll: true }); }catch(e){}
  }

  // ---------- row menu (Open / Move to… / Move up / Move down / Delete) ----------
  var menu = null, menuFor = null, menuTrigger = null;
  function ensureMenu(){
    if(menu) return menu;
    menu = document.createElement('div'); menu.id = 'bd-menu'; menu.className = 'bd-pop bd-menu'; menu.setAttribute('role', 'menu'); menu.hidden = true;
    document.body.appendChild(menu);
    document.addEventListener('mousedown', function(e){ if(menu && !menu.hidden && !menu.contains(e.target) && !(menuTrigger && menuTrigger.contains(e.target))) closeMenu(); }, true);
    menu.addEventListener('keydown', function(e){
      var its = [].slice.call(menu.querySelectorAll('[role=menuitem]')), i = its.indexOf(document.activeElement);
      if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); closeMenu(true); }
      else if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); if(its.length) its[(i + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length].focus(); }
      else if(e.key === 'Home'){ e.preventDefault(); if(its[0]) its[0].focus(); }
      else if(e.key === 'End'){ e.preventDefault(); if(its.length) its[its.length - 1].focus(); }
      else if(e.key === 'Tab'){ closeMenu(); }
    });
    menu.addEventListener('click', function(e){
      var b = e.target.closest('[role=menuitem]'); if(!b) return;
      var it = itemById(menuFor); if(!it){ closeMenu(); return; }
      var act = b.getAttribute('data-bd-act'), to = b.getAttribute('data-bd-move-to');
      if(to){ closeMenu(); moveItem(it.id, to, endPos(to)); focusRow(it.id); return; }
      if(act === 'move'){ menuTargets(it); return; }
      if(act === 'back'){ menuMain(it); return; }
      closeMenu();
      if(act === 'open') openPanel(it.id, menuTriggerRef());
      else if(act === 'up' || act === 'down'){ var p = stepPos(it, act === 'up' ? -1 : 1); if(p != null) moveItem(it.id, groupOfItem(it).id, p); focusRow(it.id); }
      else if(act === 'delete') confirmDelete(it);
      else if(act === 'didit') didIt(it);
    });
    return menu;
  }
  var lastTrigger = null;
  function menuTriggerRef(){ return lastTrigger; }
  function focusRow(id){ var b = document.querySelector('#boards-root tr[data-bd-item="' + id + '"] [data-bd-menu], #boards-root [data-bd-card="' + id + '"]'); if(b) try{ b.focus({ preventScroll: true }); }catch(e){} }
  function menuMain(it){
    var g0 = groupOfItem(it), mv = canMove(), its = g0.kind === 'none' ? [] : itemsIn(g0), i = its.indexOf(it);
    var targets = sortedGroups().filter(function(g){ return g.id !== g0.id; }).length;
    var h = '<button type="button" role="menuitem" data-bd-act="open">' + icon('chat', 18) + '<span>Open</span></button>';
    if(mv && targets) h += '<button type="button" role="menuitem" data-bd-act="move" aria-haspopup="menu">' + icon('chevron-right', 18) + '<span>Move to…</span></button>';
    if(mv && i > 0) h += '<button type="button" role="menuitem" data-bd-act="up">' + icon('chevron-right', 18) + '<span>Move up</span></button>';
    if(mv && i >= 0 && i < its.length - 1) h += '<button type="button" role="menuitem" data-bd-act="down">' + icon('chevron-right', 18) + '<span>Move down</span></button>';
    if(canDidIt(it)) h += '<button type="button" role="menuitem" data-bd-act="didit">' + icon('check', 18) + '<span>I Did This</span></button>';
    if(canDelete(it)) h += '<button type="button" role="menuitem" class="is-danger" data-bd-act="delete">' + icon('trash', 18) + '<span>Delete</span></button>';
    menu.innerHTML = h;
    menu.setAttribute('aria-label', 'Actions for ' + it.title);
    var first = menu.querySelector('[role=menuitem]'); if(first) first.focus();
  }
  function menuTargets(it){
    var cur = groupOfItem(it);
    menu.innerHTML = '<p class="bd-pop-h" role="presentation">Move to</p>' + sortedGroups().filter(function(g){ return !cur || g.id !== cur.id; }).map(function(g){
      return '<button type="button" role="menuitem" data-bd-move-to="' + esc(g.id) + '"><span class="bd-dot" style="background:' + color(g.color) + '"></span><span>' + esc(g.name) + '</span></button>';
    }).join('') + '<button type="button" role="menuitem" data-bd-act="back">' + icon('chevron-left', 18) + '<span>Back</span></button>';
    menu.setAttribute('aria-label', 'Move ' + it.title + ' to');
    placeFloat(menu, menuTrigger);
    var first = menu.querySelector('[role=menuitem]'); if(first) first.focus();
  }
  function openMenu(trigger, id){
    ensureMenu(); closePop(); closeTmenu();
    var it = itemById(id); if(!it) return;
    menuFor = id; menuTrigger = trigger; lastTrigger = trigger;
    trigger.setAttribute('aria-expanded', 'true');
    menuMain(it);
    placeFloat(menu, trigger);
    var first = menu.querySelector('[role=menuitem]'); if(first) first.focus();
  }
  function closeMenu(refocus){
    if(!menu || menu.hidden) return;
    menu.hidden = true; menu.innerHTML = '';
    var t = menuTrigger; menuTrigger = null;
    if(t) t.setAttribute('aria-expanded', 'false');
    if(pendingRender) render();
    if(refocus){ if(t && document.body.contains(t)) t.focus(); else if(menuFor) focusRow(menuFor); }
  }

  // ---------- delete (asks first) ----------
  var confirmBusy = false;
  // In-app confirm: run() returns '' when done or an error message to show. Resolves '' on success, null on cancel.
  var confirmCancel = null;
  function askConfirm(title, msg, okText, run, back){
    return new Promise(function(resolve){
      var d = $('bd-confirm');
      if(!d){
        d = document.createElement('div'); d.id = 'bd-confirm'; d.className = 'sa-dialog bd-dialog'; d.hidden = true;
        document.body.appendChild(d);
      }
      d.onclick = function(e){ if(e.target === d && !confirmBusy && confirmCancel) confirmCancel(); };
      d.onkeydown = function(e){ if(e.key === 'Escape' && !confirmBusy && confirmCancel){ e.stopPropagation(); confirmCancel(); } };
      d.innerHTML = '<div class="sa-dialog-card" role="alertdialog" aria-modal="true" aria-labelledby="bd-confirm-h" aria-describedby="bd-confirm-msg">' +
        '<div class="sa-dialog-head"><h5 id="bd-confirm-h">' + esc(title) + '</h5><button type="button" class="m-icon-btn" aria-label="Close" data-bd-confirm-cancel>' + icon('x', 22) + '</button></div>' +
        '<div class="sa-dialog-body"><p id="bd-confirm-msg" class="bd-confirm-msg">' + esc(msg) + '</p><p class="bd-err" id="bd-confirm-err" role="alert" hidden></p>' +
        '<div class="fo-dialog-actions bd-dialog-acts"><button type="button" class="btn-secondary" data-bd-confirm-cancel>Cancel</button><button type="button" class="btn-deny" id="bd-confirm-ok">' + esc(okText) + '</button></div></div></div>';
      d.hidden = false; document.body.classList.add('sa-dialog-open');
      var hide = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); };
      confirmCancel = function(){ confirmCancel = null; hide(); if(back && document.body.contains(back)) try{ back.focus(); }catch(e){} resolve(null); };
      d.querySelectorAll('[data-bd-confirm-cancel]').forEach(function(b){ b.onclick = function(){ if(!confirmBusy && confirmCancel) confirmCancel(); }; });
      var ok = $('bd-confirm-ok');
      ok.onclick = async function(){
        if(confirmBusy) return;
        confirmBusy = true; ok.disabled = true; ok.classList.add('m-busy');
        var er = $('bd-confirm-err'); er.hidden = true;
        var e = await run();
        confirmBusy = false; ok.disabled = false; ok.classList.remove('m-busy');
        if(e){ er.textContent = e; er.hidden = false; return; }
        confirmCancel = null; hide(); resolve('');
      };
      setTimeout(function(){ var c = d.querySelector('.btn-secondary[data-bd-confirm-cancel]'); if(c) c.focus(); }, 30);
    });
  }
  // Item delete: no confirm dialog; it goes at once with an Undo snackbar (hideItems). Focus moves to a neighbour.
  function confirmDelete(it){
    var g = groupOfItem(it), its = g ? shownItems(g) : [], i = its.indexOf(it);
    var near = its[i + 1] || its[i - 1] || null;
    hideItems([it]);
    if(near) focusRow(near.id);
  }


  // ---------- item panel ----------
  var panelItem = null, panelReturn = null, staged = [], mentionPick = {}, posting = false;
  function ensurePanel(){
    var p = $('bd-panel'); if(p) return p;
    var back = document.createElement('div'); back.id = 'bd-panel-back'; back.className = 'bd-panel-back'; back.hidden = true;
    back.onclick = function(){ closePanel(); };
    p = document.createElement('aside'); p.id = 'bd-panel'; p.className = 'bd-panel'; p.hidden = true;
    p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true'); p.setAttribute('aria-labelledby', 'bd-panel-h');
    p.innerHTML = '<div class="bd-grab" aria-hidden="true"></div><div class="bd-panel-head"><div class="bd-panel-crumb" id="bd-panel-crumb"></div><button type="button" class="m-icon-btn bd-panel-x" data-bd-panel-close aria-label="Close">' + icon('x', 22) + '</button><div class="bd-panel-titlebox" id="bd-panel-titlebox"></div></div>' +
      '<div class="bd-panel-scroll"><p class="bd-err" id="bd-panel-err" role="alert" hidden></p><div class="bd-panel-meta" id="bd-panel-meta"></div><div class="bd-fields" id="bd-fields"></div><div class="bd-panel-acts" id="bd-panel-acts"></div>' +
      '<h3 class="bd-updates-h">Updates</h3><div class="bd-comments" id="bd-comments" aria-live="polite"></div></div>' +
      '<div class="bd-composer"><div class="bd-cmt-tray" id="bd-cmt-tray" hidden></div>' +
        '<div class="bd-composer-box"><label class="m-sr" for="bd-cmt-input">Write an update</label><textarea id="bd-cmt-input" rows="2" maxlength="' + MAX_BODY + '" placeholder="Write an update… Use @ to mention someone" aria-autocomplete="list" aria-controls="bd-mention-list"></textarea>' +
        '<ul class="bd-mention-list" id="bd-mention-list" role="listbox" aria-label="People" hidden></ul></div>' +
        '<div class="bd-composer-row"><button type="button" class="m-icon-btn" id="bd-cmt-photo-btn" aria-label="Add photos" title="Add photos">' + icon('camera', 22) + '</button><input type="file" id="bd-cmt-photo" accept="image/*" multiple hidden>' +
        '<span class="bd-composer-hint">Ctrl+Enter to post</span><button type="button" class="btn-primary" id="bd-cmt-post" disabled>' + icon('send', 18) + '<span>Post</span></button></div></div>';
    document.body.appendChild(back); document.body.appendChild(p);
    p.addEventListener('click', panelClick);
    // Phones (bottom sheet): drag the handle down to close.
    (function(){
      var g = p.querySelector('.bd-grab'), sy = 0, dy = 0, on = false;
      g.addEventListener('touchstart', function(e){ sy = e.touches[0].clientY; dy = 0; on = true; p.style.transition = 'none'; }, { passive: true });
      p.addEventListener('touchmove', function(e){ if(!on) return; dy = Math.max(0, e.touches[0].clientY - sy); p.style.transform = 'translateY(' + dy + 'px)'; }, { passive: true });
      p.addEventListener('touchend', function(){
        if(!on) return; on = false; p.style.transition = 'transform var(--hq-t-panel, 200ms) var(--hq-ease, ease)';
        if(dy > 110){ p.style.transform = 'translateY(100%)'; setTimeout(function(){ closePanel(); p.style.transform = ''; p.style.transition = ''; }, 180); }
        else { p.style.transform = ''; setTimeout(function(){ p.style.transition = ''; }, 220); }
      });
    })();
    p.addEventListener('keydown', function(e){ if(e.key === 'Tab') trapFocus(e, p); });
    // Escape closes the panel (an open picker, menu, mention list or dialog takes it first), wherever focus is.
    document.addEventListener('keydown', function(e){
      if(e.key !== 'Escape' || e.defaultPrevented || p.hidden) return;
      if((pop && !pop.hidden) || (menu && !menu.hidden) || document.querySelector('.sa-dialog:not([hidden])')) return;
      var ml = $('bd-mention-list'); if(ml && !ml.hidden){ e.preventDefault(); hideMentions(); return; }
      e.preventDefault(); closePanel();
    });
    p.addEventListener('change', panelChange);
    var ta = $('bd-cmt-input');
    ta.addEventListener('input', function(){ autoGrow(ta); composerState(); mentionSearch(); });
    ta.addEventListener('keydown', composerKeys);
    ta.addEventListener('blur', function(){ setTimeout(hideMentions, 150); });
    $('bd-cmt-photo-btn').onclick = function(){ $('bd-cmt-photo').click(); };
    $('bd-cmt-photo').onchange = function(){ var f = [].slice.call(this.files || []); this.value = ''; stage(f); };
    $('bd-cmt-post').onclick = postComment;
    ta.addEventListener('paste', function(e){ var f = [].slice.call((e.clipboardData && e.clipboardData.files) || []); if(f.length){ e.preventDefault(); stage(f); } });
    return p;
  }
  function trapFocus(e, p){
    var f = [].filter.call(p.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([hidden]), textarea, select, [tabindex]:not([tabindex="-1"])'), function(x){ return x.offsetParent !== null; });
    if(!f.length) return;
    if(e.shiftKey && document.activeElement === f[0]){ e.preventDefault(); f[f.length - 1].focus(); }
    else if(!e.shiftKey && document.activeElement === f[f.length - 1]){ e.preventDefault(); f[0].focus(); }
  }
  function autoGrow(ta){ ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 180) + 'px'; }
  function openPanel(id, from){
    var it = itemById(id); if(!it) return;
    closePop(); closeMenu();
    var p = ensurePanel(), fresh = panelItem !== id;
    if(fresh){ staged.forEach(function(s){ try{ URL.revokeObjectURL(s.url); }catch(e){} }); staged = []; mentionPick = {}; $('bd-cmt-input').value = ''; autoGrow($('bd-cmt-input')); paintTray(); }
    panelItem = id;
    panelReturn = from || document.activeElement;
    paintPanel();
    p.hidden = false; $('bd-panel-back').hidden = false;
    markSeen(it); wsMarkSeen([id], []);
    document.body.classList.add('bd-panel-open');
    var ht = $('bd-panel-h'); if(ht && ht.tagName === 'TEXTAREA') autoGrow(ht);
    panelErr('');
    composerState();
    setTimeout(function(){
      var t = p.querySelector('[data-bd-panel-close]'); if(t) t.focus();
      var sc = p.querySelector('.bd-panel-scroll'); if(sc && fresh) sc.scrollTop = 0;
    }, 20);
  }
  function closePanel(silent){
    var p = $('bd-panel'); if(!p || p.hidden){ panelItem = null; return; }
    closePop(); hideMentions();
    p.hidden = true; $('bd-panel-back').hidden = true;
    document.body.classList.remove('bd-panel-open');
    var id = panelItem; panelItem = null;
    itemHook('close');
    wsRefresh();
    if(silent) return;
    var back = panelReturn; panelReturn = null;
    if(back && document.body.contains(back)) try{ back.focus({ preventScroll: true }); }catch(e){}
    else if(id) focusRow(id);
  }
  function paintPanel(){
    var p = $('bd-panel'); if(!p || !panelItem) return;
    var it = itemById(panelItem);
    if(!it){ closePanel(true); setErr('That item was deleted.'); return; }
    var ed = canEdit(it), g = groupOfItem(it), b = state.current || {};
    $('bd-panel-crumb').innerHTML = '<span class="bd-dot" style="background:' + color(g && g.color) + '"></span><span>' + esc(b.name || '') + '</span><span aria-hidden="true">·</span><span>' + esc(g ? g.name : '') + '</span>';
    var tb = $('bd-panel-titlebox');
    var focusedTitle = document.activeElement && document.activeElement.id === 'bd-panel-h';
    if(!focusedTitle){
      tb.innerHTML = ed
        ? '<label class="m-sr" for="bd-panel-h">Item name</label><textarea id="bd-panel-h" class="bd-panel-title" rows="1" maxlength="' + TITLE_MAX + '">' + esc(it.title) + '</textarea>'
        : '<h2 id="bd-panel-h" class="bd-panel-title">' + esc(it.title) + '</h2>';
      var ht = $('bd-panel-h'); if(ed){ ht.value = it.title; autoGrow(ht); ht.addEventListener('keydown', function(e){ if(e.key === 'Enter'){ e.preventDefault(); ht.blur(); } else if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); ht.value = it.title; ht.blur(); } }); ht.addEventListener('input', function(){ autoGrow(ht); }); ht.addEventListener('blur', function(){ var t = ht.value.replace(/\s+/g, ' ').trim(); if(!t){ ht.value = it.title; panelErr('An item needs a name.'); return; } var cur = itemById(it.id); if(cur && t !== cur.title) setField(it.id, 'title', t); }); }
    }
    var meta = [];
    if(sentBySomeoneElse(it)) meta.push('<span class="bd-sentby">' + icon('send', 16) + '<span>Sent by ' + esc(it.created_by_name || 'someone') + '</span></span>');
    else if(it.created_by_name) meta.push('<span>Added by ' + esc(it.created_by_name) + '</span>');
    if(it.created_at) meta.push('<span>Created ' + esc(fmtWhen(it.created_at)) + '</span>');
    if(it.updated_at && it.updated_at !== it.created_at) meta.push('<span>Updated ' + esc(fmtWhen(it.updated_at)) + '</span>');
    if(it.done_by_name) meta.push('<span class="bd-doneby">' + esc(doneByTxt(it)) + '</span>' + (canUndoDone(it) ? '<button type="button" class="bd-undo-done" data-bd-panel-undo>Undo, Not Done</button>' : ''));
    if(!ed) meta.push('<span class="bd-ro-note">' + icon('lock', 14) + 'Read only</span>');
    $('bd-panel-meta').innerHTML = meta.join('');
    var fields = $('bd-fields');
    if(!(document.activeElement && fields.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName))){
      fields.innerHTML = visibleCols().map(function(c){ return fieldHtml(it, c, ed); }).join('');
    }
    var acts = '';
    if(canMove() && (state.groups.length > 1 || g.kind === 'none')){
      acts += '<label class="bd-move-sel"><span>Section</span><select data-bd-panel-move>' + (g.kind === 'none' ? '<option value="" selected disabled>No section</option>' : '') + sortedGroups().map(function(x){ return '<option value="' + esc(x.id) + '"' + (g && g.id === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></label>';
    }
    acts += markDoneBtn(it, ed);
    if(canDidIt(it)) acts += '<button type="button" class="btn-primary bd-did-btn" data-bd-panel-didit>' + icon('check', 18) + '<span>I Did This</span></button>';
    if(canDelete(it)) acts += '<button type="button" class="btn-secondary bd-del-btn" data-bd-panel-delete>' + icon('trash', 18) + '<span>Delete</span></button>';
    $('bd-panel-acts').innerHTML = acts;
    $('bd-panel-acts').hidden = !acts;
    paintComments();
    itemHook('paint', p, it);
  }
  // Task screen: one flat Mark done / Reopen, through the same write the Workspace uses (Done-section move, repeats, Undo).
  function wsRefresh(){ var r = document.getElementById('ws-root'); if(window.hqWs && r && !r.classList.contains('is-projects')) try{ window.hqWs.refresh(); }catch(e){} }
  function panelCtx(it){ return { item: it, board: state.current, columns: state.columns, groups: state.groups, items: state.items, ownerGone: ownerGone() }; }
  function markDoneBtn(it, ed){
    if(!ed || canDidIt(it)) return '';
    var st = builtin(state.columns, 'status'), dl = st && !st.hidden && labelsOf(st).filter(function(x){ return x && x.done; })[0];
    if(!dl) return '<button type="button" class="bdi-done-btn" data-bdi-markdone disabled title="This board has no Done status">' + icon('check', 18) + '<span>Mark done</span></button><span class="bdi-done-why">This board has no Done status</span>';
    var done = isDoneVal(state.columns, it);
    return '<button type="button" class="bdi-done-btn' + (done ? ' is-done' : '') + '" data-bdi-markdone>' + icon(done ? 'refresh' : 'check', 18) + '<span>' + (done ? 'Reopen' : 'Mark done') + '</span></button>';
  }
  async function panelMarkDone(it, btn){
    var done = !isDoneVal(state.columns, it);
    if(btn) btn.disabled = true;
    var r = await wsMarkDone(panelCtx(it), done);
    if(r.error){ if(btn) btn.disabled = false; panelErr((done ? 'Couldn’t mark it done: ' : 'Couldn’t reopen it: ') + r.error); return; }
    if(done) closePanel();
    else paintPanel();
    wsRefresh();
    snack(done ? 'Marked done' + (r.moved ? ', moved to ' + r.moved.name : '') : 'Reopened', { action: 'Undo', onAction: async function(){ var u = await r.undo(); if(u && u.error) snack('Couldn’t undo: ' + u.error, { kind: 'error' }); wsRefresh(); } });
  }
  function fieldHtml(it, c, ed){
    var v = (it.vals || {})[c.id], t = c.type, ctl;
    var lab = '<span class="bd-field-label" id="bd-fl-' + esc(c.id) + '">' + esc(c.title) + '</span>';
    if(!ed){
      ctl = t === 'checkbox' ? (v === true ? fmtValue(c, true) : '<span class="bd-muted">No</span>') : (t === 'longtext' && v ? '<div class="bd-longtext">' + esc(v) + '</div>' : (fmtValue(c, v, it) || '<span class="bd-muted">—</span>'));
      return '<div class="bd-field" data-bd-field="' + esc(c.id) + '">' + lab + '<div class="bd-field-val is-ro">' + ctl + '</div></div>';
    }
    if(t === 'checkbox') ctl = '<input type="checkbox" class="bd-check" data-bd-fcheck aria-labelledby="bd-fl-' + esc(c.id) + '"' + (v === true ? ' checked' : '') + '>';
    else if(t === 'text') ctl = '<input type="text" class="bd-finput" data-bd-ftext maxlength="500" aria-labelledby="bd-fl-' + esc(c.id) + '" value="' + esc(v || '') + '">';
    else if(t === 'number') ctl = '<input type="number" step="any" inputmode="decimal" class="bd-finput" data-bd-fnum aria-labelledby="bd-fl-' + esc(c.id) + '" value="' + esc(v == null ? '' : v) + '">';
    else if(t === 'longtext') ctl = '<textarea class="bd-finput" data-bd-flong rows="3" maxlength="4000" aria-labelledby="bd-fl-' + esc(c.id) + '">' + esc(v || '') + '</textarea>';
    else ctl = '<button type="button" class="bd-cell bd-fbtn" data-bd-edit aria-labelledby="bd-fl-' + esc(c.id) + '">' + (fmtValue(c, v, it) || '<span class="bd-muted">Set ' + esc(c.title.toLowerCase()) + '</span>') + '</button>';
    return '<div class="bd-field" data-bd-field="' + esc(c.id) + '">' + lab + '<div class="bd-field-val">' + ctl + '</div></div>';
  }
  function panelClick(e){
    var t = e.target.closest('button'); if(!t) return;
    var it = itemById(panelItem); if(!it) return;
    if(t.hasAttribute('data-bd-panel-close')) closePanel();
    else if(t.hasAttribute('data-bd-edit')){ var f = t.closest('[data-bd-field]'); if(f) editField(it.id, f.getAttribute('data-bd-field'), t); }
    else if(t.hasAttribute('data-bd-panel-delete')){ lastTrigger = t; confirmDelete(it); }
    else if(t.hasAttribute('data-bd-panel-didit')) didIt(it);
    else if(t.hasAttribute('data-bdi-markdone')) panelMarkDone(it, t);
    else if(t.hasAttribute('data-bd-panel-undo')) undoDone(it.id);
    else if(t.hasAttribute('data-bd-cmt-del')) deleteComment(t.getAttribute('data-bd-cmt-del'));
    else if(t.hasAttribute('data-bd-cmt-edit')) editComment(t.getAttribute('data-bd-cmt-edit'));
    else if(t.hasAttribute('data-bd-tray-x')){ var id = t.getAttribute('data-bd-tray-x'); staged = staged.filter(function(s){ if(s.id === id){ URL.revokeObjectURL(s.url); return false; } return true; }); paintTray(); composerState(); }
  }
  function panelChange(e){
    var t = e.target, f = t.closest('[data-bd-field]'), it = itemById(panelItem); if(!it) return;
    if(t.hasAttribute('data-bd-panel-move')){ if(t.value && t.value !== (groupOfItem(it) || {}).id) moveItem(it.id, t.value, endPos(t.value)); return; }
    if(!f) return;
    var col = f.getAttribute('data-bd-field');
    if(t.hasAttribute('data-bd-fcheck')) setField(it.id, col, t.checked);
    else if(t.hasAttribute('data-bd-ftext') || t.hasAttribute('data-bd-flong')) setField(it.id, col, t.value.trim() || null);
    else if(t.hasAttribute('data-bd-fnum')){ var n = t.value.trim() === '' ? null : Number(t.value); if(n !== null && !isFinite(n)) panelErr('That isn’t a number.'); else setField(it.id, col, n); }
  }

  // js/boards-item.js (field tiles, repeat, checklist, cover photo, activity) paints into the panel through these.
  function itemApi(){ return { canEdit: canEdit, openPop: openPop, closePop: closePop, panelErr: panelErr, repaintItem: repaintItem, notify: notify, shrink: shrink, snack: snack }; }
  function itemHook(name, a, b){
    var m = window.hqBoardsItem; if(!m || typeof m[name] !== 'function') return;
    try{ m[name](a, b, itemApi()); }catch(e){ console.warn('Hero HQ: boards item panel', e); }
  }

  // ---------- comments ----------
  var signedCache = {};
  function mentionHtml(c){
    var body = esc(c.body || '');
    (c.mentions || []).forEach(function(uid){
      var s = staffBy(uid); if(!s || !s.display_name) return;
      var n = esc('@' + s.display_name);
      body = body.split(n).join('<span class="bd-mention">' + n + '</span>');
    });
    return body.replace(/\n/g, '<br>');
  }
  function paintComments(){
    var box = $('bd-comments'); if(!box || !panelItem) return;
    if(box.querySelector('.bd-cmt-edit')) return;   // don't wipe an edit in progress
    var list = commentsOf(panelItem);
    box.innerHTML = list.length ? list.map(function(c){
      var mine = c.author === me();
      var att = Array.isArray(c.attachments) ? c.attachments : [];
      return '<article class="bd-comment' + (mine ? ' is-mine' : '') + '" data-bd-comment="' + esc(c.id) + '">' +
        '<span class="bd-av bd-av-lg" aria-hidden="true">' + esc(initials(c.author_name)) + '</span><div class="bd-comment-main">' +
        '<div class="bd-comment-head"><strong>' + esc(c.author_name || 'Someone') + '</strong><time datetime="' + esc(c.created_at || '') + '">' + esc(fmtWhen(c.created_at)) + '</time>' + (c.edited_at ? '<span class="bd-muted">(edited)</span>' : '') +
        (mine ? '<span class="bd-comment-acts"><button type="button" class="bd-textbtn" data-bd-cmt-edit="' + esc(c.id) + '">Edit</button><button type="button" class="bd-textbtn" data-bd-cmt-del="' + esc(c.id) + '">Delete</button></span>' : '') + '</div>' +
        (c.body ? '<div class="bd-comment-body">' + mentionHtml(c) + '</div>' : '') +
        (att.length ? '<div class="bd-comment-photos">' + att.map(function(a){ return '<a class="bd-photo" data-bd-path="' + esc(a.path) + '" target="_blank" rel="noopener"><img alt="Photo' + (a.name ? ': ' + esc(a.name) : '') + '" data-bd-path="' + esc(a.path) + '"' + (a.w ? ' width="' + (+a.w) + '" height="' + (+a.h) + '"' : '') + ' loading="lazy" decoding="async"></a>'; }).join('') + '</div>' : '') +
        '</div></article>';
    }).join('') : '<p class="bd-muted bd-no-comments">No updates yet. Ask a question, share progress or add a photo.</p>';
    fillPhotos(box);
    itemHook('comments', box, panelItem);
  }
  async function fillPhotos(box){
    var imgs = [].slice.call(box.querySelectorAll('img[data-bd-path]')), now = Date.now();
    var need = imgs.map(function(i){ return i.getAttribute('data-bd-path'); }).filter(function(p, i, a){ var c = signedCache[p]; return a.indexOf(p) === i && (!c || c.until < now + 6e5); });
    if(need.length){
      var res = await safe(db().storage.from(BUCKET).createSignedUrls(need, 3600));
      rows(res).forEach(function(d){ if(d && d.signedUrl && d.path) signedCache[d.path] = { url: d.signedUrl, until: Date.now() + 36e5 }; });
    }
    imgs.forEach(function(i){ var c = signedCache[i.getAttribute('data-bd-path')]; if(c){ i.src = c.url; var a = i.closest('a'); if(a) a.href = c.url; } });
  }
  function composerState(){
    var b = $('bd-cmt-post'), ta = $('bd-cmt-input'); if(!b || !ta) return;
    b.disabled = posting || (!ta.value.trim() && !staged.length);
  }
  function stage(files){
    files.forEach(function(f){
      if(!/^image\//.test(f.type || '') && !/\.(heic|heif)$/i.test(f.name || '')){ panelErr(f.name + ' isn’t a photo.'); return; }
      if(staged.length >= MAX_PHOTOS){ panelErr('Up to ' + MAX_PHOTOS + ' photos at a time.'); return; }
      staged.push({ id: 'p' + Math.random().toString(16).slice(2), file: f, url: URL.createObjectURL(f) });
    });
    paintTray(); composerState();
  }
  function paintTray(){
    var t = $('bd-cmt-tray'); if(!t) return;
    t.hidden = !staged.length;
    t.innerHTML = staged.map(function(s){ return '<div class="bd-tray-chip"><img src="' + esc(s.url) + '" alt=""><button type="button" data-bd-tray-x="' + s.id + '" aria-label="Remove ' + esc(s.file.name || 'photo') + '">' + icon('x', 18) + '</button></div>'; }).join('');
  }
  // Photos are shrunk to at most 1600px and saved as JPEG (a browser that can't read the file, e.g. HEIC on some
  // desktops, sends it as it is).
  function shrink(file){
    return new Promise(function(resolve){
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function(){
        try{
          var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, MAX_SIDE / Math.max(w, h));
          var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function(b){ URL.revokeObjectURL(u); resolve(b ? { blob: b, type: 'image/jpeg', w: c.width, h: c.height } : { blob: file, type: file.type }); }, 'image/jpeg', 0.82);
        }catch(e){ URL.revokeObjectURL(u); resolve({ blob: file, type: file.type }); }
      };
      img.onerror = function(){ URL.revokeObjectURL(u); resolve({ blob: file, type: (!file.type || file.type === 'image/heif') ? 'image/heic' : file.type }); };   // the bucket takes image/heic
      img.src = u;
    });
  }
  async function uploadPhotos(itemId){
    var out = [], base = Date.now();
    for(var i = 0; i < staged.length; i++){
      var s = staged[i], r = await shrink(s.file);
      var ext = r.type === 'image/jpeg' ? 'jpg' : ((String(s.file.name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg');
      var path = itemId + '/' + (base + i) + '.' + ext;
      var res = await safe(db().storage.from(BUCKET).upload(path, r.blob, { contentType: r.type, upsert: false, cacheControl: '3600' }));
      if(res.error){ if(out.length) safe(db().storage.from(BUCKET).remove(out.map(function(a){ return a.path; }))); throw new Error(errMsg(res)); }
      var a = { path: path, type: r.type, name: String(s.file.name || '').slice(0, 120), size: r.blob.size };
      if(r.w){ a.w = r.w; a.h = r.h; }
      out.push(a);
      signedCache[path] = { url: s.url, until: Date.now() + 36e5, local: true };
    }
    return out;
  }
  async function postComment(){
    var ta = $('bd-cmt-input'), it = itemById(panelItem);
    if(!ta || !it || posting) return;
    var body = ta.value.trim();
    if(!body && !staged.length) return;
    if(body.length > MAX_BODY){ panelErr('Updates can be up to ' + MAX_BODY + ' characters.'); return; }
    posting = true; composerState(); panelErr('');
    var btn = $('bd-cmt-post'); btn.classList.add('m-busy');
    var att = [];
    try{ att = await uploadPhotos(it.id); }
    catch(e){ posting = false; btn.classList.remove('m-busy'); composerState(); panelErr('Couldn’t upload the photo: ' + e.message); return; }
    var mentions = Object.keys(mentionPick).filter(function(uid){ return body.indexOf('@' + mentionPick[uid]) >= 0; });
    var row = { item_id: it.id, author: me(), author_name: myName(), body: body, attachments: att, mentions: mentions };
    var res = await safe(db().from('hub_board_comments').insert(row).select());
    posting = false; btn.classList.remove('m-busy');
    var e = errMsg(res);
    if(e){
      if(att.length) safe(db().storage.from(BUCKET).remove(att.map(function(a){ return a.path; })));
      composerState(); panelErr('Couldn’t post it: ' + e); return;
    }
    var saved = rows(res)[0] || Object.assign({ id: 'tmp-' + Date.now(), created_at: new Date().toISOString() }, row);
    if(!state.comments.some(function(c){ return c.id === saved.id; })) state.comments.push(saved);
    ta.value = ''; autoGrow(ta); staged = []; mentionPick = {}; paintTray(); composerState();
    paintComments(); repaintCount(it.id);
    var sc = document.querySelector('#bd-panel .bd-panel-scroll'); if(sc) sc.scrollTop = sc.scrollHeight;
    notify();
  }
  function repaintCount(id){ var row = document.querySelector('#boards-root tr[data-bd-item="' + id + '"]'); if(row && !busy()) repaintItem(id); }
  function editComment(cid){
    var c = state.comments.filter(function(x){ return x.id === cid; })[0]; if(!c) return;
    var art = document.querySelector('#bd-comments [data-bd-comment="' + cid + '"] .bd-comment-main'); if(!art) return;
    var body = art.querySelector('.bd-comment-body');
    var box = document.createElement('div'); box.className = 'bd-cmt-edit';
    box.innerHTML = '<label class="m-sr" for="bd-cmt-edit-ta">Edit update</label><textarea id="bd-cmt-edit-ta" rows="3" maxlength="' + MAX_BODY + '"></textarea><div class="bd-pop-acts"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="button" class="btn-primary" data-s>Save</button></div>';
    if(body) body.replaceWith(box); else art.appendChild(box);
    var ta = box.querySelector('textarea'); ta.value = c.body || ''; ta.focus(); autoGrow(ta);
    var done = function(){ box.remove(); paintComments(); };
    box.querySelector('[data-x]').onclick = done;
    ta.addEventListener('keydown', function(e){ if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); done(); } });
    box.querySelector('[data-s]').onclick = async function(){
      var v = ta.value.trim(); if(!v && !(c.attachments || []).length){ panelErr('Write something, or delete the update.'); return; }
      // Only body / attachments / mentions may be updated; the database stamps edited_at, read back with select().
      var mentions = managers().filter(function(m){ return m.user_id !== me() && v.indexOf('@' + m.display_name) >= 0; }).map(function(m){ return m.user_id; });
      var res = await safe(db().from('hub_board_comments').update({ body: v, mentions: mentions }).eq('id', cid).select());
      var e = errMsg(res); if(e){ panelErr('Couldn\u2019t save it: ' + e); return; }
      var row = rows(res)[0];
      c.body = v; c.mentions = mentions; c.edited_at = (row && row.edited_at) || new Date().toISOString(); panelErr(''); done();
    };
  }
  async function deleteComment(cid){
    var c = state.comments.filter(function(x){ return x.id === cid; })[0]; if(!c) return;
    var e = await askConfirm('Delete update', 'Delete this update' + ((c.attachments || []).length ? ' and its photos' : '') + '? This can\u2019t be undone.', 'Delete', async function(){
      var res = await safe(db().from('hub_board_comments').delete().eq('id', cid));
      var er = errMsg(res); return er ? 'Couldn\u2019t delete it: ' + er : '';
    }, document.activeElement);
    if(e !== '') return;
    var paths = (c.attachments || []).map(function(a){ return a.path; }).filter(Boolean);
    if(paths.length) safe(db().storage.from(BUCKET).remove(paths));
    state.comments = state.comments.filter(function(x){ return x.id !== cid; });
    paintComments(); repaintCount(c.item_id); notify();
  }

  // ---------- @mentions ----------
  var mentionState = null;   // { start, query, list, active }
  function mentionSearch(){
    var ta = $('bd-cmt-input'), pos = ta.selectionStart, before = ta.value.slice(0, pos);
    var m = /(^|\s)@([^\s@]{0,30})$/.exec(before);
    if(!m){ hideMentions(); return; }
    var q = m[2].toLowerCase();
    var list = managers().filter(function(s){
      if(s.user_id === me()) return false;
      var n = String(s.display_name || '').toLowerCase();
      return !q || n.split(/\s+/).some(function(w){ return w.indexOf(q) === 0; }) || n.indexOf(q) === 0;
    }).slice(0, 6);
    if(!list.length){ hideMentions(); return; }
    mentionState = { start: pos - m[2].length - 1, end: pos, list: list, active: 0 };
    paintMentions();
  }
  function paintMentions(){
    var ul = $('bd-mention-list'); if(!ul || !mentionState) return;
    ul.innerHTML = mentionState.list.map(function(s, i){
      return '<li role="option" id="bd-mention-' + i + '" aria-selected="' + (i === mentionState.active) + '" class="' + (i === mentionState.active ? 'on' : '') + '" data-bd-mention="' + esc(s.user_id) + '"><span class="bd-av" aria-hidden="true">' + esc(initials(s.display_name)) + '</span><span>' + esc(s.display_name) + '</span></li>';
    }).join('');
    ul.hidden = false;
    $('bd-cmt-input').setAttribute('aria-activedescendant', 'bd-mention-' + mentionState.active);
    $('bd-cmt-input').setAttribute('aria-expanded', 'true');
    ul.querySelectorAll('[data-bd-mention]').forEach(function(li, i){ li.onmousedown = function(e){ e.preventDefault(); mentionState.active = i; pickMention(); }; });
  }
  function hideMentions(){
    mentionState = null; var ul = $('bd-mention-list'); if(ul){ ul.hidden = true; ul.innerHTML = ''; }
    var ta = $('bd-cmt-input'); if(ta){ ta.removeAttribute('aria-activedescendant'); ta.setAttribute('aria-expanded', 'false'); }
  }
  function pickMention(){
    if(!mentionState) return;
    var s = mentionState.list[mentionState.active], ta = $('bd-cmt-input'); if(!s) return;
    var ins = '@' + s.display_name + ' ';
    ta.value = ta.value.slice(0, mentionState.start) + ins + ta.value.slice(mentionState.end);
    var caret = mentionState.start + ins.length;
    ta.setSelectionRange(caret, caret);
    mentionPick[s.user_id] = s.display_name;
    hideMentions(); composerState(); autoGrow(ta); ta.focus();
  }
  function composerKeys(e){
    if(mentionState){
      if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); var n = mentionState.list.length; mentionState.active = (mentionState.active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; paintMentions(); return; }
      if(e.key === 'Enter' || e.key === 'Tab'){ e.preventDefault(); pickMention(); return; }
      if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); hideMentions(); return; }
    }
    if(e.key === 'Enter' && (e.ctrlKey || e.metaKey)){ e.preventDefault(); postComment(); }
  }

  // ---------- send to others: "+ Add to… ▾" and the form ----------
  // Lands in the other manager's From others (hub_board_add_item with no section), with values only for their
  // built-in columns (status / priority / due / notes), whose ids are read from their board first.
  function otherManagers(){
    return managers().filter(function(s){ return s.user_id !== me(); }).sort(function(a, b){ return String(a.display_name || '').localeCompare(String(b.display_name || '')); });
  }
  function boardOf(uid){ return state.boards.filter(function(b){ return b.owner === uid; })[0] || null; }
  // ---------- toolbar menus: the filter ("All ▾") and ⋯ (Add to another board, Board settings) ----------
  // One element for both, so only one is ever open. A popover under its button; a bottom sheet on phones.
  var tmenu = null, tscrim = null, tTrigger = null, tKind = null, tmenuAt = 0;
  function sheet(){ return !!(window.matchMedia && window.matchMedia(NARROW_MQ).matches); }
  function tItems(){ return [].slice.call(tmenu.querySelectorAll('[role=menuitem]:not([aria-disabled="true"]), [role=menuitemradio], [role=menuitemcheckbox]')); }
  function ensureTmenu(){
    if(tmenu) return tmenu;
    tscrim = document.createElement('div'); tscrim.className = 'bd-tscrim'; tscrim.hidden = true;
    tmenu = document.createElement('div'); tmenu.id = 'bd-tmenu'; tmenu.className = 'bd-pop bd-menu bd-tmenu'; tmenu.setAttribute('role', 'menu'); tmenu.hidden = true;
    document.body.appendChild(tscrim); document.body.appendChild(tmenu);
    // iPhones and the Duo send no mousedown for a tap on a plain div, so the scrim closes the sheet on its own tap.
    tscrim.addEventListener('click', function(){ closeTmenu(true); });
    tscrim.addEventListener('touchmove', function(e){ e.preventDefault(); }, { passive: false });
    document.addEventListener('mousedown', function(e){ if(tmenu && !tmenu.hidden && !tmenu.contains(e.target) && !(tTrigger && tTrigger.contains(e.target))) closeTmenu(); }, true);
    tmenu.addEventListener('keydown', function(e){
      var its = tItems(), i = its.indexOf(document.activeElement);
      if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); if(tKind && tKind.indexOf('col:') === 0) fillTmenu('filter', '[data-bd-fcol="' + tKind.slice(4) + '"]'); else closeTmenu(true); }
      else if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); if(its.length) its[(i + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length].focus(); }
      else if(e.key === 'Home'){ e.preventDefault(); if(its[0]) its[0].focus(); }
      else if(e.key === 'End'){ e.preventDefault(); if(its.length) its[its.length - 1].focus(); }
      else if(e.key === 'Tab') closeTmenu();
    });
    tmenu.addEventListener('click', function(e){
      var b = e.target.closest('[role=menuitem], [role=menuitemradio], [role=menuitemcheckbox]'); if(!b || b.getAttribute('aria-disabled') === 'true') return;
      if(b.hasAttribute('data-bd-close')){ closeTmenu(true); return; }
      if(b.hasAttribute('data-bd-fcol')){ fillTmenu('col:' + b.getAttribute('data-bd-fcol')); return; }
      if(b.hasAttribute('data-bd-fback')){ var back = tKind; fillTmenu('filter', '[data-bd-fcol="' + back.slice(4) + '"]'); return; }
      if(b.hasAttribute('data-bd-fval') || b.hasAttribute('data-bd-fcolclear')){
        var cid = tKind.slice(4), v = b.getAttribute('data-bd-fval');
        if(v === null) delete colf[cid]; else toggleColVal(cid, v);
        adding = null; liveRender(); fillTmenu(tKind, v === null ? null : '[data-bd-fval="' + v + '"]'); return;
      }
      var f = b.getAttribute('data-bd-filter'), u = b.getAttribute('data-bd-addto-user');
      if(b.hasAttribute('data-bd-added')){ var wasK = tKind; closeTmenu(); setAdded(b.getAttribute('data-bd-added')); var ab = document.querySelector('#boards-root ' + (wasK === 'added' ? '[data-bd-added-btn]' : '[data-bd-fbtn]')); if(ab) try{ ab.focus({ preventScroll: true }); }catch(x){} return; }
      if(b.hasAttribute('data-bd-quick')){ closeTmenu(); toggleQuick(b.getAttribute('data-bd-quick')); var qb = document.querySelector('#boards-root [data-bd-fbtn]'); if(qb) try{ qb.focus({ preventScroll: true }); }catch(x){} return; }
      if(f){ closeTmenu(); setFilter(f); var fb = document.querySelector('#boards-root [data-bd-fbtn]'); if(fb) try{ fb.focus({ preventScroll: true }); }catch(x){} }
      else if(u){ closeTmenu(); sendTo(u); }
      else if(b.hasAttribute('data-bd-settings')){ closeTmenu(); if(canSettings()) window.hqBoardsAdmin.open(); }
    });
    return tmenu;
  }
  function colMenuHtml(col){
    var on = colf[col.id] || [];
    return '<button type="button" role="menuitem" class="bd-mi bd-mi-back" data-bd-fback>' + icon('chevron-left', 18) + '<span>' + esc(col.title) + '</span></button>' +
      colOpts(col).map(function(o){
        var ck = on.indexOf(o[0]) >= 0, n = state.items.filter(function(it){ return cellVal(it, col) === o[0]; }).length;
        return '<button type="button" role="menuitemcheckbox" aria-checked="' + ck + '" class="bd-mi bd-mi-q' + (ck ? ' on' : '') + '" data-bd-fval="' + esc(o[0]) + '">' +
          (o[2] ? '<i class="bd-mi-dot" style="background:' + color(o[2]) + '" aria-hidden="true"></i>' : '') + '<span>' + esc(o[1]) + '</span><span class="bd-mi-n">' + n + '</span><span class="bd-mi-ck" aria-hidden="true">' + SVG.tick + '</span></button>';
      }).join('') +
      (on.length ? '<div class="bd-mi-sep" role="separator"></div><button type="button" role="menuitem" class="bd-mi" data-bd-fcolclear>' + icon('x', 16) + '<span>Clear ' + esc(col.title) + '</span></button>' : '');
  }
  function colsSectionHtml(){
    var cs = filterCols(); if(!cs.length) return '';
    return '<div class="bd-mi-sep" role="separator"></div><p class="bd-pop-h" role="presentation">Filter by column</p>' + cs.map(function(c){
      var sm = colSummary(c);
      return '<button type="button" role="menuitem" class="bd-mi bd-mi-col' + (sm ? ' on' : '') + '" data-bd-fcol="' + esc(c.id) + '"><span>' + esc(c.title) + '</span>' + (sm ? '<span class="bd-mi-sum">' + esc(sm) + '</span>' : '') + icon('chevron-right', 16) + '</button>';
    }).join('');
  }
  // Re-render the board under an open Filter menu (ticking a column value shows the result straight away).
  function liveRender(){
    var hf = tTrigger && tTrigger.getAttribute('data-bd-thf'), y = hf && tTrigger.getBoundingClientRect().top;
    tmenuAt = Date.now();
    tmenuLive = true; try{ render(); } finally { tmenuLive = false; }
    var fb = document.querySelector('#boards-root [data-bd-fbtn]');
    if(hf){   // stay on the column header it was opened from (the nearest one, as every section repeats the headers)
      var best = null; [].slice.call(document.querySelectorAll('#boards-root [data-bd-thf="' + hf + '"]')).forEach(function(b){ var d = Math.abs(b.getBoundingClientRect().top - y); if(!best || d < best[0]) best = [d, b]; });
      if(best) fb = best[1];
    }
    if(fb){ tTrigger = fb; fb.setAttribute('aria-expanded', 'true'); }
  }
  function fillTmenu(kind, focusSel){
    tKind = kind;
    var h = tmenuHtml(kind), sh = sheet();
    if(sh) h = '<div class="bd-tm-top"><span class="bd-tm-grab" aria-hidden="true"></span><button type="button" role="menuitem" class="bd-tm-x" data-bd-close aria-label="Close">' + icon('x', 20) + '</button></div>' + h;
    tmenu.innerHTML = h;
    if(!sh && tTrigger) placeFloat(tmenu, tTrigger);
    var f = (focusSel && tmenu.querySelector(focusSel)) || tmenu.querySelector('[aria-checked="true"]') || tItems().filter(function(x){ return !x.hasAttribute('data-bd-close'); })[0]; if(f) try{ f.focus({ preventScroll: true }); }catch(e){}
  }
  function openTmenu(trigger, kind){
    ensureTmenu(); closePop(); closeMenu(); closeTmenu();
    if(!document.body.contains(trigger)) trigger = document.querySelector('#boards-root [data-bd-fbtn]') || trigger;   // closing can redraw the toolbar
    tmenuAt = Date.now();
    tTrigger = trigger; tKind = kind; trigger.setAttribute('aria-expanded', 'true');
    var h = tmenuHtml(kind);
    var sh = sheet();
    if(sh) h = '<div class="bd-tm-top"><span class="bd-tm-grab" aria-hidden="true"></span><button type="button" role="menuitem" class="bd-tm-x" data-bd-close aria-label="Close">' + icon('x', 20) + '</button></div>' + h;
    tmenu.innerHTML = h;
    tmenu.classList.toggle('is-sheet', sh); tscrim.hidden = !sh;
    document.documentElement.classList.toggle('bd-sheet-open', sh); // the page behind stays still while the sheet scrolls
    if(sh){ tmenu.style.left = ''; tmenu.style.top = ''; tmenu.hidden = false; }
    else placeFloat(tmenu, trigger);
    var first = tmenu.querySelector('[aria-checked="true"]') || tItems().filter(function(x){ return !x.hasAttribute('data-bd-close'); })[0] || tItems()[0]; if(first) try{ first.focus({ preventScroll: true }); }catch(e){}
  }
  function tmenuHtml(kind){
    var h = '';
    if(kind.indexOf('col:') === 0){
      var col = colById(kind.slice(4));
      h = col ? colMenuHtml(col) : colsSectionHtml();
      tmenu.setAttribute('aria-label', col ? 'Filter by ' + col.title : 'Filter');
    } else if(kind === 'filter'){
      h = '<p class="bd-pop-h" role="presentation">Show</p>' + filters().map(function(t){
        var on = state.filter === t[0];
        return '<button type="button" role="menuitemradio" aria-checked="' + on + '" class="bd-mi' + (on ? ' on' : '') + '" data-bd-filter="' + t[0] + '"><span>' + esc(t[1]) + '</span><span class="bd-mi-n">' + t[2] + '</span></button>';
      }).join('');
      if(state.current && state.filter !== 'sent'){
        var du = builtin(state.columns, 'due'), over = 0;
        if(du) shownGroups().forEach(function(g){ over += itemsIn(g).filter(isOverdue).length; });
        var qi = function(k, label, on, n){ return '<button type="button" role="menuitemcheckbox" aria-checked="' + on + '" class="bd-mi bd-mi-q' + (on ? ' on' : '') + '" data-bd-quick="' + k + '"><span>' + esc(label) + '</span>' + (n ? '<span class="bd-mi-n">' + n + '</span>' : '') + '<span class="bd-mi-ck" aria-hidden="true">' + SVG.tick + '</span></button>'; };
        h += '<div class="bd-mi-sep" role="separator"></div><p class="bd-pop-h" role="presentation">Quick filters</p>' + qi('mine', 'Mine', quick.mine) +
          (du ? qi('today', 'Due today', quick.today) + qi('overdue', 'Overdue', quick.overdue, over) : '') + qi('done', 'Show done items', quick.showDone) + (function(n){ return n || quick.archived ? qi('archived', 'Show archived', quick.archived, n) : ''; })(state.items.filter(isArchived).length) +
          '<div class="bd-mi-sep" role="separator"></div><p class="bd-pop-h" role="presentation">Date added</p>' + addedItems();
      }
      if(state.current && state.filter !== 'sent') h += colsSectionHtml();
      tmenu.setAttribute('aria-label', 'Filter');
    } else if(kind === 'added'){
      h = '<p class="bd-pop-h" role="presentation">Date added</p>' + addedItems();
      tmenu.setAttribute('aria-label', 'Date added');
    } else {
      var its = moreItems();
      if(its.indexOf('addto') >= 0) h += '<p class="bd-pop-h" role="presentation">' + icon('send', 14) + 'Add to another board</p>' + otherManagers().map(function(s){
        var b = boardOf(s.user_id);
        return '<button type="button" role="menuitem" data-bd-addto-user="' + esc(s.user_id) + '"' + (b ? '' : ' aria-disabled="true"') + '><span class="bd-av" aria-hidden="true">' + esc(initials(s.display_name)) + '</span><span class="bd-addto-name">' + esc(s.display_name) + (b ? '' : '<small>' + ((state.archivedOwners || []).indexOf(s.user_id) >= 0 ? 'Board archived' : 'Hasn’t opened Boards yet') + '</small>') + '</span></button>';
      }).join('');
      if(its.indexOf('settings') >= 0) h += (h ? '<div class="bd-mi-sep" role="separator"></div>' : '') + '<button type="button" role="menuitem" data-bd-settings>' + icon('settings', 18) + '<span>Board settings</span></button>';
      tmenu.setAttribute('aria-label', 'More board actions');
    }
    return h;
  }
  function closeTmenu(refocus){
    if(!tmenu || tmenu.hidden) return;
    tmenu.hidden = true; tmenu.innerHTML = ''; tscrim.hidden = true; document.documentElement.classList.remove('bd-sheet-open');
    var t = tTrigger, k = tKind; tTrigger = null; tKind = null;
    if(t) t.setAttribute('aria-expanded', 'false');
    if(pendingRender) render();
    if(refocus){
      if(!t || !document.body.contains(t)) t = document.querySelector('#boards-root [' + (k === 'filter' || (k && k.indexOf('col:') === 0) ? 'data-bd-fbtn' : 'data-bd-more') + ']');
      if(t) try{ t.focus({ preventScroll: true }); }catch(e){}
    }
  }
  var sending = false, sendCtx = null;
  async function sendTo(uid){
    if(!allowed()) return;
    await ensureLoaded();
    var person = staffBy(uid), b = boardOf(uid);
    if(!b || uid === me()){ setErr(!person ? 'Pick a manager to add to.' : (state.archivedOwners || []).indexOf(uid) >= 0 ? person.display_name + '\u2019s board is archived, so there\u2019s nowhere to add it.' : person.display_name + ' hasn\u2019t opened Boards yet, so there\u2019s no board to add to.'); render(); return; }
    if(ui()){ ui().sendTo(uid); return; }
    var d = $('bd-send');
    if(!d){
      d = document.createElement('div'); d.id = 'bd-send'; d.className = 'sa-dialog bd-dialog bd-send'; d.hidden = true;
      document.body.appendChild(d);
      d.addEventListener('click', function(e){ if(e.target === d && !sending) closeSend(); });
      d.addEventListener('keydown', function(e){
        if(e.key === 'Escape' && !sending){ e.stopPropagation(); closeSend(); }
        else if(e.key === 'Enter' && e.target.id === 'bd-send-title'){ e.preventDefault(); submitSend(); }
        else if(e.key === 'Enter' && (e.ctrlKey || e.metaKey)){ e.preventDefault(); submitSend(); }
      });
    }
    sendCtx = { board: b, cols: null, back: document.activeElement };
    var first = firstName(person && person.display_name) || firstName(b.owner_name);
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="bd-send-h">' +
      '<div class="sa-dialog-head"><h5 id="bd-send-h">Add to ' + esc(b.name || (first + '’s board')) + '</h5><button type="button" class="m-icon-btn" aria-label="Close" data-bd-send-x>' + icon('x', 22) + '</button></div>' +
      '<div class="sa-dialog-body"><p class="bd-send-lead">It goes into ' + esc(first || 'their') + '’s From others and they get a notification. You can follow it under Sent to others.</p>' +
      '<div class="bd-send-grid">' +
        '<label class="bd-send-f bd-send-wide"><span>Title</span><input type="text" id="bd-send-title" maxlength="200" autocomplete="off" placeholder="What needs doing?"></label>' +
        '<label class="bd-send-f"><span>Priority</span><select id="bd-send-pri" disabled><option value="">Loading…</option></select></label>' +
        '<label class="bd-send-f"><span>Due date</span><input type="date" id="bd-send-due"></label>' +
        '<label class="bd-send-f bd-send-wide"><span id="bd-send-notes-l">Notes</span><textarea id="bd-send-notes" rows="3" maxlength="4000" placeholder="Optional: context or next step"></textarea></label>' +
      '</div><p class="bd-err" id="bd-send-err" role="alert" hidden></p>' +
      '<div class="fo-dialog-actions bd-dialog-acts"><button type="button" class="btn-secondary" data-bd-send-x>Cancel</button><button type="button" class="btn-primary" id="bd-send-ok">Add item</button></div></div></div>';
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    d.querySelectorAll('[data-bd-send-x]').forEach(function(x){ x.onclick = function(){ if(!sending) closeSend(); }; });
    $('bd-send-ok').onclick = submitSend;
    setTimeout(function(){ var t = $('bd-send-title'); if(t) t.focus(); }, 30);
    var ctx = sendCtx;
    var res = await safe(db().from('hub_board_columns').select('*').eq('board_id', b.id));
    if(sendCtx !== ctx) return;
    if(res.error){ sendErr('Couldn’t read ' + (first || 'their') + '’s board: ' + errMsg(res)); return; }
    ctx.cols = rows(res);
    var pr = builtin(ctx.cols, 'priority'), no = builtin(ctx.cols, 'notes'), sel = $('bd-send-pri');
    sel.innerHTML = '<option value="">None</option>' + labelsOf(pr).map(function(l){ return '<option value="' + esc(l.id) + '">' + esc(l.name || '') + '</option>'; }).join('');
    sel.disabled = !pr;
    if(no && no.title) $('bd-send-notes-l').textContent = no.title;
    var du = builtin(ctx.cols, 'due'); if(!du) $('bd-send-due').disabled = true;
  }
  function sendErr(m){ var e = $('bd-send-err'); if(e){ e.textContent = m || ''; e.hidden = !m; } }
  function closeSend(){
    var d = $('bd-send'); if(d) d.hidden = true;
    if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open');
    var back = sendCtx && sendCtx.back; sendCtx = null;
    if(back && document.body.contains(back)) try{ back.focus({ preventScroll: true }); }catch(e){}
  }
  async function submitSend(){
    var ctx = sendCtx; if(!ctx || sending) return;
    var title = $('bd-send-title').value.replace(/\s+/g, ' ').trim();
    if(!title){ sendErr('Give the item a title.'); $('bd-send-title').focus(); return; }
    if(!ctx.cols){ sendErr('Still reading their board. Try again in a moment.'); return; }
    var vals = {}, pr = builtin(ctx.cols, 'priority'), du = builtin(ctx.cols, 'due'), no = builtin(ctx.cols, 'notes');
    var p = $('bd-send-pri').value, d = $('bd-send-due').value, n = $('bd-send-notes').value.trim();
    if(pr && p) vals[pr.id] = p;
    if(du && ymd(d)) vals[du.id] = d;
    if(no && n) vals[no.id] = n;
    sending = true; sendErr('');
    var ok = $('bd-send-ok'); ok.disabled = true; ok.classList.add('m-busy');
    var res = await safe(db().rpc('hub_board_add_item', { p_board: ctx.board.id, p_title: title, p_group: null, p_vals: vals }));
    sending = false; ok.disabled = false; ok.classList.remove('m-busy');
    var e = errMsg(res);
    if(e){ sendErr('Couldn’t add it: ' + e); return; }
    closeSend();
    if(window.hhToast) try{ window.hhToast('Added to ' + (ctx.board.name || 'their board')); }catch(x){}
    load();
  }

  // ---------- opening an item (also from notifications: #boards?item=<id>) ----------
  async function openItem(id){
    if(!allowed() || !id) return;
    await ensureLoaded();
    var it = itemById(id);
    if(!it){
      var res = await safe(db().from('hub_board_items').select('id, board_id').eq('id', id).maybeSingle());
      var row = res && res.data;
      if(!row || !row.board_id){ setErr(errMsg(res) || 'That item was deleted, or you can’t open it.'); render(); return; }
      if(state.filter === 'sent') state.filter = 'all';
      await open(row.board_id);
      it = itemById(id);
    }
    if(!it){ if(window.hhToast) try{ window.hhToast('That item isn\u2019t available.'); }catch(e){} setErr('That item isn\u2019t available.'); return; }
    if(state.filter === 'sent'){ state.filter = 'all'; render(); }
    if(ui()){ markSeen(it); wsMarkSeen([id], []); ui().openItem(id); return; }
    openPanel(id);
  }
  function handleHash(){
    var m = /^#boards\?item=([\w-]{1,40})$/.exec(location.hash || '');
    if(!m || !window.authUser) return;
    try{ history.replaceState(null, '', location.pathname + location.search); }catch(e){}
    if(!allowed()) return;
    if(typeof window.goTo === 'function') window.goTo('boards');
    openItem(m[1]);
  }
  window.addEventListener('hashchange', handleHash);

  // ---------- events on the page ----------
  var wired = false;
  function wire(){
    var r = root(); if(!r || wired) return; wired = true;
    wireDnd(r); wireSwipe(r);
    // "/" jumps to the search box (laptops), like the hint in it says.
    document.addEventListener('keydown', function(e){
      if(e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || busy() || panelItem) return;
      var a = document.activeElement; if(a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable)) return;
      var scr = document.getElementById('boards'), sb = $('bd-search'); if(!scr || !scr.classList.contains('active') || !sb) return;
      e.preventDefault(); sb.focus(); sb.select();
    });
    r.addEventListener('change', function(e){
      var t = e.target;
      if(t.id === 'bd-switch'){ open(t.value); return; }
      if(t.hasAttribute('data-bd-sel')){ var sid = t.getAttribute('data-bd-sel'); if(t.checked) sel[sid] = true; else delete sel[sid]; paintSel(); return; }
      if(t.hasAttribute('data-bd-check')){
        var row = t.closest('tr[data-bd-item]'), cell = t.closest('[data-bd-cell]');
        if(row && cell) setField(row.getAttribute('data-bd-item'), cell.getAttribute('data-bd-cell'), t.checked);
      }
    });
    r.addEventListener('keydown', function(e){
      var t = e.target;
      if(t.id === 'bd-qa-input'){
        if(e.key === 'Enter'){ e.preventDefault(); qaText = t.value; quickAdd(); }
        else if(e.key === 'Escape' && t.value){ e.preventDefault(); t.value = ''; paintQa(t); }
        return;
      }
      if(t.id === 'bd-search'){
        if(e.key === 'Enter'){ e.preventDefault(); clearTimeout(searchTimer); search = t.value; render(); }
        else if(e.key === 'Escape' && t.value){ e.preventDefault(); e.stopPropagation(); t.value = ''; clearTimeout(searchTimer); search = ''; render(); }
        return;
      }
      if(t.classList && t.classList.contains('bd-add-input')){
        var g = groupById(t.closest('[data-bd-group]').getAttribute('data-bd-group'));
        if(e.key === 'Enter'){
          e.preventDefault(); if(adding) adding.text = t.value;
          if(t.value.trim()){ var pq = parseQuick(t.value); if(!pq.title) setErr('Give the item a name.'); else createItem(g, pq.title, pq.vals); }
        }
        else if(e.key === 'Escape'){ e.preventDefault(); adding = null; render(); var b = document.querySelector('#boards-root [data-bd-add="' + g.id + '"]'); if(b) b.focus(); }
        return;
      }
    });
    r.addEventListener('input', function(e){
      var t = e.target;
      if(t.classList.contains('bd-add-input')){ if(adding) adding.text = t.value; paintAddPv(t); }
      else if(t.id === 'bd-qa-input') paintQa(t);
      else if(t.id === 'bd-search') onSearch(t.value);
    });
    // Escape clears the selection when nothing else (picker, menu, panel, dialog) is open.
    document.addEventListener('keydown', function(e){
      if(e.key !== 'Escape' || e.defaultPrevented || !selIds().length || busy()) return;
      if((tmenu && !tmenu.hidden) || panelItem || document.querySelector('.sa-dialog:not([hidden]), .m3-sheet, .rc-layer')) return;
      var scr = document.getElementById('boards'); if(!scr || !scr.classList.contains('active')) return;
      e.preventDefault(); clearSel();
    });
    r.addEventListener('focusout', function(e){
      var t = e.target;
      if(t.classList && t.classList.contains('bd-add-input')){
        setTimeout(function(){ var a = document.activeElement; if(adding && !t.value.trim() && !(a && a.classList && a.classList.contains('bd-add-input')) && !creating){ adding = null; render(); } }, 120);
      }
    });
    r.addEventListener('click', function(e){
      var t = e.target.closest('button, [data-bd-card], a'); if(!t || !r.contains(t)) return;
      var row = t.closest('[data-bd-item]'), id = row && row.getAttribute('data-bd-item');
      if(t.hasAttribute('data-bd-thf')){ var hk = 'col:' + t.getAttribute('data-bd-thf'); if(tmenu && !tmenu.hidden && tKind === hk && tTrigger === t) closeTmenu(); else openTmenu(t, hk); }
      else if(t.hasAttribute('data-bd-fbtn') || t.hasAttribute('data-bd-more') || t.hasAttribute('data-bd-added-btn')){ var k = t.hasAttribute('data-bd-fbtn') ? 'filter' : t.hasAttribute('data-bd-added-btn') ? 'added' : 'more'; if(tmenu && !tmenu.hidden && tKind === k) closeTmenu(); else openTmenu(t, k); }
      else if(t.hasAttribute('data-bd-new')) newHere();
      else if(t.hasAttribute('data-bd-qa-add')){ var qi = $('bd-qa-input'); if(qi) qaText = qi.value; quickAdd(); }
      else if(t.hasAttribute('data-bd-bview')){ var bv = t.getAttribute('data-bd-bview'); bview = bview === bv && bv !== 'all' ? 'all' : bv; adding = null; render(); }
      else if(t.hasAttribute('data-bd-vsaved')){ var sv = savedViews()[Number(t.getAttribute('data-bd-vsaved'))]; if(sv){ if(sameView(sv)) resetView(); else applyView(sv); } }
      else if(t.hasAttribute('data-bd-vdel')) dropView(Number(t.getAttribute('data-bd-vdel')));
      else if(t.hasAttribute('data-bd-vsave')) saveViewAsk(t);
      else if(t.hasAttribute('data-bd-search-x')){ clearTimeout(searchTimer); search = ''; render(); var si = $('bd-search'); if(si) si.focus(); }
      else if(t.hasAttribute('data-bd-reset')) resetView();
      else if(t.hasAttribute('data-bd-coltab')){ if(state.current) phoneCol[state.current.id] = t.getAttribute('data-bd-coltab'); adding = null; render(); var tb = r.querySelector('[data-bd-coltab="' + t.getAttribute('data-bd-coltab') + '"]'); if(tb) try{ tb.focus({ preventScroll: true }); }catch(x){} }
      else if(t.hasAttribute('data-bd-tick')) tickItem(t.getAttribute('data-bd-tick'), t);
      else if(t.hasAttribute('data-bd-ntick')) tickItem(t.getAttribute('data-bd-ntick'), t);
      else if(t.hasAttribute('data-bd-need')) openPanel(t.getAttribute('data-bd-need'), t);
      else if(t.hasAttribute('data-bd-quick')) toggleQuick(t.getAttribute('data-bd-quick'));
      else if(t.hasAttribute('data-bd-fx')){ dropFilter(t.getAttribute('data-bd-fx')); var nf = r.querySelector('[data-bd-fx]') || r.querySelector('[data-bd-fbtn]'); if(nf) try{ nf.focus({ preventScroll: true }); }catch(x){} }
      else if(t.hasAttribute('data-bd-fclear')){ clearFilters(); var cf = r.querySelector('[data-bd-fbtn]'); if(cf) try{ cf.focus({ preventScroll: true }); }catch(x){} }
      else if(t.hasAttribute('data-bd-selclear')){ clearSel(); var cb = r.querySelector('[data-bd-sel]'); if(cb) try{ cb.focus({ preventScroll: true }); }catch(x){} }
      else if(t.hasAttribute('data-bd-selall')) selectAll();
      else if(t.hasAttribute('data-bd-view')) setView(t.getAttribute('data-bd-view'));
      else if(t.hasAttribute('data-bd-gsettings')) openSectionSettings();
      else if(t.hasAttribute('data-bd-collapse')){ var g = anyGroup(t.getAttribute('data-bd-collapse')); if(g){ collapsed[g.id] = !isCollapsed(g); render(); var b = r.querySelector('[data-bd-collapse="' + g.id + '"]'); if(b) b.focus(); } }
      else if(t.hasAttribute('data-bd-add')){ addItem(t.getAttribute('data-bd-add')); }
      else if(t.hasAttribute('data-bd-err-x')) setErr('');
      else if(t.hasAttribute('data-bd-retry')) load();
      else if(t.hasAttribute('data-bd-sent')) openItem(t.getAttribute('data-bd-sent'));
      else if(t.hasAttribute('data-bd-card')) openPanel(t.getAttribute('data-bd-card'), t);
      else if(id && t.hasAttribute('data-bd-open')) openPanel(id, t);
      else if(id && t.hasAttribute('data-bd-menu')){ if(menu && !menu.hidden && menuFor === id) closeMenu(); else openMenu(t, id); }
      else if(id && t.hasAttribute('data-bd-title-edit')){ if(canEdit(itemById(id))) inlineInput(t, id, null); }
      else if(id && t.hasAttribute('data-bd-edit')){ var cell = t.closest('[data-bd-cell]'); if(cell) editField(id, cell.getAttribute('data-bd-cell'), t); }
    });
    // Keep the sections' sideways scroll together.
    // Only the section you are touching leads. The others follow it and never push back:
    // scroll events from the followers arrive late, and on iPad they used to drag the leader back (jitter).
    var lead = function(e){ var s = e.target && e.target.closest && e.target.closest('.bd-scroll'); if(s) scrollLead = s; };
    r.addEventListener('touchstart', lead, { capture: true, passive: true });
    r.addEventListener('pointerdown', lead, true);
    r.addEventListener('wheel', lead, { capture: true, passive: true });
    r.addEventListener('scroll', function(e){
      var s = e.target; if(!s.classList || !s.classList.contains('bd-scroll')) return;
      if(scrollLead && scrollLead.isConnected && s !== scrollLead) return;
      var x = s.scrollLeft;
      document.querySelectorAll('#boards-root .bd-scroll').forEach(function(o){ if(o !== s && o.scrollLeft !== x) o.scrollLeft = x; });
      // Tapping a cell cut off at the table's edge makes the browser scroll it into view: that scroll comes with the tap
      // that opens the popup, so it must not close it again. Scrolling the table yourself afterwards still closes it.
      if(Date.now() - popOpenedAt < 600){ if(pop && !pop.hidden && popAnchor && popAnchor.isConnected) placeFloat(pop, popAnchor); return; }
      // Same for a column filter: opening it from a header, or the live redraw after a tick, restores the sideways scroll.
      if(Date.now() - tmenuAt < 600){ if(tmenu && !tmenu.hidden && tTrigger && tTrigger.isConnected && !tmenu.classList.contains('is-sheet')) placeFloat(tmenu, tTrigger); return; }
      closePop(); closeMenu(); closeTmenu();
    }, true);
  }
  var scrollLead = null;
  function setFilter(f){
    if(['all', 'inbox', 'sent'].indexOf(f) < 0 || state.filter === f) return;
    state.filter = f; adding = null; render(); notify();
  }

  // ---------- screen activation and live updates ----------
  var liveTimer = null;
  function liveReload(){ clearTimeout(liveTimer); liveTimer = setTimeout(load, 250); }
  function subscribe(){
    if(subscribed || !window.HubDB || typeof HubDB.subscribe !== 'function') return;
    subscribed = true;
    try{ ['hub_boards', 'hub_board_groups', 'hub_board_columns', 'hub_board_items', 'hub_board_comments'].forEach(function(t){ HubDB.subscribe(t, liveReload); }); }
    catch(e){ console.warn('Hero HQ: boards live updates unavailable', e); }
  }
  function onScreen(){
    if(!window.authUser || !allowed()){ var r = root(); if(r) r.innerHTML = ''; return; }
    wire(); subscribe();
    heroSettled = false;
    if(!state.loaded) render();
    load();
  }
  if(window.matchMedia){
    var onMq = function(){ closePop(); closeMenu(); closeTmenu(); if(state.loaded && document.getElementById('boards') && document.getElementById('boards').classList.contains('active')) render(); };
    [PHONE_MQ, NARROW_MQ, HERO_MQ].forEach(function(q){ var mq = window.matchMedia(q); if(mq.addEventListener) mq.addEventListener('change', onMq); else if(mq.addListener) mq.addListener(onMq); });
  }
  var hook = setInterval(function(){
    if(typeof window.goTo === 'function' && !window.goTo.__hqBoards){
      var prior = window.goTo;
      window.goTo = function(id){
        if(id !== 'boards'){ closePop(); closeMenu(); closeTmenu(); closePanel(true); commitDeletes(); if(selIds().length || ftbKey) clearSel(); }
        var r = prior.apply(this, arguments);
        var scr = document.getElementById('boards');
        if(id === 'boards' && scr && scr.classList.contains('active')) onScreen();
        return r;
      };
      for(var k in prior) if(Object.prototype.hasOwnProperty.call(prior, k)) window.goTo[k] = prior[k];
      window.goTo.__hqBoards = true;
      clearInterval(hook);
      var scr = document.getElementById('boards'); if(scr && scr.classList.contains('active')) onScreen();
    }
  }, 100);

  // ---------- data-only functions for the React page (src/boards) ----------
  // The same writes the legacy page makes, without drawing. Each resolves a plain result; the page shows it.
  async function postCommentData(itemId, body, files, mentionUids){
    var it = itemById(itemId); if(!it) return { error: 'That item is gone.' };
    body = String(body || '').trim(); files = files || [];
    if(!body && !files.length) return { error: '' };
    if(body.length > MAX_BODY) return { error: 'Updates can be up to ' + MAX_BODY + ' characters.' };
    var keep = staged; staged = files.map(function(f, i){ return { id: 'r' + i, file: f, url: URL.createObjectURL(f) }; });
    var att = [];
    try{ att = await uploadPhotos(it.id); }
    catch(e){ staged = keep; return { error: 'Couldn’t upload the photo: ' + e.message }; }
    staged = keep;
    var mentions = (mentionUids || []).filter(function(uid){ var s = staffBy(uid); return s && body.indexOf('@' + s.display_name) >= 0; });
    var row = { item_id: it.id, author: me(), author_name: myName(), body: body, attachments: att, mentions: mentions };
    var res = await safe(db().from('hub_board_comments').insert(row).select());
    var e = errMsg(res);
    if(e){ if(att.length) safe(db().storage.from(BUCKET).remove(att.map(function(a){ return a.path; }))); return { error: 'Couldn’t post it: ' + e }; }
    var saved = rows(res)[0] || Object.assign({ id: 'tmp-' + Date.now(), created_at: new Date().toISOString() }, row);
    if(!state.comments.some(function(c){ return c.id === saved.id; })) state.comments.push(saved);
    if(counts && counts[it.id]) counts[it.id].comments += 1;
    notify();
    return { ok: true };
  }
  async function editCommentData(cid, v){
    var c = state.comments.filter(function(x){ return x.id === cid; })[0]; if(!c) return { error: 'That update is gone.' };
    v = String(v || '').trim();
    if(!v && !(c.attachments || []).length) return { error: 'Write something, or delete the update.' };
    var mentions = managers().filter(function(m){ return m.user_id !== me() && v.indexOf('@' + m.display_name) >= 0; }).map(function(m){ return m.user_id; });
    var res = await safe(db().from('hub_board_comments').update({ body: v, mentions: mentions }).eq('id', cid).select());
    var e = errMsg(res); if(e) return { error: 'Couldn’t save it: ' + e };
    var row = rows(res)[0];
    c.body = v; c.mentions = mentions; c.edited_at = (row && row.edited_at) || new Date().toISOString();
    notify();
    return { ok: true };
  }
  async function deleteCommentData(cid){
    var c = state.comments.filter(function(x){ return x.id === cid; })[0]; if(!c) return { ok: true };
    var res = await safe(db().from('hub_board_comments').delete().eq('id', cid));
    var er = errMsg(res); if(er) return { error: 'Couldn’t delete it: ' + er };
    var paths = (c.attachments || []).map(function(a){ return a.path; }).filter(Boolean);
    if(paths.length) safe(db().storage.from(BUCKET).remove(paths));
    state.comments = state.comments.filter(function(x){ return x.id !== cid; });
    notify();
    return { ok: true };
  }
  // Signed URLs for comment photos (cached an hour).
  async function signPhotos(paths){
    var now = Date.now(), need = (paths || []).filter(function(p, i, a){ var c = signedCache[p]; return p && a.indexOf(p) === i && (!c || c.until < now + 6e5); });
    if(need.length){
      var res = await safe(db().storage.from(BUCKET).createSignedUrls(need, 3600));
      rows(res).forEach(function(d){ if(d && d.signedUrl && d.path) signedCache[d.path] = { url: d.signedUrl, until: Date.now() + 36e5 }; });
    }
    var out = {}; (paths || []).forEach(function(p){ if(signedCache[p]) out[p] = signedCache[p].url; });
    return out;
  }
  async function didItData(id, note){
    var it = itemById(id); if(!canDidIt(it)) return { error: 'You can’t mark this one done.' };
    var res = await safe(db().rpc('hub_board_done_for', { p_item: id, p_note: note || null }));
    var e = errMsg(res); if(e) return { error: 'Couldn’t mark it done: ' + e };
    var who = ownerFirst();
    snack('Marked done on ' + who + '’s board', { action: 'Undo', onAction: function(){ undoDone(id); } });
    load();
    return { ok: true };
  }
  // Mark done / Reopen from the item panel, with the Done-section move and the Undo snackbar.
  async function markDoneData(id, done){
    var it = itemById(id); if(!it) return { error: 'That item is gone.' };
    var r = await wsMarkDone(panelCtx(it), done);
    if(r.error) return { error: (done ? 'Couldn’t mark it done: ' : 'Couldn’t reopen it: ') + r.error };
    wsRefresh(); render();
    snack(done ? 'Marked done' + (r.moved ? ', moved to ' + r.moved.name : '') : 'Reopened', { action: 'Undo', onAction: async function(){ var u = await r.undo(); if(u && u.error) snack('Couldn’t undo: ' + u.error, { kind: 'error' }); wsRefresh(); render(); } });
    return { ok: true };
  }
  // Status picked from a list: Done also moves the item to the Done section (when you may), with Undo.
  async function setStatusData(id, colId, val){
    var it = itemById(id), col = state.columns.filter(function(c){ return c.id === colId; })[0]; if(!it || !col) return false;
    var before = (it.vals || {})[col.id]; if(before === undefined) before = null;
    if(before === val) return true;
    var ok = await setField(id, col.id, val); if(!ok) return false;
    var l = labelOf(col, val), back = l && l.done ? await toDone(id) : null;
    snack(back ? 'Done. Moved to ' + back.to + '.' : l ? 'Status set to ' + (l.name || '') : 'Status cleared', { action: 'Undo', onAction: function(){ setField(id, col.id, before); if(back) moveItem(id, back.g, back.p); } });
    wsRefresh();
    return true;
  }
  async function sendColsData(boardId){
    var res = await safe(db().from('hub_board_columns').select('*').eq('board_id', boardId));
    if(res.error) return { error: errMsg(res) };
    var cols = rows(res);
    return { cols: cols, pri: builtin(cols, 'priority'), due: builtin(cols, 'due'), notes: builtin(cols, 'notes') };
  }
  async function sendData(uid, o){
    var b = boardOf(uid); if(!b) return { error: 'There’s no board to add to.' };
    var title = String(o.title || '').replace(/\s+/g, ' ').trim();
    if(!title) return { error: 'Give the item a title.' };
    if(!o.cols) return { error: 'Still reading their board. Try again in a moment.' };
    var vals = {}, pr = builtin(o.cols, 'priority'), du = builtin(o.cols, 'due'), no = builtin(o.cols, 'notes');
    if(pr && o.pri) vals[pr.id] = o.pri;
    if(du && ymd(o.due)) vals[du.id] = o.due;
    if(no && String(o.notes || '').trim()) vals[no.id] = String(o.notes).trim();
    var res = await safe(db().rpc('hub_board_add_item', { p_board: b.id, p_title: title, p_group: null, p_vals: vals }));
    var e = errMsg(res); if(e) return { error: 'Couldn’t add it: ' + e };
    snack('Added to ' + (b.name || 'their board'));
    load();
    return { ok: true };
  }
  var data = {
    reactOn: reactOn, open: open, load: load, ensureLoaded: ensureLoaded,
    setFilter: function(f){ state.filter = f; render(); },
    setField: setField, setStatus: setStatusData, moveItem: moveItem, endPos: endPos, createItem: createItem,
    deleteItem: function(id){ var it = itemById(id); if(it && canDelete(it)) hideItems([it]); },
    markDone: markDoneData, didIt: didItData, undoDone: undoDone, markSeen: function(id){ var it = itemById(id); if(it) markSeen(it); wsMarkSeen([id], []); },
    postComment: postCommentData, editComment: editCommentData, deleteComment: deleteCommentData, signPhotos: signPhotos, shrink: shrink,
    sendCols: sendColsData, send: sendData, setErr: setErr,
    counts: function(){ return counts; },
    // what the page needs to know (the server decides; these only shape the page)
    isOwner: isOwner, canEdit: canEdit, canMove: canMove, canDelete: canDelete, canAddTo: canAddTo, canDidIt: canDidIt, canUndoDone: canUndoDone,
    doneByTxt: doneByTxt, ownerFirst: ownerFirst, sentBySomeoneElse: sentBySomeoneElse, ownerGone: ownerGone, isNew: isNew,
    // values
    itemById: itemById, groupById: groupById, groupOfItem: groupOfItem, sortedGroups: sortedGroups, itemsIn: itemsIn, isDoneGroup: isDoneGroup,
    visibleCols: visibleCols, builtin: builtin, labelsOf: labelsOf, labelOf: labelOf, isDoneVal: isDoneVal, doneLabel: doneLabel,
    commentsOf: commentsOf, managers: managers, otherManagers: otherManagers, boardOf: boardOf, staffBy: staffBy,
    fmtDay: fmtDay, fmtWhen: fmtWhen, ymd: ymd, todayYmd: todayYmd, color: color, ink: ink, initials: initials, firstName: firstName,
    TITLE_MAX: TITLE_MAX, MAX_BODY: MAX_BODY, MAX_PHOTOS: MAX_PHOTOS, NONE: NONE
  };

  window.hqBoards = {
    data: data,
    open: open, load: load, render: render, state: state, fmtValue: fmtValue, openItem: openItem, addItem: addItem, sendTo: sendTo,
    isOwner: isOwner, setError: function(m){ setErr(m); },
    // Workspace writes on any board (see wsMarkDone).
    markDone: wsMarkDone, setDue: wsSetDue, setStatus: wsSetStatus, markSeen: wsMarkSeen, allowed: function(){ return allowed(); },
    // Runs any delete still waiting behind its Undo snackbar now.
    flushDeletes: function(){ return commitDeletes(); },
    // The menu's "New item": opens your own board with a new item started in its first section.
    newItem: async function(){
      if(!allowed()) return;
      await open(null);
      var g = sortedGroups().filter(function(x){ return x.kind !== 'inbox'; })[0];
      if(g && isOwner()) addItem(g.id);
    },
    onChange: function(fn){ if(typeof fn === 'function') listeners.push(fn); return function(){ var i = listeners.indexOf(fn); if(i >= 0) listeners.splice(i, 1); }; }
  };
})();
