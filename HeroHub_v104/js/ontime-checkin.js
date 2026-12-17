// On-Time check-in (docs/superpowers/specs/2026-12-14-ontime-design.md, step 1): the first thing Start My Day does.
// js/fieldops.js calls hqOnTime.gate(root, stillCurrent) when the Start stepper is about to show. The gate asks the
// database what today needs (hub_ontime_today). When a check-in is due it shows a short screen in the My Day page:
// the plain-words privacy line, one Check In button that reads the location once (high accuracy), then the result
// (green On Time / red Late or Wrong Location / amber weak GPS) and Continue, which resolves the gate and the
// stepper shows as before. It resolves at once (no screen) when there is nothing to check in for: not a field tech,
// a day with no report-to target (weekend), time off or a holiday, a first-job day with no first job, already checked
// in (today's result then shows small above the stepper), or the database doesn't have the On-Time functions yet.
// Tue/Thu (step 2): the target is the tech's first job (its street address shows on the screen and the result). If
// that address couldn't be placed on the map (reason target_unknown) the tap is still saved, as Needs Review.
// Test Mode never opens the real Start My Day steps: every way out of a test check-in goes back to the On-Time page.
// Step 4: a day already marked No Check-In (automatically an hour after the start, or by a manager's excuse set ahead)
// still asks for the check-in; the tap takes the row over in the database (the late time is recorded, an excuse stays).
// The location is read only inside the Check In tap and sent only with it; nothing here watches it.
//
// Test Mode (admins only; set on the On-Time page, js/ontime.js): a fake date, time and location kept on this device
// (localStorage 'hh-ontime-test'). With it on, a banner shows on the check-in screen, the fake values go to the
// database with p_test = true, and the row is stored is_test (the server refuses a fake time from anyone else).
(function(){
  'use strict';
  var TEST_KEY = 'hh-ontime-test';
  function db(){ return window.HubDB && window.HubDB.client; }
  function me(){ return window.authUser || {}; }
  function role(){ return String(me().role || '').toLowerCase(); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 20) : ''; }

  // ---------- Test Mode (per device) ----------
  function testCfg(){ try{ return JSON.parse(localStorage.getItem(TEST_KEY) || 'null') || {}; }catch(e){ return {}; } }
  function setTestCfg(c){ try{ if(c) localStorage.setItem(TEST_KEY, JSON.stringify(c)); else localStorage.removeItem(TEST_KEY); }catch(e){} }
  function testOn(){ return role() === 'admin' && !!testCfg().on; }
  function fakeAt(c){ return c.date && c.time ? c.date + 'T' + c.time + ':00' : null; }

  // ---------- words ----------
  function hm(label){ return String(label || '').replace(/\s?[AP]M$/i, ''); }   // '7:54 AM' -> '7:54'
  function clock(t){   // '08:00' -> '8:00 AM'
    var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); if(!m) return t || '';
    var h = +m[1]; return (h % 12 || 12) + ':' + m[2] + ' ' + (h < 12 ? 'AM' : 'PM');
  }
  function meters(n){ n = Math.round(+n || 0); return n >= 1000 ? (n / 1609.34).toFixed(1) + ' mi' : n + ' m'; }
  var PRIVACY = 'Hero HQ reads your location once, only when you tap Check In. It doesn’t track you during the day.';
  // What a counted result says: { tone, title, sub }. An excused day (step 3) says so after the result.
  var EXCUSE_WORDS = { weather: 'Weather Day', job_changed: 'First Job Canceled or Moved', appointment: 'Approved Appointment', gps_issue: 'GPS or App Issue', other: 'Other' };
  function sayResult(c){
    var r = sayPlain(c);
    if(c && c.excuse_reason) r.sub = (r.sub ? r.sub + ' ' : '') + 'Excused by your manager: ' + (EXCUSE_WORDS[c.excuse_reason] || 'Other') + '.';
    return r;
  }
  function sayPlain(c){
    var place = c.target_label || 'Office', t = hm(c.time_label), st = clock(c.start_time);
    var at = c.target_type === 'first_job' && c.target_address ? ' (' + c.target_address + ')' : '';
    if(c.result === 'on_time') return { tone: 'ok', icon: 'check-circle', title: 'On Time, ' + t + ' at ' + place, sub: 'Start time ' + st + '. You were ' + meters(c.distance_m) + ' from the ' + place.toLowerCase() + at + '.' };
    if(c.result === 'late') return { tone: 'bad', icon: 'clock-hour-4', title: 'Late, ' + t, sub: c.minutes_late + ' min after ' + st + ' at the ' + place.toLowerCase() + at + '.' };
    if(c.result === 'wrong_location') return { tone: 'bad', icon: 'alert-triangle', title: 'Wrong Location, ' + t, sub: 'You were ' + meters(c.distance_m) + ' from the ' + place.toLowerCase() + at + '. Your manager will see this.' };
    if(c.result === 'low_accuracy') return { tone: 'warn', icon: 'alert-triangle', title: 'Saved for Review, ' + t, sub: 'Your GPS signal was weak (within ' + meters(c.accuracy_m) + '), so a manager will look at this one.' };
    if(c.result === 'needs_review') return { tone: 'warn', icon: 'alert-triangle', title: 'Saved for Review, ' + t, sub: 'Your first job’s address couldn’t be found on the map, so a manager will check this one.' + (c.minutes_late ? ' Checked in ' + c.minutes_late + ' min after ' + st + '.' : '') };
    if(c.result === 'no_checkin') return { tone: 'bad', icon: 'alert-triangle', title: 'No Check-In', sub: c.source === 'auto' ? 'Nothing was recorded within an hour of the start time.' : 'Nothing was recorded by the start time.' };
    return { tone: 'info', icon: 'info', title: 'Checked In, ' + t, sub: '' };
  }

  // ---------- the phone header while checking in ----------
  function hero(big, sub){
    var root = document.getElementById('fo-myday-root'); if(!root || !window.hqHero) return;
    var box = document.getElementById('myd-hero');
    if(!box){ box = document.createElement('div'); box.id = 'myd-hero'; root.parentNode.insertBefore(box, root); }
    if(!window.hqHero.phone()){ box.innerHTML = ''; return; }
    box.innerHTML = window.hqHero({ icon: 'clock-hour-4', title: 'My Day', sub: 'Check in first', cls: 'myd-hero ot-hero',
      body: '<div class="pgh-big md-hbig">' + esc(big) + '</div>' + (sub ? '<p class="pgh-sub">' + esc(sub) + '</p>' : '') });
  }
  // Today's result, small, above the stepper.
  function chip(c){
    var root = document.getElementById('fo-myday-root'); if(!root) return;
    var el = document.getElementById('ot-today-chip');
    if(!c){ if(el) el.remove(); return; }
    if(!el){ el = document.createElement('div'); el.id = 'ot-today-chip'; root.parentNode.insertBefore(el, root); }
    var r = sayResult(c);
    el.className = 'ot-chip is-' + r.tone;
    el.innerHTML = ic(r.icon, 18) + '<span><b>Checked In:</b> ' + esc(r.title) + (c.is_test ? ' <em class="ot-testtag">Test</em>' : '') + '</span>';
  }

  // ---------- the database ----------
  function missingFn(err){ var m = String((err && (err.message || err.details)) || ''); return (err && err.code === 'PGRST202') || /could not find the function|does not exist|schema cache/i.test(m); }
  async function rpc(fn, args){
    var res; try{ res = await db().rpc(fn, args); }catch(e){ res = { error: e }; }
    return res || { data: null, error: null };
  }
  function args(extra){
    var a = extra || {};
    if(testOn()){ var c = testCfg(); a.p_test = true; a.p_fake_at = fakeAt(c); }
    return a;
  }

  // ---------- location ----------
  function readLocation(){
    if(testOn()){
      var c = testCfg();
      if(c.lat == null || c.lng == null) return Promise.reject({ code: 'test', message: 'Pick a Test Mode location on the On-Time page.' });
      return Promise.resolve({ lat: +c.lat, lng: +c.lng, acc: +(c.acc || 15) });
    }
    if(!navigator.geolocation) return Promise.reject({ code: 2 });
    return new Promise(function(res, rej){
      navigator.geolocation.getCurrentPosition(function(p){ res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); },
        function(e){ rej(e || { code: 2 }); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    });
  }
  function locError(e){
    if(e && e.code === 'test') return e.message;
    if(e && e.code === 1) return 'Location is off for Hero HQ. Turn it on for this app in your phone’s settings, then try again.';
    if(e && e.code === 3) return 'Your phone took too long to find your location. Step outside or near a window, then try again.';
    return 'Couldn’t read your location. Try again.';
  }

  // ---------- the screen ----------
  function banner(){
    if(!testOn()) return '';
    var c = testCfg();
    return '<div class="ot-testbar" role="status">' + ic('alert-triangle', 18) + '<span><b>Test Mode.</b> ' + esc((c.date ? new Date(c.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'Today') + ' at ' + clock(c.time || '')) + ', ' + esc(c.label || 'custom location') + '. Saved as a test, never counted.</span></div>';
  }
  function card(inner, tone){ return '<section class="ot-card' + (tone ? ' is-' + tone : '') + '" aria-live="polite">' + banner() + inner + '</section>'; }

  // Shows the check-in and resolves when the person moves on. stillCurrent(): false once My Day was opened again.
  function gate(root, stillCurrent){
    stillCurrent = stillCurrent || function(){ return true; };
    return new Promise(function(done){
      var finished = false, today = null;
      var testing = testOn();
      function finish(counted){ if(finished) return; finished = true; chip(counted || null); done(); }
      // Test Mode: back to the On-Time page instead of the real Start My Day steps.
      function leave(){ if(finished) return; finished = true; chip(null); if(typeof window.goTo === 'function') window.goTo('ontime'); }
      function out(counted){ if(testing) return leave(); finish(counted); }
      chip(null);   // a result shown from an earlier check-in (or a cleared test) never sits over a new one
      if(!root || !db() || !me().uid){ finish(); return; }
      if(role() !== 'field' && !testOn()){ finish(); return; }   // only field techs are expected (admins test with Test Mode)

      root.innerHTML = card('<div class="ot-wait" role="status">' + ic('clock-hour-4', 22) + '<span>Checking today…</span></div>');
      load();

      async function load(){
        var res = await rpc('hub_ontime_today', args());
        if(!stillCurrent()) return finish();
        if(res.error){
          if(missingFn(res.error)) return out();
          return fail('Couldn’t reach Hero HQ to check you in. Check your signal, then try again.', load);
        }
        today = res.data;
        if(!today || typeof today !== 'object') return out();
        if(today.counted && !open(today.counted)) return testing ? show(today.counted, true) : finish(today.counted);
        if(!today.expected || !today.target) return testing ? testSkip() : finish();
        ask();
      }
      // A No Check-In with no tap yet (auto, or a manual excuse set ahead) still takes a check-in.
      function open(c){ return c.result === 'no_checkin' && (c.source === 'auto' || c.source === 'manual'); }
      // Test Mode on a day that asks nothing of the tester: say why, and go back.
      function testSkip(){
        var why = { no_test_job: 'This is a first-job day and you haven’t set a test first job. Set one on the Test Mode tab.', no_first_job: 'No first job this day.',
          day_off: 'This day has no check-in.', holiday: 'This day is a company holiday.', time_off: 'You have approved time off this day.' }[today.reason] || 'Nothing to check in for this day.';
        hero('Check In', 'Test Mode');
        root.innerHTML = card('<div class="hq-alert is-info ot-note">' + ic('info', 18) + '<span>' + esc(why) + '</span></div>' +
          '<button type="button" class="m3-btn is-filled ot-go" data-ot-continue><span>Back to Test Mode</span>' + ic('chevron-right', 20) + '</button>');
        root.querySelector('[data-ot-continue]').addEventListener('click', leave);
      }
      function ask(note){
        var t = today.target || {}, job = t.type === 'first_job';
        hero('Check In', t.label + ', start ' + clock(today.start_time));
        root.innerHTML = card(
          '<div class="ot-head"><span class="ot-ic">' + ic('clock-hour-4', 26) + '</span><div><h2 class="ot-title" data-no-tc>Check in first</h2>' +
          '<p class="ot-sub">Today you report to ' + (job ? 'your <b>first job</b>' : 'the <b>' + esc(String(t.label || 'office').toLowerCase()) + '</b>') + ' by <b>' + esc(clock(today.start_time)) + '</b>.</p></div></div>' +
          (job ? '<div class="ot-place" data-ot-place>' + ic('map-point', 20) + '<div><b>' + esc(t.address || 'Address not set') + '</b>' +
            (t.job_start ? '<small>Job scheduled ' + esc(clock(t.job_start)) + '</small>' : '') + '</div></div>' : '') +
          (job && today.reason === 'target_unknown' ? '<div class="hq-alert is-info ot-note">' + ic('info', 18) + '<span>This address couldn’t be found on the map, so your check-in will be saved for a manager to review.</span></div>' : '') +
          (today.counted && today.counted.source === 'auto' ? '<div class="hq-alert is-warn ot-note" data-ot-autonote>' + ic('alert-triangle', 18) + '<span>Today is marked No Check-In because nothing was recorded within an hour of the start time. Check in now to record when you got here.</span></div>' : '') +
          (note ? '<div class="hq-alert is-warn ot-note">' + ic('alert-triangle', 18) + '<span>' + esc(note) + '</span></div>' : '') +
          '<p class="ot-privacy">' + ic('lock', 16) + '<span>' + esc(PRIVACY) + '</span></p>' +
          '<button type="button" class="m3-btn is-filled ot-go" data-ot-checkin>' + ic('check-circle', 20) + '<span>Check in</span></button>');
        root.querySelector('[data-ot-checkin]').addEventListener('click', tap);
      }
      async function tap(){
        var b = root.querySelector('[data-ot-checkin]'); if(b){ b.disabled = true; b.innerHTML = ic('clock-hour-4', 20) + '<span>Finding You…</span>'; }
        var loc;
        try{ loc = await readLocation(); }
        catch(e){ if(!stillCurrent()) return finish(); return fail(locError(e), function(){ ask(); }); }
        if(!stillCurrent()) return finish();
        var res = await rpc('hub_ontime_check_in', args({ p_lat: loc.lat, p_lng: loc.lng, p_accuracy: loc.acc }));
        if(!stillCurrent()) return finish();
        if(res.error){
          if(missingFn(res.error)) return out();
          return fail('Couldn’t save your check-in. Check your signal, then try again.', function(){ ask(); });
        }
        var r = res.data || {};
        if(r.state === 'try_again'){
          return ask('Your phone’s location was only accurate to ' + meters(r.accuracy_m) + '. Step outside or away from buildings, then tap Check In again.');
        }
        if((r.state === 'saved' || r.state === 'already') && r.counted) return show(r.counted, r.state === 'already');
        out();
      }
      function show(c, already){
        var s = sayResult(c);
        hero({ ok: 'On Time', bad: c.result === 'late' ? 'Late' : 'Wrong Location', warn: 'For Review', info: 'Checked In' }[s.tone] || 'Checked In', c.is_test ? 'Test check-in saved' : 'Tap Continue to start your day');
        root.innerHTML = card(
          '<div class="ot-result is-' + s.tone + '" data-ot-result="' + esc(c.result) + '"><span class="ot-ric">' + ic(s.icon, 34) + '</span>' +
          '<h2 class="ot-rtitle" data-no-tc>' + esc(s.title) + '</h2><p class="ot-rsub">' + esc(s.sub) + '</p>' +
          (already ? '<p class="ot-rsub ot-muted">You had already checked in today, so this tap didn’t change it.</p>' : '') + '</div>' +
          (c.is_test || testing
            // Test Mode never opens the real Start My Day steps, so a test can't save real truck or engine-hour records.
            ? '<button type="button" class="m3-btn is-filled ot-go" data-ot-continue><span>Done, Back to Test Mode</span>' + ic('chevron-right', 20) + '</button>'
            : '<button type="button" class="m3-btn is-filled ot-go" data-ot-continue><span>Continue to Start My Day</span>' + ic('chevron-right', 20) + '</button>'), s.tone);
        root.querySelector('[data-ot-continue]').addEventListener('click', function(){
          if(c.is_test || testing) return leave();
          finish(c);
        });
        try{ root.querySelector('[data-ot-continue]').focus({ preventScroll: true }); }catch(e){}
      }
      function fail(msg, retry){
        hero('Check In', 'Not saved yet');
        root.innerHTML = card(
          '<div class="hq-alert is-bad ot-note">' + ic('alert-triangle', 18) + '<span>' + esc(msg) + '</span></div>' +
          '<p class="ot-privacy">' + ic('lock', 16) + '<span>' + esc(PRIVACY) + '</span></p>' +
          '<div class="ot-btns"><button type="button" class="m3-btn is-filled" data-ot-retry>' + ic('refresh', 20) + '<span>Try again</span></button>' +
          '<button type="button" class="m3-btn is-outlined" data-ot-skip><span>Skip for now</span></button></div>');
        root.querySelector('[data-ot-retry]').addEventListener('click', function(){ root.innerHTML = card('<div class="ot-wait" role="status">' + ic('clock-hour-4', 22) + '<span>Checking today…</span></div>'); retry(); });
        root.querySelector('[data-ot-skip]').addEventListener('click', function(){ out(); });
      }
    });
  }

  // For the React My Day page (src/myday), which draws this same check-in: the database calls and the location read,
  // without the drawing. today() / checkIn() resolve to { data, error }; missing(error) is true when the database
  // doesn't have the On-Time functions yet (then nothing is asked).
  window.hqOnTime = { gate: gate, testCfg: testCfg, setTestCfg: setTestCfg, testOn: testOn, sayResult: sayResult, EXCUSE_WORDS: EXCUSE_WORDS, clock: clock, meters: meters, PRIVACY: PRIVACY,
    ready: function(){ return !!(db() && me().uid); }, role: role,
    today: function(){ return rpc('hub_ontime_today', args()); },
    checkIn: function(loc){ return rpc('hub_ontime_check_in', args({ p_lat: loc.lat, p_lng: loc.lng, p_accuracy: loc.acc })); },
    readLocation: readLocation, locError: locError, missing: missingFn };
})();
