// Hero HQ field operations: "Start my day / End my day" and scanning an asset's QR sticker.
//
// Start my day is one stepper: pick the truck, enter the engine-hour reading (saved as the PW Hours "Start" entry),
// optionally check out gear, then one submit. It does not inspect the truck: truck inspections are weekly (due
// Monday) and done by a manager on the Truck Inspection page (js/field-inspect.js). A truck a manager's inspection
// put out of service, or one marked in the shop, still can't be picked here. End my day mirrors it: truck (today's
// by default), the end reading, check gear back in, notes, submit. The person always comes from the login; managers
// and admins may file for someone else. The truck step of Start my day also takes an optional truck mileage (the
// odometer, not the engine hours), saved on the PW Hours Start entry as `mileage`; the maintenance schedule
// (js/truck-maint.js) reads it from there. Truck details, status and "your usual truck" come from js/field-data.js
// (HQField).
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
  // insp: truck inspections (filed weekly by managers), read only for each truck's status (out of service, last inspection).
  var FO = { mode: 'start', step: 1, truck: '', otherTruck: '', hours: '', miles: '', notes: '', gear: {}, cond: {}, gearCat: '', gearQuery: '', person: null, pw: [], insp: [], loaded: false, done: null };
  var STEPS = {
    start: ['Truck', 'Engine hours', 'Gear', 'Submit'],
    end: ['Truck', 'Engine hours', 'Gear check', 'Submit']
  };
  // What each built-in check covers, shown on the Truck Inspection page (js/field-inspect.js); the list itself is
  // admin-editable, js/truck-checklist.js.
  var HINTS = { 'Tires inspected': 'Tread, sidewalls, pressure', 'Lights working': 'Head, brake, turn, hazards', 'Oil checked': 'Dipstick between the marks',
    'Fuel checked': 'Half a tank or more', 'Water tank / hoses ready': 'Tank full, no leaks', 'Surface cleaner / reels ready': 'Reels wind freely' };
  window.hqCheckHint = function(l){ return HINTS[l] || ''; };
  // A check's name as shown (Title Case: "Lights Working"). The saved label ("Lights working", also in old
  // inspections and the admin-edited list) stays the key everywhere.
  window.hqCheckName = function(l){ l = String(l == null ? '' : l); return window.hqTitleCase ? window.hqTitleCase(l) : l; };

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
  // Where a tool is kept (the newest asset event with a location; js/field-tools.js sets it). Not named `location`:
  // that would hide window.location from this whole file, and the #asset=TAG sticker links read location.hash.
  function toolLocation(item){ return window.hqAssetLocation ? window.hqAssetLocation(item) : ''; }

  // ---------- open / reset ----------
  function reset(mode){
    var u = me();
    FO.mode = mode === 'end' ? 'end' : 'start'; FO.step = 1; FO.truck = ''; FO.trkAll = false; FO.otherTruck = ''; FO.hours = ''; FO.miles = ''; FO.notes = '';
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
  // While the React My Day page is on (src/myday, html.hq-rmyday) it owns the screen; this file only keeps the data
  // and the saves (window.foApi below).
  function reactOn(){ return document.documentElement.classList.contains('hq-rmyday'); }
  async function init(mode){
    if(reactOn()) return;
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
    // On-Time (js/ontime-checkin.js): Start my day checks in first, when today asks for it; then the stepper as before.
    if(FO.mode === 'start' && window.hqOnTime){
      await window.hqOnTime.gate(root, function(){ return token === initToken; });
      if(token !== initToken) return;
    }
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
  function usual(person){
    person = person || FO.person;
    var u = F() ? F().usualTruck(FO.pw, person) : '';
    if(!u && window.hhMyTruck) u = window.hhMyTruck(person && person.staff_id, person && person.employee).truck || '';
    return u;
  }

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
  function nowLine(){ var d = new Date(); return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + (F() ? F().clock(Date.now()) : ''); }
  function render(){
    var root = rootEl(); if(!root) return;
    mdHero(root);
    if(FO.done){ root.innerHTML = FO.done; return; }
    if(window.hqHero && window.hqHero.phone()){ root.innerHTML = phoneView(); return; }
    var names = STEPS[FO.mode], last = names.length, body = FO.mode === 'start' ? startPane() : endPane();
    var next = FO.step < last ? '<button type="button" class="fx-btn primary lg" id="fo-next" onclick="foStep(1)">Next: ' + esc(names[FO.step]) + ic('chevron-right', 18) + '</button>'
      : '<button type="button" class="fx-btn primary lg fo-submit" id="fo-submit" onclick="' + (FO.mode === 'start' ? 'foStartSubmit()' : 'foEndSubmit()') + '">' + (FO.mode === 'start' ? 'Start my day' : 'End my day') + ic('check', 18) + '</button>';
    root.innerHTML = '<div class="md-grid"><section class="md-wiz fx-card" data-mode="' + FO.mode + '">' +
      '<div class="md-head">' + modeSwitch() + '<span class="md-date">' + esc(nowLine()) + '</span></div>' + stepsBar() +
      '<div class="md-pane fo-pane">' + body + '</div>' +
      '<footer class="md-foot"><button type="button" class="fx-btn ghost" onclick="foStep(-1)"' + (FO.step === 1 ? ' disabled' : '') + ' aria-label="Back">' + ic('chevron-left', 18) + '<span class="lbl">Back</span></button>' +
      '<span class="md-foot-sum" id="fo-foot-sum">' + footSum() + '</span>' + next + '</footer></section>' + receipt() + '</div>';
  }
  // Phones (under 1024 px; css/pgx-time.css): the blue card on top. The four steps run across it and fill as you go;
  // once your day is started it shows a check and a clock that keeps ticking.
  var heroTimer = 0, heroDoneTs = 0;
  var SHORT = { start: ['Truck', 'Hours', 'Gear', 'Start'], end: ['Truck', 'Hours', 'Gear', 'End'] };
  var HEADS = { start: ['Pick your truck', 'Log the hours', 'Grab your gear', 'Start your day'], end: ['Pick your truck', 'Log the hours', 'Check in your gear', 'End your day'] };
  function clockSince(ts){ var s = Math.max(0, Math.floor((Date.now() - ts) / 1000)); return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  function timeOf(ts){ return new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function mdHero(root){
    var box = document.getElementById('myd-hero');
    if(!window.hqHero) return;
    if(!box){ box = document.createElement('div'); box.id = 'myd-hero'; root.parentNode.insertBefore(box, root); }
    clearInterval(heroTimer);
    if(!window.hqHero.phone()){ box.innerHTML = ''; return; }
    var names = STEPS[FO.mode], heads = HEADS[FO.mode], o = openShift(FO.person), body, sub, live = 0;
    if(FO.done && FO.mode === 'start' && !/is-warn/.test(FO.done)){
      if(!heroDoneTs) heroDoneTs = Date.now();
      live = (o && o.ts) || heroDoneTs;
      sub = 'On the clock';
      body = '<div class="md-hclk"><svg class="md-ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" transform="rotate(-90 32 32)"/><path d="m21 33 8 8 15-17"/></svg>' +
        '<div><div class="pgh-big md-hbig" id="md-hclk" role="timer">' + clockSince(live) + '</div><div class="pgh-sub">' + esc(chosenTruck() || (o && o.truck) || '') + ', started ' + esc(timeOf(live)) + '</div></div></div>';
    }else if(FO.done){
      heroDoneTs = 0;
      sub = FO.mode === 'end' ? 'Day done' : 'Day started';
      body = '<div class="pgh-big md-hbig">' + (FO.mode === 'end' ? 'See you tomorrow' : 'Check the list below') + '</div>';
    }else{
      heroDoneTs = 0;
      if(o && o.ts){ live = o.ts; sub = 'On the clock since ' + timeOf(o.ts); } else sub = FO.mode === 'end' ? 'Ending your day' : 'Not started';
      body = '<div class="pgh-big md-hbig">' + esc(heads[FO.step - 1] || names[FO.step - 1]) + '</div>' +
        '<ol class="md-hsteps" aria-label="Step ' + FO.step + ' of ' + names.length + '">' + names.map(function(n, i){
          var k = i + 1, c = k < FO.step ? 'dn' : k === FO.step ? 'cur' : '';
          return '<li class="' + c + '"' + (k === FO.step ? ' aria-current="step"' : '') + '><i></i><small>' + esc(SHORT[FO.mode][i] || n) + '</small></li>';
        }).join('') + '</ol>';
    }
    box.innerHTML = window.hqHero({ icon: FO.mode === 'end' ? 'sunset' : 'sun', title: 'My Day', sub: sub, cls: 'myd-hero', body: body });
    if(live && document.getElementById('md-hclk')) heroTimer = setInterval(function(){
      var el = document.getElementById('md-hclk'), scr = document.getElementById('myday');
      if(!el || !scr || !scr.classList.contains('active')){ clearInterval(heroTimer); return; }
      el.textContent = clockSince(live);
    }, 1000);
  }
  // Phones: the approved design. Step 1 is a card of big truck tiles, step 2 a stepper for the hour meter; the other
  // steps keep their panes inside the same card. Who it's for, another vehicle, mileage and Start / End sit under
  // "More options". The steps bar stays in the page for screen readers (the hero shows the steps).
  function truckNo(t){ var m = /\d+/.exec(t || ''); return m ? m[0] : String(t || '?').trim().charAt(0).toUpperCase(); }
  function tileState(t, u){
    var st = truckState(t);
    if(st.oos) return 'Out of service';
    if(st.inactive) return 'In the shop';
    if(st.inUse && mine(st.inUse)) return 'With you since ' + (F() ? F().clock(st.inUse.ts) : '');
    if(st.inUse) return 'Out with ' + (F() ? F().first(st.inUse.employee) : (st.inUse.employee || 'someone'));
    if(u && norm(u) === norm(t)) return 'Your usual';
    return 'In the yard';
  }
  // Rows: a drawn truck, "Truck N", its status ("Your usual, in the yard") and a radio. The usual truck sorts first;
  // the first three show and the rest fold under "Show N more trucks" (opened for you when the pick is in there).
  var TRUCK_SVG = '<svg class="myd-trsvg" width="44" height="26" viewBox="0 0 44 26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 5h24v14H2zM26 9h9l6 6v4H26"/><circle cx="10" cy="20" r="3"/><circle cx="33" cy="20" r="3"/></svg>';
  function rowState(t, u){
    var s = tileState(t, ''), isU = u && norm(u) === norm(t);
    return isU ? 'Your usual, ' + s.charAt(0).toLowerCase() + s.slice(1) : s;
  }
  function phoneTrucks(){
    var u = FO.mode === 'start' ? usual() : '', list = trucks().slice(), SHOW = 3;
    if(u){ var ui = -1; list.forEach(function(t, i){ if(ui < 0 && norm(t) === norm(u)) ui = i; }); if(ui > 0) list.unshift(list.splice(ui, 1)[0]); }
    var extra = Math.max(0, list.length - SHOW), open = FO.trkAll = !!(FO.trkAll || list.indexOf(FO.truck) >= SHOW);
    function row(t){
      var st = truckState(t), on = FO.truck === t, off = !!st.shop;
      return '<button type="button" class="myd-tr tk-row' + (on ? ' on' : '') + (off ? ' off' : '') + '" role="radio" aria-checked="' + on + '"' + (off ? ' aria-disabled="true"' : '') + ' data-truck="' + esc(t) + '" onclick="foPickTruck(this.getAttribute(\'data-truck\'))">' +
        TRUCK_SVG + '<span class="myd-trm"><b><span class="hq-plate">' + esc(t) + '</span></b><small>' + esc(rowState(t, u)) + '</small></span><span class="myd-trr" aria-hidden="true"></span></button>';
    }
    return '<div class="myd-trk myd-trl" role="radiogroup" aria-label="Truck">' + list.slice(0, SHOW).map(row).join('') +
      (extra ? '<div class="myd-trx" id="fo-trk-more"' + (open ? '' : ' hidden') + '>' + list.slice(SHOW).map(row).join('') + '</div>' : '') + '</div>' +
      (extra && !open ? '<button type="button" class="myd-trshow" aria-controls="fo-trk-more" aria-expanded="false" onclick="foShowTrucks()">Show ' + extra + ' more truck' + (extra === 1 ? '' : 's') + '</button>' : '');
  }
  window.foShowTrucks = function(){
    FO.trkAll = true; var x = document.getElementById('fo-trk-more'); if(x) x.hidden = false;
    var b = document.querySelector('#myday .myd-trshow'); if(b) b.remove();
    var f = x && x.querySelector('.tk-row'); if(f) try{ f.focus({ preventScroll: true }); }catch(e){}
  };
  function phoneMore(){
    var other = FO.truck === '__other';
    return '<details class="myd-more"' + (other || FO.moreOpen ? ' open' : '') + ' ontoggle="foMoreToggle(this.open)"><summary>More options' + ic('chevron-down', 18) + '</summary><div class="myd-more-b">' + modeSwitch() + personBox() +
      '<button type="button" class="tk-other' + (other ? ' on' : '') + '" role="radio" aria-checked="' + other + '" onclick="foPickTruck(\'__other\')"><span class="tk-plus">' + ic('plus', 22) + '</span><span><strong>Other vehicle</strong><small>Maverick, a rental, a personal truck…</small></span></button>' +
      (other ? '<div class="fx-field tk-other-name"><label for="fo-other-truck">Vehicle name</label><input class="fx-input" id="fo-other-truck" maxlength="40" value="' + esc(FO.otherTruck) + '" placeholder="e.g. Maverick" oninput="foSetOther(this.value)"></div>' : '') +
      (FO.mode === 'start' ? milesField() : '') + '</div></details>';
  }
  window.foMoreToggle = function(o){ FO.moreOpen = !!o; };
  window.foBumpHours = function(d){
    var n = num(FO.hours), lr = lastReading(chosenTruck());
    var base = FO.hours !== '' && isFinite(n) ? n : (lr ? lr.value : 0);
    window.foSetHours(Math.max(0, base + d).toFixed(1));
    var el = document.getElementById('fo-hours'); if(el){ el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  };
  function phoneView(){
    var names = STEPS[FO.mode], last = names.length, t = chosenTruck(), lr = t ? lastReading(t) : null, card;
    // Home-style card: the question as the small label, the truck you picked as the headline, then the rows.
    if(FO.step === 1) card = '<div class="pc-top myd-ch"><h3 class="pc-l">' + (FO.mode === 'start' ? 'Which truck are you taking?' : 'Which truck are you bringing back?') + '</h3></div>' +
      '<div class="pc-h myd-pick" aria-live="polite">' + (t ? esc(t) : FO.truck === '__other' ? 'Other vehicle' : 'Pick a truck') + '</div>' + phoneTrucks();
    else if(FO.step === 2) card = '<div class="pc-top myd-ch"><h3 class="pc-l">Engine hours, ' + esc(t) + '</h3><span>' + (lr ? 'last ' + esc(fmtH(lr.value)) : 'no reading yet') + '</span></div>' +
      '<div class="myd-stp"><button type="button" onclick="foBumpHours(-0.5)" aria-label="Half an hour less">−</button>' +
      '<input id="fo-hours" type="text" inputmode="decimal" autocomplete="off" aria-label="' + (FO.mode === 'start' ? 'Starting' : 'Ending') + ' engine hours" value="' + esc(FO.hours) + '" placeholder="' + (lr ? esc(fmtH(lr.value)) : '0.0') + '" oninput="foSetHours(this.value)">' +
      '<button type="button" onclick="foBumpHours(0.5)" aria-label="Half an hour more">+</button></div>' +
      '<p class="myd-muted">Read it off the hour meter on the dash.</p><div class="myd-chk" id="fo-used">' + hoursCheck() + '</div>';
    else card = '<div class="myd-pane">' + (FO.mode === 'start' ? startPane() : endPane()) + '</div>';
    var next = FO.step < last ? '<button type="button" class="myd-go" id="fo-next" onclick="foStep(1)">Next</button>'
      : '<button type="button" class="myd-go fo-submit" id="fo-submit" onclick="' + (FO.mode === 'start' ? 'foStartSubmit()' : 'foEndSubmit()') + '">' + (FO.mode === 'start' ? 'Start my day' : 'End my day') + '</button>';
    return '<div class="myd-p" data-mode="' + FO.mode + '">' + stepsBar() + '<section class="pc pc-b myd-card">' + card + '</section>' +
      '<div class="myd-foot">' + (FO.step > 1 ? '<button type="button" class="myd-back" onclick="foStep(-1)" aria-label="Back">' + ic('chevron-left', 22) + '</button>' : '') + next + '</div>' +
      (FO.step === 1 ? phoneMore() : '') + '</div>';
  }
  if(window.matchMedia){ var mqP = window.matchMedia('(max-width: 1023px)'), reP = function(){ var s = document.getElementById('myday'); if(s && s.classList.contains('active') && FO.loaded && !reactOn()) render(); }; mqP.addEventListener ? mqP.addEventListener('change', reP) : mqP.addListener(reP); }
  function plateOf(t){ var d = F() ? F().detail(t) : {}; return d.plate || ''; }
  function footSum(){
    var t = chosenTruck(), lr = t ? lastReading(t) : null, sel = selectedGear().length;
    if(FO.mode === 'end'){
      if(FO.step === 1) return t ? '<b>' + esc(t) + '</b>' + (startToday(t) ? ', started at ' + fmtHc(num(startToday(t).start)) + ' h' : '') : 'Pick the truck you used';
      if(FO.step === 2) return isFinite(num(FO.hours)) ? 'Reading <b>' + fmtHc(num(FO.hours)) + ' h</b>' : 'Read the hour meter';
      if(FO.step === 3){ var b = myGear().length; return b ? '<b>' + b + ' tool' + (b === 1 ? '' : 's') + '</b> still checked out' : 'All your gear is returned'; }
      return esc(t) + ', ' + fmtHc(num(FO.hours)) + ' h';
    }
    if(FO.step === 1) return t ? '<b>' + esc(t) + '</b>' + (lr ? ', ' + fmtHc(lr.value) + ' h last reading' : '') : 'Pick a truck';
    if(FO.step === 2) return isFinite(num(FO.hours)) ? 'Reading <b>' + fmtHc(num(FO.hours)) + ' h</b>' : (lr ? 'Last reading ' + fmtHc(lr.value) + ' h' : 'Read the hour meter');
    if(FO.step === 3) return '<b>' + sel + ' item' + (sel === 1 ? '' : 's') + '</b> to check out';
    return esc(t) + ', ' + fmtHc(num(FO.hours)) + ' h, ' + sel + ' item' + (sel === 1 ? '' : 's');
  }
  function receipt(){
    var t = chosenTruck(), lr = t ? lastReading(t) : null;
    var hours = isFinite(num(FO.hours)) && FO.hours !== '' ? fmtHc(num(FO.hours)) + ' h' : null, items;
    if(FO.mode === 'start'){
      var sel = selectedGear().length, ot = t ? onTruck(t).length : 0;
      items = [
        ['Truck', t ? esc(t) + (plateOf(t) ? ', ' + esc(plateOf(t)) : '') : 'Pick a truck', ''],
        ['Engine hours', hours || (lr ? 'Last: ' + fmtHc(lr.value) + ' h' : 'Read the hour meter'), ''],
        ['Gear', sel ? sel + ' item' + (sel === 1 ? '' : 's') + ' to check out' : (ot ? ot + ' on the truck, extras optional' : 'Extras optional'), '']
      ];
    }else{
      var s = t ? startToday(t) : null, still = myGear().length;
      items = [
        ['Truck', t ? esc(t) + (plateOf(t) ? ', ' + esc(plateOf(t)) : '') : 'Pick a truck', ''],
        ['Engine hours', hours ? hours + (s ? ', used ' + fmtHc(num(FO.hours) - num(s.start)) + ' h' : '') : (s ? 'Started at ' + fmtHc(num(s.start)) + ' h' : 'Read the hour meter'), ''],
        ['Gear check', still ? still + ' tool' + (still === 1 ? '' : 's') + ' still with you' : (FO.gearDone.length ? 'All returned' : 'Nothing checked out'), still && FO.step > 3 ? 'warn' : '']
      ];
    }
    return '<aside class="md-rc fx-card" aria-label="Summary"><h3>' + (FO.mode === 'start' ? 'Today’s start' : 'Today’s end') + '</h3><p>' + esc(new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })) + ', ' + esc(FO.person.employee || '') + '</p><ol>' + items.map(function(x, i){
      var k = i + 1, c = k < FO.step ? 'done' : k === FO.step ? 'cur' : 'todo';
      if(x[2] && k < FO.step) c = x[2];
      return '<li class="' + c + '"><span class="st">' + (c === 'done' ? ic('tick', 13) : c === 'warn' || c === 'bad' ? '!' : k) + '</span><div><strong>' + x[0] + '</strong><span>' + x[1] + '</span></div></li>';
    }).join('') + '</ol><div class="md-rc-note">' + ic('info', 18) + '<span>' + (FO.mode === 'start' ? 'Submitting logs your PW Hours start and checks out your gear in one go.' : 'Submitting logs your PW Hours end. Gear you return or leave on the truck is saved as you tap.') + '</span></div></aside>';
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
    if(st.oos) tag = '<span class="fx-pill bad"><span class="d"></span>Out of service' + ((st.oos.groundingFailed || [])[0] ? ', ' + esc(String(st.oos.groundingFailed[0]).toLowerCase().replace(/ inspected$| working$/, '')) + ' failed' : '') + '</span>';
    else if(st.inactive) tag = '<span class="fx-pill bad"><span class="d"></span>In the shop</span>';
    else if(st.inUse && !mine(st.inUse)) tag = '<span class="fx-pill warn"><span class="d"></span>Out with ' + esc(st.inUse.employee || 'someone') + '</span>';
    else if(usualName && norm(usualName) === norm(t)) tag = '<span class="fx-pill pri">' + ic('history', 13) + 'Your usual truck</span>';
    var sub = f.subtitle(d);
    return '<button type="button" class="tk-row' + (on ? ' on' : '') + (off ? ' off' : '') + '" role="radio" aria-checked="' + on + '"' + (off ? ' aria-disabled="true"' : '') + ' data-truck="' + esc(t) + '" onclick="foPickTruck(this.getAttribute(\'data-truck\'))">' +
      '<span class="tk-art">' + f.truckArt(t, d.kind, 84) + '</span>' +
      '<span class="tk-id"><strong>' + esc(t) + '</strong>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + tag + '</span>' +
      '<span class="tk-sts"><span class="tk-st"><small>Engine hours</small><b>' + (st.hours ? esc(fmtHc(st.hours.value)) + ' h' : '—') + '</b><em>' + (st.hours ? esc(f.when(st.hours.date, st.hours.ts, true)) : 'No reading yet') + '</em></span>' +
      '<span class="tk-st"><small>Last inspection</small><b><span class="fx-dot ' + lr.dot + '"></span>' + (st.last ? esc(f.when(st.last.date, st.last.date === assetToday() ? st.last.ts : 0)) : 'None') + '</b><em>' + esc(lr.text) + (lastBy ? ', ' + esc(lastBy) : '') + '</em></span>' +
      '<span class="tk-st"><small>Today</small>' + today + '</span></span>' +
      '<span class="tk-radio">' + (on ? ic('tick', 14) : '') + '</span></button>';
  }
  // Optional truck mileage (odometer). Never blocks a step or the submit; a value that isn't a number is left off.
  function milesField(){
    var t = chosenTruck(), M = window.HQMaint, lm = t && M ? M.current(t, FO.insp) : null;
    return '<div class="fx-field tk-miles"><label for="fo-miles">Truck Mileage <span class="fx-muted">· optional' + (lm ? ', last ' + esc(M.miles(lm.miles)) + ' mi' : '') + '</span></label>' +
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
    return '<h2 class="fx-h2">Engine hours, ' + esc(t) + '</h2><p class="fx-help">' + (FO.mode === 'start' ? 'Read the hour meter on the dash before your first job. It goes on the PW Hours log as your start reading.' : 'Read the hour meter now. It goes on the PW Hours log as your end reading.') + '</p>' +
      '<div class="eh"><div class="eh-box"><label for="fo-hours">' + ic('gauge', 18) + (FO.mode === 'start' ? 'Starting' : 'Ending') + ' engine hours</label>' + meterHtml('fo-hours', lr) +
      '<div class="eh-ok" id="fo-used">' + hoursCheck() + '</div></div>' +
      '<div class="eh-ref"><h4>' + ic('history', 16) + 'Recent readings, ' + esc(t) + '</h4>' + (rd.length ? rd.map(function(r){
        return '<div><span>' + esc(f.when(r.date)) + ', ' + esc(r.kind) + '</span><b>' + esc(fmtHc(r.value)) + ' h</b><small>' + esc(r.who || '—') + (r.ts ? ', ' + esc(f.clock(r.ts)) : '') + '</small></div>';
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
        var sel = !!FO.gear[i.tag], loc = toolLocation(i);
        return '<label class="gr-row' + (sel ? ' on' : '') + '"><input type="checkbox" class="fo-gear-cb" value="' + esc(i.tag) + '"' + (sel ? ' checked' : '') + ' onchange="foToggleGear(this.value,this.checked)"><span class="gr-cb" aria-hidden="true">' + (sel ? ic('tick', 13) : '') + '</span><span class="gr-ic">' + ic(f.itemIcon(i), 22) + '</span><span><strong>' + esc(i.asset || i.tag) + '</strong><small>' + esc(i.tag) + ', ' + esc(i.condition || 'Good') + '</small></span><span class="r">' + esc(loc) + '</span></label>';
      }).join('') + (shown.length ? '' : '<div class="fx-empty">No gear matches.</div>') + '</div>' : '<div class="gr-list"><div class="fx-empty"><strong>No gear is available right now</strong>Everything is checked out or in repair.</div></div>');
  }
  function startPane(){
    var t = chosenTruck();
    if(FO.step === 1) return '<h2 class="fx-h2">Which truck are you taking?</h2><p class="fx-help">Your usual truck is picked for you. A truck that’s out of service can’t be picked until a manager clears it.</p>' + personBox() + truckList() + milesField();
    if(FO.step === 2) return hoursPane();
    if(FO.step === 3) return gearPane();
    var sel = selectedGear(), inv = inventory(), d = F() ? F().detail(t) : {};
    var row = function(k, v, step){ return '<div><span>' + k + '</span><b>' + v + '</b><button type="button" class="fx-link" onclick="foGoStep(' + step + ')">Edit</button></div>'; };
    return '<h2 class="fx-h2">Ready to roll</h2><p class="fx-help">One submit logs your start on PW Hours and checks out your gear.</p>' +
      '<div class="rv">' + row('Truck', esc(t) + (d.plate ? ', ' + esc(d.plate) : ''), 1) + row('Who', esc(FO.person.employee), 1) +
      row('Starting engine hours', esc(fmtHc(num(FO.hours))) + ' h', 2) +
      (milesValue() ? row('Truck mileage', esc(HQMaint.miles(milesValue())) + ' mi', 1) : '') +
      row('Gear checked out', sel.length ? sel.map(function(tg){ return esc(tg) + ' ' + esc(String((inv[tg] && inv[tg].asset) || '').split(/[ ,]/).slice(-1)[0]); }).join(', ') : 'None', 3) + '</div>' +
      '<div class="fx-field" style="margin-top:18px"><label for="fo-notes">Notes <span class="fx-muted">Optional</span></label><textarea class="fx-input" id="fo-notes" rows="2" placeholder="Saved with your PW Hours start" oninput="foSetNotes(this.value)">' + esc(FO.notes) + '</textarea></div>';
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
      return '<li class="gc-row"><span class="gr-ic">' + ic(f ? f.itemIcon(i) : 'tool', 22) + '</span><span class="gc-name"><strong>' + esc(i.asset || i.tag) + '</strong><small>' + esc(i.tag) + (i.status === 'Needs Repair' ? ', reported for repair' : '') + '</small></span>' +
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
    if(FO.gearBusy[tag]) return;
    if(act === 'truck' && !chosenTruck()){ hhToast('Pick the truck first.', 'error'); return; }
    FO.gearBusy[tag] = act; render();
    try{
      var g = await saveGear({ person: FO.person, tag: tag, act: act, truck: chosenTruck(), cond: FO.cond[tag] || 'Good' });
      FO.gearDone.push(g);
      if(window.hhNotice) hhNotice(act === 'truck' ? g.name + ' is on ' + g.truck + '.' : g.name + ' returned' + (g.cond !== 'Good' ? ', flagged for repair.' : '.'), 'success');
    }catch(e){ hhToast('Couldn’t save ' + tag + ': ' + ((e && e.message) || 'check your signal'), 'error'); }
    delete FO.gearBusy[tag];
    if(!FO.done) render();
  }
  window.foGearReturn = function(tag){ gearAct(tag, 'return'); };
  window.foGearTruck = function(tag){ gearAct(tag, 'truck'); };

  // ---------- actions from the markup ----------
  window.foSetMode = function(mode){ if(mode === FO.mode && !FO.done) return;
    if(mode === 'start' && window.hqOnTime && !isMgr()){ init('start'); return; }   // through the On-Time check-in, like the Start my day button
    var keep = FO.person; reset(mode); if(isMgr() && keep) FO.person = keep; if(FO.mode === 'end'){ var o = openShift(); if(o) FO.truck = o.truck; } pickUsual(); render(); };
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
  window.foSetNotes = function(v){ FO.notes = v; };
  window.foToggleGear = function(tag, on){ FO.gear[tag] = !!on; render(); };
  window.foSetCond = function(tag, c){ FO.cond[tag] = c; };
  window.foGearCat = function(c){ FO.gearCat = c; render(); };
  window.foGearSearch = function(q){ FO.gearQuery = q; render(); var el = document.getElementById('fo-gear-q'); if(el){ el.focus(); el.setSelectionRange(q.length, q.length); } };
  window.foStep = async function(delta){
    if(delta > 0){ var ok = validate(); if(ok && typeof ok.then === 'function') ok = await ok; if(!ok) return; }
    var was = FO.step;
    FO.step = Math.max(1, Math.min(STEPS[FO.mode].length, FO.step + delta));
    render();
    // js/hq-motion.js: the step bar fills and the next step slides in from the side you're heading.
    if(FO.step !== was && window.hqMotion && window.hqMotion.mydayStep) window.hqMotion.mydayStep(was, FO.step);
    var root = document.getElementById('fo-myday-root'); if(root && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });
    setTimeout(function(){ var el = document.getElementById('fo-hours'); if(el && !el.value) el.focus(); }, 40);
  };
  var HOURS_MAX = 99999;   // no engine hour meter on the fleet reads anywhere near this; a typo usually adds digits
  function ask(msg, okLabel){ return typeof window.hqConfirm === 'function' ? window.hqConfirm(msg, { ok: okLabel }) : Promise.resolve(true); }
  // Returns true / false, or a promise of one when it has to ask first.
  function validate(){
    var t = chosenTruck();
    if(FO.step === 1){
      if(!t){ hhToast(FO.truck === '__other' ? 'Type the vehicle’s name.' : 'Pick a truck first.', 'error'); return false; }
      // Starting a truck someone else has out today: say who, and go on only if they mean it.
      var st = FO.mode === 'start' && FO.truck !== '__other' ? truckState(t) : null;
      if(st && st.inUse && !mine(st.inUse)){
        var who = st.inUse.employee || 'someone', since = st.inUse.ts ? ' since ' + new Date(st.inUse.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
        return ask(t + ' is out with ' + who + since + '. Start your day on it anyway?', 'Use ' + t);
      }
      return true;
    }
    if(FO.step === 2){
      var n = num(FO.hours);
      if(!isFinite(n)){ hhToast('Enter the engine hour reading.', 'error'); return false; }
      if(n < 0){ hhToast('Engine hours can’t be negative.', 'error'); return false; }
      if(n > HOURS_MAX){ hhToast('That reading looks too high. Check the hour meter and enter it again.', 'error'); return false; }
      var lr = lastReading(t), last = lr ? num(lr.value) : NaN;
      if(FO.mode === 'start' && isFinite(last) && n - last > 500) return ask('That’s ' + fmtH(n - last) + ' h more than the last reading for ' + t + ' (' + fmtH(last) + ' h). Is the meter right?', 'Yes, It’s Right');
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
  function gearEvent(type, item, extra, person){
    person = person || FO.person;
    var e = Object.assign({ id: HubDB.newId(), type: type, tag: item.tag, asset: item.asset || '', category: item.category || 'Other', employee: person.employee,
      date: today(), lastService: item.lastService || '', nextService: item.nextService || '', serviceInterval: item.serviceInterval || '', hours: item.hours || '', ts: Date.now(), files: [] }, extra || {});
    if(person.staff_id) e.staff_id = person.staff_id;
    return e;
  }
  // Start my day logs the PW Hours Start entry (with the truck mileage, if given) and checks out the gear. It never
  // files a truck inspection: managers do those weekly on the Truck Inspection page.
  // The saves, shared by this page and the React page (src/myday). A result line is [ok, parts]; parts are plain
  // strings and { b: text } for the bold bits. The PW Hours entry failing throws (nothing was saved); a tool that
  // couldn't be checked out is a failed line.
  function linesHtml(lines){ return lines.map(function(l){ return [l[0], l[1].map(function(x){ return typeof x === 'string' ? esc(x) : '<strong>' + esc(x.b) + '</strong>'; }).join('')]; }); }
  async function saveStart(o){
    var person = o.person, t = o.truck, n = num(o.hours), mil = window.HQMaint ? HQMaint.parseMileage(o.miles || '') : null;
    var lines = [], failed = false, t0 = Date.now();
    var pwId = HubDB.newId();
    var pw = { id: pwId, type: 'Start', truck: t, employee: person.employee, start: n, end: null, notes: 'Start my day' + (o.notes ? ', ' + String(o.notes).trim() : ''), date: today(), ts: Date.now() };
    if(person.staff_id) pw.staff_id = person.staff_id;
    if(mil) pw.mileage = mil;
    await HubDB.put('hub_pw_logs', pwId, pw);
    lines.push([true, ['Start hours logged: ', { b: fmtH(n) + ' h' }, ' on ' + t]]);
    if(mil) lines.push([true, ['Truck mileage: ', { b: HQMaint.miles(mil) + ' mi' }]]);
    var inv = inventory();
    for(var i = 0; i < (o.gear || []).length; i++){
      var tag = o.gear[i], item = inv[tag]; if(!item) continue;
      try{
        await assetSaveEntry(gearEvent('Check Out', item, { status: 'Checked Out', condition: item.condition || 'Good', goingOn: t, notes: 'Start my day, ' + t }, person));
        lines.push([true, ['Checked out ' + (item.asset || tag) + ' (' + tag + ')']]);
      }catch(e){ failed = true; lines.push([false, ['Couldn’t check out ' + tag + ': ' + e.message]]); }
    }
    return { lines: lines, failed: failed, offline: !!(window.HQOutbox && HQOutbox.queuedSince(t0)), pw: pw };
  }
  async function saveEnd(o){
    var person = o.person, t = o.truck, n = num(o.hours), s = startToday(t), t0 = Date.now(), lines = [];
    var pwId = HubDB.newId();
    var pw = { id: pwId, type: 'End', truck: t, employee: person.employee, start: null, end: n, notes: 'End my day' + (o.notes ? ', ' + String(o.notes).trim() : ''), date: today(), ts: Date.now() };
    if(person.staff_id) pw.staff_id = person.staff_id;
    await HubDB.put('hub_pw_logs', pwId, pw);
    lines.push([true, ['End hours logged: ', { b: fmtH(n) + ' h' }].concat(s ? [', used ', { b: fmtH(n - num(s.start)) + ' h' }, ' today'] : [])]);
    (o.gearDone || []).forEach(function(g){ lines.push([true, [g.act === 'truck' ? 'Left ' + g.name + ' on ' + g.truck : 'Returned ' + g.name + (g.cond && g.cond !== 'Good' ? ' (' + g.cond + ')' : '')]]); });
    var still = myGear(person), you = !person.staff_id || person.staff_id === me().uid;
    lines.push(still.length ? [false, ['Still checked out to ' + (you ? 'you' : person.employee) + ': ' + still.map(function(i){ return i.asset || i.tag; }).join(', ')]] : [true, ['All your gear is returned']]);
    return { lines: lines, failed: false, offline: !!(window.HQOutbox && HQOutbox.queuedSince(t0)), pw: pw };
  }
  // One tool at End my day: Return it (a Check In with its condition) or leave it on the truck (Assign Truck).
  async function saveGear(o){
    var person = o.person, item = myGear(person).filter(function(i){ return i.tag === o.tag; })[0], t = o.truck, cond = o.cond || 'Good';
    if(!item) throw new Error('That tool is no longer checked out');
    if(o.act === 'truck'){
      if(!t) throw new Error('Pick the truck first');
      await assetSaveEntry(gearEvent('Assign Truck', item, { status: 'On Truck', truck: t, employee: '', condition: item.condition || 'Good', notes: 'Left on ' + t + ' at end of day by ' + person.employee }, person));
    }else{
      var bad = cond !== 'Good' || item.status === 'Needs Repair';
      await assetSaveEntry(gearEvent('Check In', item, { status: bad ? 'Needs Repair' : 'Available', condition: cond === 'Good' && item.status === 'Needs Repair' ? (item.condition || 'Damaged') : cond, notes: 'End my day, ' + (t || '') }, person));
    }
    return { tag: o.tag, name: item.asset || item.tag, act: o.act, truck: t, cond: cond };
  }
  window.foStartSubmit = async function(){
    var t = chosenTruck(), n = num(FO.hours);
    if(!t || !isFinite(n) || n < 0){ hhToast('Truck and engine hours are needed.', 'error'); return; }
    if(n > HOURS_MAX){ hhToast('That reading looks too high. Check the hour meter and enter it again.', 'error'); FO.step = 2; render(); return; }
    if(FO.truck !== '__other' && truckState(t).shop){ hhToast(t + ' is out of service. Pick another truck.', 'error'); FO.step = 1; render(); return; }
    var btn = document.getElementById('fo-submit'); if(btn){ btn.disabled = true; btn.innerHTML = 'Saving…'; }
    var t0 = Date.now(), r;
    try{ r = await saveStart({ person: FO.person, truck: t, hours: FO.hours, miles: FO.miles, notes: FO.notes, gear: selectedGear() }); }
    catch(e){ if(btn){ btn.disabled = false; render(); } alert('Couldn’t save the start hours: ' + e.message); return; }
    FO.done = resultHtml(r.failed ? 'warn' : 'ok', r.failed ? 'Day started, with problems' : 'You’re set for the day', linesHtml(r.lines), offlineNote(t0));
    render(); refreshAfterSave();
    if(!r.failed && window.hhConfetti) window.hhConfetti(document.querySelector('.fo-result-ic'));
  };
  window.foEndSubmit = async function(){
    var t = chosenTruck(), n = num(FO.hours), s = startToday(t);
    if(!t || !isFinite(n) || n < 0){ hhToast('Truck and engine hours are needed.', 'error'); return; }
    if(s && n < num(s.start)){ hhToast('Ending hours are lower than today’s start. Check the meter.', 'error'); return; }
    var btn = document.getElementById('fo-submit'); if(btn){ btn.disabled = true; btn.innerHTML = 'Saving…'; }
    var t0 = Date.now(), r;
    try{ r = await saveEnd({ person: FO.person, truck: t, hours: FO.hours, notes: FO.notes, gearDone: FO.gearDone }); }
    catch(e){ if(btn){ btn.disabled = false; render(); } alert('Couldn’t save the end hours: ' + e.message); return; }
    FO.done = resultHtml(r.failed ? 'warn' : 'ok', r.failed ? 'Day ended, with problems' : 'Day ended', linesHtml(r.lines), offlineNote(t0));
    render(); refreshAfterSave();
    if(!r.failed && window.hhConfetti) window.hhConfetti(document.querySelector('.fo-result-ic'));
  };
  function refreshAfterSave(){
    if(typeof hh51DashCache !== 'undefined') hh51DashCache.assetLogTs = 0;
    if(window.HQMaint) HQMaint.load(true).catch(function(){});
    if(typeof pwEntriesCache !== 'undefined') pwEntriesCache = null;
    if(typeof assetRender === 'function') assetRender().catch(function(){});
    loadData().catch(function(){});
  }
  if(window.HQField) HQField.onChange(function(){ var s = document.getElementById('myday'); if(s && s.classList.contains('active') && !FO.done && FO.loaded && !reactOn()) render(); });

  // For the React My Day page (src/myday): the data and the rules, read after load(). Person = { employee, staff_id }.
  window.foApi = {
    load: function(){ return loadData().then(function(){ return { pw: FO.pw, insp: FO.insp }; }); },
    insp: function(){ return FO.insp; },
    loaded: function(){ return FO.loaded; },
    trucks: trucks, truckState: truckState, lastReading: lastReading, startToday: startToday, openShift: openShift,
    onTruck: onTruck, availableGear: availableGear, myGear: myGear, inventory: inventory, usual: usual, location: toolLocation,
    readings: function(t){ return F() ? F().readings(FO.pw, FO.insp, t) : []; },
    plate: plateOf, groupOf: groupOf, GROUPS: GROUPS, HOURS_MAX: HOURS_MAX, isMgr: isMgr,
    mine: function(rec, person){ return mine(rec, person); },
    saveStart: saveStart, saveEnd: saveEnd, saveGear: saveGear, refresh: refreshAfterSave
  };
  // The React page could not load: draw this page after all.
  window.foStartLegacy = function(){ var s = document.getElementById('myday'); if(s && s.classList.contains('active')) init(pendingMode); };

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
      // The React Equipment page (src/assets) opens the tool in its own sheet.
      if(document.documentElement.classList.contains('hq-rassets') && typeof window.hqAssetsQr === 'function') window.hqAssetsQr(tag);
      else openSheet(tag);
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
  function renderSheet(showDamage){
    var d = sheetEl(), real = resolveTag(qrTag), item = real ? inventory()[real] : null, u = me();
    var head = '<div class="sa-dialog-head"><h5 id="fo-qr-title">' + (item ? esc(item.asset || 'Asset') : 'Asset not found') + '</h5><button type="button" class="m-icon-btn" aria-label="Close" onclick="foCloseSheet()">' + ic('x', 22) + '</button></div>';
    if(!item){
      d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="fo-qr-title">' + head + '<div class="sa-dialog-body"><div class="fo-qr-unknown">' + ic('qr-code', 40) +
        '<p>We couldn’t find an asset tagged <strong>' + esc(qrTag) + '</strong>.</p><p class="sa-help">The sticker may be from an asset that was renamed or retired. Search for it in Assets, or ask a manager to register it.</p></div>' +
        '<div class="fo-dialog-actions"><button type="button" class="btn-secondary" onclick="foCloseSheet()">Close</button><button type="button" class="btn-primary" onclick="foCloseSheet();var s=document.getElementById(\'asset-search\');if(s){s.value=\'' + esc(qrTag).replace(/'/g, '') + '\';if(typeof assetTab===\'function\')assetTab(\'inventory\');assetRenderInventory();}">Search assets</button></div></div></div>';
      return;
    }
    qrTag = real;
    var cat = saCatIcon(item.category), out = item.status === 'Checked Out' || (item.status === 'Needs Repair' && !!item.employee), withMe = out && norm(item.employee) === norm(u.username), retired = item.status === 'Retired';
    var body = '<div class="fo-qr-head"><span class="sa-avatar fo-qr-av ' + cat[1] + '">' + ic(cat[0], 30) + '</span><div><strong>' + esc(item.asset || item.tag) + '</strong><span>' + esc(item.tag) + ', ' + esc(item.category || 'Other') + '</span></div></div>' +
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
  // The scanned-sticker saves with no screen attached (the React Equipment page calls these too):
  //   foQrData.checkOut(tag) · foQrData.checkIn(tag) · foQrData.damage(tag, notes, files)
  // Each resolves to the saved event; a missing note throws an Error with .plain = true.
  function plain(m){ var e = new Error(m); e.plain = true; return e; }
  function qrItem(tag){ var t = resolveTag(String(tag || '').toUpperCase()), item = t ? inventory()[t] : null; if(!item) throw plain('That tool wasn’t found. Refresh and try again.'); return item; }
  window.foQrData = {
    resolve: resolveTag,
    checkOut: async function(tag){
      var item = qrItem(tag), prev = item.status === 'Checked Out' ? item.employee : '';
      var e = qrEvent('Check Out', item, { status: 'Checked Out', condition: item.condition || 'Good', notes: 'Scanned QR' + (prev ? ', taken over from ' + prev : '') });
      await assetSaveEntry(e); return e;
    },
    checkIn: async function(tag){
      var item = qrItem(tag), broken = item.status === 'Needs Repair';
      var e = qrEvent('Check In', item, { status: broken ? 'Needs Repair' : 'Available', condition: broken ? (item.condition || 'Damaged') : (item.condition && !/repair|damaged|missing/i.test(item.condition) ? item.condition : 'Good'), employee: item.employee || me().username, notes: 'Scanned QR' + (norm(item.employee) !== norm(me().username) ? ', checked in by ' + me().username : '') });
      await assetSaveEntry(e); return e;
    },
    damage: async function(tag, notes, files){
      var item = qrItem(tag); notes = String(notes || '').trim();
      if(!notes) throw plain('Say what’s wrong so it can be fixed.');
      var id = HubDB.newId(), up = files && files.length ? await assetUploadList(files, id, item.tag) : [];
      var e = qrEvent('Maintenance', item, { id: id, status: 'Needs Repair', condition: 'Damaged', notes: 'Damage reported: ' + notes, files: up, employee: item.employee || me().username, damageReport: true });
      await assetSaveEntry(e); return e;
    }
  };
  window.foQrCheckOut = async function(){
    var item = inventory()[qrTag]; if(!item) return;
    try{ await window.foQrData.checkOut(qrTag); }
    catch(e){ alert('Couldn’t check it out: ' + e.message); return; }
    await afterQr((item.asset || item.tag) + ' checked out to you');
  };
  window.foQrCheckIn = async function(){
    var item = inventory()[qrTag]; if(!item) return;
    try{ await window.foQrData.checkIn(qrTag); }
    catch(e){ alert('Couldn’t check it in: ' + e.message); return; }
    await afterQr((item.asset || item.tag) + ' checked in');
  };
  window.foQrReportDamage = async function(){
    var item = inventory()[qrTag]; if(!item) return;
    var notes = ((document.getElementById('fo-dmg-notes') || {}).value || '').trim();
    if(!notes){ alert('Say what’s wrong so it can be fixed.'); return; }
    var input = document.getElementById('fo-dmg-photo'), files = input && input.files ? Array.from(input.files) : [];
    var prog = document.getElementById('fo-dmg-progress'); if(prog && files.length) prog.textContent = 'Uploading…';
    try{ await window.foQrData.damage(qrTag, notes, files); }
    catch(e){ if(prog) prog.textContent = ''; alert('Couldn’t save the report: ' + e.message); return; }
    if(prog) prog.textContent = '';
    await afterQr('Damage reported for ' + (item.asset || item.tag));
  };

  remember();
  window.addEventListener('hashchange', function(){ if(remember()) handleQr(); });
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(handleQr, 400); };
  // Already signed in when the page opened (or the sign-in hook ran earlier): keep checking until handled.
  var tries = 0, poll = setInterval(function(){ if(!pendingTag() || ++tries > 600){ if(!pendingTag()) clearInterval(poll); return; } handleQr(); }, 700);
})();
