// Hero HQ field operations: "Start my day / End my day" and scanning an asset's QR sticker.
//
// Start my day is one stepper: pick the truck once, run the pre-trip checklist (the same checks and must-pass rules
// as Truck Inspection, see TRUCK_CHECKS in app.js; each check is Pass or Issue, an issue can carry a photo and a
// note), enter the engine-hour reading once (saved as the inspection's odometer / hours and as the PW Hours "Start"
// entry), optionally check out gear, then one submit. End my day mirrors it: truck (today's by default), the end
// reading, check gear back in, notes, submit. The person always comes from the login; managers and admins may file
// for someone else. The truck step of Start my day also takes an optional truck mileage (the odometer, not the engine
// hours), saved as the inspection's `mileage` for the maintenance schedule (js/truck-maint.js). Truck details, status and "your usual truck" come from js/field-data.js (HQField).
//
// QR stickers encode `#asset=TAG` (assetShowQr in app.js). Opening one, signed in or not, lands on that asset with
// big Check out / Check in / Report damage buttons.
(function(){
  'use strict';

  var esc = function(v){ return typeof assetHtml === 'function' ? assetHtml(v) : String(v == null ? '' : v); };
  var ic = function(n, s){ return window.hhIcon ? window.hhIcon(n, s || 20) : ''; };
  var norm = function(v){ return String(v || '').trim().toLowerCase(); };
  var F = function(){ return window.HQField; };
  function me(){ return window.authUser || {}; }
  function isMgr(){ return typeof assetCanManageAssignments === 'function' && assetCanManageAssignments(); }
  function canSee(id){ var u = me(); if(!u.uid && !u.username) return false; if(u.role === 'admin') return true; return (u.tiles || []).indexOf(id) >= 0; }
  function today(){ return assetToday(); }
  function num(v){ var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : NaN; }
  function fmtH(n){ return (Math.round(n * 10) / 10).toFixed(1); }
  function fmtHc(n){ return F() ? F().fmtH(n) : fmtH(n); }
  function mine(rec, person){
    person = person || FO.person || { employee: me().username, staff_id: me().uid };
    if(rec.staff_id && person.staff_id) return rec.staff_id === person.staff_id;
    return norm(rec.employee) === norm(person.employee);
  }

  // ---------- state ----------
  // ck: { label: 'pass' | 'issue' } for the truck checks, lk the same for lead checks; notesBy / photos per label.
  var FO = { mode: 'start', step: 1, truck: '', otherTruck: '', ck: {}, lk: {}, notesBy: {}, photos: {}, hours: '', miles: '', notes: '', gear: {}, cond: {}, gearCat: '', gearQuery: '', person: null, pw: [], insp: [], loaded: false, done: null };
  var STEPS = {
    start: ['Truck', 'Checklist', 'Engine hours', 'Gear', 'Submit'],
    end: ['Truck', 'Engine hours', 'Gear check', 'Submit']
  };
  // What each built-in check covers (the list itself is admin-editable, js/truck-checklist.js).
  var HINTS = { 'Tires inspected': 'Tread, sidewalls, pressure', 'Lights working': 'Head, brake, turn, hazards', 'Oil checked': 'Dipstick between the marks',
    'Fuel checked': 'Half a tank or more', 'Water tank / hoses ready': 'Tank full, no leaks', 'Surface cleaner / reels ready': 'Reels wind freely' };
  window.hqCheckHint = function(l){ return HINTS[l] || ''; };

  async function loadData(){
    var res = await Promise.all([
      HubDB.getMap('hub_pw_logs').catch(function(){ return {}; }),
      HubDB.getMap('hub_truck_inspections').catch(function(){ return {}; }),
      HubDB.getMap('hub_asset_events').catch(function(){ return null; }),
      F() ? F().loadFleet().catch(function(){ return null; }) : null,
      window.HQMaint ? HQMaint.load().catch(function(){ return null; }) : null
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
      if(v != null && isFinite(num(v))) return { value: num(v), date: p.date, type: p.type, ts: p.ts, who: p.employee };
    }
    var r = F() ? F().readings(FO.pw, FO.insp, truck)[0] : null;
    return r ? { value: r.value, date: r.date, type: r.kind, ts: r.ts, who: r.who } : null;
  }
  function trucks(){
    if(F()) return F().trucks(FO.insp).map(function(t){ return t.name; });
    var seen = {}, out = [];
    function add(t){ t = String(t || '').trim(); var k = t.toUpperCase(); if(!t || seen[k]) return; seen[k] = 1; out.push(t); }
    (window.TRUCK_DEFAULTS || ['Truck 1', 'Truck 2', 'Truck 3', 'Truck 4', 'Truck 5']).forEach(add);
    FO.insp.slice().sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }).forEach(function(x){ add(x.truck); });
    return out;
  }
  function truckState(truck){
    var st = F() ? F().state(truck, FO.pw, FO.insp) : { oos: truckOutOfService(FO.insp).filter(function(x){ return truckTag(x.truck) === truckTag(truck); })[0] || null, inUse: null };
    var t = today(), s = startToday(truck), inUse = null;
    if(s && !FO.pw.some(function(p){ return p.type === 'End' && p.date === t && p.truck === truck && (p.ts || 0) > (s.ts || 0); })) inUse = s;
    st.inUse = inUse; st.oos = st.oos || null;
    return st;
  }
  function truckTags(){ var m = {}; trucks().forEach(function(t){ m[truckTag(t)] = 1; }); return m; }
  function inventory(){ return typeof assetBuildInventory === 'function' ? assetBuildInventory() : {}; }
  // Tools that live on a truck (Tools & Equipment, "Assign to truck").
  function onTruck(truck){
    var k = String(truck || '').trim().toLowerCase(); if(!k) return [];
    return Object.values(inventory()).filter(function(i){ return i.status === 'On Truck' && String(i.truck || '').trim().toLowerCase() === k; })
      .sort(function(a, b){ return String(a.asset || a.tag).localeCompare(String(b.asset || b.tag)); });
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
  // Where a tool is kept (the newest asset event with a location; js/field-tools.js sets it).
  function location(item){ return window.hqAssetLocation ? window.hqAssetLocation(item) : ''; }

  // ---------- open / reset ----------
  function reset(mode){
    var u = me();
    FO.mode = mode === 'end' ? 'end' : 'start'; FO.step = 1; FO.truck = ''; FO.otherTruck = ''; FO.ck = {}; FO.lk = {}; FO.notesBy = {}; FO.photos = {}; FO.hours = ''; FO.miles = ''; FO.notes = '';
    FO.gear = {}; FO.cond = {}; FO.gearCat = ''; FO.gearQuery = ''; FO.done = null; FO.gearDone = []; FO.gearBusy = {};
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
  function rootEl(){ var r = document.getElementById('fo-myday-root'); if(r && F()) F().watch(r); return r; }
  async function init(mode){
    var root = rootEl(); if(!root) return;
    var token = ++initToken;
    pendingMode = null;
    if(!mode && FO.done) return; // keep a result screen in place
    reset(mode || 'start');
    root.innerHTML = '<div class="fx-card"><div class="fx-empty">Loading your day…</div></div>';
    try{ await loadData(); }catch(e){ root.innerHTML = '<div class="m-error-text">Couldn’t load today’s records. Check your connection and try again.</div>'; return; }
    if(token !== initToken) return;
    if(isMgr()) fieldStaffList().then(function(){ if(FO.step === 1 && !FO.done) render(); });
    if(!mode){ FO.mode = openShift() ? 'end' : 'start'; }
    if(FO.mode === 'end'){ var o = openShift(); if(o) FO.truck = o.truck; }
    pickUsual();
    render();
  }
  // Start my day picks the truck this person drives most (their recent PW Hours starts), else their assigned or
  // last-used truck, unless it's in the shop.
  function pickUsual(){
    if(FO.truck || FO.mode !== 'start') return;
    var u = usual(); if(!u) return;
    var hit = trucks().filter(function(t){ return norm(t) === norm(u); })[0];
    if(hit && !truckState(hit).shop) FO.truck = hit;
  }
  function usual(){
    var u = F() ? F().usualTruck(FO.pw, FO.person) : '';
    if(!u && window.hhMyTruck) u = window.hhMyTruck(FO.person && FO.person.staff_id, FO.person && FO.person.employee).truck || '';
    return u;
  }

  // ---------- checklist state ----------
  function checks(){ return TRUCK_CHECKS.filter(function(c){ return FO.ck[c.label] === 'pass'; }).map(function(c){ return c.label; }); }
  function issues(){ return TRUCK_CHECKS.filter(function(c){ return FO.ck[c.label] === 'issue'; }).map(function(c){ return c.label; }); }
  function outcome(){ return truckInspectionOutcome(checks(), FO.notes); }
  function answered(){ return TRUCK_CHECKS.filter(function(c){ return FO.ck[c.label]; }).length; }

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
  function leadDone(){ return leadChecks().filter(function(c){ return FO.lk[c] === 'pass'; }); }

  // ---------- rendering ----------
  function stepsBar(){
    var names = STEPS[FO.mode];
    return '<div class="md-steps"><div class="md-steps-h"><strong>' + esc(names[FO.step - 1]) + '</strong><span>Step ' + FO.step + ' of ' + names.length + '</span></div>' +
      '<ol class="md-seg" style="--n:' + names.length + '" aria-label="' + (FO.mode === 'start' ? 'Start my day' : 'End my day') + ' steps">' + names.map(function(s, i){
        var k = i + 1, c = k < FO.step ? 'done' : k === FO.step ? 'cur' : '';
        return '<li class="' + c + '"' + (k === FO.step ? ' aria-current="step"' : '') + '><i></i><span>' + (k < FO.step ? ic('tick', 13) : '') + esc(s) + '</span></li>';
      }).join('') + '</ol></div>';
  }
  function modeSwitch(){
    return '<div class="fx-seg fo-mode-seg" role="tablist" aria-label="Start or end">' +
      '<button type="button" role="tab" class="' + (FO.mode === 'start' ? 'on' : '') + '" aria-selected="' + (FO.mode === 'start') + '" onclick="foSetMode(\'start\')">' + ic('sunrise', 18) + '<span>Start my day</span></button>' +
      '<button type="button" role="tab" class="' + (FO.mode === 'end' ? 'on' : '') + '" aria-selected="' + (FO.mode === 'end') + '" onclick="foSetMode(\'end\')">' + ic('sunset', 18) + '<span>End my day</span></button></div>';
  }
  function nowLine(){ var d = new Date(); return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + (F() ? F().clock(Date.now()) : ''); }
  function render(){
    var root = rootEl(); if(!root) return;
    if(FO.done){ root.innerHTML = FO.done; return; }
    var names = STEPS[FO.mode], last = names.length, body = FO.mode === 'start' ? startPane() : endPane();
    var grounded = FO.mode === 'start' && outcome().grounded;
    var next = FO.step < last ? '<button type="button" class="fx-btn primary lg" id="fo-next" onclick="foStep(1)">Next: ' + esc(names[FO.step]) + ic('chevron-right', 18) + '</button>'
      : '<button type="button" class="fx-btn primary lg fo-submit' + (grounded ? ' danger' : '') + '" id="fo-submit" onclick="' + (FO.mode === 'start' ? 'foStartSubmit()' : 'foEndSubmit()') + '">' + (FO.mode === 'start' ? (grounded ? 'Submit inspection' : 'Start my day') : 'End my day') + ic('check', 18) + '</button>';
    root.innerHTML = '<div class="md-grid"><section class="md-wiz fx-card" data-mode="' + FO.mode + '">' +
      '<div class="md-head">' + modeSwitch() + '<span class="md-date">' + esc(nowLine()) + '</span></div>' + stepsBar() +
      '<div class="md-pane fo-pane">' + body + '</div>' +
      '<footer class="md-foot"><button type="button" class="fx-btn ghost" onclick="foStep(-1)"' + (FO.step === 1 ? ' disabled' : '') + ' aria-label="Back">' + ic('chevron-left', 18) + '<span class="lbl">Back</span></button>' +
      '<span class="md-foot-sum" id="fo-foot-sum">' + footSum() + '</span>' + next + '</footer></section>' + receipt() + '</div>';
  }
  function plateOf(t){ var d = F() ? F().detail(t) : {}; return d.plate || ''; }
  function footSum(){
    var t = chosenTruck(), n = TRUCK_CHECKS.length, lr = t ? lastReading(t) : null, sel = selectedGear().length;
    if(FO.mode === 'end'){
      if(FO.step === 1) return t ? '<b>' + esc(t) + '</b>' + (startToday(t) ? ' · started at ' + fmtHc(num(startToday(t).start)) + ' h' : '') : 'Pick the truck you used';
      if(FO.step === 2) return isFinite(num(FO.hours)) ? 'Reading <b>' + fmtHc(num(FO.hours)) + ' h</b>' : 'Read the hour meter';
      if(FO.step === 3){ var b = myGear().length; return b ? '<b>' + b + ' tool' + (b === 1 ? '' : 's') + '</b> still checked out' : 'All your gear is returned'; }
      return esc(t) + ' · ' + fmtHc(num(FO.hours)) + ' h';
    }
    if(FO.step === 1) return t ? '<b>' + esc(t) + '</b>' + (lr ? ' · ' + fmtHc(lr.value) + ' h last reading' : '') : 'Pick a truck';
    if(FO.step === 2){ var iss = issues().length; return '<b>' + answered() + ' of ' + n + '</b> checked' + (iss ? ' · ' + iss + ' issue' + (iss === 1 ? '' : 's') : ''); }
    if(FO.step === 3) return isFinite(num(FO.hours)) ? 'Reading <b>' + fmtHc(num(FO.hours)) + ' h</b>' : (lr ? 'Last reading ' + fmtHc(lr.value) + ' h' : 'Read the hour meter');
    if(FO.step === 4) return '<b>' + sel + ' item' + (sel === 1 ? '' : 's') + '</b> to check out';
    return esc(t) + ' · ' + fmtHc(num(FO.hours)) + ' h · ' + sel + ' item' + (sel === 1 ? '' : 's');
  }
  function receipt(){
    var t = chosenTruck(), lr = t ? lastReading(t) : null, n = TRUCK_CHECKS.length, o = outcome(), iss = issues().length;
    var hours = isFinite(num(FO.hours)) && FO.hours !== '' ? fmtHc(num(FO.hours)) + ' h' : null, items;
    if(FO.mode === 'start'){
      var lead = isLead() ? leadChecks().length : 0, sel = selectedGear().length, ot = t ? onTruck(t).length : 0;
      items = [
        ['Truck', t ? esc(t) + (plateOf(t) ? ' · ' + esc(plateOf(t)) : '') : 'Pick a truck', ''],
        ['Pre-trip checklist', FO.step > 2 || answered() ? answered() + ' of ' + n + (iss ? ' · ' + iss + ' issue' + (iss === 1 ? '' : 's') : ' passed') : n + ' checks' + (lead ? ' + ' + lead + ' lead checks' : ''), o.grounded && answered() ? 'bad' : iss ? 'warn' : ''],
        ['Engine hours', hours || (lr ? 'Last: ' + fmtHc(lr.value) + ' h' : 'Read the hour meter'), ''],
        ['Gear', sel ? sel + ' item' + (sel === 1 ? '' : 's') + ' to check out' : (ot ? ot + ' on the truck, extras optional' : 'Extras optional'), '']
      ];
    }else{
      var s = t ? startToday(t) : null, still = myGear().length;
      items = [
        ['Truck', t ? esc(t) + (plateOf(t) ? ' · ' + esc(plateOf(t)) : '') : 'Pick a truck', ''],
        ['Engine hours', hours ? hours + (s ? ' · used ' + fmtHc(num(FO.hours) - num(s.start)) + ' h' : '') : (s ? 'Started at ' + fmtHc(num(s.start)) + ' h' : 'Read the hour meter'), ''],
        ['Gear check', still ? still + ' tool' + (still === 1 ? '' : 's') + ' still with you' : (FO.gearDone.length ? 'All returned' : 'Nothing checked out'), still && FO.step > 3 ? 'warn' : '']
      ];
    }
    return '<aside class="md-rc fx-card" aria-label="Summary"><h3>' + (FO.mode === 'start' ? 'Today’s start' : 'Today’s end') + '</h3><p>' + esc(new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })) + ' · ' + esc(FO.person.employee || '') + '</p><ol>' + items.map(function(x, i){
      var k = i + 1, c = k < FO.step ? 'done' : k === FO.step ? 'cur' : 'todo';
      if(x[2] && k < FO.step) c = x[2];
      return '<li class="' + c + '"><span class="st">' + (c === 'done' ? ic('tick', 13) : c === 'warn' || c === 'bad' ? '!' : k) + '</span><div><strong>' + x[0] + '</strong><span>' + x[1] + '</span></div></li>';
    }).join('') + '</ol><div class="md-rc-note">' + ic('info', 18) + '<span>' + (FO.mode === 'start' ? 'Submitting saves the inspection, logs your PW Hours start and checks out your gear in one go.' : 'Submitting logs your PW Hours end. Gear you return or leave on the truck is saved as you tap.') + '</span></div></aside>';
  }
  function personBox(){
    var u = me(), p = FO.person, you = !p.staff_id || p.staff_id === u.uid;
    var change = '';
    if(isMgr()){
      var rows = fieldStaffCache || [];
      var opts = [{ v: u.uid || '', n: (u.username || 'Me') + ' (me)' }].concat(rows.filter(function(s){ return s.user_id !== u.uid; }).map(function(s){ return { v: s.user_id, n: s.display_name }; }));
      change = '<label class="md-who-change">Change ' + ic('chevron-down', 14) + '<select id="fo-person" aria-label="Who is this for?" onchange="foSetPerson(this.value)">' +
        opts.map(function(o){ return '<option value="' + esc(o.v) + '"' + (o.v === (p.staff_id || '') ? ' selected' : '') + '>' + esc(o.n) + '</option>'; }).join('') + '</select></label>';
    }
    return '<div class="md-who"><span class="fx-av">' + esc(F() ? F().initials(p.employee) : '') + '</span><div><small>Who is this for?</small><strong>' + esc(p.employee || '—') + (you ? ' <span class="fx-muted">(you)</span>' : '') + '</strong></div>' + change + '</div>';
  }
  function truckRow(t, usualName){
    var st = truckState(t), d = st.detail || { kind: 'pickup' }, on = FO.truck === t, off = !!st.shop, f = F();
    var lr = f.lastResult(st.last), lastBy = st.last ? (mine(st.last) ? 'You' : f.first(st.last.employee)) : '';
    var today;
    if(st.oos) today = '<b><span class="fx-dot bad"></span>In the shop</b><em>Since ' + esc(f.when(st.oos.date)) + '</em>';
    else if(st.inactive) today = '<b><span class="fx-dot bad"></span>In the shop</b><em>Marked by a manager</em>';
    else if(st.inUse && mine(st.inUse)) today = '<b><span class="fx-dot ok"></span>On the road</b><em>With you since ' + esc(f.clock(st.inUse.ts)) + '</em>';
    else if(st.inUse) today = '<b><span class="fx-dot warn"></span>On the road</b><em>With ' + esc(st.inUse.employee || 'someone') + '</em>';
    else today = '<b><span class="fx-dot idle"></span>In the yard</b><em>Available</em>';
    var tag = '';
    if(st.oos) tag = '<span class="fx-pill bad"><span class="d"></span>Out of service' + ((st.oos.groundingFailed || [])[0] ? ' · ' + esc(String(st.oos.groundingFailed[0]).toLowerCase().replace(/ inspected$| working$/, '')) + ' failed' : '') + '</span>';
    else if(st.inactive) tag = '<span class="fx-pill bad"><span class="d"></span>In the shop</span>';
    else if(st.inUse && !mine(st.inUse)) tag = '<span class="fx-pill warn"><span class="d"></span>Out with ' + esc(st.inUse.employee || 'someone') + '</span>';
    else if(usualName && norm(usualName) === norm(t)) tag = '<span class="fx-pill pri">' + ic('history', 13) + 'Your usual truck</span>';
    var sub = f.subtitle(d);
    return '<button type="button" class="tk-row' + (on ? ' on' : '') + (off ? ' off' : '') + '" role="radio" aria-checked="' + on + '"' + (off ? ' aria-disabled="true"' : '') + ' data-truck="' + esc(t) + '" onclick="foPickTruck(this.getAttribute(\'data-truck\'))">' +
      '<span class="tk-art">' + f.truckArt(t, d.kind, 84) + '</span>' +
      '<span class="tk-id"><strong>' + esc(t) + '</strong>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + tag + '</span>' +
      '<span class="tk-sts"><span class="tk-st"><small>Engine hours</small><b>' + (st.hours ? esc(fmtHc(st.hours.value)) + ' h' : '—') + '</b><em>' + (st.hours ? esc(f.when(st.hours.date, st.hours.ts, true)) : 'No reading yet') + '</em></span>' +
      '<span class="tk-st"><small>Last inspection</small><b><span class="fx-dot ' + lr.dot + '"></span>' + (st.last ? esc(f.when(st.last.date, st.last.date === assetToday() ? st.last.ts : 0)) : 'None') + '</b><em>' + esc(lr.text) + (lastBy ? ' · ' + esc(lastBy) : '') + '</em></span>' +
      '<span class="tk-st"><small>Today</small>' + today + '</span></span>' +
      '<span class="tk-radio">' + (on ? ic('tick', 14) : '') + '</span></button>';
  }
  // Optional truck mileage (odometer). Never blocks a step or the submit; a value that isn't a number is left off.
  function milesField(){
    var t = chosenTruck(), M = window.HQMaint, lm = t && M ? M.current(t, FO.insp) : null;
    return '<div class="fx-field tk-miles"><label for="fo-miles">Truck mileage <span class="fx-muted">· optional' + (lm ? ', last ' + esc(M.miles(lm.miles)) + ' mi' : '') + '</span></label>' +
      '<span class="fx-suffix"><input class="fx-input" id="fo-miles" inputmode="numeric" autocomplete="off" placeholder="' + (lm ? esc(M.miles(lm.miles)) : 'Odometer reading') + '" value="' + esc(FO.miles) + '" oninput="foSetMiles(this.value)"><span>mi</span></span>' +
      '<small class="fx-muted">From the dashboard odometer. It keeps oil changes and tire rotations on schedule.</small></div>';
  }
  function milesValue(){ return window.HQMaint ? HQMaint.parseMileage(FO.miles) : null; }
  function truckList(){
    var list = trucks(), u = FO.mode === 'start' ? usual() : '';
    var other = FO.truck === '__other';
    return '<div class="tk-list" role="radiogroup" aria-label="Truck">' + list.map(function(t){ return truckRow(t, u); }).join('') +
      '<button type="button" class="tk-other' + (other ? ' on' : '') + '" role="radio" aria-checked="' + other + '" onclick="foPickTruck(\'__other\')"><span class="tk-plus">' + ic('plus', 22) + '</span><span><strong>Other vehicle</strong><small>Maverick, a rental, a personal truck…</small></span></button></div>' +
      (other ? '<div class="fx-field tk-other-name"><label for="fo-other-truck">Vehicle name</label><input class="fx-input" id="fo-other-truck" maxlength="40" value="' + esc(FO.otherTruck) + '" placeholder="e.g. Maverick" oninput="foSetOther(this.value)"></div>' : '');
  }
  // One Pass / Issue row; kind 'ck' (truck check) or 'lk' (lead check). An issue opens a photo + note.
  function ckRow(kind, label, i, must){
    var s = (kind === 'ck' ? FO.ck : FO.lk)[label] || '', id = kind + i, photos = FO.photos[kind + ':' + label] || [];
    var hint = kind === 'ck' ? HINTS[label] || '' : '';
    var ph = photos.length ? '<label class="ck-photo has" title="Add another photo"><img src="' + esc(photoUrl(photos[0])) + '" alt="Photo of ' + esc(label) + '"><em>' + ic('camera', 10) + ' ' + photos.length + '</em>'
      : '<label class="ck-photo"><span>' + ic('camera', 20) + 'Photo</span>';
    ph += '<input type="file" accept="image/*" capture="environment" aria-label="Add a photo of ' + esc(label) + '" onchange="foPhoto(\'' + kind + '\',' + i + ',this)"></label>';
    return '<div class="ck-item' + (must ? ' is-must' : '') + '"><div class="ck-row"><div class="ck-lbl"><strong>' + esc(label) + '</strong>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '</div>' +
      '<div class="ck-tog" role="radiogroup" aria-label="' + esc(label) + '"><button type="button" role="radio" aria-checked="' + (s === 'pass') + '" class="pass' + (s === 'pass' ? ' on' : '') + '" onclick="foCheck(\'' + kind + '\',' + i + ',\'pass\')">' + ic('tick', 16) + '<span class="t">Pass</span></button>' +
      '<button type="button" role="radio" aria-checked="' + (s === 'issue') + '" class="issue' + (s === 'issue' ? ' on' : '') + '" onclick="foCheck(\'' + kind + '\',' + i + ',\'issue\')">' + ic('alert-triangle', 16) + '<span class="t">' + (must ? 'Fail' : 'Issue') + '</span></button></div></div>' +
      (s === 'issue' ? '<div class="ck-issue">' + ph + '<textarea class="fx-input" id="fo-note-' + id + '" rows="2" aria-label="What’s wrong with ' + esc(label) + '?" placeholder="What’s wrong?" oninput="foIssueNote(\'' + kind + '\',' + i + ',this.value)">' + esc(FO.notesBy[kind + ':' + label] || '') + '</textarea></div>' : '') + '</div>';
  }
  var urls = new WeakMap();
  function photoUrl(file){ if(!file) return ''; var u = urls.get(file); if(!u){ try{ u = URL.createObjectURL(file); urls.set(file, u); }catch(e){ u = ''; } } return u; }
  function checklistBanner(){
    var o = outcome(), iss = issues().length, left = TRUCK_CHECKS.length - answered(), t = esc(chosenTruck());
    if(o.grounded) return '<div class="fx-banner bad" id="fo-check-outcome">' + ic('alert-triangle', 20) + '<div><strong>' + t + ' will go out of service</strong><span>' + (o.groundingFailed.length ? 'Must pass: ' + esc(o.groundingFailed.join(', ')) + (left ? ' (' + left + ' not checked yet)' : '') + '. ' : '') + 'Submitting flags it for a manager; you’ll need another truck.</span></div></div>';
    if(iss || left) return '<div class="fx-banner warn" id="fo-check-outcome">' + ic('info', 20) + '<div><strong>' + t + ' stays in service</strong><span>' + (iss ? 'The issue' + (iss === 1 ? '' : 's') + ' and any photos go to a manager with your inspection.' : '') + (left ? ' ' + left + ' not checked yet; anything left unchecked is flagged for review.' : '') + '</span></div></div>';
    return '<div class="fx-banner ok" id="fo-check-outcome">' + ic('check', 20) + '<div><strong>' + t + ' is good to go</strong><span>Everything passed.</span></div></div>';
  }
  function checklistPane(){
    var t = chosenTruck(), n = TRUCK_CHECKS.length, pass = checks().length, iss = issues().length;
    var must = [], rig = [];
    TRUCK_CHECKS.forEach(function(c, i){ (c.grounding ? must : rig).push(ckRow('ck', c.label, i, c.grounding)); });
    var grounded = outcome().grounded && TRUCK_CHECKS.some(function(c){ return c.grounding && FO.ck[c.label] === 'issue'; });
    return '<div class="ck-top"><h2 class="fx-h2">Pre-trip checklist · ' + esc(t) + '</h2><button type="button" class="fx-btn sm" onclick="foRestPassed()">' + ic('check', 16) + 'Mark the rest passed</button></div>' +
      '<div class="ck-prog"><span class="bar"><i style="width:' + (pass / n * 100) + '%"></i><i class="' + (grounded ? 'b' : 'w') + '" style="width:' + (iss / n * 100) + '%"></i></span>' + answered() + ' of ' + n + (iss ? ' · ' + iss + ' issue' + (iss === 1 ? '' : 's') : '') + '</div>' +
      (must.length ? '<div class="ck-group-h"><h4>Must pass</h4><span>A fail takes ' + esc(t) + ' out of service</span></div><div class="ck-list">' + must.join('') + '</div>' : '') +
      (rig.length ? '<div class="ck-group-h"><h4>Truck &amp; rig</h4><span>An issue goes to a manager; you can still roll</span></div><div class="ck-list">' + rig.join('') + '</div>' : '') +
      (isLead() ? '<div class="ck-group-h md-lead"><h4>Lead checks</h4><span>Your morning checks as lead' + (new Date().getDay() === 1 ? ', plus the Monday truck cleaning' : '') + '</span></div><div class="ck-list">' + leadChecks().map(function(c, i){ return ckRow('lk', c, i, false); }).join('') + '</div>' : '') +
      '<div style="margin-top:18px">' + checklistBanner() + '</div>';
  }
  function meterHtml(id, last){
    var v = String(FO.hours || ''), ph = !v && last ? fmtH(last.value) : '', s = v || ph || '0.0';
    var parts = s.split('.'), ints = parts[0].replace(/\D/g, '').split(''), dec = parts.length > 1 ? parts[1].replace(/\D/g, '').slice(0, 1) : '';
    var cls = v ? '' : ' ph', cells = ints.map(function(d, i){ return '<span class="' + cls.trim() + (v && i === ints.length - 1 && parts.length < 2 ? ' cur' : '') + '">' + d + '</span>'; }).join('');
    cells += '<i>.</i><span class="dec' + cls + (v && parts.length > 1 ? ' cur' : '') + '">' + (dec || (v ? '&nbsp;' : '0')) + '</span><u>h</u>';
    return '<div class="eh-meter" id="' + id + '-meter" aria-hidden="true">' + cells + '<input id="' + id + '" type="text" inputmode="decimal" autocomplete="off" aria-label="' + (FO.mode === 'start' ? 'Starting' : 'Ending') + ' engine hours" value="' + esc(v) + '" oninput="foSetHours(this.value)" onfocus="this.parentNode.classList.add(\'focus\')" onblur="this.parentNode.classList.remove(\'focus\')"></div>';
  }
  function hoursCheck(){
    var t = chosenTruck(), n = num(FO.hours), f = F();
    if(FO.hours === '' || !isFinite(n)) return '<span>Tap the boxes and type the reading.</span>';
    if(FO.mode === 'end'){
      var s = startToday(t); if(!s) return '<span class="fx-pill">No start reading today</span><span>Hours used can’t be worked out.</span>';
      var used = n - num(s.start);
      return used < 0 ? '<span class="fx-pill bad">' + ic('alert-triangle', 13) + 'Lower than this morning (' + fmtHc(num(s.start)) + ' h)</span><span>Check the meter.</span>'
        : '<span class="fx-pill ok">' + ic('tick', 13) + 'Used today: ' + fmtHc(used) + ' h</span><span>Started at ' + fmtHc(num(s.start)) + ' h.</span>';
    }
    var lr = lastReading(t); if(!lr) return '<span class="fx-pill">First reading for ' + esc(t) + '</span>';
    var d = n - lr.value;
    if(d < 0) return '<span class="fx-pill bad">' + ic('alert-triangle', 13) + (fmtHc(-d)) + ' h lower than the last reading</span><span>Check the meter.</span>';
    if(d > 24) return '<span class="fx-pill warn">' + ic('alert-triangle', 13) + '+' + fmtHc(d) + ' h since the last reading</span><span>That’s a big jump. Double-check the meter.</span>';
    return '<span class="fx-pill ok">' + ic('tick', 13) + '+' + fmtHc(d) + ' h since the last reading</span><span>Looks right.</span>';
  }
  function hoursPane(){
    var t = chosenTruck(), f = F(), lr = lastReading(t), rd = f ? f.readings(FO.pw, FO.insp, t).slice(0, 3) : [];
    return '<h2 class="fx-h2">Engine hours · ' + esc(t) + '</h2><p class="fx-help">' + (FO.mode === 'start' ? 'Read the hour meter on the dash before your first job. This one number goes on the inspection and the PW Hours log.' : 'Read the hour meter now. It goes on the PW Hours log as your end reading.') + '</p>' +
      '<div class="eh"><div class="eh-box"><label for="fo-hours">' + ic('gauge', 18) + (FO.mode === 'start' ? 'Starting' : 'Ending') + ' engine hours</label>' + meterHtml('fo-hours', lr) +
      '<div class="eh-ok" id="fo-used">' + hoursCheck() + '</div></div>' +
      '<div class="eh-ref"><h4>' + ic('history', 16) + 'Recent readings · ' + esc(t) + '</h4>' + (rd.length ? rd.map(function(r){
        return '<div><span>' + esc(f.when(r.date)) + ' · ' + esc(r.kind) + '</span><b>' + esc(fmtHc(r.value)) + ' h</b><small>' + esc(r.who || '—') + (r.ts ? ', ' + esc(f.clock(r.ts)) : '') + '</small></div>';
      }).join('') : '<p>No readings for this truck yet.</p>') + '</div></div>';
  }
  var GROUPS = { washer: 'Pressure washers', ladder: 'Ladders', pole: 'Poles', generator: 'Generators', hose: 'Hoses', squeegee: 'Squeegees', gutter: 'Gutter', harness: 'Safety', tool: 'Other', document: 'Other', pickup: 'Other' };
  function groupOf(i){ var g = F() ? F().itemIcon(i) : 'tool'; return GROUPS[g] ? (GROUPS[g] === 'Other' ? 'tool' : g) : 'tool'; }
  function selectedGear(){ return Object.keys(FO.gear).filter(function(k){ return FO.gear[k]; }); }
  function gearPane(){
    var t = chosenTruck(), f = F(), gear = availableGear(), q = norm(FO.gearQuery), on = onTruck(t);
    var counts = {}; gear.forEach(function(i){ var g = groupOf(i); counts[g] = (counts[g] || 0) + 1; });
    var shown = gear.filter(function(i){ return (!FO.gearCat || groupOf(i) === FO.gearCat) && (!q || norm([i.tag, i.asset, i.category].join(' ')).indexOf(q) >= 0); });
    return '<h2 class="fx-h2">Gear for today</h2><p class="fx-help">' + (on.length ? 'What lives on ' + esc(t) + ' is already counted. ' : '') + 'Tap anything else you’re taking; it’s checked out to you when you submit.</p>' +
      (on.length ? '<div class="gr-on"><div><h4>Already on ' + esc(t) + '</h4><p>Stays with the truck, no check-out</p></div><ul>' + on.map(function(i){ return '<li>' + ic(f.itemIcon(i), 18) + esc(i.asset || i.tag) + ' <em>' + esc(i.tag) + '</em></li>'; }).join('') + '</ul></div>' : '') +
      '<div class="gr-bar"><div class="fx-search">' + ic('search', 18) + '<input class="fx-input" id="fo-gear-q" type="search" placeholder="Search gear or type a tag" aria-label="Search gear" value="' + esc(FO.gearQuery) + '" oninput="foGearSearch(this.value)"></div></div>' +
      (gear.length ? '<div class="gr-chips" role="group" aria-label="Filter gear"><button type="button" class="fx-chip' + (!FO.gearCat ? ' on' : '') + '" aria-pressed="' + !FO.gearCat + '" onclick="foGearCat(\'\')">All <b>' + gear.length + '</b></button>' +
        Object.keys(GROUPS).filter(function(g){ return counts[g]; }).map(function(g){ return '<button type="button" class="fx-chip' + (FO.gearCat === g ? ' on' : '') + '" aria-pressed="' + (FO.gearCat === g) + '" onclick="foGearCat(\'' + g + '\')">' + ic(g === 'tool' ? 'tool' : g, 16) + esc(GROUPS[g]) + ' <b>' + counts[g] + '</b></button>'; }).join('') + '</div>' : '') +
      (gear.length ? '<div class="gr-list">' + shown.map(function(i){
        var sel = !!FO.gear[i.tag], loc = location(i);
        return '<label class="gr-row' + (sel ? ' on' : '') + '"><input type="checkbox" class="fo-gear-cb" value="' + esc(i.tag) + '"' + (sel ? ' checked' : '') + ' onchange="foToggleGear(this.value,this.checked)"><span class="gr-cb" aria-hidden="true">' + (sel ? ic('tick', 13) : '') + '</span><span class="gr-ic">' + ic(f.itemIcon(i), 22) + '</span><span><strong>' + esc(i.asset || i.tag) + '</strong><small>' + esc(i.tag) + ' · ' + esc(i.condition || 'Good') + '</small></span><span class="r">' + esc(loc) + '</span></label>';
      }).join('') + (shown.length ? '' : '<div class="fx-empty">No gear matches.</div>') + '</div>' : '<div class="gr-list"><div class="fx-empty"><strong>No gear is available right now</strong>Everything is checked out or in repair.</div></div>');
  }
  function startPane(){
    var t = chosenTruck();
    if(FO.step === 1) return '<h2 class="fx-h2">Which truck are you taking?</h2><p class="fx-help">Your usual truck is picked for you. A truck with a failed must-pass check stays in the shop until a manager clears it.</p>' + personBox() + truckList() + milesField();
    if(FO.step === 2) return checklistPane();
    if(FO.step === 3) return hoursPane();
    if(FO.step === 4) return gearPane();
    var o = outcome(), sel = selectedGear(), inv = inventory(), iss = issues().length, d = F() ? F().detail(t) : {};
    var row = function(k, v, step){ return '<div><span>' + k + '</span><b>' + v + '</b><button type="button" class="fx-link" onclick="foGoStep(' + step + ')">Edit</button></div>'; };
    return '<h2 class="fx-h2">' + (o.grounded ? 'Submit the inspection' : 'Ready to roll') + '</h2><p class="fx-help">' + (o.grounded ? 'This saves the inspection and flags ' + esc(t) + ' for a manager. Your hours and gear are not logged on a truck that’s out of service; start again with another truck.' : 'One submit saves the inspection, logs your start on PW Hours and checks out your gear.') + '</p>' +
      '<div class="rv">' + row('Truck', esc(t) + (d.plate ? ' · ' + esc(d.plate) : ''), 1) + row('Who', esc(FO.person.employee), 1) +
      row('Pre-trip checklist', answered() + ' of ' + TRUCK_CHECKS.length + (iss ? ' · ' + iss + ' issue' + (iss === 1 ? '' : 's') + ' noted' : ' passed') + (isLead() ? ' · lead ' + leadDone().length + '/' + leadChecks().length : ''), 2) +
      row('Starting engine hours', esc(fmtHc(num(FO.hours))) + ' h', 3) +
      (milesValue() ? row('Truck mileage', esc(HQMaint.miles(milesValue())) + ' mi', 1) : '') +
      row('Gear checked out', sel.length ? sel.map(function(tg){ return esc(tg) + ' ' + esc(String((inv[tg] && inv[tg].asset) || '').split(/[ ,]/).slice(-1)[0]); }).join(' · ') : 'None', 4) + '</div>' +
      '<div style="margin-top:16px">' + checklistBanner() + '</div>' +
      '<div class="fx-field" style="margin-top:18px"><label for="fo-notes">Anything to report? <span class="fx-muted">Optional</span></label><textarea class="fx-input" id="fo-notes" rows="2" placeholder="Damage, low supplies, anything off" oninput="foSetNotes(this.value)">' + esc(FO.notes) + '</textarea></div>';
  }
  function endPane(){
    var t = chosenTruck();
    if(FO.step === 1){
      var o = openShift();
      return '<h2 class="fx-h2">Which truck are you bringing back?</h2><p class="fx-help">' + (o ? 'You started on <strong>' + esc(o.truck) + '</strong> at ' + fmtHc(num(o.start)) + ' h today.' : 'No start-of-day reading for you today. Pick the truck you used.') + '</p>' + personBox() + truckList();
    }
    if(FO.step === 2) return hoursPane();
    if(FO.step === 3) return '<h2 class="fx-h2">Gear check</h2>' + gearCheckHtml(false);
    var s2 = startToday(t), used2 = s2 ? num(FO.hours) - num(s2.start) : null;
    var row = function(k, v, step){ return '<div><span>' + k + '</span><b>' + v + '</b>' + (step ? '<button type="button" class="fx-link" onclick="foGoStep(' + step + ')">Edit</button>' : '<span></span>') + '</div>'; };
    return '<h2 class="fx-h2">Wrap up</h2><p class="fx-help">One submit logs your end reading on PW Hours.</p>' +
      '<div class="rv">' + row('Truck', esc(t), 1) + row('Who', esc(FO.person.employee), 1) + row('Ending engine hours', esc(fmtHc(num(FO.hours))) + ' h', 2) + row('Used today', used2 != null && used2 >= 0 ? fmtHc(used2) + ' h' : '—', 0) +
      '</div>' + gearCheckHtml(true) +
      '<div class="fx-field" style="margin-top:18px"><label for="fo-notes">Notes <span class="fx-muted">Optional</span></label><textarea class="fx-input" id="fo-notes" rows="2" placeholder="Anything the next shift should know?" oninput="foSetNotes(this.value)">' + esc(FO.notes) + '</textarea></div>';
  }

  // ---------- gear check (End my day) ----------
  // Every tool checked out to the person, each with one tap: Return (a Check In, with its condition) or Leave on
  // <truck> (an Assign Truck entry, as Tools & Equipment's "Assign to truck" writes). Each tap saves right away to
  // hub_asset_events; nothing here blocks ending the day. `compact` is the reminder on the Submit step.
  function gearCheckHtml(compact){
    var gear = myGear(), f = F(), t = chosenTruck(), n = gear.length, who = (FO.person.staff_id && FO.person.staff_id !== me().uid) ? FO.person.employee : '';
    if(!n){
      return '<p class="gc-ok' + (compact ? ' is-compact' : '') + '">' + ic('check-circle', 18) + '<span>All ' + (who ? esc(who) + '’s' : 'your') + ' gear is returned' + (FO.gearDone.length ? '.' : ', nothing is checked out.') + '</span></p>' + (compact ? '' : doneHtml());
    }
    var head = '<div class="gc-head"><span class="gc-n">' + n + '</span><div><strong>' + (who ? esc(who) + ' still has ' : 'You still have ') + n + ' tool' + (n === 1 ? '' : 's') + ' checked out</strong>' +
      '<span>' + (compact ? esc(gear.map(function(i){ return i.asset || i.tag; }).join(', ')) + '. You can end your day now; ' + (n === 1 ? 'it stays' : 'they stay') + ' checked out to ' + (who ? esc(who) : 'you') + '.' : 'Return each one, or leave it on ' + esc(t || 'the truck') + ' for tomorrow. You can end your day either way.') + '</span></div></div>';
    if(compact) return '<div class="gc is-compact">' + head + '<button type="button" class="fx-link" onclick="foGoStep(3)">Sort out gear</button></div>';
    return '<div class="gc">' + head + '<ul class="gc-list">' + gear.map(function(i){
      var tag = esc(i.tag).replace(/'/g, ''), busy = FO.gearBusy[i.tag], cond = FO.cond[i.tag] || 'Good';
      return '<li class="gc-row"><span class="gr-ic">' + ic(f ? f.itemIcon(i) : 'tool', 22) + '</span><span class="gc-name"><strong>' + esc(i.asset || i.tag) + '</strong><small>' + esc(i.tag) + (i.status === 'Needs Repair' ? ' · reported for repair' : '') + '</small></span>' +
        '<span class="gc-acts"><select class="fx-input gc-cond" aria-label="Condition of ' + esc(i.asset || i.tag) + '" onchange="foSetCond(\'' + tag + '\',this.value)"' + (busy ? ' disabled' : '') + '>' + ['Good', 'Needs Repair', 'Damaged', 'Missing Parts'].map(function(c){ return '<option' + (c === cond ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select>' +
        '<button type="button" class="fx-btn primary" onclick="foGearReturn(\'' + tag + '\')"' + (busy ? ' disabled' : '') + '>' + (busy === 'return' ? 'Saving…' : ic('swap', 16) + 'Return') + '</button>' +
        (t ? '<button type="button" class="fx-btn" onclick="foGearTruck(\'' + tag + '\')"' + (busy ? ' disabled' : '') + '>' + (busy === 'truck' ? 'Saving…' : ic('pickup', 16) + 'Leave on ' + esc(t)) + '</button>' : '') + '</span></li>';
    }).join('') + '</ul></div>' + doneHtml();
  }
  function doneHtml(){
    if(!FO.gearDone.length) return '';
    return '<ul class="gc-done" aria-label="Done today">' + FO.gearDone.map(function(g){ return '<li>' + ic('tick', 14) + '<span>' + (g.act === 'truck' ? esc(g.name) + ' left on ' + esc(g.truck) : esc(g.name) + ' returned' + (g.cond && g.cond !== 'Good' ? ' (' + esc(g.cond) + ')' : '')) + '</span></li>'; }).join('') + '</ul>';
  }
  async function gearAct(tag, act){
    var item = myGear().filter(function(i){ return i.tag === tag; })[0], t = chosenTruck();
    if(!item || FO.gearBusy[tag]) return;
    if(act === 'truck' && !t){ hhToast('Pick the truck first.', 'error'); return; }
    var cond = FO.cond[tag] || 'Good';
    FO.gearBusy[tag] = act; render();
    try{
      if(act === 'truck'){
        await assetSaveEntry(gearEvent('Assign Truck', item, { status: 'On Truck', truck: t, employee: '', condition: item.condition || 'Good', notes: 'Left on ' + t + ' at end of day by ' + FO.person.employee }));
      }else{
        var bad = cond !== 'Good' || item.status === 'Needs Repair';
        await assetSaveEntry(gearEvent('Check In', item, { status: bad ? 'Needs Repair' : 'Available', condition: cond === 'Good' && item.status === 'Needs Repair' ? (item.condition || 'Damaged') : cond, notes: 'End my day · ' + (t || '') }));
      }
      FO.gearDone.push({ tag: tag, name: item.asset || item.tag, act: act, truck: t, cond: cond });
      if(window.hhNotice) hhNotice(act === 'truck' ? (item.asset || tag) + ' is on ' + t + '.' : (item.asset || tag) + ' returned' + (cond !== 'Good' ? ', flagged for repair.' : '.'), 'success');
    }catch(e){ hhToast('Couldn’t save ' + tag + ': ' + ((e && e.message) || 'check your signal'), 'error'); }
    delete FO.gearBusy[tag];
    if(!FO.done) render();
  }
  window.foGearReturn = function(tag){ gearAct(tag, 'return'); };
  window.foGearTruck = function(tag){ gearAct(tag, 'truck'); };

  // ---------- actions from the markup ----------
  window.foSetMode = function(mode){ if(mode === FO.mode && !FO.done) return; var keep = FO.person; reset(mode); if(isMgr() && keep) FO.person = keep; if(FO.mode === 'end'){ var o = openShift(); if(o) FO.truck = o.truck; } pickUsual(); render(); };
  window.foSetPerson = function(uid){
    var u = me();
    if(!uid || uid === u.uid) FO.person = { employee: u.username, staff_id: u.uid };
    else { var s = (fieldStaffCache || []).filter(function(r){ return r.user_id === uid; })[0]; if(s) FO.person = { employee: s.display_name, staff_id: s.user_id }; }
    FO.gear = {}; FO.cond = {};
    if(FO.mode === 'end'){ var o = openShift(); FO.truck = o ? o.truck : FO.truck; }
    else { FO.truck = ''; pickUsual(); }
    render();
  };
  window.foPickTruck = function(t){
    if(t !== '__other' && truckState(t).shop){ hhToast(t + ' is in the shop. Pick another truck.', 'error'); return; }
    FO.truck = t; render();
    if(t === '__other') setTimeout(function(){ var el = document.getElementById('fo-other-truck'); if(el) el.focus(); }, 30);
  };
  window.foSetMiles = function(v){
    var c = window.HQMaint ? HQMaint.cleanMileage(v) : String(v || '');
    FO.miles = c; var el = document.getElementById('fo-miles'); if(el && el.value !== c) el.value = c;
  };
  window.foSetOther = function(v){ FO.otherTruck = v; var s = document.getElementById('fo-foot-sum'); if(s) s.innerHTML = footSum(); };
  window.foGoStep = function(n){ FO.step = Math.max(1, Math.min(STEPS[FO.mode].length, n)); render(); };
  window.foSetHours = function(v){
    v = String(v || '').replace(',', '.').replace(/[^\d.]/g, '');
    var p = v.split('.'); if(p.length > 2) v = p[0] + '.' + p.slice(1).join(''); p = v.split('.');
    if(p[0].length > 7) p[0] = p[0].slice(0, 7); if(p.length > 1) p[1] = p[1].slice(0, 1); v = p.join('.');
    FO.hours = v;
    var el = document.getElementById('fo-hours');
    if(el && el.value !== v) el.value = v;
    var m = document.getElementById('fo-hours-meter');
    if(m){ var tmp = document.createElement('div'); tmp.innerHTML = meterHtml('x', lastReading(chosenTruck())); var nm = tmp.firstChild; Array.from(m.children).forEach(function(c){ if(c.tagName !== 'INPUT') c.remove(); }); Array.from(nm.children).forEach(function(c){ if(c.tagName !== 'INPUT') m.insertBefore(c, el); }); }
    var u = document.getElementById('fo-used'); if(u) u.innerHTML = hoursCheck();
    var s = document.getElementById('fo-foot-sum'); if(s) s.innerHTML = footSum();
  };
  window.foSetNotes = function(v){
    FO.notes = v;
    var oc = document.getElementById('fo-check-outcome'); if(oc && FO.mode === 'start'){ var tmp = document.createElement('div'); tmp.innerHTML = checklistBanner(); oc.replaceWith(tmp.firstChild); }
    var b = document.getElementById('fo-submit'); if(b && FO.mode === 'start'){ var g = outcome().grounded; b.classList.toggle('danger', g); b.innerHTML = (g ? 'Submit inspection' : 'Start my day') + ic('check', 18); }
  };
  window.foCheck = function(kind, i, s){
    var label = kind === 'ck' ? (TRUCK_CHECKS[i] || {}).label : leadChecks()[i]; if(!label) return;
    var map = kind === 'ck' ? FO.ck : FO.lk;
    map[label] = s; render();
    if(s === 'issue') setTimeout(function(){ var n = document.getElementById('fo-note-' + kind + i); if(n && !n.value) n.focus(); }, 30);
  };
  window.foIssueNote = function(kind, i, v){ var label = kind === 'ck' ? (TRUCK_CHECKS[i] || {}).label : leadChecks()[i]; if(label) FO.notesBy[kind + ':' + label] = v; };
  window.foPhoto = function(kind, i, input){
    var label = kind === 'ck' ? (TRUCK_CHECKS[i] || {}).label : leadChecks()[i]; if(!label || !input.files) return;
    var k = kind + ':' + label; FO.photos[k] = (FO.photos[k] || []).concat(Array.from(input.files).filter(function(f){ return /^image\//.test(f.type || 'image/'); })).slice(0, 4);
    render();
  };
  window.foRestPassed = function(){
    var rest = TRUCK_CHECKS.filter(function(c){ return !FO.ck[c.label]; });
    var go = function(){ rest.forEach(function(c){ FO.ck[c.label] = 'pass'; }); if(isLead()) leadChecks().forEach(function(c){ if(!FO.lk[c]) FO.lk[c] = 'pass'; }); render(); };
    // Must-pass items still go through the one-by-one confirmation (truckAllGood in app.js).
    if(rest.some(function(c){ return c.grounding; }) && typeof truckAllGood === 'function') truckAllGood('.fo-none', go); else go();
  };
  window.foSyncChecks = function(){};
  window.foSyncLead = function(){};
  window.foToggleGear = function(tag, on){ FO.gear[tag] = !!on; render(); };
  window.foSetCond = function(tag, c){ FO.cond[tag] = c; };
  window.foGearCat = function(c){ FO.gearCat = c; render(); };
  window.foGearSearch = function(q){ FO.gearQuery = q; render(); var el = document.getElementById('fo-gear-q'); if(el){ el.focus(); el.setSelectionRange(q.length, q.length); } };
  window.foStep = function(delta){
    if(delta > 0 && !validate()) return;
    FO.step = Math.max(1, Math.min(STEPS[FO.mode].length, FO.step + delta));
    render();
    var root = document.getElementById('fo-myday-root'); if(root && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });
    setTimeout(function(){ var el = document.getElementById('fo-hours'); if(el && !el.value) el.focus(); }, 40);
  };
  function validate(){
    var t = chosenTruck();
    if(FO.step === 1){ if(!t){ hhToast(FO.truck === '__other' ? 'Type the vehicle’s name.' : 'Pick a truck first.', 'error'); return false; } return true; }
    if(FO.mode === 'start' && FO.step === 2){
      var noNote = TRUCK_CHECKS.filter(function(c){ return FO.ck[c.label] === 'issue' && !String(FO.notesBy['ck:' + c.label] || '').trim() && !(FO.photos['ck:' + c.label] || []).length; })[0];
      if(noNote){ hhToast('Add a note or photo for “' + noNote.label + '”.', 'error'); return false; }
    }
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
    return '<div class="fx-card md-res is-' + kind + ' fo-result"><span class="md-res-ic fo-result-ic">' + ic(kind === 'ok' ? 'check-circle' : 'alert-triangle', 34) + '</span><h3>' + esc(title) + '</h3>' +
      '<ul class="fo-result-list">' + lines.map(function(l){ return '<li class="' + (l[0] ? 'is-ok' : 'is-bad') + '">' + ic(l[0] ? 'tick' : 'x', 18) + '<span>' + l[1] + '</span></li>'; }).join('') + '</ul>' +
      (extra || '') + '<div class="md-res-btns"><button type="button" class="fx-btn" onclick="goHome()">Dashboard</button>' +
      '<button type="button" class="fx-btn primary" onclick="foRestart()">' + (FO.mode === 'start' ? 'Start again' : 'Done') + '</button></div></div>';
  }
  // Saved with no signal (js/outbox.js): the result says so, and that it sends by itself.
  function offlineNote(since){
    var n = window.HQOutbox ? HQOutbox.queuedSince(since) : 0;
    return n ? '<p class="fo-offline-note">' + ic('w-cloud', 18) + '<span>Saved on this phone. It will send when you have signal.</span></p>' : '';
  }
  window.foRestart = function(){ FO.done = null; if(FO.mode === 'end'){ goHome(); return; } init('start'); };
  function gearEvent(type, item, extra){
    var e = Object.assign({ id: HubDB.newId(), type: type, tag: item.tag, asset: item.asset || '', category: item.category || 'Other', employee: FO.person.employee,
      date: today(), lastService: item.lastService || '', nextService: item.nextService || '', serviceInterval: item.serviceInterval || '', hours: item.hours || '', ts: Date.now(), files: [] }, extra || {});
    if(FO.person.staff_id) e.staff_id = FO.person.staff_id;
    return e;
  }
  // Issue photos go to the asset uploads bucket under the truck's tag, like the asset log's files.
  async function uploadIssuePhotos(inspId, truck){
    var out = {}, base = String(truckTag(truck) || 'TRUCK').replace(/[^A-Za-z0-9_-]+/g, '-') + '/insp-' + inspId + '/';
    var keys = Object.keys(FO.photos);
    for(var k = 0; k < keys.length; k++){
      var key = keys[k], map = key.indexOf('ck:') === 0 ? FO.ck : FO.lk, label = key.slice(3);
      if(map[label] !== 'issue') continue;
      var files = FO.photos[key] || [];
      for(var i = 0; i < files.length; i++){
        var f = files[i], path = base + Date.now() + '-' + i + '-' + (typeof assetSafeName === 'function' ? assetSafeName(f.name || 'photo.jpg') : 'photo.jpg');
        var saved = await HubDB.upload('hub-asset-uploads', path, f);
        (out[key] = out[key] || []).push({ name: f.name || 'photo', type: f.type || '', size: f.size || 0, bucket: 'hub-asset-uploads', path: saved, uploadedAt: Date.now() });
      }
    }
    return out;
  }
  // The inspection record keeps its usual shape (checks = what passed, notes); issues add [{label, note, files}].
  function issueRecords(kind, labels, files){
    return labels.map(function(l){ var k = kind + ':' + l; return { label: l, note: String(FO.notesBy[k] || '').trim(), files: files[k] || [] }; });
  }
  window.foStartSubmit = async function(){
    var t = chosenTruck(), n = num(FO.hours);
    if(!t || !isFinite(n) || n < 0){ hhToast('Truck and engine hours are needed.', 'error'); return; }
    var btn = document.getElementById('fo-submit'); if(btn){ btn.disabled = true; btn.innerHTML = 'Saving…'; }
    var lines = [], saved, inspId = HubDB.newId(), files = {}, t0 = Date.now();
    try{ files = await uploadIssuePhotos(inspId, t); }
    catch(e){ if(btn){ btn.disabled = false; render(); } alert('Couldn’t upload the photos: ' + e.message); return; }
    var iss = issueRecords('ck', issues(), files);
    var lead = isLead(), lIss = lead ? issueRecords('lk', leadChecks().filter(function(c){ return FO.lk[c] === 'issue'; }), files) : [];
    var noteParts = [String(FO.notes || '').trim()].concat(iss.concat(lIss).filter(function(x){ return x.note; }).map(function(x){ return x.label + ': ' + x.note; })).filter(Boolean);
    try{
      var rec = { id: inspId, employee: FO.person.employee, staff_id: FO.person.staff_id, truck: t, date: today(), odometer: String(n), hours: n, checks: checks(), notes: noteParts.join(' · '), source: 'myday' };
      if(iss.length) rec.issues = iss;
      if(milesValue()) rec.mileage = milesValue();
      if(lead){ rec.leadChecks = leadDone(); rec.leadMissing = leadChecks().filter(function(c){ return FO.lk[c] !== 'pass'; }); if(lIss.length) rec.leadIssues = lIss; }
      saved = await truckSaveInspection(rec);
    }catch(e){ if(btn){ btn.disabled = false; render(); } alert('Couldn’t save the inspection: ' + e.message); return; }
    if(lead){ var lm = leadChecks().filter(function(c){ return FO.lk[c] !== 'pass'; }); lines.push([!lm.length, lm.length ? 'Lead checks not done: ' + esc(lm.join(', ')) : 'Lead checks done' + (new Date().getDay() === 1 ? ', truck cleaned' : '')]); }
    lines.push([true, 'Inspection saved: <strong>' + esc(saved.status) + '</strong>' + (saved.failedItems.length ? ' (' + esc(saved.failedItems.join(', ')) + ')' : '')]);
    if(saved.grounded){
      FO.done = resultHtml('bad', t + ' is out of service', lines.concat([[false, 'Hours and gear were not logged. Pick another truck, or ask a manager.']]), offlineNote(t0));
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
        await assetSaveEntry(gearEvent('Check Out', item, { status: 'Checked Out', condition: item.condition || 'Good', goingOn: t, notes: 'Start my day · ' + t }));
        lines.push([true, 'Checked out ' + esc(item.asset || tag) + ' (' + esc(tag) + ')']);
      }catch(e){ failed = true; lines.push([false, 'Couldn’t check out ' + esc(tag) + ': ' + esc(e.message)]); }
    }
    var title = failed ? 'Day started, with problems' : (saved.status === 'Complete' ? 'You’re set. Have a good day!' : 'Day started. Inspection needs review');
    FO.done = resultHtml(failed || saved.status !== 'Complete' ? 'warn' : 'ok', title, lines, offlineNote(t0));
    render(); refreshAfterSave();
    if(!failed && window.hhConfetti) window.hhConfetti(document.querySelector('.fo-result-ic'));
  };
  window.foEndSubmit = async function(){
    var t = chosenTruck(), n = num(FO.hours), s = startToday(t);
    if(!t || !isFinite(n) || n < 0){ hhToast('Truck and engine hours are needed.', 'error'); return; }
    if(s && n < num(s.start)){ hhToast('Ending hours are lower than today’s start. Check the meter.', 'error'); return; }
    var btn = document.getElementById('fo-submit'); if(btn){ btn.disabled = true; btn.innerHTML = 'Saving…'; }
    var lines = [], failed = false, t0 = Date.now();
    try{
      var pwId = HubDB.newId();
      var pw = { id: pwId, type: 'End', truck: t, employee: FO.person.employee, start: null, end: n, notes: 'End my day' + (FO.notes ? ' · ' + String(FO.notes).trim() : ''), date: today(), ts: Date.now() };
      if(FO.person.staff_id) pw.staff_id = FO.person.staff_id;
      await HubDB.put('hub_pw_logs', pwId, pw);
      lines.push([true, 'End hours logged: <strong>' + fmtH(n) + ' h</strong>' + (s ? ' · used <strong>' + fmtH(n - num(s.start)) + ' h</strong> today' : '')]);
    }catch(e){ if(btn){ btn.disabled = false; render(); } alert('Couldn’t save the end hours: ' + e.message); return; }
    FO.gearDone.forEach(function(g){ lines.push([true, (g.act === 'truck' ? 'Left ' + esc(g.name) + ' on ' + esc(g.truck) : 'Returned ' + esc(g.name) + (g.cond && g.cond !== 'Good' ? ' (' + esc(g.cond) + ')' : ''))]); });
    var still = myGear();
    lines.push(still.length ? [false, 'Still checked out to ' + (FO.person.staff_id === me().uid || !FO.person.staff_id ? 'you' : esc(FO.person.employee)) + ': ' + still.map(function(i){ return esc(i.asset || i.tag); }).join(', ')] : [true, 'All your gear is returned']);
    FO.done = resultHtml(failed ? 'warn' : 'ok', failed ? 'Day ended, with problems' : 'Day done. Thanks!', lines, offlineNote(t0));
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
  if(window.HQField) HQField.onChange(function(){ var s = document.getElementById('myday'); if(s && s.classList.contains('active') && !FO.done && FO.loaded) render(); });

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
