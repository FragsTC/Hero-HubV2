// Demo mode: On-Time (js/ontime.js, js/ontime-checkin.js). Sample check-ins for the crew and the On-Time rpcs, ported
// from docs/migrations/20261214120000_ontime_step1.sql so the demo follows the same rules.
// The demo's clock: HQDemo.ontimeNow ('YYYY-MM-DDTHH:MM', Eastern) when a test sets it; otherwise 7:56 AM on today, or
// on the latest office day when today isn't one, so the board and the tech's check-in always have something to show.
// The tech persona (the first field tech) is left unchecked so the guest can check in.
// Step 2 (docs/migrations/20261215120000_ontime_step2.sql): first jobs on Tue/Thu. Sources in the same order as the
// database: a manager's override, the uploaded CSV, then ServiceMinder. The demo has no ServiceMinder jobs, so that
// source is made up here per tech (DEMO_JOBS, made-up streets): one tech has no first job, one address can't be found.
// Geocoding is a stand-in for the hub-geocode Edge Function (HQDemo.fns['hub-geocode']): made-up coordinates near the
// office, "Unknown" or "Nowhere" addresses are not found. The 7:00 snapshot is not modelled (the made-up jobs never move).
// Step 4 (docs/migrations/20261217120000_ontime_step4.sql): the demo has no hourly tick. Earlier days this month carry
// sample automatic No Check-In rows (source auto), and one tech has enough late starts to lose the bonus. The month's
// sample days are recorded with shadow mode off, so turning Shadow Mode off in Settings shows Loses Bonus on the
// Scorecard (with shadow mode on, as in the default settings, the flag never shows). A tap takes over an auto row like
// the database does; Test Mode's Run No Check-In Check (hub_ontime_test_autocheck) marks the admin's own test day.
(function(root){
  var D = root.HQDemo;
  if(!D) return;

  var DEFAULTS = {
    id: 1,
    start_times: ['09:00', '09:00', '09:00', '08:00', '08:00', '08:00', '08:00', '08:00', '08:00', '08:00', '08:00', '08:00'],
    report_to: ['none', 'office', 'first_job', 'office', 'first_job', 'office', 'none'],
    office_address: '2206 Page Road, Durham, NC 27703', office_lat: 35.932084, office_lng: -78.817660,
    office_radius_m: 150, job_radius_m: 200, grace_min: 0, min_accuracy_m: 100, shadow_mode: true, late_limit: 2
  };
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function tbl(ctx, t){ return ctx.store[t] || (ctx.store[t] = []); }
  function settings(ctx){ var l = tbl(ctx, 'hub_ontime_settings'); if(!l.length) l.push(JSON.parse(JSON.stringify(DEFAULTS))); return l[0]; }
  function dow(day){ return new Date(day + 'T12:00:00').getDay(); }
  function month(day){ return +day.slice(5, 7); }
  function addDays(day, n){ var d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function nyParts(date){
    var o = {};
    try{ new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(date).forEach(function(x){ o[x.type] = x.value; }); }
    catch(e){ return { day: date.toISOString().slice(0, 10), hm: date.toISOString().slice(11, 16) }; }
    return { day: o.year + '-' + o.month + '-' + o.day, hm: pad(+o.hour % 24) + ':' + o.minute };
  }
  // The demo's Eastern wall clock, 'YYYY-MM-DDTHH:MM'.
  function demoNow(ctx){
    if(D.ontimeNow) return String(D.ontimeNow).slice(0, 16);
    var s = settings(ctx), day = nyParts(ctx.now || new Date()).day;
    for(var i = 0; i < 7 && s.report_to[dow(day)] !== 'office'; i++) day = addDays(day, -1);
    return day + 'T07:56';
  }
  function label(at){ var h = +at.slice(11, 13); return (h % 12 || 12) + ':' + at.slice(14, 16) + ' ' + (h < 12 ? 'AM' : 'PM'); }
  function meters(lat1, lng1, lat2, lng2){
    var r = Math.PI / 180, a = Math.pow(Math.sin((lat2 - lat1) * r / 2), 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.pow(Math.sin((lng2 - lng1) * r / 2), 2);
    return 2 * 6371000 * Math.asin(Math.sqrt(a));
  }
  function staffOf(ctx, uid){ return (ctx.store.hub_staff || []).filter(function(s){ return s.user_id === uid; })[0] || null; }

  function target(ctx, uid, day, test){
    var s = settings(ctx), who = staffOf(ctx, uid), kind = s.report_to[dow(day)], st = s.start_times[month(day) - 1], r = null;
    if(!who || who.active === false) r = 'not_staff';
    else if(!test && who.role !== 'field') r = 'not_field';
    else if(kind === 'none') r = 'day_off';
    else if((ctx.store.hub_calendar_events || []).some(function(e){ return e.data && String(e.data.type || '').toLowerCase() === 'holiday' && e.data.date === day; })) r = 'holiday';
    else if((ctx.store.hub_time_off_requests || []).some(function(t){ var d = t.data || {}; return t.status === 'approved' && d.staff_id === uid && ((Array.isArray(d.dates) && d.dates.indexOf(day) >= 0) || d.date === day); })) r = 'time_off';
    var tg = null;
    if(!r && kind === 'office') tg = { type: 'office', label: 'Office', address: s.office_address, lat: s.office_lat, lng: s.office_lng, radius_m: s.office_radius_m };
    else if(!r && kind === 'first_job'){
      var fj = test ? testJob(ctx, uid) : firstJob(ctx, uid, day);
      if(!fj) r = test ? 'no_test_job' : 'no_first_job';
      else tg = { type: 'first_job', label: 'First Job', address: fj.address, lat: fj.lat, lng: fj.lng, radius_m: s.job_radius_m, source: fj.source, geo_status: fj.geo_status, job_start: fj.start };
    }
    return { day: day, expected: !r, reason: r || (tg && tg.type === 'first_job' && (tg.lat == null || tg.lng == null) ? 'target_unknown' : null), report_to: kind, start_time: st,
      grace_min: s.grace_min, min_accuracy_m: s.min_accuracy_m, shadow: s.shadow_mode, target: tg };
  }

  // ---------- step 2: first jobs ----------
  // Made-up ServiceMinder first jobs, by tech order: [street address, start]. null: no job that day.
  var DEMO_JOBS = [['412 Oak Hollow Dr, Durham, 27703', '08:00'], ['1180 Briar Gate Ln, Durham, 27713', '08:30'], null,
    ['77 Cedar Ridge Ct, Raleigh, 27612', '08:00'], ['1 Unknown Test Way, Durham', '09:00'], ['905 Mill Pond Rd, Cary, 27519', '08:15'],
    ['230 Sycamore Bend, Morrisville, 27560', '08:00'], ['58 Willow Creek Dr, Durham, 27705', '08:30'], ['16 Falcon Rest Ln, Apex, 27502', '08:00']];
  function norm(a){ return String(a || '').toLowerCase().replace(/[.,;:]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function hash(str){ var h = 2166136261; for(var i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  // The demo geocoder: made-up points within about 12 km of the office; "unknown" / "nowhere" are not found.
  function fakeGeocode(ctx, address){
    if(/unknown|nowhere/i.test(address) || !/\d/.test(address)) return { status: 'not_found' };
    var s = settings(ctx), h = hash(norm(address));
    return { status: 'ok', lat: +(s.office_lat + ((h % 2001) - 1000) / 10000).toFixed(6), lng: +(s.office_lng + (((h >>> 11) % 2001) - 1000) / 10000).toFixed(6), matched: address.toUpperCase() };
  }
  function geoRow(ctx, address){ var n = norm(address); return tbl(ctx, 'hub_ontime_geocodes').filter(function(g){ return g.norm === n; })[0] || null; }
  function geo(ctx, address){
    if(!norm(address)) return { status: 'not_found', lat: null, lng: null, matched: null };
    var g = geoRow(ctx, address);
    return g ? { status: g.status, lat: g.lat, lng: g.lng, matched: g.matched || null } : { status: 'pending', lat: null, lng: null, matched: null };
  }
  function geoRequest(ctx, address){
    var n = norm(address); if(!n) return null;
    var g = geoRow(ctx, address);
    if(!g){ g = { norm: n, address: String(address).trim(), status: 'pending', lat: null, lng: null, tries: 0, requested_at: new Date().toISOString() }; tbl(ctx, 'hub_ontime_geocodes').push(g); }
    return g.status;
  }
  function withGeo(ctx, a){ if(!a) return null; var g = geo(ctx, a.address); return Object.assign({}, a, { lat: g.lat, lng: g.lng, geo_status: g.status, matched: g.matched }); }
  function techIndex(ctx, uid){ var l = ctx.techs; for(var i = 0; i < l.length; i++) if(l[i].user_id === uid) return i; return -1; }
  function smFirst(ctx, uid, day){
    var i = techIndex(ctx, uid), d = dow(day); if(i < 0 || d === 0) return null;
    var spec = DEMO_JOBS[i % DEMO_JOBS.length]; if(!spec) return null;
    return { source: 'serviceminder', address: spec[0], start: spec[1], job_ref: String(880000 + i * 10 + d) };
  }
  function managerRow(ctx, uid, day, source){ return tbl(ctx, 'hub_ontime_first_jobs').filter(function(f){ return f.staff_id === uid && f.day === day && (!source || f.source === source); })
    .sort(function(x, y){ return (y.source === 'manual') - (x.source === 'manual'); })[0] || null; }
  function firstJob(ctx, uid, day){
    var m = managerRow(ctx, uid, day);
    return withGeo(ctx, m ? { source: m.source, address: m.address, start: m.start_time || null, job_ref: null, set_at: m.set_at } : smFirst(ctx, uid, day));
  }
  function testJob(ctx, uid){
    var t = tbl(ctx, 'hub_ontime_test_jobs').filter(function(x){ return x.staff_id === uid; })[0];
    if(!t) return null;
    if(t.lat != null) return { source: 'test', address: t.address || 'Test job', start: null, lat: t.lat, lng: t.lng, geo_status: 'manual', matched: null };
    return withGeo(ctx, { source: 'test', address: t.address, start: null });
  }
  function isMgr(ctx){ return /^(admin|manager)$/.test((ctx.me || {}).role || ''); }
  // ontime_day_json (step 3): the step 1/2 keys, plus the excuse and review, the counted result and late_start. The
  // note and who only for managers (pass ctx).
  function finalOf(d){ if(d.excuse_reason) return 'excused'; var r = d.review_result || d.result; return r === 'needs_review' || r === 'low_accuracy' ? 'review' : r; }
  function nameOf(ctx, uid){ var s = ctx && uid ? staffOf(ctx, uid) : null; return s ? s.display_name : null; }
  function dayJson(d, ctx){
    if(!d) return null;
    var f = finalOf(d);
    var o = { result: d.result, source: d.source, checkin_at: d.checkin_at || null, at_local: d.at_local || null, time_label: d.at_local ? label(d.at_local) : null, target_type: d.target_type || null, target_label: d.target_label || null, target_address: d.target_address || null, target_source: d.target_source || null,
      distance_m: d.distance_m == null ? null : d.distance_m, minutes_late: d.minutes_late == null ? null : d.minutes_late, accuracy_m: d.accuracy_m == null ? null : Math.round(d.accuracy_m), start_time: d.start_time, is_test: !!d.is_test, shadow: d.shadow, excuse_reason: d.excuse_reason || null,
      day: d.day, review_result: d.review_result || null, final: f, late_start: !d.is_test && ['late', 'wrong_location', 'no_checkin'].indexOf(f) >= 0 };
    if(ctx && isMgr(ctx)) Object.assign(o, { excuse_note: d.excuse_note || null, excused_at: d.excused_at || null, excused_by_name: nameOf(ctx, d.excused_by),
      review_note: d.review_note || null, reviewed_at: d.reviewed_at || null, reviewed_by_name: nameOf(ctx, d.reviewed_by) });
    return o;
  }
  function dayRow(ctx, uid, day, test){ return tbl(ctx, 'hub_ontime_days').filter(function(d){ return d.staff_id === uid && d.day === day && !!d.is_test === !!test; })[0] || null; }
  function clockFor(ctx, a){
    var test = !!a.p_test;
    if(test && (ctx.me || {}).role !== 'admin') throw new Error('Only an admin can use Test Mode');
    if(a.p_fake_at && !test) throw new Error('A fake time is for Test Mode only');
    return { at: a.p_fake_at ? String(a.p_fake_at).slice(0, 16) : demoNow(ctx), test: test };
  }
  var tapId = 1000;
  function checkIn(ctx, uid, at, lat, lng, acc, test){
    var day = at.slice(0, 10), t = target(ctx, uid, day, test);
    if(lat == null || lng == null || !isFinite(lat) || !isFinite(lng)) throw new Error('Your location didn’t come through. Try again.');
    if(!t.expected) return { state: 'not_expected', reason: t.reason, day: day, is_test: test };
    var tg = t.target, unknown = t.reason === 'target_unknown', dist = unknown ? null : Math.round(meters(lat, lng, tg.lat, tg.lng));
    var startMin = +t.start_time.slice(0, 2) * 60 + +t.start_time.slice(3, 5), atMin = +at.slice(11, 13) * 60 + +at.slice(14, 16);
    var late = Math.max(0, atMin - startMin);
    var taps = tbl(ctx, 'hub_ontime_taps'), tries = taps.filter(function(x){ return x.staff_id === uid && x.day === day && !!x.is_test === test && x.result === 'retry'; }).length;
    var res = unknown ? 'needs_review' : (acc == null ? 1e9 : acc) > t.min_accuracy_m ? (tries >= 1 ? 'low_accuracy' : 'retry')
      : dist > tg.radius_m ? 'wrong_location' : atMin <= startMin + t.grace_min ? 'on_time' : 'late';
    var prior = dayRow(ctx, uid, day, test);
    // Step 3: a manual No Check-In (excused before any tap) is taken over by the tap; the excuse stays.
    var open = prior && (prior.source === 'manual' || prior.source === 'auto') && !prior.tap_id && prior.result === 'no_checkin';
    var takeover = open && res !== 'retry';
    var tap = { id: ++tapId, staff_id: uid, day: day, tapped_at: new Date().toISOString(), at_local: at, lat: lat, lng: lng, accuracy_m: acc, target_type: tg.type, target_label: tg.label,
      target_address: tg.address, target_source: tg.source || null, distance_m: dist, minutes_late: late, result: res, counted: false, is_test: test };
    taps.push(tap);
    if(takeover){
      tap.counted = true;
      Object.assign(prior, { result: res, source: 'tap', tap_id: tap.id, checkin_at: tap.tapped_at, at_local: at, lat: lat, lng: lng, accuracy_m: acc, target_type: tg.type, target_label: tg.label,
        target_address: tg.address, target_source: tg.source || null, target_lat: tg.lat, target_lng: tg.lng, radius_m: tg.radius_m, distance_m: dist, minutes_late: late, start_time: t.start_time, grace_min: t.grace_min });
      return { state: 'saved', day: day, is_test: test, counted: dayJson(prior, ctx) };
    }
    if(res === 'retry' && (!prior || open)) return { state: 'try_again', day: day, is_test: test, tries: tries + 1, accuracy_m: Math.round(acc), min_accuracy_m: t.min_accuracy_m };
    if(prior) return { state: 'already', day: day, is_test: test, counted: dayJson(prior, ctx) };
    if(res === 'retry') return { state: 'try_again', day: day, is_test: test, tries: tries + 1, accuracy_m: Math.round(acc), min_accuracy_m: t.min_accuracy_m };
    tap.counted = true;
    var row = { id: tap.id, staff_id: uid, day: day, is_test: test, result: res, source: 'tap', tap_id: tap.id, checkin_at: tap.tapped_at, at_local: at, lat: lat, lng: lng, accuracy_m: acc,
      target_type: tg.type, target_label: tg.label, target_address: tg.address, target_source: tg.source || null, target_lat: tg.lat, target_lng: tg.lng, radius_m: tg.radius_m, distance_m: dist, minutes_late: late,
      start_time: t.start_time, grace_min: t.grace_min, shadow: t.shadow };
    tbl(ctx, 'hub_ontime_days').push(row);
    if(D.emit) D.emit('hub_ontime_days', 'INSERT', row, null);
    return { state: 'saved', day: day, is_test: test, counted: dayJson(row, ctx) };
  }

  // ---------- sample check-ins for the demo day ----------
  // [minutes after 7:00, meters from the office, GPS accuracy] for each tech after the first; null = not yet.
  var SAMPLE = [null, [52, 38, 9], [67, 25, 14], [58, 620, 11], [55, 90, 240], [49, 52, 8], null, [58, 12, 10], null];
  function seedOnTime(ctx){
    settings(ctx);
    tbl(ctx, 'hub_ontime_days'); tbl(ctx, 'hub_ontime_taps');
    var now = demoNow(ctx), day = now.slice(0, 10), s = settings(ctx);
    DEMO_JOBS.forEach(function(j){ if(j){ var g = geoRow(ctx, j[0]); if(!g) tbl(ctx, 'hub_ontime_geocodes').push(Object.assign({ norm: norm(j[0]), address: j[0], tries: 1 }, fakeGeocode(ctx, j[0]))); } });
    ctx.techs.forEach(function(tech, i){
      var x = SAMPLE[i % SAMPLE.length]; if(!x) return;
      var t = target(ctx, tech.user_id, day, false);
      if(!t.expected) return;
      var base = t.target && t.target.lat != null ? t.target : { lat: s.office_lat, lng: s.office_lng };
      var at = day + 'T' + pad(7 + Math.floor(x[0] / 60)) + ':' + pad(x[0] % 60);
      var lat = base.lat + x[1] / 111320;   // north of the target by x[1] meters
      if(x[2] > s.min_accuracy_m && t.reason !== 'target_unknown') checkIn(ctx, tech.user_id, at, lat, base.lng, x[2], false);   // the first weak try
      checkIn(ctx, tech.user_id, at, lat, base.lng, x[2], false);
    });
    seedMonth(ctx, day);
  }
  // Step 3: earlier days this month (before the demo day) for the scorecard: mostly on time, a few late or wrong
  // place, one review day, one excused weather day for everyone, and an admin's test row (never counted).
  // Step 4: automatic No Check-In days, by tech order: [nth working day of the month, ...]. Tech 4 reaches the limit.
  var AUTO = { 3: [2, 6], 6: [4] };
  var MONTH = ['on_time', 'on_time', 'late', 'on_time', 'on_time', 'wrong_location', 'on_time', 'on_time', 'low_accuracy', 'on_time', 'late', 'on_time', 'on_time'];
  function seedMonth(ctx, upTo){
    var s = settings(ctx), first = upTo.slice(0, 8) + '01', boss = ctx.manager, k = 0, weather = null;
    for(var day = first; day < upTo; day = addDays(day, 1)){
      var kind = s.report_to[dow(day)]; if(kind === 'none') continue;
      k++;
      if(k === 3 && !weather) weather = day;
      ctx.techs.forEach(function(tech, i){
        if(tech.active === false || dayRow(ctx, tech.user_id, day, false)) return;
        var t = target(ctx, tech.user_id, day, false); if(!t.expected) return;
        var res = t.reason === 'target_unknown' ? 'needs_review' : MONTH[(k * 3 + i * 5) % MONTH.length];
        var stMin = +t.start_time.slice(0, 2) * 60 + +t.start_time.slice(3, 5), late = res === 'late' ? 4 + (i * 7 + k) % 20 : 0;
        var atMin = stMin - (res === 'late' ? -late : 3 + (i + k) % 9), at = day + 'T' + pad(Math.floor(atMin / 60)) + ':' + pad(atMin % 60);
        var tg = t.target || {};
        if((AUTO[i] || []).indexOf(k) >= 0 && day !== weather){
          tbl(ctx, 'hub_ontime_days').push({ id: ++tapId, staff_id: tech.user_id, day: day, is_test: false, result: 'no_checkin', source: 'auto', tap_id: null, target_type: tg.type || null, target_label: tg.label || null,
            target_address: tg.address || null, target_source: tg.source || null, target_lat: tg.lat == null ? null : tg.lat, target_lng: tg.lng == null ? null : tg.lng, radius_m: tg.radius_m || null, start_time: t.start_time, grace_min: t.grace_min, shadow: false });
          return;
        }
        var row = { id: ++tapId, staff_id: tech.user_id, day: day, is_test: false, result: res, source: 'tap', tap_id: tapId, checkin_at: day + 'T12:00:00Z', at_local: at,
          lat: tg.lat, lng: tg.lng, accuracy_m: res === 'low_accuracy' ? 240 : 9 + i, target_type: tg.type, target_label: tg.label, target_address: tg.address || null, target_source: tg.source || null,
          radius_m: tg.radius_m, distance_m: res === 'needs_review' ? null : res === 'wrong_location' ? 540 + i * 13 : 15 + (i * 11 + k) % 90, minutes_late: late, start_time: t.start_time, grace_min: t.grace_min, shadow: false };
        if(day === weather) Object.assign(row, { excuse_reason: 'weather', excuse_note: 'Ice on the roads, start moved to 10', excused_by: boss && boss.user_id, excused_at: day + 'T13:00:00Z' });
        tbl(ctx, 'hub_ontime_days').push(row);
      });
    }
    var admin = ctx.manager;
    if(admin && weather && !dayRow(ctx, admin.user_id, weather, true)) tbl(ctx, 'hub_ontime_days').push({ id: ++tapId, staff_id: admin.user_id, day: weather, is_test: true, result: 'late', source: 'tap', at_local: weather + 'T08:40', target_type: 'office', target_label: 'Office', distance_m: 20, minutes_late: 40, start_time: s.start_times[month(weather) - 1], shadow: s.shadow_mode });
  }
  D.seeders.push(seedOnTime);

  // ---------- rpcs ----------
  D.rpcs.hub_ontime_today = function(a, ctx){
    var c = clockFor(ctx, a || {}), uid = (ctx.me || {}).user_id, day = c.at.slice(0, 10), t = target(ctx, uid, day, c.test);
    t.now_local = c.at; t.is_test = c.test;
    t.tries = tbl(ctx, 'hub_ontime_taps').filter(function(x){ return x.staff_id === uid && x.day === day && !!x.is_test === c.test && x.result === 'retry'; }).length;
    t.counted = dayJson(dayRow(ctx, uid, day, c.test), ctx);
    return t;
  };
  D.rpcs.hub_ontime_check_in = function(a, ctx){
    a = a || {};
    var c = clockFor(ctx, a);
    return checkIn(ctx, (ctx.me || {}).user_id, c.at, +a.p_lat, +a.p_lng, a.p_accuracy == null ? null : +a.p_accuracy, c.test);
  };
  D.rpcs.hub_ontime_board = function(a, ctx){
    a = a || {};
    if(!/^(admin|manager)$/.test((ctx.me || {}).role || '')) throw new Error('Only managers can see the On-Time board');
    var today = demoNow(ctx).slice(0, 10), day = a.p_day || today, s = settings(ctx);
    var people = (ctx.store.hub_staff || []).filter(function(st){ return st.active !== false && st.role === 'field'; }).map(function(st){
      var t = target(ctx, st.user_id, day, false), d = dayRow(ctx, st.user_id, day, false);
      return { staff_id: st.user_id, name: st.display_name, is_test: false, sort: d ? '1' : t.expected ? '0' : '2', expected: t.expected, reason: t.reason, target: t.expected ? t.target : null, day_row: dayJson(d, ctx) };
    });
    if(a.p_show_test) tbl(ctx, 'hub_ontime_days').filter(function(d){ return d.is_test && d.day === day; }).forEach(function(d){
      var st = staffOf(ctx, d.staff_id);
      people.push({ staff_id: d.staff_id, name: st ? st.display_name : 'Someone', is_test: true, sort: '3', expected: true, reason: null, target: null, day_row: dayJson(d, ctx) });
    });
    people.sort(function(x, y){ return x.sort < y.sort ? -1 : x.sort > y.sort ? 1 : x.name < y.name ? -1 : x.name > y.name ? 1 : 0; });
    return { day: day, today: today, report_to: s.report_to[dow(day)], start_time: s.start_times[month(day) - 1], grace_min: s.grace_min, shadow: s.shadow_mode, people: people };
  };
  D.rpcs.hub_ontime_settings_set = function(a, ctx){
    if((ctx.me || {}).role !== 'admin') throw new Error('Only an admin can change On-Time settings');
    var s = settings(ctx), p = (a && a.p) || {};
    if(p.start_times && (p.start_times.length !== 12 || p.start_times.some(function(t){ return !/^([01]\d|2[0-3]):[0-5]\d$/.test(t); }))) throw new Error('Every month needs a start time');
    if(p.report_to && (p.report_to.length !== 7 || p.report_to.some(function(r){ return ['office', 'first_job', 'none'].indexOf(r) < 0; }))) throw new Error('Pick where to report for every day');
    Object.keys(DEFAULTS).forEach(function(k){ if(k !== 'id' && k in p) s[k] = p[k]; });
    s.updated_at = new Date().toISOString(); s.updated_by = (ctx.me || {}).user_id;
    return JSON.parse(JSON.stringify(s));
  };
  D.rpcs.hub_ontime_clear_my_tests = function(a, ctx){
    if((ctx.me || {}).role !== 'admin') throw new Error('Only an admin can use Test Mode');
    var uid = (ctx.me || {}).user_id, days = tbl(ctx, 'hub_ontime_days'), n = 0;
    for(var i = days.length - 1; i >= 0; i--) if(days[i].staff_id === uid && days[i].is_test){ days.splice(i, 1); n++; }
    ctx.store.hub_ontime_taps = tbl(ctx, 'hub_ontime_taps').filter(function(x){ return !(x.staff_id === uid && x.is_test); });
    return n;
  };
  // ---------- step 2 rpcs ----------
  D.rpcs.hub_ontime_first_jobs = function(a, ctx){
    if(!isMgr(ctx)) throw new Error('Only managers can see first jobs');
    var now = demoNow(ctx), today = now.slice(0, 10), s = settings(ctx);
    var day = (a && a.p_day) || (+now.slice(11, 13) >= 12 ? addDays(today, 1) : today);
    var people = ctx.techs.filter(function(st){ return st.active !== false; }).map(function(st){
      var t = target(ctx, st.user_id, day, false), m = managerRow(ctx, st.user_id, day, 'manual'), c = managerRow(ctx, st.user_id, day, 'csv');
      return { staff_id: st.user_id, name: st.display_name, expected: t.expected, reason: t.reason, job: firstJob(ctx, st.user_id, day),
        manual: m ? withGeo(ctx, { address: m.address, start: m.start_time, set_at: m.set_at }) : null,
        csv: c ? withGeo(ctx, { address: c.address, start: c.start_time, set_at: c.set_at }) : null,
        sm: withGeo(ctx, smFirst(ctx, st.user_id, day)), frozen_at: null };
    }).sort(function(x, y){ return x.name < y.name ? -1 : x.name > y.name ? 1 : 0; });
    return { day: day, today: today, now_local: now, report_to: s.report_to[dow(day)], start_time: s.start_times[month(day) - 1], job_radius_m: s.job_radius_m, people: people };
  };
  var HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
  D.rpcs.hub_ontime_first_job_set = function(a, ctx){
    if(!isMgr(ctx)) throw new Error('Only managers can set first jobs');
    a = a || {};
    if(!a.p_day) throw new Error('Pick a day.');
    var who = staffOf(ctx, a.p_staff);
    if(!who || who.active === false || who.role !== 'field') throw new Error('Pick a field tech.');
    var addr = String(a.p_address || '').replace(/\s+/g, ' ').trim().slice(0, 300), st = String(a.p_start || '').trim() || null;
    if(st && !HHMM.test(st)) throw new Error('Start time not understood.');
    var rows = tbl(ctx, 'hub_ontime_first_jobs');
    ctx.store.hub_ontime_first_jobs = rows.filter(function(f){ return !(f.staff_id === a.p_staff && f.day === a.p_day && f.source === 'manual'); });
    if(addr){
      if(addr.length < 3) throw new Error('Add the street address.');
      ctx.store.hub_ontime_first_jobs.push({ staff_id: a.p_staff, day: a.p_day, source: 'manual', address: addr, start_time: st, set_by: (ctx.me || {}).user_id, set_at: new Date().toISOString() });
      geoRequest(ctx, addr);
    }
    return firstJob(ctx, a.p_staff, a.p_day);
  };
  D.rpcs.hub_ontime_first_jobs_import = function(a, ctx){
    if(!isMgr(ctx)) throw new Error('Only managers can import first jobs');
    var input = (a && a.p_rows) || [];
    if(!Array.isArray(input)) throw new Error('Nothing to import.');
    if(input.length > 2000) throw new Error('That file has too many rows (2,000 at most).');
    var staff = (ctx.store.hub_staff || []).filter(function(x){ return x.active !== false; });
    var rows = input.map(function(e, i){
      var who = String(e.who || '').trim(), lw = who.toLowerCase(), addr = String(e.address || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      var st = String(e.start || '').trim() || null, day = /^\d{4}-\d{2}-\d{2}$/.test(String(e.day || '')) && !isNaN(new Date(e.day + 'T12:00:00')) ? e.day : null;
      var ids = who ? staff.filter(function(x){ return String(x.email || '').toLowerCase() === lw || String(x.display_name || '').trim().toLowerCase() === lw; }) : [];
      if(who && !ids.length) ids = staff.filter(function(x){ return x.role === 'field' && String(x.display_name || '').trim().toLowerCase().indexOf(lw + ' ') === 0; });
      var one = ids.length === 1 ? ids[0] : null;
      var err = !who ? 'Tech missing' : !ids.length ? 'No tech matches "' + who.slice(0, 60) + '"' : ids.length > 1 ? 'More than one person matches "' + who.slice(0, 60) + '"'
        : one.role !== 'field' ? one.display_name + ' isn’t a field tech' : !day ? 'Date not understood' : st && !HHMM.test(st) ? 'Start time not understood' : addr.length < 3 ? 'Address missing' : null;
      return { line: e.line || i + 1, ord: i + 1, who: who.slice(0, 80), staff_id: one ? one.user_id : null, name: one ? one.display_name : null, day: day, start: st, address: addr, error: err, first: false };
    });
    var best = {};
    rows.forEach(function(r){ if(r.error) return; var k = r.staff_id + '|' + r.day, b = best[k];
      if(!b || (r.start && (!b.start || r.start < b.start))) best[k] = r; });
    Object.keys(best).forEach(function(k){ best[k].first = true; });
    var saved = 0, days = [];
    if(a && a.p_save){
      rows.forEach(function(r){ if(r.first && days.indexOf(r.day) < 0) days.push(r.day); });
      ctx.store.hub_ontime_first_jobs = tbl(ctx, 'hub_ontime_first_jobs').filter(function(f){ return !(f.source === 'csv' && days.indexOf(f.day) >= 0); });
      rows.forEach(function(r){ if(!r.first) return; saved++;
        ctx.store.hub_ontime_first_jobs.push({ staff_id: r.staff_id, day: r.day, source: 'csv', address: r.address, start_time: r.start, set_by: (ctx.me || {}).user_id, set_at: new Date().toISOString() });
        geoRequest(ctx, r.address); });
    }
    return { rows: rows, saved: saved, days: days, errors: rows.filter(function(r){ return r.error; }).length };
  };
  D.rpcs.hub_ontime_geocode_set = function(a, ctx){
    if(!isMgr(ctx)) throw new Error('Only managers can fix job locations');
    a = a || {};
    var n = norm(a.p_address); if(!n) throw new Error('Add the address.');
    var g = geoRow(ctx, a.p_address);
    if(!g){ g = { norm: n, address: String(a.p_address).trim(), tries: 0 }; tbl(ctx, 'hub_ontime_geocodes').push(g); }
    if(a.p_lat == null && a.p_lng == null) Object.assign(g, { status: 'pending', lat: null, lng: null, matched: null, tries: 0 });
    else {
      var la = +a.p_lat, ln = +a.p_lng;
      if(a.p_lat == null || a.p_lng == null || !isFinite(la) || !isFinite(ln) || la < -90 || la > 90 || ln < -180 || ln > 180) throw new Error('Latitude must be between -90 and 90 and longitude between -180 and 180.');
      Object.assign(g, { status: 'manual', lat: la, lng: ln, matched: null });
    }
    return geo(ctx, a.p_address);
  };
  D.rpcs.hub_ontime_test_job = function(a, ctx){
    if((ctx.me || {}).role !== 'admin') throw new Error('Only an admin can use Test Mode');
    return testJob(ctx, (ctx.me || {}).user_id);
  };
  D.rpcs.hub_ontime_test_job_set = function(a, ctx){
    if((ctx.me || {}).role !== 'admin') throw new Error('Only an admin can use Test Mode');
    a = a || {};
    var uid = (ctx.me || {}).user_id, addr = String(a.p_address || '').trim().slice(0, 300), la = a.p_lat, ln = a.p_lng;
    ctx.store.hub_ontime_test_jobs = tbl(ctx, 'hub_ontime_test_jobs').filter(function(x){ return x.staff_id !== uid; });
    if(!addr && la == null && ln == null) return null;
    if((la == null) !== (ln == null) || (la != null && (!isFinite(+la) || !isFinite(+ln) || +la < -90 || +la > 90 || +ln < -180 || +ln > 180))) throw new Error('Latitude must be between -90 and 90 and longitude between -180 and 180.');
    if(la == null && addr.length < 3) throw new Error('Add an address or a latitude and longitude.');
    ctx.store.hub_ontime_test_jobs.push({ staff_id: uid, address: addr, lat: la == null ? null : +la, lng: ln == null ? null : +ln, set_at: new Date().toISOString() });
    if(la == null) geoRequest(ctx, addr);
    return testJob(ctx, uid);
  };
  // The hub-geocode Edge Function: works the pending queue (a manual location is never overwritten).
  D.fns['hub-geocode'] = function(body, ctx){
    if(!isMgr(ctx)) return { error: 'denied' };
    var out = { ok: true, done: 0, found: 0, not_found: 0, errors: 0 };
    tbl(ctx, 'hub_ontime_geocodes').forEach(function(g){
      if(g.status !== 'pending') return;
      var r = fakeGeocode(ctx, g.address);
      Object.assign(g, { status: r.status, lat: r.lat == null ? null : r.lat, lng: r.lng == null ? null : r.lng, matched: r.matched || null, tries: (g.tries || 0) + 1, geocoded_at: new Date().toISOString() });
      out.done++; out[r.status === 'ok' ? 'found' : 'not_found']++;
    });
    return out;
  };

  // ---------- step 3 rpcs (docs/migrations/20261216120000_ontime_step3.sql) ----------
  var EXCUSES = ['weather', 'job_changed', 'appointment', 'gps_issue', 'other'];
  function settle(ctx, a){
    if(!isMgr(ctx)) throw new Error('Only managers can excuse or review a day');
    if(!a.p_staff || !a.p_day) throw new Error('Pick a tech and a day.');
    if(!a.p_test && a.p_staff === (ctx.me || {}).user_id) throw new Error('Someone else has to excuse or review your own day.');
    return demoNow(ctx).slice(0, 10);
  }
  function logIt(ctx, a, action, extra){ tbl(ctx, 'hub_ontime_day_log').push(Object.assign({ staff_id: a.p_staff, day: a.p_day, is_test: !!a.p_test, action: action, by_user: (ctx.me || {}).user_id, at: new Date().toISOString() }, extra || {})); }
  D.rpcs.hub_ontime_excuse = function(a, ctx){
    a = a || {};
    var today = settle(ctx, a), test = !!a.p_test, note = String(a.p_note || '').trim().slice(0, 500);
    if(EXCUSES.indexOf(a.p_reason) < 0) throw new Error('Pick a reason.');
    if(!note) throw new Error('Add a note.');
    var d = dayRow(ctx, a.p_staff, a.p_day, test), now = new Date().toISOString(), me = (ctx.me || {}).user_id;
    if(!d){
      if(test) throw new Error('There is no test check-in on that day.');
      if(a.p_day > addDays(today, 31)) throw new Error('You can excuse a day up to 31 days ahead.');
      var t = target(ctx, a.p_staff, a.p_day, false), tg = t.target || {};
      if(!t.expected) throw new Error('That tech isn’t expected to check in that day.');
      d = { id: ++tapId, staff_id: a.p_staff, day: a.p_day, is_test: false, result: 'no_checkin', source: 'manual', tap_id: null, target_type: tg.type || null, target_label: tg.label || null,
        target_address: tg.address || null, target_source: tg.source || null, start_time: t.start_time, grace_min: t.grace_min, shadow: settings(ctx).shadow_mode };
      tbl(ctx, 'hub_ontime_days').push(d);
    }
    Object.assign(d, { excuse_reason: a.p_reason, excuse_note: note, excused_by: me, excused_at: now });
    logIt(ctx, a, 'excuse', { reason: a.p_reason, note: note, result: d.result });
    return dayJson(d, ctx);
  };
  D.rpcs.hub_ontime_unexcuse = function(a, ctx){
    a = a || {};
    var today = settle(ctx, a), d = dayRow(ctx, a.p_staff, a.p_day, !!a.p_test);
    if(!d || !d.excuse_reason) throw new Error('That day isn’t excused.');
    logIt(ctx, a, 'unexcuse', { reason: d.excuse_reason, result: d.result });
    if(d.source === 'manual' && !d.tap_id && a.p_day >= today){ ctx.store.hub_ontime_days = tbl(ctx, 'hub_ontime_days').filter(function(x){ return x !== d; }); return null; }
    Object.assign(d, { excuse_reason: null, excuse_note: null, excused_by: null, excused_at: null });
    return dayJson(d, ctx);
  };
  D.rpcs.hub_ontime_review = function(a, ctx){
    a = a || {};
    settle(ctx, a);
    var d = dayRow(ctx, a.p_staff, a.p_day, !!a.p_test), note = String(a.p_note || '').trim().slice(0, 500);
    if(!d) throw new Error('Nothing to review on that day.');
    if(d.result !== 'needs_review' && d.result !== 'low_accuracy') throw new Error('Only a Needs Review or Low GPS day can be given a result.');
    if(a.p_result == null){ Object.assign(d, { review_result: null, review_note: null, reviewed_by: null, reviewed_at: null }); logIt(ctx, a, 'clear_review', { result: d.result }); return dayJson(d, ctx); }
    if(a.p_result !== 'on_time' && a.p_result !== 'late') throw new Error('Pick On Time or Late.');
    if(!note) throw new Error('Add a note.');
    Object.assign(d, { review_result: a.p_result, review_note: note, reviewed_by: (ctx.me || {}).user_id, reviewed_at: new Date().toISOString() });
    logIt(ctx, a, 'review', { note: note, result: a.p_result });
    return dayJson(d, ctx);
  };
  function monthRange(ctx, m){ var from = String(m || demoNow(ctx)).slice(0, 8) + '01'; var n = new Date(from + 'T12:00:00'); n.setMonth(n.getMonth() + 1); n.setDate(0); return { from: from, to: n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate()) }; }
  D.rpcs.hub_ontime_scorecard = function(a, ctx){
    if(!isMgr(ctx)) throw new Error('Only managers can see the scorecard');
    var r = monthRange(ctx, a && a.p_month), s = settings(ctx);
    var rows = tbl(ctx, 'hub_ontime_days').filter(function(d){ return !d.is_test && d.day >= r.from && d.day <= r.to; });
    var ids = (ctx.store.hub_staff || []).filter(function(x){ return x.active !== false && x.role === 'field'; }).map(function(x){ return x.user_id; });
    rows.forEach(function(d){ if(ids.indexOf(d.staff_id) < 0) ids.push(d.staff_id); });
    var people = ids.map(function(uid){
      var st = staffOf(ctx, uid), c = { on_time: 0, late: 0, wrong_location: 0, no_checkin: 0, review: 0, excused: 0 }, n = 0, counted = 0;
      rows.forEach(function(d){ if(d.staff_id !== uid) return; n++; var f = finalOf(d); if(f in c) c[f]++; if(!d.shadow && ['late', 'wrong_location', 'no_checkin'].indexOf(f) >= 0) counted++; });
      return Object.assign({ staff_id: uid, name: st ? st.display_name : 'Someone', active: !!(st && st.active !== false && st.role === 'field'), days: n, late_starts: c.late + c.wrong_location + c.no_checkin,
        counted_late_starts: counted, bonus_flag: !s.shadow_mode && counted >= s.late_limit }, c);
    }).sort(function(x, y){ return x.name < y.name ? -1 : x.name > y.name ? 1 : 0; });
    return { month: r.from, from: r.from, to: r.to, today: demoNow(ctx).slice(0, 10), shadow: s.shadow_mode, late_limit: s.late_limit, bonus_on: !s.shadow_mode, people: people };
  };
  // Step 4, Test Mode: the No Check-In marker for the admin's own test day at the fake time.
  function autoDue(day, start, grace){ var m = +start.slice(0, 2) * 60 + +start.slice(3, 5) + Math.max(60, grace || 0); return day + 'T' + pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  D.rpcs.hub_ontime_test_autocheck = function(a, ctx){
    a = a || {};
    if(!a.p_fake_at) throw new Error('Pick a fake date and time.');
    var c = clockFor(ctx, { p_test: true, p_fake_at: a.p_fake_at }), uid = (ctx.me || {}).user_id, day = c.at.slice(0, 10);
    var d = dayRow(ctx, uid, day, true);
    if(d) return { state: 'already', day: day, counted: dayJson(d, ctx) };
    var t = target(ctx, uid, day, true);
    if(!t.expected) return { state: 'not_expected', day: day, reason: t.reason };
    var due = autoDue(day, t.start_time, t.grace_min);
    if(c.at < due) return { state: 'not_yet', day: day, due_at: due, counted: null };
    var tg = t.target || {};
    d = { id: ++tapId, staff_id: uid, day: day, is_test: true, result: 'no_checkin', source: 'auto', tap_id: null, target_type: tg.type || null, target_label: tg.label || null, target_address: tg.address || null,
      target_source: tg.source || null, target_lat: tg.lat == null ? null : tg.lat, target_lng: tg.lng == null ? null : tg.lng, radius_m: tg.radius_m || null, start_time: t.start_time, grace_min: t.grace_min, shadow: t.shadow };
    tbl(ctx, 'hub_ontime_days').push(d);
    return { state: 'marked', day: day, due_at: due, counted: dayJson(d, ctx) };
  };
  D.rpcs.hub_ontime_tech_month = function(a, ctx){
    if(!isMgr(ctx)) throw new Error('Only managers can see the scorecard');
    a = a || {};
    var r = monthRange(ctx, a.p_month), st = staffOf(ctx, a.p_staff);
    var days = tbl(ctx, 'hub_ontime_days').filter(function(d){ return d.staff_id === a.p_staff && !d.is_test && d.day >= r.from && d.day <= r.to; })
      .sort(function(x, y){ return x.day < y.day ? -1 : 1; }).map(function(d){ return dayJson(d, ctx); });
    return { staff_id: a.p_staff, name: st ? st.display_name : 'Someone', month: r.from, today: demoNow(ctx).slice(0, 10), days: days };
  };

  // Test hook: after setting HQDemo.ontimeNow, sample check-ins for that day instead (test rows and settings kept).
  D.ontime = {
    demoNow: function(){ return demoNow(D.makeCtx(D.ensureStore(), D.me)); },
    firstJob: function(uid, day){ return firstJob(D.makeCtx(D.ensureStore(), D.me), uid, day); },
    reseed: function(){
      var ctx = D.makeCtx(D.ensureStore(), D.me);
      ctx.store.hub_ontime_days = tbl(ctx, 'hub_ontime_days').filter(function(d){ return d.is_test; });
      ctx.store.hub_ontime_taps = tbl(ctx, 'hub_ontime_taps').filter(function(x){ return x.is_test; });
      seedOnTime(ctx);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
