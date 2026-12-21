// Demo mode: sample data and rpcs for Checks, Touch-Ups, Upsells, Products, Bids, Residential Quotes and Reports
// (guest demo plan Task 6). Every date is relative to ctx.now; every name comes from the sample crew (ctx.staff).
(function(root){
  var D = root.HQDemo;
  if(!D) return;

  // ---------- small helpers ----------
  function mulberry(seed){
    return function(){
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function clone(x){ return x === undefined ? x : JSON.parse(JSON.stringify(x)); }
  function round(n, to){ return Math.round(n / to) * to; }
  function cents(n){ return Math.round((Number(n) || 0) * 100) / 100; }
  function tbl(ctx, t){ return ctx.store[t] || (ctx.store[t] = []); }
  function find(ctx, t, id){ var l = tbl(ctx, t); for(var i = 0; i < l.length; i++) if(String(l[i].id) === String(id)) return l[i]; return null; }
  function monthKey(y, m){ var d = new Date(y, m, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }

  // A row for the live store: fills id, created_by(+name) and created_at the way the database does.
  function stamp(ctx, row){
    var me = ctx.me || {};
    if(row.id == null) row.id = ctx.id();
    if(!row.created_at) row.created_at = new Date().toISOString();
    if(row.created_by === undefined) row.created_by = me.user_id || null;
    if(row.created_by_name === undefined) row.created_by_name = me.display_name || '';
    return row;
  }
  function add(ctx, t, row){ tbl(ctx, t).push(row); D.emit(t, 'INSERT', row, null); return row; }
  function change(t, row, fn){ var old = clone(row); fn(row); D.emit(t, 'UPDATE', row, old); return row; }
  function drop(ctx, t, id){
    var l = tbl(ctx, t);
    for(var i = 0; i < l.length; i++) if(String(l[i].id) === String(id)){ var gone = l.splice(i, 1)[0]; D.emit(t, 'DELETE', null, gone); return gone; }
    return null;
  }
  function person(s){ return s ? { id: s.user_id, name: s.display_name } : { id: null, name: '' }; }

  // ---------- fake customers ----------
  var FIRST = ['Hannah', 'Greg', 'Priya', 'Tom', 'Ellen', 'Rob', 'Nina', 'Owen', 'Lucy', 'Ken', 'Marcy', 'Derek', 'Sofia', 'Wes', 'Tanya', 'Paul', 'Joyce', 'Ian', 'Rosa', 'Neil', 'Beth', 'Cal', 'Dina', 'Eli', 'Faye', 'Glen', 'Hope', 'Ivan', 'June', 'Karl'];
  var LAST = ['Cole', 'Lawson', 'Nair', 'Becker', 'Marsh', 'Finley', 'Vargas', 'Pratt', 'Hale', 'Ito', 'Norris', 'Quinn', 'Reyes', 'Shaw', 'Tran', 'Underwood', 'Voss', 'Wallace', 'Yates', 'Zimmer', 'Abbott', 'Barnes', 'Craig', 'Doyle', 'Ellis', 'Frost', 'Grant', 'Hayes'];
  var STREETS = ['Maple Ridge Dr', 'Oak Hollow Ln', 'Sunset Lake Rd', 'Briar Creek Way', 'Cedar Park Ct', 'Willow Bend Dr', 'Harbor View Rd', 'Pine Valley Pkwy', 'Elm Grove St', 'Fox Run Cir'];
  var CITIES = ['Brookfield', 'Lakeview', 'Pine Hollow', 'Oakmont'];
  function customer(r){ return FIRST[Math.floor(r() * FIRST.length)] + ' ' + LAST[Math.floor(r() * LAST.length)]; }
  function address(r){ return (100 + Math.floor(r() * 880)) + ' ' + STREETS[Math.floor(r() * STREETS.length)] + ', ' + CITIES[Math.floor(r() * CITIES.length)]; }
  function phone(r){ return '(555) 555-01' + String(Math.floor(r() * 100)).padStart(2, '0'); }

  // ---------- the seeder ----------
  function seedMoney(ctx){
    var r = mulberry(6006), S = ctx.store, techs = ctx.techs, staff = ctx.staff;
    var boss = ctx.manager || staff[0], ops = staff.filter(function(s){ return s.role === 'manager'; })[0] || boss;
    var sales = staff.filter(function(s){ return s.role === 'sales'; })[0] || boss;
    var T = function(i){ return techs[i % techs.length]; };
    var y = ctx.now.getFullYear(), mo = ctx.now.getMonth(), d0 = ctx.now.getDate();
    var nowH = ctx.now.getHours() + ctx.now.getMinutes() / 60;
    function wd(n){ return new Date(y, mo, d0 + n).getDay(); }
    // A moment on day n at the given hour, never later than now.
    function at(n, hour){ return ctx.iso(n, n === 0 ? Math.min(hour, Math.max(0, nowH - 0.3)) : hour); }
    function pickOf(list){ return list[Math.floor(r() * list.length)]; }
    function bool(p){ return r() < p; }
    function truckOf(i){ return 'Truck ' + (i % techs.length + 1); }

    // ---------- products ----------
    var PRODUCTS = [
      ['demo-prod-glass', 'Glass Treatment Spray', 24, 5, 6, 2, 12],
      ['demo-prod-screen', 'Replacement Screen Mesh', 18, 4, 10, 3, 20],
      ['demo-prod-brush', 'Gutter Guard Brush Kit', 39, 8, 4, 1, 8],
      ['demo-prod-solar', 'Solar Panel Wash Kit', 45, 9, 3, 1, 6],
      ['demo-prod-track', 'Window Track Cleaning Kit', 16, 3, 8, 2, 16],
      ['demo-prod-welcome', 'Hero Club Welcome Kit', 15, 3, 5, 0, 10]];
    S.hub_products = PRODUCTS.map(function(p, i){
      return { id: p[0], name: p[1], photo: '', price: p[2], earn: p[3], carry: p[4], low_at: p[5], reorder_at: p[6], active: i !== 5, pos: i + 1, created_at: ctx.iso(-120 + i, 9) };
    });

    // ---------- upsells ----------
    var SVC = [
      ['Screen detailing', 150, 320, 10], ['Sill detailing', 120, 260, 7], ['Interior windows', 200, 480, 10], ['Gutter cleaning', 220, 420, 14],
      ['Gutter guard brush-off', 160, 300, 8], ['House washing', 350, 750, 11], ['Pressure washing', 300, 700, 9], ['Roof washing', 500, 1100, 5],
      ['Solar panels', 200, 420, 6], ['Skylights', 120, 260, 4], ['Hero Club membership', 300, 640, 4], ['Other', 100, 300, 3]];
    var OTHER = ['Awning cleaning', 'Dryer vent cleaning', 'Paver sealing', 'Chandelier cleaning', 'Garage door windows'];
    var NOTES = ['Customer asked for the back of the house too.', 'Saw it while finishing the windows, customer said yes on the spot.', 'Neighbor was there and wants a quote.',
      'Customer will pay at the office.', 'Add to the Friday invoice.', 'Hard water spots on the south side.'];
    // Per tech: [upsells this week, dollars this week, upsells this month, dollars this month], matching the Leaderboard sample.
    var UP = { 'Maria Lopez': [8, 3360, 27, 11200], 'Jake Miller': [7, 2940, 24, 10100], 'Dana Reed': [5, 2300, 29, 12400], 'Chris Hall': [6, 2650, 19, 8300],
      'Tyler Brooks': [4, 1700, 15, 6200], 'Sam Ortiz': [3, 1500, 16, 6900], 'Andre Wells': [3, 1350, 11, 4600], 'Kayla Ford': [2, 1000, 9, 3800], 'Luis Garcia': [2, 1000, 10, 3900] };
    var older = [0.9, 0.8, 0.95, 0.7];   // months 1 to 4 back, against the latest 30 days
    var ups = [], sold = {};
    function serviceFor(){
      var tot = SVC.reduce(function(t, s){ return t + s[3]; }, 0), x = r() * tot, i = 0;
      while(i < SVC.length - 1 && (x -= SVC[i][3]) > 0) i++;
      return SVC[i];
    }
    function makeUpsell(ti, a, force){
      var t = T(ti), p = person(t), s = serviceFor(), svc = s[0] === 'Other' ? pickOf(OTHER) : s[0];
      var amount = round(s[1] + r() * (s[2] - s[1]), 5), lines = null;
      if(a < 75 && bool(0.15)){
        lines = []; var n = 1 + (bool(0.3) ? 1 : 0), used = {};
        for(var k = 0; k < n; k++){
          var pr = S.hub_products[Math.floor(r() * 5)]; if(used[pr.id]) continue; used[pr.id] = 1;
          lines.push({ product_id: pr.id, name: pr.name, qty: 1 + Math.floor(r() * 3), price: pr.price, earn: pr.earn, place: truckOf(ti) });
        }
        var pt = lines.reduce(function(sum, l){ return sum + l.qty * l.price; }, 0);
        if(bool(0.35)){ svc = ''; amount = pt; } else amount += pt;
      }
      var status = force || (a <= 1 ? (bool(0.45) ? 'submitted' : 'approved') : a <= 4 ? (bool(0.15) ? 'submitted' : bool(0.04) ? 'declined' : 'approved') : (bool(0.045) ? 'declined' : 'approved'));
      var hour = 8 + Math.floor(r() * 9), createdAt = at(-a, hour + r() * 0.9), ts = Date.parse(createdAt);
      var data = { staff_id: p.id, employee: p.name, service: svc, amount: amount, customer: customer(r), address: address(r), date: ctx.day(-a),
        notes: bool(0.25) ? pickOf(NOTES) : '', rate: 0.1, status: status, ts: ts };
      if(lines) data.products = lines;
      if(status !== 'submitted'){
        var by = a > 6 && bool(0.5) ? ops : boss;
        data.decidedBy = by.user_id; data.decidedByName = by.display_name; data.decidedAt = Math.min(ts + (2 + Math.floor(r() * 20)) * 3600e3, ctx.now.getTime());
        if(status === 'declined') data.managerNote = pickOf(['Already on the invoice.', 'Customer declined it at the door.', 'Not approved, check the price with the office.']);
      }
      if(lines && status !== 'declined' && a > 3 && bool(0.7)) data.sm_entered_at = new Date(Math.min(ts + 26 * 3600e3, ctx.now.getTime())).toISOString();
      var row = { id: ctx.id(), data: data, created_by: p.id, created_by_name: p.name, created_at: createdAt };
      ups.push(row);
      if(status === 'approved'){ var mk = data.date.slice(0, 7); sold[mk] = (sold[mk] || 0) + amount; }
    }
    function dayIn(lo, hi){   // a day between -hi and -lo days ago, weekdays mostly
      var a = lo + Math.floor(r() * (hi - lo + 1));
      for(var k = 0; k < 3 && (wd(-a) === 0 || wd(-a) === 6) && bool(0.85); k++) a = lo + Math.floor(r() * (hi - lo + 1));
      return a;
    }
    techs.forEach(function(t, ti){
      var f = UP[t.display_name] || [2, 800, 8, 3000];
      for(var i = 0; i < f[0]; i++) makeUpsell(ti, i === 0 ? 0 : dayIn(0, 6));
      for(var j = 0; j < f[2] - f[0]; j++) makeUpsell(ti, dayIn(7, 29));
      for(var b = 0; b < 4; b++){ var n = Math.round(f[2] * older[b]); for(var q = 0; q < n; q++) makeUpsell(ti, dayIn(30 + b * 30, 59 + b * 30)); }
    });
    // A couple of older ones still waiting, so the queue has something overdue.
    makeUpsell(2, 9, 'submitted'); makeUpsell(4, 13, 'submitted');
    S.hub_upsells = ups;

    // Team goals: one set four months back, raised last month (it carries forward until changed), sized from the full months.
    var full = [1, 2, 3].map(function(k){ return sold[monthKey(y, mo - k)] || 0; }), typical = (full[0] + full[1] + full[2]) / 3;
    S.hub_upsell_goals = [
      { id: ctx.id(), month: monthKey(y, mo - 4), goal: round(typical * 0.95, 1000), set_by: boss.user_id, created_at: ctx.iso(-120, 9) },
      { id: ctx.id(), month: monthKey(y, mo - 1), goal: round(typical * 1.05, 1000), set_by: boss.user_id, created_at: ctx.iso(-30, 9) }];

    // ---------- checks ----------
    var AMT = [185, 240, 310, 365, 420, 485, 540, 610, 725, 880, 1150, 1480];
    var checks = [];
    function makeCheck(ti, a, amount, remindIn, rcvAfter){
      var t = T(ti), p = person(t), created = at(-a, 9 + Math.floor(r() * 7) + r() * 0.8);
      var row = { id: ctx.id(), created_by: p.id, created_by_name: p.name, customer: customer(r), address: address(r), phone: bool(0.7) ? phone(r) : '', photo: null,
        note: bool(0.2) ? pickOf(['Left with the office manager.', 'Customer will mail a second check.', 'Paid for gutters and screens.']) : '', amount: amount,
        check_no: String(1000 + Math.floor(r() * 8999)), check_date: ctx.day(-a - (bool(0.25) ? 1 : 0)), status: 'out',
        remind_on: ctx.day(remindIn), reminded_on: null, received_at: null, received_by: null, received_by_name: '', created_at: created };
      if(rcvAfter != null){
        var rd = Math.max(0, a - rcvAfter), by = bool(0.6) ? ops : boss;
        row.status = 'received'; row.received_at = at(-rd, 10 + r() * 5); row.received_by = by.user_id; row.received_by_name = by.display_name;
        row.remind_on = ctx.day(-a + 3);
      }
      checks.push(row);
    }
    // Still out: two logged today, one on its way, and three past their reminder (one is Maria's).
    makeCheck(0, 0, 485, 2); makeCheck(2, 0, 1200, 2); makeCheck(1, 1, 320, 1); makeCheck(5, 2, 240, 1);
    makeCheck(3, 7, 610, -2); makeCheck(2, 5, 275, -1); makeCheck(0, 9, 180, -4);
    // Turned in over the last six weeks.
    var WHO = [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2];
    [2, 3, 4, 5, 6, 8, 9, 10, 12, 13, 15, 16, 18, 19, 21, 23, 24, 26, 28, 30, 32, 34, 36, 37, 38, 40, 41].forEach(function(a, i){
      makeCheck(WHO[i % WHO.length], a, pickOf(AMT), 0, 1 + Math.floor(r() * 3));
    });
    S.hub_checks = checks;
    S.hub_check_settings = [{ id: 1, summary_to: [boss.user_id, ops.user_id], updated_at: ctx.iso(-40, 9) }];

    // ---------- touch-ups ----------
    S.crews = [{ id: 'demo-crew-north', name: 'North Crew', sort: 1 }, { id: 'demo-crew-south', name: 'South Crew', sort: 2 }];
    var crewIdx = { 'demo-crew-north': [0, 1, 2, 3, 4], 'demo-crew-south': [5, 6, 7, 8] };
    S.crew_days = [];
    for(var cd = 0; cd < 196; cd++){
      if(wd(-cd) === 0 || wd(-cd) === 6) continue;
      S.crew_days.push({ date: ctx.day(-cd), crew_id: 'demo-crew-north', revenue: round(2700 + (r() - 0.5) * 600, 10) },
        { date: ctx.day(-cd), crew_id: 'demo-crew-south', revenue: round(2350 + (r() - 0.5) * 500, 10) });
    }
    var apps = S.app_settings || (S.app_settings = []);
    apps.filter(function(x){ return x.key === 'touchup_labor_rate'; }).forEach(function(x){ apps.splice(apps.indexOf(x), 1); });
    apps.push({ key: 'touchup_labor_rate', value: { rate: 34 }, updated_by_email: boss.email || '', updated_at: ctx.iso(-45, 9) });

    var CAUSES = ['streaks', 'missed', 'screens', 'back', 'sills', 'gutters', 'pw', 'other'];
    var CAUSE_NAME = { streaks: 'Streaks', missed: 'Missed windows', screens: 'Screens', back: 'Back windows', sills: 'Sills and tracks', gutters: 'Gutters', pw: 'Pressure washing', other: 'Other' };
    var ISSUE = { streaks: 'Streaks on the large front windows after the rain.', missed: 'Two upstairs windows were skipped.', screens: 'A screen was bent and one was left in the garage.',
      back: 'Back windows on the second floor were not done.', sills: 'Dirty tracks and sills left in the bedrooms.', gutters: 'Downspout still clogged on the left side.',
      pw: 'Driveway has a clean stripe where the surface cleaner overlapped.', other: 'Water spots on the patio door.' };
    var HOMES = [['Greta Hollis', '88 Oak Hollow Dr, Brookfield'], ['Marcus Webb', '412 Briar Creek Way, Lakeview'], ['Ruth Ellison', '57 Sunset Lake Rd, Pine Hollow'],
      ['Dale Pruitt', '1120 Ridge Rd, Oakmont'], ['Carla Sims', '9 Cedar Park Ct, Brookfield']];
    var SRCS = ['cc', 'call', 'text', 'mail'];
    var back = [0, 1, 3, 5, 6, 8, 9, 11, 12, 13];
    var agos = back.slice(); for(var z = 0; agos.length < 62; z++) agos.push(14 + Math.floor((z + r() * 0.9) * (156 / 52)));
    var calls = [];
    agos.forEach(function(ago, i){
      var north = bool(0.55), cid = north ? 'demo-crew-north' : 'demo-crew-south', pool = crewIdx[cid];
      var first = north && bool(0.5) ? 0 : pool[Math.floor(r() * pool.length)], second = pool[Math.floor(r() * pool.length)];
      var crew = [T(first)]; if(second !== first) crew.push(T(second));
      var cause = CAUSES[Math.floor(r() * r() * 8)];
      if(cid === 'demo-crew-north' && ago < 40 && bool(0.55)) cause = 'sills';
      var home = i % 9 === 4 && ago > 5 ? HOMES[Math.floor(i / 9) % HOMES.length] : null;
      var v = r(), verdict = ago <= 1 ? '' : v < 0.58 ? 'our' : v < 0.74 ? 'not' : v < 0.84 ? 'good' : (ago < 8 ? '' : 'our');
      var status = ago <= 5 ? 'open' : ago <= 12 ? 'scheduled' : 'fixed';
      var logger = bool(0.7) ? ops : bool(0.6) ? boss : sales;
      var fixedGap = 1 + Math.floor(r() * 5);
      var data = { customer: home ? home[0] : customer(r), address: home ? home[1] : address(r), miss: [cause], missNames: [CAUSE_NAME[cause]], issue: ISSUE[cause],
        source: SRCS[i % 4], smJob: bool(0.6) ? 'SM-' + (40000 + Math.floor(r() * 9999)) : '', reported: ctx.day(-ago), jobDate: ctx.day(-ago - 1 - Math.floor(r() * 3)),
        crew: crew.map(function(t){ return t.user_id; }), crewNames: crew.map(function(t){ return t.display_name; }), crewId: cid, status: status,
        schedDate: status === 'scheduled' ? ctx.day(i % 4) : '', schedWho: status === 'scheduled' ? crew[0].display_name : '',
        fixedOn: status === 'fixed' ? ctx.day(Math.min(0, -ago + fixedGap)) : '', fixedBy: status === 'fixed' ? crew[0].display_name : '',
        verdict: verdict, photos: [] };
      if(status !== 'open' && i % 3){ data.costMin = 60 + (i % 4) * 15; data.costPeople = 2; }
      if(status !== 'open' && i % 11 === 0) data.costRefund = 75;
      calls.push({ id: ctx.id(), data: data, created_by: logger.user_id, created_by_name: logger.display_name, created_at: at(-ago, 8 + (i % 8) + r() * 0.5) });
    });
    S.hub_callbacks = calls;
    var P1 = ctx.id(), P2 = ctx.id(), P3 = ctx.id(), P4 = ctx.id();
    S.hub_touchup_problems = [
      { id: P1, title: 'Screens left off or bent', cause: 'screens', scope_crew: '', scope_tech: '', why: 'Screens get stacked in the garage and nobody checks them before the truck leaves.',
        fix: 'A screens line on the end-of-job check.', owner: ops.user_id, owner_name: ops.display_name, status: 'worked', fix_date: ctx.day(-90), review_date: ctx.day(-40),
        result_note: 'Screen touch-ups are down by half since the check went in.', created_at: ctx.iso(-100, 9) },
      { id: P2, title: 'Back windows missed on two-story homes', cause: 'back', scope_crew: 'demo-crew-north', scope_tech: '', why: 'The crew splits up and nobody owns the back of the house.',
        fix: 'The lead walks the back before loading the truck.', owner: boss.user_id, owner_name: boss.display_name, status: 'measuring', fix_date: ctx.day(-30), review_date: ctx.day(12),
        result_note: '', created_at: ctx.iso(-35, 9) },
      { id: P3, title: 'Dirty sills and tracks on the south crew', cause: 'sills', scope_crew: 'demo-crew-south', scope_tech: '', why: 'Looks like the detail step gets cut when the day runs long.',
        fix: '', owner: ops.user_id, owner_name: ops.display_name, status: 'investigating', fix_date: '', review_date: ctx.day(5), result_note: '', created_at: ctx.iso(-9, 9) },
      { id: P4, title: 'Streaks after hard water jobs', cause: 'streaks', scope_crew: '', scope_tech: '', why: 'The rinse step is skipped when the hose is short.',
        fix: 'Carry the long hose and rinse every pane.', owner: boss.user_id, owner_name: boss.display_name, status: 'didnt_work', fix_date: ctx.day(-75), review_date: ctx.day(-45),
        result_note: 'No change. The number each month is the same.', created_at: ctx.iso(-80, 9) }];
    calls.forEach(function(c){
      if(c.data.miss[0] === 'screens' && c.data.reported < ctx.day(-30) && c.data.reported > ctx.day(-100)) c.data.problemId = P1;
      else if(c.data.miss[0] === 'back' && c.data.crewId === 'demo-crew-north' && c.data.reported >= ctx.day(-45)) c.data.problemId = P2;
      else if(c.data.miss[0] === 'streaks' && c.data.reported < ctx.day(-45) && c.data.reported > ctx.day(-110)) c.data.problemId = P4;
    });

    // ---------- bids ----------
    var bidBase = { solicitation_no: '', services: [], area: '', due_date: null, site_visit: null, site_visit_note: '', url: '', summary: '', source: 'County Bid Portal', status: 'new',
      owner: null, owner_name: '', notes: '', amount: null, found_by: 'scan', scan_note: '', created_by: null, created_by_name: 'Bid scan' };
    function bid(o, created, statusAt){
      var row = Object.assign({ id: ctx.id() }, bidBase, o);
      row.created_at = ctx.iso(-created, 7); row.status_at = ctx.iso(-(statusAt == null ? created : statusAt), 9); row.updated_at = row.status_at;
      if(row.due_date != null) row.due_date = ctx.day(row.due_date);
      if(row.site_visit != null) row.site_visit = ctx.day(row.site_visit);
      return row;
    }
    S.hub_bids = [
      bid({ title: 'Exterior window cleaning, county office buildings', agency: 'Maple County Facilities', solicitation_no: 'RFP 27-104', services: ['windows'], area: 'Maple County', due_date: 4, site_visit: 2,
        site_visit_note: 'Mandatory walk-through, 10 AM at the Justice Center', url: 'https://example.gov/bids/27-104', summary: 'Twice-a-year exterior window cleaning for nine county buildings, three stories or less.' }, 1),
      bid({ title: 'Parking deck pressure washing', agency: 'City of Brookfield', solicitation_no: 'IFB 2027-11', services: ['pressure'], area: 'Brookfield', due_date: 9, url: 'https://example.gov/bids/2027-11',
        summary: 'Annual pressure washing of four city parking decks.' }, 2),
      bid({ title: 'Custodial and window services, three schools', agency: 'Brookfield Public Schools', services: ['janitorial', 'windows'], area: 'Brookfield', due_date: 18, url: 'https://example.gov/bids/bps' }, 3),
      bid({ title: 'Gutter cleaning, housing communities', agency: 'Lakeview Housing Authority', services: ['gutters'], area: 'Lakeview', due_date: 6, url: 'https://example.gov/bids/lha',
        status: 'reviewing', owner: ops.user_id, owner_name: ops.display_name, scan_note: 'Due date moved out a week (addendum 1).' }, 8, 5),
      bid({ title: 'Storefront glass, downtown district', agency: 'Oakmont Business Alliance', services: ['windows'], area: 'Oakmont', due_date: 12, url: 'https://example.gov/bids/oba', status: 'reviewing',
        owner: boss.user_id, owner_name: boss.display_name, found_by: 'manual', source: 'Added by ' + boss.display_name, created_by: boss.user_id, created_by_name: boss.display_name }, 6, 4),
      bid({ title: 'Terminal glass cleaning, quarterly', agency: 'Regional Airport Authority', solicitation_no: 'RFP A-310', services: ['windows'], area: 'Oakmont', due_date: 5, url: 'https://example.gov/bids/raa',
        status: 'bidding', owner: boss.user_id, owner_name: boss.display_name, notes: 'Pricing sheet is about 70% done. Still need a lift rental quote.' }, 14, 3),
      bid({ title: 'Library exterior windows and gutters', agency: 'Pine Hollow Public Library', services: ['windows', 'gutters'], area: 'Pine Hollow', due_date: -3, url: 'https://example.gov/bids/phl',
        status: 'submitted', owner: ops.user_id, owner_name: ops.display_name, amount: 14800 }, 20, 4),
      bid({ title: 'Fire station pressure washing', agency: 'Oakmont Fire District', services: ['pressure'], area: 'Oakmont', due_date: -6, url: 'https://example.gov/bids/ofd',
        status: 'submitted', owner: boss.user_id, owner_name: boss.display_name, amount: 6200 }, 24, 7),
      bid({ title: 'Courthouse annex window cleaning', agency: 'Maple County Facilities', services: ['windows'], area: 'Maple County', due_date: -30, url: 'https://example.gov/bids/mcf',
        status: 'won', owner: boss.user_id, owner_name: boss.display_name, amount: 38400, notes: 'Contract starts next month.' }, 50, 10),
      bid({ title: 'Transit center glass', agency: 'Lakeview Transit Authority', services: ['windows'], area: 'Lakeview', due_date: -22, url: 'https://example.gov/bids/lta',
        status: 'lost', owner: boss.user_id, owner_name: boss.display_name, amount: 51000, notes: 'Lost on price. The winner came in about 9% lower.' }, 45, 12),
      bid({ title: 'Sidewalk pressure washing, downtown', agency: 'Town of Pine Hollow', services: ['pressure'], area: 'Pine Hollow', due_date: -12, status: 'passed' }, 30, 15),
      bid({ title: 'Janitorial services, federal building', agency: 'Federal Services Office', services: ['janitorial'], area: 'Brookfield', due_date: -1 }, 9)];

    // ---------- residential quotes ----------
    var RQ = [['intex', 'Interior & exterior', 15, 0], ['ext', 'Exterior only', 9, 0], ['screen', 'Screen detailing', 8, 0], ['sill', 'Sill detailing', 8, 0], ['grid', 'Gridded windows', 1.75, 0],
      ['gutter', 'Gutter cleaning', 0.07, 1], ['guard', 'Guard brush-off', 0.045, 1], ['hw', 'House washing', 0.15, 1], ['pw', 'Pressure washing', 0.19, 1], ['roof', 'Roof washing', 0.5, 1]];
    S.hub_res_quotes = [0, 0, 1, 2, 3, 4, 6, 8, 10, 13, 16, 20, 24, 28].map(function(a, i){
      var items = {}, lines = [], total = 0, n = 2 + Math.floor(r() * 3), pool = RQ.slice();
      for(var k = 0; k < n; k++){
        var s = pool.splice(Math.floor(r() * pool.length), 1)[0], q = s[3] ? round(1800 + r() * 2200, 100) : 8 + Math.floor(r() * 32);
        items[s[0]] = q; var amt = cents(q * s[2]); lines.push({ k: s[0], name: s[1], qty: q, amount: amt }); total += amt;
      }
      var seller = i % 4 === 3 ? boss : sales, saved = Date.parse(at(-a, 10 + r() * 6)), id = ctx.id();
      var data = { id: id, name: customer(r), address: address(r), phone: phone(r), email: '', date: ctx.day(-a), notes: bool(0.3) ? 'Gate code is on the side door. Dog in the yard.' : '',
        items: items, lines: lines, total: cents(total), seller: seller.display_name, savedAt: saved };
      if(i % 2 === 0) data.textedAt = saved + 600e3;
      return { id: id, data: data, created_by: seller.user_id, created_by_name: seller.display_name, created_at: new Date(saved).toISOString() };
    });

    // ---------- field reports ----------
    function when(n, h){ return ctx.day(n) + 'T' + String(h).padStart(2, '0') + ':' + String(Math.floor(r() * 4) * 15).padStart(2, '0'); }
    function incident(a, ti, o){ var p = person(T(ti)); return { id: ctx.id(), created_by: p.id, created_by_name: p.name, created_at: at(-a, 15 + r()),
      data: Object.assign({ photos: [], status: 'open', hurt: false, customerTold: false }, o) }; }
    S.hub_incidents = [
      incident(0, 4, { kind: 'damage', where: '214 Maple Ridge Dr, Brookfield', when: when(0, Math.max(6, Math.min(8, Math.floor(nowH) - 1))), what: 'Ladder foot left a scuff on the paver patio. Customer was home and saw it.', customerTold: true }),
      incident(5, 6, { kind: 'injury', where: '77 Willow Bend Dr, Lakeview', when: when(-5, 11), what: 'Slipped on a wet driveway and bruised a knee. Iced it and finished the day.', hurt: true, customerTold: false }),
      incident(14, 1, { kind: 'vehicle', where: 'Cedar Park Ct, Brookfield', when: when(-14, 8), what: 'Backed the truck into a mailbox post.', customerTold: true,
        status: 'resolved', resolvedBy: ops.display_name, resolvedAt: ctx.iso(-12, 10), resolution: 'Replaced the post the next day. Customer was fine with it.' }),
      incident(20, 3, { kind: 'damage', where: '9 Harbor View Rd, Oakmont', when: when(-20, 13), what: 'Hairline crack in a window pane got longer while cleaning. It was cracked before.', customerTold: true,
        status: 'resolved', resolvedBy: boss.display_name, resolvedAt: ctx.iso(-18, 9), resolution: 'Photos showed it was already cracked. No charge to the customer.' }),
      incident(27, 7, { kind: 'other', where: 'Shop yard', when: when(-27, 7), what: 'Pressure washer hose burst while loading the truck. Nobody hurt.',
        status: 'resolved', resolvedBy: ops.display_name, resolvedAt: ctx.iso(-26, 9), resolution: 'Hose replaced from stock.' })];
    function expense(a, ti, amount, what, cat, o){ var p = person(T(ti)); return { id: ctx.id(), created_by: p.id, created_by_name: p.name, created_at: at(-a, 16),
      data: Object.assign({ amount: amount, what: what, date: ctx.day(-a), category: cat, approvedBy: ops.display_name, receipt: [], status: 'submitted' }, o) }; }
    S.hub_expenses = [
      expense(0, 2, 18.49, 'Squeegee rubbers from the hardware store', 'supplies'),
      expense(2, 5, 64.2, 'Fuel for the pressure washer (not on the fuel card)', 'fuel'),
      expense(6, 0, 42.75, 'Replacement scraper blades', 'equipment', { status: 'approved', decidedBy: ops.display_name, decidedAt: ctx.iso(-5, 9) }),
      expense(9, 3, 129, 'Ladder safety course', 'training', { status: 'approved', decidedBy: boss.display_name, decidedAt: ctx.iso(-8, 9) }),
      expense(15, 1, 31.6, 'Microfiber towels', 'supplies', { status: 'paid', decidedBy: ops.display_name, decidedAt: ctx.iso(-14, 9) }),
      expense(22, 4, 88, 'Extension pole', 'equipment', { status: 'paid', decidedBy: boss.display_name, decidedAt: ctx.iso(-21, 9) }),
      expense(12, 8, 210, 'Pressure washer pump repair', 'equipment', { status: 'declined', decidedBy: boss.display_name, decidedAt: ctx.iso(-11, 9), managerNote: 'Repairs go through the office, not as an expense.' })];
  }
  D.seeders.push(seedMoney);

  // ---------- rpcs ----------
  // Checks
  D.rpcs.hub_check_receive = function(a, ctx){
    var row = find(ctx, 'hub_checks', a.p_id); if(!row) throw new Error('That check is gone');
    change('hub_checks', row, function(x){
      if(a.p_undo){ x.status = 'out'; x.received_at = null; x.received_by = null; x.received_by_name = ''; }
      else { x.status = 'received'; x.received_at = new Date().toISOString(); x.received_by = ctx.me.user_id; x.received_by_name = ctx.me.display_name || ''; }
    });
    return null;
  };
  D.rpcs.hub_check_remind = function(a, ctx){
    var row = find(ctx, 'hub_checks', a.p_id); if(!row) throw new Error('That check is gone');
    change('hub_checks', row, function(x){ x.remind_on = a.p_date; x.reminded_on = null; });
    return null;
  };
  D.rpcs.hub_check_delete = function(a, ctx){ drop(ctx, 'hub_checks', a.p_id); return null; };
  D.rpcs.hub_check_create = function(a, ctx){
    var row = stamp(ctx, { customer: a.p_customer, address: a.p_address || '', phone: a.p_phone || '', photo: a.p_photo || null, note: a.p_note || '', amount: Number(a.p_amount) || 0,
      check_no: String(a.p_check_no || ''), check_date: a.p_check_date, status: 'out', remind_on: ctx.day(3), reminded_on: null, received_at: null, received_by: null, received_by_name: '' });
    add(ctx, 'hub_checks', row);
    return row.id;
  };
  D.rpcs.hub_check_update = function(a, ctx){
    var row = find(ctx, 'hub_checks', a.p_id); if(!row) throw new Error('That check is gone');
    change('hub_checks', row, function(x){
      x.customer = a.p_customer; x.address = a.p_address || ''; x.phone = a.p_phone || ''; x.amount = Number(a.p_amount) || 0; x.check_no = String(a.p_check_no || '');
      x.check_date = a.p_check_date; x.note = a.p_note || ''; if(a.p_photo) x.photo = a.p_photo;
    });
    return null;
  };
  D.rpcs.hub_check_settings_set = function(a, ctx){
    var row = find(ctx, 'hub_check_settings', 1);
    if(row) change('hub_check_settings', row, function(x){ x.summary_to = a.p_summary_to || []; });
    else add(ctx, 'hub_check_settings', { id: 1, summary_to: a.p_summary_to || [], created_at: new Date().toISOString() });
    return null;
  };

  // Touch-up problems
  D.rpcs.hub_touchup_problem_save = function(a, ctx){
    var p = clone(a.p) || {}, link = p.link || []; delete p.link;
    var owner = ctx.staff.filter(function(s){ return s.user_id === p.owner; })[0];
    var id;
    var row = a.p_id ? find(ctx, 'hub_touchup_problems', a.p_id) : null;
    if(row){ id = row.id; change('hub_touchup_problems', row, function(x){ Object.assign(x, p); x.owner_name = owner ? owner.display_name : ''; }); }
    else { var nr = stamp(ctx, Object.assign({}, p, { owner_name: owner ? owner.display_name : '' })); add(ctx, 'hub_touchup_problems', nr); id = nr.id; }
    link.forEach(function(rid){
      var c = find(ctx, 'hub_callbacks', rid);
      if(c) change('hub_callbacks', c, function(x){ x.data = Object.assign({}, x.data, { problemId: id }); });
    });
    return id;
  };
  D.rpcs.hub_touchup_problem_delete = function(a, ctx){
    drop(ctx, 'hub_touchup_problems', a.p_id);
    tbl(ctx, 'hub_callbacks').forEach(function(c){
      if(c.data && c.data.problemId === a.p_id) change('hub_callbacks', c, function(x){ x.data = Object.assign({}, x.data); delete x.data.problemId; });
    });
    return null;
  };

  // Upsells
  D.rpcs.hub_upsell_log = function(a, ctx){
    var data = clone(a.p_data) || {}, prods = tbl(ctx, 'hub_products');
    if(Array.isArray(data.products) && data.products.length){
      var place = data.place || '', extra = 0;
      data.products = data.products.map(function(l){
        var p = prods.filter(function(x){ return x.id === l.product_id; })[0] || {};
        extra += (Number(l.qty) || 0) * (Number(p.price) || 0);
        return { product_id: l.product_id, name: p.name || 'Product', qty: Number(l.qty) || 0, price: Number(p.price) || 0, earn: Number(p.earn) || 0, place: place };
      });
      data.amount = cents((Number(data.amount) || 0) + extra); delete data.place;
    }
    var row = stamp(ctx, { data: data });
    add(ctx, 'hub_upsells', row);
    return row.id;
  };
  D.rpcs.hub_upsell_status = function(a, ctx){
    var row = find(ctx, 'hub_upsells', a.p_id); if(!row) throw new Error('That upsell is gone');
    change('hub_upsells', row, function(x){
      var d = Object.assign({}, x.data); d.status = a.p_status;
      if(a.p_status === 'submitted'){ delete d.decidedBy; delete d.decidedByName; delete d.decidedAt; delete d.managerNote; }
      else { d.decidedBy = ctx.me.user_id; d.decidedByName = ctx.me.display_name || ''; d.decidedAt = Date.now(); if(a.p_note) d.managerNote = a.p_note; else delete d.managerNote; }
      x.data = d;
    });
    return null;
  };
  D.rpcs.hub_upsell_delete = function(a, ctx){ drop(ctx, 'hub_upsells', a.p_id); return null; };
  D.rpcs.hub_upsell_sm_tick = function(a, ctx){
    var row = find(ctx, 'hub_upsells', a.p_id); if(!row) throw new Error('That upsell is gone');
    change('hub_upsells', row, function(x){
      var d = Object.assign({}, x.data);
      if(a.p_done) d.sm_entered_at = new Date().toISOString(); else delete d.sm_entered_at;
      x.data = d;
    });
    return null;
  };
  function goalFor(ctx, month){
    var rows = tbl(ctx, 'hub_upsell_goals').filter(function(g){ return g.month <= month; }).sort(function(x, y){ return x.month < y.month ? -1 : 1; });
    var last = rows[rows.length - 1], goal = last && last.goal != null ? Number(last.goal) : null, setIn = goal == null ? null : last.month;
    var sold = 0;
    tbl(ctx, 'hub_upsells').forEach(function(u){ var d = u.data || {}; if(d.status === 'approved' && String(d.date || '').slice(0, 7) === month) sold += Number(d.amount) || 0; });
    return { goal: goal, sold: sold, set_in: setIn };
  }
  D.rpcs.hub_upsell_goal = function(a, ctx){ return goalFor(ctx, String(a.p_month)); };
  D.rpcs.hub_upsell_goal_save = function(a, ctx){
    var m = String(a.p_month), l = tbl(ctx, 'hub_upsell_goals'), amt = a.p_amount == null ? null : Number(a.p_amount);
    var later = l.filter(function(g){ return g.month > m; });   // a new goal replaces the ones after it
    later.forEach(function(g){ drop(ctx, 'hub_upsell_goals', g.id); });
    var row = l.filter(function(g){ return g.month === m; })[0];
    if(row) row.goal = amt; else l.push({ id: ctx.id(), month: m, goal: amt, set_by: ctx.me.user_id, created_at: new Date().toISOString() });
    return goalFor(ctx, m);
  };

  // Products
  D.rpcs.hub_product_save = function(a, ctx){
    var p = clone(a.p) || {}, row = a.p_id ? find(ctx, 'hub_products', a.p_id) : null;
    if(row){ change('hub_products', row, function(x){ Object.assign(x, p); }); return row.id; }
    var nr = stamp(ctx, Object.assign({ photo: '', active: true, pos: tbl(ctx, 'hub_products').length + 1 }, p)); add(ctx, 'hub_products', nr); return nr.id;
  };

  // Bids
  D.rpcs.hub_bid_save = function(a, ctx){
    var p = clone(a.p) || {}, row = a.p_id ? find(ctx, 'hub_bids', a.p_id) : null, now = new Date().toISOString();
    ['due_date', 'site_visit'].forEach(function(k){ if(p[k] === '') p[k] = null; });
    if('amount' in p) p.amount = p.amount === '' || p.amount == null ? null : Number(p.amount);
    if('owner' in p){ var o = ctx.staff.filter(function(s){ return s.user_id === p.owner; })[0]; p.owner = p.owner || null; p.owner_name = o ? o.display_name : ''; }
    if(row){ change('hub_bids', row, function(x){ if(p.status && p.status !== x.status) x.status_at = now; Object.assign(x, p); x.updated_at = now; }); return row.id; }
    var nr = stamp(ctx, Object.assign({ solicitation_no: '', services: [], area: '', due_date: null, site_visit: null, site_visit_note: '', url: '', summary: '', source: 'Added by ' + (ctx.me.display_name || ''),
      status: 'new', owner: null, owner_name: '', notes: '', amount: null, found_by: 'manual', scan_note: '', status_at: now, updated_at: now }, p));
    add(ctx, 'hub_bids', nr); return nr.id;
  };
  D.rpcs.hub_bid_delete = function(a, ctx){ drop(ctx, 'hub_bids', a.p_id); return null; };

  // The Dashboard's High priority card settings are one hub_content row.
  D.rpcs.hub_dash_priority_set = function(a, ctx){
    var row = find(ctx, 'hub_content', 'dash.priority');
    if(row) change('hub_content', row, function(x){ x.data = Object.assign({}, x.data, { body: a.p_body }); });
    else add(ctx, 'hub_content', stamp(ctx, { id: 'dash.priority', data: { body: a.p_body } }));
    return null;
  };

  // ---------- Customer galaxy (src/galaxy) ----------
  // hub_customer_galaxy(): one compact row per customer, the shape the real function returns:
  // [acct, contact_id, name, city, last_done, done_jobs, done_spend, next_booked, commercial, tier].
  // 1,400 made-up customers with a few Hero Club tiers, so the demo shows every colour. Nobody here is real.
  var GX = null;
  D.rpcs.hub_customer_galaxy = function(args, ctx){
    if(GX) return clone(GX);
    var R = mulberry(20261221), now = new Date(ctx.now || Date.now());
    var F = ['Alex', 'Jordan', 'Sam', 'Casey', 'Morgan', 'Taylor', 'Riley', 'Jamie', 'Drew', 'Avery', 'Quinn', 'Reese', 'Dana', 'Kerry', 'Robin', 'Pat'];
    var L = ['Sample', 'Example', 'Placeholder', 'Testerson', 'Demo', 'Mockley', 'Specimen', 'Tryout'];
    var C = [['Durham', .36], ['Chapel Hill', .5], ['Hillsborough', .54], ['Cary', .74], ['Apex', .8], ['Raleigh', .93], ['Wake Forest', .96], ['Sanford', 1]];
    function iso(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function daysFrom(n){ var d = new Date(now); d.setDate(d.getDate() + n); return iso(d); }
    var out = [];
    for(var i = 0; i < 1400; i++){
      var a = R(), city = C[C.length - 1][0]; for(var k = 0; k < C.length; k++) if(a < C[k][1]){ city = C[k][0]; break; }
      var b = R(), tier = b < .03 ? 'gold' : b < .08 ? 'silver' : b < .15 ? 'bronze' : null;
      var kind = tier ? 'active' : (b < .5 ? 'active' : b < .57 ? 'due' : 'lapsed');
      var months = kind === 'lapsed' ? 14.3 + R() * 20 : kind === 'due' ? 11.2 + R() * 2.5 : (tier ? R() * R() * 8 : R() * 10.5);
      var spend = round(Math.exp(5.6 + R() * 2.9 + (tier === 'gold' ? .8 : tier ? .4 : 0)), 5), jobs = 1 + Math.round(spend / 520);
      var booked = kind === 'active' && R() < .12 ? daysFrom(3 + Math.floor(R() * 60)) : null;
      out.push([i % 3 === 0 ? 'c' : 'd', 900000 + i, F[Math.floor(R() * F.length)] + ' ' + L[Math.floor(R() * L.length)], city,
        daysFrom(-Math.round(months * 30.4375)), jobs, spend, booked, R() < .06, tier]);
    }
    GX = out;
    return clone(GX);
  };

  // ---------- Hero Club members (src/members) ----------
  // The four functions the Members page calls, with the shapes the real ones return
  // (docs/migrations/20261221200000_hero_club_members.sql). Everyone here is made up.
  var HC = null, HC_CUST = null, hcSeq = 0;
  function hcIso(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function hcDay(ctx, n){ var d = new Date(ctx.now || Date.now()); d.setDate(d.getDate() + n); return hcIso(d); }
  function hcYear(s){ var p = s.split('-'), d = new Date(+p[0] + 1, +p[1] - 1, +p[2]); return hcIso(d); }
  function hcSeed(ctx){
    if(HC) return;
    HC_CUST = [
      { acct: 'd', id: 910001, name: 'Alex Sample', street: '12 Example Lane', city: 'Durham', phone: '9195550101', last: hcDay(ctx, -40), next: hcDay(ctx, 21), done: [hcDay(ctx, -40), hcDay(ctx, -160)] },
      { acct: 'd', id: 910002, name: 'Jordan Placeholder', street: '48 Mockingbird Court', city: 'Chapel Hill', phone: '9195550102', last: hcDay(ctx, -75), next: null, done: [hcDay(ctx, -75)] },
      { acct: 'c', id: 910003, name: 'Casey Demo', street: '7 Specimen Way', city: 'Cary', phone: '9195550103', last: hcDay(ctx, -12), next: hcDay(ctx, 48), done: [hcDay(ctx, -12), hcDay(ctx, -130), hcDay(ctx, -250)] },
      { acct: 'd', id: 910004, name: 'Morgan Testerson', street: '301 Tryout Road', city: 'Durham', phone: '9195550104', last: hcDay(ctx, -200), next: null, done: [hcDay(ctx, -200)] },
      { acct: 'c', id: 910005, name: 'Riley Mockley', street: '90 Sample Street', city: 'Raleigh', phone: '9195550105', last: hcDay(ctx, -30), next: hcDay(ctx, 9), done: [hcDay(ctx, -30)] },
      { acct: 'd', id: 910006, name: 'Taylor Example', street: '5 Placeholder Place', city: 'Hillsborough', phone: '9195550106', last: hcDay(ctx, -8), next: null, done: [hcDay(ctx, -8)] },
      { acct: 'd', id: 910007, name: 'Jamie Specimen', street: '77 Demo Drive', city: 'Chapel Hill', phone: '9195550107', last: null, next: hcDay(ctx, 5), done: [] }
    ];
    function row(o){
      return Object.assign({ id: 'hcm-' + (++hcSeq), status: 'active', plan: 'silver', name: '', phone: null, email: null, address: null, city: null, state: 'NC', zip: null, size: 'medium',
        pay: null, year_price: null, down: null, monthly: null, start_on: null, ends_on: null, sm_acct: null, sm_contact_id: null, source: 'manual', gift_from: null, gift_contact: null,
        hold_until: null, quote_code: null, note: null, ended_on: null, ended_why: null, created_at: new Date((ctx.now || new Date()).getTime() - hcSeq * 864e5).toISOString(), updated_at: new Date().toISOString() }, o);
    }
    function live(c, plan, startDays, pay, o){
      var st = hcDay(ctx, startDays);
      return row(Object.assign({ name: c.name, address: c.street, city: c.city, phone: c.phone, plan: plan, start_on: st, ends_on: hcYear(st), sm_acct: c.acct, sm_contact_id: c.id }, pay, o || {}));
    }
    HC = [
      row({ status: 'request', plan: 'bronze', name: 'Taylor Example', phone: '919-555-0106', address: '5 Placeholder Place', city: 'Hillsborough', source: 'holiday', note: '$900 one-time (10% holiday offer, regularly $1,000)', created_at: new Date((ctx.now || new Date()).getTime() - 12 * 864e5).toISOString() }),
      row({ status: 'request', plan: 'silver', name: 'Drew Tryout', email: 'drew@example.com', address: '14 Sample Hill', city: 'Chapel Hill', source: 'gift', gift_from: 'Pat Tryout', gift_contact: '919-555-0140, pat@example.com', hold_until: hcDay(ctx, 4), note: '$1,485 one-time / Card message: Enjoy clean windows all year.' }),
      row({ status: 'request', plan: 'gold', name: 'Quinn Mockley', phone: '919-555-0155', address: '2 Demo Ridge', city: 'Durham', size: 'small', source: 'site' }),
      live(HC_CUST[0], 'gold', -120, { pay: 'monthly', down: 300, monthly: 189, year_price: 2568 }),
      live(HC_CUST[2], 'silver', -330, { pay: 'year', year_price: 1650 }),
      live(HC_CUST[4], 'bronze', -45, { pay: 'monthly', down: 150, monthly: 78, year_price: 1086 }),
      live(HC_CUST[1], 'silver', -200, { pay: 'monthly', down: 200, monthly: 124, year_price: 1688 }),
      row({ name: 'Avery Placeholder', plan: 'bronze', city: 'Durham', address: '61 Example Bend', start_on: hcDay(ctx, -15), ends_on: hcYear(hcDay(ctx, -15)), pay: 'year', year_price: 815, size: 'small' }),
      live(HC_CUST[3], 'bronze', -420, { pay: 'year', year_price: 1000 }, { status: 'ended', ended_on: hcDay(ctx, -55), ended_why: 'Moved away' })
    ];
  }
  function hcCust(a, id){ for(var i = 0; i < HC_CUST.length; i++) if(HC_CUST[i].acct === a && HC_CUST[i].id === +id) return HC_CUST[i]; return null; }
  function hcOpen(a, id, not){ return HC.some(function(m){ return m.id !== not && m.sm_acct === a && m.sm_contact_id === +id && m.status !== 'ended'; }); }
  D.rpcs.hero_club_members_list = function(args, ctx){
    hcSeed(ctx);
    return clone(HC.map(function(m){
      var c = m.sm_contact_id != null ? hcCust(m.sm_acct, m.sm_contact_id) : null, digits = String(m.phone || '').replace(/\D/g, '');
      var maybe = c ? null : HC_CUST.filter(function(x){ return x.name.toLowerCase() === String(m.name).trim().toLowerCase() || (digits.length >= 10 && x.phone === digits.slice(-10)); })
        .slice(0, 3).map(function(x){ return { acct: x.acct, id: x.id, name: x.name, street: x.street, city: x.city, last: x.last }; });
      return Object.assign({}, m, {
        done: c && m.start_on ? c.done.filter(function(d){ return d >= m.start_on && (!m.ends_on || d < m.ends_on); }).length : 0,
        last: c ? c.last : null, next: c ? c.next : null, sm_name: c ? c.name : null, maybe: maybe
      });
    }));
  };
  D.rpcs.hero_club_member_save = function(a, ctx){
    hcSeed(ctx);
    var p = a.p || {}, r, k, today = hcDay(ctx, 0);
    if(a.p_id == null){
      if(!String(p.name || '').trim()) throw new Error('Enter the member\'s name.');
      r = { id: 'hcm-' + (++hcSeq), status: 'request', plan: p.plan || 'silver', name: String(p.name).trim(), source: 'manual', state: null, created_at: new Date().toISOString(),
        phone: null, email: null, address: null, city: null, zip: null, size: null, pay: null, year_price: null, down: null, monthly: null, start_on: null, ends_on: null,
        sm_acct: null, sm_contact_id: null, gift_from: null, gift_contact: null, hold_until: null, quote_code: null, note: null, ended_on: null, ended_why: null };
      HC.push(r);
    } else {
      r = HC.filter(function(m){ return m.id === a.p_id; })[0];
      if(!r) throw new Error('That member is no longer on the list.');
    }
    var TEXT = ['name', 'plan', 'phone', 'email', 'address', 'city', 'zip', 'note', 'size', 'pay', 'start_on', 'ends_on', 'hold_until'];
    for(k = 0; k < TEXT.length; k++) if(TEXT[k] in p && !(TEXT[k] === 'name' && !String(p.name || '').trim())) r[TEXT[k]] = p[TEXT[k]] === '' || p[TEXT[k]] == null ? null : p[TEXT[k]];
    ['year_price', 'down', 'monthly'].forEach(function(n){ if(n in p) r[n] = p[n] === '' || p[n] == null ? null : +p[n]; });
    if('sm_contact_id' in p){
      if(p.sm_contact_id == null || p.sm_contact_id === ''){ r.sm_contact_id = null; r.sm_acct = null; }
      else {
        if(!hcCust(p.sm_acct, p.sm_contact_id)) throw new Error('That customer has no jobs in Hero HQ.');
        if(hcOpen(p.sm_acct, p.sm_contact_id, r.id)) throw new Error('That customer is already on the member list.');
        r.sm_acct = p.sm_acct; r.sm_contact_id = +p.sm_contact_id;
      }
    }
    if('status' in p){
      r.status = p.status;
      if(r.status === 'ended'){ r.ended_on = p.ended_on || r.ended_on || today; r.ended_why = p.ended_why || r.ended_why || null; }
      else { r.ended_on = null; r.ended_why = null; }
    }
    if(r.status === 'active'){ r.start_on = r.start_on || today; r.ends_on = r.ends_on || hcYear(r.start_on); }
    if(r.start_on && r.ends_on && r.ends_on <= r.start_on) throw new Error('The plan year has to end after it starts.');
    r.updated_at = new Date().toISOString();
    return clone(r);
  };
  D.rpcs.hero_club_member_delete = function(a, ctx){ hcSeed(ctx); HC = HC.filter(function(m){ return m.id !== a.p_id; }); return null; };
  D.rpcs.hero_club_customer_search = function(a, ctx){
    hcSeed(ctx);
    var q = String(a.p_q || '').trim().toLowerCase(), d = q.replace(/\D/g, '');
    if(q.length < 3) return [];
    return clone(HC_CUST.filter(function(c){ return c.name.toLowerCase().indexOf(q) >= 0 || c.street.toLowerCase().indexOf(q) >= 0 || (d.length >= 7 && c.phone.indexOf(d) >= 0); })
      .map(function(c){ return { acct: c.acct, id: c.id, name: c.name, street: c.street, city: c.city, last: c.last, member: hcOpen(c.acct, c.id, null) }; }));
  };
})(typeof window !== 'undefined' ? window : globalThis);
