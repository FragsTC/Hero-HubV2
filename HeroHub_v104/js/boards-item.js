// Hero HQ Boards: the item panel's extras (loaded after js/boards.js). Field tiles (Status, Due, People, Repeats),
// the repeat picker and its "Next one lands on..." note, the checklist, the cover photo, and the activity history
// merged into the comment thread with an All / Comments switch.
//
// js/boards.js calls in through three hooks (see itemHook there): paint(panel, item, api) at the end of each panel
// paint, comments(box, itemId, api) after the comment thread is drawn, and close() when the panel shuts. `api` hands
// over what only boards.js has: canEdit, openPop / closePop (the field popover), panelErr, repaintItem, notify,
// shrink (photo compression) and snack.
//
// Data (Supabase): hub_board_items.checklist ([{id, t, done}], max 30 steps, t 1..120 chars), .repeat
// ({every: day|week|2weeks|month} or null), .cover (null = automatic: newest comment photo, 'none', or a storage path
// <item id>/...). All three are written with hub_board_set(p_item, 'checklist' | 'repeat' | 'cover', value).
// hub_board_activity (read only, written by a trigger) holds the history lines. Everything here fails soft while
// those columns or that table are missing.
// Styles: css/boards-item.css. The board uses window.hqBoardsItem (bottom of this file) for cover photos, checklist
// progress and repeat labels on cards.
(function(){
  'use strict';
  var BUCKET = 'hub-board-media', MAX_STEPS = 30, MAX_STEP = 120;
  var REPEATS = [['', 'Never'], ['day', 'Every day'], ['week', 'Every week'], ['2weeks', 'Every 2 weeks'], ['month', 'Every month']];
  var esc = function(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var icon = function(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; };
  function $(id){ return document.getElementById(id); }
  function db(){ return window.HubDB && window.HubDB.client; }
  function me(){ return (window.authUser && window.authUser.uid) || ''; }
  function bstate(){ return (window.hqBoards && window.hqBoards.state) || { items: [], columns: [], groups: [], comments: [], staff: [] }; }
  function itemById(id){ return bstate().items.filter(function(i){ return i.id === id; })[0] || null; }
  function safe(p){ return Promise.resolve(p).then(function(r){ return r || { data: null, error: null }; }, function(e){ return { data: null, error: { message: (e && e.message) || 'Could not reach the server.' } }; }); }
  function errMsg(res){ return res && res.error ? (res.error.message || 'Something went wrong') : ''; }
  function reduced(){ return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function color(c){ return /^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : 'var(--m-text-3)'; }
  function clone(a){ try{ return JSON.parse(JSON.stringify(a)); }catch(e){ return []; } }
  function newId(){ return Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 4); }
  function initials(n){ var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function firstName(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }
  // Avatar grounds: all pass 4.5:1 with white initials; no violet.
  var AV = ['#0067A6', '#0B7A65', '#9A5B00', '#B8285A', '#4A6172', '#1F6F8B', '#7A4A00', '#00806F'];
  function avColor(uid){ var h = 0, s = String(uid || ''); for(var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return AV[h % AV.length]; }
  function staffBy(uid){ return (bstate().staff || []).filter(function(s){ return s.user_id === uid; })[0] || null; }

  // ---------- dates ----------
  function pad(n){ return String(n).padStart(2, '0'); }
  function ymdOf(d){ return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function ymd(v){ return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; }
  function dateOf(v){ var m = ymd(v); if(!m) return null; var p = m.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  // Today in New York (the server's day), so the note matches what the server will do.
  function todayYmd(){
    try{ var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); if(ymd(p)) return p; }catch(e){}
    return ymdOf(new Date());
  }
  function addEvery(d, every){
    var n = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    if(every === 'day') n.setDate(n.getDate() + 1);
    else if(every === 'week') n.setDate(n.getDate() + 7);
    else if(every === '2weeks') n.setDate(n.getDate() + 14);
    else if(every === 'month'){ var day = n.getDate(); n.setDate(1); n.setMonth(n.getMonth() + 1); n.setDate(Math.min(day, new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate())); }
    else return null;
    return n;
  }
  // The next item's due date: the old due date (or today) moved on by the interval until it is after today.
  function nextDue(dueYmd, every){
    var today = dateOf(todayYmd()), base = dateOf(dueYmd) || today, n = addEvery(base, every), guard = 0;
    if(!n) return '';
    while(n <= today && guard++ < 2000) n = addEvery(n, every);
    return ymdOf(n);
  }
  function fmtLong(v){
    var d = dateOf(v); if(!d) return '';
    var o = { weekday: 'short', month: 'short', day: 'numeric' }; if(d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString('en-US', o);
  }
  function fmtDay(v){
    var d = dateOf(v); if(!d) return '';
    var o = { month: 'short', day: 'numeric' }; if(d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString('en-US', o);
  }
  function ago(iso){
    var t = Date.parse(iso || ''); if(!isFinite(t)) return '';
    var s = (Date.now() - t) / 1000, d = new Date(t), now = new Date();
    if(s < 60) return 'Just now';
    if(s < 3600) return Math.floor(s / 60) + 'm ago';
    if(d.toDateString() === now.toDateString()) return Math.floor(s / 3600) + 'h ago';
    var y = new Date(now); y.setDate(now.getDate() - 1);
    if(d.toDateString() === y.toDateString()) return 'Yesterday';
    var o = { month: 'short', day: 'numeric' }; if(d.getFullYear() !== now.getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString('en-US', o);
  }

  // ---------- item values ----------
  function cols(){ return bstate().columns || []; }
  function builtin(b){ return cols().filter(function(c){ return c.builtin === b && !c.hidden; })[0] || null; }
  function personCol(){ return cols().filter(function(c){ return c.type === 'person' && !c.hidden; }).sort(function(a, b){ return (Number(a.pos) || 0) - (Number(b.pos) || 0); })[0] || null; }
  function labelsOf(col){ return (col && col.settings && Array.isArray(col.settings.labels)) ? col.settings.labels : []; }
  function labelOf(col, id){ return labelsOf(col).filter(function(l){ return l && l.id === id; })[0] || null; }
  function isDone(it){
    var st = cols().filter(function(c){ return c.builtin === 'status'; })[0], l = st && labelOf(st, (it.vals || {})[st.id]);
    return !!(l && l.done) || (!!it.done_at && !st);
  }
  function dueOf(it){ var du = cols().filter(function(c){ return c.builtin === 'due'; })[0]; return du ? ymd((it.vals || {})[du.id]) : ''; }
  function checklistOf(it){
    var a = it && it.checklist;
    if(typeof a === 'string') try{ a = JSON.parse(a); }catch(e){ a = []; }
    return Array.isArray(a) ? a.filter(function(s){ return s && typeof s === 'object' && s.id != null; }).map(function(s){ return { id: String(s.id), t: String(s.t == null ? '' : s.t), done: s.done === true }; }) : [];
  }
  function checklistInfo(it){
    var a = checklistOf(it); if(!a.length) return null;
    var d = a.filter(function(s){ return s.done; }).length;
    return { done: d, total: a.length, pct: Math.round(d / a.length * 100), text: d + ' of ' + a.length };
  }
  function repeatOf(it){
    var r = it && it.repeat;
    if(typeof r === 'string') try{ r = JSON.parse(r); }catch(e){ r = { every: r }; }
    var e = r && typeof r === 'object' ? r.every : null;
    return REPEATS.some(function(x){ return x[0] && x[0] === e; }) ? e : '';
  }
  function repeatName(every){ var r = REPEATS.filter(function(x){ return x[0] === (every || ''); })[0]; return r ? r[1] : 'Never'; }
  function repeatLabel(it){ var e = repeatOf(it); return e ? repeatName(e) : ''; }

  // ---------- cover photo ----------
  function photosOf(itemId){
    var out = [];
    (bstate().comments || []).filter(function(c){ return c.item_id === itemId; }).sort(function(a, b){ return String(a.created_at || '').localeCompare(String(b.created_at || '')); })
      .forEach(function(c){ (Array.isArray(c.attachments) ? c.attachments : []).forEach(function(a){ if(a && a.path) out.push(a.path); }); });
    return out;
  }
  function countsRow(it, counts){
    if(!counts || !it) return null;
    if(Array.isArray(counts)) return counts.filter(function(r){ return r && r.item_id === it.id; })[0] || null;
    if(counts.item_id || 'last_photo' in counts) return counts.item_id && counts.item_id !== it.id ? null : counts;
    return counts[it.id] || null;
  }
  // The storage path the card shows: the chosen cover, else the newest comment photo; null for 'none' or no photos.
  function coverPath(it, counts){
    if(!it) return null;
    var c = it.cover;
    if(c === 'none') return null;
    if(typeof c === 'string' && c) return c;
    var row = countsRow(it, counts);
    if(row && row.last_photo) return row.last_photo;
    var ps = photosOf(it.id); return ps.length ? ps[ps.length - 1] : null;
  }
  var signed = {}, signing = {};
  function signedUrl(path){ var c = signed[path]; return c && c.until > Date.now() + 6e4 ? c.url : ''; }
  // Signed URLs (1 hour) for private bucket paths, cached; resolves { path: url }.
  async function signUrls(paths){
    var out = {}, need = [];
    (paths || []).filter(Boolean).forEach(function(p){ var u = signedUrl(p); if(u && signed[p].until > Date.now() + 6e5) out[p] = u; else if(need.indexOf(p) < 0) need.push(p); });
    if(need.length && db()){
      var key = need.join('|');
      var pr = signing[key] || (signing[key] = safe(db().storage.from(BUCKET).createSignedUrls(need, 3600)));
      var res = await pr; delete signing[key];
      (Array.isArray(res.data) ? res.data : []).forEach(function(d){ if(d && d.signedUrl && d.path) signed[d.path] = { url: d.signedUrl, until: Date.now() + 36e5 }; });
      need.forEach(function(p){ var u = signedUrl(p); if(u) out[p] = u; });
    }
    return out;
  }
  async function coverUrl(it, counts){ var p = coverPath(it, counts); if(!p) return null; var m = await signUrls([p]); return m[p] || null; }

  // ---------- panel state ----------
  var api = null, cur = null, mode = 'all', renaming = null, subscribed = false;
  try{ if(localStorage.getItem('hq-bd-actmode') === 'com') mode = 'com'; }catch(e){}
  var act = { item: null, rows: [], stamp: null, off: false, loading: false, local: [], timer: null };
  var ck = {};   // item id -> { server, local, busy, dirty }
  var pend = {}; // item id -> { repeat?, cover? } optimistic values while a save runs
  function canEdit(it){ return !!(api && it && api.canEdit(it)); }
  function err(m){ if(api) api.panelErr(m || ''); }

  // ---------- paint (hook from boards.js paintPanel) ----------
  function paint(p, it, a){
    if(!p || !it) return;
    api = a || api; subscribe();
    setCur(it.id);
    var s = ck[it.id]; if(s && (s.busy || s.dirty)) it.checklist = clone(s.local);
    var pv = pend[it.id]; if(pv){ if('repeat' in pv) it.repeat = pv.repeat; if('cover' in pv) it.cover = pv.cover; }
    ensureShell(p);
    paintTiles(it);
    paintChecklist(it);
    paintCover(it);
    paintActHead();
    // Fetch the history when the item opens or changes (the trigger writes a row with every item change).
    var stamp = String(it.updated_at || ''), sv = ck[it.id];
    if(stamp !== act.stamp && !(sv && (sv.busy || sv.dirty))){ act.stamp = stamp; queueActivity(); }
    else mergeActivity();
    useCoverState(it);
  }
  function setCur(id){
    if(cur === id) return;
    clearTimeout(act.timer);
    cur = id; renaming = null; if(Date.now() - projects.at > 30000) projects.loaded = false; act = { item: id, rows: [], stamp: null, off: false, loading: false, local: [], timer: null }; resetAdd();
  }
  function ensureShell(p){
    if($('bdi-top')) return;
    var fields = $('bd-fields'); if(!fields) return;
    var top = document.createElement('div'); top.id = 'bdi-top'; top.className = 'bdi-top';
    fields.parentNode.insertBefore(top, fields);
    var check = document.createElement('section'); check.id = 'bdi-check'; check.className = 'bdi-check'; check.setAttribute('aria-labelledby', 'bdi-check-h');
    check.innerHTML = '<div class="bdi-sec-head"><h3 id="bdi-check-h" class="bdi-h">Steps</h3><span class="bdi-count" id="bdi-count"></span></div>' +
      '<span class="bdi-bar" id="bdi-bar" aria-hidden="true"><span></span></span><ul class="bdi-steps" id="bdi-steps"></ul>' +
      '<div class="bdi-add" id="bdi-add"></div><p class="bdi-hint" id="bdi-full" hidden>That’s the most steps one item can hold (' + MAX_STEPS + ').</p>';
    fields.parentNode.insertBefore(check, fields.nextSibling);
    var cov = document.createElement('section'); cov.id = 'bdi-cover'; cov.className = 'bdi-cover'; cov.setAttribute('aria-labelledby', 'bdi-cover-h');
    // Task screen: custom columns, repeat, cover and photos fold into one closed "More fields" under the actions.
    var more = document.createElement('details'); more.id = 'bdi-more'; more.className = 'bdi-more';
    more.innerHTML = '<summary>More fields</summary><div class="bdi-more-in"><div id="bdi-rep"></div></div>';
    var acts = $('bd-panel-acts'), anchor = acts && acts.parentNode === check.parentNode ? acts : check;
    anchor.parentNode.insertBefore(more, anchor.nextSibling);
    var inner = more.querySelector('.bdi-more-in'); inner.appendChild(fields); inner.appendChild(cov);
    if(acts && acts.parentNode === check.parentNode) check.parentNode.insertBefore(acts, check.nextSibling);
    // The mockup's one-line comment field.
    var ta = $('bd-cmt-input'); if(ta){ ta.rows = 1; ta.placeholder = 'Write a comment'; }
    p.addEventListener('click', onClick);
    p.addEventListener('keydown', onKey);
    p.addEventListener('change', onChange);
    // A step's text: double-click renames it with a mouse.
    p.addEventListener('dblclick', function(e){ var r = e.target.closest('[data-bdi-step]'); if(r && !e.target.closest('[data-bdi-more]')) startRename(r.getAttribute('data-bdi-step')); });
  }
  // Re-render a part without losing the focused control in it.
  function keepFocus(box, fn){
    var a = document.activeElement, key = a && box.contains(a) ? a.getAttribute('data-bdi-key') : null;
    fn();
    if(key){ var n = box.querySelector('[data-bdi-key="' + key + '"]'); if(n) try{ n.focus({ preventScroll: true }); }catch(e){} }
  }

  // ---------- field tiles ----------
  function tileWrap(colId, ed, key, label, body, extra){
    var cls = 'bdi-tile' + (extra || '');
    var inner = '<span class="bdi-tile-l">' + esc(label) + '</span><span class="bdi-tile-v">' + body + '</span>';
    if(!ed) return '<div class="bdi-tilebox"' + (colId ? ' data-bd-field="' + esc(colId) + '"' : '') + '><div class="' + cls + ' is-ro">' + inner + '</div></div>';
    return '<div class="bdi-tilebox"' + (colId ? ' data-bd-field="' + esc(colId) + '"' : '') + '><button type="button" class="' + cls + '" data-bdi-key="' + key + '"' + (colId ? ' data-bd-edit' : ' data-bdi-repeat') + '>' + inner + '</button></div>';
  }
  function stuckName(n){ return /stuck|blocked/i.test(String(n || '')); }
  function groupOf(it){ return (bstate().groups || []).filter(function(g){ return g.id === it.group_id; })[0] || null; }
  function paintTiles(it){
    var box = $('bdi-top'); if(!box) return;
    var ed = canEdit(it), st = builtin('status'), du = builtin('due'), pr = builtin('priority'), pc = personCol(), grid = '', used = [];
    // Due
    if(du){
      used.push(du.id);
      var v = ymd((it.vals || {})[du.id]), t = todayYmd(), cls = '', txt = '';
      if(v){
        var dd = dateOf(v), td = dateOf(t), diff = Math.round((dd - td) / 864e5);
        if(isDone(it)) cls = 'is-day';
        else if(diff < 0) cls = 'is-late';
        else if(diff === 0) cls = 'is-today';
        else cls = 'is-day';
        txt = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : (diff > 1 && diff < 7 ? dd.toLocaleDateString('en-US', { weekday: 'short' }) : fmtDay(v));
        if(diff < 0 && !isDone(it)) txt = 'Overdue, ' + txt;
      }
      grid += tileWrap(du.id, ed, 'due', 'Due', v ? '<span class="bdi-when ' + cls + '">' + esc(txt) + '</span>' : '<span class="bdi-none">' + (ed ? 'Set a date' : 'None') + '</span>');
    } else grid += tileWrap(null, false, 'due', 'Due', '<span class="bdi-none">None</span>');
    // Priority
    if(pr){
      used.push(pr.id);
      var pl = labelOf(pr, (it.vals || {})[pr.id]);
      grid += tileWrap(pr.id, ed, 'pri', 'Priority', pl ? '<span class="bdi-dot" style="background:' + color(pl.color) + '"></span><span class="bdi-tx">' + esc(pl.name || '') + '</span>' : '<span class="bdi-none">' + (ed ? 'Set priority' : 'None') + '</span>');
    } else grid += tileWrap(null, false, 'pri', 'Priority', '<span class="bdi-none">None</span>');
    // List (the board section; the section picker moves in here when it can be changed)
    var g = groupOf(it);
    grid += '<div class="bdi-tilebox" data-bdi-proj><div class="bdi-tile is-ro"><span class="bdi-tile-l">List</span><span class="bdi-tile-v"><span class="bdi-tx">' + esc(g ? g.name : 'No section') + '</span></span></div></div>';
    // Who's on it: the person column, else the board's owner
    if(pc){
      used.push(pc.id);
      var raw = (it.vals || {})[pc.id], ids = Array.isArray(raw) ? raw : (raw ? [raw] : []);
      var faces = ids.map(function(uid){ var s = staffBy(uid); return s ? '<span class="bdi-face" style="background:' + avColor(uid) + '" title="' + esc(s.display_name) + '">' + esc(initials(s.display_name)) + '</span>' : ''; }).join('');
      var one = ids.length === 1 && staffBy(ids[0]);
      grid += tileWrap(pc.id, ed, 'people', 'Who’s on it', faces ? '<span class="bdi-faces">' + faces + '</span>' + (one ? '<span class="bdi-tx bdi-name">' + esc(firstName(one.display_name)) + '</span>' : '') : '<span class="bdi-none">' + (ed ? 'Add someone' : 'Nobody') + '</span>');
    } else {
      var cb = bstate().current, ow = cb && staffBy(cb.owner);
      grid += tileWrap(null, false, 'people', 'Who’s on it', ow ? '<span class="bdi-faces"><span class="bdi-face" style="background:' + avColor(ow.user_id) + '">' + esc(initials(ow.display_name)) + '</span></span><span class="bdi-tx bdi-name">' + esc(firstName(ow.display_name)) + '</span>' : '<span class="bdi-none">Nobody</span>');
    }
    // Status, Stuck in red
    var status = '';
    if(st){
      used.push(st.id);
      var l = labelOf(st, (it.vals || {})[st.id]), stuck = l && stuckName(l.name);
      status = '<div class="bdi-status' + (stuck ? ' is-stuck' : '') + '">' + tileWrap(st.id, ed, 'status', 'Status', l ? '<span class="bdi-dot" style="background:' + (stuck ? 'var(--ws-late, #E5484D)' : color(l.color)) + '"></span><span class="bdi-tx">' + esc(l.name || '') + '</span>' : '<span class="bdi-none">' + (ed ? 'Set status' : 'None') + '</span>') + '</div>';
    }
    grid += projTile(it, ed);
    keepFocus(box, function(){ box.innerHTML = '<div class="bdi-tiles bdi-grid">' + grid + '</div>' + status; });
    if(!projects.loaded && !projects.loading) loadProjects();
    // The section picker (from boards.js) takes the Project tile's value.
    var sel = document.querySelector('#bd-panel-acts .bd-move-sel select, #bdi-top .bd-move-sel select');
    var pv = box.querySelector('[data-bdi-proj] .bdi-tile-v');
    if(sel && pv){ sel.setAttribute('aria-label', 'List'); sel.classList.add('bdi-proj-sel'); pv.innerHTML = ''; pv.appendChild(sel); box.querySelector('[data-bdi-proj] .bdi-tile').classList.remove('is-ro'); }
    var oldSel = document.querySelector('#bd-panel-acts .bd-move-sel'); if(oldSel) oldSel.remove();
    var acts = $('bd-panel-acts'); if(acts) acts.hidden = !acts.querySelector('button');
    // Repeats sits in More fields.
    var rep = $('bdi-rep');
    if(rep){
      var every = repeatOf(it), note = '';
      if(every && !isDone(it)){ var nx = nextDue(dueOf(it), every); if(nx) note = '<p class="bdi-note-next">Next one lands on ' + esc(fmtLong(nx)) + ' when you mark this done.</p>'; }
      keepFocus(rep, function(){ rep.innerHTML = '<div class="bdi-tiles bdi-tiles-1">' + tileWrap(null, ed, 'repeat', 'Repeats', (every ? icon('refresh', 16) : '') + '<span class="bdi-tx">' + esc(repeatName(every)) + '</span>', every ? ' is-on' : '') + '</div>' + note; });
    }
    // The grid stands in for these rows of the field list.
    var fields = $('bd-fields');
    if(fields){
      used.forEach(function(id){ var r = fields.querySelector('[data-bd-field="' + id + '"]'); if(r) r.remove(); });
      fields.hidden = !fields.querySelector('[data-bd-field]');
    }
  }
  // ---------- project (hub_projects; optional, any task can belong to one) ----------
  // Loaded once per open and cached; if the table isn't there (older database) the tile stays away.
  var projects = { list: [], loaded: false, loading: false, at: 0 };
  async function loadProjects(){
    if(!db()) return;
    projects.loading = true;
    var res = await safe(db().from('hub_projects').select('id, name, status').neq('status', 'archived').order('name'));
    projects.loading = false; projects.loaded = true; projects.at = Date.now();
    projects.ok = !res.error; projects.list = res.error ? [] : (res.data || []);
    var it = itemById(cur); if(it && $('bdi-top')) paintTiles(it);
  }
  function projTile(it, ed){
    if(!projects.ok) return '';
    var pid = it.project_id || '', on = projects.list.filter(function(x){ return x.id === pid; })[0];
    var name = on ? on.name : '';
    if(!ed) return '<div class="bdi-tilebox" data-bdi-project><div class="bdi-tile is-ro"><span class="bdi-tile-l">Project</span><span class="bdi-tile-v">' + (name ? '<span class="bdi-tx">' + esc(name) + '</span>' : '<span class="bdi-none">None</span>') + '</span></div></div>';
    var opts = '<option value=""' + (pid ? '' : ' selected') + '>No project</option>' + projects.list.filter(function(x){ return x.status === 'active' || x.id === pid; }).map(function(x){
      return '<option value="' + esc(x.id) + '"' + (x.id === pid ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('');
    return '<div class="bdi-tilebox" data-bdi-project><div class="bdi-tile"><span class="bdi-tile-l">Project</span><span class="bdi-tile-v"><select class="bdi-proj-sel" data-bdi-setproj aria-label="Project">' + opts + '</select></span></div></div>';
  }
  async function setProject(id, pid){
    var it = itemById(id); if(!it || !db()) return;
    var prev = it.project_id || null; pid = pid || null;
    if(prev === pid) return;
    it.project_id = pid; if(api) api.repaintItem(id);
    var res = await rpcSet(id, 'project', pid), e = errMsg(res);
    if(e){ var now = itemById(id); if(now) now.project_id = prev; err(friendly('the project', e)); repaintSelf(); return; }
    err(''); afterSave(id);
    if(window.hqWs && window.hqWs.refresh) window.hqWs.refresh();
  }

  function openRepeat(anchor){
    var it = itemById(cur); if(!it || !api || !canEdit(it)) return;
    var now = repeatOf(it);
    var html = '<p class="bd-pop-h">Repeats</p><div class="bd-pick" role="menu">' + REPEATS.map(function(r){
      var on = r[0] === now;
      return '<button type="button" role="menuitemradio" aria-checked="' + on + '" class="bd-pick-opt bdi-rep-opt' + (on ? ' on' : '') + '" data-bdi-every="' + r[0] + '"><span>' + esc(r[1]) + '</span>' + (on ? '<span class="bdi-rep-ck" aria-hidden="true">' + icon('tick', 18) + '</span>' : '') + '</button>';
    }).join('') + '</div>';
    api.openPop(anchor, html, function(pop){
      pop.querySelectorAll('[data-bdi-every]').forEach(function(b){ b.onclick = function(){
        var e = b.getAttribute('data-bdi-every');
        api.closePop();
        setRepeat(it.id, e ? { every: e } : null);
        var t = document.querySelector('#bdi-top [data-bdi-key="repeat"]'); if(t) try{ t.focus({ preventScroll: true }); }catch(x){}
      }; });
      var on = pop.querySelector('.bdi-rep-opt.on'); if(on) setTimeout(function(){ try{ on.focus(); }catch(x){} }, 0);
    });
  }

  // ---------- writes ----------
  function rpcSet(id, field, value){ return safe(db().rpc('hub_board_set', { p_item: id, p_field: field, p_value: value })); }
  // The server's own message, as it is (hub_board_set raises plain English).
  function friendly(what, e){ return 'Couldn’t save ' + what + ': ' + String(e || 'Something went wrong.'); }
  function afterSave(id){ if(api){ api.repaintItem(id); api.notify(); } repaintSelf(); refetchSoon(); }
  async function setOne(id, field, value, what, note){
    var it = itemById(id); if(!it || !db()) return false;
    var prev = it[field] === undefined ? null : it[field];
    if(JSON.stringify(prev) === JSON.stringify(value)) return true;
    pend[id] = pend[id] || {}; pend[id][field] = value;
    it[field] = value;
    if(note) addLocal(note);
    if(api) api.repaintItem(id); repaintSelf();
    var res = await rpcSet(id, field, value), e = errMsg(res);
    if(pend[id] && JSON.stringify(pend[id][field]) === JSON.stringify(value)){ delete pend[id][field]; }
    if(e){
      var now = itemById(id); if(now && JSON.stringify(now[field]) === JSON.stringify(value)) now[field] = prev;
      dropLocal();
      err(friendly(what, e)); if(api) api.repaintItem(id); repaintSelf();
      return false;
    }
    err(''); afterSave(id);
    return true;
  }
  function setRepeat(id, val){
    var ev = val ? val.every : null;
    return setOne(id, 'repeat', val, 'the repeat', { kind: 'repeat', data: { every: ev } });
  }
  function setCover(id, val){ return setOne(id, 'cover', val, 'the cover photo', { kind: 'cover', data: { to: val } }); }
  function repaintSelf(){ var it = itemById(cur), p = $('bd-panel'); if(it && p) paint(p, it, api); }

  // ---------- checklist ----------
  var addVal = '';
  function resetAdd(){ addVal = ''; var a = $('bdi-add'); if(a) a.innerHTML = ''; }
  function tickSvg(){ return '<svg class="bdi-ck" width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7.5l2.6 2.6L11 4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="14"></path></svg>'; }
  function paintChecklist(it){
    var sec = $('bdi-check'); if(!sec) return;
    var steps = checklistOf(it), ed = canEdit(it), info = checklistInfo(it);
    sec.hidden = !ed && !steps.length;
    $('bdi-count').textContent = info ? info.text : '';
    var bar = $('bdi-bar'); bar.hidden = !info; bar.firstChild.style.width = (info ? info.pct : 0) + '%';
    var list = $('bdi-steps');
    if(!(renaming && list.querySelector('.bdi-rename'))){
      renaming = null;
      keepFocus(list, function(){
        list.innerHTML = steps.map(function(s){
          var box = '<span class="bdi-box' + (s.done ? ' is-on' : '') + '">' + tickSvg() + '</span>';
          if(!ed) return '<li class="bdi-step' + (s.done ? ' is-done' : '') + '" data-bdi-step="' + esc(s.id) + '"><span class="bdi-step-main is-ro">' + box + '<span class="bdi-step-t">' + esc(s.t) + '</span><span class="m-sr">' + (s.done ? ', done' : ', not done') + '</span></span></li>';
          return '<li class="bdi-step' + (s.done ? ' is-done' : '') + '" data-bdi-step="' + esc(s.id) + '">' +
            '<button type="button" class="bdi-step-main" role="checkbox" aria-checked="' + s.done + '" data-bdi-tick data-bdi-key="t-' + esc(s.id) + '">' + box + '<span class="bdi-step-t">' + esc(s.t) + '</span></button>' +
            '<button type="button" class="bdi-step-more" data-bdi-more data-bdi-key="m-' + esc(s.id) + '" aria-label="Options for ' + esc(s.t) + '">' + icon('menu-dots', 18) + '</button></li>';
        }).join('');
      });
    }
    var add = $('bdi-add'), full = steps.length >= MAX_STEPS;
    $('bdi-full').hidden = !(ed && full);
    if(!ed || full){ add.innerHTML = ''; return; }
    if(!add.firstChild){
      add.innerHTML = '<button type="button" class="bdi-add-btn" data-bdi-addbtn data-bdi-key="add">' + '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 6v12M6 12h12"></path></svg>' + '<span>Add a step</span></button>';
    }
  }
  function openAdd(){
    var add = $('bdi-add'); if(!add) return;
    add.innerHTML = '<label class="m-sr" for="bdi-add-in">New step</label><div class="bdi-add-row"><span class="bdi-box" aria-hidden="true"></span><input id="bdi-add-in" class="bdi-input" type="text" maxlength="' + MAX_STEP + '" placeholder="Name the step" autocomplete="off" enterkeyhint="done"></div>';
    var inp = $('bdi-add-in'); inp.value = addVal; inp.focus();
    inp.addEventListener('input', function(){ addVal = inp.value; });
    inp.addEventListener('blur', function(){ setTimeout(function(){ if(document.activeElement !== inp && !inp.value.trim() && inp.isConnected){ addVal = ''; add.innerHTML = ''; var it = itemById(cur); if(it) paintChecklist(it); } }, 150); });
  }
  function commit(id, next, note){
    var it = itemById(id); if(!it) return;
    var s = ck[id] || (ck[id] = { server: checklistOf(it), local: [], busy: false, dirty: false });
    if(!s.busy && !s.dirty) s.server = checklistOf(it);
    s.local = clone(next); it.checklist = clone(next); s.dirty = true;
    if(note) addLocal(note);
    paintChecklist(it); mergeActivity();
    if(!s.busy) flush(id);
  }
  // One save at a time per item; changes made while one runs go out together in the next.
  async function flush(id){
    var s = ck[id]; if(!s || !db()) return;
    s.busy = true;
    while(s.dirty){
      s.dirty = false;
      var send = clone(s.local);
      var res = await rpcSet(id, 'checklist', send), e = errMsg(res);
      if(e){
        s.dirty = false; s.busy = false;
        var it = itemById(id); if(it) it.checklist = clone(s.server);
        dropLocal(); err(friendly('the checklist', e));
        if(api) api.repaintItem(id); repaintSelf();
        return;
      }
      s.server = send;
    }
    s.busy = false; err('');
    if(api) api.notify();
    // The card's "2 of 5" bar: repaint the board (and this panel) once nothing is left to send.
    if(api) api.repaintItem(id);
    refetchSoon();
  }
  function stepById(it, sid){ return checklistOf(it).filter(function(s){ return s.id === sid; })[0] || null; }
  function toggleStep(sid, btn){
    var it = itemById(cur); if(!it || !canEdit(it)) return;
    var steps = checklistOf(it), s = steps.filter(function(x){ return x.id === sid; })[0]; if(!s) return;
    s.done = !s.done;
    commit(it.id, steps, { kind: s.done ? 'step_done' : 'step_undone', data: { step: s.t } });
    if(s.done) tickMoment(sid);
  }
  // The tick moment: the check draws itself and the box settles with one small overshoot (GSAP when loaded).
  function tickMoment(sid){
    var row = document.querySelector('#bdi-steps [data-bdi-step="' + (window.CSS && CSS.escape ? CSS.escape(sid) : sid) + '"]'); if(!row || reduced()) return;
    var box = row.querySelector('.bdi-box'), path = row.querySelector('.bdi-ck path');
    if(window.gsap && box && path){
      window.gsap.fromTo(path, { strokeDashoffset: 14 }, { strokeDashoffset: 0, duration: 0.28, ease: 'power2.out', clearProps: 'strokeDashoffset' });
      window.gsap.fromTo(box, { scale: 0.82 }, { scale: 1, duration: 0.34, ease: 'back.out(1.4)', clearProps: 'transform' });
    } else if(box){ box.classList.remove('is-pop'); void box.offsetWidth; box.classList.add('is-pop'); }
  }
  function addStep(text){
    var it = itemById(cur); if(!it || !canEdit(it)) return false;
    var t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_STEP); if(!t) return false;
    var steps = checklistOf(it);
    if(steps.length >= MAX_STEPS){ err('That’s the most steps one item can hold (' + MAX_STEPS + ').'); return false; }
    steps.push({ id: newId(), t: t, done: false });
    commit(it.id, steps, { kind: 'step_added', data: { step: t } });
    return true;
  }
  function startRename(sid){
    var it = itemById(cur); if(!it || !canEdit(it)) return;
    var s = stepById(it, sid); if(!s) return;
    var row = document.querySelector('#bdi-steps [data-bdi-step="' + (window.CSS && CSS.escape ? CSS.escape(sid) : sid) + '"]'); if(!row) return;
    renaming = sid;
    row.innerHTML = '<span class="bdi-box' + (s.done ? ' is-on' : '') + '" aria-hidden="true">' + tickSvg() + '</span><label class="m-sr" for="bdi-ren">Rename step</label><input id="bdi-ren" class="bdi-input bdi-rename" type="text" maxlength="' + MAX_STEP + '" autocomplete="off" enterkeyhint="done">';
    var inp = row.querySelector('input'); inp.value = s.t; inp.focus(); inp.select();
    var finished = false;
    var finish = function(save){
      if(finished) return; finished = true; renaming = null;
      var cur2 = itemById(cur); if(!cur2) return;
      var t = inp.value.replace(/\s+/g, ' ').trim().slice(0, MAX_STEP);
      if(save && t && t !== s.t){
        var steps = checklistOf(cur2); steps.forEach(function(x){ if(x.id === sid) x.t = t; });
        commit(cur2.id, steps, null);
      } else paintChecklist(cur2);
      var b = document.querySelector('#bdi-steps [data-bdi-key="t-' + (window.CSS && CSS.escape ? CSS.escape(sid) : sid) + '"]'); if(b) try{ b.focus({ preventScroll: true }); }catch(e){}
    };
    inp.addEventListener('keydown', function(e){
      if(e.key === 'Enter'){ e.preventDefault(); finish(true); }
      else if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    inp.addEventListener('blur', function(){ finish(true); });
  }
  function moveStep(sid, dir){
    var it = itemById(cur); if(!it) return;
    var steps = checklistOf(it), i = steps.map(function(x){ return x.id; }).indexOf(sid), j = i + dir;
    if(i < 0 || j < 0 || j >= steps.length) return;
    var x = steps[i]; steps[i] = steps[j]; steps[j] = x;
    commit(it.id, steps, null);
  }
  function deleteStep(sid){
    var it = itemById(cur); if(!it) return;
    var steps = checklistOf(it), gone = steps.filter(function(x){ return x.id === sid; })[0], idx = steps.indexOf(gone); if(!gone) return;
    commit(it.id, steps.filter(function(x){ return x.id !== sid; }), null);
    if(api && api.snack) api.snack('Step removed', { action: 'Undo', onAction: function(){
      var now = itemById(it.id); if(!now) return;
      var back = checklistOf(now); if(back.some(function(x){ return x.id === sid; }) || back.length >= MAX_STEPS) return;
      back.splice(Math.min(idx, back.length), 0, gone); commit(it.id, back, null);
    } });
  }
  function stepMenu(sid, anchor){
    var it = itemById(cur); if(!it || !api) return;
    var steps = checklistOf(it), i = steps.map(function(x){ return x.id; }).indexOf(sid); if(i < 0) return;
    var html = '<p class="bd-pop-h">Step</p><div class="bd-pick" role="menu">' +
      '<button type="button" role="menuitem" class="bd-pick-opt bdi-mi" data-bdi-do="ren">' + icon('edit', 18) + '<span>Rename</span></button>' +
      (i > 0 ? '<button type="button" role="menuitem" class="bd-pick-opt bdi-mi" data-bdi-do="up">' + icon('chevron-down', 18).replace('<svg', '<svg style="transform:rotate(180deg)"') + '<span>Move up</span></button>' : '') +
      (i < steps.length - 1 ? '<button type="button" role="menuitem" class="bd-pick-opt bdi-mi" data-bdi-do="down">' + icon('chevron-down', 18) + '<span>Move down</span></button>' : '') +
      '<button type="button" role="menuitem" class="bd-pick-opt bdi-mi is-bad" data-bdi-do="del">' + icon('trash', 18) + '<span>Delete step</span></button></div>';
    api.openPop(anchor, html, function(pop){
      pop.querySelectorAll('[data-bdi-do]').forEach(function(b){ b.onclick = function(){
        var d = b.getAttribute('data-bdi-do'); api.closePop();
        if(d === 'ren') startRename(sid);
        else if(d === 'up' || d === 'down'){ moveStep(sid, d === 'up' ? -1 : 1); var m = document.querySelector('#bdi-steps [data-bdi-key="m-' + (window.CSS && CSS.escape ? CSS.escape(sid) : sid) + '"]'); if(m) try{ m.focus({ preventScroll: true }); }catch(x){} }
        else if(d === 'del'){ deleteStep(sid); var a = document.querySelector('#bdi-add [data-bdi-key="add"]') || $('bdi-add-in'); if(a) try{ a.focus({ preventScroll: true }); }catch(x){} }
      }; });
    });
  }

  // ---------- cover row ----------
  var coverBusy = false;
  function paintCover(it){
    var sec = $('bdi-cover'); if(!sec) return;
    var ed = canEdit(it), c = it.cover, path = coverPath(it), auto = c == null || c === '';
    if(!ed && !path){ sec.hidden = true; sec.innerHTML = ''; return; }
    sec.hidden = false;
    var sub = c === 'none' ? 'No photo on the card' : auto ? (path ? 'Automatic: the newest photo in the updates' : 'Automatic: the newest photo in the updates. None yet.') : 'Chosen photo';
    var u = path ? signedUrl(path) : '';
    var thumb = path ? '<a class="bdi-cover-th" data-bdi-cover-a target="_blank" rel="noopener"' + (u ? ' href="' + esc(u) + '"' : '') + '><img alt="Cover photo" data-bdi-cover-img' + (u ? ' src="' + esc(u) + '"' : '') + ' decoding="async"></a>'
      : '<span class="bdi-cover-th is-empty" aria-hidden="true">' + icon('camera', 22) + '</span>';
    var btns = '';
    if(ed){
      btns = '<div class="bdi-cover-acts"><button type="button" class="bdi-btn" data-bdi-upload data-bdi-key="up"' + (coverBusy ? ' disabled aria-busy="true"' : '') + '>' + icon('camera', 18) + '<span>' + (coverBusy ? 'Uploading…' : 'Upload a cover') + '</span></button>' +
        (c !== 'none' && path ? '<button type="button" class="bdi-btn is-quiet" data-bdi-cover-none data-bdi-key="none">Remove photo</button>' : '') +
        (!auto ? '<button type="button" class="bdi-btn is-quiet" data-bdi-cover-auto data-bdi-key="auto">Automatic</button>' : '') +
        '<input type="file" id="bdi-cover-file" accept="image/*" hidden></div>';
    }
    keepFocus(sec, function(){
      sec.innerHTML = '<div class="bdi-sec-head"><h3 id="bdi-cover-h" class="bdi-h">Cover photo</h3></div><div class="bdi-cover-row">' + thumb + '<p class="bdi-cover-sub">' + esc(sub) + '</p></div>' + btns;
    });
    if(path && !u) signUrls([path]).then(function(m){
      if(!m[path]) return;
      var img = sec.querySelector('[data-bdi-cover-img]'), a = sec.querySelector('[data-bdi-cover-a]');
      if(img){ img.src = m[path]; } if(a) a.href = m[path];
    });
  }
  async function uploadCover(file){
    var it = itemById(cur); if(!it || !canEdit(it) || !file || coverBusy || !db()) return;
    if(!/^image\//.test(file.type || '') && !/\.(heic|heif)$/i.test(file.name || '')){ err((file.name || 'That file') + ' isn’t a photo.'); return; }
    coverBusy = true; paintCover(it); err('');
    var r = api && api.shrink ? await api.shrink(file) : { blob: file, type: file.type || 'image/jpeg' };
    var ext = r.type === 'image/jpeg' ? 'jpg' : ((String(file.name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg');
    var path = String(it.id).toLowerCase() + '/cover-' + Date.now() + '.' + ext;
    var res = await safe(db().storage.from(BUCKET).upload(path, r.blob, { contentType: r.type, upsert: false, cacheControl: '3600' }));
    var e = errMsg(res);
    if(e){ coverBusy = false; err('Couldn’t upload the photo: ' + e.replace(/\.?\s*$/, '') + '. Check your signal, then try again.'); var n = itemById(it.id); if(n) paintCover(n); return; }
    try{ signed[path] = { url: URL.createObjectURL(r.blob), until: Date.now() + 36e5, local: true }; }catch(x){}
    var old = it.cover;
    coverBusy = false;
    var ok = await setCover(it.id, path);
    if(!ok){ safe(db().storage.from(BUCKET).remove([path])); return; }
    // An uploaded cover nobody points at any more is removed (comment photos are never touched).
    if(typeof old === 'string' && /\/cover-\d+\.[a-z0-9]+$/i.test(old) && old !== path) safe(db().storage.from(BUCKET).remove([old]));
    if(api && api.snack) api.snack('Cover photo set');
  }

  // ---------- activity ----------
  function subscribe(){
    if(subscribed || !window.HubDB || typeof window.HubDB.subscribe !== 'function') return;
    subscribed = true;
    try{ window.HubDB.subscribe('hub_board_activity', function(){ if(cur && $('bd-panel') && !$('bd-panel').hidden) refetchSoon(); }); }catch(e){}
  }
  function queueActivity(){ clearTimeout(act.timer); act.timer = setTimeout(loadActivity, act.rows.length || act.off ? 250 : 0); }
  function refetchSoon(){ clearTimeout(act.timer); act.timer = setTimeout(loadActivity, 300); }
  async function loadActivity(){
    var id = cur; if(!id || !db()) return;
    var res = await safe(db().from('hub_board_activity').select('id,item_id,actor,actor_name,kind,data,created_at').eq('item_id', id).order('created_at', { ascending: false }).limit(200));
    if(cur !== id) return;
    if(res.error){ act.off = true; act.rows = []; act.local = []; }
    else { act.off = false; act.rows = (Array.isArray(res.data) ? res.data : []).reverse(); act.local = []; }
    paintActHead(); mergeActivity();
  }
  function addLocal(n){ if(act.off || !cur) return; act.local.push({ id: 'local-' + newId(), local: true, actor: me(), kind: n.kind, data: n.data, created_at: new Date().toISOString() }); mergeActivity(); }
  function dropLocal(){ act.local = []; mergeActivity(); }
  function nameOf(row){
    if(row.actor && row.actor === me()) return 'You';
    if(row.actor_name) return firstName(row.actor_name);
    var s = row.actor && staffBy(row.actor); if(s) return firstName(s.display_name);
    return row.actor ? 'Someone' : 'Hero HQ';
  }
  function labelName(builtinKey, v){
    if(v == null || v === '') return '';
    var col = cols().filter(function(c){ return c.builtin === builtinKey; })[0], l = col && labelOf(col, v);
    return l ? (l.name || '') : String(v);
  }
  function groupName(v){ var g = (bstate().groups || []).filter(function(x){ return x.id === v; })[0]; return g ? g.name : String(v || ''); }
  function q(s){ return '“' + s + '”'; }
  // [text, tone] for one activity row. Unknown kinds say "updated this".
  function describe(row){
    var d = row.data && typeof row.data === 'object' ? row.data : {}, to = d.to, from = d.from;
    switch(row.kind){
      case 'created': return [d.repeat ? 'added this as the next repeat' : 'made this item' + (d.section ? ' in ' + d.section : ''), 'grey'];
      case 'title': return [to ? 'renamed this to ' + q(to) : 'renamed this', 'grey'];
      case 'moved': return [to ? 'moved this to ' + groupName(to) : 'moved this', 'warn'];
      case 'status': return [to ? 'set the status to ' + labelName('status', to) : 'cleared the status', 'warn'];
      case 'priority': return [to ? 'set the priority to ' + labelName('priority', to) : 'cleared the priority', 'warn'];
      case 'due': return [ymd(to) ? 'set the due date to ' + fmtDay(to) : 'cleared the due date', 'info'];
      case 'done': return ['marked this done', 'ok'];
      case 'undone': return ['marked this not done' + (to ? ' (' + labelName('status', to) + ')' : ''), 'grey'];
      case 'step_done': return ['ticked ' + (d.step || 'a step'), 'ok'];
      case 'step_undone': return ['unticked ' + (d.step || 'a step'), 'grey'];
      case 'step_added': return ['added the step ' + q(d.step || ''), 'blue'];
      case 'repeat': { var e = d.every !== undefined ? d.every : (to && to.every !== undefined ? to.every : to); return [e ? 'set it to repeat ' + repeatName(e).toLowerCase() : 'stopped it repeating', 'blue']; }
      case 'cover': return [to === 'none' ? 'removed the cover photo' : to ? 'chose a cover photo' : 'set the cover back to automatic', 'blue'];
      default: return ['updated this', 'grey'];
    }
  }
  function noteHtml(row){
    var x = describe(row);
    return '<div class="bdi-note" data-bdi-note="' + esc(row.id) + '" data-t="' + esc(row.created_at || '') + '">' +
      '<span class="bdi-note-ic" aria-hidden="true"><span class="bdi-note-dot is-' + x[1] + '"></span></span>' +
      '<span class="bdi-note-tx"><b>' + esc(nameOf(row)) + '</b> ' + esc(x[0]) + '</span>' +
      '<time class="bdi-note-when" datetime="' + esc(row.created_at || '') + '">' + esc(ago(row.created_at)) + '</time></div>';
  }
  function paintActHead(){
    var h = document.querySelector('#bd-panel .bd-updates-h'); if(!h) return;
    var head = $('bdi-acthead');
    if(!head){
      head = document.createElement('div'); head.id = 'bdi-acthead'; head.className = 'bdi-acthead';
      h.parentNode.insertBefore(head, h); head.appendChild(h); h.id = 'bdi-act-h';
      var seg = document.createElement('div'); seg.className = 'bdi-seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Show');
      seg.innerHTML = '<button type="button" data-bdi-mode="all" data-bdi-key="all">All</button><button type="button" data-bdi-mode="com" data-bdi-key="com">Comments</button>';
      head.appendChild(seg);
    }
    h.textContent = act.off ? 'Updates' : 'Activity';
    var sg = head.querySelector('.bdi-seg'); sg.hidden = act.off;
    sg.querySelectorAll('[data-bdi-mode]').forEach(function(b){ b.setAttribute('aria-pressed', String(b.getAttribute('data-bdi-mode') === mode)); });
    var box = $('bd-comments'); if(box) box.classList.toggle('bdi-only-com', mode === 'com' && !act.off);
  }
  // Puts the history lines between the comment bubbles, by time.
  function mergeActivity(){
    var box = $('bd-comments'); if(!box || !cur) return;
    box.querySelectorAll('.bdi-note').forEach(function(n){ n.remove(); });
    var rows = act.off ? [] : act.rows.concat(act.local);
    var arts = [].slice.call(box.querySelectorAll('[data-bd-comment]')).map(function(a){ var t = a.querySelector('time'); return { el: a, t: Date.parse((t && t.getAttribute('datetime')) || '') || 0 }; });
    var empty = box.querySelector('.bd-no-comments');
    rows.forEach(function(r){
      var t = Date.parse(r.created_at || '') || 0, before = arts.filter(function(a){ return a.t > t; })[0];
      var w = document.createElement('div'); w.innerHTML = noteHtml(r); var n = w.firstChild;
      if(before) box.insertBefore(n, before.el); else if(empty) box.insertBefore(n, empty); else box.appendChild(n);
    });
    if(empty) empty.hidden = !!rows.length && mode !== 'com';
    box.classList.toggle('bdi-only-com', mode === 'com' && !act.off);
  }
  // Hook from boards.js paintComments: avatar colours, "Use as cover" under each photo, then the history lines.
  function comments(box, itemId, a){
    api = a || api; if(!box || !itemId) return;
    setCur(itemId);
    var it = itemById(itemId), ed = canEdit(it);
    var byId = {}; (bstate().comments || []).forEach(function(c){ byId[c.id] = c; });
    box.querySelectorAll('[data-bd-comment]').forEach(function(art){
      var c = byId[art.getAttribute('data-bd-comment')], av = art.querySelector('.bd-av');
      if(c && av){ av.classList.add('bdi-av'); av.style.background = avColor(c.author); }
      if(!ed) return;
      art.querySelectorAll('a.bd-photo').forEach(function(ph){
        if(ph.parentNode.classList.contains('bdi-ph')) return;
        var path = ph.getAttribute('data-bd-path'), wrap = document.createElement('div'); wrap.className = 'bdi-ph';
        ph.parentNode.insertBefore(wrap, ph); wrap.appendChild(ph);
        var b = document.createElement('button'); b.type = 'button'; b.className = 'bdi-usecover'; b.setAttribute('data-bdi-path', path);
        wrap.appendChild(b);
      });
    });
    if(it) useCoverState(it);
    mergeActivity();
  }
  function useCoverState(it){
    document.querySelectorAll('#bd-comments .bdi-usecover[data-bdi-path]').forEach(function(b){
      var on = it.cover === b.getAttribute('data-bdi-path');
      b.classList.toggle('is-on', on); b.disabled = on; b.textContent = on ? 'Cover' : 'Use as cover';
      if(on) b.removeAttribute('data-bdi-usecover'); else b.setAttribute('data-bdi-usecover', b.getAttribute('data-bdi-path'));
    });
  }
  function close(){ clearTimeout(act.timer); renaming = null; addVal = ''; cur = null; var a = $('bdi-add'); if(a) a.innerHTML = ''; }

  // ---------- events (inside #bd-panel) ----------
  function onClick(e){
    var t = e.target.closest('button'); if(!t || !cur) return;
    var row = t.closest('[data-bdi-step]'), sid = row && row.getAttribute('data-bdi-step');
    if(t.hasAttribute('data-bdi-repeat')) openRepeat(t);
    else if(t.hasAttribute('data-bdi-tick') && sid) toggleStep(sid, t);
    else if(t.hasAttribute('data-bdi-more') && sid) stepMenu(sid, t);
    else if(t.hasAttribute('data-bdi-addbtn')) openAdd();
    else if(t.hasAttribute('data-bdi-upload')){ var f = $('bdi-cover-file'); if(f) f.click(); }
    else if(t.hasAttribute('data-bdi-cover-none')) setCover(cur, 'none');
    else if(t.hasAttribute('data-bdi-cover-auto')) setCover(cur, null);
    else if(t.hasAttribute('data-bdi-usecover')){ var p = t.getAttribute('data-bdi-usecover'); setCover(cur, p).then(function(ok){ if(ok && api && api.snack) api.snack('Cover photo set'); }); }
    else if(t.hasAttribute('data-bdi-mode')){
      mode = t.getAttribute('data-bdi-mode') === 'com' ? 'com' : 'all';
      try{ localStorage.setItem('hq-bd-actmode', mode); }catch(x){}
      paintActHead(); mergeActivity();
    }
  }
  function onKey(e){
    var t = e.target;
    if(t.id === 'bdi-add-in'){
      if(e.key === 'Enter'){ e.preventDefault(); if(addStep(t.value)){ t.value = ''; addVal = ''; var it = itemById(cur); if(it && checklistOf(it).length >= MAX_STEPS){ $('bdi-add').innerHTML = ''; } else t.focus(); } }
      else if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); addVal = ''; $('bdi-add').innerHTML = ''; var i2 = itemById(cur); if(i2) paintChecklist(i2); var b = document.querySelector('#bdi-add [data-bdi-addbtn]'); if(b) b.focus(); }
    } else if(e.key === 'F2' && t.hasAttribute && t.hasAttribute('data-bdi-tick')){
      var r = t.closest('[data-bdi-step]'); if(r){ e.preventDefault(); startRename(r.getAttribute('data-bdi-step')); }
    }
  }
  function onChange(e){
    var t = e.target;
    if(t.hasAttribute && t.hasAttribute('data-bdi-setproj')){ setProject(cur, t.value); return; }
    if(t.id === 'bdi-cover-file'){ var f = (t.files || [])[0]; t.value = ''; if(f) uploadCover(f); }
  }

  // ---------- data-only functions for the React item panel (src/boards) ----------
  // Raw hub_board_set for checklist / repeat / cover / project; resolves '' or the server's message.
  async function setRaw(id, field, value){ if(!db()) return 'Not connected.'; var res = await rpcSet(id, field, value); var e = errMsg(res); if(!e){ var it = itemById(id); if(it){ if(field === 'project') it.project_id = value; else it[field] = value; } } return e; }
  // History lines for one item, oldest first; { off: true } when the table isn't there.
  async function activityOf(id){
    if(!db()) return { off: true, rows: [] };
    var res = await safe(db().from('hub_board_activity').select('id,item_id,actor,actor_name,kind,data,created_at').eq('item_id', id).order('created_at', { ascending: false }).limit(200));
    if(res.error) return { off: true, rows: [] };
    return { off: false, rows: (Array.isArray(res.data) ? res.data : []).reverse() };
  }
  async function projectList(){
    if(!db()) return { ok: false, list: [] };
    var res = await safe(db().from('hub_projects').select('id, name, status').neq('status', 'archived').order('name'));
    return { ok: !res.error, list: res.error ? [] : (res.data || []) };
  }
  // Uploads a cover photo and points the item at it; removes the old uploaded cover. Resolves '' or the error.
  async function uploadCoverData(id, file){
    var it = itemById(id); if(!it || !file || !db()) return 'That item is gone.';
    if(!/^image\//.test(file.type || '') && !/\.(heic|heif)$/i.test(file.name || '')) return (file.name || 'That file') + ' isn’t a photo.';
    var sh = window.hqBoards && window.hqBoards.data && window.hqBoards.data.shrink;
    var r = sh ? await sh(file) : { blob: file, type: file.type || 'image/jpeg' };
    var ext = r.type === 'image/jpeg' ? 'jpg' : ((String(file.name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg');
    var path = String(it.id).toLowerCase() + '/cover-' + Date.now() + '.' + ext;
    var res = await safe(db().storage.from(BUCKET).upload(path, r.blob, { contentType: r.type, upsert: false, cacheControl: '3600' }));
    var e = errMsg(res);
    if(e) return 'Couldn’t upload the photo: ' + e.replace(/\.?\s*$/, '') + '. Check your signal, then try again.';
    try{ signed[path] = { url: URL.createObjectURL(r.blob), until: Date.now() + 36e5, local: true }; }catch(x){}
    var old = it.cover;
    var e2 = await setRaw(it.id, 'cover', path);
    if(e2){ safe(db().storage.from(BUCKET).remove([path])); return 'Couldn’t save the cover photo: ' + e2; }
    if(typeof old === 'string' && /\/cover-\d+\.[a-z0-9]+$/i.test(old) && old !== path) safe(db().storage.from(BUCKET).remove([old]));
    return '';
  }

  window.hqBoardsItem = {
    // for the React item panel
    setRaw: setRaw, activityOf: activityOf, projectList: projectList, uploadCover: uploadCoverData,
    describe: function(row){ return describe(row); }, actorName: function(row){ return nameOf(row); }, ago: ago, fmtLong: fmtLong, dueOf: dueOf, isDone: isDone, avColor: avColor, MAX_STEPS: MAX_STEPS, MAX_STEP: MAX_STEP,
    // hooks called by js/boards.js
    paint: paint, comments: comments, close: close,
    // for the board's cards
    coverPath: coverPath, coverUrl: coverUrl, signedUrl: signedUrl, signUrls: signUrls,
    checklistOf: checklistOf, checklistInfo: checklistInfo,
    repeatOf: repeatOf, repeatLabel: repeatLabel, repeatName: repeatName, nextDue: nextDue, REPEATS: REPEATS,
    describeActivity: function(row){ return row ? nameOf(row) + ' ' + describe(row)[0] : ''; }
  };
})();
