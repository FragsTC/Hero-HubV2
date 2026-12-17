// Equipment requests (Tools & Equipment > Requests).
// A manager tells someone which tools or equipment to bring to an upcoming job. That person gets a notification and
// a card on Home until they tap "Got it"; the manager sees Waiting / Seen / Overdue. At 6 PM Eastern the day before
// the job, anything still waiting reminds the person and tells the manager (database: hub_equipment_requests and the
// hub_equip_request_* functions, migration 20261206000000_hub_equipment_requests.sql in the pricing calculator repo).
(function(){
  'use strict';
  var rows = [], loaded = false, chan = null, filter = 'all', staffList = [];
  function $(id){ return document.getElementById(id); }
  function db(){ return window.HubDB && window.HubDB.client; }
  function me(){ return (window.authUser || {}).uid || (window.authUser || {}).id || (window.authUser || {}).user_id || ''; }
  function isMgr(){ var r = String((window.authUser || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function initials(n){ var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function snack(m, o){ if(window.hhSnack) return window.hhSnack(m, o || {}); if(window.hhToast) window.hhToast(m); }
  function errText(e){ var m = e && (e.message || e.error_description) || String(e || ''); return m.replace(/^.*?:\s*(?=[A-Z])/, ''); }
  function key(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ return key(new Date()); }
  function addDays(k, n){ var d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return key(d); }
  function fmtDate(k){ var d = new Date(k + 'T12:00:00'); var t = today(); if(k === t) return 'Today'; if(k === addDays(t, 1)) return 'Tomorrow'; return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function fmtTime(ts){ var d = new Date(ts); var same = key(d) === today(); return (same ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ') + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function itemNames(r){ return (r.items || []).map(function(i){ return i.name; }).join(', '); }
  // Overdue: still not seen once the reminder went out, or it's 6 PM the day before (or later).
  function overdue(r){
    if(r.status !== 'waiting') return false;
    if(r.reminded_at) return true;
    var dueAt = new Date(addDays(r.job_date, -1) + 'T18:00:00');
    return Date.now() >= dueAt.getTime();
  }
  function stateOf(r){ return r.status === 'seen' ? 'seen' : overdue(r) ? 'overdue' : 'waiting'; }
  function pill(r){
    var s = stateOf(r);
    if(s === 'seen') return '<span class="eq-pill is-seen">' + ic('check', 14) + 'Seen ' + esc(fmtTime(r.seen_at)) + '</span>';
    if(s === 'overdue') return '<span class="eq-pill is-late">Overdue</span>';
    return '<span class="eq-pill is-wait">Waiting</span>';
  }
  function mine(){ var u = me(); return rows.filter(function(r){ return r.assignee === u; }); }
  function visible(){ return isMgr() ? rows : mine(); }

  // ---------- data ----------
  async function load(){
    if(!db() || !window.authUser) return;
    var res = await db().from('hub_equipment_requests').select('*').neq('status', 'cancelled')
      .gte('job_date', addDays(today(), -14)).order('job_date', { ascending: true }).order('created_at', { ascending: true });
    if(res.error){ if(window.console) console.warn('Hero HQ: equipment requests', res.error); return; }
    rows = res.data || []; loaded = true;
    paint();
    if(!chan && db().channel){
      chan = db().channel('hub-equip-' + Math.random().toString(36).slice(2))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_equipment_requests' }, function(){ clearTimeout(load.t); load.t = setTimeout(load, 250); })
        .subscribe();
    }
  }
  async function rpc(fn, args){
    var res = await db().rpc(fn, args);
    if(res.error) throw res.error;
    return res.data;
  }

  // ---------- Tools & Equipment: the Requests tab ----------
  // While the React Equipment page is on (html.hq-rassets, src/assets/mode.js) this file keeps the data and the saves
  // (window.hqEquip) and draws nothing.
  function reactOn(){ return document.documentElement.classList.contains('hq-rassets'); }
  function ensureTab(){
    if(reactOn()) return;
    var tabs = $('asset-tabs'); if(!tabs) return;
    var b = tabs.querySelector('[data-at="requests"]');
    if(!b){
      b = document.createElement('button'); b.type = 'button'; b.className = 'toggle-btn eq-tab'; b.setAttribute('data-at', 'requests'); b.setAttribute('role', 'tab');
      b.innerHTML = 'Requests <b class="eq-tab-n" id="eq-tab-n" hidden></b>';
      b.onclick = function(){ window.assetTab('requests'); };
      var after = tabs.querySelector('[data-at="my-tools"]');
      tabs.insertBefore(b, after ? after.nextSibling : null);
    }
    var waiting = visible().filter(function(r){ return r.status === 'waiting' && (isMgr() || r.assignee === me()); }).length;
    b.hidden = !isMgr() && !mine().length;
    var n = $('eq-tab-n'); if(n){ n.hidden = !waiting; n.textContent = waiting; }
    if(!$('asset-requests')){
      var p = document.createElement('div'); p.id = 'asset-requests'; p.style.display = 'none';
      var body = document.querySelector('#assets .tool-body'); var at = $('asset-all');
      if(body) body.insertBefore(p, at || null);
    }
  }
  var onTab = false;
  function wrapAssetTab(){
    var orig = window.assetTab; if(!orig || orig.__eq) return;
    window.assetTab = function(tab){
      var id = /^[0-9a-f-]{36}$/i.test(String(tab || '')) ? tab : '';
      if(tab === 'requests' || id){
        orig('all');
        onTab = true; ensureTab();
        var all = $('asset-all'); if(all) all.style.display = 'none';
        $('asset-requests').style.display = 'block';
        document.querySelectorAll('#asset-tabs .toggle-btn').forEach(function(b){ var on = b.getAttribute('data-at') === 'requests'; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
        renderList(); refreshFab(); load();
        if(id){ var open = function(){ var r = rows.filter(function(x){ return x.id === id; })[0]; if(r) openRequest(r); else if(!loaded) setTimeout(open, 400); }; open(); }
        return;
      }
      onTab = false;
      var p = $('asset-requests'); if(p) p.style.display = 'none';
      var out = orig.apply(this, arguments); refreshFab(); return out;
    };
    window.assetTab.__eq = true;
  }

  // The list is one Home-style card (css/pp-cards.css, css/pp-cards-kit.css): a small label, one headline (the most
  // urgent count), a dot legend, then the requests as soft rows grouped by when the job is.
  var TINTS = ['#CFE5F6', '#FBE4D6', '#DCF2E8', '#FAF0CC', '#DCEBF7'];
  function tint(s){ var h = 0; s = String(s || ''); for(var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return TINTS[h % TINTS.length]; }
  function first(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }
  function renderList(){
    var box = $('asset-requests'); if(!box || !onTab || reactOn()) return;
    var list = visible().filter(function(r){ var s = stateOf(r); return filter === 'all' || s === filter; });
    var counts = { waiting: 0, seen: 0, overdue: 0 }; visible().forEach(function(r){ counts[stateOf(r)]++; });
    var t = today();
    var groups = [['Today and tomorrow', function(r){ return r.job_date >= t && r.job_date <= addDays(t, 1); }], ['Upcoming', function(r){ return r.job_date > addDays(t, 1); }], ['Earlier', function(r){ return r.job_date < t; }]];
    var head = '<div class="eq-head"><div class="m3-chips" role="group" aria-label="Show">' +
      [['all', 'All'], ['waiting', 'Waiting'], ['seen', 'Seen'], ['overdue', 'Overdue']].map(function(c){
        var on = filter === c[0], n = c[0] === 'all' ? 0 : counts[c[0]];
        return '<button type="button" class="m3-chip" data-eq-filter="' + c[0] + '" aria-pressed="' + on + '">' + (on ? '<span class="m3-chip-ck">' + ic('check', 16) + '</span>' : '') + c[1] + (n && c[0] === 'overdue' ? ' <span class="m3-chip-n eq-late-n">' + n + '</span>' : '') + '</button>';
      }).join('') + '</div>' + (isMgr() ? '<button type="button" class="btn-primary eq-new-btn" data-eq-new>' + ic('plus', 18) + '<span>Request equipment</span></button>' : '') + '</div>';
    var total = counts.waiting + counts.seen + counts.overdue, mgr = isMgr();
    var label = mgr ? 'Equipment requests' : 'What to bring';
    var hd = counts.overdue ? counts.overdue + ' <small>overdue</small>' : counts.waiting ? counts.waiting + ' <small>waiting</small>' : total ? 'All seen' : (mgr ? 'No requests yet' : 'Nothing to bring');
    var lg = total ? '<div class="pc-lg">' + [['is-g', counts.seen + ' seen'], ['is-y', counts.waiting + ' waiting'], ['is-r', counts.overdue + ' overdue']].map(function(x){ return '<span><i class="pc-d ' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + '</div>' : '';
    var html = '';
    if(!list.length){
      html = '<div class="pc-s">' + (total ? 'Nothing ' + filter + ' right now.' : mgr ? 'Tell someone what to bring to a job and they\'ll get a notification.' : 'When a manager needs you to bring something, it shows up here.') + '</div>';
    } else {
      groups.forEach(function(g){
        var gs = list.filter(g[1]); if(!gs.length) return;
        if(g[0] === 'Earlier') gs = gs.slice().reverse();
        html += '<section class="eq-group"><h3 class="eq-gh">' + g[0] + '</h3><div class="eq-list pc-rows">' + gs.map(rowHtml).join('') + '</div></section>';
      });
    }
    box.innerHTML = head + '<section class="pc pc-p eq-card" aria-label="' + label + '"><div class="pc-top"><span class="pc-l">' + label + '</span></div><div class="pc-h">' + hd + '</div>' + lg + html + '</section>';
  }
  function rowHtml(r){
    var s = stateOf(r), who = isMgr() ? r.assignee_name : (r.created_by_name || 'a manager');
    var st = s === 'seen' ? '<em class="eq-pill is-seen is-g">Seen ' + esc(fmtTime(r.seen_at)) + '</em>' : s === 'overdue' ? '<em class="eq-pill is-late">Overdue</em>' : '<em class="eq-pill is-wait is-y">Waiting</em>';
    return '<button type="button" class="eq-row pc-r" data-eq-open="' + esc(r.id) + '">' +
      '<span class="md-ra" style="background:' + tint(who) + '" aria-hidden="true">' + esc(initials(who)) + '</span>' +
      '<span class="pc-t"><b>' + esc(itemNames(r)) + '</b><span>' + st + ', ' + esc([isMgr() ? first(who) : 'from ' + first(who), r.job, fmtDate(r.job_date)].filter(Boolean).join(', ')) + '</span></span>' +
      ic('chevron-right', 16) + '</button>';
  }

  // ---------- one request ----------
  function openRequest(r){
    if(!window.hhSheet) return;
    var forMe = r.assignee === me();
    var body = document.createElement('div'); body.className = 'eq-detail';
    body.innerHTML = '<p class="eq-sub">' + esc(fmtDate(r.job_date)) + ', ' + (forMe ? 'from ' + esc(r.created_by_name || 'a manager') : 'for ' + esc(r.assignee_name)) + '</p>' +
      '<div class="eq-items">' + (r.items || []).map(function(it, i){
        return '<label class="eq-ck"><input type="checkbox" data-eq-pack="' + i + '"' + (it.packed ? ' checked' : '') + (forMe && r.status !== 'cancelled' ? '' : ' disabled') + '><span>' + esc(it.name) + '</span>' + (it.asset ? '<small>' + esc(it.asset) + '</small>' : '') + '</label>';
      }).join('') + '</div>' +
      (r.note ? '<blockquote class="eq-note">' + esc(r.note) + '</blockquote>' : '') +
      (forMe ? (r.status === 'waiting' ? '<p class="eq-hint">Ticking items is optional. Tap Got it so ' + esc((r.created_by_name || 'your manager').split(' ')[0]) + ' knows you saw this.</p>' : '<p class="eq-hint">' + ic('check-circle', 16) + ' You saw this ' + esc(fmtTime(r.seen_at)) + '.</p>')
        : '<div class="eq-status"><span class="eq-lab">Status</span>' + pill(r) + '<p class="eq-hint">' + (r.status === 'seen' ? esc(r.assignee_name) + ' tapped Got it.' : 'If it\'s still not seen by 6 PM the day before, ' + esc(r.assignee_name.split(' ')[0] || 'they') + ' gets a reminder and you get a notification.') + '</p></div>');
    body.addEventListener('change', function(e){
      var c = e.target.closest('[data-eq-pack]'); if(!c) return;
      var i = +c.getAttribute('data-eq-pack'); r.items[i].packed = c.checked;
      rpc('hub_equip_request_pack', { p_id: r.id, p_index: i, p_packed: c.checked }).catch(function(err){ c.checked = !c.checked; snack('Couldn\'t save that: ' + errText(err), { kind: 'error' }); });
    });
    var actions = [];
    if(forMe && r.status === 'waiting') actions.push({ label: 'Got it', kind: 'filled', wide: true, run: function(){
      return rpc('hub_equip_request_ack', { p_id: r.id }).then(function(){ r.status = 'seen'; r.seen_at = new Date().toISOString(); paint(); snack('Thanks, ' + (r.created_by_name || 'your manager').split(' ')[0] + ' will see you got it.'); })
        .catch(function(err){ snack('Couldn\'t send that: ' + errText(err), { kind: 'error' }); return false; });
    } });
    if(isMgr() && !forMe){
      actions.push({ label: 'Cancel request', kind: 'danger', run: function(){ cancel(r); } });
      actions.push({ label: 'Edit', kind: 'text', run: function(){ setTimeout(function(){ openForm(r); }, 50); } });
    } else if(isMgr() && forMe){
      actions.push({ label: 'Edit', kind: 'text', run: function(){ setTimeout(function(){ openForm(r); }, 50); } });
    }
    window.hhSheet({ title: forMe ? 'Bring for ' + r.job : r.assignee_name + ', ' + r.job, body: body, actions: actions });
  }
  function cancel(r){
    var was = r.status;
    r.status = 'cancelled'; rows = rows.filter(function(x){ return x !== r; }); paint();
    rpc('hub_equip_request_cancel', { p_id: r.id }).then(function(){
      snack('Cancelled the request for ' + r.assignee_name, { action: 'Undo', onAction: function(){
        rpc('hub_equip_request_cancel', { p_id: r.id, p_undo: true }).then(load).catch(function(err){ snack('Couldn\'t undo: ' + errText(err), { kind: 'error' }); });
      } });
    }).catch(function(err){ r.status = was; load(); snack('Couldn\'t cancel: ' + errText(err), { kind: 'error' }); });
  }

  // ---------- new / edit ----------
  async function openForm(edit){
    if(!isMgr() || !window.hhSheet) return;
    try{ var st = window.HubDB && HubDB.staffDirectory ? await HubDB.staffDirectory() : []; staffList = (st || []).filter(function(s){ return s.active !== false && s.user_id; }); }catch(e){ staffList = staffList || []; }
    var inv = {}; try{ inv = assetBuildInventory(); }catch(e){}
    var gear = Object.keys(inv).map(function(k){ var a = inv[k]; return { name: a.asset || a.tag, asset: a.tag, out: /out/i.test(a.status || '') && a.employee ? a.employee : '', bad: /repair|broken|damag/i.test((a.status || '') + ' ' + (a.condition || '')) }; })
      .sort(function(a, b){ return a.name.localeCompare(b.name); });
    var who = edit ? [edit.assignee] : [];
    var items = edit ? edit.items.map(function(i){ return { name: i.name, asset: i.asset || null, packed: !!i.packed }; }) : [];
    var body = document.createElement('div'); body.className = 'eq-form';
    var minDate = today();
    body.innerHTML = (edit ? '<p class="eq-sub">For ' + esc(edit.assignee_name) + '</p>' : '<div class="eq-lab">For</div><div class="eq-chips" id="eq-who"></div>') +
      '<div class="eq-lab">Bring</div><div class="eq-chips" id="eq-items"></div>' +
      '<div class="eq-pick" id="eq-pick" hidden><input type="search" id="eq-q" placeholder="Search equipment, or type something else" autocomplete="off" aria-label="Search equipment"><div class="eq-opts" id="eq-opts" role="listbox"></div></div>' +
      '<label class="m3-field"><span>Job</span><input id="eq-job" maxlength="120" placeholder="e.g. Johnson HOA, 412 Oak St" value="' + esc(edit ? edit.job : '') + '"></label>' +
      '<label class="m3-field"><span>Date</span><input id="eq-date" type="date" min="' + minDate + '" value="' + esc(edit ? edit.job_date : addDays(minDate, 1)) + '"></label>' +
      '<label class="m3-field"><span>Note (optional)</span><textarea id="eq-note" rows="2" maxlength="500">' + esc(edit ? edit.note : '') + '</textarea></label>';
    var picking = null; // 'who' | 'item'
    function staffName(u){ var s = staffList.filter(function(x){ return x.user_id === u; })[0]; return s ? (s.display_name || s.email || '') : ''; }
    function paintChips(){
      var w = body.querySelector('#eq-who');
      if(w) w.innerHTML = who.map(function(u){ return '<span class="eq-chip">' + esc(staffName(u)) + '<button type="button" data-rm-who="' + esc(u) + '" aria-label="Remove ' + esc(staffName(u)) + '">' + ic('x', 14) + '</button></span>'; }).join('') + '<button type="button" class="eq-chip is-add" data-add="who">+ Person</button>';
      body.querySelector('#eq-items').innerHTML = items.map(function(it, i){
        var g = gear.filter(function(x){ return it.asset && x.asset === it.asset; })[0];
        return '<span class="eq-chip">' + esc(it.name) + (it.asset ? ' <small>' + esc(it.asset) + '</small>' : '') + (g && g.out ? ' <em>with ' + esc(g.out.split(' ')[0]) + '</em>' : '') + '<button type="button" data-rm-item="' + i + '" aria-label="Remove ' + esc(it.name) + '">' + ic('x', 14) + '</button></span>';
      }).join('') + '<button type="button" class="eq-chip is-add" data-add="item">+ Equipment</button>';
    }
    function paintOpts(){
      var q = String(body.querySelector('#eq-q').value || '').trim().toLowerCase(), html = '';
      if(picking === 'who'){
        staffList.filter(function(s){ return who.indexOf(s.user_id) < 0 && (!q || String(s.display_name || s.email).toLowerCase().indexOf(q) >= 0); }).slice(0, 30).forEach(function(s){
          html += '<button type="button" role="option" class="eq-opt" data-pick-who="' + esc(s.user_id) + '"><span class="eq-av sm">' + esc(initials(s.display_name)) + '</span>' + esc(s.display_name || s.email) + '</button>';
        });
      } else {
        gear.filter(function(g){ return !items.some(function(i){ return i.asset === g.asset; }) && (!q || (g.name + ' ' + g.asset).toLowerCase().indexOf(q) >= 0); }).slice(0, 30).forEach(function(g){
          html += '<button type="button" role="option" class="eq-opt" data-pick-asset="' + esc(g.asset) + '">' + ic('tool', 16) + '<span>' + esc(g.name) + ' <small>' + esc(g.asset) + '</small></span>' + (g.out ? '<em>with ' + esc(g.out) + '</em>' : g.bad ? '<em class="is-bad">Needs repair</em>' : '') + '</button>';
        });
        if(q) html += '<button type="button" role="option" class="eq-opt is-other" data-pick-other="1">' + ic('plus', 16) + 'Add “' + esc(q) + '”</button>';
      }
      body.querySelector('#eq-opts').innerHTML = html || '<p class="eq-none">' + (picking === 'who' ? 'Nobody else to add.' : 'Type the item to add it.') + '</p>';
    }
    function openPick(k){ picking = k; var p = body.querySelector('#eq-pick'); p.hidden = false; var q = body.querySelector('#eq-q'); q.value = ''; q.placeholder = k === 'who' ? 'Search people' : 'Search equipment, or type something else'; paintOpts(); setTimeout(function(){ q.focus(); }, 30); }
    function closePick(){ picking = null; body.querySelector('#eq-pick').hidden = true; }
    body.addEventListener('click', function(e){
      var t = e.target.closest('button'); if(!t) return;
      if(t.hasAttribute('data-add')){ openPick(t.getAttribute('data-add')); return; }
      if(t.hasAttribute('data-rm-who')){ who = who.filter(function(u){ return u !== t.getAttribute('data-rm-who'); }); paintChips(); return; }
      if(t.hasAttribute('data-rm-item')){ items.splice(+t.getAttribute('data-rm-item'), 1); paintChips(); return; }
      if(t.hasAttribute('data-pick-who')){ who.push(t.getAttribute('data-pick-who')); paintChips(); closePick(); return; }
      if(t.hasAttribute('data-pick-asset')){ var g = gear.filter(function(x){ return x.asset === t.getAttribute('data-pick-asset'); })[0]; if(g) items.push({ name: g.name, asset: g.asset, packed: false }); paintChips(); closePick(); return; }
      if(t.hasAttribute('data-pick-other')){ var v = body.querySelector('#eq-q').value.trim(); if(v) items.push({ name: v.slice(0, 80), asset: null, packed: false }); paintChips(); closePick(); return; }
    });
    body.addEventListener('input', function(e){ if(e.target.id === 'eq-q') paintOpts(); });
    body.addEventListener('keydown', function(e){
      if(e.target.id === 'eq-q' && e.key === 'Enter'){ e.preventDefault(); var f = body.querySelector('#eq-opts .eq-opt'); if(f) f.click(); }
      if(e.target.id === 'eq-q' && e.key === 'Escape'){ e.stopPropagation(); closePick(); }
    });
    paintChips();
    // One request per sheet: a second click while it sends (or after) does nothing.
    var sending = false, sent = false;
    window.hhSheet({ title: edit ? 'Edit equipment request' : 'Equipment request', body: body, actions: [
      { label: 'Cancel', kind: 'text', run: function(){} },
      { label: edit ? 'Save' : 'Send request', kind: 'filled', run: function(){
        if(sending || sent) return false;
        var job = body.querySelector('#eq-job').value.trim(), date = body.querySelector('#eq-date').value, note = body.querySelector('#eq-note').value.trim();
        // A new date can't be in the past (it would be overdue straight away); an edit may keep the date it already has.
        var pastDate = date < today() && !(edit && date === edit.job_date);
        var why = !edit && !who.length ? 'Pick who it\'s for.' : !items.length ? 'Add at least one item.' : !job ? 'Add the job.' : !date ? 'Pick the date.' : pastDate ? 'Pick today or a later date.' : '';
        if(why){ snack(why, { kind: 'error' }); return false; }
        sending = true;
        var p = edit ? rpc('hub_equip_request_update', { p_id: edit.id, p_items: items, p_job: job, p_date: date, p_note: note })
                     : rpc('hub_equip_request_create', { p_assignees: who, p_items: items, p_job: job, p_date: date, p_note: note });
        return p.then(function(){ sending = false; sent = true; load(); snack(edit ? 'Request updated' : 'Sent to ' + who.map(staffName).map(function(n){ return n.split(' ')[0]; }).join(', ')); })
          .catch(function(err){ sending = false; snack('Couldn\'t send: ' + errText(err), { kind: 'error' }); return false; });
      } }
    ] });
  }
  window.hqEquipRequest = function(){ return openForm(null); };

  function refreshFab(){
    if(!window.hhFab || reactOn()) return;
    window.hhFab('assets', onTab ? (isMgr() ? { label: 'Request', icon: 'plus', run: function(){ openForm(null); } } : null) : (window.hqAssetsFab ? window.hqAssetsFab() : null));
  }
  var watchers = [];
  function paint(){ ensureTab(); renderList(); watchers.slice().forEach(function(fn){ try{ fn(); }catch(e){} }); }

  document.addEventListener('click', function(e){
    var t = e.target.closest('[data-eq-open],[data-eq-new],[data-eq-filter]'); if(!t) return;
    if(t.hasAttribute('data-eq-filter')){ filter = t.getAttribute('data-eq-filter'); renderList(); return; }
    if(t.hasAttribute('data-eq-new')){ openForm(null); return; }
    var id = t.getAttribute('data-eq-open');
    var r = rows.filter(function(x){ return x.id === id; })[0]; if(r) openRequest(r);
  });

  function start(){
    wrapAssetTab();
    var tries = 0;
    (function wait(){ if(window.authUser && db()){ load(); } else if(tries++ < 120) setTimeout(wait, 500); })();
  }
  window.addEventListener('hh:signed-in', function(){ rows = []; loaded = false; if(chan && db()){ try{ db().removeChannel(chan); }catch(e){} chan = null; } load(); });
  // Overdue flips at 6 PM without a database change.
  setInterval(function(){ if(loaded) paint(); }, 60000);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  // The data and saves with no screen attached (the React Equipment page uses these). Each save throws on failure.
  function cancelData(id){ return rpc('hub_equip_request_cancel', { p_id: id }).then(function(){ rows = rows.filter(function(x){ return x.id !== id; }); paint(); }); }
  function undoCancel(id){ return rpc('hub_equip_request_cancel', { p_id: id, p_undo: true }).then(load); }
  function ack(id){
    return rpc('hub_equip_request_ack', { p_id: id }).then(function(){ rows.forEach(function(r){ if(r.id === id){ r.status = 'seen'; r.seen_at = new Date().toISOString(); } }); paint(); });
  }
  function pack(id, i, on){
    var r = rows.filter(function(x){ return x.id === id; })[0];
    var was = r && r.items && r.items[i] ? !!r.items[i].packed : !on;
    if(r && r.items && r.items[i]){ r.items[i].packed = !!on; paint(); }
    return rpc('hub_equip_request_pack', { p_id: id, p_index: i, p_packed: !!on }).catch(function(err){ if(r && r.items && r.items[i]){ r.items[i].packed = was; paint(); } throw err; });
  }
  // o: { assignees: [user id], items: [{ name, asset, packed }], job, date, note }; with id it edits that request.
  function saveRequest(o, id){
    var p = id ? rpc('hub_equip_request_update', { p_id: id, p_items: o.items, p_job: o.job, p_date: o.date, p_note: o.note })
               : rpc('hub_equip_request_create', { p_assignees: o.assignees, p_items: o.items, p_job: o.job, p_date: o.date, p_note: o.note });
    return p.then(function(res){ load(); return res; });
  }
  async function staff(){
    try{ var st = window.HubDB && HubDB.staffDirectory ? await HubDB.staffDirectory() : []; staffList = (st || []).filter(function(s){ return s.active !== false && s.user_id; }); }catch(e){ staffList = staffList || []; }
    return staffList;
  }
  window.hqEquip = { reload: load, rows: function(){ return rows; }, loaded: function(){ return loaded; }, me: me, isMgr: isMgr,
    stateOf: stateOf, overdue: overdue, today: today, addDays: addDays, fmtDate: fmtDate, fmtTime: fmtTime, errText: errText,
    ack: ack, pack: pack, cancel: cancelData, undoCancel: undoCancel, save: saveRequest, staff: staff,
    onChange: function(fn){ watchers.push(fn); return function(){ watchers = watchers.filter(function(x){ return x !== fn; }); }; } };
})();
