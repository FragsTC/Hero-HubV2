// Hero HQ Truck Inspections: "Fleet this week" (every truck's status, last inspection, engine hours and open issues, from
// hub_truck_inspections and hub_pw_logs). Inspections are weekly, due Monday, done by managers: a truck's status is
// the dashboard's weekly rule (window.hqTruckWeek in js/today.js: Monday-to-Sunday week, Done Mon / Late / Failed /
// Missed / Due), so this page and the dashboard's "Inspections this week" always agree. Also the inspection form with the grouped Pass / Issue checklist, open issues and
// recent inspections. Saving goes through truckSaveInspection (app.js), so the must-pass rule (a failed must-pass check
// takes the truck out of service), the Maintenance entry for failures and the admin-editable checklist
// (js/truck-checklist.js, TRUCK_CHECKS) all work as before. Issues add [{label, note, files}] to the record.
// The full history table (#ti-history, with Resolve for managers) stays below.
// Failed checks are repairs (js/truck-repairs.js): the "Open repairs" list under the fleet, a Repairs badge per truck.
// The maintenance schedule (js/truck-maint.js) is the "Maintenance" card under the repairs, with a due badge per truck.
// Truck mileage (optional) is saved on the inspection as `mileage`; the engine-hours field ("odometer" on the record) is the pressure washer's hour meter.
(function(){
  'use strict';
  function cn(l){ return window.hqCheckName ? window.hqCheckName(l) : String(l == null ? '' : l); }
  var F = function(){ return window.HQField; };
  var R = function(){ return window.HQRepairs; };
  var MT = function(){ return window.HQMaint; };
  function $(id){ return document.getElementById(id); }
  var esc = function(v){ return typeof assetHtml === 'function' ? assetHtml(v) : String(v == null ? '' : v); };
  var ic = function(n, s){ return window.hhIcon ? window.hhIcon(n, s || 18) : ''; };
  var norm = function(v){ return String(v || '').trim().toLowerCase(); };
  function me(){ return window.authUser || {}; }
  function mgr(){ try{ return assetCanManageAssignments(); }catch(e){ return false; } }
  function isAdmin(){ return String(me().role || '').toLowerCase() === 'admin'; }
  function num(v){ var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : NaN; }
  function isMe(name, sid){ var u = me(); return (sid && u.uid && sid === u.uid) || (!!name && norm(name) === norm(u.username)); }

  var FI = { repTruck: '', insp: [], pw: [], loaded: false, truck: '', person: null, date: '', odo: '', miles: '', ck: {}, notesBy: {}, photos: {}, notes: '', busy: false, touched: false };
  function reset(keepTruck){
    var t = keepTruck ? FI.truck : '';
    FI.ck = {}; FI.notesBy = {}; FI.photos = {}; FI.notes = ''; FI.odo = ''; FI.miles = ''; FI.date = assetToday(); FI.touched = false; FI.truck = t;
    FI.person = { employee: me().username || '', staff_id: me().uid || undefined };
    FI.sheet = false;
  }
  reset();

  function trucks(){ return F().trucks(FI.insp); }
  function state(name){ return F().state(name, FI.pw, FI.insp); }
  // This week's inspection status per truck, by the dashboard's rule (js/today.js); a local Monday-week fallback.
  var DAY3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function weekRows(list){
    var t = assetToday(), out = {}, W = window.hqTruckWeek;
    if(W && W.compute){
      W.compute(list.map(function(d){ return { name: d.name, active: d.active }; }), FI.insp, FI.pw, t).forEach(function(r){ out[norm(r.truck)] = r; });
      return out;
    }
    var d0 = new Date(t + 'T12:00:00'); d0.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
    var mon = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0') + '-' + String(d0.getDate()).padStart(2, '0');
    list.forEach(function(d){
      var hit = FI.insp.filter(function(x){ return x && norm(x.truck) === norm(d.name) && x.date >= mon && x.date <= t; }).sort(function(a, b){ return String(a.date).localeCompare(String(b.date)); })[0];
      out[norm(d.name)] = hit ? { key: hit.date === mon ? 'done' : 'late', label: hit.date === mon ? 'Done Mon' : 'Late, ' + DAY3[new Date(hit.date + 'T12:00:00').getDay()] } : { key: t === mon ? 'due' : 'idle', label: t === mon ? 'Due Mon' : '' };
    });
    return out;
  }
  function inspectedThisWeek(wk){ return !!wk && (wk.key === 'done' || wk.key === 'late' || wk.key === 'failed'); }
  function defaultTruck(){
    if(FI.truck) return;
    var u = F().usualTruck(FI.pw, FI.person) || (window.hhMyTruck ? window.hhMyTruck().truck : '');
    var list = trucks(), hit = list.filter(function(t){ return norm(t.name) === norm(u); })[0];
    var wk = weekRows(list);
    if(!hit) hit = list.filter(function(t){ var s = state(t.name); return !s.shop && !inspectedThisWeek(wk[norm(t.name)]); })[0];
    FI.truck = hit ? hit.name : (list[0] ? list[0].name : '');
  }
  async function load(){
    var r = await Promise.all([
      HubDB.getMap('hub_truck_inspections').catch(function(){ return null; }),
      HubDB.getMap('hub_pw_logs').catch(function(){ return {}; }),
      F().loadFleet().catch(function(){ return null; }),
      window.HQRepairs ? HQRepairs.load().catch(function(){ return null; }) : null,
      window.HQMaint ? HQMaint.load().catch(function(){ return null; }) : null
    ]);
    if(r[0]){ FI.insp = Object.values(r[0]).filter(Boolean); try{ if(!truckRows.length) truckRows = FI.insp.slice().sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }); }catch(e){} }
    FI.pw = Object.values(r[1]).filter(Boolean).sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); });
    FI.loaded = true;
  }

  // ---------- checklist ----------
  function checks(){ return TRUCK_CHECKS.filter(function(c){ return FI.ck[c.label] === 'pass'; }).map(function(c){ return c.label; }); }
  function issues(){ return TRUCK_CHECKS.filter(function(c){ return FI.ck[c.label] === 'issue'; }).map(function(c){ return c.label; }); }
  function answered(){ return TRUCK_CHECKS.filter(function(c){ return FI.ck[c.label]; }).length; }
  function outcome(){ return truckInspectionOutcome(checks(), notesText()); }
  function notesText(){ return [String(FI.notes || '').trim()].concat(issues().map(function(l){ var n = String(FI.notesBy[l] || '').trim(); return n ? l + ': ' + n : ''; })).filter(Boolean).join(', '); }
  var urls = new WeakMap();
  function photoUrl(f){ var u = urls.get(f); if(!u){ try{ u = URL.createObjectURL(f); urls.set(f, u); }catch(e){ u = ''; } } return u; }
  function ckRow(c, i){
    var s = FI.ck[c.label] || '', ph = FI.photos[c.label] || [], hint = window.hqCheckHint ? window.hqCheckHint(c.label) : '';
    var photo = (ph.length ? '<label class="ck-photo has" title="Add another photo"><img src="' + esc(photoUrl(ph[0])) + '" alt="Photo of ' + esc(c.label) + '"><em>' + ic('camera', 10) + ' ' + ph.length + '</em>' : '<label class="ck-photo"><span>' + ic('camera', 20) + 'Photo</span>') +
      '<input type="file" accept="image/*" capture="environment" aria-label="Add a photo of ' + esc(c.label) + '" onchange="fiPhoto(' + i + ',this)"></label>';
    return '<div class="ck-item' + (c.grounding ? ' is-must' : '') + '"><div class="ck-row"><div class="ck-lbl"><strong>' + esc(cn(c.label)) + '</strong>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '</div>' +
      '<div class="ck-tog" role="radiogroup" aria-label="' + esc(c.label) + '"><button type="button" role="radio" aria-checked="' + (s === 'pass') + '" class="pass' + (s === 'pass' ? ' on' : '') + '" aria-label="' + esc(c.label) + ': Pass" onclick="fiCheck(' + i + ',\'pass\')">' + ic('tick', 16) + '<span class="t">Pass</span></button>' +
      '<button type="button" role="radio" aria-checked="' + (s === 'issue') + '" class="issue' + (s === 'issue' ? ' on' : '') + '" aria-label="' + esc(c.label) + ': ' + (c.grounding ? 'Fail' : 'Issue') + '" onclick="fiCheck(' + i + ',\'issue\')">' + ic('alert-triangle', 16) + '<span class="t">' + (c.grounding ? 'Fail' : 'Issue') + '</span></button></div></div>' +
      (s === 'issue' ? '<div class="ck-issue">' + photo + '<textarea class="fx-input" id="fi-note-' + i + '" rows="2" aria-label="What’s wrong with ' + esc(c.label) + '?" placeholder="What’s wrong?" oninput="fiIssueNote(' + i + ',this.value)">' + esc(FI.notesBy[c.label] || '') + '</textarea></div>' : '') + '</div>';
  }
  function bannerHtml(){
    var o = outcome(), t = esc(FI.truck || 'The truck'), left = TRUCK_CHECKS.length - answered(), iss = issues().length;
    if(o.grounded && TRUCK_CHECKS.some(function(c){ return c.grounding && FI.ck[c.label] === 'issue'; }))
      return '<div class="fx-banner bad" id="fi-outcome">' + ic('alert-triangle', 20) + '<div><strong>' + t + ' will go out of service</strong><span>Failed: ' + esc(o.groundingFailed.filter(function(l){ return FI.ck[l] === 'issue'; }).join(', ')) + '. A manager is flagged.</span></div></div>';
    if(left) return '<div class="fx-banner warn" id="fi-outcome">' + ic('info', 20) + '<div><strong>' + left + ' not checked yet</strong><span>Anything left unchecked is flagged' + (o.groundingFailed.length ? '; an unchecked must-pass item takes ' + t + ' out of service' : ' for review') + '.</span></div></div>';
    if(iss || String(FI.notes || '').trim()) return '<div class="fx-banner warn" id="fi-outcome">' + ic('info', 20) + '<div><strong>' + t + ' stays in service</strong><span>' + (iss ? iss + ' issue' + (iss === 1 ? '' : 's') + (Object.keys(FI.photos).length ? ' with photo' : '') + ' go' + (iss === 1 ? 'es' : '') + ' to a manager.' : 'Your note goes to a manager.') + '</span></div></div>';
    return '<div class="fx-banner ok" id="fi-outcome">' + ic('check', 20) + '<div><strong>' + t + ' is good to go</strong><span>Everything passed.</span></div></div>';
  }

  // ---------- markup ----------
  function fleetHtml(){
    var f = F(), list = trucks(), t = assetToday(), done = 0, oos = 0, togo = 0, wks = weekRows(list), pills = [];
    var rows = list.map(function(d){
      var wk = wks[norm(d.name)], inWeek = inspectedThisWeek(wk);
      var st = state(d.name), lr = f.lastResult(st.last), reps = R() ? R().forTruck(FI.insp, d.name) : [], iss = st.issues.length, cur = FI.touched && norm(FI.truck) === norm(d.name) && !inWeek;
      var status;
      // The counts come from the week's summary below (the same one Home shows); a truck out of service still counts
      // as inspected when it was inspected this week.
      if(st.oos || st.inactive) oos++;
      if(st.oos){ status = ['bad', 'Out of service']; }
      else if(st.inactive){ status = ['bad', 'In the shop']; }
      else if(wk && wk.key === 'done'){ status = ['ok', 'Inspected Mon']; }
      else if(wk && wk.key === 'late'){ status = ['ok', wk.label.replace('Late, ', 'Inspected ')]; }
      else if(wk && wk.key === 'failed'){ status = ['warn', 'Needs review']; }
      else if(cur){ status = ['pri', 'Inspecting now']; }
      else if(wk && wk.key === 'missed'){ status = ['bad', 'Missed Monday']; }
      else if(wk && wk.key === 'due'){ status = ['warn', 'Due today']; }
      else if(wk && wk.key === 'idle'){ status = ['', 'Not due']; }
      else { status = ['', 'Not yet this week']; }
      // Phones (css/pgx-gear.css): each truck is its own card, a coloured number tile, one line and a tag or Inspect.
      var tone = { ok: 'ok', bad: 'out', warn: 'rev', pri: 'due', '': 'due' }[status[0]] || 'due'; pills.push(tone);
      var why = (st.oos || st.shop) && st.issues.length ? (st.issues[0].note || st.issues[0].label) : '';
      if(st.shop) pills.out = (pills.out || []).concat([{ name: d.name, why: why, shop: !st.oos }]);
      var phLine = (why || (inWeek && status[0] === 'ok' ? status[1] : status[1])) + (st.hours ? ', ' + hrsTxt(st.hours.value) + ' hrs' : '');
      var phTile = '<span class="gx-tl gx-' + tone + '" aria-hidden="true">' + esc(f.truckNo(d.name)) + '</span>';
      var lastId = st.last ? esc(String(st.last.id)) : '', phAct;
      if(st.oos || st.shop) phAct = '<button type="button" class="gx-st r" onclick="' + (st.oos && mgr() ? 'fiReview(\'' + esc(String(st.oos.id)) + '\')' : lastId ? 'fiView(\'' + lastId + '\')' : '') + '" aria-label="' + esc(d.name) + ' is ' + status[1].toLowerCase() + '">Out</button>';
      else if(cur) phAct = '<span class="gx-st pri">Inspecting</span>';
      else if(wk && wk.key === 'failed') phAct = '<button type="button" class="gx-st warn" onclick="fiView(\'' + lastId + '\')">Review</button>';
      else if(inWeek) phAct = '<button type="button" class="gx-st ok" onclick="fiView(\'' + lastId + '\')" aria-label="' + esc(d.name) + ': ' + status[1] + '">Done</button>';
      else phAct = '<button type="button" class="gx-pillb" onclick="fiInspect(this.getAttribute(\'data-t\'))" data-t="' + esc(d.name) + '">Inspect</button>';
      var who = st.last ? (isMe(st.last.employee, st.last.staff_id) ? 'You' : f.first(st.last.employee)) : '';
      var hrs = st.hours ? '<b>' + esc(f.fmtH(st.hours.value)) + ' h</b><small>' + (st.last && st.hours.ts === st.last.ts ? 'At last check' : 'Read ' + esc(f.when(st.hours.date))) + '</small>' : '<b>—</b><small>No reading</small>';
      var act;
      if(st.oos && mgr()) act = '<button type="button" class="fx-btn sm" onclick="fiReview(\'' + esc(String(st.oos.id)) + '\')">Review</button>';
      else if(cur) act = '<span class="prog">In progress</span>';
      else if(inWeek || st.shop) act = st.last ? '<button type="button" class="fx-btn sm" onclick="fiView(\'' + esc(String(st.last.id)) + '\')">View</button>' : '';
      else act = '<button type="button" class="fx-btn sm soft" onclick="fiInspect(this.getAttribute(\'data-t\'))" data-t="' + esc(d.name) + '">Inspect</button>';
      return '<div class="fl-row' + (st.shop ? ' bad' : '') + (cur ? ' me' : '') + '">' + phTile + '<span class="fl-art">' + f.truckArt(d.name, d.kind, 72) + '</span>' +
        '<span class="fl-id"><strong>' + esc(d.name) + '</strong><small>' + esc(f.subtitle(d)) + '</small><small class="gx-ln">' + esc(phLine) + '</small><span class="fx-pill ' + status[0] + '"><span class="d"></span>' + status[1] + '</span>' + (MT() ? MT().badge(d.name, FI.insp) : '') + '</span>' +
        '<span class="fl-cs"><span class="fl-c st"><span class="lbl">Status</span><span class="fx-pill ' + status[0] + '"><span class="d"></span>' + status[1] + '</span></span>' +
        '<span class="fl-c"><span class="lbl">Last inspection</span><b><span class="fx-dot ' + lr.dot + '"></span>' + (st.last ? esc(f.when(st.last.date, st.last.date === t ? st.last.ts : 0, st.last.date === t)) : 'None') + '</b><small>' + esc(lr.text) + (who ? ', ' + esc(who) : '') + '</small></span>' +
        '<span class="fl-c"><span class="lbl">Engine hours</span>' + hrs + '</span>' +
        '<span class="fl-c"><span class="lbl">Repairs</span>' + (R() ? R().badge(reps) : iss ? '<span class="fl-iss ' + (st.oos ? 'bad' : 'warn') + '">' + ic('alert-triangle', 16) + iss + ' open</span>' : '<span class="fl-iss zero">None</span>') + '</span></span>' +
        '<span class="fl-act">' + act + '</span><span class="gx-act">' + phAct + '</span></div>';
    }).join('');
    // One count for the week, shared with Home (window.hqTruckWeek.summary in js/today.js).
    var total = list.length, wkList = Object.keys(wks).map(function(k){ return wks[k]; });
    if(window.hqTruckWeek && window.hqTruckWeek.summary && wkList.length){ var sm = window.hqTruckWeek.summary(wkList); done = sm.done; total = sm.need; }
    else done = list.filter(function(d){ return inspectedThisWeek(wks[norm(d.name)]); }).length;
    togo = Math.max(0, total - done);
    return heroHtml(done, total, togo, oos, pills, list.length) + '<div class="in-sec-h"><h2>Fleet this week<small class="in-due">, Due Monday</small></h2><div><div class="in-sum"><span><span class="fx-dot ok"></span><b>' + done + '</b> inspected</span><span><span class="fx-dot idle"></span><b>' + togo + '</b> to go this week</span><span><span class="fx-dot bad"></span><b>' + oos + '</b> out of service</span></div>' +
      (F().canEditFleet() ? '<button type="button" class="fx-btn sm" onclick="HQField.editFleet()">' + ic('edit', 16) + 'Edit trucks</button>' : '') + '</div></div>' +
      '<div class="fx-card fl">' + fleetHead(done, total, togo, oos) + '<div class="fl-head" aria-hidden="true"><span></span><span>Truck</span><span>Status</span><span>Last inspection</span><span>Engine hours</span><span>Repairs</span><span></span></div>' + (rows || '<div class="fx-empty">No trucks yet.</div>') + '</div>' + moreHtml();
  }
  // Phones: the fleet card opens like the Home cards (a small label, one big headline, a dot legend); the trucks under it
  // are soft panel rows (css/pp-cards-field.css).
  function fleetHead(done, total, togo, oos){
    if(!total) return '';
    var lg = [['is-g', done + ' inspected'], ['is-b', togo + ' to go']];
    if(oos) lg.push(['is-r', oos + ' out of service']);
    return '<div class="fip-head gx-only"><div class="pc-top"><span class="pc-l">Fleet this week</span><span class="fip-meta">Due Monday</span></div>' +
      '<div class="pc-h">' + (done >= total ? 'All inspected' : done + ' <small>of ' + total + ' inspected</small>') + '</div>' +
      '<div class="pc-lg">' + lg.map(function(x){ return '<span><i class="pc-d ' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + '</div></div>';
  }
  function hrsTxt(v){ var n = num(v); return isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '—'; }
  // Phones: everything past the truck cards (repairs, maintenance, recent inspections, history, editing the fleet, a new
  // inspection) sits behind one card of rows; a row opens that section below it, or the inspection sheet.
  FI.show = {};
  function moreHtml(){
    var nRep = 0; try{ nRep = R() ? R().openItems(FI.insp).length : 0; }catch(e){}
    var rows = [['plus', 'New inspection', 'Pick any truck', 'new'], ['tool', 'Open repairs', nRep ? nRep + ' open' : 'None open', 'rep'], ['settings', 'Maintenance', 'Oil, tires and service', 'mt'], ['history', 'Recent inspections', 'The last five', 'rec'], ['clipboard-check', 'Inspection history', truckRowsN() + ' total', 'hist']];
    if(F().canEditFleet()) rows.push(['edit', 'Edit trucks', 'Names, models and plates', 'edit']);
    return '<section class="gx-more gx-only" aria-label="More for trucks"><div class="pc-top"><span class="pc-l">More for trucks</span></div>' + rows.map(function(r){
      var on = FI.show[r[3]];
      return '<button type="button" class="gx-mrow' + (on ? ' on' : '') + '" onclick="fiMore(\'' + r[3] + '\')"' + (r[3] === 'new' || r[3] === 'edit' ? '' : ' aria-expanded="' + !!on + '"') + '><span class="gx-tl gx-sky" aria-hidden="true">' + ic(r[0], 20) + '</span><span class="gx-mt"><b>' + r[1] + '</b><small>' + esc(r[2]) + '</small></span>' + ic('chevron-right', 18) + '</button>';
    }).join('') + '</section>';
  }
  function truckRowsN(){ try{ return (truckRows && truckRows.length) || FI.insp.length; }catch(e){ return FI.insp.length; } }
  function showClasses(r){
    var sc = $('truckinspect');
    ['rep', 'mt', 'rec', 'hist'].forEach(function(k){ (k === 'hist' ? sc : r) && (k === 'hist' ? sc : r).classList.toggle('gx-show-' + k, !!FI.show[k]); });
    r.classList.toggle('gx-sheet', !!FI.sheet);
    document.body.classList.toggle('gx-sheet-open', !!FI.sheet && window.hqHero && window.hqHero.phone());
  }
  window.fiMore = function(k){
    if(k === 'new'){ FI.sheet = true; FI.touched = true; render(); return; }
    if(k === 'edit'){ HQField.editFleet(); return; }
    FI.show[k] = !FI.show[k]; render();
    if(FI.show[k]){ var el = k === 'rep' ? $('fi-repairs') : k === 'mt' ? $('fi-maint') : k === 'rec' ? document.querySelector('#fi-root .in-side') : $('ti-history'); if(k === 'hist' && el) el.open = true; if(el && el.scrollIntoView) setTimeout(function(){ el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30); }
  };
  window.fiSheetClose = function(){ FI.sheet = false; reset(); render(); };
  // Phones and small tablets: the blue hero card (js/page-hero.js) with this week's count, a progress track and a pill
  // per count above zero. It stands alone on phones; on the Duo (css/page-hero.css) the "Needs a look" card joins it.
  function heroHtml(done, total, togo, oos, pills, fleetSize){
    if(!window.hqHero) return '';
    var from = FI.heroDone == null ? 0 : FI.heroDone, body;
    if(!fleetSize){
      body = '<div class="fi-hnone"><div class="fi-hsay">No trucks yet</div><div class="pgh-sub">Add the fleet with Edit trucks and the weekly checks start here.</div></div>';
    } else {
      var pct = total ? Math.round(done / total * 100) : 0, chips = [];
      if(done) chips.push('<span class="pgh-chip"><i class="fi-hd is-done"></i>' + done + ' done</span>');
      if(togo) chips.push('<span class="pgh-chip"><i class="fi-hd is-togo"></i>' + togo + ' to go</span>');
      if(oos) chips.push('<span class="pgh-chip red">' + oos + ' out of service</span>');
      body = '<div class="fi-hfoot"><div class="pgh-big"><span id="gx-tdn" data-from="' + from + '" data-to="' + done + '">' + done + '</span><u>of ' + total + ' inspected</u></div>' +
        '<div class="fi-htrack" role="progressbar" aria-label="Inspected this week" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + done + '" aria-valuetext="' + done + ' of ' + total + ' inspected"><i style="width:' + pct + '%"></i></div>' +
        '<div class="pgh-chips fi-hchips">' + chips.join('') + '</div></div>';
    }
    return window.hqHero({ icon: 'pickup', title: 'Trucks', sub: 'Due Monday', body: body, cls: 'gx-hero fi-hero', aside: needsAside(pills.out || []) });
  }
  // The Duo's side card: what needs a look, most urgent first (trucks out of service, open repairs, maintenance
  // overdue then due soon), three at most. Each row opens its section below. Washer oil changes live on the digest, not here.
  function needsAside(outs){
    var f = F(), rows = [], seen = {};
    outs.forEach(function(o){
      seen[norm(o.name)] = 1;
      var rep = R() ? R().openItems(FI.insp, o.name)[0] : null;
      rows.push({ truck: o.name, line: o.why || (rep ? rep.label || rep.note : '') || (o.shop ? 'Parked in the shop' : 'Waiting on a repair'), tag: o.shop ? 'In the shop' : 'Out of service', tone: 'red', open: 'rep' });
    });
    if(R()){
      var mine = mgr() ? null : (R().myTrucks(FI.pw) || []), by = {}, order = [];
      try{
        R().openItems(FI.insp).forEach(function(r){
          var k = norm(r.truck); if(seen[k] || (mine && mine.indexOf(String(r.truck || '').trim().toUpperCase()) < 0)) return;
          if(!by[k]){ by[k] = { truck: r.truck, list: [] }; order.push(by[k]); } by[k].list.push(r);
        });
      }catch(e){}
      order.forEach(function(g){
        var t = g.list[0].label || g.list[0].note || 'Repair';
        rows.push({ truck: g.truck, line: t + (g.list.length > 1 ? ' + ' + (g.list.length - 1) + ' more' : ''), tag: g.list.length > 1 ? g.list.length + ' repairs' : 'Repair', tone: 'red', open: 'rep' });
      });
    }
    if(MT()){
      try{
        MT().attention(FI.insp).forEach(function(x){
          var s = x.s, over = s.state === 'overdue', d = s.daysLeft, m = s.milesLeft, left;
          if(over) left = d != null && d < 0 ? -d + ' day' + (d === -1 ? '' : 's') + ' late' : m != null && m <= 0 ? MT().miles(-m) + ' mi over' : 'overdue';
          else left = d != null && d <= 14 ? (d === 0 ? 'due today' : 'in ' + d + ' day' + (d === 1 ? '' : 's')) : m != null ? MT().miles(m) + ' mi to go' : 'due soon';
          rows.push({ truck: x.r.truck, line: x.r.name + ', ' + left, tag: over ? 'Overdue' : 'Due soon', tone: over ? 'red' : 'amber', open: 'mt' });
        });
      }catch(e){}
    }
    var html;
    if(rows.length){
      var nT = {}; rows.forEach(function(r){ nT[norm(r.truck)] = 1; }); nT = Object.keys(nT).length;
      html = '<div class="pc-h fi-ah">' + nT + ' <small>' + (nT === 1 ? 'truck' : 'trucks') + ' to sort out</small></div>' +
        '<div class="pc-rows fi-al">' + rows.slice(0, 3).map(function(r){
        return '<button type="button" class="pc-r fi-ar" data-fi-aopen="' + r.open + '" data-fi-atruck="' + esc(r.truck) + '" aria-label="' + esc(r.truck + ': ' + r.line + ', ' + r.tag.toLowerCase()) + '">' +
          '<span class="pc-ic fi-aav is-' + r.tone + '" aria-hidden="true">' + esc(f.truckNo(r.truck)) + '</span><span class="pc-t"><b><span class="hq-plate">' + esc(r.truck) + '</span></b><span><em' + (r.tone === 'amber' ? ' class="is-y"' : '') + '>' + esc(r.tag) + '</em>, ' + esc(r.line) + '</span></span>' +
          ic('chevron-right', 16) + '</button>';
      }).join('') + '</div>';
    } else {
      html = '<div class="pc-h fi-ah">All clear</div><div class="pc-s fi-calm">No trucks out, no open repairs and no service due soon.</div>';
    }
    return { title: 'Needs a look', meta: rows.length > 3 ? '3 of ' + rows.length : '', label: 'Needs a look', cls: 'fi-split', html: html };
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-fi-aopen]'); if(!b) return;
    var t = b.getAttribute('data-fi-atruck') || '';
    if(b.getAttribute('data-fi-aopen') === 'mt') window.fiMaintFor(t); else window.fiRepairsFor(t);
  });
  function heroCount(r){
    var el = r.querySelector('#gx-tdn'); if(!el || !window.hqHero) return;
    var to = +el.getAttribute('data-to'), from = +el.getAttribute('data-from');
    if(from !== to && window.hqHero.phone()) window.hqHero.count(el, to, function(n){ return String(Math.round(n)); }, from);
    FI.heroDone = to;
  }
  function staffSelect(){
    var u = me(), rows = window.fieldStaffCache || [];
    var opts = [{ v: u.uid || '', n: u.username || 'Me' }].concat(rows.filter(function(s){ return s.user_id !== u.uid; }).map(function(s){ return { v: s.user_id, n: s.display_name }; }));
    return '<select class="fx-input" id="fi-emp" onchange="fiPerson(this.value)">' + opts.map(function(o){ return '<option value="' + esc(o.v) + '"' + (o.v === (FI.person.staff_id || '') ? ' selected' : '') + '>' + esc(o.n) + '</option>'; }).join('') + '</select>';
  }
  function formHtml(){
    var f = F(), d = f.detail(FI.truck), n = TRUCK_CHECKS.length, lr = FI.truck ? f.readings(FI.pw, FI.insp, FI.truck)[0] : null;
    var must = [], rig = [];
    TRUCK_CHECKS.forEach(function(c, i){ (c.grounding ? must : rig).push(ckRow(c, i)); });
    var list = trucks(), inList = list.some(function(t){ return t.name === FI.truck; }), lm = (FI.truck && MT() ? MT().current(FI.truck, FI.insp) : null);
    return '<section class="fx-card in-form" id="fi-form" aria-labelledby="fi-form-t"><div class="in-form-h">' + f.truckArt(FI.truck || 'Truck', d.kind, 76) + '<div><h3 id="fi-form-t">New inspection' + (FI.truck ? ', ' + esc(FI.truck) : '') + '</h3><p>Weekly vehicle / equipment inspection</p></div><span class="fx-pill" id="fi-count">' + answered() + ' of ' + n + ' checked</span><button type="button" class="gx-x gx-only" aria-label="Close" onclick="fiSheetClose()">' + ic('x', 20) + '</button></div>' +
      '<div class="in-form-b"><div class="in-fields n5">' +
      '<div class="fx-field"><label for="fi-emp">Employee</label>' + (mgr() ? staffSelect() : '<input class="fx-input" id="fi-emp" value="' + esc(FI.person.employee) + '" readonly title="Records are filed under your login">') + '</div>' +
      '<div class="fx-field"><label for="fi-truck">Truck / Vehicle</label><select class="fx-input" id="fi-truck" onchange="fiTruck(this.value)">' + list.map(function(t){ var st = state(t.name); return '<option value="' + esc(t.name) + '"' + (t.name === FI.truck ? ' selected' : '') + '>' + esc(t.name) + (st.oos ? ' (out of service)' : st.inactive ? ' (in the shop)' : '') + '</option>'; }).join('') + (FI.truck && !inList ? '<option selected>' + esc(FI.truck) + '</option>' : '') + '<option value="__other">Other Vehicle…</option></select></div>' +
      '<div class="fx-field"><label for="fi-date">Date</label><input class="fx-input" type="date" id="fi-date" value="' + esc(FI.date) + '" onchange="fiSet(\'date\',this.value)"></div>' +
      '<div class="fx-field"><label for="fi-odo">Engine hours' + (lr ? ' <span class="fx-muted">· last ' + esc(f.fmtH(lr.value)) + ' h, ' + esc(f.when(lr.date)) + '</span>' : '') + '</label><span class="fx-suffix"><input class="fx-input" id="fi-odo" inputmode="decimal" placeholder="' + (lr ? esc(f.fmtH(lr.value)) : 'Optional') + '" value="' + esc(FI.odo) + '" oninput="fiSet(\'odo\',this.value)"><span>h</span></span></div>' +
      '<div class="fx-field"><label for="fi-miles">Truck Mileage <span class="fx-muted">· ' + (lm ? 'last ' + esc(MT().miles(lm.miles)) : 'optional') + '</span></label><span class="fx-suffix"><input class="fx-input" id="fi-miles" inputmode="numeric" autocomplete="off" placeholder="' + (lm ? esc(MT().miles(lm.miles)) : 'Optional') + '" value="' + esc(FI.miles) + '" oninput="fiSet(\'miles\',this.value)"><span>mi</span></span></div></div>' +
      '<div class="in-ck-top"><h4>Pre-trip checklist</h4><div>' + (isAdmin() && window.hqTruckChecklistEdit ? '<button type="button" class="fx-btn sm ghost" onclick="hqTruckChecklistEdit()">' + ic('edit', 16) + 'Edit checklist</button>' : '') + '<button type="button" class="fx-btn sm" onclick="fiRestPassed()">' + ic('check', 16) + 'Mark the rest passed</button></div></div>' +
      (must.length ? '<div class="ck-group-h"><h4>Must pass</h4><span>A fail takes the truck out of service</span></div><div class="ck-list">' + must.join('') + '</div>' : '') +
      (rig.length ? '<div class="ck-group-h"><h4>Truck &amp; rig</h4><span>Issues go to a manager</span></div><div class="ck-list">' + rig.join('') + '</div>' : '') +
      '<div class="fx-field" style="margin-top:20px"><label for="fi-notes">Issues or notes</label><textarea class="fx-input" id="fi-notes" rows="3" placeholder="Anything damaged, missing, low, or unsafe?" oninput="fiSet(\'notes\',this.value)">' + esc(FI.notes) + '</textarea></div></div>' +
      '<div class="in-form-f">' + bannerHtml() + '<button type="button" class="fx-btn primary lg' + (outcome().grounded && TRUCK_CHECKS.some(function(c){ return c.grounding && FI.ck[c.label] === 'issue'; }) ? ' danger' : '') + '" id="fi-submit" onclick="fiSubmit()">Submit inspection</button></div></section>';
  }
  function issuesHtml(){
    var f = F(), all = [];
    trucks().forEach(function(t){ state(t.name).issues.forEach(function(i){ all.push(i); }); });
    // Inspections of trucks not in the list (Other vehicle) still count.
    var named = {}; trucks().forEach(function(t){ named[truckTag(t.name)] = 1; });
    FI.insp.filter(function(x){ return !named[truckTag(x.truck)] && (x.status === 'Needs Review' || x.status === 'Out of Service'); }).forEach(function(x){ all = all.concat(f.issueList(x)); });
    all.sort(function(a, b){ return (b.must - a.must) || ((b.insp.ts || 0) - (a.insp.ts || 0)); });
    var shown = all.slice(0, 4);
    return '<section class="fx-card is" aria-labelledby="fi-iss-t"><div class="is-h"><h3 id="fi-iss-t">Open issues' + (all.length ? ' <b>' + all.length + '</b>' : '') + '</h3>' + (all.length > shown.length ? '<button type="button" class="fx-link" onclick="fiHistory(\'review\')">All</button>' : '') + '</div>' +
      (shown.length ? shown.map(function(i){
        var x = i.insp, file = (i.files || [])[0];
        var tag = x.status === 'Out of Service' && i.must ? '<span class="fx-pill bad"><span class="d"></span>Grounded</span>' : '<span class="fx-pill warn"><span class="d"></span>Open</span>';
        var by = String(x.employee || '').split(/\s+/); by = by[0] + (by[1] ? ' ' + by[1].charAt(0) + '.' : '');
        return '<div class="is-i"><span class="is-ph"' + (file && file.path ? ' data-b="' + esc(file.bucket || 'hub-asset-uploads') + '" data-p="' + esc(file.path) + '"' : '') + '>' + ic(file ? 'camera' : 'alert-triangle', 20) + '</span><div><strong>' + esc(i.note || i.label || 'Note on inspection') + '</strong><small>' + esc(x.truck) + (i.label ? ', ' + esc(cn(i.label)) + (i.must ? ', must pass' : '') : ', note on inspection') + '</small>' +
          '<div class="meta">' + tag + '<small>' + esc(by) + ', ' + esc(f.when(x.date)) + '</small>' + (mgr() ? '<button type="button" class="fx-link" onclick="fiReview(\'' + esc(String(x.id)) + '\')">Resolve</button>' : '') + '</div></div></div>';
      }).join('') : '<div class="fx-empty"><strong>No open issues</strong>Every truck’s last inspection passed or was resolved.</div>') + '</section>';
  }
  function recentHtml(){
    var f = F(), rows = FI.insp.slice().sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }).slice(0, 5);
    return '<section class="fx-card is" aria-labelledby="fi-rec-t"><div class="is-h"><h3 id="fi-rec-t">Recent inspections</h3><button type="button" class="fx-link" onclick="fiHistory(\'\')">History</button></div>' +
      (rows.length ? rows.map(function(x){ var lr = f.lastResult(x); return '<button type="button" class="hs-i" onclick="fiView(\'' + esc(String(x.id)) + '\')"><span class="fx-dot ' + lr.dot + '"></span><span><strong>' + esc(x.truck) + '</strong><small>' + esc(x.employee || '—') + ', ' + esc(lr.text) + '</small></span><span class="t">' + esc(f.when(x.date, x.ts, true)) + '</span></button>'; }).join('') : '<div class="fx-empty">No inspections yet.</div>') + '</section>';
  }

  // ---------- render ----------
  function root(){
    var r = $('fi-root');
    if(!r){
      var body = document.querySelector('#truckinspect .tool-body'); if(!body) return null;
      r = document.createElement('div'); r.id = 'fi-root';
      var hist = $('ti-history'); body.insertBefore(r, hist || null);
      $('truckinspect').classList.add('fd-insp');
    }
    F().watch(r);
    return r;
  }
  function render(){
    var r = root(); if(!r || !F()) return;
    if(!FI.loaded){ r.innerHTML = (window.hqHero ? window.hqHero({ icon: 'pickup', title: 'Trucks', sub: 'Due Monday', body: '<div class="fi-hfoot"><div class="pgh-big">…</div><div class="pgh-sub">Loading the fleet</div></div>', cls: 'gx-hero fi-hero', aside: { title: 'Needs a look', label: 'Needs a look', cls: 'fi-split', html: '<p class="pgh-aq">Checking the fleet…</p>' } }) : '') + '<div class="fx-card"><div class="fx-empty">Loading the fleet…</div></div>'; return; }
    defaultTruck();
    var y = window.scrollY, a = document.activeElement, aid = a && r.contains(a) ? a.id : '';
    r.innerHTML = fleetHtml() + (R() ? R().listHtml(FI.insp, { pw: FI.pw, truck: FI.repTruck }) : '') + (MT() ? MT().sectionHtml(FI.insp) : '') + '<div class="gx-scrim" onclick="fiSheetClose()"></div><div class="in-grid">' + formHtml() + '<div class="in-side">' + (R() ? '' : issuesHtml()) + recentHtml() + '</div></div>';
    if(aid && $(aid)) try{ $(aid).focus({ preventScroll: true }); }catch(e){}
    if(MT()) MT().wire(r);
    if(FI.loaded) heroCount(r);
    showClasses(r);
    // Issue photos: signed URLs come back asynchronously.
    r.querySelectorAll('.is-ph[data-p]').forEach(function(el){
      if(!HubDB.fileUrl) return;
      Promise.resolve(HubDB.fileUrl(el.getAttribute('data-b'), el.getAttribute('data-p'))).then(function(u){ if(u && el.isConnected){ var im = new Image(); im.alt = ''; im.onerror = function(){ im.remove(); }; im.src = u; el.appendChild(im); } }).catch(function(){});
    });
    window.scrollTo(0, y);
  }
  function renderForm(){ var f = $('fi-form'); if(!f){ render(); return; } var y = window.scrollY, tmp = document.createElement('div'); tmp.innerHTML = formHtml(); f.replaceWith(tmp.firstChild); window.scrollTo(0, y); }
  window.fiInspections = function(){ return FI.insp; };
  // Repairs: the fleet badge narrows the list to one truck; a notification opens one repair (#truckinspect:<id>).
  window.fiRepairsFor = function(t){
    FI.repTruck = t || ''; FI.show.rep = true; render();
    var el = $('fi-repairs'); if(el && t) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // Maintenance: the fleet badge picks the truck; the reminder notification (#truckinspect:maint) opens the card.
  window.fiMaintFor = function(t){
    if(MT()) MT().pickTruck(t); FI.show.mt = true; render();
    var el = $('fi-maint'); if(el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  window.fiOpenMaint = async function(){
    if(!FI.loaded){ try{ await open(); }catch(e){} }
    FI.show.mt = true; render();
    var el = $('fi-maint'); if(el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // The menu's "Repairs" link: the whole fleet's open repairs.
  window.fiOpenRepairs = async function(){
    if(!FI.loaded){ try{ await open(); }catch(e){} }
    FI.repTruck = ''; FI.show.rep = true; render();
    var el = $('fi-repairs'); if(el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  window.fiOpenRepair = async function(id){
    if(!R() || !id) return;
    if(!FI.loaded){ try{ await open(); }catch(e){} }
    R().open(id);
  };

  // ---------- actions ----------
  window.fiInspect = function(t){ FI.truck = t; FI.touched = true; FI.sheet = true; render(); var f = $('fi-form'); if(f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  window.fiTruck = function(v){
    if(v === '__other'){ var n = (prompt('Vehicle name (e.g. Maverick, a rental)') || '').trim(); if(n) FI.truck = n; render(); return; }
    FI.truck = v; FI.touched = true; render();
  };
  window.fiPerson = function(uid){
    var u = me();
    if(!uid || uid === u.uid) FI.person = { employee: u.username, staff_id: u.uid };
    else { var s = (window.fieldStaffCache || []).filter(function(r){ return r.user_id === uid; })[0]; if(s) FI.person = { employee: s.display_name, staff_id: s.user_id }; }
  };
  window.fiSet = function(k, v){
    if(k === 'miles' && MT()){ var c = MT().cleanMileage(v); if(c !== v){ v = c; var mi = $('fi-miles'); if(mi) mi.value = c; } }
    FI[k] = v; FI.touched = true;
    if(k === 'notes'){ var o = $('fi-outcome'); if(o){ var tmp = document.createElement('div'); tmp.innerHTML = bannerHtml(); o.replaceWith(tmp.firstChild); } }
  };
  window.fiCheck = function(i, s){ var c = TRUCK_CHECKS[i]; if(!c) return; FI.ck[c.label] = s; FI.touched = true; render(); if(s === 'issue') setTimeout(function(){ var n = $('fi-note-' + i); if(n && !n.value) n.focus(); }, 30); };
  window.fiIssueNote = function(i, v){ var c = TRUCK_CHECKS[i]; if(c) FI.notesBy[c.label] = v; };
  window.fiPhoto = function(i, input){ var c = TRUCK_CHECKS[i]; if(!c || !input.files) return; FI.photos[c.label] = (FI.photos[c.label] || []).concat(Array.from(input.files)).slice(0, 4); renderForm(); };
  window.fiRestPassed = function(){
    var rest = TRUCK_CHECKS.filter(function(c){ return !FI.ck[c.label]; });
    var go = function(){ rest.forEach(function(c){ FI.ck[c.label] = 'pass'; }); FI.touched = true; render(); };
    if(rest.some(function(c){ return c.grounding; }) && typeof truckAllGood === 'function') truckAllGood('.fi-none', go); else go();
  };
  window.fiHistory = function(filter){
    var h = $('ti-history'); if(!h) return;
    FI.show.hist = true; var sc = $('truckinspect'); if(sc) sc.classList.add('gx-show-hist');
    h.open = true; if(typeof truckSetFilter === 'function') truckSetFilter(filter || '');
    h.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  window.fiReview = function(id){
    try{ if(!truckRows.some(function(r){ return String(r.id) === String(id); })) truckRows = FI.insp.slice(); }catch(e){}
    truckOpenResolve(id);
  };
  window.fiView = function(id){
    var x = FI.insp.filter(function(r){ return String(r.id) === String(id); })[0]; if(!x) return;
    var f = F(), d = $('fd-insp-view');
    if(!d){ d = document.createElement('div'); d.id = 'fd-insp-view'; d.className = 'sa-dialog fd-view'; d.hidden = true; document.body.appendChild(d); d.addEventListener('click', function(e){ if(e.target === d) truckCloseDialog(d); }); }
    var issues = f.issueList(x), lr = f.lastResult(x);
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="fd-iv-t"><div class="sa-dialog-head"><h5 id="fd-iv-t">' + esc(x.truck) + ', ' + esc(f.when(x.date, x.ts, true)) + '</h5><button type="button" class="m-icon-btn" aria-label="Close" data-x>' + ic('x', 22) + '</button></div><div class="sa-dialog-body">' +
      '<dl><dt>Result</dt><dd><span class="fx-dot ' + lr.dot + '"></span> ' + esc(x.status || 'Complete') + '</dd><dt>Employee</dt><dd>' + esc(x.employee || '—') + '</dd><dt>Engine Hours</dt><dd>' + esc(x.odometer || '—') + '</dd>' + (x.mileage ? '<dt>Truck Mileage</dt><dd>' + esc(MT() ? MT().miles(x.mileage) : x.mileage) + ' mi</dd>' : '') +
      '<dt>Checklist</dt><dd>' + (x.checks || []).length + ' passed' + ((x.failedItems || []).length ? ', ' + x.failedItems.length + ' not passed' : '') + '</dd>' + (x.status === 'Resolved' ? '<dt>Resolved</dt><dd>' + esc(x.resolvedBy || '') + (x.resolutionNote ? ', ' + esc(x.resolutionNote) : '') + '</dd>' : '') + '</dl>' +
      (issues.length ? '<ul>' + issues.map(function(i){ return '<li>' + (i.label ? '<strong>' + esc(cn(i.label)) + '</strong>' + (i.must ? ' (must pass)' : '') + (i.note ? ': ' : '') : '') + esc(i.note) + (i.files && i.files.length && typeof assetFileLinks === 'function' ? assetFileLinks(i.files) : '') + '</li>'; }).join('') + '</ul>' : '<p class="fx-help">No issues noted.</p>') +
      '<div class="fo-dialog-actions">' + (mgr() && truckOpenStatus(x.status) ? '<button type="button" class="btn-secondary" data-r>Mark resolved</button>' : '') + '<button type="button" class="btn-primary" data-x>Close</button></div></div></div>';
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = function(){ truckCloseDialog(d); }; });
    var r = d.querySelector('[data-r]'); if(r) r.onclick = function(){ truckCloseDialog(d); window.fiReview(x.id); };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
  };
  async function uploadPhotos(id, truck){
    var out = {}, base = String(truckTag(truck) || 'TRUCK').replace(/[^A-Za-z0-9_-]+/g, '-') + '/insp-' + id + '/';
    for(var l in FI.photos){
      if(FI.ck[l] !== 'issue') continue;
      for(var i = 0; i < FI.photos[l].length; i++){
        var f = FI.photos[l][i], path = base + Date.now() + '-' + i + '-' + assetSafeName(f.name || 'photo.jpg');
        var saved = await HubDB.upload('hub-asset-uploads', path, f);
        (out[l] = out[l] || []).push({ name: f.name || 'photo', type: f.type || '', size: f.size || 0, bucket: 'hub-asset-uploads', path: saved, uploadedAt: Date.now() });
      }
    }
    return out;
  }
  window.fiSubmit = async function(){
    if(FI.busy) return;
    if(!FI.truck){ hhToast('Pick a truck.', 'error'); return; }
    var noNote = issues().filter(function(l){ return !String(FI.notesBy[l] || '').trim() && !(FI.photos[l] || []).length; })[0];
    if(noNote){ hhToast('Add a note or photo for “' + noNote + '”.', 'error'); return; }
    var odo = String(FI.odo || '').trim();
    if(odo && !isFinite(num(odo))){ hhToast('Engine hours should be a number.', 'error'); return; }
    // Unanswered checks are saved as not passed (an unanswered must-pass item grounds the truck), so ask first, the way
    // "Mark the rest passed" does.
    var left = TRUCK_CHECKS.filter(function(c){ return !FI.ck[c.label]; });
    if(left.length){
      var t = FI.truck, grounds = left.some(function(c){ return c.grounding; }), none = left.length === TRUCK_CHECKS.length;
      var head = none ? 'Nothing is checked yet. Submit anyway?' : left.length + ' of ' + TRUCK_CHECKS.length + ' checks aren’t answered. Submit anyway?';
      var body = (none ? 'Every check' : 'Those checks') + ' will be saved as not passed' + (grounds ? ', and ' + t + ' goes out of service until a manager clears it.' : ' and sent to a manager for review.');
      FI.busy = true;
      var go = false; try{ go = await hqConfirm(head + '\n\n' + body, { ok: 'Submit anyway', cancel: 'Keep checking', danger: grounds }); }finally{ FI.busy = false; }
      if(!go) return;
    }
    var btn = $('fi-submit'); FI.busy = true; if(btn){ btn.disabled = true; btn.textContent = 'Saving…'; }
    try{
      var id = HubDB.newId(), files = await uploadPhotos(id, FI.truck), who = mgr() ? FI.person : { employee: me().username, staff_id: me().uid || undefined };
      var rec = { id: id, employee: who.employee, staff_id: who.staff_id, truck: FI.truck, date: FI.date || assetToday(), odometer: odo, checks: checks(), notes: notesText(), source: 'form' };
      if(odo) rec.hours = num(odo);
      // Truck mileage is optional: a reading that isn't a sensible number is left off rather than blocking the submit.
      var mil = MT() ? MT().parseMileage(FI.miles) : null; if(mil) rec.mileage = mil;
      var iss = issues().map(function(l){ return { label: l, note: String(FI.notesBy[l] || '').trim(), files: files[l] || [] }; });
      if(iss.length) rec.issues = iss;
      var saved = await truckSaveInspection(rec);
      truckOutcomeToast(saved);
      FI.insp.push(saved); try{ truckRows.unshift(saved); truckRenderInspections(); }catch(e){}
      var t = FI.truck; FI.busy = false; reset(); FI.truck = ''; render();
      if(typeof truckLoadInspections === 'function') truckLoadInspections();
      var row = $('fi-root'); if(row) row.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }catch(e){
      FI.busy = false; if(btn){ btn.disabled = false; btn.textContent = 'Submit inspection'; }
      alert('Could not save inspection: ' + e.message);
    }
  };

  // ---------- wiring ----------
  // Keep in step with the history table (loads, resolves) and the checklist / fleet editors.
  var prevRender = window.truckRenderInspections;
  window.truckRenderInspections = function(){
    var r = prevRender.apply(this, arguments);
    try{ if(Array.isArray(truckRows) && truckRows.length && FI.loaded){ var byId = {}; FI.insp.forEach(function(x){ byId[x.id] = x; }); truckRows.forEach(function(x){ byId[x.id] = x; }); FI.insp = Object.values(byId); if(active()) render(); } }catch(e){}
    return r;
  };
  window.hqOnChecklistChange = function(){ if(active() && FI.loaded) render(); };
  if(R()) R().onChange(function(){ if(active() && FI.loaded) render(); });
  if(MT()) MT().onChange(function(){ if(active() && FI.loaded) render(); });
  if(F()) F().onChange(function(){ if(active() && FI.loaded) render(); });
  function active(){ var s = $('truckinspect'); return !!(s && s.classList.contains('active')); }
  var loading = null;
  function open(){
    if(loading) return loading;
    loading = (async function(){
      if(!FI.touched) reset();
      if(mgr() && typeof fieldStaffList === 'function') fieldStaffList().then(function(){ if(active()) render(); });
      render();
      try{ await load(); }catch(e){}
      loading = null; render();
    })();
    return loading;
  }
  // While the React Trucks page is on (html.hq-rtrucks, src/trucks/mode.js) this file draws nothing; the React page
  // calls fiStartLegacy if it cannot load, so the old page still shows.
  var watching = false;
  function watchScreen(){
    if(document.documentElement.classList.contains('hq-rtrucks') || watching) return;
    var s = $('truckinspect'); if(!s) return;
    watching = true;
    var was = s.classList.contains('active');
    new MutationObserver(function(){ var now = s.classList.contains('active'); if(now && !was) open(); was = now; }).observe(s, { attributes: true, attributeFilter: ['class'] });
    if(was) open();
  }
  window.fiStartLegacy = watchScreen;
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchScreen); else watchScreen();
})();
