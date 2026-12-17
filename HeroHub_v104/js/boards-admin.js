// Hero HQ Boards: board settings (owner only). Rename the board; add, rename, recolour, reorder and delete sections;
// add, rename, hide, reorder and delete columns; edit the labels of label / dropdown columns (Status labels carry
// "counts as done").
//
// Writes go straight to the tables; the database only lets the board's owner change them (RLS): hub_boards.name,
// hub_board_groups and hub_board_columns insert / update / delete. A column's type can't be changed (delete and add a
// new one). The pinned From others section (kind 'inbox') can't be renamed, deleted or moved, and always shows first.
// Deleting a section first moves its items to the first other normal section with hub_board_move, one by one, and
// stops (nothing deleted) if the server refuses one. Built-in columns (status, priority, due, notes) can be renamed and
// hidden, not deleted. Deleting a label leaves items that used it showing an empty cell.
// Opened from the "Board settings" button that js/boards.js shows to the owner. Styles: css/boards.css (.bda-*).
(function(){
  'use strict';
  var TYPES = [['text', 'Text'], ['longtext', 'Long text'], ['label', 'Label'], ['dropdown', 'Dropdown'], ['person', 'Person'], ['date', 'Date'], ['daterange', 'Date range'], ['number', 'Number'], ['checkbox', 'Checkbox'], ['link', 'Link']];
  var BUILTIN = { status: 'Status', priority: 'Priority', due: 'Due date', notes: 'Notes' };
  var COLORS = ['#579bfc', '#00c875', '#a25ddc', '#fdab3d', '#e2445c', '#037f4c', '#ff642e', '#9d50dd', '#66ccff', '#bb3354', '#784bd1', '#ffcb00'];
  var esc = function(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var icon = function(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; };
  function $(id){ return document.getElementById(id); }
  function B(){ return window.hqBoards; }
  function st(){ return B().state; }
  function db(){ return window.HubDB.client; }
  function safe(p){ return Promise.resolve(p).then(function(r){ return r || { data: null, error: null }; }, function(e){ return { data: null, error: { message: (e && e.message) || 'Could not reach the server.' } }; }); }
  function errMsg(res){ return res && res.error ? (res.error.message || 'Something went wrong') : ''; }
  function hex(c){ c = String(c || ''); if(/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase(); if(/^#[0-9a-f]{3}$/i.test(c)) return ('#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]).toLowerCase(); return '#757575'; }
  function uuid(){ return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c){ var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
  // Same order as js/boards.js: pos, then created_at, then id.
  function byPos(a, b){ return (Number(a.pos) || 0) - (Number(b.pos) || 0) || String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id)); }
  function board(){ return st().current; }
  function inbox(){ return st().groups.filter(function(g){ return g.kind === 'inbox'; })[0] || null; }
  function normals(){ return st().groups.filter(function(g){ return g.kind !== 'inbox'; }).sort(byPos); }
  function cols(){ return st().columns.slice().sort(byPos); }
  function colById(id){ return st().columns.filter(function(c){ return c.id === id; })[0] || null; }
  function itemsOfGroup(id){ return st().items.filter(function(i){ return i.group_id === id; }).sort(byPos); }
  // pos for moving list[i] one place up (-1) or down (+1): halfway between the two it lands between.
  function stepPos(list, i, dir){
    var a = list[i + dir], b = list[i + 2 * dir]; if(!a) return null;
    if(!b) return (Number(a.pos) || 0) + dir;
    // Positions worn too close together: go to that end of the list instead.
    if(Math.abs((Number(a.pos) || 0) - (Number(b.pos) || 0)) < 1e-9){ var ps = list.map(function(x){ return Number(x.pos) || 0; }); return dir > 0 ? Math.max.apply(null, ps) + 1 : Math.min.apply(null, ps) - 1; }
    return ((Number(a.pos) || 0) + (Number(b.pos) || 0)) / 2;
  }

  var tab = 'board', err = '', labelsFor = null, draft = null, busy = false, queue = [], newGroup = '', newCol = '', newType = 'text';

  // ---------- dialog ----------
  function open(){
    if(!B() || !board() || !B().isOwner()) return;
    if(document.documentElement.classList.contains('hq-rboards') && window.hqBoardsUI){ window.hqBoardsUI.settings(); return; }
    var d = $('bda');
    if(!d){
      d = document.createElement('div'); d.id = 'bda'; d.className = 'sa-dialog bd-dialog bda'; d.hidden = true;
      document.body.appendChild(d);
      d.addEventListener('click', onClick);
      d.addEventListener('change', onChange);
      d.addEventListener('input', onInput);
      d.addEventListener('keydown', onKey);
      d.addEventListener('mousedown', function(e){ if(e.target === d) close(); });
    }
    err = ''; labelsFor = null; draft = null;
    paint();
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var t = d.querySelector('[data-bda-tab].on'); if(t) t.focus(); }, 30);
  }
  function close(){
    var d = $('bda'); if(!d || d.hidden) return;
    d.hidden = true; labelsFor = null; draft = null;
    if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open');
    var b = document.querySelector('#boards-root [data-bd-settings]'); if(b) b.focus();
  }
  function setErr(m){ err = m || ''; var e = $('bda-err'); if(e){ e.textContent = err; e.hidden = !err; } }
  function paint(){
    var d = $('bda'); if(!d || !board()) return;
    var keep = focusKey();
    var tabs = [['board', 'Board'], ['sections', 'Sections'], ['columns', 'Columns']];
    d.innerHTML = '<div class="sa-dialog-card bda-card" role="dialog" aria-modal="true" aria-labelledby="bda-h">' +
      '<div class="sa-dialog-head"><h5 id="bda-h">Board settings</h5><span class="bda-saving" id="bda-saving" role="status"' + (busy ? '' : ' hidden') + '>Saving\u2026</span><button type="button" class="m-icon-btn" aria-label="Close" data-bda-close>' + icon('x', 22) + '</button></div>' +
      '<div class="bda-tabs" role="tablist" aria-label="Settings">' + tabs.map(function(t){
        var on = tab === t[0];
        return '<button type="button" role="tab" id="bda-tab-' + t[0] + '" aria-controls="bda-panel" aria-selected="' + on + '" tabindex="' + (on ? 0 : -1) + '" class="bda-tab' + (on ? ' on' : '') + '" data-bda-tab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="sa-dialog-body bda-body" id="bda-panel" role="tabpanel" aria-labelledby="bda-tab-' + tab + '">' +
        '<p class="bd-err" id="bda-err" role="alert"' + (err ? '' : ' hidden') + '>' + esc(err) + '</p>' +
        (tab === 'board' ? boardHtml() : tab === 'sections' ? sectionsHtml() : columnsHtml()) +
      '</div></div>';
    restoreFocus(keep);
  }
  // Keep focus on the same control across a repaint (rows are matched by their id).
  function focusKey(){
    var a = document.activeElement, d = $('bda'); if(!a || !d || !d.contains(a)) return null;
    var row = a.closest('[data-bda-group],[data-bda-col],[data-bda-label]');
    var cls = [].filter.call(a.classList || [], function(c){ return /^bda-/.test(c); })[0];
    return { id: a.id, row: row ? row.outerHTML.match(/data-bda-(group|col|label)="([^"]*)"/).slice(1) : null, cls: cls, act: a.getAttribute('data-bda-act'), tab: a.getAttribute('data-bda-tab') };
  }
  function restoreFocus(k){
    if(!k) return;
    var d = $('bda'), el = null;
    if(k.id) el = $(k.id);
    else if(k.row){
      var r = d.querySelector('[data-bda-' + k.row[0] + '="' + k.row[1] + '"]');
      if(r) el = (k.act && r.querySelector('[data-bda-act="' + k.act + '"]')) || (k.cls && r.querySelector('.' + k.cls)) || null;
      if(!el && r) el = r.querySelector('input, button');
    } else if(k.tab) el = d.querySelector('[data-bda-tab="' + k.tab + '"]');
    if(el) try{ el.focus({ preventScroll: true }); }catch(e){}
  }
  function rowBtns(kind, i, n, canDel, extra){
    return '<span class="bda-acts">' + (extra || '') +
      (i > 0 ? '<button type="button" class="m-icon-btn bda-ib" data-bda-act="up" aria-label="Move up">' + icon('chevron-right', 18) + '</button>' : '<span class="bda-ib-sp"></span>') +
      (i < n - 1 ? '<button type="button" class="m-icon-btn bda-ib" data-bda-act="down" aria-label="Move down">' + icon('chevron-right', 18) + '</button>' : '<span class="bda-ib-sp"></span>') +
      (canDel ? '<button type="button" class="m-icon-btn bda-ib bda-del" data-bda-act="delete" aria-label="Delete ' + kind + '">' + icon('trash', 18) + '</button>' : '<span class="bda-ib-sp"></span>') + '</span>';
  }
  function boardHtml(){
    var b = board();
    return '<div class="bda-field"><label for="bda-name">Board name</label><div class="bda-inline"><input type="text" id="bda-name" maxlength="60" value="' + esc(b.name || '') + '" autocomplete="off"><button type="button" class="btn-primary" id="bda-name-save">Save</button></div>' +
      '<p class="bda-help">Everyone in management sees this name in the board switcher.</p></div>';
  }
  function sectionsHtml(){
    var inb = inbox(), list = normals(), h = '<p class="bda-help">From others is pinned to the top: items other managers send you land there.</p><div class="bda-list" role="list">';
    if(inb) h += '<div class="bda-row is-pinned" role="listitem" data-bda-group="' + esc(inb.id) + '">' +
      '<input type="color" class="bda-gcolor" value="' + hex(inb.color) + '" aria-label="Colour for From others">' +
      '<span class="bda-name-ro">' + esc(inb.name || 'From others') + '</span><span class="bda-tag">' + icon('pin', 14) + 'Pinned</span>' +
      '<span class="bda-count">' + count(itemsOfGroup(inb.id).length) + '</span><span class="bda-acts"><span class="bda-ib-sp"></span><span class="bda-ib-sp"></span><span class="bda-ib-sp"></span></span></div>';
    list.forEach(function(g, i){
      h += '<div class="bda-row" role="listitem" data-bda-group="' + esc(g.id) + '">' +
        '<input type="color" class="bda-gcolor" value="' + hex(g.color) + '" aria-label="Colour for ' + esc(g.name) + '">' +
        '<input type="text" class="bda-gname" maxlength="60" value="' + esc(g.name) + '" aria-label="Section name" autocomplete="off">' +
        '<span class="bda-count">' + count(itemsOfGroup(g.id).length) + '</span>' + rowBtns('section', i, list.length, true) + '</div>';
    });
    return h + '</div><div class="bda-add"><label class="m-sr" for="bda-new-group">New section name</label><input type="text" id="bda-new-group" maxlength="60" placeholder="New section, e.g. Waiting on ⏳" autocomplete="off" value="' + esc(newGroup) + '"><button type="button" class="btn-secondary" id="bda-add-group">' + icon('plus', 18) + '<span>Add section</span></button></div>';
  }
  function count(n){ return n + (n === 1 ? ' item' : ' items'); }
  function typeName(t){ var x = TYPES.filter(function(y){ return y[0] === t; })[0]; return x ? x[1] : t; }
  function columnsHtml(){
    var list = cols(), h = '<p class="bda-help">Built-in columns can be renamed or hidden but not deleted. A column’s type can’t change: add a new column instead.</p><div class="bda-list" role="list">';
    list.forEach(function(c, i){
      var lab = c.type === 'label' || c.type === 'dropdown';
      h += '<div class="bda-row" role="listitem" data-bda-col="' + esc(c.id) + '">' +
        '<input type="text" class="bda-ctitle" maxlength="40" value="' + esc(c.title) + '" aria-label="Column name" autocomplete="off">' +
        '<span class="bda-type">' + esc(typeName(c.type)) + (c.builtin ? '<span class="bda-tag">Built-in</span>' : '') + '</span>' +
        '<label class="bda-show"><input type="checkbox" class="bda-chide"' + (c.hidden ? '' : ' checked') + '><span>Show</span></label>' +
        rowBtns('column', i, list.length, !c.builtin, lab ? '<button type="button" class="btn-secondary bda-lbtn' + (labelsFor === c.id ? ' on' : '') + '" data-bda-act="labels" aria-expanded="' + (labelsFor === c.id) + '">Labels</button>' : '') + '</div>';
      if(labelsFor === c.id) h += labelsHtml(c);
    });
    return h + '</div><div class="bda-add"><label class="m-sr" for="bda-new-col">New column name</label><input type="text" id="bda-new-col" maxlength="40" placeholder="New column name" autocomplete="off" value="' + esc(newCol) + '">' +
      '<label class="m-sr" for="bda-new-type">Type</label><select id="bda-new-type">' + TYPES.map(function(t){ return '<option value="' + t[0] + '"' + (t[0] === newType ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') + '</select>' +
      '<button type="button" class="btn-secondary" id="bda-add-col">' + icon('plus', 18) + '<span>Add column</span></button></div>';
  }
  function usage(c, id){
    return st().items.filter(function(it){ var v = (it.vals || {})[c.id]; return Array.isArray(v) ? v.indexOf(id) >= 0 : v === id; }).length;
  }
  function labelsHtml(c){
    var status = c.builtin === 'status';
    return '<div class="bda-labels" id="bda-labels" role="group" aria-label="Labels for ' + esc(c.title) + '"><div class="bda-lrows">' + draft.map(function(l, i){
      var n = usage(c, l.id);
      return '<div class="bda-lrow" data-bda-label="' + esc(l.id) + '">' +
        '<input type="color" class="bda-lcolor" value="' + hex(l.color) + '" aria-label="Colour">' +
        '<input type="text" class="bda-lname" maxlength="40" value="' + esc(l.name || '') + '" aria-label="Label name" autocomplete="off" style="--bd-c:' + hex(l.color) + '">' +
        (status ? '<label class="bda-done"><input type="checkbox" class="bda-ldone"' + (l.done ? ' checked' : '') + '><span>Counts as done</span></label>' : '') +
        '<span class="bda-count">' + (n ? count(n) : '') + '</span>' + rowBtns('label', i, draft.length, true) + '</div>';
    }).join('') + '</div>' +
    (status ? '<p class="bda-help">An item with a “counts as done” status tells whoever sent it, and check-ins leave it alone.</p>' : '') +
    '<p class="bda-help">Deleting a label used by items leaves those cells empty.</p>' +
    '<div class="bda-lfoot"><button type="button" class="btn-secondary" id="bda-add-label">' + icon('plus', 18) + '<span>Add label</span></button><span class="bda-grow"></span>' +
    '<button type="button" class="btn-secondary" id="bda-labels-cancel">Cancel</button><button type="button" class="btn-primary" id="bda-labels-save">Save labels</button></div></div>';
  }

  // ---------- events ----------
  function onKey(e){
    var t = e.target;
    if(e.key === 'Escape'){ if(!$('bda-confirm') || $('bda-confirm').hidden){ e.stopPropagation(); close(); } return; }
    if(e.key === 'Enter'){
      if(t.id === 'bda-name'){ e.preventDefault(); saveName(); }
      else if(t.id === 'bda-new-group'){ e.preventDefault(); addGroup(); }
      else if(t.id === 'bda-new-col'){ e.preventDefault(); addColumn(); }
      else if(t.classList.contains('bda-gname') || t.classList.contains('bda-ctitle')){ e.preventDefault(); t.blur(); }
    }
    if(t.getAttribute('role') === 'tab' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')){
      var all = [].slice.call($('bda').querySelectorAll('[role=tab]')), i = all.indexOf(t), n = all[(i + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
      e.preventDefault(); tab = n.getAttribute('data-bda-tab'); labelsFor = null; draft = null; paint(); var nb = $('bda').querySelector('[data-bda-tab="' + tab + '"]'); if(nb) nb.focus();
    }
  }
  function onInput(e){
    var t = e.target, lr = t.closest('[data-bda-label]');
    if(t.id === 'bda-new-group') newGroup = t.value;
    if(t.id === 'bda-new-col') newCol = t.value;
    if(lr && draft){
      var l = draft.filter(function(x){ return x.id === lr.getAttribute('data-bda-label'); })[0]; if(!l) return;
      if(t.classList.contains('bda-lname')) l.name = t.value;
      if(t.classList.contains('bda-lcolor')){ l.color = hex(t.value); var nm = lr.querySelector('.bda-lname'); if(nm) nm.style.setProperty('--bd-c', l.color); }
    }
  }
  function onChange(e){
    var t = e.target, gr = t.closest('[data-bda-group]'), cr = t.closest('[data-bda-col]'), lr = t.closest('[data-bda-label]');
    if(t.id === 'bda-new-type'){ newType = t.value; return; }
    if(lr && draft){ var l = draft.filter(function(x){ return x.id === lr.getAttribute('data-bda-label'); })[0]; if(l && t.classList.contains('bda-ldone')) l.done = t.checked; return; }
    if(gr && t.classList.contains('bda-gname')) renameGroup(gr.getAttribute('data-bda-group'), t);
    else if(gr && t.classList.contains('bda-gcolor')) write('hub_board_groups', gr.getAttribute('data-bda-group'), { color: hex(t.value) }, t);
    else if(cr && t.classList.contains('bda-ctitle')) renameColumn(cr.getAttribute('data-bda-col'), t);
    else if(cr && t.classList.contains('bda-chide')) write('hub_board_columns', cr.getAttribute('data-bda-col'), { hidden: !t.checked }, t);
  }
  function onClick(e){
    var t = e.target.closest('button'); if(!t) return;
    var gr = t.closest('[data-bda-group]'), cr = t.closest('[data-bda-col]'), lr = t.closest('[data-bda-label]'), act = t.getAttribute('data-bda-act');
    if(t.hasAttribute('data-bda-close')) close();
    else if(t.hasAttribute('data-bda-tab')){ tab = t.getAttribute('data-bda-tab'); labelsFor = null; draft = null; setErr(''); paint(); }
    else if(t.id === 'bda-name-save') saveName();
    else if(t.id === 'bda-add-group') addGroup();
    else if(t.id === 'bda-add-col') addColumn();
    else if(t.id === 'bda-add-label') addLabel();
    else if(t.id === 'bda-labels-save') saveLabels();
    else if(t.id === 'bda-labels-cancel'){ labelsFor = null; draft = null; setErr(''); paint(); }
    else if(lr && draft) labelAct(lr.getAttribute('data-bda-label'), act);
    else if(gr) groupAct(gr.getAttribute('data-bda-group'), act);
    else if(cr) colAct(cr.getAttribute('data-bda-col'), act);
  }

  // ---------- writes ----------
  // One save at a time, in order: each task reads the board as it is when it runs (so two quick "Move down" clicks
  // both land right), and the control that started it is disabled with "Saving…" showing until the board has reloaded.
  function save(task, el){
    return new Promise(function(resolve){ queue.push({ task: task, el: el, resolve: resolve }); pump(); });
  }
  async function pump(){
    if(busy || !queue.length) return;
    var q = queue.shift(), off = q.el && q.el.nodeType === 1 && document.body.contains(q.el) && !q.el.disabled ? q.el : null;
    busy = true; if(off) off.disabled = true; savingUi();
    var r;
    try{ r = await q.task(); }catch(e){ setErr((e && e.message) || 'Something went wrong'); }
    busy = false; if(off && document.body.contains(off)) off.disabled = false; savingUi();
    q.resolve(r);
    pump();
  }
  function savingUi(){ var s = $('bda-saving'); if(s) s.hidden = !busy; var d = $('bda'); if(d) d.setAttribute('aria-busy', busy ? 'true' : 'false'); }
  async function after(res, okMsg){
    var e = errMsg(res);
    if(e){ setErr(e); paint(); return false; }
    setErr('');
    await B().load();   // also waits for a reload that was already queued
    paint();
    if(okMsg && window.hhToast) try{ window.hhToast(okMsg); }catch(x){}
    return true;
  }
  function write(table, id, values, el){
    return save(async function(){ return after(await safe(db().from(table).update(values).eq('id', id))); }, el);
  }
  function norm(v){ return String(v || '').replace(/\s+/g, ' ').trim(); }
  // Check-ins look sections and columns up by name, so names must be unique (ignoring case).
  function taken(list, field, v, selfId){ var k = v.toLowerCase(); return list.some(function(x){ return x.id !== selfId && norm(x[field]).toLowerCase() === k; }); }
  function saveName(){
    var v = norm($('bda-name').value);
    if(!v){ setErr('Give the board a name.'); $('bda-name').focus(); return; }
    if(v.length > 60){ setErr('Board names can be up to 60 characters.'); return; }
    save(async function(){ return after(await safe(db().from('hub_boards').update({ name: v }).eq('id', board().id)), 'Board renamed'); }, $('bda-name-save'));
  }
  function renameGroup(id, input){
    var g = st().groups.filter(function(x){ return x.id === id; })[0]; if(!g || g.kind === 'inbox') return;
    var v = norm(input.value);
    if(!v){ setErr('A section needs a name.'); input.value = g.name; return; }
    if(v === g.name){ input.value = g.name; return; }
    if(taken(st().groups, 'name', v, id)){ setErr('There’s already a section called “' + v + '”.'); input.value = g.name; return; }
    write('hub_board_groups', id, { name: v });
  }
  function renameColumn(id, input){
    var c = colById(id); if(!c) return;
    var v = norm(input.value);
    if(!v){ setErr('A column needs a name.'); input.value = c.title; return; }
    if(v === c.title){ input.value = c.title; return; }
    if(taken(st().columns, 'title', v, id)){ setErr('There’s already a column called “' + v + '”.'); input.value = c.title; return; }
    write('hub_board_columns', id, { title: v });
  }
  function nextColor(used){ var u = used.map(hex); return COLORS.filter(function(c){ return u.indexOf(c) < 0; })[0] || COLORS[used.length % COLORS.length]; }
  function addGroup(){
    var inp = $('bda-new-group'), v = norm(inp.value);
    if(!v){ setErr('Type a name for the new section.'); inp.focus(); return; }
    if(taken(st().groups, 'name', v)){ setErr('There’s already a section called “' + v + '”.'); inp.focus(); return; }
    save(async function(){
      var list = normals(), pos = list.length ? Math.max.apply(null, list.map(function(g){ return Number(g.pos) || 0; })) + 1 : 1;
      var res = await safe(db().from('hub_board_groups').insert({ board_id: board().id, name: v, color: nextColor(st().groups.map(function(g){ return g.color; })), kind: 'normal', pos: pos }).select());
      if(!errMsg(res)) newGroup = '';
      if(await after(res)){ var i = $('bda-new-group'); if(i){ i.value = ''; i.focus(); } }
    }, $('bda-add-group'));
  }
  function addColumn(){
    var inp = $('bda-new-col'), v = norm(inp.value), type = $('bda-new-type').value;
    if(!v){ setErr('Type a name for the new column.'); inp.focus(); return; }
    if(taken(st().columns, 'title', v)){ setErr('There’s already a column called “' + v + '”.'); inp.focus(); return; }
    save(async function(){
      var list = cols(), pos = list.length ? Math.max.apply(null, list.map(function(c){ return Number(c.pos) || 0; })) + 1 : 1;
      var settings = (type === 'label' || type === 'dropdown') ? { labels: [] } : {};
      var res = await safe(db().from('hub_board_columns').insert({ board_id: board().id, title: v, type: type, settings: settings, pos: pos, hidden: false }).select());
      var row = Array.isArray(res.data) ? res.data[0] : res.data;
      if(!errMsg(res)) newCol = '';
      if(await after(res)){
        // A new label or dropdown column opens its (empty) label list.
        if(row && row.id && settings.labels && colById(row.id)){ startLabels(row.id); var a = $('bda-add-label'); if(a) a.focus(); }
        else { var i = $('bda-new-col'); if(i){ i.value = ''; i.focus(); } }
      }
    }, $('bda-add-col'));
  }
  // Moves read the order when they run (not when clicked), so queued clicks add up correctly.
  function moveIn(listFn, table, id, dir, el){
    return save(async function(){
      var list = listFn(), i = list.map(function(x){ return x.id; }).indexOf(id); if(i < 0) return;
      var p = stepPos(list, i, dir); if(p == null) return;
      return after(await safe(db().from(table).update({ pos: p }).eq('id', id)));
    }, el);
  }
  function groupAct(id, act){
    var list = normals(), i = list.map(function(g){ return g.id; }).indexOf(id); if(i < 0) return;
    if(act === 'up' || act === 'down') moveIn(normals, 'hub_board_groups', id, act === 'up' ? -1 : 1, document.activeElement);
    else if(act === 'delete') askDeleteGroup(list[i]);
  }
  function colAct(id, act){
    var list = cols(), i = list.map(function(c){ return c.id; }).indexOf(id); if(i < 0) return;
    var c = list[i];
    if(act === 'up' || act === 'down') moveIn(cols, 'hub_board_columns', id, act === 'up' ? -1 : 1, document.activeElement);
    else if(act === 'labels'){ if(labelsFor === id){ labelsFor = null; draft = null; paint(); } else { startLabels(id); var f = $('bda-labels') && $('bda-labels').querySelector('.bda-lname'); if(f) f.focus(); } }
    else if(act === 'delete' && !c.builtin){
      confirmBox('Delete column', 'Delete the “' + c.title + '” column? Its values on every item go with it.', 'Delete column', async function(){
        var res = await safe(db().from('hub_board_columns').delete().eq('id', id));
        var e = errMsg(res); if(e) return e;
        if(labelsFor === id){ labelsFor = null; draft = null; }
        await after(res, 'Column deleted');
        return '';
      });
    }
  }
  function askDeleteGroup(g){
    var items = itemsOfGroup(g.id), target = normals().filter(function(x){ return x.id !== g.id; })[0] || null;
    if(items.length && !target){ setErr('Add another section first: “' + g.name + '” still has ' + count(items.length) + ' and they need somewhere to go.'); return; }
    var msg = 'Delete the “' + g.name + '” section?' + (items.length ? ' Its ' + count(items.length) + ' move' + (items.length === 1 ? 's' : '') + ' to “' + target.name + '”.' : '');
    confirmBox('Delete section', msg, 'Delete section', async function(){
      var pos = itemsOfGroup(target ? target.id : '').reduce(function(m, it){ return Math.max(m, Number(it.pos) || 0); }, 0);
      for(var k = 0; k < items.length; k++){
        pos += 1;
        var r = await safe(db().rpc('hub_board_move', { p_item: items[k].id, p_group: target.id, p_pos: pos }));
        var me = errMsg(r);
        if(me){ await B().load(); paint(); return 'Couldn’t move “' + items[k].title + '”: ' + me + ' The section wasn’t deleted.'; }
      }
      var res = await safe(db().from('hub_board_groups').delete().eq('id', g.id));
      var e = errMsg(res); if(e){ await B().load(); paint(); return e; }
      await after(res, 'Section deleted');
      return '';
    });
  }

  // ---------- labels ----------
  function startLabels(id){
    var c = colById(id); if(!c) return;
    labelsFor = id;
    draft = ((c.settings && Array.isArray(c.settings.labels)) ? c.settings.labels : []).map(function(l){
      var o = { id: String(l.id || uuid()), name: String(l.name || ''), color: hex(l.color) };
      if(c.builtin === 'status') o.done = !!l.done;
      return o;
    });
    setErr(''); paint();
  }
  function addLabel(){
    var c = colById(labelsFor); if(!c || !draft) return;
    var o = { id: uuid(), name: '', color: nextColor(draft.map(function(l){ return l.color; })) };
    if(c.builtin === 'status') o.done = false;
    draft.push(o); paint();
    var f = $('bda-labels').querySelector('[data-bda-label="' + o.id + '"] .bda-lname'); if(f) f.focus();
  }
  function labelAct(id, act){
    var i = draft.map(function(l){ return l.id; }).indexOf(id); if(i < 0) return;
    if(act === 'delete') draft.splice(i, 1);
    else if(act === 'up' && i > 0) draft.splice(i - 1, 0, draft.splice(i, 1)[0]);
    else if(act === 'down' && i < draft.length - 1) draft.splice(i + 1, 0, draft.splice(i, 1)[0]);
    else return;
    paint();
  }
  function saveLabels(){
    var c = colById(labelsFor); if(!c || !draft) return;
    var clean = draft.map(function(l){ var o = { id: l.id, name: String(l.name || '').replace(/\s+/g, ' ').trim(), color: hex(l.color) }; if(c.builtin === 'status') o.done = !!l.done; return o; });
    if(clean.some(function(l){ return !l.name; })){ setErr('Every label needs a name (or delete the empty one).'); return; }
    var seen = {}, dup = clean.filter(function(l){ var k = l.name.toLowerCase(); if(seen[k]) return true; seen[k] = 1; return false; })[0];
    if(dup){ setErr('“' + dup.name + '” is in the list twice.'); return; }
    var settings = Object.assign({}, c.settings || {}, { labels: clean }), keepId = c.id;
    save(async function(){
      var res = await safe(db().from('hub_board_columns').update({ settings: settings }).eq('id', keepId));
      if(!errMsg(res)){ labelsFor = null; draft = null; }
      if(await after(res, 'Labels saved')){ var b = $('bda').querySelector('[data-bda-col="' + keepId + '"] [data-bda-act="labels"]'); if(b) b.focus(); }
    }, $('bda-labels-save'));
  }

  // ---------- confirm (above the settings dialog) ----------
  var confirmBusy = false;
  function confirmBox(title, msg, okText, run){
    var d = $('bda-confirm');
    if(!d){
      d = document.createElement('div'); d.id = 'bda-confirm'; d.className = 'sa-dialog bd-dialog'; d.hidden = true;
      document.body.appendChild(d);
      d.addEventListener('keydown', function(e){ if(e.key === 'Escape' && !confirmBusy){ e.stopPropagation(); hideConfirm(); } });
    }
    var back = document.activeElement;
    d.innerHTML = '<div class="sa-dialog-card" role="alertdialog" aria-modal="true" aria-labelledby="bda-confirm-h" aria-describedby="bda-confirm-msg">' +
      '<div class="sa-dialog-head"><h5 id="bda-confirm-h">' + esc(title) + '</h5><button type="button" class="m-icon-btn" aria-label="Close" data-bda-cancel>' + icon('x', 22) + '</button></div>' +
      '<div class="sa-dialog-body"><p class="bd-confirm-msg" id="bda-confirm-msg">' + esc(msg) + '</p><p class="bd-err" id="bda-confirm-err" role="alert" hidden></p>' +
      '<div class="fo-dialog-actions bd-dialog-acts"><button type="button" class="btn-secondary" data-bda-cancel>Cancel</button><button type="button" class="btn-deny" id="bda-confirm-ok">' + esc(okText) + '</button></div></div></div>';
    d.hidden = false;
    var hideConfirm = function(){ d.hidden = true; if(back && document.body.contains(back)) try{ back.focus(); }catch(e){} };
    d.querySelectorAll('[data-bda-cancel]').forEach(function(b){ b.onclick = function(){ if(!confirmBusy) hideConfirm(); }; });
    var ok = $('bda-confirm-ok');
    ok.onclick = async function(){
      if(confirmBusy) return;
      confirmBusy = true; ok.disabled = true; ok.classList.add('m-busy');
      var e = await run();
      confirmBusy = false; ok.disabled = false; ok.classList.remove('m-busy');
      if(e){ var er = $('bda-confirm-err'); er.textContent = e; er.hidden = false; return; }
      d.hidden = true;
      var f = $('bda') && $('bda').querySelector('[data-bda-tab].on'); if(f) f.focus();
    };
    setTimeout(function(){ var c = d.querySelector('.btn-secondary[data-bda-cancel]'); if(c) c.focus(); }, 30);
  }

  // Close with the page (another screen or another board).
  if(window.hqBoards && typeof window.hqBoards.onChange === 'function') hook();
  else { var t = setInterval(function(){ if(window.hqBoards){ clearInterval(t); hook(); } }, 100); }
  function hook(){
    window.hqBoards.onChange(function(s){
      var d = $('bda'); if(!d || d.hidden) return;
      if(!s.current || !window.hqBoards.isOwner()){ close(); return; }
      // The board changed (someone else, a check-in, a live reload): show it, unless a save is running (it repaints
      // when done) or you're typing in one of the dialog's text boxes.
      var a = document.activeElement;
      if(busy || (a && d.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|url)$/.test(a.type))))) return;
      paint();
    });
  }

  // ---------- data-only functions for the React settings sheet (src/boards) ----------
  // Same rules and writes as the dialog above, one at a time; each resolves '' (saved, board reloaded) or the message.
  function run(task){ return save(async function(){ try{ return await task(); }catch(e){ return (e && e.message) || 'Something went wrong'; } }); }
  async function done(res){ var e = errMsg(res); if(e) return e; await B().load(); return ''; }
  var data = {
    TYPES: TYPES, COLORS: COLORS, hex: hex, uuid: uuid,
    renameBoard: function(v){ v = norm(v); if(!v) return Promise.resolve('Give the board a name.'); if(v.length > 60) return Promise.resolve('Board names can be up to 60 characters.');
      return run(async function(){ return done(await safe(db().from('hub_boards').update({ name: v }).eq('id', board().id))); }); },
    renameGroup: function(id, v){ var g = st().groups.filter(function(x){ return x.id === id; })[0]; if(!g || g.kind === 'inbox') return Promise.resolve(''); v = norm(v);
      if(!v) return Promise.resolve('A section needs a name.'); if(v === g.name) return Promise.resolve('');
      if(taken(st().groups, 'name', v, id)) return Promise.resolve('There’s already a section called “' + v + '”.');
      return run(async function(){ return done(await safe(db().from('hub_board_groups').update({ name: v }).eq('id', id))); }); },
    groupColor: function(id, c){ return run(async function(){ return done(await safe(db().from('hub_board_groups').update({ color: hex(c) }).eq('id', id))); }); },
    addGroup: function(v){ v = norm(v); if(!v) return Promise.resolve('Type a name for the new section.'); if(taken(st().groups, 'name', v)) return Promise.resolve('There’s already a section called “' + v + '”.');
      return run(async function(){ var list = normals(), pos = list.length ? Math.max.apply(null, list.map(function(g){ return Number(g.pos) || 0; })) + 1 : 1;
        return done(await safe(db().from('hub_board_groups').insert({ board_id: board().id, name: v, color: nextColor(st().groups.map(function(g){ return g.color; })), kind: 'normal', pos: pos }).select())); }); },
    moveGroup: function(id, dir){ return run(async function(){ var list = normals(), i = list.map(function(x){ return x.id; }).indexOf(id); if(i < 0) return ''; var p = stepPos(list, i, dir); if(p == null) return '';
      return done(await safe(db().from('hub_board_groups').update({ pos: p }).eq('id', id))); }); },
    // What deleting a section would do: { msg } to confirm, or { error } when its items have nowhere to go.
    deleteGroupPlan: function(id){ var g = normals().filter(function(x){ return x.id === id; })[0]; if(!g) return { error: 'That section is gone.' };
      var items = itemsOfGroup(g.id), target = normals().filter(function(x){ return x.id !== g.id; })[0] || null;
      if(items.length && !target) return { error: 'Add another section first: “' + g.name + '” still has ' + count(items.length) + ' and they need somewhere to go.' };
      return { msg: 'Delete the “' + g.name + '” section?' + (items.length ? ' Its ' + count(items.length) + ' move' + (items.length === 1 ? 's' : '') + ' to “' + target.name + '”.' : '') }; },
    deleteGroup: function(id){ return run(async function(){
      var g = normals().filter(function(x){ return x.id === id; })[0]; if(!g) return '';
      var items = itemsOfGroup(g.id), target = normals().filter(function(x){ return x.id !== g.id; })[0] || null;
      if(items.length && !target) return 'Add another section first.';
      var pos = itemsOfGroup(target ? target.id : '').reduce(function(m, it){ return Math.max(m, Number(it.pos) || 0); }, 0);
      for(var k = 0; k < items.length; k++){
        pos += 1;
        var r = await safe(db().rpc('hub_board_move', { p_item: items[k].id, p_group: target.id, p_pos: pos }));
        var me = errMsg(r); if(me){ await B().load(); return 'Couldn’t move “' + items[k].title + '”: ' + me + ' The section wasn’t deleted.'; }
      }
      var res = await safe(db().from('hub_board_groups').delete().eq('id', g.id));
      var e = errMsg(res); if(e){ await B().load(); return e; }
      return done(res); }); },
    renameColumn: function(id, v){ var c = colById(id); if(!c) return Promise.resolve(''); v = norm(v);
      if(!v) return Promise.resolve('A column needs a name.'); if(v === c.title) return Promise.resolve('');
      if(taken(st().columns, 'title', v, id)) return Promise.resolve('There’s already a column called “' + v + '”.');
      return run(async function(){ return done(await safe(db().from('hub_board_columns').update({ title: v }).eq('id', id))); }); },
    showColumn: function(id, on){ return run(async function(){ return done(await safe(db().from('hub_board_columns').update({ hidden: !on }).eq('id', id))); }); },
    moveColumn: function(id, dir){ return run(async function(){ var list = cols(), i = list.map(function(x){ return x.id; }).indexOf(id); if(i < 0) return ''; var p = stepPos(list, i, dir); if(p == null) return '';
      return done(await safe(db().from('hub_board_columns').update({ pos: p }).eq('id', id))); }); },
    addColumn: function(v, type){ v = norm(v); if(!v) return Promise.resolve('Type a name for the new column.'); if(taken(st().columns, 'title', v)) return Promise.resolve('There’s already a column called “' + v + '”.');
      if(!TYPES.some(function(t){ return t[0] === type; })) type = 'text';
      return run(async function(){ var list = cols(), pos = list.length ? Math.max.apply(null, list.map(function(c){ return Number(c.pos) || 0; })) + 1 : 1;
        var settings = (type === 'label' || type === 'dropdown') ? { labels: [] } : {};
        return done(await safe(db().from('hub_board_columns').insert({ board_id: board().id, title: v, type: type, settings: settings, pos: pos, hidden: false }).select())); }); },
    deleteColumn: function(id){ var c = colById(id); if(!c || c.builtin) return Promise.resolve('Built-in columns can’t be deleted.');
      return run(async function(){ return done(await safe(db().from('hub_board_columns').delete().eq('id', id))); }); },
    usage: function(colId, labelId){ var c = colById(colId); return c ? usage(c, labelId) : 0; },
    // labels: [{ id, name, color, done? }] in order.
    saveLabels: function(colId, labels){ var c = colById(colId); if(!c) return Promise.resolve('That column is gone.');
      var clean = (labels || []).map(function(l){ var o = { id: String(l.id || uuid()), name: norm(l.name), color: hex(l.color) }; if(c.builtin === 'status') o.done = !!l.done; return o; });
      if(clean.some(function(l){ return !l.name; })) return Promise.resolve('Every label needs a name (or delete the empty one).');
      var seen = {}, dup = clean.filter(function(l){ var k = l.name.toLowerCase(); if(seen[k]) return true; seen[k] = 1; return false; })[0];
      if(dup) return Promise.resolve('“' + dup.name + '” is in the list twice.');
      var settings = Object.assign({}, c.settings || {}, { labels: clean });
      return run(async function(){ return done(await safe(db().from('hub_board_columns').update({ settings: settings }).eq('id', colId))); }); },
    nextColor: nextColor
  };

  window.hqBoardsAdmin = { open: open, close: close, data: data };
  // The board header was drawn before this file loaded: draw it again so the owner gets the button.
  if(window.hqBoards && window.hqBoards.state && window.hqBoards.state.loaded) try{ window.hqBoards.render(); }catch(e){}
})();
