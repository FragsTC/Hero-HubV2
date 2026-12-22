// Hero HQ truck maintenance schedule: per truck, a list of items (oil change, tire rotation, registration...) that come
// due by mileage and/or months after the last service, or on a fixed date. Shown in Truck Inspections as a
// "Maintenance" card (due soon and overdue across all trucks first, then one truck's detail) and a badge per truck
// in the fleet list. Managers and admins set it up, edit items, log services and set mileage by hand; everyone else reads.
//
// Records live in hub_truck_maintenance (20261205000000_hub_truck_maintenance.sql), one row per item:
//   { truck, name, kind: 'interval' | 'date', everyMiles, everyMonths, dueDate, lastDate, lastMiles, lastAt,
//     history: [{ date, miles, cost, note, files, by, byId, at }] }
//   'interval': due everyMonths after lastDate and/or everyMiles after lastMiles, whichever comes first.
//   'date': due on dueDate; logging a service rolls dueDate on by everyMonths from the old due date (or to the date
//   the manager picks).
// and one row per truck for mileage set by hand (id mtm-<truck>): { truck, kind: 'mileage', miles, date, at, by, byId }.
//
// Truck mileage (not the pressure-washer engine hours) is an optional field on inspections (record.mileage) and on the
// PW Hours "Start" entries Start my day writes (hub_pw_logs, record.mileage; js/fieldops.js). A truck's current mileage
// is the newest (by date, then time) of inspection mileage, Start my day mileage, the hand-set mileage and the mileage
// on its last services. Status: Overdue (past the date or the mileage), Due soon (within 14 days or 500 miles), OK.
// The weekday 8am reminder to managers (hub_private.maintenance_due_alert) uses the same rules; keep them in step.
(function(){
  'use strict';
  var TABLE = 'hub_truck_maintenance', BUCKET = 'hub-asset-uploads', SOON_DAYS = 14, SOON_MILES = 500;
  // pw: PW Hours entries that carry a truck mileage (Start my day), loaded with the schedule.
  var M = { recs: {}, pw: [], loaded: false, loading: null, live: false, listeners: [], truck: '' };
  var DEFAULTS = [
    { key: 'oil', name: 'Oil change', kind: 'interval', everyMiles: 5000, everyMonths: 6 },
    { key: 'tires', name: 'Tire rotation', kind: 'interval', everyMiles: 7500 },
    { key: 'reg', name: 'Registration', kind: 'date', everyMonths: 12 },
    { key: 'ins', name: 'Insurance', kind: 'date' },
    { key: 'insp', name: 'State inspection', kind: 'date', everyMonths: 12 }
  ];

  function F(){ return window.HQField; }
  function $(id){ return document.getElementById(id); }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s){ return window.hhIcon ? window.hhIcon(n, s || 18) : ''; }
  function tag(t){ return String(t || '').trim().toUpperCase(); }
  function me(){ return window.authUser || {}; }
  function mgr(){ try{ return assetCanManageAssignments(); }catch(e){ return false; } }
  function toast(m, k){ if(window.hhToast) window.hhToast(m, k); else if(window.pwShowToast) pwShowToast(m, 'green'); }
  function today(){ return typeof assetToday === 'function' ? assetToday() : new Date().toISOString().split('T')[0]; }
  function num(v){ var n = parseFloat(String(v == null ? '' : v).replace(/[,\s$]/g, '')); return isFinite(n) ? n : NaN; }
  function pos(v){ var n = num(v); return isFinite(n) && n > 0 ? n : null; }
  function isDate(d){ return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')); }
  function miles(n){ return Math.round(n).toLocaleString('en-US'); }
  function slug(t){ return String(tag(t) || 'TRUCK').replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'TRUCK'; }
  function shortDate(d){ return F() ? F().shortDate(d) : d; }
  function longDate(d){ return d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; }
  // Same as Postgres date + n months: the day is kept, or clamped to the month's last day (Jan 31 + 1 -> Feb 28).
  function addMonths(d, n){
    if(!isDate(d) || !n) return '';
    var y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + Math.round(n), day = +d.slice(8, 10);
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return y + '-' + String(m + 1).padStart(2, '0') + '-' + String(Math.min(day, last)).padStart(2, '0');
  }
  function days(a, b){ return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000); }

  // ---------- data ----------
  async function load(force){
    if(M.loaded && !force) return M.recs;
    if(M.loading) return M.loading;
    M.loading = (async function(){
      try{ var m = await HubDB.getMap(TABLE); M.recs = {}; Object.keys(m || {}).forEach(function(k){ if(m[k]) M.recs[m[k].id || k] = Object.assign({ id: k }, m[k]); }); }
      catch(e){ console.warn('Hero HQ: could not load truck maintenance', e); }
      try{ var pw = await HubDB.getMap('hub_pw_logs'); M.pw = Object.values(pw || {}).filter(function(x){ return x && pos(x.mileage); }); }
      catch(e){ console.warn('Hero HQ: could not load Start my day mileage', e); }
      M.loaded = true;
      if(!M.live && HubDB.subscribe){
        M.live = true;
        HubDB.subscribe(TABLE, function(){ clearTimeout(load.t); load.t = setTimeout(function(){ load(true).then(changed); }, 300); });
      }
      return M.recs;
    })();
    try{ return await M.loading; } finally { M.loading = null; }
  }
  function changed(){ M.listeners.slice().forEach(function(fn){ try{ fn(); }catch(e){ console.warn(e); } }); }
  function all(){ return Object.keys(M.recs).map(function(k){ return M.recs[k]; }); }
  function itemsOf(truck){ return all().filter(function(r){ return r.kind !== 'mileage' && tag(r.truck) === tag(truck); }); }
  function mileageRow(truck){ return all().filter(function(r){ return r.kind === 'mileage' && tag(r.truck) === tag(truck); })[0] || null; }

  // Newest mileage reading for a truck: { miles, date, src: 'inspection' | 'start' | 'manual' | 'service', who }.
  function current(truck, insp){
    var out = [];
    function add(list, src){ (list || []).forEach(function(x){ var n = pos(x.mileage); if(n && tag(x.truck) === tag(truck)) out.push({ miles: n, date: isDate(x.date) ? x.date : (x.ts ? F().dateOf(x.ts) : ''), ts: x.ts || 0, src: src, who: x.employee || '' }); }); }
    add(insp, 'inspection');
    add(M.pw, 'start');
    var mr = mileageRow(truck); if(mr && pos(mr.miles)) out.push({ miles: pos(mr.miles), date: mr.date || '', ts: mr.at || 0, src: 'manual', who: mr.by || '' });
    itemsOf(truck).forEach(function(r){ if(pos(r.lastMiles)) out.push({ miles: pos(r.lastMiles), date: r.lastDate || '', ts: r.lastAt || 0, src: 'service', who: r.name }); });
    out.sort(function(a, b){ return (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || (b.ts - a.ts); });
    return out[0] || null;
  }

  // { state: 'overdue' | 'soon' | 'ok' | 'none', dueDate, dueMiles, daysLeft, milesLeft }
  function status(r, cur, day){
    day = day || today();
    var dueDate = '', dueMiles = null, c = cur && cur.miles;
    if(r.kind === 'date') dueDate = isDate(r.dueDate) ? r.dueDate : '';
    else {
      if(pos(r.everyMonths) && isDate(r.lastDate)) dueDate = addMonths(r.lastDate, pos(r.everyMonths));
      if(pos(r.everyMiles) && isFinite(num(r.lastMiles))) dueMiles = num(r.lastMiles) + pos(r.everyMiles);
    }
    var s = { dueDate: dueDate, dueMiles: dueMiles, daysLeft: dueDate ? days(day, dueDate) : null, milesLeft: dueMiles != null && c ? dueMiles - c : null };
    if(!dueDate && (dueMiles == null || !c)) s.state = 'none';
    else if((dueDate && s.daysLeft < 0) || (s.milesLeft != null && s.milesLeft <= 0)) s.state = 'overdue';
    else if((dueDate && s.daysLeft <= SOON_DAYS) || (s.milesLeft != null && s.milesLeft <= SOON_MILES)) s.state = 'soon';
    else s.state = 'ok';
    return s;
  }
  var RANK = { overdue: 0, soon: 1, none: 2, ok: 3 };
  function rows(truck, insp){
    var cur = current(truck, insp);
    return itemsOf(truck).map(function(r){ return { r: r, s: status(r, cur), cur: cur }; })
      .sort(function(a, b){ return (RANK[a.s.state] - RANK[b.s.state]) || ((a.s.daysLeft == null ? 1e9 : a.s.daysLeft) - (b.s.daysLeft == null ? 1e9 : b.s.daysLeft)) || String(a.r.name).localeCompare(String(b.r.name)); });
  }
  function truckNames(insp){
    var seen = {}, out = [];
    (F() ? F().trucks(insp) : []).forEach(function(t){ seen[tag(t.name)] = 1; out.push(t.name); });
    all().forEach(function(r){ if(r.truck && !seen[tag(r.truck)]){ seen[tag(r.truck)] = 1; out.push(r.truck); } });
    return out;
  }
  function attention(insp){
    var out = [];
    truckNames(insp).forEach(function(t){ rows(t, insp).forEach(function(x){ if(x.s.state === 'overdue' || x.s.state === 'soon') out.push(x); }); });
    return out.sort(function(a, b){ return (RANK[a.s.state] - RANK[b.s.state]) || ((a.s.daysLeft == null ? 1e9 : a.s.daysLeft) - (b.s.daysLeft == null ? 1e9 : b.s.daysLeft)); });
  }

  // ---------- wording ----------
  function every(r){
    if(r.kind === 'date') return pos(r.everyMonths) ? (pos(r.everyMonths) === 12 ? 'Yearly' : 'Every ' + pos(r.everyMonths) + ' months') + ', by date' : 'By date';
    var p = [];
    if(pos(r.everyMiles)) p.push(miles(pos(r.everyMiles)) + ' mi');
    if(pos(r.everyMonths)) p.push(pos(r.everyMonths) === 12 ? '12 months' : pos(r.everyMonths) + ' month' + (pos(r.everyMonths) === 1 ? '' : 's'));
    return p.length ? 'Every ' + p.join(' or ') : 'No schedule';
  }
  function lastText(r){
    if(!isDate(r.lastDate) && !pos(r.lastMiles)) return 'Not logged';
    return [isDate(r.lastDate) ? shortDate(r.lastDate) + (r.lastDate.slice(0, 4) !== today().slice(0, 4) ? ', ' + r.lastDate.slice(0, 4) : '') : '', pos(r.lastMiles) ? miles(pos(r.lastMiles)) + ' mi' : ''].filter(Boolean).join(', ');
  }
  function dueText(s){
    var p = [];
    if(s.dueDate) p.push(longDate(s.dueDate));
    if(s.dueMiles != null) p.push(miles(s.dueMiles) + ' mi');
    return p.join(' or ') || '—';
  }
  // How far off it is. Overdue / due soon show only the side (date or miles) that makes it so.
  function leftText(s){
    var p = [], d = s.daysLeft, m = s.milesLeft;
    if(s.state === 'overdue'){ if(d != null && d >= 0) d = null; if(m != null && m > 0) m = null; }
    else if(s.state === 'soon'){ if(d != null && d > SOON_DAYS) d = null; if(m != null && m > SOON_MILES) m = null; }
    s = { daysLeft: d, milesLeft: m };
    if(s.daysLeft != null) p.push(s.daysLeft < 0 ? -s.daysLeft + ' day' + (s.daysLeft === -1 ? '' : 's') + ' late' : s.daysLeft === 0 ? 'due today' : 'in ' + s.daysLeft + ' day' + (s.daysLeft === 1 ? '' : 's'));
    if(s.milesLeft != null) p.push(s.milesLeft <= 0 ? miles(-s.milesLeft) + ' mi over' : miles(s.milesLeft) + ' mi to go');
    return p.join(', ');
  }
  function pill(s){
    var t = { overdue: ['bad', 'Overdue'], soon: ['warn', 'Due soon'], ok: ['ok', 'OK'], none: ['', 'Not set'] }[s.state];
    return '<span class="fx-pill ' + t[0] + '"><span class="d"></span>' + t[1] + '</span>';
  }
  function curText(cur){
    if(!cur) return 'No mileage yet';
    return miles(cur.miles) + ' mi';
  }
  function curSub(cur){
    if(!cur) return mgr() ? 'Set it here, or it comes from the next inspection or Start my day.' : 'It comes from the next inspection or Start my day.';
    return (cur.src === 'inspection' ? 'From an inspection' : cur.src === 'start' ? 'From Start my day' : cur.src === 'manual' ? 'Set by ' + (cur.who || 'a manager') : 'At the last ' + String(cur.who || 'service').toLowerCase()) + (cur.date ? ', ' + (F() ? F().when(cur.date) : cur.date) : '');
  }

  // ---------- markup ----------
  // Fleet list badge: a button when something on the truck is due soon or overdue.
  function badge(truck, insp){
    var list = rows(truck, insp).filter(function(x){ return x.s.state === 'overdue' || x.s.state === 'soon'; });
    if(!list.length) return '';
    var over = list.filter(function(x){ return x.s.state === 'overdue'; }).length;
    var label = over ? over + ' overdue' : list.length + ' due soon';
    return '<button type="button" class="mt-badge ' + (over ? 'bad' : 'warn') + '" onclick="fiMaintFor(this.getAttribute(\'data-t\'))" data-t="' + esc(truck) + '" aria-label="Maintenance on ' + esc(truck) + ': ' + label + '">' + ic('calendar-event', 14) + label + '</button>';
  }
  function actBtns(x){
    if(!mgr()) return '';
    return '<button type="button" class="fx-btn sm" data-mt-log="' + esc(x.r.id) + '">Log service</button>';
  }
  function attnRow(x){
    return '<div class="mt-row mt-attn"><span class="mt-ic ' + x.s.state + '">' + ic(x.r.kind === 'date' ? 'calendar-event' : 'gauge', 20) + '</span>' +
      '<span class="mt-what"><strong>' + esc(x.r.name) + '</strong><small>' + esc(x.r.truck) + ', due ' + esc(dueText(x.s)) + '</small></span>' +
      '<span class="mt-left">' + esc(leftText(x.s)) + '</span><span class="mt-st">' + pill(x.s) + '</span><span class="mt-act">' + actBtns(x) + '</span></div>';
  }
  function itemRow(x){
    return '<div class="mt-row mt-item"><span class="mt-what"><strong>' + esc(x.r.name) + '</strong><small>' + esc(every(x.r)) + '</small></span>' +
      '<span class="mt-c"><span class="lbl">Last done</span><b>' + esc(lastText(x.r)) + '</b></span>' +
      '<span class="mt-c"><span class="lbl">Next due</span><b>' + esc(dueText(x.s)) + '</b>' + (x.s.state !== 'none' ? '<small>' + esc(leftText(x.s)) + '</small>' : '<small>' + (x.r.kind === 'date' ? 'Set a due date' : 'Log a service to start') + '</small>') + '</span>' +
      '<span class="mt-st">' + pill(x.s) + '</span>' +
      '<span class="mt-act">' + (mgr() ? actBtns(x) + '<button type="button" class="m-icon-btn mt-edit" data-mt-edit="' + esc(x.r.id) + '" aria-label="Edit ' + esc(x.r.name) + '">' + ic('edit', 16) + '</button>' : '') + '</span></div>';
  }
  function historyHtml(truck){
    var h = [];
    itemsOf(truck).forEach(function(r){ (r.history || []).forEach(function(e){ h.push({ e: e, r: r }); }); });
    if(!h.length) return '';
    h.sort(function(a, b){ return (a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : 0) || ((b.e.at || 0) - (a.e.at || 0)); });
    return '<details class="mt-hist"><summary>' + ic('history', 16) + 'Service history <b>' + h.length + '</b></summary><ul>' + h.map(function(x){
      var e = x.e, bits = [pos(e.miles) ? miles(pos(e.miles)) + ' mi' : '', pos(e.cost) ? '$' + pos(e.cost).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '', e.by ? esc(e.by) : ''].filter(Boolean);
      return '<li><span class="mt-h-d">' + esc(longDate(e.date)) + '</span><span class="mt-h-w"><strong>' + esc(x.r.name) + '</strong>' + (bits.length ? '<small>' + bits.join(', ') + '</small>' : '') + (e.note ? '<p>' + esc(e.note) + '</p>' : '') +
        (e.files && e.files.length && typeof assetFileLinks === 'function' ? assetFileLinks(e.files) : '') + '</span></li>';
    }).join('') + '</ul></details>';
  }
  function detailHtml(truck, insp){
    var list = rows(truck, insp), cur = current(truck, insp), m = mgr();
    var head = '<div class="mt-truck-h"><div class="mt-mi"><span class="mt-mi-ic">' + ic('gauge', 20) + '</span><div><small>Current mileage</small><strong>' + esc(curText(cur)) + '</strong><span>' + esc(curSub(cur)) + '</span></div></div>' +
      (m ? '<div class="mt-truck-b"><button type="button" class="fx-btn sm" data-mt-miles="' + esc(truck) + '">' + ic('gauge', 16) + 'Set mileage</button>' + (list.length ? '<button type="button" class="fx-btn sm" data-mt-add="' + esc(truck) + '">' + ic('plus', 16) + 'Add item</button>' : '') + '</div>' : '') + '</div>';
    if(!list.length) return head + '<div class="fx-empty"><strong>No maintenance schedule for ' + esc(truck) + ' yet</strong>' +
      (m ? 'Start with oil changes, tire rotation, registration, insurance and state inspection.<div class="mt-empty-b"><button type="button" class="fx-btn primary sm" data-mt-setup="' + esc(truck) + '">Set up maintenance</button><button type="button" class="fx-btn sm" data-mt-add="' + esc(truck) + '">' + ic('plus', 16) + 'Add one item</button></div>' : 'A manager sets it up.') + '</div>';
    return head + '<div class="mt-head" aria-hidden="true"><span>Item</span><span>Last done</span><span>Next due</span><span>Status</span><span></span></div>' + list.map(itemRow).join('') + historyHtml(truck);
  }
  // The "Maintenance" card under the repairs. opts.truck picks the truck shown in detail.
  function sectionHtml(insp, opts){
    opts = opts || {};
    var names = truckNames(insp), attn = attention(insp), over = attn.filter(function(x){ return x.s.state === 'overdue'; }).length;
    if(!M.truck || !names.some(function(t){ return tag(t) === tag(M.truck); })){ M.truck = (attn[0] && attn[0].r.truck) || names[0] || ''; }
    var sum = [over ? '<span class="mt-sum bad">' + over + ' overdue</span>' : '', attn.length - over ? '<span class="mt-sum warn">' + (attn.length - over) + ' due soon</span>' : ''].join('');
    var chips = names.map(function(t){
      var r = rows(t, insp), o = r.some(function(x){ return x.s.state === 'overdue'; }), s = !o && r.some(function(x){ return x.s.state === 'soon'; });
      var on = tag(t) === tag(M.truck);
      return '<button type="button" class="fx-chip' + (on ? ' on' : '') + '" role="tab" aria-selected="' + on + '" data-mt-truck="' + esc(t) + '">' + (o || s ? '<span class="fx-dot ' + (o ? 'bad' : 'warn') + '"></span>' : '') + esc(t) + '</button>';
    }).join('');
    return '<section class="fx-card mt" id="fi-maint" aria-labelledby="fi-mt-t"><div class="is-h"><h3 id="fi-mt-t">Maintenance' + (attn.length ? ' <b>' + attn.length + '</b>' : '') + '</h3><div class="mt-h-r">' + sum + '</div></div>' +
      (attn.length ? '<div class="mt-sub">Needs attention</div>' + attn.map(attnRow).join('')
        : '<div class="mt-clear">' + ic('check', 18) + '<span>' + (all().some(function(r){ return r.kind !== 'mileage'; }) ? 'Nothing due in the next 14 days or 500 miles.' : 'No maintenance schedules yet.' + (mgr() ? ' Pick a truck below to set one up.' : '')) + '</span></div>') +
      (names.length ? '<div class="mt-trucks" role="tablist" aria-label="Truck">' + chips + '</div><div class="mt-truck" role="tabpanel">' + detailHtml(M.truck, insp) + '</div>' : '') + '</section>';
  }
  // Clicks inside the card (it is re-rendered often, so one delegated listener on the root).
  function wire(root, insp){
    if(!root || root.__mtWired) return; root.__mtWired = true;
    root.addEventListener('click', function(e){
      var b = e.target.closest && e.target.closest('[data-mt-truck],[data-mt-log],[data-mt-edit],[data-mt-add],[data-mt-setup],[data-mt-miles]'); if(!b || !root.contains(b)) return;
      var ins = window.fiInspections ? window.fiInspections() : [];
      if(b.hasAttribute('data-mt-truck')){ M.truck = b.getAttribute('data-mt-truck'); changed(); return; }
      if(b.hasAttribute('data-mt-log')) openLog(b.getAttribute('data-mt-log'), ins, b);
      else if(b.hasAttribute('data-mt-edit')) openItem(b.getAttribute('data-mt-edit'), '', b);
      else if(b.hasAttribute('data-mt-add')) openItem('', b.getAttribute('data-mt-add'), b);
      else if(b.hasAttribute('data-mt-setup')) openSetup(b.getAttribute('data-mt-setup'), ins, b);
      else if(b.hasAttribute('data-mt-miles')) openMiles(b.getAttribute('data-mt-miles'), ins, b);
    });
  }

  // ---------- saving ----------
  async function save(r){
    var data = Object.assign({}, r);
    await HubDB.put(TABLE, data.id, data);
    M.recs[data.id] = data;
    return data;
  }
  async function remove(id){
    if(HubDB.remove) await HubDB.remove(TABLE, id); else if(HubDB.del) await HubDB.del(TABLE, id); else throw new Error('Removing is not available');
    delete M.recs[id];
  }
  async function uploadFiles(truck, id, files){
    var out = [], base = slug(truck) + '/maint-' + id + '/';
    for(var i = 0; i < files.length; i++){
      var f = files[i], path = base + Date.now() + '-' + i + '-' + (typeof assetSafeName === 'function' ? assetSafeName(f.name || 'receipt.jpg') : 'receipt.jpg');
      var saved = await HubDB.upload(BUCKET, path, f);
      out.push({ name: f.name || 'receipt', type: f.type || '', size: f.size || 0, bucket: BUCKET, path: saved, uploadedAt: Date.now() });
    }
    return out;
  }
  function newId(truck){ return 'mt-' + slug(truck).toLowerCase() + '-' + (HubDB.newId ? String(HubDB.newId()).replace(/[^\w-]/g, '').slice(-10) : Date.now().toString(36)); }

  // ---------- dialogs ----------
  var D = { files: [], busy: false, opener: null };
  function dialog(){
    var d = $('fd-maint');
    if(!d){
      d = document.createElement('div'); d.id = 'fd-maint'; d.className = 'sa-dialog fd rp-dlg mt-dlg'; d.hidden = true; document.body.appendChild(d);
      d.addEventListener('click', function(e){ if(e.target === d) close(); });
      d.addEventListener('keydown', function(e){ if(e.key === 'Escape') close(); });
    }
    return d;
  }
  function close(){ var d = $('fd-maint'); if(d && !d.hidden){ (window.truckCloseDialog || function(x){ x.hidden = true; })(d); var o = D.opener; if(o && o.focus && o.isConnected) try{ o.focus(); }catch(e){} } }
  function show(title, sub, body, okLabel, onOk, extraLeft){
    var d = dialog(); D.files = []; D.busy = false;
    d.innerHTML = '<div class="sa-dialog-card rp-card mt-card" role="dialog" aria-modal="true" aria-labelledby="mt-d-t"><div class="sa-dialog-head"><div><h5 id="mt-d-t">' + esc(title) + '</h5>' + (sub ? '<p class="rp-d-sub">' + esc(sub) + '</p>' : '') + '</div><button type="button" class="m-icon-btn" aria-label="Close" data-x>' + ic('x', 22) + '</button></div>' +
      '<div class="sa-dialog-body">' + body + '<p class="sa-err" id="mt-err" role="alert" hidden></p>' +
      '<div class="fo-dialog-actions">' + (extraLeft || '') + '<button type="button" class="fx-btn" data-x>Cancel</button><button type="button" class="fx-btn primary" id="mt-ok">' + esc(okLabel) + '</button></div></div></div>';
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    var f = $('mt-file'); if(f) f.onchange = function(){ D.files = Array.from(f.files || []).slice(0, 4); var l = $('mt-file-l'); if(l) l.textContent = D.files.length ? D.files.length + ' file' + (D.files.length === 1 ? '' : 's') + ' added' : 'Add a photo or receipt'; };
    var ok = $('mt-ok');
    ok.onclick = async function(){
      if(D.busy) return;
      err('');
      D.busy = true; ok.disabled = true;
      try{ var done = await onOk(); D.busy = false; ok.disabled = false; if(done !== false){ close(); changed(); } }
      catch(e){ D.busy = false; ok.disabled = false; err('Couldn’t save: ' + (e && e.message || e)); }
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var i = d.querySelector('.sa-dialog-body input:not([type=checkbox]):not([type=radio]):not([type=file]), .sa-dialog-body select'); if(i) try{ i.focus(); }catch(e){} }, 30);
    return d;
  }
  function err(m){ var e = $('mt-err'); if(e){ e.textContent = m || ''; e.hidden = !m; } }
  function val(id){ return String(($(id) || {}).value || '').trim(); }
  function field(id, label, input, hint){ return '<div class="fx-field"><label for="' + id + '">' + label + (hint ? ' <span class="fx-muted">· ' + hint + '</span>' : '') + '</label>' + input + '</div>'; }
  function numInput(id, v, ph, unit){ return '<span class="fx-suffix"><input class="fx-input" id="' + id + '" inputmode="numeric" placeholder="' + esc(ph || '') + '" value="' + esc(v == null ? '' : v) + '"><span>' + unit + '</span></span>'; }
  function dateInput(id, v){ return '<input class="fx-input" type="date" id="' + id + '" value="' + esc(v || '') + '">'; }
  // A typed number: '' when empty, NaN when not a number.
  function readNum(id){ var s = val(id); if(!s) return ''; var n = num(s); return isFinite(n) && n >= 0 ? n : NaN; }

  function openLog(id, insp, opener){
    if(!mgr()) return;
    var r = M.recs[id]; if(!r){ toast('That item isn’t here any more.', 'error'); return; }
    D.opener = opener || document.activeElement;
    var cur = current(r.truck, insp), t = today();
    var nextDue = r.kind === 'date' ? (function(){ var d = isDate(r.dueDate) ? r.dueDate : '', m = pos(r.everyMonths); if(!m) return ''; if(!d) return addMonths(t, m); do{ d = addMonths(d, m); }while(d <= t); return d; })() : '';
    var body = '<div class="mt-form">' +
      '<div class="mt-2">' + field('mt-date', 'Date', dateInput('mt-date', t)) + field('mt-miles', 'Mileage', numInput('mt-miles', '', cur ? miles(cur.miles) : 'Optional', 'mi'), cur ? 'last ' + miles(cur.miles) : 'optional') + '</div>' +
      (r.kind === 'date' ? field('mt-next', 'Next due', dateInput('mt-next', nextDue), pos(r.everyMonths) ? 'moved on ' + pos(r.everyMonths) + ' months' : 'when it’s due again') : '') +
      '<div class="mt-2">' + field('mt-cost', 'Cost', '<span class="fx-suffix mt-cost"><input class="fx-input" id="mt-cost" inputmode="decimal" placeholder="Optional"><span>$</span></span>') + '<div></div></div>' +
      field('mt-note', 'Note', '<textarea class="fx-input" id="mt-note" rows="2" maxlength="400" placeholder="' + (r.kind === 'date' ? 'Renewed online, sticker on' : 'Shop, oil type, anything else') + '"></textarea>', 'optional') +
      '<label class="rp-file"><input type="file" accept="image/*,application/pdf" id="mt-file" multiple>' + ic('camera', 18) + '<span id="mt-file-l">Add a photo or receipt</span></label></div>';
    show('Log service: ' + r.name, r.truck + ', ' + every(r), body, 'Log service', async function(){
      var date = val('mt-date') || t, mi = readNum('mt-miles'), cost = readNum('mt-cost'), note = val('mt-note'), next = val('mt-next');
      if(!isDate(date)){ err('Pick the date it was done.'); return false; }
      if(date > t){ err('The date can’t be in the future.'); return false; }
      if(mi !== '' && !isFinite(mi)){ err('Mileage should be a number.'); return false; }
      if(cost !== '' && !isFinite(cost)){ err('Cost should be a number.'); return false; }
      var u = me(), now = Date.now(), files = D.files.length ? await uploadFiles(r.truck, r.id, D.files) : [];
      var e = { date: date, by: u.username || '', byId: u.uid || '', at: now };
      if(mi !== '') e.miles = mi; if(cost !== '') e.cost = cost; if(note) e.note = note; if(files.length) e.files = files;
      var next2 = Object.assign({}, r, { lastDate: date, lastAt: now, history: (r.history || []).concat([e]) });
      if(mi !== '') next2.lastMiles = mi; else delete next2.lastMiles;
      if(r.kind === 'date'){ if(isDate(next)) next2.dueDate = next; else if(next){ err('Pick the next due date.'); return false; } }
      await save(next2);
      toast(r.name + ' logged for ' + r.truck, 'success');
    });
  }

  function openItem(id, truck, opener){
    if(!mgr()) return;
    var r = id ? M.recs[id] : null; if(id && !r) return;
    truck = r ? r.truck : truck;
    D.opener = opener || document.activeElement;
    var kind = r ? (r.kind === 'date' ? 'date' : 'interval') : 'interval';
    var body = '<div class="mt-form">' + field('mt-name', 'Name', '<input class="fx-input" id="mt-name" maxlength="60" placeholder="Brake check" value="' + esc(r ? r.name : '') + '">') +
      '<div class="fx-field"><span class="lbl">Comes due</span><div class="fx-seg mt-kind" role="radiogroup" aria-label="Comes due">' +
      '<button type="button" role="radio" data-k="interval" aria-checked="' + (kind === 'interval') + '" class="' + (kind === 'interval' ? 'on' : '') + '">Every N miles / months</button>' +
      '<button type="button" role="radio" data-k="date" aria-checked="' + (kind === 'date') + '" class="' + (kind === 'date' ? 'on' : '') + '">On a date</button></div></div>' +
      '<div class="mt-k" data-for="interval"' + (kind === 'interval' ? '' : ' hidden') + '><div class="mt-2">' + field('mt-every-mi', 'Every', numInput('mt-every-mi', r && pos(r.everyMiles) || '', '5,000', 'mi'), 'and / or') + field('mt-every-mo', 'Every', numInput('mt-every-mo', r && r.kind !== 'date' && pos(r.everyMonths) || '', '6', 'mo')) + '</div>' +
      '<div class="mt-2">' + field('mt-last-d', 'Last done', dateInput('mt-last-d', r && r.lastDate || ''), 'optional') + field('mt-last-mi', 'At', numInput('mt-last-mi', r && pos(r.lastMiles) || '', 'Optional', 'mi')) + '</div></div>' +
      '<div class="mt-k" data-for="date"' + (kind === 'date' ? '' : ' hidden') + '><div class="mt-2">' + field('mt-due', 'Due date', dateInput('mt-due', r && r.dueDate || '')) + field('mt-rep', 'Repeats every', numInput('mt-rep', r && r.kind === 'date' && pos(r.everyMonths) || '', '12', 'mo'), 'optional') + '</div></div>' +
      '<p class="fx-help">Due soon is 14 days or 500 miles before it’s due.</p></div>';
    var del = r ? '<button type="button" class="fx-btn ghost mt-del" id="mt-del">' + ic('trash', 16) + 'Remove</button>' : '';
    var d = show(r ? 'Edit ' + r.name : 'Add a maintenance item', truck, body, r ? 'Save changes' : 'Add item', async function(){
      var k = (d.querySelector('.mt-kind .on') || {}).getAttribute ? d.querySelector('.mt-kind .on').getAttribute('data-k') : 'interval';
      var name = val('mt-name'); if(!name){ err('Give it a name.'); return false; }
      var o = Object.assign({}, r || { id: newId(truck), truck: truck, history: [] }, { name: name.slice(0, 60), kind: k });
      if(k === 'interval'){
        var em = readNum('mt-every-mi'), eo = readNum('mt-every-mo'), lm = readNum('mt-last-mi'), ld = val('mt-last-d');
        if([em, eo, lm].some(function(v){ return v !== '' && !isFinite(v); })){ err('Miles and months should be numbers.'); return false; }
        if(!em && !eo){ err('Set every how many miles or months.'); return false; }
        if(ld && !isDate(ld)){ err('Pick a valid last-done date.'); return false; }
        o.everyMiles = em || null; o.everyMonths = eo || null; o.lastDate = ld || ''; if(lm !== '') o.lastMiles = lm; else delete o.lastMiles;
        delete o.dueDate;
      } else {
        var due = val('mt-due'), rep = readNum('mt-rep');
        if(!isDate(due)){ err('Pick the due date.'); return false; }
        if(rep !== '' && !isFinite(rep)){ err('Repeats every should be a number of months.'); return false; }
        o.dueDate = due; o.everyMonths = rep || null; delete o.everyMiles;
      }
      await save(o);
      toast(r ? 'Saved' : name + ' added to ' + truck, 'success');
    }, del);
    d.querySelectorAll('.mt-kind button').forEach(function(b){ b.onclick = function(){
      d.querySelectorAll('.mt-kind button').forEach(function(x){ var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
      d.querySelectorAll('.mt-k').forEach(function(p){ p.hidden = p.getAttribute('data-for') !== b.getAttribute('data-k'); });
    }; });
    var db = $('mt-del'); if(db) db.onclick = async function(){
      if(!window.confirm('Remove ' + r.name + ' from ' + r.truck + '? Its service history goes with it.')) return;
      try{ await remove(r.id); close(); changed(); toast(r.name + ' removed', 'success'); }catch(e){ err('Couldn’t remove: ' + (e && e.message || e)); }
    };
  }

  function openSetup(truck, insp, opener){
    if(!mgr()) return;
    D.opener = opener || document.activeElement;
    var cur = current(truck, insp), have = {}; itemsOf(truck).forEach(function(r){ have[String(r.name).toLowerCase()] = 1; });
    var list = DEFAULTS.filter(function(x){ return !have[x.name.toLowerCase()]; });
    var body = '<p class="fx-help">Untick anything this truck doesn’t need. Fill in what you know; you can log a service later.</p>' +
      '<div class="mt-form">' + field('mt-cur', 'Current mileage', numInput('mt-cur', '', cur ? miles(cur.miles) : 'e.g. 84,200', 'mi'), cur ? 'last ' + miles(cur.miles) : 'optional') +
      '<div class="mt-setup">' + list.map(function(x){
        return '<div class="mt-def"><label class="mt-def-h"><input type="checkbox" id="mt-on-' + x.key + '" checked><span><strong>' + esc(x.name) + '</strong><small>' + esc(every(x)) + '</small></span></label>' +
          (x.kind === 'date' ? '<div class="mt-def-f">' + field('mt-due-' + x.key, 'Due date', dateInput('mt-due-' + x.key, '')) + '</div>'
            : '<div class="mt-def-f mt-2">' + field('mt-ld-' + x.key, 'Last done', dateInput('mt-ld-' + x.key, ''), 'optional') + field('mt-lm-' + x.key, 'At', numInput('mt-lm-' + x.key, '', 'Optional', 'mi')) + '</div>') + '</div>';
      }).join('') + '</div></div>';
    show('Set up maintenance', truck, body, 'Save schedule', async function(){
      var picked = list.filter(function(x){ return ($('mt-on-' + x.key) || {}).checked; }), out = [], c = readNum('mt-cur');
      if(c !== '' && !isFinite(c)){ err('Current mileage should be a number.'); return false; }
      for(var i = 0; i < picked.length; i++){
        var x = picked[i], o = { id: newId(truck) + i, truck: truck, name: x.name, kind: x.kind, everyMiles: x.everyMiles || null, everyMonths: x.everyMonths || null, history: [] };
        if(x.kind === 'date'){
          var due = val('mt-due-' + x.key);
          if(due && !isDate(due)){ err('Pick a valid due date for ' + x.name + '.'); return false; }
          o.dueDate = due;
        } else {
          var ld = val('mt-ld-' + x.key), lm = readNum('mt-lm-' + x.key);
          if(lm !== '' && !isFinite(lm)){ err('Mileage for ' + x.name + ' should be a number.'); return false; }
          o.lastDate = isDate(ld) ? ld : ''; if(lm !== '') o.lastMiles = lm;
        }
        out.push(o);
      }
      if(!out.length && c === ''){ err('Tick at least one item.'); return false; }
      if(c !== '') await saveMiles(truck, c, today());
      for(var j = 0; j < out.length; j++) await save(out[j]);
      M.truck = truck;
      toast('Maintenance set up for ' + truck, 'success');
    });
  }

  async function saveMiles(truck, n, date){
    var u = me();
    return save({ id: 'mtm-' + slug(truck).toLowerCase(), truck: truck, kind: 'mileage', miles: n, date: date, at: Date.now(), by: u.username || '', byId: u.uid || '' });
  }
  function openMiles(truck, insp, opener){
    if(!mgr()) return;
    D.opener = opener || document.activeElement;
    var cur = current(truck, insp);
    var body = '<div class="mt-form"><div class="mt-2">' + field('mt-mi', 'Odometer', numInput('mt-mi', '', cur ? miles(cur.miles) : 'e.g. 84,200', 'mi')) + field('mt-mi-d', 'Read on', dateInput('mt-mi-d', today())) + '</div>' +
      '<p class="fx-help">' + (cur ? 'Now ' + miles(cur.miles) + ' mi (' + esc(curSub(cur).toLowerCase()) + '). ' : '') + 'Inspections with a mileage reading update this on their own.</p></div>';
    show('Set mileage', truck, body, 'Save mileage', async function(){
      var n = readNum('mt-mi'), d = val('mt-mi-d') || today();
      if(n === '' || !isFinite(n) || n <= 0){ err('Type the odometer reading.'); return false; }
      if(!isDate(d) || d > today()){ err('Pick the date it was read.'); return false; }
      if(cur && n < cur.miles && !window.confirm(miles(n) + ' mi is lower than the last reading (' + miles(cur.miles) + ' mi). Save it anyway?')) return false;
      await saveMiles(truck, n, d);
      toast(truck + ': ' + miles(n) + ' mi', 'success');
    });
  }

  // ---------- the same saves with no screen attached (the React Trucks page uses these) ----------
  // What was typed is checked the same way as the dialogs above. A problem with it throws an error marked plain.
  function plain(m, code){ var e = new Error(m); e.plain = true; if(code) e.code = code; return e; }
  function rd(v){ var s = String(v == null ? '' : v).trim(); if(!s) return ''; var n = num(s); return isFinite(n) && n >= 0 ? n : NaN; }
  function nextDue(r){
    if(!r || r.kind !== 'date') return '';
    var t = today(), d = isDate(r.dueDate) ? r.dueDate : '', m = pos(r.everyMonths);
    if(!m) return ''; if(!d) return addMonths(t, m);
    do{ d = addMonths(d, m); }while(d <= t);
    return d;
  }
  // f: { date, miles, cost, note, next, files }
  async function logService(id, f){
    if(!mgr()) throw plain('A manager logs services.');
    var r = M.recs[id]; if(!r) throw plain('That item isn’t here any more.');
    f = f || {};
    var t = today(), date = String(f.date || '').trim() || t, mi = rd(f.miles), cost = rd(f.cost), note = String(f.note || '').trim(), next = String(f.next || '').trim();
    if(!isDate(date)) throw plain('Pick the date it was done.');
    if(date > t) throw plain('The date can’t be in the future.');
    if(mi !== '' && !isFinite(mi)) throw plain('Mileage should be a number.');
    if(cost !== '' && !isFinite(cost)) throw plain('Cost should be a number.');
    if(r.kind === 'date' && next && !isDate(next)) throw plain('Pick the next due date.');
    var u = me(), now = Date.now(), list = Array.from(f.files || []).slice(0, 4), files = list.length ? await uploadFiles(r.truck, r.id, list) : [];
    var e = { date: date, by: u.username || '', byId: u.uid || '', at: now };
    if(mi !== '') e.miles = mi; if(cost !== '') e.cost = cost; if(note) e.note = note; if(files.length) e.files = files;
    var o = Object.assign({}, r, { lastDate: date, lastAt: now, history: (r.history || []).concat([e]) });
    if(mi !== '') o.lastMiles = mi; else delete o.lastMiles;
    if(r.kind === 'date' && isDate(next)) o.dueDate = next;
    await save(o); changed();
    return { saved: o, message: r.name + ' logged for ' + r.truck };
  }
  // id '' adds to truck. f: { name, kind, everyMiles, everyMonths, lastDate, lastMiles, dueDate, repeatMonths }
  async function saveItem(id, truck, f){
    if(!mgr()) throw plain('A manager edits the schedule.');
    var r = id ? M.recs[id] : null; if(id && !r) throw plain('That item isn’t here any more.');
    truck = r ? r.truck : truck; f = f || {};
    var k = f.kind === 'date' ? 'date' : 'interval', name = String(f.name || '').trim();
    if(!name) throw plain('Give it a name.');
    var o = Object.assign({}, r || { id: newId(truck), truck: truck, history: [] }, { name: name.slice(0, 60), kind: k });
    if(k === 'interval'){
      var em = rd(f.everyMiles), eo = rd(f.everyMonths), lm = rd(f.lastMiles), ld = String(f.lastDate || '').trim();
      if([em, eo, lm].some(function(v){ return v !== '' && !isFinite(v); })) throw plain('Miles and months should be numbers.');
      if(!em && !eo) throw plain('Set every how many miles or months.');
      if(ld && !isDate(ld)) throw plain('Pick a valid last-done date.');
      o.everyMiles = em || null; o.everyMonths = eo || null; o.lastDate = ld || ''; if(lm !== '') o.lastMiles = lm; else delete o.lastMiles;
      delete o.dueDate;
    } else {
      var due = String(f.dueDate || '').trim(), rep = rd(f.repeatMonths);
      if(!isDate(due)) throw plain('Pick the due date.');
      if(rep !== '' && !isFinite(rep)) throw plain('Repeats every should be a number of months.');
      o.dueDate = due; o.everyMonths = rep || null; delete o.everyMiles;
    }
    await save(o); changed();
    return { saved: o, was: r, message: r ? 'Saved' : name + ' added to ' + truck };
  }
  async function removeItem(id){
    if(!mgr()) throw plain('A manager edits the schedule.');
    var r = M.recs[id]; if(!r) throw plain('That item isn’t here any more.');
    await remove(id); changed();
    return { message: r.name + ' removed' };
  }
  // The starter items a truck does not have yet.
  function setupList(truck){
    var have = {}; itemsOf(truck).forEach(function(r){ have[String(r.name).toLowerCase()] = 1; });
    return DEFAULTS.filter(function(x){ return !have[x.name.toLowerCase()]; }).map(function(x){ return Object.assign({ every: every(x) }, x); });
  }
  // f: { miles, picks: [{ key, dueDate, lastDate, lastMiles }] }
  async function setup(truck, f){
    if(!mgr()) throw plain('A manager sets up maintenance.');
    f = f || {};
    var list = setupList(truck), c = rd(f.miles), out = [], picks = f.picks || [];
    if(c !== '' && !isFinite(c)) throw plain('Current mileage should be a number.');
    for(var i = 0; i < picks.length; i++){
      var p = picks[i], x = list.filter(function(d){ return d.key === p.key; })[0]; if(!x) continue;
      var o = { id: newId(truck) + i, truck: truck, name: x.name, kind: x.kind, everyMiles: x.everyMiles || null, everyMonths: x.everyMonths || null, history: [] };
      if(x.kind === 'date'){
        var due = String(p.dueDate || '').trim();
        if(due && !isDate(due)) throw plain('Pick a valid due date for ' + x.name + '.');
        o.dueDate = due;
      } else {
        var ld = String(p.lastDate || '').trim(), lm = rd(p.lastMiles);
        if(lm !== '' && !isFinite(lm)) throw plain('Mileage for ' + x.name + ' should be a number.');
        o.lastDate = isDate(ld) ? ld : ''; if(lm !== '') o.lastMiles = lm;
      }
      out.push(o);
    }
    if(!out.length && c === '') throw plain('Tick at least one item.');
    if(c !== '') await saveMiles(truck, c, today());
    for(var j = 0; j < out.length; j++) await save(out[j]);
    M.truck = truck; changed();
    return { message: 'Maintenance set up for ' + truck };
  }
  // f: { miles, date, force }. A reading lower than the last one throws code 'lower' unless force is set.
  async function setMiles(truck, f, insp){
    if(!mgr()) throw plain('A manager sets the mileage.');
    f = f || {};
    var n = rd(f.miles), d = String(f.date || '').trim() || today(), cur = current(truck, insp || (window.fiInspections ? window.fiInspections() : []));
    if(n === '' || !isFinite(n) || n <= 0) throw plain('Type the odometer reading.');
    if(!isDate(d) || d > today()) throw plain('Pick the date it was read.');
    if(cur && n < cur.miles && !f.force) throw plain(miles(n) + ' mi is lower than the last reading (' + miles(cur.miles) + ' mi).', 'lower');
    var was = mileageRow(truck), saved = await saveMiles(truck, n, d); changed();
    return { saved: saved, was: was, message: truck + ': ' + miles(n) + ' mi' };
  }
  // Undo for the saves above: list = [{ saved, was }]. What was there comes back; what was new is removed.
  async function undo(list){
    if(!mgr()) throw plain('A manager edits the schedule.');
    for(var i = 0; i < (list || []).length; i++){ var x = list[i]; if(x.was) await save(x.was); else if(M.recs[x.saved.id]) await remove(x.saved.id); }
    changed();
  }

  // ---------- the mileage field on inspections ----------
  // Optional, numeric; never blocks a submit. Returns a number or null.
  function parseMileage(v){ var n = num(v); return isFinite(n) && n > 0 && n < 10000000 ? Math.round(n) : null; }
  function cleanMileage(v){ return String(v || '').replace(/[^\d,]/g, '').slice(0, 11); }

  window.HQMaint = {
    load: load, current: current, status: status, rows: rows, attention: attention, badge: badge, sectionHtml: sectionHtml, wire: wire,
    addMonths: addMonths, parseMileage: parseMileage, cleanMileage: cleanMileage, miles: miles, DEFAULTS: DEFAULTS,
    pickTruck: function(t){ M.truck = t || ''; }, openLog: openLog, openItem: openItem, openSetup: openSetup, openMiles: openMiles,
    rec: function(id){ return M.recs[id] || null; }, every: every, nextDue: nextDue, setupList: setupList,
    logService: logService, saveItem: saveItem, removeItem: removeItem, setup: setup, setMiles: setMiles, undo: undo,
    onChange: function(fn){ M.listeners.push(fn); }, get loaded(){ return M.loaded; }
  };
})();
