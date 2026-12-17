// Hero HQ truck repairs: every failed inspection check becomes a repair that moves
//   Reported -> Assigned (an owner) -> Part ordered (optional: part, vendor, expected date) -> Fixed / Back in service.
// Records live in hub_truck_repairs (20261204000000_hub_truck_repairs.sql): staff add them as "reported" when an
// inspection fails; managers and admins move them along. Each step adds an event {step, by, byId, at, note, files}.
//
// Older inspections have no repair records. Any unresolved failed check that no repair covers shows as "Reported"
// (a lazy repair with a fixed id, rp-<inspection>-<n>); the first manager action saves it for real.
// A repair covers a failed check on the same truck and check when it was reported before that inspection and is still
// open (or was fixed after it), so a check that fails day after day stays one repair.
//
// Out of service still comes from the inspection (truckOutOfService in app.js): when the last must-pass repair of an
// Out of Service inspection is back in service the inspection drops to Needs Review, and when all its repairs are
// fixed it is Resolved, with the same "back in service" asset-log entry the old Mark resolved wrote.
(function(){
  'use strict';
  var TABLE = 'hub_truck_repairs', BUCKET = 'hub-asset-uploads';
  var R = { recs: {}, loaded: false, loading: null, live: false, listeners: [] };
  var STEPS = ['reported', 'assigned', 'ordered', 'fixed'];

  function F(){ return window.HQField; }
  function $(id){ return document.getElementById(id); }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s){ return window.hhIcon ? window.hhIcon(n, s || 18) : ''; }
  function tag(t){ return String(t || '').trim().toUpperCase(); }
  function norm(v){ return String(v || '').trim().toLowerCase(); }
  function me(){ return window.authUser || {}; }
  function mgr(){ try{ return assetCanManageAssignments(); }catch(e){ return false; } }
  function toast(m, k){ if(window.hhToast) window.hhToast(m, k); else if(window.pwShowToast) pwShowToast(m, 'green'); }
  function today(){ return typeof assetToday === 'function' ? assetToday() : new Date().toISOString().split('T')[0]; }

  // rp-<inspection id>-<n>, kept to the notification route's 40 characters of [\w-].
  function repairId(inspId, n){
    var s = String(inspId || '').replace(/[^\w-]+/g, '');
    if(s.length > 30){ var h = 0; for(var i = 0; i < s.length; i++){ h = ((h << 5) - h + s.charCodeAt(i)) | 0; } s = s.slice(0, 20) + (h >>> 0).toString(36); }
    return 'rp-' + s + '-' + n;
  }
  function openInsp(x){ return x && (x.status === 'Needs Review' || x.status === 'Out of Service'); }
  function isOpen(r){ return r.status !== 'fixed'; }
  function stepName(r, s){
    s = s || r.status;
    return s === 'assigned' ? 'Assigned' : s === 'ordered' ? 'Part ordered' : s === 'fixed' ? (r.must ? 'Back in service' : 'Fixed') : 'Reported';
  }
  function tone(r){ return r.status === 'fixed' ? 'ok' : r.status === 'assigned' ? 'pri' : r.status === 'ordered' ? 'warn' : (r.must ? 'bad' : 'warn'); }
  function age(ts){
    if(!ts) return '';
    var d = Math.floor((Date.now() - ts) / 86400000);
    return d < 1 ? 'Today' : d === 1 ? '1 day' : d + ' days';
  }
  function title(r){ return r.label ? (window.hqCheckName ? window.hqCheckName(r.label) : r.label) : r.note || 'Note on inspection'; }

  // ---------- data ----------
  async function load(force){
    if(R.loaded && !force) return R.recs;
    if(R.loading) return R.loading;
    R.loading = (async function(){
      try{ var m = await HubDB.getMap(TABLE); R.recs = {}; Object.keys(m || {}).forEach(function(k){ if(m[k]) R.recs[m[k].id || k] = m[k]; }); }
      catch(e){ console.warn('Hero HQ: could not load repairs', e); }
      R.loaded = true;
      if(!R.live && HubDB.subscribe){
        R.live = true;
        HubDB.subscribe(TABLE, function(){ clearTimeout(load.t); load.t = setTimeout(function(){ load(true).then(changed); }, 300); });
      }
      return R.recs;
    })();
    try{ return await R.loading; } finally { R.loading = null; }
  }
  function changed(){ R.listeners.slice().forEach(function(fn){ try{ fn(); }catch(e){ console.warn(e); } }); }

  // Saved repairs plus lazy ones for failed checks no repair covers. Each item lists the inspections it covers.
  function items(insp){
    var out = [], byId = {};
    Object.keys(R.recs).forEach(function(k){ var r = Object.assign({}, R.recs[k], { lazy: false, inspIds: [], repeats: [] }); if(r.inspectionId) r.inspIds.push(r.inspectionId); out.push(r); byId[r.id] = r; });
    (insp || []).filter(openInsp).slice().sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); }).forEach(function(x){
      F().issueList(x).forEach(function(i, n){
        var id = repairId(x.id, n), hit = byId[id];
        if(!hit && i.label){
          hit = out.filter(function(r){
            return r.label === i.label && tag(r.truck) === tag(x.truck) && (r.reportedAt || 0) <= (x.ts || 0) && (isOpen(r) || (r.fixedAt || 0) >= (x.ts || 0));
          })[0];
          if(hit && hit.inspIds.indexOf(x.id) < 0){ hit.inspIds.push(x.id); if(x.date) hit.repeats.push(x.date); }
        }
        if(hit){ if(hit.inspIds.indexOf(x.id) < 0) hit.inspIds.push(x.id); return; }
        var r = { id: id, lazy: true, truck: x.truck, label: i.label, must: !!i.must, note: i.note || '', files: i.files || [], inspectionId: x.id, inspIds: [x.id], repeats: [],
          status: 'reported', reportedBy: x.employee || '', reportedById: x.staff_id || '', reportedAt: x.ts || 0, reportedDate: x.date || '',
          events: [{ step: 'reported', by: x.employee || '', byId: x.staff_id || '', at: x.ts || 0 }] };
        out.push(r); byId[id] = r;
      });
    });
    return out;
  }
  function openItems(insp, truck){
    return items(insp).filter(function(r){ return isOpen(r) && (!truck || tag(r.truck) === tag(truck)); })
      .sort(function(a, b){ return (b.must - a.must) || ((a.reportedAt || 0) - (b.reportedAt || 0)); });
  }
  function forTruck(insp, truck){ return openItems(insp, truck); }

  // The trucks a field tech's view covers: started today, their usual truck, their assigned truck.
  function myTrucks(pw){
    var u = me(), out = {}, t = today();
    (pw || []).forEach(function(p){ if(p.type === 'Start' && p.date === t && ((p.staff_id && p.staff_id === u.uid) || norm(p.employee) === norm(u.username))) out[tag(p.truck)] = 1; });
    var usual = F().usualTruck(pw, { employee: u.username, staff_id: u.uid }); if(usual) out[tag(usual)] = 1;
    try{ var m = window.hhMyTruck && window.hhMyTruck(); if(m && m.truck) out[tag(m.truck)] = 1; }catch(e){}
    return Object.keys(out);
  }

  // ---------- saving ----------
  function clean(r){
    var o = Object.assign({}, r);
    ['lazy', 'inspIds', 'repeats', 'createdBy'].forEach(function(k){ delete o[k]; });
    return o;
  }
  async function save(r){
    var data = clean(r);
    await HubDB.put(TABLE, data.id, data);
    R.recs[data.id] = data;
    return data;
  }
  async function uploadFiles(r, files){
    var out = [], base = String(tag(r.truck) || 'TRUCK').replace(/[^A-Za-z0-9_-]+/g, '-') + '/' + r.id + '/';
    for(var i = 0; i < files.length; i++){
      var f = files[i], path = base + Date.now() + '-' + i + '-' + (typeof assetSafeName === 'function' ? assetSafeName(f.name || 'photo.jpg') : 'photo.jpg');
      var saved = await HubDB.upload(BUCKET, path, f);
      out.push({ name: f.name || 'photo', type: f.type || '', size: f.size || 0, bucket: BUCKET, path: saved, uploadedAt: Date.now() });
    }
    return out;
  }

  // After an inspection is saved, its failed checks that no open repair covers become "reported" repairs.
  async function reportFrom(saved){
    if(!saved || !openInsp(saved)) return;
    try{
      await load();
      var insp = (window.fiInspections ? window.fiInspections() : []).filter(function(x){ return x.id !== saved.id; }).concat([saved]);
      var news = items(insp).filter(function(r){ return r.lazy && r.inspectionId === saved.id; });
      for(var i = 0; i < news.length; i++) await save(news[i]);
      if(news.length) changed();
    }catch(e){ console.warn('Hero HQ: inspection saved, but its repairs were not', e); }
  }
  var prevSave = window.truckSaveInspection;
  if(typeof prevSave === 'function'){
    window.truckSaveInspection = async function(rec){
      var saved = await prevSave.apply(this, arguments);
      await reportFrom(saved);
      return saved;
    };
  }

  // A fix may finish an inspection: Out of Service with no open must-pass repair -> Needs Review; nothing open -> Resolved.
  async function settleInspections(r, insp, note){
    var all = items(insp), u = me();
    var targets = (insp || []).filter(function(x){ return openInsp(x) && tag(x.truck) === tag(r.truck); });
    for(var i = 0; i < targets.length; i++){
      var x = targets[i], open = all.filter(function(o){ return isOpen(o) && o.inspIds.indexOf(x.id) >= 0; });
      var fields = null;
      if(!open.length) fields = { status: 'Resolved', previousStatus: x.status, resolvedBy: u.username || '', resolvedById: u.uid || '', resolvedAt: Date.now(), resolutionNote: 'Repairs done' + (note ? ': ' + note : '') };
      else if(x.status === 'Out of Service' && !open.some(function(o){ return o.must; })) fields = { status: 'Needs Review', previousStatus: x.status };
      if(!fields) continue;
      try{
        await HubDB.patch('hub_truck_inspections', x.id, fields);
        Object.assign(x, fields);
        if(fields.previousStatus === 'Out of Service' && typeof assetSaveEntry === 'function'){
          try{ await assetSaveEntry({ id: 'insp-ok-' + x.id, type: 'Maintenance', status: 'Available', backInService: true, tag: tag(x.truck), asset: x.truck, category: 'Vehicle', condition: 'Good',
            notes: 'Back in service' + (note ? ': ' + note : ' (repairs done)'), date: today(), inspectionId: x.id, ts: Date.now() }); }catch(e){ console.warn(e); }
        }
      }catch(e){ console.warn('Hero HQ: repair saved, but the inspection was not updated', e); }
    }
    if(typeof hh51DashCache !== 'undefined') hh51DashCache.inspectionsTs = 0;
  }

  // A manager's old "Mark resolved" on an inspection also closes the repairs that came from it.
  var prevResolve = window.truckResolveInspection;
  if(typeof prevResolve === 'function'){
    window.truckResolveInspection = async function(){
      var d = $('fo-resolve-dialog'), id = d && d.dataset.id, note = (($('fo-resolve-note') || {}).value || '').trim();
      var before = id ? items(window.fiInspections ? window.fiInspections() : []).filter(function(r){ return !r.lazy && isOpen(r) && r.inspIds.indexOf(id) >= 0 && r.inspIds.length === 1; }) : [];
      var res = await prevResolve.apply(this, arguments);
      var u = me();
      for(var i = 0; i < before.length; i++){
        var r = before[i];
        try{ await save(Object.assign({}, r, { status: 'fixed', fixedAt: Date.now(), fixedBy: u.username || '', fixedById: u.uid || '', events: (r.events || []).concat([{ step: 'fixed', by: u.username || '', byId: u.uid || '', at: Date.now(), note: note || 'Resolved with the inspection' }]) })); }catch(e){ console.warn(e); }
      }
      if(before.length) changed();
      return res;
    };
  }

  // ---------- markup ----------
  function pill(r){ return '<span class="fx-pill ' + tone(r) + '"><span class="d"></span>' + stepName(r) + '</span>'; }
  function badge(list){
    if(!list.length) return '<span class="fl-iss zero">None</span>';
    var must = list.some(function(r){ return r.must; });
    return '<button type="button" class="rp-badge ' + (must ? 'bad' : 'warn') + '" onclick="fiRepairsFor(this.getAttribute(\'data-t\'))" data-t="' + esc(list[0].truck) + '" aria-label="' + list.length + ' open repair' + (list.length === 1 ? '' : 's') + ' on ' + esc(list[0].truck) + '">' + ic('tool', 15) + list.length + ' repair' + (list.length === 1 ? '' : 's') + '</button>';
  }
  function rowHtml(r){
    var file = (r.files || [])[0];
    return '<button type="button" class="rp-row" onclick="fiOpenRepair(this.getAttribute(\'data-id\'))" data-id="' + esc(r.id) + '">' +
      '<span class="is-ph"' + (file && file.path ? ' data-b="' + esc(file.bucket || BUCKET) + '" data-p="' + esc(file.path) + '"' : '') + '>' + ic(file ? 'camera' : (r.must ? 'alert-triangle' : 'tool'), 20) + '</span>' +
      '<span class="rp-what"><strong>' + esc(title(r)) + '</strong><small>' + esc(r.truck) + (r.must ? ', <b class="rp-must">Must pass</b>' : '') + (r.label && r.note ? ', ' + esc(r.note) : '') + '</small></span>' +
      '<span class="rp-st">' + pill(r) + '</span>' +
      '<span class="rp-own">' + (r.ownerName ? '<span class="rp-av">' + esc(F().initials(r.ownerName)) + '</span><span>' + esc(r.ownerName) + '</span>' : '<span class="rp-none">No owner</span>') + '</span>' +
      '<span class="rp-age" title="Reported ' + esc(r.reportedAt ? new Date(r.reportedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '') + '">' + esc(age(r.reportedAt)) + '</span>' +
      '<span class="rp-go" aria-hidden="true">' + ic('chevron-right', 18) + '</span></button>';
  }
  // opts: { pw, truck } - truck narrows the list (the fleet badge).
  function listHtml(insp, opts){
    opts = opts || {};
    var m = mgr(), mine = m ? null : myTrucks(opts.pw), list = openItems(insp).filter(function(r){
      if(opts.truck && tag(r.truck) !== tag(opts.truck)) return false;
      return m || mine.indexOf(tag(r.truck)) >= 0;
    });
    var h = opts.truck ? 'Repairs on ' + esc(opts.truck) : m ? 'Open repairs' : 'Repairs on your truck';
    var must = list.filter(function(r){ return r.must; }).length;
    return '<section class="fx-card rp" id="fi-repairs" aria-labelledby="fi-rp-t"><div class="is-h"><h3 id="fi-rp-t">' + h + (list.length ? ' <b>' + list.length + '</b>' : '') + '</h3>' +
      '<div class="rp-h-r">' + (must ? '<span class="rp-sum">' + must + ' keep' + (must === 1 ? 's' : '') + ' a truck out of service</span>' : '') + (opts.truck ? '<button type="button" class="fx-link" onclick="fiRepairsFor(\'\')">Show all</button>' : '') + '</div></div>' +
      (list.length ? '<div class="rp-head" aria-hidden="true"><span></span><span>Repair</span><span>Status</span><span>Owner</span><span>Age</span><span></span></div>' + list.map(rowHtml).join('')
        : '<div class="fx-empty"><strong>No open repairs</strong>' + (m ? 'Failed checks on an inspection show up here.' : 'Nothing is waiting on a fix for your truck.') + '</div>') + '</section>';
  }

  // ---------- detail ----------
  var D = { id: '', files: [], busy: false };
  function find(id, insp){ return items(insp).filter(function(r){ return r.id === id; })[0] || null; }
  function eventFor(r, s){ var ev = (r.events || []).filter(function(e){ return e.step === s; }); return ev[ev.length - 1] || null; }
  function when(ts){ return ts ? F().when(F().dateOf(ts), ts, true) : ''; }
  function timelineHtml(r){
    var cur = STEPS.indexOf(r.status);
    return '<ol class="rp-tl">' + STEPS.map(function(s, i){
      var e = eventFor(r, s), done = i <= cur && (e || i === 0 || s === r.status), skipped = !done && i < cur;
      var sub = '';
      if(s === 'reported') sub = (r.reportedBy ? esc(r.reportedBy) + ', ' : '') + esc(when(r.reportedAt)) + (r.repeats && r.repeats.length ? ', failed again ' + r.repeats.map(function(d){ return esc(F().when(d)); }).join(', ') : '');
      else if(e) sub = esc(e.by || '') + (e.at ? ', ' + esc(when(e.at)) : '');
      var extra = '';
      if(s === 'assigned' && r.ownerName && done) extra = '<p>Owner: <b>' + esc(r.ownerName) + '</b></p>';
      if(s === 'ordered' && r.part && done) extra = '<p>' + [r.part.part ? '<b>' + esc(r.part.part) + '</b>' : '', r.part.vendor ? 'from ' + esc(r.part.vendor) : '', r.part.expected ? 'expected ' + esc(F().shortDate(r.part.expected)) : ''].filter(Boolean).join(' ') + '</p>';
      if(e && e.note && s !== 'reported') extra += '<p class="rp-note">' + esc(e.note) + '</p>';
      if(s === 'reported' && r.note) extra += '<p class="rp-note">' + esc(r.note) + '</p>';
      var files = s === 'reported' ? (r.files || []) : (e && e.files) || [];
      if(files.length) extra += '<div class="rp-ph">' + files.map(function(f){ return '<span class="is-ph" data-b="' + esc(f.bucket || BUCKET) + '" data-p="' + esc(f.path) + '">' + ic('camera', 18) + '</span>'; }).join('') + '</div>';
      var label = s === 'ordered' ? 'Part ordered' : s === 'fixed' ? (r.must ? 'Back in service' : 'Fixed') : s === 'assigned' ? 'Assigned' : 'Reported';
      return '<li class="' + (done ? 'done' : skipped ? 'skip' : 'todo') + (s === r.status ? ' cur' : '') + '"><span class="rp-dot">' + (done ? ic('check', 14) : '') + '</span><div><strong>' + label + (skipped ? ' <span>skipped</span>' : '') + '</strong>' + (sub ? '<small>' + sub + '</small>' : !done ? '<small>' + (s === 'ordered' ? 'Optional' : 'Not yet') + '</small>' : '') + extra + '</div></li>';
    }).join('') + '</ol>';
  }
  function staffOpts(r){
    var rows = (window.fieldStaffCache || []).slice().sort(function(a, b){
      var ma = /admin|manager/i.test(a.role || '') ? 0 : 1, mb = /admin|manager/i.test(b.role || '') ? 0 : 1;
      return (ma - mb) || String(a.display_name).localeCompare(String(b.display_name));
    });
    var u = me(); if(u.uid && !rows.some(function(s){ return s.user_id === u.uid; })) rows.unshift({ user_id: u.uid, display_name: u.username || 'Me', role: u.role });
    return '<option value="">Pick someone…</option>' + rows.map(function(s){ return '<option value="' + esc(s.user_id) + '"' + (s.user_id === r.ownerId ? ' selected' : '') + '>' + esc(s.display_name) + (/admin|manager/i.test(s.role || '') ? ' (manager)' : '') + '</option>'; }).join('');
  }
  function actionsHtml(r){
    if(!mgr() || r.status === 'fixed') return '';
    var p = r.part || {};
    return '<div class="rp-act">' +
      '<div class="rp-act-row"><div class="fx-field"><label for="rp-owner">' + (r.ownerId ? 'Owner' : 'Assign to') + '</label><select class="fx-input" id="rp-owner">' + staffOpts(r) + '</select></div>' +
      '<button type="button" class="fx-btn" data-act="assign">' + (r.ownerId ? 'Reassign' : 'Assign') + '</button></div>' +
      '<details class="rp-part"' + (r.status === 'ordered' ? ' open' : '') + '><summary>' + (r.status === 'ordered' ? 'Part order' : 'Part ordered? (optional)') + '</summary>' +
      '<div class="rp-part-f"><div class="fx-field"><label for="rp-part">Part</label><input class="fx-input" id="rp-part" maxlength="80" placeholder="Brake pads, front" value="' + esc(p.part || '') + '"></div>' +
      '<div class="fx-field"><label for="rp-vendor">Vendor</label><input class="fx-input" id="rp-vendor" maxlength="80" placeholder="NAPA" value="' + esc(p.vendor || '') + '"></div>' +
      '<div class="fx-field"><label for="rp-exp">Expected</label><input class="fx-input" type="date" id="rp-exp" value="' + esc(p.expected || '') + '"></div></div>' +
      '<button type="button" class="fx-btn" data-act="ordered">' + (r.status === 'ordered' ? 'Update part order' : 'Mark part ordered') + '</button></details>' +
      '<div class="fx-field"><label for="rp-note">Note <span class="fx-muted">· optional, goes with the next step</span></label><textarea class="fx-input" id="rp-note" rows="2" maxlength="400" placeholder="' + (r.must ? 'Replaced the bulb, tested' : 'What was done?') + '"></textarea></div>' +
      '<label class="rp-file"><input type="file" accept="image/*" capture="environment" id="rp-file" multiple>' + ic('camera', 18) + '<span id="rp-file-l">Add a photo</span></label>' +
      '</div>';
  }
  function detailHtml(r){
    var m = mgr(), open = r.status !== 'fixed';
    return '<div class="sa-dialog-card rp-card" role="dialog" aria-modal="true" aria-labelledby="rp-d-t"><div class="sa-dialog-head"><div><h5 id="rp-d-t">' + esc(title(r)) + '</h5><p class="rp-d-sub">' + esc(r.truck) + (r.must ? ', <b class="rp-must">Must pass</b>' : '') + ', ' + esc(r.status === 'fixed' ? (r.must ? 'back in service ' : 'fixed ') + F().when(F().dateOf(r.fixedAt || Date.now())) : age(r.reportedAt) === 'Today' ? 'reported today' : age(r.reportedAt) + ' open') + '</p></div><button type="button" class="m-icon-btn" aria-label="Close" data-x>' + ic('x', 22) + '</button></div>' +
      '<div class="sa-dialog-body">' +
      '<div class="rp-d-top">' + pill(r) + (r.ownerName ? '<span class="rp-own"><span class="rp-av">' + esc(F().initials(r.ownerName)) + '</span><span>' + esc(r.ownerName) + '</span></span>' : '') + '</div>' +
      (r.must && open ? '<div class="fx-banner bad">' + ic('alert-triangle', 20) + '<div><strong>' + esc(r.truck) + ' stays out of service</strong><span>Until a manager marks this back in service.</span></div></div>' : '') +
      (!m && open ? '<p class="fx-help rp-ro">' + ic('info', 16) + ' A manager updates repairs. You’ll get a notification when it’s fixed if you reported it.</p>' : '') +
      timelineHtml(r) + actionsHtml(r) +
      '<p class="sa-err" id="rp-err" role="alert" hidden></p>' +
      '<div class="fo-dialog-actions">' + (m && open ? '<button type="button" class="fx-btn" data-x>Close</button><button type="button" class="fx-btn primary' + (r.must ? ' danger' : '') + '" data-act="fixed">' + ic('check', 18) + (r.must ? 'Back in service' : 'Mark fixed') + '</button>' : '<button type="button" class="fx-btn primary" data-x>Close</button>') + '</div>' +
      '</div></div>';
  }
  function fillPhotos(root){
    if(!root || !HubDB.fileUrl) return;
    root.querySelectorAll('.is-ph[data-p]').forEach(function(el){
      Promise.resolve(HubDB.fileUrl(el.getAttribute('data-b'), el.getAttribute('data-p'))).then(function(u){ if(u && el.isConnected && !el.querySelector('img')){ var im = new Image(); im.alt = ''; im.onerror = function(){ im.remove(); }; im.src = u; el.appendChild(im); } }).catch(function(){});
    });
  }
  function dialog(){
    var d = $('fd-repair');
    if(!d){
      d = document.createElement('div'); d.id = 'fd-repair'; d.className = 'sa-dialog fd rp-dlg'; d.hidden = true; document.body.appendChild(d);
      d.addEventListener('click', function(e){ if(e.target === d) close(); });
      d.addEventListener('keydown', function(e){ if(e.key === 'Escape') close(); });
    }
    return d;
  }
  var opener = null;
  function close(){ var d = $('fd-repair'); if(d && !d.hidden){ (window.truckCloseDialog || function(x){ x.hidden = true; })(d); if(opener && opener.focus && opener.isConnected) try{ opener.focus(); }catch(e){} } }
  function paint(r){
    var d = dialog();
    d.innerHTML = detailHtml(r);
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.querySelectorAll('[data-act]').forEach(function(b){ b.onclick = function(){ act(b.getAttribute('data-act')); }; });
    var f = $('rp-file'); if(f) f.onchange = function(){ D.files = Array.from(f.files || []).slice(0, 4); var l = $('rp-file-l'); if(l) l.textContent = D.files.length ? D.files.length + ' photo' + (D.files.length === 1 ? '' : 's') + ' added' : 'Add a photo'; };
    fillPhotos(d);
  }
  function open(id){
    var insp = window.fiInspections ? window.fiInspections() : [];
    var r = find(id, insp); if(!r){ toast('That repair isn’t here any more.', 'error'); return; }
    opener = document.activeElement; D.id = id; D.files = [];
    if(mgr() && typeof fieldStaffList === 'function' && !window.fieldStaffCache) fieldStaffList().then(function(){ var cur = find(D.id, window.fiInspections ? window.fiInspections() : []); var d = $('fd-repair'); if(cur && d && !d.hidden) paint(cur); });
    paint(r);
    var d = dialog(); d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var b = d.querySelector('[data-x]'); if(b) try{ b.focus(); }catch(e){} }, 30);
  }
  function err(m){ var e = $('rp-err'); if(e){ e.textContent = m || ''; e.hidden = !m; } }
  function plain(m){ var e = new Error(m); e.plain = true; return e; }
  // One step on a repair, with no screen attached (the old dialog below and the React Trucks page both use it).
  // kind: 'assign' | 'ordered' | 'fixed'; f: { ownerId, ownerName, part: { part, vendor, expected }, note, files }.
  // A problem with what was typed throws an error marked plain; anything else is a save that failed.
  async function apply(id, kind, f){
    f = f || {};
    if(!mgr()) throw plain('A manager updates repairs.');
    var insp = window.fiInspections ? window.fiInspections() : [], r = find(id, insp);
    if(!r) throw plain('That repair isn’t here any more.');
    var u = me(), note = String(f.note || '').trim(), now = Date.now();
    var next = Object.assign({}, r), ev = { step: kind, by: u.username || '', byId: u.uid || '', at: now };
    if(kind === 'assign'){
      if(!f.ownerId) throw plain('Pick who owns this repair.');
      next.ownerId = f.ownerId; next.ownerName = String(f.ownerName || '').replace(/ \(manager\)$/, '');
      if(r.status === 'reported') next.status = 'assigned';
      ev.step = 'assigned'; ev.owner = next.ownerName;
    } else if(kind === 'ordered'){
      var q = f.part || {}, part = { part: String(q.part || '').trim(), vendor: String(q.vendor || '').trim(), expected: q.expected || '' };
      if(!part.part && !part.vendor && !part.expected && !note) throw plain('Add the part, vendor, expected date or a note.');
      next.part = part; next.status = 'ordered';
    } else if(kind === 'fixed'){
      next.status = 'fixed'; next.fixedAt = now; next.fixedBy = u.username || ''; next.fixedById = u.uid || '';
    } else throw plain('Unknown step.');
    if(note) ev.note = note;
    var files = Array.from(f.files || []).slice(0, 4);
    if(files.length) ev.files = await uploadFiles(next, files);
    next.events = (r.events || []).concat([ev]);
    var saved = await save(next);
    if(kind === 'fixed') await settleInspections(saved, insp, note);
    changed();
    if(kind === 'fixed' && typeof truckLoadInspections === 'function') try{ truckLoadInspections(); }catch(e){ console.warn(e); }
    return { saved: saved, was: r, message: kind === 'assign' ? 'Assigned to ' + next.ownerName : kind === 'ordered' ? 'Part order saved' : (r.must ? r.truck + ' is back in service' : 'Repair marked fixed') };
  }
  async function act(kind){
    if(D.busy || !mgr()) return;
    var sel = $('rp-owner'), opt = sel && sel.options[sel.selectedIndex];
    var f = { ownerId: sel && sel.value, ownerName: opt ? opt.textContent : '', note: ($('rp-note') || {}).value || '', files: D.files,
      part: { part: ($('rp-part') || {}).value || '', vendor: ($('rp-vendor') || {}).value || '', expected: ($('rp-exp') || {}).value || '' } };
    var btns = document.querySelectorAll('#fd-repair [data-act]'); D.busy = true; btns.forEach(function(b){ b.disabled = true; }); err('');
    try{
      var res = await apply(D.id, kind, f);
      D.files = []; D.busy = false;
      toast(res.message, 'success');
      if(kind === 'fixed') close(); else { var cur = find(D.id, window.fiInspections ? window.fiInspections() : []); if(cur) paint(cur); }
    }catch(e){
      D.busy = false; btns.forEach(function(b){ b.disabled = false; });
      err(e && e.plain ? e.message : 'Couldn’t save: ' + (e && e.message || e));
    }
  }
  // The steps of a repair as plain data, for a timeline: [{ step, label, state: 'done' | 'skip' | 'todo', cur, by, at, note, files, owner, part, repeats }].
  function steps(r){
    var cur = STEPS.indexOf(r.status);
    return STEPS.map(function(s, i){
      var e = eventFor(r, s), done = !!(i <= cur && (e || i === 0 || s === r.status));
      return { step: s, label: s === 'ordered' ? 'Part ordered' : s === 'fixed' ? (r.must ? 'Back in service' : 'Fixed') : s === 'assigned' ? 'Assigned' : 'Reported',
        state: done ? 'done' : i < cur ? 'skip' : 'todo', cur: s === r.status,
        by: s === 'reported' ? (r.reportedBy || '') : (e && e.by) || '', at: s === 'reported' ? (r.reportedAt || 0) : (e && e.at) || 0,
        note: s === 'reported' ? (r.note || '') : (e && e.note) || '', files: s === 'reported' ? (r.files || []) : (e && e.files) || [],
        owner: s === 'assigned' && done ? (r.ownerName || '') : '', part: s === 'ordered' && done ? (r.part || null) : null,
        repeats: s === 'reported' ? (r.repeats || []) : [] };
    });
  }
  // A manager marks a whole inspection resolved (no screen attached): closes the repairs that came only from it.
  async function resolveInspection(id, note){
    if(typeof window.truckResolveData !== 'function') throw new Error('the resolve step is not loaded');
    note = String(note || '').trim();
    var before = items(window.fiInspections ? window.fiInspections() : []).filter(function(r){ return !r.lazy && isOpen(r) && r.inspIds.indexOf(String(id)) >= 0 && r.inspIds.length === 1; });
    var x = await window.truckResolveData(id, note), u = me();
    for(var i = 0; i < before.length; i++){
      var r = before[i];
      try{ await save(Object.assign({}, r, { status: 'fixed', fixedAt: Date.now(), fixedBy: u.username || '', fixedById: u.uid || '', events: (r.events || []).concat([{ step: 'fixed', by: u.username || '', byId: u.uid || '', at: Date.now(), note: note || 'Resolved with the inspection' }]) })); }catch(e){ console.warn(e); }
    }
    if(before.length) changed();
    return x;
  }

  window.HQRepairs = {
    load: load, items: items, openItems: openItems, forTruck: forTruck, myTrucks: myTrucks, listHtml: listHtml, badge: badge,
    open: open, fillPhotos: fillPhotos, repairId: repairId, stepName: stepName,
    find: function(id){ return find(id, window.fiInspections ? window.fiInspections() : []); }, apply: apply, steps: steps, resolveInspection: resolveInspection,
    onChange: function(fn){ R.listeners.push(fn); }, get loaded(){ return R.loaded; }
  };
})();
