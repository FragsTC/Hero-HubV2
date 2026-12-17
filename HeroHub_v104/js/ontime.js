// On-Time (managers and admins; docs/superpowers/specs/2026-12-14-ontime-design.md, steps 1 to 3). Loaded on first
// open (js/lazy.js). Tabs:
//   Today     every active field tech for the day as a card: green on time, red late or wrong place, amber low GPS
//             accuracy or needs review, gray not yet; check-in time, place and distance. On first-job days a card not
//             yet checked in shows that tech's first-job address. Techs not expected that day (time off, a holiday,
//             no first job) are listed under it. Day arrows look back or ahead.
//             "Show Test Check-Ins" (kept on this device) adds admins' Test Mode rows, marked Test.
//             Step 3: each card has Excuse (or Remove Excuse); a Needs Review or Low GPS card also has Set Result
//             (On Time or Late, with a note). A card with nothing recorded yet can be excused too (the database makes
//             a manual No Check-In row; a later check-in takes it over and keeps the excuse).
//   Scorecard (step 3) one month per tech: On Time, Late, Wrong Location, No Check-In, Needs Review (Needs Review and
//             Low GPS not yet settled), Excused, and Late Starts (Late + Wrong Location + No Check-In, not excused).
//             Test check-ins never appear. "Shadow, Not Counting" while shadow mode is on. Tap a tech for their days
//             with the same Excuse / Remove Excuse / Set Result actions. Export CSV (one row per tech) and Export Days
//             (one row per day) download as files.
//   First Jobs (step 2) each tech's first job for a day (default: today in the morning, tomorrow from noon, moved on to
//             the next first-job day): where it comes from (ServiceMinder, CSV or Manual), the address, whether the
//             map found it. Edit sets a manual override (or clears it); Fix Location types a lat/lng for an address
//             the map couldn't find. Upload Schedule reads a CSV of the day's jobs (tech name or email, date, start
//             time, address; header names are matched loosely), shows a preview with each row's problem, and saves
//             the first job per tech. Saves ask the hub-geocode Edge Function to place new addresses.
//   Settings  every On-Time setting (hub_ontime_settings). Admins edit and save (hub_ontime_settings_set); managers
//             read only. Admins also get a Test Mode tab: a fake date, time and location for this device
//             (js/ontime-checkin.js reads it), and Clear My Test Check-Ins.
// Step 4: auto No Check-In rows (the database marks them an hour after the start time) show as No Check-In with that
// reason; the Scorecard shows Loses Bonus when shadow mode is off and a tech's counted late starts (days recorded with
// shadow mode off) reach the limit, with a Bonus column on laptops, a badge on phone cards, a line in the tech's month
// and a Loses Bonus column in Export CSV. Test Mode has Run No Check-In Check (hub_ontime_test_autocheck): the
// marker for the fake date and time, on the admin's own test day only.
// Database: hub_ontime_board, hub_ontime_settings, hub_ontime_settings_set, hub_ontime_clear_my_tests
// (docs/migrations/20261214120000_ontime_step1.sql); hub_ontime_first_jobs, hub_ontime_first_job_set,
// hub_ontime_first_jobs_import, hub_ontime_geocode_set, hub_ontime_test_job, hub_ontime_test_job_set and the hub-geocode
// Edge Function (docs/migrations/20261215120000_ontime_step2.sql, docs/edge-functions/hub-geocode/); hub_ontime_excuse,
// hub_ontime_unexcuse, hub_ontime_review, hub_ontime_scorecard, hub_ontime_tech_month
// (docs/migrations/20261216120000_ontime_step3.sql); hub_ontime_scorecard (replaced), hub_ontime_test_autocheck
// (docs/migrations/20261217120000_ontime_step4.sql).
(function(){
  'use strict';
  var SHOW_TEST_KEY = 'hh-ontime-show-test';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var REPORT = [['office', 'Office'], ['first_job', 'First Job'], ['none', 'No Check-In']];
  var EXCUSES = [['weather', 'Weather Day'], ['job_changed', 'First Job Canceled or Moved'], ['appointment', 'Approved Appointment'], ['gps_issue', 'GPS or App Issue'], ['other', 'Other']];
  var EXCUSE_LABEL = {}; EXCUSES.forEach(function(x){ EXCUSE_LABEL[x[0]] = x[1]; });
  var FINAL = { on_time: 'On Time', late: 'Late', wrong_location: 'Wrong Location', no_checkin: 'No Check-In', review: 'Needs Review', excused: 'Excused' };
  var RESULT = { on_time: 'On Time', late: 'Late', wrong_location: 'Wrong Location', low_accuracy: 'Low GPS', no_checkin: 'No Check-In', needs_review: 'Needs Review' };
  var REASONS = { time_off: 'Time off', holiday: 'Company holiday', day_off: 'No check-in this day', no_first_job: 'No first job this day', first_job_pending: 'First-job day', not_field: 'Not a field tech', not_staff: 'Not active' };
  function fresh(){ return { tab: 'today', day: null, board: null, settings: null, loading: false, err: '', saving: false, draft: null,
    fj: { day: null, data: null, loading: false, err: '' }, sc: { month: null, data: null, loading: false, err: '' }, testJob: undefined }; }
  var st = fresh();

  function $(id){ return document.getElementById(id); }
  function db(){ return window.HubDB && window.HubDB.client; }
  function role(){ return String((window.authUser || {}).role || '').toLowerCase(); }
  function isAdmin(){ return role() === 'admin'; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function snack(m, o){ if(window.hhSnack) return window.hhSnack(m, o || {}); if(window.hhToast) window.hhToast(m); }
  function OT(){ return window.hqOnTime || {}; }
  function clock(t){ return OT().clock ? OT().clock(t) : t; }
  function meters(n){ return OT().meters ? OT().meters(n) : Math.round(n) + ' m'; }
  function showTest(){ try{ return localStorage.getItem(SHOW_TEST_KEY) === '1'; }catch(e){ return false; } }
  function setShowTest(on){ try{ localStorage.setItem(SHOW_TEST_KEY, on ? '1' : '0'); }catch(e){} }
  function initials(n){ var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function addDays(k, n){ var d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function dayName(k, long){ return new Date(k + 'T12:00:00').toLocaleDateString('en-US', long ? { weekday: 'long', month: 'long', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' }); }
  function nyToday(){
    try{ var o = {}; new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).forEach(function(x){ o[x.type] = x.value; }); return o.year + '-' + o.month + '-' + o.day; }
    catch(e){ return new Date().toISOString().slice(0, 10); }
  }
  function errText(e){ return String((e && (e.message || e.error_description)) || e || '').replace(/^.*?:\s*(?=[A-Z])/, ''); }

  // ---------- data ----------
  async function load(){
    if(!db() || !window.authUser) return;
    st.loading = true; st.err = ''; paint();
    try{
      var b = await db().rpc('hub_ontime_board', { p_day: st.day, p_show_test: showTest() });
      if(b.error) throw b.error;
      st.board = b.data || null;
      if(!st.day && st.board) st.day = st.board.day;
      if(!st.settings){
        var s = await db().from('hub_ontime_settings').select('*').eq('id', 1).maybeSingle();
        if(s && s.data) st.settings = s.data;
      }
    }catch(e){
      if(window.console) console.warn('Hero HQ: On-Time', e);
      st.err = /could not find the function|does not exist|schema cache/i.test(errText(e)) ? 'On-Time isn’t set up in the database yet.' : navigator.onLine === false ? 'You’re offline. On-Time will load when you’re back online.' : 'Check your connection and try again.';
    }
    st.loading = false; paint();
  }

  // ---------- what a person's day says ----------
  // tone: ok | bad | warn | idle | off
  function stateOf(p){
    var r = p.day_row;
    if(r){
      var t = OT().sayResult ? OT().sayResult(r) : { title: r.result };
      var tone = { on_time: 'ok', late: 'bad', wrong_location: 'bad', low_accuracy: 'warn', no_checkin: 'bad', needs_review: 'warn' }[r.result] || 'idle';
      var label = { on_time: 'On Time', late: 'Late', wrong_location: 'Wrong Location', low_accuracy: 'Low GPS', no_checkin: 'No Check-In', needs_review: 'Needs Review' }[r.result] || r.result;
      var line = r.result === 'no_checkin' ? 'Nothing by ' + clock(r.start_time) :
        [String(r.time_label || ''), r.target_label || '', r.distance_m != null ? meters(r.distance_m) + ' away' : ''].filter(Boolean).join(' · ');
      if(r.result === 'late') line += ' · ' + r.minutes_late + ' min late';
      if(r.result === 'low_accuracy') line += ' · GPS within ' + meters(r.accuracy_m);
      if(r.result === 'needs_review') line += (r.minutes_late ? ' · ' + r.minutes_late + ' min late' : '') + ' · address not found on the map';
      if(r.result === 'no_checkin' && r.source === 'manual') line = 'Nothing recorded · start ' + clock(r.start_time);
      if(r.result === 'no_checkin' && r.source === 'auto') line = autoLine(r);
      if(r.review_result){ tone = r.review_result === 'on_time' ? 'ok' : 'bad'; label = RESULT[r.review_result] + ', Reviewed'; }
      if(r.excuse_reason){ tone = 'exc'; label = 'Excused'; }
      return { tone: tone, label: label, line: line, title: t.title, addr: r.target_type === 'first_job' ? r.target_address : '', note: settledLine(r) };
    }
    if(!p.expected) return { tone: 'off', label: 'Not Expected', line: REASONS[p.reason] || '' };
    var tg = p.target || {};
    if(tg.type === 'first_job') return { tone: 'idle', label: 'Not Yet', line: 'No check-in yet · start ' + clock(st.board && st.board.start_time) + (p.reason === 'target_unknown' ? ' · address not found on the map' : ''), addr: tg.address || '' };
    return { tone: 'idle', label: 'Not Yet', line: 'No check-in yet · start ' + clock(st.board && st.board.start_time) };
  }
  // An automatic No Check-In (step 4): nothing within an hour of the start time.
  function autoLine(r){ return 'No check-in within an hour of the ' + clock(r.start_time) + ' start · Marked Automatically'; }
  var BADGE = { ok: 'is-ok', bad: 'is-bad', warn: 'is-warn', idle: '', off: '', exc: 'is-info' };
  // "Excused: Weather Day · Ice on the roads · by Pat" / "Reviewed by Pat: note".
  function settledLine(r){
    if(!r) return '';
    if(r.excuse_reason) return 'Excused: ' + (EXCUSE_LABEL[r.excuse_reason] || 'Other') + (r.excuse_note ? ' · ' + r.excuse_note : '') + (r.excused_by_name ? ' · by ' + r.excused_by_name : '');
    if(r.review_result) return 'Set to ' + RESULT[r.review_result] + (r.review_note ? ' · ' + r.review_note : '') + (r.reviewed_by_name ? ' · by ' + r.reviewed_by_name : '');
    return '';
  }

  // ---------- paint ----------
  // The React page (src/ontime) owns #ontime while html.hq-rontime is set; this file then only serves window.hqOnTimeApi.
  function reactOn(){ return document.documentElement.classList.contains('hq-rontime'); }
  function paint(){
    var root = $('ontime-root'); if(!root || reactOn()) return;
    var html = hero() + '<div class="ot-page">' + head() + tabs();
    if(st.tab === 'settings') html += settingsHtml();
    else if(st.tab === 'jobs') html += jobsHtml();
    else if(st.tab === 'score') html += scoreHtml();
    else if(st.tab === 'test' && isAdmin()) html += st.settings ? testHtml() : (st.err ? todayHtml() : '<p class="ot-mt" role="status">Loading…</p>');
    else html += todayHtml();
    root.innerHTML = html + '</div>';
  }
  function tabs(){
    return '<div class="m3-tabs ot-tabs" role="tablist">' + [['today', 'Today'], ['score', 'Scorecard'], ['jobs', 'First jobs'], ['settings', 'Settings']].concat(isAdmin() ? [['test', 'Test Mode']] : []).map(function(t){
      return '<button type="button" class="m3-tab" role="tab" aria-selected="' + (st.tab === t[0]) + '" data-ot-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>';
  }
  function counts(){
    var c = { all: 0, ok: 0, bad: 0, warn: 0, idle: 0, off: 0, exc: 0 };
    ((st.board && st.board.people) || []).forEach(function(p){ if(p.is_test) return; var s = stateOf(p); c[s.tone]++; if(s.tone !== 'off') c.all++; });
    return c;
  }
  function dayWords(){
    var b = st.board; if(!b) return '';
    if(b.report_to === 'office') return 'Office by ' + clock(b.start_time);
    if(b.report_to === 'first_job') return 'First job by ' + clock(b.start_time);
    return 'No check-in day';
  }
  function hero(){
    if(!window.hqHero || !window.hqHero.phone()) return '';
    if(st.err) return hqHero({ icon: 'clock-hour-4', title: 'On-Time', sub: 'Not loaded', body: '<div class="pgx-say">Couldn’t load On-Time</div><p class="pgh-sub">' + esc(st.err) + '</p><button type="button" class="pgh-btn" data-ot-retry>' + ic('refresh', 20) + '<span>Try again</span></button>' });
    if(!st.board) return hqHero({ icon: 'clock-hour-4', title: 'On-Time', sub: 'Loading…', body: '<p class="pgh-sub" role="status">Loading today…</p>' });
    var c = counts(), sub = dayName(st.board.day) + ' · ' + dayWords(), body;
    if(!c.all) body = '<div class="empty-headline ot-empty-h">' + (st.board.report_to === 'none' ? 'No check-ins today' : st.board.report_to === 'first_job' ? 'No first jobs' : 'Nobody expected') + '</div><p class="pgh-sub">' + esc(st.board.report_to === 'first_job' ? 'Techs with a first job check in there with Start My Day. Set first jobs on the First Jobs tab.' : 'Field techs check in with Start My Day.') + '</p>';
    else body = '<div class="pgh-big ot-big">' + (c.all - c.idle) + ' <small>of ' + c.all + ' checked in</small></div>' +
      '<div class="pgh-chips">' + (c.ok ? '<span class="pgh-chip">' + c.ok + ' on time</span>' : '') + (c.bad ? '<span class="pgh-chip">' + c.bad + ' late or wrong location</span>' : '') + (c.warn ? '<span class="pgh-chip">' + c.warn + ' for review</span>' : '') + (c.exc ? '<span class="pgh-chip">' + c.exc + ' excused</span>' : '') + (c.idle ? '<span class="pgh-chip">' + c.idle + ' not yet</span>' : '') + '</div>';
    return hqHero({ icon: 'clock-hour-4', title: 'On-Time', sub: sub, cls: 'ot-pgh', body: body });
  }
  function head(){
    // Laptops: a plain title row (the phone shows the blue header instead).
    if(window.hqHero && window.hqHero.phone()) return '';
    return '<div class="ot-top"><div><h2 class="ot-h">On-Time</h2><p class="ot-hsub">' + esc(st.board ? dayName(st.board.day, true) + ' · ' + dayWords() : 'Loading…') + '</p></div>' +
      (st.settings && st.settings.shadow_mode ? '<span class="hq-dot-badge is-info" title="Results are recorded and shown, not counted toward bonuses">Shadow Mode, Not Counting</span>' : '') + '</div>';
  }

  function todayHtml(){
    if(st.err) return '<div class="hq-alert is-bad ot-mt">' + ic('alert-triangle') + '<span>Couldn’t load On-Time. ' + esc(st.err) + '</span></div><button type="button" class="m3-btn is-outlined ot-mt" data-ot-retry>' + ic('refresh', 20) + '<span>Try again</span></button>';
    var b = st.board, today = (b && b.today) || nyToday(), day = st.day || today;
    var nav = '<div class="ot-bar"><div class="ot-daynav" role="group" aria-label="Day">' +
      '<button type="button" class="ot-ib" data-ot-day="-1" aria-label="Previous day">' + ic('chevron-left', 20) + '</button>' +
      '<span class="ot-dayl">' + esc(day === today ? 'Today, ' + dayName(day) : dayName(day)) + '</span>' +
      '<button type="button" class="ot-ib" data-ot-day="1" aria-label="Next day">' + ic('chevron-right', 20) + '</button>' +
      (day !== today ? '<button type="button" class="m3-btn is-text ot-todaybtn" data-ot-day="0">Today</button>' : '') + '</div>' +
      '<label class="ot-switch"><input type="checkbox" data-ot-showtest' + (showTest() ? ' checked' : '') + '><span class="ot-sw" aria-hidden="true"></span><span>Show Test Check-Ins</span></label></div>';
    if(!b) return nav + '<div class="ot-grid" aria-busy="true">' + [0, 1, 2].map(function(){ return '<div class="ot-pc is-skel"></div>'; }).join('') + '</div>';
    var people = b.people || [], exp = people.filter(function(p){ return p.expected || p.day_row; }), off = people.filter(function(p){ return !p.expected && !p.day_row; });
    var shadow = st.settings && st.settings.shadow_mode && window.hqHero && window.hqHero.phone() ? '<div class="hq-alert is-info ot-mt">' + ic('info') + '<span>Shadow mode is on: results are recorded and shown here, but don’t count toward bonuses yet.</span></div>' : '';
    var list = exp.length ? '<div class="ot-grid">' + exp.map(card).join('') + '</div>'
      : '<div class="ot-none m-card">' + ic('calendar-event', 22) + '<div><b>' + esc(b.report_to === 'first_job' ? 'No first jobs this day' : b.report_to === 'none' ? 'No check-in this day' : 'Nobody expected') + '</b><p>' +
        esc(b.report_to === 'first_job' ? 'A tech with no first job isn’t expected. Set or upload first jobs on the First Jobs tab.' : b.report_to === 'none' ? 'Change where to report on the Settings tab if this day needs a check-in.' : 'No field tech is expected to check in this day.') + '</p></div></div>';
    var offHtml = off.length && exp.length ? '<h3 class="ot-sec">Not expected</h3><ul class="ot-off">' + off.map(function(p){ return '<li><span class="ot-av is-off">' + esc(initials(p.name)) + '</span><span><b>' + esc(p.name) + '</b><small>' + esc(REASONS[p.reason] || '') + '</small></span></li>'; }).join('') + '</ul>' : '';
    return nav + shadow + list + offHtml;
  }
  function card(p){
    var s = stateOf(p);
    return '<article class="ot-pc is-' + s.tone + (p.is_test ? ' is-test' : '') + '" data-ot-person="' + esc(p.staff_id) + '" data-ot-tone="' + s.tone + '">' +
      '<span class="ot-av">' + esc(initials(p.name)) + '</span>' +
      '<div class="ot-pm"><div class="ot-pn"><b>' + esc(p.name) + '</b>' + (p.is_test ? '<em class="ot-testtag">Test</em>' : '') + '</div>' +
      '<p class="ot-pl">' + esc(s.line) + '</p>' + (s.addr ? '<p class="ot-pl ot-paddr">' + ic('map-point', 16) + '<span>' + esc(s.addr) + '</span></p>' : '') +
      (s.note ? '<p class="ot-pl ot-pex">' + esc(s.note) + '</p>' : '') + '</div>' +
      '<span class="hq-dot-badge ' + BADGE[s.tone] + '">' + esc(s.label) + '</span>' + cardActions(p) + '</article>';
  }

  // ---------- Excuse and review (step 3) ----------
  // A day's actions: Excuse (or Change Excuse and Remove Excuse); Set Result for a Needs Review or Low GPS day. An On
  // Time day (or one a manager set to On Time) has none.
  function actionsFor(r, canNew){
    var b = [];
    if(r && r.excuse_reason){
      b.push('<button type="button" class="m3-btn is-text" data-ot-act="excuse">' + ic('edit', 18) + '<span>Change excuse</span></button>');
      b.push('<button type="button" class="m3-btn is-text" data-ot-act="unexcuse">Remove excuse</button>');
    } else if((r && r.final !== 'on_time') || canNew){   // an On Time day has nothing to excuse
      b.push('<button type="button" class="m3-btn is-text" data-ot-act="excuse">' + ic('check', 18) + '<span>Excuse</span></button>');
    }
    if(r && !r.excuse_reason && (r.result === 'needs_review' || r.result === 'low_accuracy')) b.push('<button type="button" class="m3-btn is-text" data-ot-act="review">' + (r.review_result ? 'Change Result' : 'Set Result') + '</button>');
    return b.join('');
  }
  function cardActions(p){
    var b = actionsFor(p.day_row, !p.day_row && p.expected && !p.is_test);
    return b ? '<div class="ot-pact">' + b + '</div>' : '';
  }
  function niceWhen(iso){ if(!iso) return ''; var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function rpc(fn, args){ return Promise.resolve(db().rpc(fn, args)).then(null, function(e){ return { error: e }; }); }
  // c: { staff_id, name, day, is_test, row, after }
  function chipsHtml(list, cur, attr){
    return '<div class="m3-chips ot-chips" role="radiogroup">' + list.map(function(x){ return '<button type="button" class="m3-chip" data-no-tc role="radio" aria-checked="' + (cur === x[0]) + '" aria-pressed="' + (cur === x[0]) + '" ' + attr + '="' + x[0] + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
  }
  function bindChips(body, attr){
    body.addEventListener('click', function(e){
      var c = e.target.closest && e.target.closest('[' + attr + ']'); if(!c) return;
      body.querySelectorAll('[' + attr + ']').forEach(function(x){ var on = x === c; x.setAttribute('aria-pressed', on); x.setAttribute('aria-checked', on); });
    });
  }
  function picked(body, attr){ var c = body.querySelector('[' + attr + '][aria-pressed="true"]'); return c ? c.getAttribute(attr) : ''; }
  function whatHappened(r){
    if(!r) return 'Nothing recorded yet.';
    if(r.result === 'no_checkin') return r.source === 'manual' ? 'Nothing recorded (excused ahead or after the day).' : r.source === 'auto' ? 'No check-in within an hour of the start time (marked automatically). If they check in later that day, the check-in replaces it and an excuse stays.' : 'No check-in by the start time.';
    return 'Recorded: ' + (RESULT[r.result] || r.result) + (r.time_label ? ', ' + r.time_label : '') + (r.distance_m != null ? ', ' + meters(r.distance_m) + ' from the ' + String(r.target_label || 'office').toLowerCase() : '') + '.';
  }
  function noteField(id, val, label){
    return '<div class="field-row"><label class="field-label" for="' + id + '">' + label + '</label><textarea class="field-input ot-note" id="' + id + '" rows="3" maxlength="500" aria-required="true">' + esc(val || '') + '</textarea><small class="ot-hint">Required. Managers see it; the tech doesn’t.</small></div>';
  }
  function needNote(body, id){
    var el = body.querySelector('#' + id), v = el ? el.value.trim() : '';
    if(!v){ if(el){ el.setAttribute('aria-invalid', 'true'); el.focus(); } snack('Add a note.', { kind: 'error' }); return null; }
    if(el) el.removeAttribute('aria-invalid');
    return v;
  }
  function openExcuse(c){
    if(!window.hhSheet) return;
    var r = c.row, body = document.createElement('div'); body.className = 'ot ot-sheet';
    body.innerHTML = '<p class="ot-hint ot-exwho"><b>' + esc(c.name) + '</b> · ' + esc(dayName(c.day, true)) + (c.is_test ? ' · Test' : '') + '</p>' +
      '<p class="ot-fjsrc">' + esc(whatHappened(r)) + '</p>' +
      (!r ? '<p class="ot-hint">Excusing saves this day as excused. If they check in later that day, the check-in is kept with the excuse.</p>' : '') +
      '<div class="field-row"><span class="field-label">Reason</span>' + chipsHtml(EXCUSES, r && r.excuse_reason, 'data-ot-reason') + '</div>' +
      noteField('ot-ex-note', r && r.excuse_note, 'Note') +
      '<p class="ot-hint">Excused days don’t count toward late starts.' + (c.is_test ? ' Test check-ins never count either way.' : '') + '</p>';
    bindChips(body, 'data-ot-reason');
    window.hhSheet({ title: r && r.excuse_reason ? 'Change Excuse' : 'Excuse This Day', body: body, wide: 520, actions: [
      { label: 'Cancel', kind: 'text', run: function(){} },
      { label: 'Save Excuse', kind: 'filled', run: function(){
        var reason = picked(body, 'data-ot-reason');
        if(!reason){ snack('Pick a reason.', { kind: 'error' }); return false; }
        var note = needNote(body, 'ot-ex-note'); if(note == null) return false;
        return rpc('hub_ontime_excuse', { p_staff: c.staff_id, p_day: c.day, p_reason: reason, p_note: note, p_test: !!c.is_test }).then(function(res){
          if(res.error){ snack('Couldn’t save. ' + errText(res.error), { kind: 'error' }); return false; }
          snack('Day excused'); if(c.after) c.after(); return true;
        });
      } }
    ] });
    setTimeout(function(){ var f = body.querySelector('[data-ot-reason]'); if(f && !r) f.focus(); }, 250);
  }
  async function unexcuse(c){
    var ok = window.hqConfirm ? await window.hqConfirm('Remove the excuse for ' + c.name + ' on ' + dayName(c.day) + '? The day will count again.', { title: 'Remove Excuse?', ok: 'Remove Excuse', danger: true, cancel: 'Cancel' }) : true;
    if(!ok) return;
    var res = await rpc('hub_ontime_unexcuse', { p_staff: c.staff_id, p_day: c.day, p_test: !!c.is_test });
    if(res.error){ snack('Couldn’t remove it. ' + errText(res.error), { kind: 'error' }); return; }
    snack('Excuse removed'); if(c.after) c.after();
  }
  function openReview(c){
    if(!window.hhSheet || !c.row) return;
    var r = c.row, body = document.createElement('div'); body.className = 'ot ot-sheet';
    body.innerHTML = '<p class="ot-hint ot-exwho"><b>' + esc(c.name) + '</b> · ' + esc(dayName(c.day, true)) + (c.is_test ? ' · Test' : '') + '</p>' +
      '<p class="ot-fjsrc">' + esc(whatHappened(r) + (r.result === 'needs_review' ? ' The first job’s address wasn’t found on the map.' : ' The GPS signal was weak (within ' + meters(r.accuracy_m) + ').')) + '</p>' +
      '<div class="field-row"><span class="field-label">Count This Day As</span>' + chipsHtml([['on_time', 'On Time'], ['late', 'Late']], r.review_result, 'data-ot-res') + '</div>' +
      noteField('ot-rv-note', r.review_note, 'Note') +
      '<p class="ot-hint">The original result stays on record. Or close this and excuse the day instead.</p>';
    bindChips(body, 'data-ot-res');
    function send(result, note){
      return rpc('hub_ontime_review', { p_staff: c.staff_id, p_day: c.day, p_result: result, p_note: note, p_test: !!c.is_test }).then(function(res){
        if(res.error){ snack('Couldn’t save. ' + errText(res.error), { kind: 'error' }); return false; }
        snack(result ? 'Result saved' : 'Result cleared'); if(c.after) c.after(); return true;
      });
    }
    var actions = [{ label: 'Cancel', kind: 'text', run: function(){} }];
    if(r.review_result) actions.push({ label: 'Clear Result', kind: 'danger', run: function(){ return send(null, null); } });
    actions.push({ label: 'Save Result', kind: 'filled', run: function(){
      var v = picked(body, 'data-ot-res');
      if(!v){ snack('Pick On Time or Late.', { kind: 'error' }); return false; }
      var note = needNote(body, 'ot-rv-note'); if(note == null) return false;
      return send(v, note);
    } });
    window.hhSheet({ title: 'Set Result', body: body, wide: 520, actions: actions });
  }
  function runAct(act, c){ if(act === 'excuse') openExcuse(c); else if(act === 'unexcuse') unexcuse(c); else if(act === 'review') openReview(c); }
  function boardCtx(btn){
    var card = btn.closest('.ot-pc'); if(!card || !st.board) return null;
    var uid = card.getAttribute('data-ot-person'), test = card.classList.contains('is-test');
    var p = (st.board.people || []).filter(function(x){ return x.staff_id === uid && !!x.is_test === test; })[0]; if(!p) return null;
    return { staff_id: uid, name: p.name, day: st.board.day, is_test: test, row: p.day_row, after: function(){ load(); if(st.sc.data) loadScore(); } };
  }

  // ---------- Scorecard (step 3) ----------
  function monthOf(k){ return String(k || nyToday()).slice(0, 7) + '-01'; }
  function addMonths(k, n){ var d = new Date(monthOf(k) + 'T12:00:00'); d.setMonth(d.getMonth() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'; }
  function monthName(k){ return new Date(monthOf(k) + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); }
  function phone(){ return window.hqHero && window.hqHero.phone ? window.hqHero.phone() : !!(mq && mq.matches); }
  async function loadScore(){
    if(!db() || !window.authUser) return;
    var c = st.sc; c.loading = true; c.err = ''; if(st.tab === 'score') paint();
    var r = await rpc('hub_ontime_scorecard', { p_month: c.month });
    if(r.error){
      if(window.console) console.warn('Hero HQ: On-Time scorecard', r.error);
      c.err = /could not find the function|does not exist|schema cache/i.test(errText(r.error)) ? 'The scorecard isn’t set up in the database yet.' : navigator.onLine === false ? 'You’re offline.' : 'Check your connection and try again.';
    } else { c.data = r.data || null; if(c.data) c.month = c.data.month; }
    c.loading = false; if(st.tab === 'score') paint();
  }
  function lateBadge(p, lim){
    // With the bonus counting (shadow mode off), red only when the late starts that count reach the limit.
    var n = +p.late_starts || 0, c = st.sc.data && st.sc.data.bonus_on ? +p.counted_late_starts || 0 : n, cls = c >= lim ? 'is-bad' : n ? 'is-warn' : 'is-ok';
    return '<span class="hq-dot-badge ' + cls + '" data-ot-late="' + n + '">' + n + ' Late Start' + (n === 1 ? '' : 's') + '</span>';
  }
  // The bonus flag (step 4): only when shadow mode is off (bonus_on) and the counted late starts reach the limit.
  function bonusBadge(p, d){
    if(!d.bonus_on) return '<span class="hq-dot-badge" data-ot-bonus="shadow">Not Counting</span>';
    return p.bonus_flag ? '<span class="hq-dot-badge is-bad" data-ot-bonus="lost">Loses Bonus</span>' : '<span class="hq-dot-badge is-ok" data-ot-bonus="ok">On Track</span>';
  }
  var COLS = [['on_time', 'On Time'], ['late', 'Late'], ['wrong_location', 'Wrong Location'], ['no_checkin', 'No Check-In'], ['review', 'Needs Review'], ['excused', 'Excused']];
  function scoreHtml(){
    var c = st.sc, d = c.data, m = c.month || (d && d.month) || monthOf(nyToday()), cur = monthOf((d && d.today) || nyToday());
    var nav = '<div class="ot-bar"><div class="ot-daynav" role="group" aria-label="Month">' +
      '<button type="button" class="ot-ib" data-ot-mon="-1" aria-label="Previous month">' + ic('chevron-left', 20) + '</button>' +
      '<span class="ot-dayl" data-ot-monl>' + esc(monthName(m)) + '</span>' +
      '<button type="button" class="ot-ib" data-ot-mon="1" aria-label="Next month">' + ic('chevron-right', 20) + '</button>' +
      (m !== cur ? '<button type="button" class="m3-btn is-text ot-todaybtn" data-ot-mon="0">This month</button>' : '') + '</div>' +
      '<div class="ot-btns ot-csvbtns"><button type="button" class="m3-btn is-outlined" data-ot-csv="score"' + (d ? '' : ' disabled') + '>' + ic('document', 20) + '<span>Export CSV</span></button>' +
      '<button type="button" class="m3-btn is-outlined" data-ot-csv="days"' + (d ? '' : ' disabled') + '>' + ic('document', 20) + '<span>Export days</span></button></div></div>';
    if(c.err) return nav + '<div class="hq-alert is-bad">' + ic('alert-triangle') + '<span>Couldn’t load the scorecard. ' + esc(c.err) + '</span></div><button type="button" class="m3-btn is-outlined" data-ot-scretry>' + ic('refresh', 20) + '<span>Try again</span></button>';
    if(!d) return nav + '<div class="ot-grid" aria-busy="true">' + [0, 1, 2].map(function(){ return '<div class="ot-pc is-skel"></div>'; }).join('') + '</div>';
    var lim = +d.late_limit || 2;
    var shadow = d.shadow ? '<div class="hq-alert is-info ot-shadow" data-ot-shadow>' + ic('info') + '<span><b>Shadow, Not Counting.</b> Results are recorded and shown here, but don’t count toward bonuses yet.</span></div>' : '';
    var rule = '<p class="ot-hint">Late starts are Late, Wrong Location and No Check-In days that aren’t excused (limit ' + lim + ' a month). No Check-In is marked automatically an hour after the start time. Excused days never count. Needs Review days count once a manager sets a result. Test check-ins are left out.' +
      (d.bonus_on ? ' A tech at ' + lim + ' or more late starts loses the bonus. Days recorded while shadow mode was on don’t count toward it.' : '') + '</p>';
    var lost = (d.people || []).filter(function(p){ return p.bonus_flag; }).length;
    var flagAlert = d.bonus_on && lost ? '<div class="hq-alert is-bad ot-shadow" data-ot-bonusalert>' + ic('alert-triangle') + '<span><b>' + lost + (lost === 1 ? ' tech loses' : ' techs lose') + ' the bonus this month.</b> They reached ' + lim + ' late starts.</span></div>' : '';
    var people = d.people || [];
    if(!people.length) return nav + shadow + '<div class="ot-none m-card">' + ic('calendar-event', 22) + '<div><b>No field techs</b><p>Active field techs show here with their month.</p></div></div>';
    var list;
    if(phone()){
      list = '<div class="ot-scl">' + people.map(function(p){
        return '<button type="button" class="ot-scc' + (p.bonus_flag && d.bonus_on ? ' is-flag' : '') + '" data-ot-tech="' + esc(p.staff_id) + '"><span class="ot-scch"><span class="ot-av">' + esc(initials(p.name)) + '</span><b>' + esc(p.name) + (p.active ? '' : ' (Inactive)') + '</b>' + lateBadge(p, lim) + '</span>' +
          (p.bonus_flag && d.bonus_on ? '<span class="ot-scflag">' + bonusBadge(p, d) + '</span>' : '') +
          '<span class="ot-scg">' + COLS.map(function(k){ return '<span class="ot-scs' + (+p[k[0]] ? '' : ' is-zero') + '" data-ot-n="' + k[0] + '"><b>' + (+p[k[0]] || 0) + '</b><small>' + k[1] + '</small></span>'; }).join('') + '</span></button>';
      }).join('') + '</div>';
    } else {
      list = '<div class="ot-sctw m-card"><table class="ot-sct"><thead><tr><th scope="col">Tech</th>' + COLS.map(function(k){ return '<th scope="col" class="is-n">' + k[1] + '</th>'; }).join('') + '<th scope="col" class="is-n">Late starts</th><th scope="col">Bonus</th></tr></thead><tbody>' +
        people.map(function(p){
          return '<tr data-ot-tech="' + esc(p.staff_id) + '"><th scope="row"><button type="button" class="ot-sclink" data-ot-tech="' + esc(p.staff_id) + '"><span class="ot-av">' + esc(initials(p.name)) + '</span><span>' + esc(p.name) + (p.active ? '' : ' (Inactive)') + '</span></button></th>' +
            COLS.map(function(k){ return '<td class="is-n' + (+p[k[0]] ? '' : ' is-zero') + '" data-ot-n="' + k[0] + '">' + (+p[k[0]] || 0) + '</td>'; }).join('') + '<td class="is-n">' + lateBadge(p, lim) + '</td><td>' + bonusBadge(p, d) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    return nav + shadow + flagAlert + rule + list;
  }
  // One tech's days for the month, in a sheet; actions re-load it and the scorecard.
  function dayItem(r){
    var title = FINAL[r.final] || r.result, tone = { on_time: 'is-ok', late: 'is-bad', wrong_location: 'is-bad', no_checkin: 'is-bad', review: 'is-warn', excused: 'is-info' }[r.final] || '';
    var line = r.result === 'no_checkin' ? (r.source === 'manual' ? 'Nothing recorded' : r.source === 'auto' ? autoLine(r) : 'No check-in by ' + clock(r.start_time)) :
      [r.time_label, r.target_label, r.distance_m != null ? meters(r.distance_m) + ' away' : '', r.minutes_late ? r.minutes_late + ' min late' : '', r.result === 'low_accuracy' ? 'GPS within ' + meters(r.accuracy_m) : ''].filter(Boolean).join(' · ');
    var orig = (r.excuse_reason || r.review_result) && r.result !== 'no_checkin' ? 'Recorded as ' + (RESULT[r.result] || r.result) : '';
    var ex = r.excuse_reason ? '<p class="ot-ddex"><b>Excused: ' + esc(EXCUSE_LABEL[r.excuse_reason] || 'Other') + '</b>' + (r.excuse_note ? '<span>' + esc(r.excuse_note) + '</span>' : '') + '<small>' + esc(['by ' + (r.excused_by_name || 'a manager'), niceWhen(r.excused_at)].filter(Boolean).join(', ')) + '</small></p>' : '';
    var rv = r.review_result && !r.excuse_reason ? '<p class="ot-ddex"><b>Set to ' + esc(RESULT[r.review_result]) + '</b>' + (r.review_note ? '<span>' + esc(r.review_note) + '</span>' : '') + '<small>' + esc(['by ' + (r.reviewed_by_name || 'a manager'), niceWhen(r.reviewed_at)].filter(Boolean).join(', ')) + '</small></p>' : '';
    var sh = r.late_start && r.shadow && st.sc.data && st.sc.data.bonus_on ? '<p class="ot-pl ot-pshadow" data-ot-ddshadow>Recorded in shadow mode, doesn’t count toward the bonus</p>' : '';
    return '<li class="ot-dd" data-ot-dd="' + esc(r.day) + '" data-ot-final="' + esc(r.final) + '" data-ot-src="' + esc(r.source) + '"><div class="ot-ddh"><b>' + esc(dayName(r.day)) + '</b><span class="hq-dot-badge ' + tone + '">' + esc(title) + '</span></div>' +
      '<p class="ot-pl">' + esc(line) + (orig ? ' · ' + esc(orig) : '') + '</p>' + sh + (r.target_type === 'first_job' && r.target_address ? '<p class="ot-pl ot-paddr">' + ic('map-point', 16) + '<span>' + esc(r.target_address) + '</span></p>' : '') +
      ex + rv + '<div class="ot-pact">' + actionsFor(r, false) + '</div></li>';
  }
  function detailBonus(uid){
    var sc = st.sc.data, p = sc && (sc.people || []).filter(function(x){ return x.staff_id === uid; })[0];
    if(!p) return '';
    var lim = +sc.late_limit || 2;
    if(!sc.bonus_on) return '<p class="ot-hint" data-ot-ddbonus="shadow">Shadow mode is on, so late starts don’t count toward the bonus yet.</p>';
    var n = +p.counted_late_starts || 0;
    return p.bonus_flag
      ? '<div class="hq-alert is-bad" data-ot-ddbonus="lost">' + ic('alert-triangle') + '<span><b>Loses Bonus.</b> ' + n + ' late starts counted this month (limit ' + lim + ').</span></div>'
      : '<p class="ot-hint" data-ot-ddbonus="ok">' + n + ' of ' + lim + ' late starts counted toward the bonus this month.</p>';
  }
  function detailHtml(d){
    var days = d.days || [];
    if(!days.length) return '<p class="ot-hint" data-ot-ddnone>Nothing recorded this month. To excuse a missed day, open it on the Today tab with the day arrows.</p>';
    return '<ul class="ot-ddl">' + days.map(dayItem).join('') + '</ul><p class="ot-hint">To excuse a day with nothing recorded, open it on the Today tab with the day arrows.</p>';
  }
  async function openTech(uid){
    if(!window.hhSheet) return;
    var month = st.sc.month, person = ((st.sc.data && st.sc.data.people) || []).filter(function(p){ return p.staff_id === uid; })[0] || { name: 'Tech' };
    var body = document.createElement('div'); body.className = 'ot ot-sheet ot-detail'; body.innerHTML = '<p class="ot-hint" role="status">Loading…</p>';
    var data = null;
    async function refresh(){
      var r = await rpc('hub_ontime_tech_month', { p_staff: uid, p_month: month });
      if(r.error){ body.innerHTML = '<div class="hq-alert is-bad">' + ic('alert-triangle') + '<span>Couldn’t load the days. ' + esc(errText(r.error)) + '</span></div>'; return; }
      data = r.data || { days: [] }; body.innerHTML = detailBonus(uid) + detailHtml(data);
    }
    body.addEventListener('click', function(e){
      var b = e.target.closest && e.target.closest('[data-ot-act]'); if(!b || !data) return;
      var li = b.closest('[data-ot-dd]'), day = li && li.getAttribute('data-ot-dd');
      var row = (data.days || []).filter(function(x){ return x.day === day; })[0]; if(!row) return;
      runAct(b.getAttribute('data-ot-act'), { staff_id: uid, name: data.name || person.name, day: day, is_test: false, row: row, after: function(){ refresh(); loadScore(); if(st.board && st.board.day === day) load(); } });
    });
    window.hhSheet({ title: person.name + ', ' + monthName(month), body: body, wide: 600, actions: [{ label: 'Close', kind: 'text', run: function(){} }] });
    refresh();
  }

  // ---------- CSV export (a Blob download) ----------
  function csvCell(v){
    v = v == null ? '' : String(v);
    if(/^[=+@\t\r]/.test(v) || /^-[^\d]/.test(v)) v = '\'' + v;   // never a spreadsheet formula
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function csvText(rows){ return rows.map(function(r){ return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }
  function downloadCsv(name, text){
    var blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function scoreCsv(d){
    d = d || st.sc.data; if(!d) return '';
    var rows = [['Tech', 'Month', 'On Time', 'Late', 'Wrong Location', 'No Check-In', 'Needs Review', 'Excused', 'Late Starts', 'Late Start Limit', 'Loses Bonus', 'Days Recorded', 'Shadow Mode']];
    (d.people || []).forEach(function(p){ rows.push([p.name + (p.active ? '' : ' (Inactive)'), monthName(d.month), p.on_time, p.late, p.wrong_location, p.no_checkin, p.review, p.excused, p.late_starts, d.late_limit, d.bonus_on && p.bonus_flag ? 'Yes' : 'No', p.days, d.shadow ? 'Yes, Not Counting' : 'No']); });
    return csvText(rows);
  }
  async function daysCsv(d){
    d = d || st.sc.data; if(!d) return '';
    var rows = [['Tech', 'Date', 'Recorded Result', 'Counts As', 'Late Start', 'Check-In Time', 'Place', 'First Job Address', 'Distance in Meters', 'Minutes Late', 'GPS Accuracy in Meters', 'Excuse Reason', 'Excuse Note', 'Excused By', 'Excused At', 'Result Set By Manager', 'Result Note', 'Result Set By', 'Result Set At', 'How Recorded', 'Recorded in Shadow Mode']];
    var people = (d.people || []).filter(function(p){ return +p.days > 0; });
    for(var i = 0; i < people.length; i++){
      var r = await rpc('hub_ontime_tech_month', { p_staff: people[i].staff_id, p_month: d.month });
      if(r.error) throw r.error;
      ((r.data && r.data.days) || []).forEach(function(x){
        rows.push([people[i].name, x.day, RESULT[x.result] || x.result, FINAL[x.final] || x.final, x.late_start ? 'Yes' : 'No', x.result === 'no_checkin' ? '' : x.time_label, x.target_label || '', x.target_type === 'first_job' ? (x.target_address || '') : '',
          x.distance_m == null ? '' : x.distance_m, x.minutes_late == null ? '' : x.minutes_late, x.accuracy_m == null || x.result === 'no_checkin' ? '' : x.accuracy_m,
          x.excuse_reason ? EXCUSE_LABEL[x.excuse_reason] : '', x.excuse_note || '', x.excused_by_name || '', x.excused_at ? niceWhen(x.excused_at) : '',
          x.review_result ? RESULT[x.review_result] : '', x.review_note || '', x.reviewed_by_name || '', x.reviewed_at ? niceWhen(x.reviewed_at) : '',
          { tap: 'Check-In', auto: 'Automatic', manual: 'Manager' }[x.source] || '', x.shadow ? 'Yes' : 'No']);
      });
    }
    return csvText(rows);
  }
  async function exportCsv(kind){
    var d = st.sc.data; if(!d) return;
    var ym = String(d.month).slice(0, 7);
    if(kind === 'score'){ downloadCsv('on-time-scorecard-' + ym + '.csv', scoreCsv(d)); snack('Scorecard downloaded'); return; }
    try{ var t = await daysCsv(d); downloadCsv('on-time-days-' + ym + '.csv', t); snack('Days downloaded'); }
    catch(e){ snack('Couldn’t export the days. ' + errText(e), { kind: 'error' }); }
  }

  // ---------- First Jobs (step 2) ----------
  var SRC = { serviceminder: 'ServiceMinder', csv: 'CSV', manual: 'Manual', test: 'Test' };
  var GEO = { ok: ['is-ok', 'Location OK'], manual: ['is-info', 'Set by Hand'], not_found: ['is-bad', 'Not Found'], error: ['is-bad', 'Not Found'], pending: ['is-warn', 'Finding Location'] };
  function dow(k){ return new Date(k + 'T12:00:00').getDay(); }
  function flagged(j){ return !!j && (j.geo_status === 'not_found' || j.geo_status === 'error'); }
  function nextJobDay(k){
    var rep = (st.settings || {}).report_to; if(!rep) return k;
    for(var i = 0; i < 7; i++){ var d = addDays(k, i); if(rep[dow(d)] === 'first_job') return d; }
    return k;
  }
  async function loadSettings(){
    if(st.settings || !db()) return;
    try{ var s = await db().from('hub_ontime_settings').select('*').eq('id', 1).maybeSingle(); if(s && s.data) st.settings = s.data; }catch(e){}
  }
  async function loadJobs(){
    if(!db() || !window.authUser) return;
    var f = st.fj; f.loading = true; f.err = ''; paint();
    try{
      await loadSettings();
      var first = !f.day;
      var r = await db().rpc('hub_ontime_first_jobs', { p_day: f.day });
      if(r.error) throw r.error;
      var d = r.data || null;
      // The default day (today, or tomorrow from noon) moves on to the next first-job day.
      if(first && d && d.report_to !== 'first_job'){
        var nd = nextJobDay(d.day);
        if(nd !== d.day){ r = await db().rpc('hub_ontime_first_jobs', { p_day: nd }); if(r.error) throw r.error; d = r.data || null; }
      }
      f.data = d; f.day = d ? d.day : f.day;
    }catch(e){
      if(window.console) console.warn('Hero HQ: On-Time first jobs', e);
      f.err = /could not find the function|does not exist|schema cache/i.test(errText(e)) ? 'First jobs aren’t set up in the database yet.' : navigator.onLine === false ? 'You’re offline.' : 'Check your connection and try again.';
    }
    f.loading = false; paint();
  }
  // Ask hub-geocode to place any new addresses (it works the database's queue). Never blocks a save.
  async function geocodeNow(){
    try{ var r = await db().functions.invoke('hub-geocode', { body: {} }); return r && r.data; }catch(e){ return null; }
  }
  function dayTag(k){ var today = (st.fj.data && st.fj.data.today) || nyToday(); return k === today ? 'Today, ' : k === addDays(today, 1) ? 'Tomorrow, ' : ''; }
  function jobsHtml(){
    var f = st.fj, d = f.data, day = f.day || (d && d.day);
    var nav = '<div class="ot-bar"><div class="ot-daynav" role="group" aria-label="Day">' +
      '<button type="button" class="ot-ib" data-ot-fjday="-1" aria-label="Previous day">' + ic('chevron-left', 20) + '</button>' +
      '<span class="ot-dayl">' + esc(day ? dayTag(day) + dayName(day) : 'Loading…') + '</span>' +
      '<button type="button" class="ot-ib" data-ot-fjday="1" aria-label="Next day">' + ic('chevron-right', 20) + '</button></div>' +
      '<label class="m3-btn is-outlined ot-upl">' + ic('document', 20) + '<span>Upload Schedule</span><input type="file" accept=".csv,text/csv,text/plain" data-ot-fjfile></label></div>';
    if(f.err) return nav + '<div class="hq-alert is-bad">' + ic('alert-triangle') + '<span>Couldn’t load first jobs. ' + esc(f.err) + '</span></div><button type="button" class="m3-btn is-outlined" data-ot-fjretry>' + ic('refresh', 20) + '<span>Try again</span></button>';
    if(!d) return nav + '<div class="ot-grid" aria-busy="true">' + [0, 1, 2].map(function(){ return '<div class="ot-pc is-skel"></div>'; }).join('') + '</div>';
    var hint = '<p class="ot-hint">Where each tech checks in on ' + esc(DAYS[dow(d.day)]) + ': a manual override first, then the uploaded schedule, then ServiceMinder. ' +
      (d.day === d.today && d.now_local && d.now_local.slice(11) >= '07:00' ? 'ServiceMinder’s answer is frozen at 7:00 AM; overrides and uploads still apply.' : 'ServiceMinder’s answer is frozen at 7:00 AM that day.') + '</p>';
    if(d.report_to !== 'first_job'){
      return nav + '<div class="ot-none m-card">' + ic('calendar-event', 22) + '<div><b>' + esc(DAYS[dow(d.day)] + (d.report_to === 'office' ? ' is an office day' : ' has no check-in')) + '</b><p>First jobs only count on first-job days.</p>' +
        '<button type="button" class="m3-btn is-outlined ot-mt" data-ot-fjnext>' + ic('chevron-right', 20) + '<span>Next first-job day</span></button></div></div>';
    }
    var people = d.people || [];
    var withJob = people.filter(function(p){ return p.job && p.reason !== 'time_off' && p.reason !== 'holiday'; });
    var without = people.filter(function(p){ return withJob.indexOf(p) < 0; });
    var bad = withJob.filter(function(p){ return flagged(p.job); }).length;
    var alert = bad ? '<div class="hq-alert is-warn" data-ot-fjflag>' + ic('alert-triangle') + '<span>' + bad + (bad === 1 ? ' address' : ' addresses') + ' couldn’t be found on the map. Fix the location so the check-in can be measured; until then it is saved for review.</span></div>' : '';
    var list = withJob.length ? '<div class="ot-grid">' + withJob.map(fjCard).join('') + '</div>'
      : '<div class="ot-none m-card">' + ic('calendar-event', 22) + '<div><b>No first jobs yet</b><p>They come from ServiceMinder, or upload the schedule, or set one for a tech below.</p></div></div>';
    var rest = without.length ? '<h3 class="ot-sec">No first job</h3><ul class="ot-off ot-fjoff">' + without.map(function(p){
      return '<li data-ot-fj="' + esc(p.staff_id) + '"><span class="ot-av is-off">' + esc(initials(p.name)) + '</span><span><b>' + esc(p.name) + '</b><small>' + esc(REASONS[p.reason] || (p.job ? '' : 'No first job this day')) + '</small></span>' +
        (p.reason === 'time_off' || p.reason === 'holiday' ? '' : '<button type="button" class="m3-btn is-text ot-fjset" data-ot-fjedit="' + esc(p.staff_id) + '">Set</button>') + '</li>';
    }).join('') + '</ul>' : '';
    return nav + hint + alert + list + rest;
  }
  function fjCard(p){
    var j = p.job || {}, g = GEO[j.geo_status] || GEO.pending, src = j.source || 'serviceminder';
    var meta = [j.start ? 'Job at ' + clock(j.start) : '', j.frozen_at ? 'As of 7:00 AM' : '', p.reason === 'target_unknown' ? 'Check-in saved for review until fixed' : ''].filter(Boolean).join(' · ');
    return '<article class="ot-fj' + (flagged(j) ? ' is-flag' : '') + '" data-ot-fj="' + esc(p.staff_id) + '" data-ot-src="' + esc(src) + '" data-ot-geo="' + esc(j.geo_status || '') + '">' +
      '<div class="ot-fjh"><span class="ot-av">' + esc(initials(p.name)) + '</span><b>' + esc(p.name) + '</b><span class="ot-src is-' + esc(src) + '">' + esc(SRC[src] || src) + '</span></div>' +
      '<p class="ot-fjaddr">' + ic('map-point', 18) + '<span>' + esc(j.address || 'No address') + '</span></p>' +
      (meta ? '<p class="ot-fjmeta">' + esc(meta) + '</p>' : '') +
      '<div class="ot-fjf"><span class="hq-dot-badge ' + g[0] + '">' + esc(g[1]) + '</span><span class="ot-fjb">' +
      (flagged(j) ? '<button type="button" class="m3-btn is-outlined" data-ot-fjfix="' + esc(p.staff_id) + '">Fix location</button>' : '') +
      '<button type="button" class="m3-btn is-outlined" data-ot-fjedit="' + esc(p.staff_id) + '">' + ic('edit', 18) + '<span>Edit</span></button></span></div></article>';
  }
  function person(uid){ return ((st.fj.data && st.fj.data.people) || []).filter(function(p){ return p.staff_id === uid; })[0] || null; }
  function srcLine(label, a){ return a ? '<p class="ot-fjsrc"><b>' + esc(label) + ':</b> ' + esc(a.address) + (a.start ? ' · ' + esc(clock(a.start)) : '') + '</p>' : ''; }
  function openEdit(uid){
    var p = person(uid); if(!p || !window.hhSheet) return;
    var day = st.fj.data.day, m = p.manual;
    var body = document.createElement('div'); body.className = 'ot ot-sheet';
    body.innerHTML = '<p class="ot-hint">' + esc(p.name + '’s first job on ' + dayName(day, true) + '. An address set here wins over the uploaded schedule and ServiceMinder.') + '</p>' +
      srcLine('ServiceMinder', p.sm) + srcLine('Uploaded Schedule', p.csv) +
      '<div class="field-row"><label class="field-label" for="ot-fj-addr">Address</label><input class="field-input" id="ot-fj-addr" type="text" autocomplete="off" value="' + esc(m ? m.address : '') + '"><small class="ot-hint">Street, city and ZIP</small></div>' +
      '<div class="field-row"><label class="field-label" for="ot-fj-start">Job Start Time (Optional)</label><input class="field-input" id="ot-fj-start" type="time" value="' + esc(m && m.start ? m.start : '') + '"></div>';
    function save(addr){
      var start = body.querySelector('#ot-fj-start').value;
      return Promise.resolve(db().rpc('hub_ontime_first_job_set', { p_staff: uid, p_day: day, p_address: addr, p_start: addr ? (start || null) : null })).then(function(res){
        if(res.error){ snack('Couldn’t save. ' + errText(res.error), { kind: 'error' }); return false; }
        snack(addr ? 'First job saved' : 'Override cleared');
        (addr ? geocodeNow() : Promise.resolve()).then(loadJobs);
        return true;
      });
    }
    var actions = [{ label: 'Cancel', kind: 'text', run: function(){} }];
    if(m) actions.push({ label: 'Clear Override', kind: 'danger', run: function(){ return save(''); } });
    actions.push({ label: 'Save', kind: 'filled', run: function(){
      var a = body.querySelector('#ot-fj-addr').value.trim();
      if(a.length < 3){ snack('Add the street address.', { kind: 'error' }); return false; }
      return save(a);
    } });
    window.hhSheet({ title: m ? 'Edit First Job' : 'Set First Job', body: body, wide: 480, actions: actions });
    setTimeout(function(){ var c = body.querySelector('#ot-fj-addr'); if(c) c.focus(); }, 250);
  }
  function openFix(uid){
    var p = person(uid); if(!p || !p.job || !window.hhSheet) return;
    var addr = p.job.address;
    var body = document.createElement('div'); body.className = 'ot ot-sheet';
    body.innerHTML = '<p class="ot-fjaddr">' + ic('map-point', 18) + '<span>' + esc(addr) + '</span></p>' +
      '<p class="ot-hint">The map couldn’t find this address. Type its latitude and longitude (in a map app, press and hold the spot to see them), or check the address and try the map again.</p>' +
      '<div class="row2"><div class="field-row"><label class="field-label" for="ot-fx-lat">Latitude</label><input class="field-input" id="ot-fx-lat" type="number" step="any" inputmode="decimal"></div>' +
      '<div class="field-row"><label class="field-label" for="ot-fx-lng">Longitude</label><input class="field-input" id="ot-fx-lng" type="number" step="any" inputmode="decimal"></div></div>';
    function send(lat, lng){
      return Promise.resolve(db().rpc('hub_ontime_geocode_set', { p_address: addr, p_lat: lat, p_lng: lng })).then(function(res){
        if(res.error){ snack('Couldn’t save. ' + errText(res.error), { kind: 'error' }); return false; }
        if(lat == null){ snack('Trying the map again'); geocodeNow().then(loadJobs); } else { snack('Location saved'); loadJobs(); }
        return true;
      });
    }
    window.hhSheet({ title: 'Fix Location', body: body, wide: 480, actions: [
      { label: 'Cancel', kind: 'text', run: function(){} },
      { label: 'Try the Map Again', kind: 'outlined', run: function(){ return send(null, null); } },
      { label: 'Save Location', kind: 'filled', run: function(){
        var la = body.querySelector('#ot-fx-lat').value, ln = body.querySelector('#ot-fx-lng').value;
        if(la === '' || ln === '' || !isFinite(la) || !isFinite(ln) || Math.abs(+la) > 90 || Math.abs(+ln) > 180){ snack('Latitude must be between -90 and 90 and longitude between -180 and 180.', { kind: 'error' }); return false; }
        return send(+la, +ln);
      } }
    ] });
  }

  // ---------- CSV upload ----------
  // Reads the text into rows of cells: quotes, doubled quotes, CRLF, a BOM, and comma, semicolon or tab separators.
  function parseCsv(text){
    text = String(text || '').replace(/^﻿/, '');
    var first = text.split(/\r?\n/)[0] || '', sep = [',', ';', '\t'].sort(function(a, b){ return first.split(b).length - first.split(a).length; })[0];
    var rows = [], row = [], cell = '', q = false;
    for(var i = 0; i < text.length; i++){
      var ch = text[i];
      if(q){ if(ch === '"'){ if(text[i + 1] === '"'){ cell += '"'; i++; } else q = false; } else cell += ch; continue; }
      if(ch === '"') q = true;
      else if(ch === sep){ row.push(cell); cell = ''; }
      else if(ch === '\n' || ch === '\r'){ if(ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if(cell !== '' || row.length){ row.push(cell); rows.push(row); }
    return rows.filter(function(r){ return r.some(function(c){ return String(c).trim() !== ''; }); });
  }
  // Which column is which, by forgiving header names.
  var HEAD = {
    email: ['email', 'emailaddress', 'techemail', 'employeeemail', 'mail'],
    who: ['tech', 'technician', 'techname', 'name', 'employee', 'employeename', 'staff', 'worker', 'crew', 'assigned', 'assignedto', 'agent', 'serviceagent', 'who', 'person', 'technicianname', 'fullname'],
    date: ['date', 'day', 'jobdate', 'scheduleddate', 'servicedate', 'appointmentdate', 'scheduled', 'startdate', 'datetime', 'scheduledfor', 'when'],
    start: ['start', 'starttime', 'time', 'arrival', 'arrivaltime', 'appttime', 'appointmenttime', 'jobtime', 'scheduledtime', 'begin', 'timestart'],
    address: ['address', 'street', 'streetaddress', 'location', 'jobaddress', 'serviceaddress', 'address1', 'addressline1', 'site', 'customeraddress', 'jobsite'],
    city: ['city', 'town'], state: ['state', 'st'], zip: ['zip', 'zipcode', 'postalcode', 'postal', 'postcode']
  };
  function columns(head){
    var keys = head.map(function(h){ return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }), col = {};
    Object.keys(HEAD).forEach(function(k){ var i = keys.findIndex(function(h){ return HEAD[k].indexOf(h) >= 0; }); if(i >= 0) col[k] = i; });
    var loose = [['email', /email/], ['who', /tech|name|employee|staff|crew|assigned/], ['date', /date|day/], ['start', /time|start|arriv/], ['address', /address|street|location/], ['zip', /zip|postal/], ['city', /city/]];
    loose.forEach(function(l){ if(col[l[0]] != null) return; var i = keys.findIndex(function(h, n){ return l[1].test(h) && Object.keys(col).every(function(k){ return col[k] !== n; }); }); if(i >= 0) col[l[0]] = i; });
    return col;
  }
  function pad2(n){ return String(n).padStart(2, '0'); }
  function parseDate(v, fallback){
    v = String(v || '').trim(); if(!v) return fallback;
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v); if(m) return m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3]);
    m = /^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?/.exec(v);
    if(m){ var y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : (fallback || nyToday()).slice(0, 4); return y + '-' + pad2(m[1]) + '-' + pad2(m[2]); }
    var d = new Date(v); if(!isNaN(d)) return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    return v;   // the database says "Date not understood"
  }
  function parseTime(v){
    v = String(v || '').trim(); if(!v) return '';
    var m = /(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([AaPp])\.?[Mm]?\.?\b/.exec(v) || /(?:^|[T\s])(\d{1,2}):(\d{2})/.exec(v) || /^(\d{1,2})(\d{2})$/.exec(v);
    if(!m) return v;
    var h = +m[1], mi = m[2] ? +m[2] : 0, ap = m[3] ? m[3].toLowerCase() : '';
    if(ap === 'p' && h < 12) h += 12; if(ap === 'a' && h === 12) h = 0;
    return h < 24 && mi < 60 ? pad2(h) + ':' + pad2(mi) : v;
  }
  function csvRows(text){
    var all = parseCsv(text); if(all.length < 2) return { error: 'No rows found. The file needs a header row and columns for the tech, date, start time and address.' };
    var col = columns(all[0]);
    if(col.who == null && col.email == null) return { error: 'Couldn’t find a column for the tech’s name or email.' };
    if(col.address == null) return { error: 'Couldn’t find an address column.' };
    var fallback = (arguments.length > 1 && arguments[1]) || st.fj.day || nyToday();
    var cell = function(r, k){ return col[k] == null ? '' : String(r[col[k]] == null ? '' : r[col[k]]).trim(); };
    return { rows: all.slice(1).map(function(r, i){
      var dateCell = cell(r, 'date');
      var start = cell(r, 'start') || (/\d{1,2}:\d{2}/.test(dateCell.replace(/^\S+/, '')) ? dateCell.replace(/^\S+\s*/, '') : '');
      var addr = [cell(r, 'address'), cell(r, 'city'), [cell(r, 'state'), cell(r, 'zip')].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      return { line: i + 2, who: cell(r, 'email') || cell(r, 'who'), day: parseDate(dateCell, fallback), start: parseTime(start), address: addr };
    }) };
  }
  async function upload(file){
    if(!file) return;
    if(file.size > 2 * 1024 * 1024){ snack('That file is too big (2 MB at most).', { kind: 'error' }); return; }
    var text; try{ text = await file.text(); }catch(e){ snack('Couldn’t read that file.', { kind: 'error' }); return; }
    var parsed = csvRows(text);
    if(parsed.error){ snack(parsed.error, { kind: 'error' }); return; }
    var res; try{ res = await db().rpc('hub_ontime_first_jobs_import', { p_rows: parsed.rows, p_save: false }); }catch(e){ res = { error: e }; }
    if(res.error){ snack('Couldn’t check the file. ' + errText(res.error), { kind: 'error' }); return; }
    preview(parsed.rows, res.data || {});
  }
  function preview(input, r){
    var rows = r.rows || [], firsts = rows.filter(function(x){ return x.first; }), errs = rows.filter(function(x){ return x.error; });
    var later = rows.length - firsts.length - errs.length;
    var days = []; firsts.forEach(function(x){ if(days.indexOf(x.day) < 0) days.push(x.day); }); days.sort();
    var body = document.createElement('div'); body.className = 'ot ot-sheet';
    body.innerHTML = '<p class="ot-prevsum" data-ot-prevsum>' + esc(rows.length + (rows.length === 1 ? ' row' : ' rows') + ' · ' + firsts.length + ' first ' + (firsts.length === 1 ? 'job' : 'jobs') +
        (later ? ' · ' + later + ' later ' + (later === 1 ? 'job' : 'jobs') : '') + (errs.length ? ' · ' + errs.length + (errs.length === 1 ? ' problem' : ' problems') : '')) + '</p>' +
      (errs.length ? '<div class="hq-alert is-warn">' + ic('alert-triangle', 18) + '<span>Rows with a problem won’t be saved. Fix them in the file and upload it again, or save the rest.</span></div>' : '') +
      (days.length ? '<p class="ot-hint">Saving replaces the uploaded schedule for ' + esc(days.map(function(k){ return dayName(k); }).join(', ')) + '. Manual overrides stay.</p>' : '') +
      '<ul class="ot-prev">' + rows.slice(0, 300).map(function(x){
        var tag = x.error ? '<span class="hq-dot-badge is-bad">' + esc(x.error) + '</span>' : x.first ? '<span class="hq-dot-badge is-ok">First Job</span>' : '<span class="hq-dot-badge">Later Job</span>';
        return '<li class="' + (x.error ? 'is-bad' : x.first ? 'is-first' : '') + '" data-ot-prevrow="' + esc(x.line) + '"><span class="ot-prevn">' + esc(x.line) + '</span><div><b>' + esc(x.name || x.who || 'No tech') + '</b>' +
          '<small>' + esc([x.day ? dayName(x.day) : '', x.start ? clock(x.start) : '', x.address].filter(Boolean).join(' · ')) + '</small>' + tag + '</div></li>';
      }).join('') + '</ul>' + (rows.length > 300 ? '<p class="ot-hint">Showing the first 300 rows.</p>' : '');
    var actions = [{ label: 'Cancel', kind: 'text', run: function(){} }];
    if(firsts.length) actions.push({ label: 'Save ' + firsts.length + ' First ' + (firsts.length === 1 ? 'Job' : 'Jobs'), kind: 'filled', run: function(){
      return Promise.resolve(db().rpc('hub_ontime_first_jobs_import', { p_rows: input, p_save: true })).then(function(res){
        if(res.error){ snack('Couldn’t save. ' + errText(res.error), { kind: 'error' }); return false; }
        var n = +(res.data && res.data.saved) || 0;
        snack('Saved ' + n + ' first ' + (n === 1 ? 'job' : 'jobs'));
        if(days.length && days.indexOf(st.fj.day) < 0){ st.fj.day = days[0]; st.fj.data = null; }
        geocodeNow().then(loadJobs);
        return true;
      });
    } });
    window.hhSheet({ title: 'Check the Schedule', body: body, wide: 560, actions: actions });
  }

  // ---------- Test Mode: the tester's own first job ----------
  async function loadTestJob(){
    if(!isAdmin() || !db()) return;
    var r; try{ r = await db().rpc('hub_ontime_test_job', {}); }catch(e){ r = { error: e }; }
    st.testJob = r.error ? null : (r.data || null);
    if(st.tab === 'test') paint();
  }
  async function saveTestJob(clear){
    var root = $('ontime-root'), a = clear ? '' : (root.querySelector('#ot-tj-addr') || {}).value || '', la = clear ? '' : (root.querySelector('#ot-tj-lat') || {}).value || '', ln = clear ? '' : (root.querySelector('#ot-tj-lng') || {}).value || '';
    a = a.trim();
    if(!clear && !a && (la === '' || ln === '')){ snack('Add an address, or a latitude and longitude.', { kind: 'error' }); return; }
    if((la === '') !== (ln === '')){ snack('Add both latitude and longitude.', { kind: 'error' }); return; }
    var res; try{ res = await db().rpc('hub_ontime_test_job_set', { p_address: a, p_lat: la === '' ? null : +la, p_lng: ln === '' ? null : +ln }); }catch(e){ res = { error: e }; }
    if(res.error){ snack('Couldn’t save. ' + errText(res.error), { kind: 'error' }); return; }
    st.testJob = res.data || null;
    snack(clear ? 'Test first job cleared' : 'Test first job saved');
    if(st.testJob && st.testJob.geo_status === 'pending'){ await geocodeNow(); await loadTestJob(); }
    var c = OT().testCfg ? OT().testCfg() : {};
    if(c.preset === 'job' || c.preset === 'jobaway') saveTest({});
    paint();
  }

  // ---------- settings ----------
  function cur(){ return st.draft || st.settings || {}; }
  function ranges(times){
    var out = [], i = 0;
    while(i < 12){ var j = i; while(j + 1 < 12 && times[j + 1] === times[i]) j++; out.push((i === j ? MONTHS[i].slice(0, 3) : MONTHS[i].slice(0, 3) + '–' + MONTHS[j].slice(0, 3)) + ' ' + clock(times[i])); i = j + 1; }
    return out.join(', ');
  }
  function num(name, label, val, hint, min, max, ro, step){
    return '<div class="field-row"><label class="field-label" for="ot-f-' + name + '">' + label + '</label><input class="field-input" id="ot-f-' + name + '" type="number" inputmode="decimal" data-ot-f="' + name + '" value="' + esc(val) + '" min="' + min + '" max="' + max + '"' + (step ? ' step="' + step + '"' : '') + (ro ? ' disabled' : '') + '>' + (hint ? '<small class="ot-hint">' + hint + '</small>' : '') + '</div>';
  }
  function settingsHtml(){
    var s = cur(), ro = !isAdmin();
    if(!st.settings) return st.err ? todayHtml() : '<p class="ot-mt" role="status">Loading settings…</p>';
    var times = s.start_times || [], rep = s.report_to || [];
    var h = (ro ? '<div class="hq-alert is-info ot-mt">' + ic('lock') + '<span>Only an admin can change these settings.</span></div>' : '') +
      '<div class="ot-set">' +
      '<section class="m-card ot-sc"><h3 class="m-card-title">Start time</h3><p class="ot-hint">' + esc(ranges(times)) + '</p><div class="ot-months">' +
        MONTHS.map(function(m, i){ return '<label class="ot-mrow"><span>' + m + '</span><input class="field-input" type="time" data-ot-month="' + i + '" value="' + esc(times[i] || '') + '"' + (ro ? ' disabled' : '') + '></label>'; }).join('') + '</div></section>' +
      '<section class="m-card ot-sc"><h3 class="m-card-title">Where to report</h3><div class="ot-months">' +
        DAYS.map(function(d, i){ return '<label class="ot-mrow"><span>' + d + '</span><select class="field-input" data-ot-dow="' + i + '"' + (ro ? ' disabled' : '') + '>' + REPORT.map(function(r){ return '<option value="' + r[0] + '"' + (rep[i] === r[0] ? ' selected' : '') + '>' + r[1] + '</option>'; }).join('') + '</select></label>'; }).join('') +
        '</div><p class="ot-hint">On first-job days each tech checks in at their first job (see the First Jobs tab). A tech with no first job isn’t expected.</p></section>' +
      '<section class="m-card ot-sc"><h3 class="m-card-title">Office</h3>' +
        '<div class="field-row"><label class="field-label" for="ot-f-office_address">Address</label><input class="field-input" id="ot-f-office_address" type="text" data-ot-f="office_address" value="' + esc(s.office_address) + '"' + (ro ? ' disabled' : '') + '></div>' +
        '<div class="row2">' + num('office_lat', 'Latitude', s.office_lat, '', -90, 90, ro, 'any') + num('office_lng', 'Longitude', s.office_lng, '', -180, 180, ro, 'any') + '</div>' +
        num('office_radius_m', 'Office Geofence in Meters', s.office_radius_m, 'How close counts as at the office.', 25, 5000, ro) + '</section>' +
      '<section class="m-card ot-sc"><h3 class="m-card-title">Rules</h3>' +
        num('job_radius_m', 'Job Site Geofence in Meters', s.job_radius_m, 'Used on first-job days.', 25, 5000, ro) +
        num('grace_min', 'Grace Minutes', s.grace_min, 'Minutes after the start time that still count as on time.', 0, 120, ro) +
        num('min_accuracy_m', 'Minimum GPS Accuracy in Meters', s.min_accuracy_m, 'Worse than this asks the tech to try again; after 2 tries it is saved for review.', 10, 2000, ro) +
        num('late_limit', 'Late Starts per Month Before Losing Bonus', s.late_limit, '', 1, 31, ro) +
        '<label class="ot-switch ot-mt"><input type="checkbox" data-ot-f="shadow_mode"' + (s.shadow_mode ? ' checked' : '') + (ro ? ' disabled' : '') + '><span class="ot-sw" aria-hidden="true"></span><span>Shadow Mode: Record Only, Don’t Count</span></label></section>' +
      '</div>' +
      (ro ? '' : '<div class="ot-save"><button type="button" class="m3-btn is-filled" data-ot-save' + (st.saving ? ' disabled' : '') + '>' + ic('check', 20) + '<span>' + (st.saving ? 'Saving…' : 'Save Settings') + '</span></button>' + (st.draft ? '<button type="button" class="m3-btn is-outlined" data-ot-reset>Discard changes</button>' : '') + '</div>');
    return h;
  }

  // ---------- Test Mode (admins, this device) ----------
  var PRESETS = [['office', 'At the Office'], ['away', '500 m Away'], ['job', 'At the First Job'], ['jobaway', '500 m Away From the Job'], ['poor', 'Poor GPS'], ['custom', 'Custom']];
  function presetLoc(k, s){
    var lat = +s.office_lat, lng = +s.office_lng, tj = st.testJob;
    if(k === 'job' || k === 'jobaway'){
      if(!tj || tj.lat == null) return { lat: null, lng: null, acc: 12, label: 'no test first job yet' };
      return k === 'job' ? { lat: +(+tj.lat + 0.0002).toFixed(6), lng: +tj.lng, acc: 12, label: 'at the test first job' } : { lat: +(+tj.lat + 0.0045).toFixed(6), lng: +tj.lng, acc: 12, label: '500 m from the test first job' };
    }
    if(k === 'office') return { lat: +(lat + 0.0002).toFixed(6), lng: lng, acc: 12, label: 'at the office' };
    if(k === 'away') return { lat: +(lat + 0.0045).toFixed(6), lng: lng, acc: 12, label: '500 m away' };
    if(k === 'poor') return { lat: lat, lng: lng, acc: 250, label: 'poor GPS (250 m)' };
    return null;
  }
  function testDefaults(){ return { on: false, date: nyToday(), time: '07:55', preset: 'office' }; }
  function testHtml(){
    var c = Object.assign(testDefaults(), OT().testCfg ? OT().testCfg() : {}), s = st.settings || {};
    if(c.preset !== 'custom'){ var p = presetLoc(c.preset, s); if(p){ c.lat = p.lat; c.lng = p.lng; c.acc = p.acc; } }
    return '<section class="m-card ot-sc ot-test' + (c.on ? ' is-on' : '') + '"><h3 class="m-card-title">Test mode</h3>' +
      '<p class="ot-hint">Try the check-in with a fake date, time and place. Only on this device, only for you. Test check-ins are marked Test, hidden from the Today board unless Show Test Check-Ins is on, and never counted.</p>' +
      '<label class="ot-switch"><input type="checkbox" data-ot-t="on"' + (c.on ? ' checked' : '') + '><span class="ot-sw" aria-hidden="true"></span><span>Test Mode On</span></label>' +
      '<div class="row2 ot-mt"><div class="field-row"><label class="field-label" for="ot-t-date">Fake date</label><input class="field-input" id="ot-t-date" type="date" data-ot-t="date" value="' + esc(c.date) + '"></div>' +
      '<div class="field-row"><label class="field-label" for="ot-t-time">Fake time</label><input class="field-input" id="ot-t-time" type="time" data-ot-t="time" value="' + esc(c.time) + '"></div></div>' +
      '<div class="field-row"><span class="field-label">Fake Location</span><div class="m3-chips ot-chips">' + PRESETS.map(function(p){ return '<button type="button" class="m3-chip" data-no-tc aria-pressed="' + (c.preset === p[0]) + '" data-ot-preset="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div></div>' +
      (c.preset === 'custom' ? '<div class="row3">' +
        '<div class="field-row"><label class="field-label" for="ot-t-lat">Latitude</label><input class="field-input" id="ot-t-lat" type="number" step="any" data-ot-t="lat" value="' + esc(c.lat == null ? '' : c.lat) + '"></div>' +
        '<div class="field-row"><label class="field-label" for="ot-t-lng">Longitude</label><input class="field-input" id="ot-t-lng" type="number" step="any" data-ot-t="lng" value="' + esc(c.lng == null ? '' : c.lng) + '"></div>' +
        '<div class="field-row"><label class="field-label" for="ot-t-acc">GPS Accuracy in Meters</label><input class="field-input" id="ot-t-acc" type="number" data-ot-t="acc" value="' + esc(c.acc == null ? 15 : c.acc) + '"></div></div>'
        : '<p class="ot-hint">' + esc(c.lat == null ? 'Set a test first job below to use this place.' : c.lat + ', ' + c.lng + ', GPS within ' + c.acc + ' m') + '</p>') +
      testJobHtml() +
      '<div class="ot-btns ot-mt"><button type="button" class="m3-btn is-filled" data-ot-try>' + ic('sunrise', 20) + '<span>Try the check-in</span></button>' +
      '<button type="button" class="m3-btn is-outlined is-danger" data-ot-clear>' + ic('trash', 20) + '<span>Clear my test check-ins</span></button></div>' +
      '<div class="ot-tj ot-mt" data-ot-autocheck><h4 class="ot-tjh">No check-in check</h4>' +
      '<p class="ot-hint">Every hour the system marks No Check-In for each expected tech with nothing recorded an hour after the start time. Run it now for the fake date and time above, on your own test day only. Real check-ins are never touched.</p>' +
      '<div class="ot-btns"><button type="button" class="m3-btn is-outlined" data-ot-autorun>' + ic('clock-hour-4', 20) + '<span>Run no check-in check</span></button></div>' +
      (st.autoRes ? '<p class="ot-fjsrc" role="status" data-ot-autores="' + esc(st.autoRes.state) + '">' + esc(st.autoRes.text) + '</p>' : '') + '</div></section>';
  }
  // An admin has no real jobs, so first-job days in Test Mode check in against this one (stored for this admin).
  function testJobHtml(){
    var tj = st.testJob, g = tj ? (GEO[tj.geo_status] || GEO.pending) : null;
    if(tj === undefined) return '<div class="ot-tj ot-mt"><h4 class="ot-tjh">Test first job</h4><p class="ot-hint" role="status">Loading…</p></div>';
    return '<div class="ot-tj ot-mt" data-ot-testjob><h4 class="ot-tjh">Test first job</h4>' +
      '<p class="ot-hint">Tuesdays and Thursdays in Test Mode check in at this place. Type an address (the map finds it) or a latitude and longitude.</p>' +
      (tj ? '<p class="ot-fjaddr">' + ic('map-point', 18) + '<span>' + esc(tj.address || 'Test job') + (tj.lat != null ? ' · ' + (+tj.lat).toFixed(5) + ', ' + (+tj.lng).toFixed(5) : '') + '</span><span class="hq-dot-badge ' + g[0] + '">' + esc(g[1]) + '</span></p>' : '') +
      '<div class="field-row"><label class="field-label" for="ot-tj-addr">Address</label><input class="field-input" id="ot-tj-addr" type="text" autocomplete="off" value="' + esc(tj && tj.address !== 'Test job' ? tj.address : '') + '"></div>' +
      '<div class="row2"><div class="field-row"><label class="field-label" for="ot-tj-lat">Latitude</label><input class="field-input" id="ot-tj-lat" type="number" step="any" inputmode="decimal" value="' + esc(tj && tj.geo_status === 'manual' && tj.lat != null ? tj.lat : '') + '"></div>' +
      '<div class="field-row"><label class="field-label" for="ot-tj-lng">Longitude</label><input class="field-input" id="ot-tj-lng" type="number" step="any" inputmode="decimal" value="' + esc(tj && tj.geo_status === 'manual' && tj.lng != null ? tj.lng : '') + '"></div></div>' +
      '<div class="ot-btns"><button type="button" class="m3-btn is-outlined" data-ot-tjsave>' + ic('check', 20) + '<span>Save test first job</span></button>' +
      (tj ? '<button type="button" class="m3-btn is-text" data-ot-tjclear>Clear</button>' : '') + '</div></div>';
  }
  function saveTest(patch){
    var c = Object.assign(testDefaults(), OT().testCfg ? OT().testCfg() : {}, patch || {}), s = st.settings || {};
    var p = presetLoc(c.preset, s);
    if(p){ c.lat = p.lat; c.lng = p.lng; c.acc = p.acc; c.label = p.label; }
    else c.label = 'custom location';
    if(OT().setTestCfg) OT().setTestCfg(c);
    return c;
  }

  // Test Mode: the hourly No Check-In marker, now, for the fake date and time (step 4). Test rows only.
  function sayAuto(r){
    var due = r.due_at ? clock(String(r.due_at).slice(11, 16)) : '';
    if(r.state === 'marked') return 'Marked your test day No Check-In (due at ' + due + '). Try the Check-In now to see a late check-in replace it.';
    if(r.state === 'not_yet') return 'Not yet. Your test day would be marked No Check-In at ' + due + '. Set a later fake time and run it again.';
    if(r.state === 'already') return 'Your test day already has a result: ' + (RESULT[r.counted && r.counted.result] || 'recorded') + '. Clear My Test Check-Ins to start over.';
    var why = { no_test_job: 'it is a first-job day and you have no test first job', day_off: 'that day has no check-in', holiday: 'that day is a company holiday', time_off: 'you have approved time off that day' }[r.reason] || 'nothing is expected that day';
    return 'Nothing to mark: ' + why + '.';
  }
  async function runAutoCheck(){
    var c = Object.assign(testDefaults(), OT().testCfg ? OT().testCfg() : {});
    if(!c.date || !c.time){ snack('Pick a fake date and time first.', { kind: 'error' }); return; }
    var res = await rpc('hub_ontime_test_autocheck', { p_fake_at: c.date + 'T' + c.time + ':00' });
    if(res.error){ snack('Couldn’t run it. ' + errText(res.error), { kind: 'error' }); return; }
    var r = res.data || {};
    st.autoRes = { state: r.state || '', text: sayAuto(r) };
    snack(r.state === 'marked' ? 'Test day marked No Check-In' : r.state === 'not_yet' ? 'Not due yet' : 'Nothing marked');
    if(st.tab === 'test') paint();
    if(r.state === 'marked' && showTest()) load();
  }

  // ---------- saving settings ----------
  function readForm(){
    var root = $('ontime-root'), d = Object.assign({}, cur());
    d.start_times = (d.start_times || []).slice(); d.report_to = (d.report_to || []).slice();
    root.querySelectorAll('[data-ot-month]').forEach(function(el){ d.start_times[+el.getAttribute('data-ot-month')] = el.value; });
    root.querySelectorAll('[data-ot-dow]').forEach(function(el){ d.report_to[+el.getAttribute('data-ot-dow')] = el.value; });
    root.querySelectorAll('[data-ot-f]').forEach(function(el){ var k = el.getAttribute('data-ot-f'); d[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value === '' ? '' : +el.value) : el.value; });
    return d;
  }
  function problem(d){
    if(d.start_times.some(function(t){ return !/^([01]\d|2[0-3]):[0-5]\d$/.test(t || ''); })) return 'Give every month a start time.';
    var lim = { office_lat: [-90, 90, 'Latitude'], office_lng: [-180, 180, 'Longitude'], office_radius_m: [25, 5000, 'Office geofence'], job_radius_m: [25, 5000, 'Job site geofence'], grace_min: [0, 120, 'Grace minutes'], min_accuracy_m: [10, 2000, 'Minimum GPS accuracy'], late_limit: [1, 31, 'Late starts per month'] };
    for(var k in lim){ var v = d[k]; if(v === '' || !isFinite(v) || v < lim[k][0] || v > lim[k][1]) return lim[k][2] + ' must be between ' + lim[k][0] + ' and ' + lim[k][1] + '.'; }
    if(!String(d.office_address || '').trim()) return 'Add the office address.';
    return '';
  }
  async function save(){
    var d = readForm(), bad = problem(d);
    if(bad){ snack(bad, { kind: 'error' }); return; }
    st.saving = true; paint();
    var keys = ['start_times', 'report_to', 'office_address', 'office_lat', 'office_lng', 'office_radius_m', 'job_radius_m', 'grace_min', 'min_accuracy_m', 'shadow_mode', 'late_limit'], p = {};
    keys.forEach(function(k){ p[k] = k === 'office_radius_m' || k === 'job_radius_m' || k === 'grace_min' || k === 'min_accuracy_m' || k === 'late_limit' ? Math.round(d[k]) : d[k]; });
    var res; try{ res = await db().rpc('hub_ontime_settings_set', { p: p }); }catch(e){ res = { error: e }; }
    st.saving = false;
    if(res.error){ paint(); snack('Couldn’t save. ' + errText(res.error), { kind: 'error' }); return; }
    st.settings = res.data || Object.assign({}, st.settings, p); st.draft = null;
    paint(); snack('Settings saved');
    load();
  }

  // ---------- events ----------
  document.addEventListener('click', function(e){
    var root = $('ontime-root'); if(!root || !e.target.closest || !root.contains(e.target)) return;
    var t = e.target.closest('[data-ot-tab],[data-ot-day],[data-ot-retry],[data-ot-save],[data-ot-reset],[data-ot-preset],[data-ot-try],[data-ot-clear],[data-ot-fjday],[data-ot-fjnext],[data-ot-fjretry],[data-ot-fjedit],[data-ot-fjfix],[data-ot-tjsave],[data-ot-tjclear],[data-ot-act],[data-ot-mon],[data-ot-tech],[data-ot-csv],[data-ot-scretry],[data-ot-autorun]'); if(!t) return;
    if(t.hasAttribute('data-ot-autorun')){ runAutoCheck(); return; }
    if(t.hasAttribute('data-ot-act')){ var bc = boardCtx(t); if(bc) runAct(t.getAttribute('data-ot-act'), bc); return; }
    if(t.hasAttribute('data-ot-mon')){ var mn = +t.getAttribute('data-ot-mon'), base0 = st.sc.month || monthOf(nyToday()); st.sc.month = mn === 0 ? monthOf((st.sc.data && st.sc.data.today) || nyToday()) : addMonths(base0, mn); st.sc.data = null; loadScore(); return; }
    if(t.hasAttribute('data-ot-tech')){ openTech(t.getAttribute('data-ot-tech')); return; }
    if(t.hasAttribute('data-ot-csv')){ exportCsv(t.getAttribute('data-ot-csv')); return; }
    if(t.hasAttribute('data-ot-scretry')){ loadScore(); return; }
    if(t.hasAttribute('data-ot-tab')){
      if(st.tab === 'settings' && isAdmin()) st.draft = readForm();
      st.tab = t.getAttribute('data-ot-tab'); paint();
      if(st.tab === 'jobs' && !st.fj.data && !st.fj.loading) loadJobs();
      if(st.tab === 'test' && st.testJob === undefined) loadTestJob();
      if(st.tab === 'score' && !st.sc.data && !st.sc.loading) loadScore();
      return;
    }
    if(t.hasAttribute('data-ot-fjday')){ var base = st.fj.day || (st.fj.data && st.fj.data.day) || nyToday(); st.fj.day = addDays(base, +t.getAttribute('data-ot-fjday')); st.fj.data = null; loadJobs(); return; }
    if(t.hasAttribute('data-ot-fjnext')){ st.fj.day = nextJobDay(addDays(st.fj.day || nyToday(), 1)); st.fj.data = null; loadJobs(); return; }
    if(t.hasAttribute('data-ot-fjretry')){ loadJobs(); return; }
    if(t.hasAttribute('data-ot-fjedit')){ openEdit(t.getAttribute('data-ot-fjedit')); return; }
    if(t.hasAttribute('data-ot-fjfix')){ openFix(t.getAttribute('data-ot-fjfix')); return; }
    if(t.hasAttribute('data-ot-tjsave')){ saveTestJob(false); return; }
    if(t.hasAttribute('data-ot-tjclear')){ saveTestJob(true); return; }
    if(t.hasAttribute('data-ot-day')){
      var n = +t.getAttribute('data-ot-day'), today = (st.board && st.board.today) || nyToday();
      st.day = n === 0 ? today : addDays(st.day || today, n); st.board = null; load(); return;
    }
    if(t.hasAttribute('data-ot-retry')){ load(); return; }
    if(t.hasAttribute('data-ot-save')){ save(); return; }
    if(t.hasAttribute('data-ot-reset')){ st.draft = null; paint(); return; }
    if(t.hasAttribute('data-ot-preset')){ st.autoRes = null; st.draft = readForm(); saveTest({ preset: t.getAttribute('data-ot-preset') }); paint(); return; }
    if(t.hasAttribute('data-ot-try')){ saveTest({ on: true }); snack('Test Mode is on'); if(window.foOpenMyDay) window.foOpenMyDay('start'); return; }
    if(t.hasAttribute('data-ot-clear')){ st.autoRes = null; clearTests(); }
  });
  document.addEventListener('change', function(e){
    var root = $('ontime-root'); if(!root || !root.contains(e.target)) return;
    var el = e.target;
    if(el.hasAttribute('data-ot-fjfile')){ var file = el.files && el.files[0]; el.value = ''; upload(file); return; }
    if(el.hasAttribute('data-ot-showtest')){ setShowTest(el.checked); load(); return; }
    if(el.hasAttribute('data-ot-t')){
      var k = el.getAttribute('data-ot-t'), patch = {};
      st.autoRes = null;
      patch[k] = el.type === 'checkbox' ? el.checked : (k === 'lat' || k === 'lng' || k === 'acc') ? (el.value === '' ? null : +el.value) : el.value;
      st.draft = readForm(); saveTest(patch);
      if(k === 'on'){ paint(); snack(el.checked ? 'Test Mode is on for this device' : 'Test Mode is off'); }
      return;
    }
    if(isAdmin() && (el.hasAttribute('data-ot-f') || el.hasAttribute('data-ot-month') || el.hasAttribute('data-ot-dow'))){
      var had = !!st.draft; st.draft = readForm();
      if(el.hasAttribute('data-ot-month')){ var h = root.querySelector('.ot-sc .ot-hint'); if(h) h.textContent = ranges(st.draft.start_times); }
      if(!had){ var sv = root.querySelector('.ot-save'); if(sv && !sv.querySelector('[data-ot-reset]')) sv.insertAdjacentHTML('beforeend', '<button type="button" class="m3-btn is-outlined" data-ot-reset>Discard changes</button>'); }
    }
  });
  async function clearTests(){
    var ok = window.hqConfirm ? await window.hqConfirm('Delete every test check-in you made, on every day? Real check-ins stay.', { title: 'Clear My Test Check-Ins?', ok: 'Clear', danger: true, cancel: 'Cancel' }) : true;
    if(!ok) return;
    var res; try{ res = await db().rpc('hub_ontime_clear_my_tests', {}); }catch(e){ res = { error: e }; }
    if(res.error){ snack('Couldn’t clear them. ' + errText(res.error), { kind: 'error' }); return; }
    var n = +res.data || 0;
    var stale = document.getElementById('ot-today-chip'); if(stale) stale.remove();
    snack(n ? 'Cleared ' + n + ' test check-in' + (n === 1 ? '' : 's') : 'No test check-ins to clear');
    load();
  }

  // ---------- open ----------
  function opened(){ if(reactOn()) return; st.board = null; st.err = ''; if(st.day && st.day !== nyToday()) st.day = null; st.fj = { day: null, data: null, loading: false, err: '' }; st.sc = { month: null, data: null, loading: false, err: '' }; paint(); load();
    if(st.tab === 'jobs') loadJobs(); if(st.tab === 'score') loadScore(); if(st.tab === 'test') loadTestJob(); }
  function watch(){
    var scr = $('ontime'); if(!scr) return;
    var was = scr.classList.contains('active');
    if(was) opened();
    new MutationObserver(function(){ var on = scr.classList.contains('active'); if(on && !was) opened(); was = on; }).observe(scr, { attributes: true, attributeFilter: ['class'] });
  }
  window.addEventListener('hh:signed-in', function(){ st = fresh(); });
  var mq = window.matchMedia ? window.matchMedia('(max-width: 1023px)') : null;
  if(mq && mq.addEventListener) mq.addEventListener('change', function(){ if($('ontime') && $('ontime').classList.contains('active')) paint(); });
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();

  // The data and saves, for the React page (src/ontime/data.js). Every call answers { data, error } and never throws.
  // The legacy drawing above keeps its own calls; both reach the same rpcs.
  function call(p){ return Promise.resolve(p).then(function(r){ return r || { data: null, error: null }; }, function(e){ return { data: null, error: e }; }); }
  function need(){ if(!db()) throw new Error('Not signed in'); return db(); }
  function safe(fn){ return function(){ try{ return call(fn.apply(null, arguments)); }catch(e){ return Promise.resolve({ data: null, error: e }); } }; }
  window.hqOnTimeApi = {
    board: safe(function(day, test){ return need().rpc('hub_ontime_board', { p_day: day || null, p_show_test: !!test }); }),
    settings: safe(function(){ return need().from('hub_ontime_settings').select('*').eq('id', 1).maybeSingle(); }),
    saveSettings: safe(function(p){ return need().rpc('hub_ontime_settings_set', { p: p }); }),
    scorecard: safe(function(month){ return need().rpc('hub_ontime_scorecard', { p_month: month || null }); }),
    techMonth: safe(function(uid, month){ return need().rpc('hub_ontime_tech_month', { p_staff: uid, p_month: month }); }),
    excuse: safe(function(c){ return need().rpc('hub_ontime_excuse', { p_staff: c.staff_id, p_day: c.day, p_reason: c.reason, p_note: c.note, p_test: !!c.is_test }); }),
    unexcuse: safe(function(c){ return need().rpc('hub_ontime_unexcuse', { p_staff: c.staff_id, p_day: c.day, p_test: !!c.is_test }); }),
    review: safe(function(c){ return need().rpc('hub_ontime_review', { p_staff: c.staff_id, p_day: c.day, p_result: c.result, p_note: c.note, p_test: !!c.is_test }); }),
    firstJobs: safe(function(day){ return need().rpc('hub_ontime_first_jobs', { p_day: day || null }); }),
    setFirstJob: safe(function(uid, day, addr, start){ return need().rpc('hub_ontime_first_job_set', { p_staff: uid, p_day: day, p_address: addr, p_start: addr ? (start || null) : null }); }),
    setLocation: safe(function(addr, lat, lng){ return need().rpc('hub_ontime_geocode_set', { p_address: addr, p_lat: lat, p_lng: lng }); }),
    geocodeNow: function(){ return db() ? geocodeNow() : Promise.resolve(null); },
    importJobs: safe(function(rows, save){ return need().rpc('hub_ontime_first_jobs_import', { p_rows: rows, p_save: !!save }); }),
    testJob: safe(function(){ return need().rpc('hub_ontime_test_job', {}); }),
    setTestJob: safe(function(a, lat, lng){ return need().rpc('hub_ontime_test_job_set', { p_address: a, p_lat: lat, p_lng: lng }); }),
    clearMyTests: safe(function(){ return need().rpc('hub_ontime_clear_my_tests', {}); }),
    autoCheck: safe(function(fakeAt){ return need().rpc('hub_ontime_test_autocheck', { p_fake_at: fakeAt }); }),
    csvRows: csvRows, scoreCsv: scoreCsv, daysCsv: daysCsv, downloadCsv: downloadCsv, ranges: ranges
  };
  // The React page could not start: draw this page after all.
  window.otStartLegacy = function(){ if($('ontime') && $('ontime').classList.contains('active')) opened(); };
  window.hqOnTimeBoard = { reload: load, reloadJobs: loadJobs, reloadScore: loadScore, state: function(){ return st; }, csvRows: csvRows, scoreCsv: scoreCsv, daysCsv: daysCsv };
})();
