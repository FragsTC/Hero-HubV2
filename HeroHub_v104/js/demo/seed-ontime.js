// Demo mode: On-Time (js/ontime.js, js/ontime-checkin.js). Sample check-ins for the crew and the On-Time rpcs, ported
// from docs/migrations/20261214120000_ontime_step1.sql so the demo follows the same rules.
// The demo's clock: HQDemo.ontimeNow ('YYYY-MM-DDTHH:MM', Eastern) when a test sets it; otherwise 7:56 AM on today, or
// on the latest office day when today isn't one, so the board and the tech's check-in always have something to show.
// The tech persona (the first field tech) is left unchecked so the guest can check in.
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
    else if(kind === 'first_job') r = 'first_job_pending';
    return { day: day, expected: !r, reason: r, report_to: kind, start_time: st, grace_min: s.grace_min, min_accuracy_m: s.min_accuracy_m, shadow: s.shadow_mode,
      target: !r && kind === 'office' ? { type: 'office', label: 'Office', address: s.office_address, lat: s.office_lat, lng: s.office_lng, radius_m: s.office_radius_m } : null };
  }
  function dayJson(d){
    if(!d) return null;
    return { result: d.result, source: d.source, checkin_at: d.checkin_at, at_local: d.at_local, time_label: label(d.at_local), target_type: d.target_type, target_label: d.target_label,
      distance_m: d.distance_m, minutes_late: d.minutes_late, accuracy_m: Math.round(d.accuracy_m || 0), start_time: d.start_time, is_test: !!d.is_test, shadow: d.shadow, excuse_reason: d.excuse_reason || null };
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
    var tg = t.target, dist = Math.round(meters(lat, lng, tg.lat, tg.lng));
    var startMin = +t.start_time.slice(0, 2) * 60 + +t.start_time.slice(3, 5), atMin = +at.slice(11, 13) * 60 + +at.slice(14, 16);
    var late = Math.max(0, atMin - startMin);
    var taps = tbl(ctx, 'hub_ontime_taps'), tries = taps.filter(function(x){ return x.staff_id === uid && x.day === day && !!x.is_test === test && x.result === 'retry'; }).length;
    var res = (acc == null ? 1e9 : acc) > t.min_accuracy_m ? (tries >= 1 ? 'low_accuracy' : 'retry')
      : dist > tg.radius_m ? 'wrong_location' : atMin <= startMin + t.grace_min ? 'on_time' : 'late';
    var prior = dayRow(ctx, uid, day, test);
    var tap = { id: ++tapId, staff_id: uid, day: day, tapped_at: new Date().toISOString(), at_local: at, lat: lat, lng: lng, accuracy_m: acc, target_type: tg.type, target_label: tg.label,
      distance_m: dist, minutes_late: late, result: res, counted: false, is_test: test };
    taps.push(tap);
    if(prior) return { state: 'already', day: day, is_test: test, counted: dayJson(prior) };
    if(res === 'retry') return { state: 'try_again', day: day, is_test: test, tries: tries + 1, accuracy_m: Math.round(acc), min_accuracy_m: t.min_accuracy_m };
    tap.counted = true;
    var row = { id: tap.id, staff_id: uid, day: day, is_test: test, result: res, source: 'tap', tap_id: tap.id, checkin_at: tap.tapped_at, at_local: at, lat: lat, lng: lng, accuracy_m: acc,
      target_type: tg.type, target_label: tg.label, target_lat: tg.lat, target_lng: tg.lng, radius_m: tg.radius_m, distance_m: dist, minutes_late: late,
      start_time: t.start_time, grace_min: t.grace_min, shadow: t.shadow };
    tbl(ctx, 'hub_ontime_days').push(row);
    if(D.emit) D.emit('hub_ontime_days', 'INSERT', row, null);
    return { state: 'saved', day: day, is_test: test, counted: dayJson(row) };
  }

  // ---------- sample check-ins for the demo day ----------
  // [minutes after 7:00, meters from the office, GPS accuracy] for each tech after the first; null = not yet.
  var SAMPLE = [null, [52, 38, 9], [67, 25, 14], [58, 620, 11], [55, 90, 240], [49, 52, 8], null, [58, 12, 10], null];
  function seedOnTime(ctx){
    settings(ctx);
    tbl(ctx, 'hub_ontime_days'); tbl(ctx, 'hub_ontime_taps');
    var now = demoNow(ctx), day = now.slice(0, 10), s = settings(ctx);
    ctx.techs.forEach(function(tech, i){
      var x = SAMPLE[i % SAMPLE.length]; if(!x) return;
      if(!target(ctx, tech.user_id, day, false).expected) return;
      var at = day + 'T' + pad(7 + Math.floor(x[0] / 60)) + ':' + pad(x[0] % 60);
      var lat = s.office_lat + x[1] / 111320;   // north of the office by x[1] meters
      if(x[2] > s.min_accuracy_m) checkIn(ctx, tech.user_id, at, lat, s.office_lng, x[2], false);   // the first weak try
      checkIn(ctx, tech.user_id, at, lat, s.office_lng, x[2], false);
    });
  }
  D.seeders.push(seedOnTime);

  // ---------- rpcs ----------
  D.rpcs.hub_ontime_today = function(a, ctx){
    var c = clockFor(ctx, a || {}), uid = (ctx.me || {}).user_id, day = c.at.slice(0, 10), t = target(ctx, uid, day, c.test);
    t.now_local = c.at; t.is_test = c.test;
    t.tries = tbl(ctx, 'hub_ontime_taps').filter(function(x){ return x.staff_id === uid && x.day === day && !!x.is_test === c.test && x.result === 'retry'; }).length;
    t.counted = dayJson(dayRow(ctx, uid, day, c.test));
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
      return { staff_id: st.user_id, name: st.display_name, is_test: false, sort: d ? '1' : t.expected ? '0' : '2', expected: t.expected, reason: t.reason, day_row: dayJson(d) };
    });
    if(a.p_show_test) tbl(ctx, 'hub_ontime_days').filter(function(d){ return d.is_test && d.day === day; }).forEach(function(d){
      var st = staffOf(ctx, d.staff_id);
      people.push({ staff_id: d.staff_id, name: st ? st.display_name : 'Someone', is_test: true, sort: '3', expected: true, reason: null, day_row: dayJson(d) });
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
  // Test hook: after setting HQDemo.ontimeNow, sample check-ins for that day instead (test rows and settings kept).
  D.ontime = {
    demoNow: function(){ return demoNow(D.makeCtx(D.ensureStore(), D.me)); },
    reseed: function(){
      var ctx = D.makeCtx(D.ensureStore(), D.me);
      ctx.store.hub_ontime_days = tbl(ctx, 'hub_ontime_days').filter(function(d){ return d.is_test; });
      ctx.store.hub_ontime_taps = tbl(ctx, 'hub_ontime_taps').filter(function(x){ return x.is_test; });
      seedOnTime(ctx);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
