// Hero HQ field operations: "Start my day / End my day" and scanning an asset's QR sticker.
//
// Start my day is one big-button stepper: pick the truck once, run the pre-trip checklist (the same checks and
// must-pass rules as Truck Inspection, see TRUCK_CHECKS in app.js), enter the engine-hour reading once (saved as the
// inspection's odometer / hours and as the PW Hours "Start" entry), optionally check out gear, then one submit.
// End my day mirrors it: truck (today's by default), the end reading, check gear back in, notes, submit.
// The person always comes from the login; managers and admins may file for someone else.
//
// QR stickers encode `#asset=TAG` (assetShowQr in app.js). Opening one, signed in or not, lands on that asset with
// big Check out / Check in / Report damage buttons.
(function(){
  'use strict';

  var esc = function(v){ return typeof assetHtml === 'function' ? assetHtml(v) : String(v == null ? '' : v); };
  var ic = function(n, s){ return window.hhIcon ? window.hhIcon(n, s || 20) : ''; };
  var norm = function(v){ return String(v || '').trim().toLowerCase(); };
  function me(){ return window.authUser || {}; }
  function isMgr(){ return typeof assetCanManageAssignments === 'function' && assetCanManageAssignments(); }
  function canSee(id){ var u = me(); if(!u.uid && !u.username) return false; if(u.role === 'admin') return true; return (u.tiles || []).indexOf(id) >= 0; }
  function today(){ return assetToday(); }
  function num(v){ var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : NaN; }
  function fmtH(n){ return (Math.round(n * 10) / 10).toFixed(1); }
  function mine(rec, person){
    person = person || FO.person || { employee: me().username, staff_id: me().uid };
    if(rec.staff_id && person.staff_id) return rec.staff_id === person.staff_id;
    return norm(rec.employee) === norm(person.employee);
  }

  // ---------- state ----------
  var FO = { mode: 'start', step: 1, truck: '', otherTruck: '', checks: [], hours: '', notes: '', gear: {}, cond: {}, person: null, pw: [], insp: [], loaded: false, done: null };
  var STEPS = {
    start: ['Truck', 'Checklist', 'Engine hours', 'Gear', 'Submit'],
    end: ['Truck', 'Engine hours', 'Return gear', 'Submit']
  };

  async function loadData(){
    var res = await Promise.all([
      HubDB.getMap('hub_pw_logs').catch(function(){ return {}; }),
      HubDB.getMap('hub_truck_inspections').catch(function(){ return {}; }),
      HubDB.getMap('hub_asset_events').catch(function(){ return null; })
    ]);
    FO.pw = Object.values(res[0]).filter(Boolean).sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); });
    FO.insp = Object.values(res[1]).filter(Boolean);
    if(res[2]) window.assetLatestData = assetLatestData = res[2];
    FO.loaded = true;
  }

  // Today's open shift for this person: their newest Start today with no End after it on the same truck.
  function openShift(person){
    var t = today(), starts = FO.pw.filter(function(p){ return p.type === 'Start' && p.date === t && mine(p, person); });
    for(var i = starts.length - 1; i >= 0; i--){
      var s = starts[i];
      var ended = FO.pw.some(function(p){ return p.type === 'End' && p.date === t && p.truck === s.truck && (p.ts || 0) > (s.ts || 0); });
      if(!ended) return s;
    }
    return null;
  }
  function lastShiftToday(person){
    var t = today(), ends = FO.pw.filter(function(p){ return p.type === 'End' && p.date === t && mine(p, person); });
    return ends[ends.length - 1] || null;
  }
  function startToday(truck){
    var t = today(), s = FO.pw.filter(function(p){ return p.type === 'Start' && p.date === t && p.truck === truck; });
    return s[s.length - 1] || null;
  }
  function lastReading(truck){
    for(var i = FO.pw.length - 1; i >= 0; i--){
      var p = FO.pw[i]; if(p.truck !== truck) continue;
      var v = p.type === 'End' ? p.end : p.start;
      if(v != null && isFinite(num(v))) return { value: num(v), date: p.date, type: p.type };
    }
    return null;
  }
  function trucks(){
    var seen = {}, out = [];
    function add(t){ t = String(t || '').trim(); var k = t.toUpperCase(); if(!t || seen[k]) return; seen[k] = 1; out.push(t); }
    (window.TRUCK_DEFAULTS || ['Truck 1', 'Truck 2', 'Truck 3', 'Truck 4', 'Truck 5']).forEach(add);
    FO.insp.slice().sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }).forEach(function(x){ add(x.truck); });
    return out;
  }
  function truckState(truck){
    var oos = truckOutOfService(FO.insp).filter(function(x){ return truckTag(x.truck) === truckTag(truck); })[0];
    var t = today(), s = startToday(truck), inUse = null;
    if(s && !FO.pw.some(function(p){ return p.type === 'End' && p.date === t && p.truck === truck && (p.ts || 0) > (s.ts || 0); })) inUse = s;
    return { oos: oos || null, inUse: inUse };
  }
  function truckTags(){ var m = {}; trucks().forEach(function(t){ m[truckTag(t)] = 1; }); return m; }
  function inventory(){ return typeof assetBuildInventory === 'function' ? assetBuildInventory() : {}; }
  // Tools that live on a truck (Tools & Equipment, "Assign to truck").
  function onTruck(truck){
    var k = String(truck || '').trim().toLowerCase(); if(!k) return [];
    return Object.values(inventory()).filter(function(i){ return i.status === 'On Truck' && String(i.truck || '').trim().toLowerCase() === k; })
      .sort(function(a, b){ return String(a.asset || a.tag).localeCompare(String(b.asset || b.tag)); });
  }
  function truckToolsHtml(truck){
    var list = onTruck(truck); if(!list.length) return '';
    return '<div class="fo-ontruck"><div class="fo-ontruck-head">' + ic('truck', 18) + '<strong>Already on ' + esc(truck) + '</strong><span>' + list.length + ' tool' + (list.length === 1 ? '' : 's') + '</span></div>'
      + '<p class="sa-help">These ride on the truck, so there\u2019s nothing to check out. Make sure they\u2019re all there.</p>'
      + '<ul class="fo-ontruck-list">' + list.map(function(i){ var cat = saCatIcon(i.category);
          return '<li><span class="sa-avatar ' + cat[1] + '">' + ic(cat[0], 18) + '</span><span><strong>' + esc(i.asset || i.tag) + '</strong><small>' + esc(i.tag) + (i.category ? ' \u00b7 ' + esc(i.category) : '') + '</small></span></li>'; }).join('')
      + '</ul></div>';
  }
  function availableGear(){
    var skip = truckTags();
    return Object.values(inventory()).filter(function(i){ return i.status === 'Available' && !skip[i.tag] && i.tag !== 'CONSUMABLE'; })
      .sort(function(a, b){ return String(a.asset || a.tag).localeCompare(String(b.asset || b.tag)); });
  }
  function myGear(person){
    person = person || FO.person;
    // Gear someone holds, including gear they reported damaged (Needs Repair, still with them).
    return Object.values(inventory()).filter(function(i){ return (i.status === 'Checked Out' || (i.status === 'Needs Repair' && i.employee)) && norm(i.employee) === norm(person.employee); })
      .sort(function(a, b){ return String(a.asset || a.tag).localeCompare(String(b.asset || b.tag)); });
  }
  function chosenTruck(){ return FO.truck === '__other' ? String(FO.otherTruck || '').trim() : FO.truck; }

  // ---------- open / reset ----------
  function reset(mode){
    var u = me();
    FO.mode = mode === 'end' ? 'end' : 'start'; FO.step = 1; FO.truck = ''; FO.otherTruck = ''; FO.checks = []; FO.lead = []; FO.hours = ''; FO.notes = '';
    FO.gear = {}; FO.cond = {}; FO.done = null;
    if(!FO.person || !isMgr()) FO.person = { employee: u.username || '', staff_id: u.uid || undefined };
  }
  var pendingMode = null;
  window.foOpenMyDay = function(mode){
    var scr = document.getElementById('myday'), already = !!(scr && scr.classList.contains('active'));
    pendingMode = mode || null;
    if(typeof window.goTo === 'function') window.goTo('myday');
    // Opening the screen runs init (the observer at the bottom); if it was already showing, switch mode here.
    if(already) init(pendingMode);
  };
  var initToken = 0;
  async function init(mode){
    var root = document.getElementById('fo-myday-root'); if(!root) return;
    var token = ++initToken;
    pendingMode = null;
    if(!mode && FO.done) return; // keep a result screen in place
    reset(mode || 'start');
    root.innerHTML = '<div class="form-section sa-card"><div class="m-empty">Loading your day…</div></div>';
    try{ await loadData(); }catch(e){ root.innerHTML = '<div class="m-error-text">Couldn’t load today’s records. Check your connection and try again.</div>'; return; }
    if(token !== initToken) return;
    if(isMgr()) fieldStaffList().then(function(){ if(FO.step === 1) render(); });
    if(!mode){ FO.mode = openShift() ? 'end' : 'start'; }
    if(FO.mode === 'end'){ var o = openShift(); if(o) FO.truck = o.truck; }
    render();
  }

  // ---------- rendering ----------
  function stepper(){
    var names = STEPS[FO.mode];
    return '<ol class="sa-steps fo-steps" aria-label="' + (FO.mode === 'start' ? 'Start my day' : 'End my day') + ' steps">' + names.map(function(n, i){
      var k = i + 1, cls = k === FO.step ? ' is-current' : k < FO.step ? ' is-done' : '';
      return (i ? '<li class="sa-step-line" aria-hidden="true"></li>' : '') + '<li class="sa-step' + cls + '"' + (k === FO.step ? ' aria-current="step"' : '') + '><span class="sa-step-av">' + (k < FO.step ? '&#10003;' : k) + '</span><span class="sa-step-title">' + n + '</span></li>';
    }).join('') + '</ol>';
  }
  function modeSwitch(){
    return '<div class="fo-mode" role="tablist" aria-label="Start or end">' +
      '<button type="button" role="tab" class="fo-mode-btn' + (FO.mode === 'start' ? ' is-on' : '') + '" aria-selected="' + (FO.mode === 'start') + '" onclick="foSetMode(\'start\')">' + ic('sunrise', 20) + '<span>Start my day</span></button>' +
      '<button type="button" role="tab" class="fo-mode-btn' + (FO.mode === 'end' ? ' is-on' : '') + '" aria-selected="' + (FO.mode === 'end') + '" onclick="foSetMode(\'end\')">' + ic('sunset', 20) + '<span>End my day</span></button></div>';
  }
  function render(){
    var root = document.getElementById('fo-myday-root'); if(!root) return;
    if(FO.done){ root.innerHTML = FO.done; return; }
    var last = STEPS[FO.mode].length, body = FO.mode === 'start' ? startPane() : endPane();
    var submitLabel = FO.mode === 'start' ? (outcome().grounded ? 'Submit inspection' : 'Start my day') : 'End my day';
    root.innerHTML = modeSwitch() + '<div class="form-section sa-card sa-stepper fo-stepper" data-mode="' + FO.mode + '">' + stepper() +
      '<div class="sa-step-pane fo-pane">' + body + '</div>' +
      '<div class="sa-step-actions fo-actions"><button type="button" class="btn-secondary fo-act" onclick="foStep(-1)"' + (FO.step === 1 ? ' disabled' : '') + '>Back</button>' +
      (FO.step < last ? '<button type="button" class="btn-primary fo-act" id="fo-next" onclick="foStep(1)">Next</button>'
        : '<button type="button" class="btn-primary fo-act fo-submit' + (FO.mode === 'start' && outcome().grounded ? ' is-danger' : '') + '" id="fo-submit" onclick="' + (FO.mode === 'start' ? 'foStartSubmit()' : 'foEndSubmit()') + '">' + submitLabel + '</button>') +
      '</div></div>';
  }
  function personPicker(){
    if(!isMgr()) return '<p class="fo-who">' + ic('user', 18) + '<span>Filing as <strong>' + esc(FO.person.employee || '—') + '</strong></span></p>';
    var rows = fieldStaffCache || [], u = me();
    var opts = [{ v: u.uid || '', n: (u.username || 'Me') + ' (me)' }].concat(rows.filter(function(s){ return s.user_id !== u.uid; }).map(function(s){ return { v: s.user_id, n: s.display_name }; }));
    return '<div class="field-row fo-who-pick"><label class="field-label" for="fo-person">Who is this for?</label><select class="field-input" id="fo-person" onchange="foSetPerson(this.value)">' +
      opts.map(function(o){ return '<option value="' + esc(o.v) + '"' + (o.v === (FO.person.staff_id || '') ? ' selected' : '') + '>' + esc(o.n) + '</option>'; }).join('') + '</select></div>';
  }
  function truckGrid(){
    var list = trucks();
    // Trucks go home with their drivers: start with the truck this person used last.
    if(!FO.truck && FO.mode === 'start' && window.hhMyTruck){ var mt = window.hhMyTruck(FO.person && FO.person.staff_id, FO.person && FO.person.employee).truck; if(mt){ var hit = list.filter(function(t){ return t.toLowerCase() === mt.toLowerCase(); })[0]; if(hit) FO.truck = hit; else { FO.truck = '__other'; FO.otherTruck = mt; } } }
    var cur = FO.truck;
    var html = '<div class="fo-truck-grid" role="radiogroup" aria-label="Truck">' + list.map(function(t){
      var st = truckState(t), on = cur === t, tags = '';
      if(st.oos) tags += '<span class="sa-chip is-error">Out of service</span>';
      if(st.inUse && !mine(st.inUse)) tags += '<span class="sa-chip is-warning">Out with ' + esc(st.inUse.employee || 'someone') + '</span>';
      else if(st.inUse) tags += '<span class="sa-chip is-success">Your truck today</span>';
      return '<button type="button" role="radio" aria-checked="' + on + '" class="fo-truck' + (on ? ' is-on' : '') + (st.oos ? ' is-oos' : '') + '" data-truck="' + esc(t) + '" onclick="foPickTruck(this.getAttribute(\'data-truck\'))">' +
        '<span class="fo-truck-ic">' + ic('truck', 26) + '</span><strong>' + esc(t) + '</strong>' + (tags ? '<span class="fo-truck-tags">' + tags + '</span>' : '') + '</button>';
    }).join('') +
      '<button type="button" role="radio" aria-checked="' + (cur === '__other') + '" class="fo-truck is-other' + (cur === '__other' ? ' is-on' : '') + '" onclick="foPickTruck(\'__other\')"><span class="fo-truck-ic">' + ic('plus', 26) + '</span><strong>Other</strong></button></div>';
    if(cur === '__other') html += '<div class="field-row"><label class="field-label" for="fo-other-truck">Truck or vehicle name</label><input class="field-input fo-big-input" id="fo-other-truck" value="' + esc(FO.otherTruck) + '" placeholder="Maverick, Van…" oninput="foSetOther(this.value)"></div>';
    var st = cur && cur !== '__other' ? truckState(cur) : null;
    if(st && st.oos) html += '<div class="fo-outcome is-bad">' + ic('alert-triangle', 22) + '<div><strong>' + esc(cur) + ' is out of service</strong><span>' + esc((st.oos.groundingFailed || st.oos.failedItems || []).join(', ')) + ' failed on ' + esc(saShortDate(st.oos.date)) + '. A manager has to mark it resolved; you can still re-inspect it.</span></div></div>';
    return html;
  }
  function outcome(){ return truckInspectionOutcome(FO.checks, FO.notes); }
  // Lead tech morning checks (handbook sections 3 and 12): the truck's equipment and the day's chemicals, plus the
  // Monday truck cleaning. For leads (a Team Directory role with "lead") and managers. Recorded with the inspection.
  var LEAD_CHECKS = ['Pressure washer checked', 'Pump checked', 'Hoses checked', 'Ladders checked', 'Water-fed pole gear checked', 'Chemicals mixed for the day'];
  var MONDAY_CHECK = 'Truck cleaned inside and out';
  function leadChecks(){ return new Date().getDay() === 1 ? LEAD_CHECKS.concat(MONDAY_CHECK) : LEAD_CHECKS.slice(); }
  function isLead(){
    var r = String((window.authUser || {}).role || '').toLowerCase();
    if(r === 'admin' || r === 'manager') return true;
    var me = (window.authUser || {}).uid, list = window.empProfileData || [];
    var p = list.filter(function(x){ return x && (x.staffId === me || x.userId === me || x.id === 'login-' + me) && x.role; })[0];
    return !!(p && /lead/i.test(p.role || ''));
  }
  window.hqIsLeadTech = isLead;
  function leadSection(){
    if(!isLead()) return '';
    return '<div class="fo-lead"><div class="sa-pane-head"><h5 class="sa-card-title">Lead checks</h5></div><p class="sa-help">Your morning checks as lead' + (new Date().getDay() === 1 ? ', plus the Monday truck cleaning' : '') + '. Anything you leave off is noted on the inspection.</p>'
      + '<div class="sa-switch-list fo-check-list">' + leadChecks().map(function(c){
        return '<label class="sa-switch-row fo-check-row"><span>' + esc(c) + '</span><input type="checkbox" role="switch" class="fo-lead-check" value="' + esc(c) + '"' + ((FO.lead || []).indexOf(c) >= 0 ? ' checked' : '') + ' onchange="foSyncLead()"></label>';
      }).join('') + '</div></div>';
  }
  window.foSyncLead = function(){ FO.lead = Array.from(document.querySelectorAll('.fo-lead-check')).filter(function(c){ return c.checked; }).map(function(c){ return c.value; }); };
  function startPane(){
    var t = chosenTruck();
    if(FO.step === 1) return '<h5 class="sa-card-title">Which truck are you taking?</h5>' + personPicker() + truckGrid();
    if(FO.step === 2){
      return '<div class="sa-pane-head"><h5 class="sa-card-title">Pre-trip checklist · ' + esc(t) + '</h5><button type="button" class="btn-secondary sa-small-btn" onclick="truckAllGood(\'.fo-check\',foSyncChecks)">All good&hellip;</button></div>' +
        '<p class="sa-help fo-check-help">Switch on each item you checked. Leave anything you couldn’t check off. A <em class="fo-must">Must pass</em> item that’s off takes the truck out of service.</p>' +
        '<div class="sa-switch-list fo-check-list">' + TRUCK_CHECKS.map(function(c){
          return '<label class="sa-switch-row fo-check-row' + (c.grounding ? ' is-grounding' : '') + '"><span>' + esc(c.label) + (c.grounding ? ' <em class="fo-must">Must pass</em>' : '') + '</span><input type="checkbox" role="switch" class="fo-check" value="' + esc(c.label) + '"' + (FO.checks.indexOf(c.label) >= 0 ? ' checked' : '') + ' onchange="foSyncChecks()"></label>';
        }).join('') + '</div><div id="fo-check-outcome">' + truckOutcomeHtml(outcome()) + '</div>' + leadSection();
    }
    if(FO.step === 3){
      var lr = lastReading(t);
      return '<h5 class="sa-card-title">Engine hours · ' + esc(t) + '</h5><p class="sa-help">Read the engine hour meter before your first job. This one number goes on the inspection and the PW Hours log.</p>' +
        '<div class="field-row"><label class="field-label" for="fo-hours">Starting engine hours</label><input class="field-input fo-big-input fo-hours" id="fo-hours" type="number" inputmode="decimal" step="0.1" min="0" placeholder="e.g. 342.5" value="' + esc(FO.hours) + '" oninput="foSetHours(this.value)"></div>' +
        (lr ? '<p class="fo-hint">' + ic('history', 18) + '<span>Last reading on ' + esc(t) + ': <strong>' + fmtH(lr.value) + ' h</strong> (' + esc(lr.type === 'End' ? 'end' : 'start') + ', ' + esc(saShortDate(lr.date)) + ')</span></p>' : '');
    }
    if(FO.step === 4){
      var gear = availableGear(), q = norm(FO.gearQuery);
      var shown = gear.filter(function(i){ return !q || norm([i.tag, i.asset, i.category].join(' ')).indexOf(q) >= 0; });
      var n = Object.keys(FO.gear).filter(function(k){ return FO.gear[k]; }).length;
      return truckToolsHtml(chosenTruck()) + '<h5 class="sa-card-title">Taking any other gear? <span class="fo-optional">Optional</span></h5><p class="sa-help">Tap what you’re taking today. ' + (n ? '<strong>' + n + ' selected.</strong>' : 'Skip if nothing.') + '</p>' +
        (gear.length > 8 ? '<div class="sa-search fo-gear-search">' + ic('search', 18) + '<input class="field-input" type="search" placeholder="Search gear" aria-label="Search gear" value="' + esc(FO.gearQuery || '') + '" oninput="foGearSearch(this.value)"></div>' : '') +
        (gear.length ? '<div class="fo-gear-grid">' + shown.map(function(i){
          var on = !!FO.gear[i.tag], cat = saCatIcon(i.category);
          return '<label class="fo-gear' + (on ? ' is-on' : '') + '"><input type="checkbox" class="fo-gear-cb" value="' + esc(i.tag) + '"' + (on ? ' checked' : '') + ' onchange="foToggleGear(this.value,this.checked)"><span class="sa-avatar ' + cat[1] + '">' + ic(cat[0], 22) + '</span><span class="fo-gear-txt"><strong>' + esc(i.asset || i.tag) + '</strong><span>' + esc(i.tag) + (i.category ? ' · ' + esc(i.category) : '') + '</span></span><span class="fo-gear-tick" aria-hidden="true">' + ic('check', 18) + '</span></label>';
        }).join('') + (shown.length ? '' : '<div class="m-empty">No gear matches.</div>') + '</div>' : '<div class="m-empty"><strong>No gear is available right now</strong><span>Everything is checked out or in repair.</span></div>');
    }
    var o = outcome(), sel = Object.keys(FO.gear).filter(function(k){ return FO.gear[k]; });
    var inv = inventory();
    return '<h5 class="sa-card-title">Check and submit</h5>' +
      '<div class="sa-review fo-review"><div><span>Truck</span><strong>' + esc(t) + '</strong></div><div><span>Who</span><strong>' + esc(FO.person.employee) + '</strong></div><div><span>Engine hours</span><strong>' + esc(fmtH(num(FO.hours))) + ' h</strong></div><div><span>Gear</span><strong>' + (sel.length ? sel.length + ' item' + (sel.length === 1 ? '' : 's') : 'None') + '</strong></div>' + (onTruck(t).length ? '<div><span>On the truck</span><strong>' + onTruck(t).length + ' tool' + (onTruck(t).length === 1 ? '' : 's') + '</strong></div>' : '') + '</div>' +
      (sel.length ? '<p class="fo-gear-sum">' + sel.map(function(tg){ return esc((inv[tg] && inv[tg].asset) || tg); }).join(' · ') + '</p>' : '') +
      '<div id="fo-check-outcome">' + truckOutcomeHtml(o) + '</div>' +
      (o.grounded ? '<p class="fo-grounded-note">Submitting saves the inspection and flags ' + esc(t) + ' for a manager. Your hours and gear are <strong>not</strong> logged on a truck that’s out of service; start again with another truck.</p>' : '') +
      '<div class="field-row"><label class="field-label" for="fo-notes">Anything to report? (optional)</label><textarea class="field-input" id="fo-notes" rows="2" placeholder="Damage, low supplies, anything off" oninput="foSetNotes(this.value)">' + esc(FO.notes) + '</textarea><p class="sa-help">A note marks the inspection Needs Review.</p></div>';
  }
  function endPane(){
    var t = chosenTruck();
    if(FO.step === 1){
      var o = openShift();
      return '<h5 class="sa-card-title">Which truck are you bringing back?</h5>' + personPicker() +
        (o ? '<p class="fo-hint">' + ic('sunrise', 18) + '<span>You started on <strong>' + esc(o.truck) + '</strong> at ' + fmtH(num(o.start)) + ' h today.</span></p>' : '<p class="fo-hint">' + ic('info', 18) + '<span>No start-of-day reading for you today. Pick the truck you used.</span></p>') + truckGrid();
    }
    if(FO.step === 2){
      var s = startToday(t);
      var used = s && FO.hours !== '' && isFinite(num(FO.hours)) ? num(FO.hours) - num(s.start) : null;
      return '<h5 class="sa-card-title">Engine hours · ' + esc(t) + '</h5><p class="sa-help">Read the engine hour meter now.</p>' +
        '<div class="field-row"><label class="field-label" for="fo-hours">Ending engine hours</label><input class="field-input fo-big-input fo-hours" id="fo-hours" type="number" inputmode="decimal" step="0.1" min="0" placeholder="e.g. 349.0" value="' + esc(FO.hours) + '" oninput="foSetHours(this.value)"></div>' +
        (s ? '<p class="fo-hint">' + ic('sunrise', 18) + '<span>Started today at <strong>' + fmtH(num(s.start)) + ' h</strong>' + (s.employee ? ' (' + esc(s.employee) + ')' : '') + '.</span></p>' : '<p class="fo-hint">' + ic('info', 18) + '<span>No start reading for ' + esc(t) + ' today, so hours used can’t be worked out.</span></p>') +
        '<p class="fo-used" id="fo-used"' + (used == null ? ' hidden' : '') + '>' + (used != null ? (used >= 0 ? 'Used today: <strong>' + fmtH(used) + ' h</strong>' : '<span class="fo-bad">That’s lower than this morning’s reading.</span>') : '') + '</p>';
    }
    if(FO.step === 3){
      var gear = myGear();
      return '<h5 class="sa-card-title">Gear to check back in</h5><p class="sa-help">Everything checked out to ' + esc(FO.person.employee) + ' is ticked. Untick anything you’re keeping; mark anything that needs repair.</p>' +
        (gear.length ? '<div class="fo-gear-grid is-return">' + gear.map(function(i){
          var on = FO.gear[i.tag] !== false, cat = saCatIcon(i.category), cond = FO.cond[i.tag] || 'Good';
          return '<div class="fo-gear' + (on ? ' is-on' : '') + '"><label class="fo-gear-main"><input type="checkbox" class="fo-gear-cb" value="' + esc(i.tag) + '"' + (on ? ' checked' : '') + ' onchange="foToggleGear(this.value,this.checked)"><span class="sa-avatar ' + cat[1] + '">' + ic(cat[0], 22) + '</span><span class="fo-gear-txt"><strong>' + esc(i.asset || i.tag) + '</strong><span>' + esc(i.tag) + '</span></span><span class="fo-gear-tick" aria-hidden="true">' + ic('check', 18) + '</span></label>' +
            '<select class="field-input fo-cond" aria-label="Condition of ' + esc(i.asset || i.tag) + '" onchange="foSetCond(\'' + esc(i.tag).replace(/'/g, '') + '\',this.value)"' + (on ? '' : ' disabled') + '>' + ['Good', 'Needs Repair', 'Damaged', 'Missing Parts'].map(function(c){ return '<option' + (c === cond ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div>';
        }).join('') + '</div>' : '<div class="m-empty"><strong>Nothing checked out to ' + esc(FO.person.employee) + '</strong><span>Nothing to return.</span></div>');
    }
    var s2 = startToday(t), used2 = s2 ? num(FO.hours) - num(s2.start) : null;
    var back = myGear().filter(function(i){ return FO.gear[i.tag] !== false; });
    return '<h5 class="sa-card-title">Check and submit</h5>' +
      '<div class="sa-review fo-review"><div><span>Truck</span><strong>' + esc(t) + '</strong></div><div><span>Who</span><strong>' + esc(FO.person.employee) + '</strong></div><div><span>End hours</span><strong>' + esc(fmtH(num(FO.hours))) + ' h</strong></div><div><span>Used today</span><strong>' + (used2 != null && used2 >= 0 ? fmtH(used2) + ' h' : '—') + '</strong></div></div>' +
      (back.length ? '<p class="fo-gear-sum">Checking in: ' + back.map(function(i){ var c = FO.cond[i.tag] || 'Good'; return esc(i.asset || i.tag) + (c !== 'Good' ? ' (' + esc(c) + ')' : ''); }).join(' · ') + '</p>' : '<p class="fo-gear-sum">No gear to check in.</p>') +
      '<div class="field-row"><label class="field-label" for="fo-notes">Notes (optional)</label><textarea class="field-input" id="fo-notes" rows="2" placeholder="Anything the next shift should know?" oninput="foSetNotes(this.value)">' + esc(FO.notes) + '</textarea></div>';
  }

  // ---------- actions from the markup ----------
  window.foSetMode = function(mode){ if(mode === FO.mode && !FO.done) return; var keep = FO.person; reset(mode); if(isMgr() && keep) FO.person = keep; if(FO.mode === 'end'){ var o = openShift(); if(o) FO.truck = o.truck; } render(); };
  window.foSetPerson = function(uid){
    var u = me();
    if(!uid || uid === u.uid) FO.person = { employee: u.username, staff_id: u.uid };
    else { var s = (fieldStaffCache || []).filter(function(r){ return r.user_id === uid; })[0]; if(s) FO.person = { employee: s.display_name, staff_id: s.user_id }; }
    FO.gear = {}; FO.cond = {};
    if(FO.mode === 'end'){ var o = openShift(); FO.truck = o ? o.truck : FO.truck; }
    render();
  };
  window.foPickTruck = function(t){ FO.truck = t; render(); if(t === '__other') setTimeout(function(){ var el = document.getElementById('fo-other-truck'); if(el) el.focus(); }, 30); };
  window.foSetOther = function(v){ FO.otherTruck = v; };
  window.foSetHours = function(v){
    FO.hours = v;
    var u = document.getElementById('fo-used'); if(!u || FO.mode !== 'end') return;
    var s = startToday(chosenTruck()), n = num(v);
    if(!s || !isFinite(n)){ u.hidden = true; return; }
    var used = n - num(s.start); u.hidden = false;
    u.innerHTML = used >= 0 ? 'Used today: <strong>' + fmtH(used) + ' h</strong>' : '<span class="fo-bad">That’s lower than this morning’s reading (' + fmtH(num(s.start)) + ' h).</span>';
  };
  window.foSetNotes = function(v){
    FO.notes = v;
    var oc = document.getElementById('fo-check-outcome'); if(oc && FO.mode === 'start') oc.innerHTML = truckOutcomeHtml(outcome());
    var b = document.getElementById('fo-submit'); if(b && FO.mode === 'start'){ var g = outcome().grounded; b.textContent = g ? 'Submit inspection' : 'Start my day'; b.classList.toggle('is-danger', g); }
  };
  window.foSyncChecks = function(){
    FO.checks = Array.from(document.querySelectorAll('.fo-check')).filter(function(c){ return c.checked; }).map(function(c){ return c.value; });
    var oc = document.getElementById('fo-check-outcome'); if(oc) oc.innerHTML = truckOutcomeHtml(outcome());
  };
  window.foToggleGear = function(tag, on){ FO.gear[tag] = !!on; render(); };
  window.foSetCond = function(tag, c){ FO.cond[tag] = c; };
  window.foGearSearch = function(q){ FO.gearQuery = q; render(); var el = document.querySelector('.fo-gear-search input'); if(el){ el.focus(); el.setSelectionRange(q.length, q.length); } };
  window.foStep = function(delta){
    if(delta > 0 && !validate()) return;
    FO.step = Math.max(1, Math.min(STEPS[FO.mode].length, FO.step + delta));
    if(FO.mode === 'end' && FO.step === 3){ myGear().forEach(function(i){ if(FO.gear[i.tag] === undefined) FO.gear[i.tag] = true; }); }
    render();
    var root = document.getElementById('fo-myday-root'); if(root && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });
    setTimeout(function(){ var el = document.getElementById('fo-hours'); if(el && !el.value) el.focus(); }, 40);
  };
  function validate(){
    var t = chosenTruck();
    if(FO.step === 1){ if(!t){ hhToast('Pick a truck first.', 'error'); return false; } return true; }
    var hoursStep = FO.mode === 'start' ? 3 : 2;
    if(FO.step === hoursStep){
      var n = num(FO.hours);
      if(!isFinite(n)){ hhToast('Enter the engine hour reading.', 'error'); return false; }
      if(n < 0){ hhToast('Engine hours can’t be negative.', 'error'); return false; }
      if(FO.mode === 'end'){ var s = startToday(t); if(s && n < num(s.start)){ hhToast('Ending hours (' + fmtH(n) + ') are lower than today’s start (' + fmtH(num(s.start)) + '). Check the meter.', 'error'); return false; } }
    }
    return true;
  }

  // ---------- submit ----------
  function resultHtml(kind, title, lines, extra){
    return '<div class="form-section sa-card fo-result is-' + kind + '"><span class="fo-result-ic">' + ic(kind === 'ok' ? 'check-circle' : 'alert-triangle', 40) + '</span><h3>' + esc(title) + '</h3>' +
      '<ul class="fo-result-list">' + lines.map(function(l){ return '<li class="' + (l[0] ? 'is-ok' : 'is-bad') + '">' + ic(l[0] ? 'check' : 'x', 18) + '<span>' + l[1] + '</span></li>'; }).join('') + '</ul>' +
      (extra || '') + '<div class="fo-result-btns"><button type="button" class="btn-secondary" onclick="goHome()">Dashboard</button>' +
      '<button type="button" class="btn-primary" onclick="foRestart()">' + (FO.mode === 'start' ? 'Start again' : 'Done') + '</button></div></div>';
  }
  window.foRestart = function(){ FO.done = null; if(FO.mode === 'end'){ goHome(); return; } init('start'); };
  function gearEvent(type, item, extra){
    var e = Object.assign({ id: HubDB.newId(), type: type, tag: item.tag, asset: item.asset || '', category: item.category || 'Other', employee: FO.person.employee,
      date: today(), lastService: item.lastService || '', nextService: item.nextService || '', serviceInterval: item.serviceInterval || '', hours: item.hours || '', ts: Date.now(), files: [] }, extra || {});
    if(FO.person.staff_id) e.staff_id = FO.person.staff_id;
    return e;
  }
  window.foStartSubmit = async function(){
    var t = chosenTruck(), n = num(FO.hours);
    if(!t || !isFinite(n) || n < 0){ hhToast('Truck and engine hours are needed.', 'error'); return; }
    var btn = document.getElementById('fo-submit'); if(btn) btn.disabled = true;
    var lines = [], saved;
    try{
      saved = await truckSaveInspection({ employee: FO.person.employee, staff_id: FO.person.staff_id, truck: t, date: today(), odometer: String(n), hours: n, checks: FO.checks.slice(), notes: String(FO.notes || '').trim(), source: 'myday' , leadChecks: isLead() ? (FO.lead || []).slice() : undefined, leadMissing: isLead() ? leadChecks().filter(function(c){ return (FO.lead || []).indexOf(c) < 0; }) : undefined});
    }catch(e){ if(btn) btn.disabled = false; alert('Couldn’t save the inspection: ' + e.message); return; }
    if(isLead()){ var lm = leadChecks().filter(function(c){ return (FO.lead || []).indexOf(c) < 0; }); lines.push([!lm.length, lm.length ? 'Lead checks not done: ' + esc(lm.join(', ')) : 'Lead checks done' + (new Date().getDay() === 1 ? ', truck cleaned' : '')]); }
    lines.push([true, 'Inspection saved: <strong>' + esc(saved.status) + '</strong>' + (saved.failedItems.length ? ' (not checked: ' + esc(saved.failedItems.join(', ')) + ')' : '')]);
    if(saved.grounded){
      FO.done = resultHtml('bad', t + ' is out of service', lines.concat([[false, 'Hours and gear were not logged. Pick another truck, or ask a manager.']]));
      hhToast(t + ' is out of service: ' + saved.groundingFailed.join(', '), 'error');
      render(); refreshAfterSave(); return;
    }
    var failed = false;
    try{
      var pwId = HubDB.newId();
      var pw = { id: pwId, type: 'Start', truck: t, employee: FO.person.employee, start: n, end: null, notes: 'Start my day' + (FO.notes ? ' · ' + String(FO.notes).trim() : ''), date: today(), ts: Date.now(), inspectionId: saved.id };
      if(FO.person.staff_id) pw.staff_id = FO.person.staff_id;
      await HubDB.put('hub_pw_logs', pwId, pw);
      lines.push([true, 'Start hours logged: <strong>' + fmtH(n) + ' h</strong> on ' + esc(t)]);
    }catch(e){ failed = true; lines.push([false, 'Start hours were not saved (' + esc(e.message) + '). Log them in PW Hours.']); }
    var inv = inventory();
    for(var tag in FO.gear){
      if(!FO.gear[tag]) continue;
      var item = inv[tag]; if(!item) continue;
      try{
        await assetSaveEntry(gearEvent('Check Out', item, { status: 'Checked Out', condition: item.condition || 'Good', notes: 'Start my day · ' + t }));
        lines.push([true, 'Checked out ' + esc(item.asset || tag) + ' (' + esc(tag) + ')']);
      }catch(e){ failed = true; lines.push([false, 'Couldn’t check out ' + esc(tag) + ': ' + esc(e.message)]); }
    }
    var title = failed ? 'Day started, with problems' : (saved.status === 'Complete' ? 'You’re set. Have a good day!' : 'Day started. Inspection needs review');
    FO.done = resultHtml(failed || saved.status !== 'Complete' ? 'warn' : 'ok', title, lines);
    render(); refreshAfterSave();
    if(!failed && window.hhConfetti) window.hhConfetti(document.querySelector('.fo-result-ic'));
  };
  window.foEndSubmit = async function(){
    var t = chosenTruck(), n = num(FO.hours), s = startToday(t);
    if(!t || !isFinite(n) || n < 0){ hhToast('Truck and engine hours are needed.', 'error'); return; }
    if(s && n < num(s.start)){ hhToast('Ending hours are lower than today’s start. Check the meter.', 'error'); return; }
    var btn = document.getElementById('fo-submit'); if(btn) btn.disabled = true;
    var lines = [], failed = false;
    try{
      var pwId = HubDB.newId();
      var pw = { id: pwId, type: 'End', truck: t, employee: FO.person.employee, start: null, end: n, notes: 'End my day' + (FO.notes ? ' · ' + String(FO.notes).trim() : ''), date: today(), ts: Date.now() };
      if(FO.person.staff_id) pw.staff_id = FO.person.staff_id;
      await HubDB.put('hub_pw_logs', pwId, pw);
      lines.push([true, 'End hours logged: <strong>' + fmtH(n) + ' h</strong>' + (s ? ' · used <strong>' + fmtH(n - num(s.start)) + ' h</strong> today' : '')]);
    }catch(e){ if(btn) btn.disabled = false; alert('Couldn’t save the end hours: ' + e.message); return; }
    var gear = myGear().filter(function(i){ return FO.gear[i.tag] !== false; });
    for(var i = 0; i < gear.length; i++){
      var item = gear[i], cond = FO.cond[item.tag] || 'Good';
      try{
        await assetSaveEntry(gearEvent('Check In', item, { status: cond === 'Good' && item.status !== 'Needs Repair' ? 'Available' : 'Needs Repair', condition: cond === 'Good' && item.status === 'Needs Repair' ? (item.condition || 'Damaged') : cond, notes: 'End my day · ' + t + (FO.notes ? ' · ' + String(FO.notes).trim() : '') }));
        lines.push([true, 'Checked in ' + esc(item.asset || item.tag) + (cond !== 'Good' ? ' (' + esc(cond) + ')' : '')]);
      }catch(e){ failed = true; lines.push([false, 'Couldn’t check in ' + esc(item.tag) + ': ' + esc(e.message)]); }
    }
    FO.done = resultHtml(failed ? 'warn' : 'ok', failed ? 'Day ended, with problems' : 'Day done. Thanks!', lines);
    render(); refreshAfterSave();
    if(!failed && window.hhConfetti) window.hhConfetti(document.querySelector('.fo-result-ic'));
  };
  function refreshAfterSave(){
    dashCache = null;
    if(typeof hh51DashCache !== 'undefined'){ hh51DashCache.inspectionsTs = 0; hh51DashCache.assetLogTs = 0; }
    if(typeof pwEntriesCache !== 'undefined') pwEntriesCache = null;
    if(typeof assetRender === 'function') assetRender().catch(function(){});
    loadData().catch(function(){});
  }

  // ---------- the dashboard card ----------
  var dashCache = null, dashTs = 0, dashBusy = false;
  window.foRenderMyDayCard = async function(){
    var card = document.getElementById('fo-myday-card'); if(!card) return;
    if(!canSee('myday')){ card.hidden = true; return; }
    card.hidden = false;
    if(window.hhFillDashIcons) window.hhFillDashIcons();
    if(dashBusy) return;
    if(!dashCache || Date.now() - dashTs > 30000){
      dashBusy = true;
      try{ dashCache = Object.values(await HubDB.getMap('hub_pw_logs', { limit: 80 })).filter(Boolean).sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); }); dashTs = Date.now(); }
      catch(e){ dashCache = dashCache || []; }
      dashBusy = false;
    }
    var saved = FO.pw, person = { employee: me().username, staff_id: me().uid };
    FO.pw = dashCache;
    var o = openShift(person), last = lastShiftToday(person);
    FO.pw = saved;
    var title = document.getElementById('fo-myday-title'), meta = document.getElementById('fo-myday-meta');
    var bs = document.getElementById('fo-dash-start'), be = document.getElementById('fo-dash-end');
    card.classList.toggle('is-started', !!o);
    if(o){
      title.textContent = 'You’re on ' + o.truck;
      meta.textContent = 'Started at ' + fmtH(num(o.start)) + ' h' + (o.ts ? ' · ' + new Date(o.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '') + '. End your day when you’re back.';
    }else if(last){
      title.textContent = 'Day done';
      meta.textContent = 'Ended on ' + last.truck + ' at ' + fmtH(num(last.end)) + ' h. Starting another shift? Tap Start my day.';
    }else{
      title.textContent = 'Start your day';
      meta.textContent = 'Truck, checklist, engine hours and gear in one go.';
    }
    if(bs) bs.classList.toggle('is-quiet', !!o);
    if(be) be.classList.toggle('is-quiet', !o);
  };

  // Opening the My Day screen (from the sidebar, palette or dashboard) starts the flow.
  document.addEventListener('DOMContentLoaded', function(){
    var scr = document.getElementById('myday'); if(!scr) return;
    var was = false;
    new MutationObserver(function(){
      var on = scr.classList.contains('active');
      if(on && !was) init(pendingMode);
      was = on;
    }).observe(scr, { attributes: true, attributeFilter: ['class'] });
  });

  // ================= QR stickers: #asset=TAG =================
  var QR_KEY = 'hh-pending-asset';
  function hashTag(){
    var m = /(?:^#|[#&])asset=([^&]+)/.exec(location.hash || '');
    if(!m) return '';
    try{ return decodeURIComponent(m[1]).trim().toUpperCase(); }catch(e){ return String(m[1]).trim().toUpperCase(); }
  }
  function clearHash(){
    try{ sessionStorage.removeItem(QR_KEY); }catch(e){}
    if(/asset=/.test(location.hash || '')){ try{ history.replaceState(null, '', location.pathname + location.search); }catch(e){ location.hash = ''; } }
  }
  function remember(){ var t = hashTag(); if(t){ try{ sessionStorage.setItem(QR_KEY, t); }catch(e){} } return t; }
  function pendingTag(){ var t = hashTag(); if(t) return t; try{ return sessionStorage.getItem(QR_KEY) || ''; }catch(e){ return ''; } }
  var qrBusy = false, qrTag = '';
  async function handleQr(){
    var tag = pendingTag(); if(!tag || qrBusy) return;
    if(!document.body.classList.contains('hub-authenticated') || !me().uid) return;
    qrBusy = true;
    try{
      if(!(await HubDB.session())){ qrBusy = false; return; }
      clearHash();
      await new Promise(function(r){ setTimeout(r, 500); }); // let the sign-in land on the dashboard first
      if(!canSee('assets')){ hhToast('That’s an asset sticker, but your role can’t open Assets. Ask a manager.', 'error'); return; }
      window.goTo('assets');
      if(!assetLatestData || !Object.keys(assetLatestData).length){ try{ assetLatestData = await HubDB.getMap('hub_asset_events'); }catch(e){} }
      openSheet(tag);
    }finally{ qrBusy = false; }
  }
  function resolveTag(tag){
    var inv = inventory(); if(inv[tag]) return tag;
    var entries = typeof assetEntries === 'function' ? assetEntries() : [], seen = {};
    var cur = tag;
    for(var i = 0; i < 5 && !inv[cur]; i++){
      if(seen[cur]) break; seen[cur] = 1;
      var e = entries.filter(function(x){ return x.type === 'Edit Asset' && String(x.previousTag || '').toUpperCase() === cur; }).pop();
      if(!e) break; cur = String(e.tag || '').toUpperCase();
    }
    return inv[cur] ? cur : '';
  }
  function sheetEl(){
    var d = document.getElementById('fo-qr-sheet');
    if(!d){
      d = document.createElement('div'); d.id = 'fo-qr-sheet'; d.className = 'sa-dialog fo-dialog fo-sheet'; d.hidden = true;
      d.addEventListener('click', function(e){ if(e.target === d) window.foCloseSheet(); });
      d.addEventListener('keydown', function(e){ if(e.key === 'Escape') window.foCloseSheet(); });
      document.body.appendChild(d);
    }
    return d;
  }
  window.foCloseSheet = function(){ var d = document.getElementById('fo-qr-sheet'); if(d) truckCloseDialog(d); };
  function openSheet(tag){ qrTag = tag; renderSheet(); var d = sheetEl(); d.hidden = false; document.body.classList.add('sa-dialog-open'); setTimeout(function(){ var b = d.querySelector('.fo-qr-actions button:not([disabled])'); if(b) b.focus(); }, 60); }
  window.foOpenAssetSheet = openSheet;
  function renderSheet(showDamage){
    var d = sheetEl(), real = resolveTag(qrTag), item = real ? inventory()[real] : null, u = me();
    var head = '<div class="sa-dialog-head"><h5 id="fo-qr-title">' + (item ? esc(item.asset || 'Asset') : 'Asset not found') + '</h5><button type="button" class="m-icon-btn" aria-label="Close" onclick="foCloseSheet()">' + ic('x', 22) + '</button></div>';
    if(!item){
      d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="fo-qr-title">' + head + '<div class="sa-dialog-body"><div class="fo-qr-unknown">' + ic('qr-code', 40) +
        '<p>We couldn’t find an asset tagged <strong>' + esc(qrTag) + '</strong>.</p><p class="sa-help">The sticker may be from an asset that was renamed or retired. Search for it in Assets, or ask a manager to register it.</p></div>' +
        '<div class="fo-dialog-actions"><button type="button" class="btn-secondary" onclick="foCloseSheet()">Close</button><button type="button" class="btn-primary" onclick="foCloseSheet();var s=document.getElementById(\'asset-search\');if(s){s.value=\'' + esc(qrTag).replace(/'/g, '') + '\';if(typeof assetTab===\'function\')assetTab(\'inventory\');assetRenderInventory();}">Search Assets</button></div></div></div>';
      return;
    }
    qrTag = real;
    var cat = saCatIcon(item.category), out = item.status === 'Checked Out' || (item.status === 'Needs Repair' && !!item.employee), withMe = out && norm(item.employee) === norm(u.username), retired = item.status === 'Retired';
    var body = '<div class="fo-qr-head"><span class="sa-avatar fo-qr-av ' + cat[1] + '">' + ic(cat[0], 30) + '</span><div><strong>' + esc(item.asset || item.tag) + '</strong><span>' + esc(item.tag) + ' · ' + esc(item.category || 'Other') + '</span></div></div>' +
      '<div class="fo-qr-facts"><div><span>Status</span>' + saChip(item.status || 'Unknown', saTone(item.status)) + '</div><div><span>Who has it</span><strong>' + (out ? esc(item.employee || 'Someone') + (withMe ? ' (you)' : '') : 'Nobody') + '</strong></div>' +
      (item.condition ? '<div><span>Condition</span><strong>' + esc(item.condition) + '</strong></div>' : '') + '</div>';
    var actions = '<div class="fo-qr-actions">' +
      '<button type="button" class="fo-qr-btn is-out" onclick="foQrCheckOut()"' + (withMe || retired ? ' disabled' : '') + '>' + ic('user-plus', 26) + '<span><strong>Check out to me</strong><small>' + (withMe ? 'You already have it' : out ? 'Currently with ' + esc(item.employee) : 'Take it now') + '</small></span></button>' +
      (out ? '<button type="button" class="fo-qr-btn is-in" onclick="foQrCheckIn()">' + ic('check-circle', 26) + '<span><strong>Check in</strong><small>Return it' + (withMe ? '' : ' for ' + esc(item.employee)) + '</small></span></button>' : '') +
      '<button type="button" class="fo-qr-btn is-dmg" onclick="foQrShowDamage()" aria-expanded="' + (!!showDamage) + '">' + ic('camera', 26) + '<span><strong>Report damage</strong><small>Photo and a note</small></span></button></div>';
    var dmg = showDamage ? '<div class="fo-qr-damage" id="fo-qr-damage"><div class="field-row"><label class="field-label" for="fo-dmg-photo">Photo</label><input class="field-input" type="file" id="fo-dmg-photo" accept="image/*" capture="environment"></div>' +
      '<div class="field-row"><label class="field-label" for="fo-dmg-notes">What’s wrong? <span class="sa-req">*</span></label><textarea class="field-input" id="fo-dmg-notes" rows="3" placeholder="Cracked wand, leaking hose…"></textarea></div>' +
      '<button type="button" class="btn-primary fo-dmg-submit" onclick="foQrReportDamage()">Send damage report</button><div id="fo-dmg-progress" class="sa-help"></div></div>' : '';
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="fo-qr-title">' + head + '<div class="sa-dialog-body">' + body + actions + dmg + '</div></div>';
  }
  window.foQrShowDamage = function(){ renderSheet(true); setTimeout(function(){ var n = document.getElementById('fo-dmg-notes'); if(n) n.focus(); }, 40); };
  function qrEvent(type, item, extra){
    var u = me();
    var e = Object.assign({ id: HubDB.newId(), type: type, tag: item.tag, asset: item.asset || '', category: item.category || 'Other', employee: u.username || '',
      date: today(), lastService: item.lastService || '', nextService: item.nextService || '', serviceInterval: item.serviceInterval || '', hours: item.hours || '', ts: Date.now(), files: [] }, extra || {});
    if(u.uid) e.staff_id = u.uid;
    return e;
  }
  async function afterQr(msg){
    try{ assetLatestData = await HubDB.getMap('hub_asset_events'); }catch(e){}
    if(typeof assetRenderAll === 'function') try{ assetRenderAll(); }catch(e){}
    renderSheet(false);
    pwShowToast('✓ ' + msg, 'green');
  }
  window.foQrCheckOut = async function(){
    var item = inventory()[qrTag]; if(!item) return;
    var prev = item.status === 'Checked Out' ? item.employee : '';
    try{ await assetSaveEntry(qrEvent('Check Out', item, { status: 'Checked Out', condition: item.condition || 'Good', notes: 'Scanned QR' + (prev ? ' · taken over from ' + prev : '') })); }
    catch(e){ alert('Couldn’t check it out: ' + e.message); return; }
    await afterQr((item.asset || item.tag) + ' checked out to you');
  };
  window.foQrCheckIn = async function(){
    var item = inventory()[qrTag]; if(!item) return;
    var broken = item.status === 'Needs Repair';
    try{ await assetSaveEntry(qrEvent('Check In', item, { status: broken ? 'Needs Repair' : 'Available', condition: broken ? (item.condition || 'Damaged') : (item.condition && !/repair|damaged|missing/i.test(item.condition) ? item.condition : 'Good'), employee: item.employee || me().username, notes: 'Scanned QR' + (norm(item.employee) !== norm(me().username) ? ' · checked in by ' + me().username : '') })); }
    catch(e){ alert('Couldn’t check it in: ' + e.message); return; }
    await afterQr((item.asset || item.tag) + ' checked in');
  };
  window.foQrReportDamage = async function(){
    var item = inventory()[qrTag]; if(!item) return;
    var notes = ((document.getElementById('fo-dmg-notes') || {}).value || '').trim();
    if(!notes){ alert('Say what’s wrong so it can be fixed.'); return; }
    var id = HubDB.newId(), files = [];
    try{ files = await assetUploadFiles('fo-dmg-photo', id, item.tag, 'fo-dmg-progress'); }
    catch(e){ alert('Couldn’t upload the photo: ' + e.message); return; }
    try{ await assetSaveEntry(qrEvent('Maintenance', item, { id: id, status: 'Needs Repair', condition: 'Damaged', notes: 'Damage reported: ' + notes, files: files, employee: item.employee || me().username, damageReport: true })); }
    catch(e){ alert('Couldn’t save the report: ' + e.message); return; }
    await afterQr('Damage reported for ' + (item.asset || item.tag));
  };

  remember();
  window.addEventListener('hashchange', function(){ if(remember()) handleQr(); });
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(handleQr, 400); setTimeout(function(){ window.foRenderMyDayCard(); }, 600); };
  // Already signed in when the page opened (or the sign-in hook ran earlier): keep checking until handled.
  var tries = 0, poll = setInterval(function(){ if(!pendingTag() || ++tries > 600){ if(!pendingTag()) clearInterval(poll); return; } handleQr(); }, 700);
  // Signed in before this file loaded: show the My Day card now so it doesn't push the dashboard down later.
  if(window.authUser && document.body.classList.contains('hub-authenticated')) try{ window.foRenderMyDayCard(); }catch(e){}
})();
