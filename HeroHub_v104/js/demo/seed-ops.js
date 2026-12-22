// Demo mode: sample operations data (guest demo plan Task 7): Time Off, Truck Inspections / Repairs / Maintenance,
// Tools & Equipment (asset log, supplies, equipment requests), product stock, Forms and what My Day reads.
// Registers one seeder and the rpcs this area calls (hub_team_time_off, hub_time_off_cancel, hub_equip_request_*,
// hub_stock_adjust and hub_stock_topup when the products seed has not already registered them).
(function(root){
  var D = root.HQDemo;
  if(!D) return;

  // The built-in pre-trip checklist (js/app.js TRUCK_CHECKS): label, must pass.
  var CHECKS = [['Oil checked', 0], ['Tires inspected', 1], ['Lights working', 1], ['Water tank / hoses ready', 0], ['Surface cleaner / reels ready', 0], ['Fuel checked', 0]];
  var DEFAULT_TRUCKS = [
    ['Truck 1', '2022 Ford F-250', 'pickup', 'HQD-1041'], ['Truck 2', '2021 Ford F-350', 'pickup', 'HQD-2217'], ['Truck 3', '2023 Ram 2500', 'pickup', 'HQD-3380'],
    ['Truck 4', '2020 Chevrolet Silverado 2500', 'pickup', 'HQD-4452'], ['Truck 5', '2022 Ford Transit 250', 'van', 'HQD-5106'], ['Truck 6', '2019 Ford F-250', 'pickup', 'HQD-6623'],
    ['Truck 7', '2023 Toyota Tundra', 'pickup', 'HQD-7094'], ['Truck 8', '2021 Ram ProMaster 2500', 'van', 'HQD-8315'], ['Truck 9', '2024 Ford F-150', 'pickup', 'HQD-9578']];
  var NO_SIG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

  function seedOps(ctx){
    var store = ctx.store, techs = ctx.techs, staff = ctx.staff, rnd = ctx.rnd, nowMs = ctx.now.getTime();
    // The truck list is the one the people seed saved in hub_content (truck.fleet); without it the built-in list is saved here.
    var fleetRow = (store.hub_content || []).filter(function(r){ return r.id === 'truck.fleet'; })[0];
    var TRUCKS = fleetRow && fleetRow.data && fleetRow.data.trucks && fleetRow.data.trucks.length
      ? fleetRow.data.trucks.map(function(t){ return [t.name, t.model || '', t.kind || 'pickup', t.plate || '']; }) : DEFAULT_TRUCKS;
    function named(n){ return staff.filter(function(s){ return s.display_name === n; })[0]; }
    var jordan = named('Jordan Avery') || ctx.manager, casey = named('Casey Morgan') || jordan, riley = named('Riley Nguyen') || jordan;
    function tech(i){ return techs[i % Math.max(1, techs.length)] || jordan; }
    // Times never land in the future (a row for 'today' at 4 pm made at 9 am would).
    function at(n, hour){ return new Date(Math.min(Date.parse(ctx.iso(n, hour)), nowMs)).toISOString(); }
    function ts(n, hour){ return Date.parse(at(n, hour)); }
    function add(table, id, data, by, at, extra){
      var r = { id: id, data: data, created_by: by ? by.user_id : null, created_by_name: by ? by.display_name : '', created_at: at };
      if(extra) Object.keys(extra).forEach(function(k){ r[k] = extra[k]; });
      (store[table] = store[table] || []).push(r);
      return r;
    }
    function dow(n){ return new Date(ctx.now.getFullYear(), ctx.now.getMonth(), ctx.now.getDate() + n).getDay(); }
    function nextWeekday(n){ while(dow(n) === 0 || dow(n) === 6) n++; return n; }
    function lastWeekday(n){ while(dow(n) === 0 || dow(n) === 6) n--; return n; }
    // n weekday date keys starting on or after day offset `from`
    function weekdays(from, n){ var out = [], o = nextWeekday(from); while(out.length < n){ if(dow(o) !== 0 && dow(o) !== 6) out.push(ctx.day(o)); o++; } return out; }
    function slug(s){ return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
    function addMonthsKey(key, n){
      var y = +key.slice(0, 4), m = +key.slice(5, 7) - 1 + n, d = +key.slice(8, 10);
      y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
      var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      return y + '-' + String(m + 1).padStart(2, '0') + '-' + String(Math.min(d, last)).padStart(2, '0');
    }

    // ---------- Time off ----------
    function request(id, who, kind, dates, status, opts){
      opts = opts || {};
      var data = { staff_id: who.user_id, employee: who.display_name, dates: dates, date: dates[0], hours: dates.length * 8, note: opts.note || '', kind: kind, flags: opts.flags || [] };
      if(opts.sick){ data.type = 'sick'; data.usePto = false; delete data.kind; }
      if(status !== 'pending'){ data.managerNote = opts.managerNote || ''; data.decidedBy = (opts.by || casey).display_name; data.decidedAt = ts(opts.decided != null ? opts.decided : -2, 10); }
      add('hub_time_off_requests', id, data, who, at(opts.submitted != null ? opts.submitted : -6, 9), { status: status });
    }
    var a = tech(0), b = tech(1), c = tech(2), d3 = tech(3), e = tech(4), f = tech(5), g = tech(6), h = tech(7), i9 = tech(8);
    request('to-1', c, 'vacation', weekdays(21, 3), 'pending', { note: 'Family trip to the lake. Flights are already booked.', submitted: -1 });
    request('to-2', f, 'appointment', weekdays(9, 1), 'pending', { note: 'Dentist at 2 pm, back for the afternoon route.', flags: ['short_notice'], submitted: 0 });
    request('to-3', h, 'personal', weekdays(12, 2), 'pending', { note: 'Moving into a new apartment.', flags: ['short_notice'], submitted: -2 });
    request('to-4', a, 'vacation', weekdays(35, 2), 'pending', { note: 'Long weekend away.', submitted: -3 });
    request('to-5', b, 'vacation', weekdays(30, 5), 'approved', { note: 'Week at the beach with family.', managerNote: 'Enjoy it. Coverage is set.', submitted: -20, decided: -18 });
    request('to-6', a, 'personal', weekdays(18, 1), 'approved', { note: 'Car registration appointment.', managerNote: 'Approved.', submitted: -10, decided: -9 });
    request('to-7', g, 'vacation', weekdays(0, 2), 'approved', { note: 'Out of town for a wedding.', managerNote: 'Have fun.', submitted: -25, decided: -22 });
    request('to-8', e, 'vacation', weekdays(-20, 3), 'approved', { note: 'Fishing trip.', managerNote: 'Approved.', submitted: -40, decided: -38 });
    request('to-9', i9, 'personal', weekdays(-9, 1), 'approved', { note: 'Kid\'s school event.', managerNote: 'Approved.', submitted: -16, decided: -14 });
    request('to-10', i9, 'vacation', weekdays(-5, 1), 'denied', { note: 'Need a day to catch up at home.', managerNote: 'Two techs are already off that day. Can you do the following Monday instead?', submitted: -12, decided: -10 });
    request('to-11', f, 'personal', [ctx.day(lastWeekday(-3))], 'approved', { sick: true, note: 'Out sick.', managerNote: 'Feel better.', submitted: -3, decided: -3 });
    request('to-12', riley, 'vacation', weekdays(45, 4), 'approved', { note: 'Holiday trip.', managerNote: 'Approved.', submitted: -8, decided: -6 });
    request('to-13', jordan, 'vacation', weekdays(50, 3), 'approved', { note: 'Family visit.', managerNote: 'Approved.', by: jordan, submitted: -14, decided: -14 });
    // A manager's own request: only an admin (Jordan, the demo's manager persona) can approve it.
    request('to-14', casey, 'personal', weekdays(26, 1), 'pending', { note: 'Appointment.', submitted: -1 });
    staff.forEach(function(s, k){
      var annual = s.role === 'field' ? [40, 40, 80, 80, 40, 40, 40, 40, 40][k % 9] : (s.role === 'sales' ? 80 : 120);
      add('hub_time_off_balances', s.user_id, { staff_id: s.user_id, employee: s.display_name, annualHours: annual, updatedAt: ts(-60, 9), updatedBy: jordan.display_name }, jordan, at(-60, 9));
    });

    // ---------- Trucks: the fleet list and the pre-trip checklist live in hub_content ----------
    store.hub_content = store.hub_content || [];
    if(!store.hub_content.some(function(r){ return r.id === 'truck.fleet'; })){
      add('hub_content', 'truck.fleet', { trucks: TRUCKS.map(function(t){ return { name: t[0], model: t[1], plate: t[3], kind: t[2], active: true }; }) }, jordan, at(-80, 9));
    }

    // ---------- Truck inspections: every truck on Monday for five weeks, a few with issues ----------
    var monOff = -((ctx.now.getDay() + 6) % 7), miles = [], inspIds = {}, curMiles = [];
    var GROUNDING = {}; CHECKS.forEach(function(x){ GROUNDING[x[0]] = !!x[1]; });
    // week:truck index -> what went wrong. resolved: the manager closed it out.
    var PROBLEMS = {
      '0:3': { fail: ['Lights working'], status: 'Out of Service', note: 'Left brake light is out and the lens is cracked.' },
      '0:1': { fail: ['Oil checked'], status: 'Needs Review', note: 'Oil is dark and a quart low. Topped it off, due for a change.' },
      '0:5': { fail: [], status: 'Needs Review', note: 'Small chip in the windshield, passenger side. Not spreading yet.' },
      '1:6': { fail: ['Fuel checked'], status: 'Resolved', note: 'Fuel gauge stuck on three quarters.', fix: 'Replaced the fuel sender fuse.' },
      '1:2': { fail: ['Tires inspected'], status: 'Resolved', was: 'Out of Service', note: 'Rear driver tire worn past the bars.', fix: 'New rear tire installed and balanced.' },
      '2:7': { fail: ['Water tank / hoses ready'], status: 'Resolved', note: 'Slow leak at the tank fitting.', fix: 'Replaced the fitting and clamp.' },
      '3:4': { fail: [], status: 'Resolved', note: 'Rattle from the ladder rack.', fix: 'Tightened the rack bolts.' }
    };
    var repairs = [];
    // Current engine hours and mileage: the newest PW Hours reading for the truck (people seed), else made-up figures.
    function readings(name, i){
      var best = null, bm = null;
      (store.hub_pw_logs || []).forEach(function(r){
        var x = r.data || {}; if(x.truck !== name) return;
        var v = x.type === 'End' ? x.end : x.start;
        if(v != null && (!best || x.ts > best.ts)) best = { ts: x.ts, v: +v };
        if(x.mileage && (!bm || x.ts > bm.ts)) bm = { ts: x.ts, v: +x.mileage };
      });
      return { hours: best ? best.v : 620 + i * 143, miles: bm ? bm.v : 38000 + i * 6400 + 1360 };
    }
    for(var w = 0; w < 5; w++){
      for(var i = 0; i < TRUCKS.length; i++){
        if(w === 0 && i === 8) continue; // Truck 9 has not been inspected this week yet
        var off = monOff - 7 * w;
        if(w === 0 && i === 6) off = Math.min(monOff + 1, 0); // inspected a day late
        var tk = TRUCKS[i][0], drv = tech(i), prob = PROBLEMS[w + ':' + i], n = i + 1;
        var failed = prob ? prob.fail : [];
        var rd = readings(tk, i), ago = -off;
        var hours = Math.round((rd.hours - ago * 3.6) * 10) / 10;
        var mi = Math.round(rd.miles - ago * 38 - rnd() * 10);
        curMiles[i] = rd.miles;
        var id = 'insp-t' + n + '-w' + w, when = ts(off, 6.5 + rnd() * 1.4);
        var ground = failed.filter(function(l){ return GROUNDING[l]; });
        var status = prob ? prob.status : 'Complete';
        var rec = { id: id, employee: drv.display_name, staff_id: drv.user_id, truck: tk, date: ctx.day(off), odometer: String(hours), hours: hours, mileage: mi,
          checks: CHECKS.map(function(x){ return x[0]; }).filter(function(l){ return failed.indexOf(l) < 0; }), failedItems: failed, groundingFailed: ground, grounded: ground.length > 0,
          status: status, notes: prob ? prob.note : '', issues: failed.map(function(l){ return { label: l, note: prob.note, files: [] }; }), source: 'form', ts: when, createdBy: drv.display_name };
        if(prob && (failed.length || prob.note)) rec.maintenanceEventId = 'insp-' + id;
        if(status === 'Resolved'){
          rec.previousStatus = prob.was || 'Needs Review'; rec.resolvedBy = casey.display_name; rec.resolvedById = casey.user_id;
          rec.resolvedAt = when + 2 * 864e5 + 3 * 36e5; rec.resolutionNote = prob.fix;
        }
        add('hub_truck_inspections', id, rec, drv, new Date(when).toISOString());
        inspIds[w + ':' + i] = rec;
        if(prob){
          // The failure shows in the asset log as a Maintenance entry for the truck (status Needs Repair when it grounds the truck).
          var open = status === 'Out of Service';
          assetEvent('insp-' + id, { type: 'Maintenance', status: ground.length ? 'Needs Repair' : 'Available', tag: tk.toUpperCase(), asset: tk, category: 'Vehicle', employee: drv.display_name, condition: ground.length ? 'Needs Repair' : 'Fair',
            notes: (ground.length ? 'Out of service after inspection. ' : 'Inspection follow-up. ') + (failed.length ? 'Failed: ' + failed.join(', ') + ' — ' : '') + prob.note, date: ctx.day(off), hours: String(hours), inspectionId: id, ts: when + 60e3 }, drv);
          if(status === 'Resolved' && prob.was === 'Out of Service'){
            assetEvent('insp-ok-' + id, { type: 'Maintenance', status: 'Available', backInService: true, tag: tk.toUpperCase(), asset: tk, category: 'Vehicle', condition: 'Good', notes: 'Back in service: ' + prob.fix, date: ctx.day(off + 3), inspectionId: id, ts: rec.resolvedAt }, casey);
          }
          // Each failed check is a repair: Reported -> Assigned -> Part ordered -> Fixed. A note-only inspection stays a "Reported" item.
          failed.forEach(function(label, k){
            var rep = { id: 'rp-' + id + '-' + k, truck: tk, label: label, must: !!GROUNDING[label], note: prob.note, files: [], inspectionId: id, status: 'reported',
              reportedBy: drv.display_name, reportedById: drv.user_id, reportedAt: when + 6e4, reportedDate: ctx.day(off),
              events: [{ step: 'reported', by: drv.display_name, byId: drv.user_id, at: when + 6e4 }] };
            function step(name, by, at, extra){ var ev = { step: name, by: by.display_name, byId: by.user_id, at: at }; Object.keys(extra || {}).forEach(function(x){ ev[x] = extra[x]; }); rep.events.push(ev); rep.status = name; }
            if(status === 'Resolved'){
              rep.ownerId = casey.user_id; rep.ownerName = casey.display_name; step('assigned', casey, when + 4 * 36e5, { owner: casey.display_name });
              step('fixed', casey, rec.resolvedAt, { note: prob.fix }); rep.fixedAt = rec.resolvedAt; rep.fixedBy = casey.display_name; rep.fixedById = casey.user_id;
            }else if(open){
              rep.ownerId = d3.user_id; rep.ownerName = d3.display_name; step('assigned', casey, when + 3 * 36e5, { owner: d3.display_name });
              rep.part = { part: 'Tail light assembly', vendor: 'Northline Auto Parts', expected: ctx.day(off + 4) };
              step('ordered', casey, when + 5 * 36e5, { note: 'Part ordered. Truck stays parked until it is in.' });
            }else{
              rep.ownerId = casey.user_id; rep.ownerName = casey.display_name; step('assigned', casey, when + 4 * 36e5, { owner: casey.display_name });
            }
            repairs.push([rep, drv, when]);
          });
        }
      }
    }
    repairs.forEach(function(x){ add('hub_truck_repairs', x[0].id, x[0], x[1], new Date(x[2] + 6e4).toISOString()); });

    // ---------- Truck maintenance schedule ----------
    var OIL_SINCE = [2100, 5350, 1200, 3300, 4750, 800, 2600, 3900, 1700];   // miles since the last oil change (Truck 2 overdue, Truck 5 due soon)
    var TIRE_SINCE = [7600, 3000, 2200, 5100, 1500, 4300, 7200, 2800, 6100];  // Truck 1 overdue, Truck 7 due soon
    var REG_DUE = [120, 200, 45, 9, 260, 300, 75, 150, 22];
    var INS_DUE = [90, 160, 60, 120, 200, 45, 100, -6, 150];
    var INSP_DUE = [60, 330, 150, 210, 90, 270, 120, 30, 300];
    TRUCKS.forEach(function(t, i){
      var cur = curMiles[i] || readings(t[0], i).miles, n = i + 1, by = casey;
      function history(d, m, cost, note){ return { date: ctx.day(d), miles: m, cost: cost, note: note, files: [], by: by.display_name, byId: by.user_id, at: ts(d, 14) }; }
      var oilAgo = Math.round(OIL_SINCE[i] / 5000 * 150) + 4, tireAgo = Math.round(TIRE_SINCE[i] / 7500 * 190) + 6;
      add('hub_truck_maintenance', 'mt-' + n + '-oil', { truck: t[0], name: 'Oil change', kind: 'interval', everyMiles: 5000, everyMonths: 6, lastDate: ctx.day(-oilAgo), lastMiles: cur - OIL_SINCE[i], lastAt: ts(-oilAgo, 14),
        history: [history(-oilAgo, cur - OIL_SINCE[i], 89.5, 'Synthetic oil and filter'), history(-oilAgo - 150, cur - OIL_SINCE[i] - 5000, 84, 'Synthetic oil and filter')] }, by, at(-oilAgo, 14));
      add('hub_truck_maintenance', 'mt-' + n + '-tires', { truck: t[0], name: 'Tire rotation', kind: 'interval', everyMiles: 7500, lastDate: ctx.day(-tireAgo), lastMiles: cur - TIRE_SINCE[i], lastAt: ts(-tireAgo, 14),
        history: [history(-tireAgo, cur - TIRE_SINCE[i], 45, 'Rotated and checked pressure')] }, by, at(-tireAgo, 14));
      add('hub_truck_maintenance', 'mt-' + n + '-reg', { truck: t[0], name: 'Registration', kind: 'date', everyMonths: 12, dueDate: ctx.day(REG_DUE[i]), lastDate: addMonthsKey(ctx.day(REG_DUE[i]), -12),
        history: [history(-(365 - REG_DUE[i]), null, 148, 'Renewed for a year')] }, by, at(-300, 14));
      add('hub_truck_maintenance', 'mt-' + n + '-ins', { truck: t[0], name: 'Insurance', kind: 'date', everyMonths: 6, dueDate: ctx.day(INS_DUE[i]), lastDate: addMonthsKey(ctx.day(INS_DUE[i]), -6),
        history: [history(-(180 - INS_DUE[i]), null, 612, 'Policy renewed')] }, by, at(-150, 14));
      add('hub_truck_maintenance', 'mt-' + n + '-insp', { truck: t[0], name: 'State inspection', kind: 'date', everyMonths: 12, dueDate: ctx.day(INSP_DUE[i]), lastDate: addMonthsKey(ctx.day(INSP_DUE[i]), -12),
        history: [history(-(365 - INSP_DUE[i]), null, 35, 'Passed')] }, by, at(-250, 14));
    });
    add('hub_truck_maintenance', 'mtm-TRUCK-5', { truck: 'Truck 5', kind: 'mileage', miles: (curMiles[4] || 60000) + 85, date: ctx.day(-1), at: ts(-1, 16), by: casey.display_name, byId: casey.user_id }, casey, at(-1, 16));

    // ---------- Tools & Equipment: the asset log ----------
    var evN = 0;
    function assetEvent(id, data, by){
      data.id = id; data.createdBy = by.display_name; data.files = data.files || [];
      add('hub_asset_events', id, data, by, new Date(data.ts).toISOString());
    }
    function ev(data, by){ assetEvent('ae-' + (++evN) + '-' + slug(data.tag || 'x'), data, by); }
    var TOOLS = [
      ['WC-1', 'Squeegee Kit 14 in', 'Squeegee', 'window'], ['WC-2', 'Squeegee Kit 18 in', 'Squeegee', 'window'], ['WC-3', 'Scrubber Pole Set', 'Scrubber', 'window'],
      ['WC-4', 'Tool Belt Set', 'Belt / BOAB', 'window'], ['WC-5', 'Tool Belt Set', 'Belt / BOAB', 'window'], ['WC-6', 'Water Fed Pole 30 ft', 'Water Fed Pole', 'window'],
      ['WC-7', 'Water Fed Pole 40 ft', 'Water Fed Pole', 'window'], ['WC-8', 'Pure Water Resin Tank 20 in', 'Water Fed Pole', 'window'],
      ['PW-1', 'Pressure Washer 4000 PSI', 'Pressure Washer', 'pw', { hours: '212', lastService: ctx.day(-70), nextService: ctx.day(10), serviceInterval: '100 hrs' }],
      ['PW-2', 'Pressure Washer 3500 PSI', 'Pressure Washer', 'pw', { hours: '388', lastService: ctx.day(-118), nextService: ctx.day(-4), serviceInterval: '100 hrs' }],
      ['PW-3', 'Surface Cleaner 20 in', 'Pressure Washer', 'pw'], ['PW-4', 'Hose Reel 150 ft', 'Pressure Washer', 'pw'], ['PW-5', 'Hose Reel 100 ft', 'Pressure Washer', 'pw'],
      ['GC-1', 'Gutter Vacuum Kit', 'Gutter Cleaning', 'gutter'], ['GC-2', 'Carbon Fiber Gutter Pole', 'Gutter Cleaning', 'gutter'], ['GC-3', 'Gutter Inspection Camera', 'Gutter Cleaning', 'gutter'],
      ['GG-1', 'Gutter Guard Install Kit', 'Gutter Guard', 'guard'], ['GG-2', 'Gutter Guard Cutter', 'Gutter Guard', 'guard'],
      ['TOOL-1', 'Extension Ladder 24 ft', 'Ladder', 'tool', { lastService: ctx.day(-40), nextService: ctx.day(140), serviceInterval: '6 months' }], ['TOOL-2', 'Extension Ladder 32 ft', 'Ladder', 'tool'], ['TOOL-3', 'Step Ladder 8 ft', 'Ladder', 'tool'],
      ['TOOL-4', 'Fall Protection Harness', 'Safety Gear', 'tool'], ['TOOL-5', 'Fall Protection Harness', 'Safety Gear', 'tool'], ['TOOL-6', 'Inspection Drone', 'Drone', 'tool', { lastService: ctx.day(-30), nextService: ctx.day(5), serviceInterval: '60 days' }],
      ['TOOL-7', 'Generator 3500W', 'Generator', 'tool', { hours: '96', lastService: ctx.day(-50), nextService: ctx.day(40), serviceInterval: '50 hrs' }], ['TOOL-8', 'Equipment Manual Binder', 'Manual / Document', 'tool'],
      ['TOOL-9', 'Extension Ladder 20 ft', 'Ladder', 'tool']
    ];
    TOOLS.forEach(function(t, k){
      var o = t[4] || {};
      ev({ type: 'New Asset', status: 'Available', tag: t[0], usedFor: t[3], asset: t[1], category: t[2], condition: 'New', notes: '', date: ctx.day(-90 + k), lastService: o.lastService || '', nextService: o.nextService || '', serviceInterval: o.serviceInterval || '', hours: o.hours || '', ts: ts(-90 + k, 9 + (k % 5) * 0.5) }, jordan);
    });
    TRUCKS.forEach(function(t, k){
      ev({ type: 'New Asset', status: 'Available', tag: t[0].toUpperCase(), usedFor: 'tool', asset: t[0], category: 'Truck / Vehicle', condition: 'Good', notes: t[1] + ', plate ' + t[3], date: ctx.day(-88), ts: ts(-88, 10 + k * 0.05) }, jordan);
    });
    // Earlier check-outs and returns, so the history has some depth.
    [[-24, -22, 'WC-3', 1], [-20, -19, 'GG-1', 4], [-17, -15, 'GC-3', 2], [-14, -13, 'TOOL-6', 3], [-11, -9, 'TOOL-7', 6], [-8, -7, 'GG-2', 4], [-6, -5, 'WC-8', 5], [-4, -3, 'TOOL-3', 7]].forEach(function(x){
      var who = tech(x[3]), asset = TOOLS.filter(function(t){ return t[0] === x[2]; })[0];
      ev({ type: 'Check Out', status: 'Checked Out', tag: x[2], asset: asset[1], employee: who.display_name, staff_id: who.user_id, condition: 'Good', notes: '', date: ctx.day(x[0]), ts: ts(x[0], 7.2) }, who);
      ev({ type: 'Check In', status: 'Available', tag: x[2], asset: asset[1], employee: who.display_name, staff_id: who.user_id, condition: 'Good', notes: '', date: ctx.day(x[1]), ts: ts(x[1], 16.4) }, who);
    });
    // Tools on a truck
    [['WC-4', 'Truck 1'], ['WC-5', 'Truck 2'], ['PW-4', 'Truck 3'], ['PW-5', 'Truck 4'], ['PW-1', 'Truck 3'], ['PW-3', 'Truck 3'], ['WC-7', 'Truck 5'], ['GC-2', 'Truck 6']].forEach(function(x, k){
      var asset = TOOLS.filter(function(t){ return t[0] === x[0]; })[0];
      ev({ type: 'Assign Truck', status: 'On Truck', tag: x[0], asset: asset[1], truck: x[1], condition: 'Good', notes: 'Stays on ' + x[1], date: ctx.day(-60 + k), ts: ts(-60 + k, 11) }, casey);
    });
    // Out now (the first tech holds two things, so the tech view has "my tools")
    [[0, 'WC-1', 0], [0, 'TOOL-1', 0], [1, 'WC-2', 0], [2, 'GC-1', -1], [2, 'TOOL-2', -1], [3, 'TOOL-4', -2], [4, 'TOOL-3', 0], [5, 'TOOL-6', -3]].forEach(function(x){
      var who = tech(x[0]), asset = TOOLS.filter(function(t){ return t[0] === x[1]; })[0];
      ev({ type: 'Check Out', status: 'Checked Out', tag: x[1], asset: asset[1], employee: who.display_name, staff_id: who.user_id, condition: 'Good', notes: '', date: ctx.day(x[2]), ts: ts(x[2], 6.9 + rnd() * 0.5) }, who);
    });
    // Needs repair, and one retired
    ev({ type: 'Check Out', status: 'Checked Out', tag: 'WC-6', asset: 'Water Fed Pole 30 ft', employee: tech(6).display_name, staff_id: tech(6).user_id, condition: 'Good', notes: '', date: ctx.day(-6), ts: ts(-6, 7) }, tech(6));
    ev({ type: 'Check In', status: 'Needs Repair', tag: 'WC-6', asset: 'Water Fed Pole 30 ft', employee: tech(6).display_name, staff_id: tech(6).user_id, condition: 'Damaged', notes: 'Top section binds and will not extend past 20 ft.', date: ctx.day(-5), ts: ts(-5, 16.2) }, tech(6));
    ev({ type: 'Maintenance', status: 'Needs Repair', tag: 'GC-3', asset: 'Gutter Inspection Camera', condition: 'Needs Repair', notes: 'Screen flickers when the cable bends.', date: ctx.day(-2), ts: ts(-2, 15) }, casey);
    ev({ type: 'Edit Asset', status: 'Retired', tag: 'TOOL-9', asset: 'Extension Ladder 20 ft', condition: 'Damaged', notes: 'Cracked rail. Taken out of use.', date: ctx.day(-12), ts: ts(-12, 10) }, jordan);

    // ---------- Supplies (asset log "Consumable" entries) ----------
    // restockAgo: days ago the shelf was refilled (a multiple of 3), null when it has not been in the last month.
    function supply(item, unit, cat, thr, par, final, vendor, restockAgo){
      var days = [], d, prev = null, rd = restockAgo == null ? null : -restockAgo, top = Math.round(par * 0.85), floor = Math.max(1, thr);
      for(d = -27; d <= 0; d += 3) days.push(d);
      days.forEach(function(day){
        var qty;
        if(rd == null) qty = par - (par - final) * ((day + 27) / 27);
        else if(day < rd) qty = top - (top - floor) * ((day + 27) / Math.max(1, rd + 24));
        else qty = par - (par - final) * ((day - rd) / -rd);
        qty = Math.max(0, Math.round(qty));
        if(day === 0) qty = final;
        var restock = rd != null && day === rd;
        if(restock) qty = par;
        ev({ type: 'Consumable', status: qty <= thr ? 'Needs Reorder' : 'Available', tag: 'CONSUMABLE', asset: item, item: item, unit: unit, qty: qty, threshold: thr, par: par, category: cat, vendor: vendor,
          notes: '', delta: prev == null ? 0 : qty - prev, note: restock ? 'Restocked' : '', date: ctx.day(day), ts: ts(day, 7.5 + (Math.abs(day) % 4) * 0.4) }, restock ? casey : tech(Math.abs(day) % 9));
        prev = qty;
      });
    }
    supply('Dish Soap Concentrate', 'gal', 'cleaning', 3, 10, 2, 'Sunbelt Supply', 15);
    supply('Sodium Hypochlorite 12.5%', 'gal', 'chemicals', 110, 275, 238, 'Sunbelt Supply', 12);
    supply('Oxalic Acid Brightener', 'bag', 'chemicals', 3, 12, 4, 'Sunbelt Supply', null);
    supply('Squeegee Rubber 14 in', 'box', 'cleaning', 2, 8, 6, 'Pro Window Supply', 21);
    supply('Microfiber Towels', 'bag', 'cleaning', 4, 12, 11, 'Pro Window Supply', 6);
    supply('Nitrile Gloves', 'box', 'ppe', 3, 10, 2, 'Pro Window Supply', 18);
    supply('Safety Glasses', 'each', 'ppe', 6, 24, 14, 'Northline Safety', 9);
    supply('Water Fed Pole Hose', 'roll', 'parts', 1, 4, 3, 'Pro Window Supply', 24);
    supply('Pressure Washer Nozzle Tips', 'each', 'parts', 4, 16, 6, 'Northline Safety', null);
    supply('Zip Ties 11 in', 'bag', 'other', 2, 8, 5, 'Northline Safety', 15);

    // ---------- Equipment requests ----------
    function eqr(id, who, by, job, jobOff, items, status, opts){
      opts = opts || {};
      (store.hub_equipment_requests = store.hub_equipment_requests || []).push({ id: id, assignee: who.user_id, assignee_name: who.display_name, created_by: by.user_id, created_by_name: by.display_name,
        items: items.map(function(x){ return { name: x[0], asset: x[1] || null, packed: !!x[2] }; }), job: job, job_date: ctx.day(jobOff), note: opts.note || '', status: status,
        seen_at: status === 'seen' ? at(opts.seenOff != null ? opts.seenOff : 0, 7.3) : null, reminded_at: opts.reminded ? at(jobOff - 1, 18.1) : null,
        created_at: at(opts.madeOff != null ? opts.madeOff : -1, 13.2) });
    }
    eqr('eq-1', tech(0), casey, 'Johnson HOA, 412 Oak St', 1, [['Extension Ladder 24 ft', 'TOOL-1', true], ['Water Fed Pole 40 ft', 'WC-7'], ['Drop cloths']], 'waiting', { note: 'Third floor windows on the back side.' });
    eqr('eq-2', tech(0), jordan, 'Brookside Dental, 88 Main St', 4, [['Gutter Vacuum Kit', 'GC-1'], ['Carbon Fiber Gutter Pole', 'GC-2']], 'waiting', { madeOff: 0 });
    eqr('eq-3', tech(1), casey, 'Maple Ridge Apartments', 0, [['Pressure Washer 4000 PSI', 'PW-1'], ['Surface Cleaner 20 in', 'PW-3'], ['Hose Reel 150 ft', 'PW-4']], 'waiting', { reminded: true, madeOff: -3, note: 'Two buildings, bring the long hose.' });
    eqr('eq-4', tech(2), casey, 'Carter Residence, 19 Birch Ln', 0, [['Inspection Drone', 'TOOL-6', true], ['Fall Protection Harness', 'TOOL-4', true]], 'seen', { seenOff: 0, madeOff: -2 });
    eqr('eq-5', tech(3), jordan, 'Lakeview Office Park', 2, [['Extension Ladder 32 ft', 'TOOL-2'], ['Squeegee Kit 18 in', 'WC-2'], ['Scrubber Pole Set', 'WC-3']], 'waiting', { madeOff: 0 });
    eqr('eq-6', tech(4), casey, 'Hartman Residence, 7 Cedar Ct', -3, [['Gutter Guard Install Kit', 'GG-1', true], ['Gutter Guard Cutter', 'GG-2', true]], 'seen', { seenOff: -4, madeOff: -6 });
    eqr('eq-7', tech(7), casey, 'Pine Street Bakery', -6, [['Step Ladder 8 ft', 'TOOL-3', true], ['Squeegee Kit 14 in', 'WC-1', true]], 'seen', { seenOff: -7, madeOff: -9 });
    eqr('eq-8', tech(5), jordan, 'Riverside Townhomes', 5, [['Generator 3500W', 'TOOL-7'], ['Pressure Washer 3500 PSI', 'PW-2']], 'waiting', { madeOff: 0, note: 'No outlets on site.' });

    // ---------- Product stock (needs the products from the money seed) ----------
    var products = (store.hub_products || []).map(function(p){ return p.data ? Object.assign({ id: p.id }, p.data) : p; }).filter(function(p){ return p && p.active !== false; });
    if(products.length && !(store.hub_stock || []).length){
      store.hub_stock = []; store.hub_stock_moves = [];
      var places = ['shop'].concat(TRUCKS.map(function(t){ return t[0]; }));
      products.forEach(function(p, k){
        var carry = +p.carry || 6, reorder = +p.reorder_at || 0, low = +p.low_at || 0;
        places.forEach(function(pl, j){
          var q;
          if(pl === 'shop') q = k % 3 === 0 ? Math.max(0, reorder - 1) : reorder * 3 + 12 + k * 3;
          else q = (j + k) % 5 === 0 ? Math.max(0, low - 1) : Math.max(0, carry - ((j * 2 + k) % 4));
          store.hub_stock.push({ id: p.id + '|' + pl, product_id: p.id, place: pl, qty: q, updated_at: at(-(j % 6), 8) });
        });
        for(var m = 0; m < 4; m++){
          var kind = m % 4, day = -(3 + m * 7 + k), tk = TRUCKS[(k + m) % TRUCKS.length][0], who = m % 2 ? casey : tech((k + m) % 9);
          var mv = { id: ctx.id(), product_id: p.id, qty: 2 + ((k + m) % 4), reason: '', upsell_id: null, actor: who.user_id, actor_name: who.display_name, at: at(day, 8 + m * 1.5) };
          if(kind === 0){ mv.from_place = null; mv.to_place = 'shop'; mv.qty = 12 + k * 2; mv.reason = 'Delivery came in'; }
          else if(kind === 1){ mv.from_place = 'shop'; mv.to_place = tk; mv.reason = 'Top-up'; }
          else if(kind === 2){ mv.from_place = tk; mv.to_place = null; mv.reason = 'Sold on a job'; }
          else { mv.from_place = tk; mv.to_place = null; mv.reason = 'Counted the shelf'; mv.qty = 1; }
          store.hub_stock_moves.push(mv);
        }
      });
    }

    // ---------- Forms ----------
    var T = [
      ['damage-waiver', 'Damage Waiver', 'Please read this before we start. It explains how we handle conditions that were already there before our visit.',
        'You are asking Window Hero Demo to clean the windows, screens, gutters or exterior surfaces at the service address above, as described by your technician. You confirm that you own the property or are allowed to approve this work.\n\nSome homes have conditions that make normal cleaning riskier, such as old window seals, fogged glass, torn screens or sashes that are painted shut. Please tell your technician about any problems you already know of before we start.\n\nWe will do the work with reasonable care and we are not responsible for damage that comes from a condition that was already there. We remain responsible for damage caused by our own negligence.\n\nBy signing, you confirm that you have read this form and agree to it.',
        { phone: true, email: true, notes: true, photos: true }, 2],
      ['form-gutter-guard', 'Gutter Guard Install Agreement', 'This agreement covers the gutter guard install at the address above.',
        'The guards are installed on the gutters as they are today. Gutters that are bent, loose or pulling away from the fascia may need repair before guards can go on, and any repair is quoted separately.\n\nThe guards carry a one year workmanship warranty from the install date. Debris that builds up on top of the guards is normal maintenance and is not covered.\n\nBy signing, you approve the install and agree to these terms.',
        { phone: true, email: true, notes: true, photos: false }, 1],
      ['form-pw-release', 'Pressure Washing Release', 'Please read this before we start washing.',
        'Pressure washing removes dirt and growth from surfaces. Older paint, loose mortar, wood siding and unsealed surfaces can loosen or mark during cleaning. Please point out anything fragile before we begin.\n\nWe will adjust pressure to the surface and take reasonable care. We are not responsible for surfaces that were already loose, peeling or damaged.\n\nBy signing, you confirm that you have read this release and agree to it.',
        { phone: true, email: false, notes: true, photos: true }, 1],
      ['form-spring-promo', 'Spring Promo Sign-Up', 'A short sign-up for the spring discount.', 'Sign here to lock in the spring window cleaning discount for this address.', { phone: true, email: true, notes: false, photos: false }, 1]
    ];
    T.forEach(function(t, k){
      var data = { title: t[1], intro: t[2], clause: t[3], fields: t[4], version: t[5], archived: t[0] === 'form-spring-promo', previous: t[5] > 1 ? [{ version: t[5] - 1, title: t[1], intro: t[2], clause: t[3], fields: t[4], savedAt: at(-70, 9), savedBy: jordan.display_name }] : [],
        updatedBy: jordan.display_name, updatedAt: at(-45 + k * 3, 10) };
      add('hub_form_templates', t[0], data, jordan, at(-80, 9));
    });
    function sigPng(seed){
      try{
        var cv = document.createElement('canvas'); cv.width = 300; cv.height = 90;
        var x = cv.getContext('2d'); x.strokeStyle = '#111c2d'; x.lineWidth = 3; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(12, 56);
        var amp = 18 + seed * 3, fq = 3.4 + seed * 0.45;
        for(var q = 0; q <= 70; q++){ x.lineTo(12 + q * 3.9, 50 - Math.sin(q / fq) * amp * (1 - q / 110) + (q % 5) * 1.4); }
        x.stroke(); x.beginPath(); x.moveTo(20, 72); x.lineTo(150 + seed * 9, 66); x.stroke();
        return cv.toDataURL('image/png');
      }catch(e){ return 'data:image/png;base64,' + NO_SIG; }
    }
    var CUST = [
      ['Marcus Bell', '214 Willow Creek Dr', '555-0141', 'marcus.bell@example.test', 'Back slider has a cloudy seal already.'],
      ['Priya Raman', '88 Harbor Rd', '555-0162', 'priya.raman@example.test', 'Two screens on the porch are bent.'],
      ['Evelyn Park', '1402 Sycamore Ct', '555-0119', '', 'Crack in the lower pane, front bedroom.'],
      ['Tom Hargrove', '37 Quarry Ln', '555-0187', 'tom.hargrove@example.test', ''],
      ['Nadia Flores', '905 Linden Ave, Unit 3', '555-0133', 'nadia.flores@example.test', 'Paint is peeling around the garage trim.'],
      ['Walter Simmons', '6 Pioneer Way', '555-0174', '', 'Sash on the upstairs hall window is painted shut.'],
      ['Grace Okafor', '519 Elm Terrace', '555-0126', 'grace.okafor@example.test', ''],
      ['Daniel Ruiz', '73 Mill Pond Rd', '555-0155', 'daniel.ruiz@example.test', 'Loose gutter bracket on the north side.'],
      ['Helen Whitaker', '2210 Ridgeview Blvd', '555-0108', '', 'Fogged glass between panes, kitchen window.'],
      ['Omar Haddad', '48 Aspen Hollow', '555-0191', 'omar.haddad@example.test', '']
    ];
    var PLAN = [[0, -1, 'damage-waiver'], [3, 0, 'damage-waiver'], [1, -2, 'form-gutter-guard'], [2, -3, 'damage-waiver'], [0, -6, 'form-pw-release'], [4, -8, 'damage-waiver'],
      [5, -11, 'damage-waiver'], [0, -14, 'damage-waiver'], [6, -19, 'form-gutter-guard'], [7, -24, 'damage-waiver']];
    PLAN.forEach(function(p, k){
      var cu = CUST[k], who = tech(p[0]), tpl = T.filter(function(t){ return t[0] === p[2]; })[0], day = p[1], id = 'fs-' + (k + 1);
      var when2 = at(day, 9.5 + (k % 5) * 1.1), void_ = k === 8;
      var photos = cu[4] && tpl[4].photos && k % 2 === 0 ? [{ path: who.user_id + '/' + id + '/1.jpg', label: cu[4].replace(/\.$/, ''), takenAt: when2 }] : [];
      var data = { id: id, templateId: tpl[0], templateTitle: tpl[1], templateVersion: tpl[5], intro: tpl[2], clause: tpl[3],
        fields: { customerName: cu[0], address: cu[1], phone: cu[2], email: cu[3], date: ctx.day(day), notes: cu[4] }, shownFields: tpl[4], photos: photos,
        agreeText: photos.length ? 'I have read this and agree the items shown were damaged before work began.' : 'I have read and agree to this form.', printedName: cu[0], signature: sigPng(k),
        agreed: true, signedAt: when2, collectedBy: who.display_name, collectedById: who.user_id, device: 'phone', status: void_ ? 'void' : 'signed' };
      if(void_){ data.voidReason = 'Wrong address on the form'; data.voidedBy = casey.display_name; data.voidedAt = at(day + 1, 11); }
      add('hub_form_submissions', id, data, who, when2);
    });
  }
  D.seeders.push(seedOps);

  // ---------- the database's time off rules (hub_private.time_off_rules; see the live migration
  // 20261213120000_timeoff_approval_rules): weekends dropped, an admin's filing approved at once, and only an admin
  // decides a manager's (or their own) request. ----------
  function isWeekend(k){ var p = String(k).split('-'); return /^\d{4}-\d{2}-\d{2}$/.test(k) && new Date(+p[0], +p[1] - 1, +p[2]).getDay() % 6 === 0; }
  function roleOf(ctx, uid){ var s = ctx.staff.filter(function(x){ return x.user_id === uid; })[0]; return s ? String(s.role || '') : ''; }
  D.beforeWrite = D.beforeWrite || {};
  D.beforeWrite.hub_time_off_requests = function(op, row, old, ctx){
    var me = ctx.me || {}, myRole = String(me.role || ''), d = row.data = row.data || {}, od = (old && old.data) || {};
    var sick = d.type === 'sick';
    if(!/^(admin|manager)$/.test(myRole)) d.staff_id = me.user_id;   // hub_set_subject: staff ask for themselves
    if(op === 'INSERT' || JSON.stringify(d.dates) !== JSON.stringify(od.dates) || d.date !== od.date){
      var ds = Array.isArray(d.dates) ? d.dates : (d.date ? [d.date] : []);
      var kept = ds.filter(function(k){ return !isWeekend(k); }).sort();
      if(ds.length && !kept.length) throw new Error('Time off is for weekdays only. Pick Monday to Friday.');
      if(kept.length < ds.length){ d.dates = kept; d.date = kept[0]; d.hours = Number(d.hours) === 0 ? 0 : kept.length * 8; }
    }
    if(op === 'INSERT'){
      if(row.status === 'approved' && !sick && myRole !== 'admin') throw new Error('new row violates row-level security policy for table "hub_time_off_requests"');
      if(myRole === 'admin' && row.status === 'pending' && !sick){
        row.status = 'approved';
        d.autoApproved = true; d.decidedBy = me.display_name || 'Admin'; d.decidedById = me.user_id; d.decidedAt = Date.now();
      }
      return;
    }
    if(row.status !== old.status && !sick && od.type !== 'sick' && myRole !== 'admin'){
      if(d.staff_id === me.user_id || od.staff_id === me.user_id) throw new Error('You can\'t approve or decline your own time off. An admin decides it.');
      if(/^(admin|manager)$/.test(roleOf(ctx, d.staff_id)) || /^(admin|manager)$/.test(roleOf(ctx, od.staff_id))) throw new Error('Only an admin can approve or decline a manager\'s time off.');
      if(myRole !== 'manager') throw new Error('Only managers and admins decide time off.');
    }
  };

  // ---------- rpcs ----------
  function rowData(r){ return r && r.data ? r.data : r || {}; }
  function personName(ctx, uid){ var s = ctx.staff.filter(function(x){ return x.user_id === uid; })[0]; return s ? s.display_name : ''; }

  // Who is off between two dates: approved time off and sick days (never reasons or sick flags), plus company holidays. Managers also see pending.
  D.rpcs.hub_team_time_off = function(args, ctx){
    var from = String((args && args.p_from) || '0000-00-00').slice(0, 10), to = String((args && args.p_to) || '9999-12-31').slice(0, 10);
    var mgr = /admin|manager/.test(String((ctx.me || {}).role || ''));
    var out = [];
    (ctx.store.hub_time_off_requests || []).forEach(function(r){
      var d = r.data || {}, st = r.status;
      if(!(st === 'approved' || (mgr && st === 'pending'))) return;
      var dates = (Array.isArray(d.dates) ? d.dates : (d.date ? [d.date] : [])).filter(function(k){ return k >= from && k <= to; });
      if(dates.length) out.push({ ref: r.id, staff_id: d.staff_id || null, name: personName(ctx, d.staff_id) || d.employee || 'Someone', kind: 'off', status: st === 'pending' ? 'pending' : 'approved', dates: dates });
    });
    (ctx.store.hub_calendar_events || []).forEach(function(r){
      var d = rowData(r);
      if(String(d.type || '').toLowerCase() === 'holiday' && d.date >= from && d.date <= to) out.push({ ref: r.id, staff_id: null, name: d.title || 'Company holiday', kind: 'holiday', status: 'approved', dates: [d.date] });
    });
    return out;
  };
  // A person withdraws a request that is still pending. false when it was already decided (or is gone).
  D.rpcs.hub_time_off_cancel = function(args, ctx){
    var rows = ctx.store.hub_time_off_requests || [], i = rows.findIndex(function(r){ return r.id === (args && args.p_id); });
    if(i < 0 || rows[i].status !== 'pending') return false;
    var gone = rows.splice(i, 1)[0];
    D.emit('hub_time_off_requests', 'DELETE', null, gone);
    return true;
  };

  function eqRow(ctx, id){
    var r = (ctx.store.hub_equipment_requests || []).filter(function(x){ return x.id === id; })[0];
    if(!r) throw new Error('That request wasn\'t found.');
    return r;
  }
  function eqChanged(r, old){ D.emit('hub_equipment_requests', 'UPDATE', r, old); }
  function clone(v){ return JSON.parse(JSON.stringify(v)); }
  D.rpcs.hub_equip_request_ack = function(args, ctx){
    var r = eqRow(ctx, args.p_id), old = clone(r);
    r.status = 'seen'; r.seen_at = new Date().toISOString(); eqChanged(r, old); return true;
  };
  D.rpcs.hub_equip_request_pack = function(args, ctx){
    var r = eqRow(ctx, args.p_id), old = clone(r), it = r.items[args.p_index];
    if(!it) throw new Error('That item wasn\'t found.');
    it.packed = !!args.p_packed; eqChanged(r, old); return true;
  };
  D.rpcs.hub_equip_request_cancel = function(args, ctx){
    var r = eqRow(ctx, args.p_id), old = clone(r);
    if(args.p_undo){ r.status = r.seen_at ? 'seen' : 'waiting'; } else r.status = 'cancelled';
    eqChanged(r, old); return true;
  };
  D.rpcs.hub_equip_request_update = function(args, ctx){
    var r = eqRow(ctx, args.p_id), old = clone(r);
    r.items = (args.p_items || []).map(function(x){ return { name: x.name, asset: x.asset || null, packed: !!x.packed }; });
    r.job = args.p_job; r.job_date = args.p_date; r.note = args.p_note || ''; eqChanged(r, old); return true;
  };
  D.rpcs.hub_equip_request_create = function(args, ctx){
    var ids = [], rows = ctx.store.hub_equipment_requests = ctx.store.hub_equipment_requests || [];
    (args.p_assignees || []).forEach(function(uid){
      var row = { id: ctx.id(), assignee: uid, assignee_name: personName(ctx, uid) || 'Someone', created_by: ctx.me.user_id, created_by_name: ctx.me.display_name || 'A manager',
        items: (args.p_items || []).map(function(x){ return { name: x.name, asset: x.asset || null, packed: !!x.packed }; }), job: args.p_job, job_date: args.p_date, note: args.p_note || '',
        status: 'waiting', seen_at: null, reminded_at: null, created_at: new Date().toISOString() };
      rows.push(row); ids.push(row.id); D.emit('hub_equipment_requests', 'INSERT', row, null);
    });
    return ids;
  };

  // Product stock. The money seed owns hub_products; these are only registered when it has not done so.
  function stockRow(store, pid, place){
    var rows = store.hub_stock = store.hub_stock || [];
    var r = rows.filter(function(x){ return x.product_id === pid && String(x.place).toLowerCase() === String(place).toLowerCase(); })[0];
    if(!r){ r = { id: pid + '|' + place, product_id: pid, place: place, qty: 0, updated_at: new Date().toISOString() }; rows.push(r); }
    return r;
  }
  function addMove(ctx, m){
    var rows = ctx.store.hub_stock_moves = ctx.store.hub_stock_moves || [];
    var row = Object.assign({ id: ctx.id(), upsell_id: null, actor: ctx.me.user_id, actor_name: ctx.me.display_name || '', at: new Date().toISOString() }, m);
    rows.unshift(row); D.emit('hub_stock_moves', 'INSERT', row, null);
  }
  if(!D.rpcs.hub_stock_adjust) D.rpcs.hub_stock_adjust = function(args, ctx){
    var place = String(args.p_place || '').toLowerCase() === 'shop' ? 'shop' : args.p_place, r = stockRow(ctx.store, args.p_product, place), have = +r.qty || 0, want = Math.max(0, Math.floor(+args.p_qty || 0));
    r.qty = want; r.updated_at = new Date().toISOString(); D.emit('hub_stock', 'UPDATE', r, null);
    if(want !== have) addMove(ctx, { product_id: args.p_product, from_place: want < have ? place : null, to_place: want > have ? place : null, qty: Math.abs(want - have), reason: args.p_reason || '' });
    return want;
  };
  if(!D.rpcs.hub_stock_topup) D.rpcs.hub_stock_topup = function(args, ctx){
    var truck = args.p_truck, out = [];
    (ctx.store.hub_products || []).map(rowData).forEach(function(p){
      if(p.active === false) return;
      var id = p.id || '', tr = stockRow(ctx.store, id, truck), shop = stockRow(ctx.store, id, 'shop'), need = Math.max(0, (+p.carry || 0) - tr.qty), moved = Math.min(need, shop.qty);
      if(!need) return;
      tr.qty += moved; shop.qty -= moved;
      if(moved) addMove(ctx, { product_id: id, from_place: 'shop', to_place: truck, qty: moved, reason: 'Top-up' });
      out.push({ product_id: id, moved: moved, missing: need - moved });
    });
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
