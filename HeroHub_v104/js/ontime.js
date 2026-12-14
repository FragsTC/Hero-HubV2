// On-Time (managers and admins; docs/superpowers/specs/2026-12-14-ontime-design.md, step 1). Loaded on first open
// (js/lazy.js). Two tabs:
//   Today     every active field tech for the day as a card: green on time, red late or wrong place, amber low GPS
//             accuracy, gray not yet; check-in time, place and distance. Techs not expected that day (time off, a
//             holiday, a first-job day until step 2) are listed under it. Day arrows look back or ahead.
//             "Show Test Check-Ins" (kept on this device) adds admins' Test Mode rows, marked Test.
//   Settings  every On-Time setting (hub_ontime_settings). Admins edit and save (hub_ontime_settings_set); managers
//             read only. Admins also get a Test Mode tab: a fake date, time and location for this device
//             (js/ontime-checkin.js reads it), and Clear My Test Check-Ins.
// Database: hub_ontime_board, hub_ontime_settings, hub_ontime_settings_set, hub_ontime_clear_my_tests
// (docs/migrations/20261214120000_ontime_step1.sql).
(function(){
  'use strict';
  var SHOW_TEST_KEY = 'hh-ontime-show-test';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var REPORT = [['office', 'Office'], ['first_job', 'First Job'], ['none', 'No Check-In']];
  var REASONS = { time_off: 'Time off', holiday: 'Company holiday', day_off: 'No check-in this day', first_job_pending: 'First-job day: check-in comes in the next update', not_field: 'Not a field tech', not_staff: 'Not active' };
  var st = { tab: 'today', day: null, board: null, settings: null, loading: false, err: '', saving: false, draft: null };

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
      var tone = { on_time: 'ok', late: 'bad', wrong_location: 'bad', low_accuracy: 'warn', no_checkin: 'bad' }[r.result] || 'idle';
      var label = { on_time: 'On Time', late: 'Late', wrong_location: 'Wrong Location', low_accuracy: 'Low GPS', no_checkin: 'No Check-In' }[r.result] || r.result;
      var line = r.result === 'no_checkin' ? 'Nothing by ' + clock(r.start_time) :
        [String(r.time_label || ''), r.target_label || '', r.distance_m != null ? meters(r.distance_m) + ' away' : ''].filter(Boolean).join(' · ');
      if(r.result === 'late') line += ' · ' + r.minutes_late + ' min late';
      if(r.result === 'low_accuracy') line += ' · GPS within ' + meters(r.accuracy_m);
      return { tone: tone, label: label, line: line, title: t.title };
    }
    if(!p.expected) return { tone: 'off', label: 'Not Expected', line: REASONS[p.reason] || '' };
    return { tone: 'idle', label: 'Not Yet', line: 'No check-in yet · start ' + clock(st.board && st.board.start_time) };
  }
  var BADGE = { ok: 'is-ok', bad: 'is-bad', warn: 'is-warn', idle: '', off: '' };

  // ---------- paint ----------
  function paint(){
    var root = $('ontime-root'); if(!root) return;
    var html = hero() + '<div class="ot-page">' + head() + tabs();
    if(st.tab === 'settings') html += settingsHtml();
    else if(st.tab === 'test' && isAdmin()) html += st.settings ? testHtml() : (st.err ? todayHtml() : '<p class="ot-mt" role="status">Loading…</p>');
    else html += todayHtml();
    root.innerHTML = html + '</div>';
  }
  function tabs(){
    return '<div class="m3-tabs ot-tabs" role="tablist">' + [['today', 'Today'], ['settings', 'Settings']].concat(isAdmin() ? [['test', 'Test Mode']] : []).map(function(t){
      return '<button type="button" class="m3-tab" role="tab" aria-selected="' + (st.tab === t[0]) + '" data-ot-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>';
  }
  function counts(){
    var c = { all: 0, ok: 0, bad: 0, warn: 0, idle: 0, off: 0 };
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
    if(!c.all) body = '<div class="empty-headline ot-empty-h">' + (st.board.report_to === 'none' ? 'No check-ins today' : st.board.report_to === 'first_job' ? 'First-job day' : 'Nobody expected') + '</div><p class="pgh-sub">' + esc(st.board.report_to === 'first_job' ? 'Check-ins at first jobs come in the next update.' : 'Field techs check in on office days with Start My Day.') + '</p>';
    else body = '<div class="pgh-big ot-big">' + (c.all - c.idle) + ' <small>of ' + c.all + ' checked in</small></div>' +
      '<div class="pgh-chips">' + (c.ok ? '<span class="pgh-chip">' + c.ok + ' on time</span>' : '') + (c.bad ? '<span class="pgh-chip">' + c.bad + ' late or wrong location</span>' : '') + (c.warn ? '<span class="pgh-chip">' + c.warn + ' low GPS</span>' : '') + (c.idle ? '<span class="pgh-chip">' + c.idle + ' not yet</span>' : '') + '</div>';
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
      : '<div class="ot-none m-card">' + ic('calendar-event', 22) + '<div><b>' + esc(b.report_to === 'first_job' ? 'First-job day' : b.report_to === 'none' ? 'No check-in this day' : 'Nobody expected') + '</b><p>' +
        esc(b.report_to === 'first_job' ? 'On first-job days techs will check in at their first job. That comes in the next update.' : b.report_to === 'none' ? 'Change where to report on the Settings tab if this day needs a check-in.' : 'No field tech is expected to check in this day.') + '</p></div></div>';
    var offHtml = off.length && exp.length ? '<h3 class="ot-sec">Not Expected</h3><ul class="ot-off">' + off.map(function(p){ return '<li><span class="ot-av is-off">' + esc(initials(p.name)) + '</span><span><b>' + esc(p.name) + '</b><small>' + esc(REASONS[p.reason] || '') + '</small></span></li>'; }).join('') + '</ul>' : '';
    return nav + shadow + list + offHtml;
  }
  function card(p){
    var s = stateOf(p);
    return '<article class="ot-pc is-' + s.tone + (p.is_test ? ' is-test' : '') + '" data-ot-person="' + esc(p.staff_id) + '" data-ot-tone="' + s.tone + '">' +
      '<span class="ot-av">' + esc(initials(p.name)) + '</span>' +
      '<div class="ot-pm"><div class="ot-pn"><b>' + esc(p.name) + '</b>' + (p.is_test ? '<em class="ot-testtag">Test</em>' : '') + '</div>' +
      '<p class="ot-pl">' + esc(s.line) + '</p></div>' +
      '<span class="hq-dot-badge ' + BADGE[s.tone] + '">' + esc(s.label) + '</span></article>';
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
      '<section class="m-card ot-sc"><h3 class="m-card-title">Start Time</h3><p class="ot-hint">' + esc(ranges(times)) + '</p><div class="ot-months">' +
        MONTHS.map(function(m, i){ return '<label class="ot-mrow"><span>' + m + '</span><input class="field-input" type="time" data-ot-month="' + i + '" value="' + esc(times[i] || '') + '"' + (ro ? ' disabled' : '') + '></label>'; }).join('') + '</div></section>' +
      '<section class="m-card ot-sc"><h3 class="m-card-title">Where to Report</h3><div class="ot-months">' +
        DAYS.map(function(d, i){ return '<label class="ot-mrow"><span>' + d + '</span><select class="field-input" data-ot-dow="' + i + '"' + (ro ? ' disabled' : '') + '>' + REPORT.map(function(r){ return '<option value="' + r[0] + '"' + (rep[i] === r[0] ? ' selected' : '') + '>' + r[1] + '</option>'; }).join('') + '</select></label>'; }).join('') +
        '</div><p class="ot-hint">First-job check-ins arrive in the next update; until then those days are skipped.</p></section>' +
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
      (ro ? '' : '<div class="ot-save"><button type="button" class="m3-btn is-filled" data-ot-save' + (st.saving ? ' disabled' : '') + '>' + ic('check', 20) + '<span>' + (st.saving ? 'Saving…' : 'Save Settings') + '</span></button>' + (st.draft ? '<button type="button" class="m3-btn is-outlined" data-ot-reset>Discard Changes</button>' : '') + '</div>');
    return h;
  }

  // ---------- Test Mode (admins, this device) ----------
  var PRESETS = [['office', 'At the Office'], ['away', '500 m Away'], ['poor', 'Poor GPS'], ['custom', 'Custom']];
  function presetLoc(k, s){
    var lat = +s.office_lat, lng = +s.office_lng;
    if(k === 'office') return { lat: +(lat + 0.0002).toFixed(6), lng: lng, acc: 12, label: 'at the office' };
    if(k === 'away') return { lat: +(lat + 0.0045).toFixed(6), lng: lng, acc: 12, label: '500 m away' };
    if(k === 'poor') return { lat: lat, lng: lng, acc: 250, label: 'poor GPS (250 m)' };
    return null;
  }
  function testDefaults(){ return { on: false, date: nyToday(), time: '07:55', preset: 'office' }; }
  function testHtml(){
    var c = Object.assign(testDefaults(), OT().testCfg ? OT().testCfg() : {}), s = st.settings || {};
    if(c.preset !== 'custom'){ var p = presetLoc(c.preset, s); if(p){ c.lat = p.lat; c.lng = p.lng; c.acc = p.acc; } }
    return '<section class="m-card ot-sc ot-test' + (c.on ? ' is-on' : '') + '"><h3 class="m-card-title">Test Mode</h3>' +
      '<p class="ot-hint">Try the check-in with a fake date, time and place. Only on this device, only for you. Test check-ins are marked Test, hidden from the Today board unless Show Test Check-Ins is on, and never counted.</p>' +
      '<label class="ot-switch"><input type="checkbox" data-ot-t="on"' + (c.on ? ' checked' : '') + '><span class="ot-sw" aria-hidden="true"></span><span>Test Mode On</span></label>' +
      '<div class="row2 ot-mt"><div class="field-row"><label class="field-label" for="ot-t-date">Fake Date</label><input class="field-input" id="ot-t-date" type="date" data-ot-t="date" value="' + esc(c.date) + '"></div>' +
      '<div class="field-row"><label class="field-label" for="ot-t-time">Fake Time</label><input class="field-input" id="ot-t-time" type="time" data-ot-t="time" value="' + esc(c.time) + '"></div></div>' +
      '<div class="field-row"><span class="field-label">Fake Location</span><div class="m3-chips ot-chips">' + PRESETS.map(function(p){ return '<button type="button" class="m3-chip" aria-pressed="' + (c.preset === p[0]) + '" data-ot-preset="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div></div>' +
      (c.preset === 'custom' ? '<div class="row3">' +
        '<div class="field-row"><label class="field-label" for="ot-t-lat">Latitude</label><input class="field-input" id="ot-t-lat" type="number" step="any" data-ot-t="lat" value="' + esc(c.lat == null ? '' : c.lat) + '"></div>' +
        '<div class="field-row"><label class="field-label" for="ot-t-lng">Longitude</label><input class="field-input" id="ot-t-lng" type="number" step="any" data-ot-t="lng" value="' + esc(c.lng == null ? '' : c.lng) + '"></div>' +
        '<div class="field-row"><label class="field-label" for="ot-t-acc">GPS Accuracy in Meters</label><input class="field-input" id="ot-t-acc" type="number" data-ot-t="acc" value="' + esc(c.acc == null ? 15 : c.acc) + '"></div></div>'
        : '<p class="ot-hint">' + esc(c.lat + ', ' + c.lng + ', GPS within ' + c.acc + ' m') + '</p>') +
      '<div class="ot-btns ot-mt"><button type="button" class="m3-btn is-filled" data-ot-try>' + ic('sunrise', 20) + '<span>Try the Check-In</span></button>' +
      '<button type="button" class="m3-btn is-outlined is-danger" data-ot-clear>' + ic('trash', 20) + '<span>Clear My Test Check-Ins</span></button></div></section>';
  }
  function saveTest(patch){
    var c = Object.assign(testDefaults(), OT().testCfg ? OT().testCfg() : {}, patch || {}), s = st.settings || {};
    var p = presetLoc(c.preset, s);
    if(p){ c.lat = p.lat; c.lng = p.lng; c.acc = p.acc; c.label = p.label; }
    else c.label = 'custom location';
    if(OT().setTestCfg) OT().setTestCfg(c);
    return c;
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
    var t = e.target.closest('[data-ot-tab],[data-ot-day],[data-ot-retry],[data-ot-save],[data-ot-reset],[data-ot-preset],[data-ot-try],[data-ot-clear]'); if(!t) return;
    if(t.hasAttribute('data-ot-tab')){ if(st.tab === 'settings' && isAdmin()) st.draft = readForm(); st.tab = t.getAttribute('data-ot-tab'); paint(); return; }
    if(t.hasAttribute('data-ot-day')){
      var n = +t.getAttribute('data-ot-day'), today = (st.board && st.board.today) || nyToday();
      st.day = n === 0 ? today : addDays(st.day || today, n); st.board = null; load(); return;
    }
    if(t.hasAttribute('data-ot-retry')){ load(); return; }
    if(t.hasAttribute('data-ot-save')){ save(); return; }
    if(t.hasAttribute('data-ot-reset')){ st.draft = null; paint(); return; }
    if(t.hasAttribute('data-ot-preset')){ st.draft = readForm(); saveTest({ preset: t.getAttribute('data-ot-preset') }); paint(); return; }
    if(t.hasAttribute('data-ot-try')){ saveTest({ on: true }); snack('Test Mode is on'); if(window.foOpenMyDay) window.foOpenMyDay('start'); return; }
    if(t.hasAttribute('data-ot-clear')) clearTests();
  });
  document.addEventListener('change', function(e){
    var root = $('ontime-root'); if(!root || !root.contains(e.target)) return;
    var el = e.target;
    if(el.hasAttribute('data-ot-showtest')){ setShowTest(el.checked); load(); return; }
    if(el.hasAttribute('data-ot-t')){
      var k = el.getAttribute('data-ot-t'), patch = {};
      patch[k] = el.type === 'checkbox' ? el.checked : (k === 'lat' || k === 'lng' || k === 'acc') ? (el.value === '' ? null : +el.value) : el.value;
      st.draft = readForm(); saveTest(patch);
      if(k === 'on'){ paint(); snack(el.checked ? 'Test Mode is on for this device' : 'Test Mode is off'); }
      return;
    }
    if(isAdmin() && (el.hasAttribute('data-ot-f') || el.hasAttribute('data-ot-month') || el.hasAttribute('data-ot-dow'))){
      var had = !!st.draft; st.draft = readForm();
      if(el.hasAttribute('data-ot-month')){ var h = root.querySelector('.ot-sc .ot-hint'); if(h) h.textContent = ranges(st.draft.start_times); }
      if(!had){ var sv = root.querySelector('.ot-save'); if(sv && !sv.querySelector('[data-ot-reset]')) sv.insertAdjacentHTML('beforeend', '<button type="button" class="m3-btn is-outlined" data-ot-reset>Discard Changes</button>'); }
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
  function opened(){ st.board = null; st.err = ''; if(st.day && st.day !== nyToday()) st.day = null; paint(); load(); }
  function watch(){
    var scr = $('ontime'); if(!scr) return;
    var was = scr.classList.contains('active');
    if(was) opened();
    new MutationObserver(function(){ var on = scr.classList.contains('active'); if(on && !was) opened(); was = on; }).observe(scr, { attributes: true, attributeFilter: ['class'] });
  }
  window.addEventListener('hh:signed-in', function(){ st = { tab: 'today', day: null, board: null, settings: null, loading: false, err: '', saving: false, draft: null }; });
  var mq = window.matchMedia ? window.matchMedia('(max-width: 1023px)') : null;
  if(mq && mq.addEventListener) mq.addEventListener('change', function(){ if($('ontime') && $('ontime').classList.contains('active')) paint(); });
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  window.hqOnTimeBoard = { reload: load, state: function(){ return st; } };
})();
