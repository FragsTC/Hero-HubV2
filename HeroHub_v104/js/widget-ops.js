// Operations widgets, after the Flutter UI templates (fitness "diet" ring card, meal cards, body-measurement card,
// water bottle) in Hero HQ's colours:
//   Manager overview  working / out today (with faces), a ring for trucks ready, and three small bars underneath
//                     (inspections done today, tools back in, time off waiting). Replaces the five tiles.
//   Trucks today      a tall colour card per truck: who has it, its status (ready, on the road, needs review, out of
//                     service, not inspected yet) and its engine hours. Scrolls sideways on a phone.
//   Pressure washer hours  the latest engine-hour reading per truck (pills to switch), who read it and when, the change
//                     since the reading before, a countdown to the next service (admins set "service every N hours"
//                     and mark a truck serviced), and hours this week / per day / days used this month.
//   Upsells this month  approved upsells filling like water toward the monthly goal (admins set it; techs see their
//                     own upsells against the per-person goal).
// Also: when the dashboard first opens (once per session), the widgets rise in one after another and the big numbers
// count up; never with reduced motion. Data: hub_truck_inspections, hub_pw_logs, hub_upsells, hub_content
// ('ops.settings': { upsellGoal, upsellGoalPerTech, serviceEvery, lastService: { truck: hours } }), the time off
// already loaded (timeoff.js) and the tools inventory (app.js). Styles: css/widget-ops.css.
(function(){
  'use strict';
  var SETTINGS_KEY = 'ops.settings';
  function $(s, r){ return (r || document).querySelector(s); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function me(){ return window.authUser || {}; }
  function role(){ return String(me().role || '').toLowerCase(); }
  function isMgr(){ return role() === 'admin' || role() === 'manager'; }
  function isAdmin(){ return role() === 'admin'; }
  function norm(s){ return String(s || '').trim().toLowerCase(); }
  function tag(t){ return String(t || '').trim().toUpperCase(); }
  function first(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }
  function initials(n){ var p = String(n || '').trim().split(/\s+/); return ((p[0] || '').charAt(0) + (p[1] || '').charAt(0)).toUpperCase() || '?'; }
  function money(n){ return '$' + Math.round(Number(n) || 0).toLocaleString('en-US'); }
  function h1(n){ return (Math.round(Number(n) * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function todayKey(){ var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function put(el, html){ if(el && el.__h !== html){ el.innerHTML = html; el.__h = html; return true; } return false; }
  var TRUCK_SVG = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17" r="2" fill="#fff"/><circle cx="17" cy="17" r="2" fill="#fff"/></svg>';

  // ---------- data ----------
  var cache = {}, stamp = {};
  async function data(key, fn, ttl){
    if(cache[key] && Date.now() - (stamp[key] || 0) < (ttl || 60000)) return cache[key];
    try{ cache[key] = await fn(); stamp[key] = Date.now(); }catch(e){ if(!cache[key]) cache[key] = null; }
    return cache[key];
  }
  function inspections(){ return data('insp', async function(){ return Object.values(await HubDB.getMap('hub_truck_inspections')).filter(Boolean); }); }
  function pwLogs(){ return data('pw', async function(){ return Object.values(await HubDB.getMap('hub_pw_logs')).filter(Boolean).sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); }); }); }
  function settings(){ return data('set', async function(){ var r = await HubDB.client.from('hub_content').select('data').eq('id', SETTINGS_KEY).maybeSingle(); return (r && r.data && r.data.data) || {}; }); }
  async function saveSettings(patch){
    var cur = Object.assign({}, (await settings()) || {}, patch);
    await HubDB.put('hub_content', SETTINGS_KEY, cur);
    cache.set = cur; stamp.set = Date.now();
    return cur;
  }

  // Every truck we know of, with what's happening to it today.
  function truckNames(insp, pw){
    var seen = {}, out = [];
    function add(t){ t = String(t || '').trim(); var k = tag(t); if(!t || seen[k]) return; seen[k] = 1; out.push(t); }
    (window.TRUCK_DEFAULTS || ['Truck 1', 'Truck 2', 'Truck 3', 'Truck 4', 'Truck 5']).forEach(add);
    (insp || []).forEach(function(x){ add(x.truck); }); (pw || []).forEach(function(x){ add(x.truck); });
    return out.sort(function(a, b){ return a.localeCompare(b, undefined, { numeric: true }); });
  }
  function reading(p){ var v = p.type === 'End' ? p.end : p.start; v = Number(v); return isFinite(v) && v > 0 ? v : null; }
  function truckDay(t, insp, pw){
    var k = tag(t), d = todayKey();
    var mineI = insp.filter(function(x){ return tag(x.truck) === k; }).sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); });
    var oos = (typeof truckOutOfService === 'function' ? truckOutOfService(insp) : []).filter(function(x){ return tag(x.truck) === k; })[0] || null;
    var todayI = mineI.filter(function(x){ return x.date === d; })[0] || null;
    var mineP = pw.filter(function(p){ return tag(p.truck) === k; });
    var starts = mineP.filter(function(p){ return p.type === 'Start' && p.date === d; });
    var lastStart = starts[starts.length - 1] || null;
    var ended = lastStart && mineP.some(function(p){ return p.type === 'End' && p.date === d && (p.ts || 0) > (lastStart.ts || 0); });
    var crew = []; starts.forEach(function(p){ if(p.employee && crew.indexOf(p.employee) < 0) crew.push(p.employee); });
    var last = null; for(var i = mineP.length - 1; i >= 0; i--){ var v = reading(mineP[i]); if(v != null){ last = { v: v, p: mineP[i] }; break; } }
    var state = oos ? 'oos' : todayI && todayI.status === 'Needs Review' ? 'review' : lastStart && !ended ? 'road' : todayI ? 'ready' : ended ? 'done' : 'idle';
    return { name: t, oos: oos, today: todayI, crew: crew, state: state, last: last, readings: mineP };
  }
  var STATE = { oos: ['Out of service', 'g-pink'], review: ['Needs review', 'g-amber'], road: ['On the road', 'g-teal'], ready: ['Ready', 'g-blue'], done: ['Back for the day', 'g-blue'], idle: ['Not inspected yet', 'g-slate'] };

  // ---------- 1. Manager overview: the ring card ----------
  async function manager(){
    var card = document.getElementById('hh-manager-overview'); if(!card || !isMgr()) return;
    var insp = await inspections() || [], pw = await pwLogs() || [];
    // Who's working and who's out: the shared count from the time-off screens (timeoff.js), so every card agrees.
    var tt = typeof window.hhTeamTodayDetail === 'function' ? window.hhTeamTodayDetail() : { ready: false, total: 0, working: [], out: [], pending: 0 };
    var working = tt.working || [], offReq = tt.out || [], sick = offReq.filter(function(r){ return r.sick; }).length;
    var trucks = truckNames(insp, pw).map(function(t){ return truckDay(t, insp, pw); });
    var ready = trucks.filter(function(t){ return t.state !== 'oos' && t.state !== 'review'; }).length;
    var inspectedToday = trucks.filter(function(t){ return t.today; }).length;
    var inUseToday = trucks.filter(function(t){ return t.crew.length || t.today; }).length || trucks.length;
    var inv = typeof assetBuildInventory === 'function' ? assetBuildInventory() : {};
    var tools = Object.keys(inv).map(function(k){ return inv[k]; }).filter(function(i){ return i && i.status !== 'Retired' && !/consumable/i.test(i.tag || ''); });
    var toolsIn = tools.filter(function(i){ return i.status !== 'Checked Out' && i.status !== 'Needs Repair'; }).length;
    var pending = tt.pending || 0;
    var C = 2 * Math.PI * 62, frac = trucks.length ? ready / trucks.length : 0, ang = frac * 2 * Math.PI;
    var kx = 75 + 62 * Math.sin(ang), ky = 75 - 62 * Math.cos(ang);
    var host = card.querySelector(':scope > .wo-mgr');
    if(!host){ host = document.createElement('div'); host.className = 'wo-mgr'; var grid = card.querySelector('.hh-mo-grid'); if(grid) grid.insertAdjacentElement('beforebegin', host); else card.appendChild(host); card.classList.add('has-wo-mgr'); }
    var faces = working.slice(0, 4).map(function(n, i){ return '<span class="wo-av a' + (i % 4) + '" title="' + esc(n) + '">' + esc(initials(n)) + '</span>'; }).join('') + (working.length > 4 ? '<span class="wo-av is-more">+' + (working.length - 4) + '</span>' : '');
    put(host, '<div class="wo-mgr-top"><div class="wo-stats">'
      + '<div class="wo-stat is-blue"><small>Working today</small><div><b class="wo-count" data-n="' + working.length + '">' + working.length + '</b><span>of ' + tt.total + '</span></div>' + (faces ? '<div class="wo-avs">' + faces + '</div>' : '') + '</div>'
      + '<div class="wo-stat is-pink"><small>Out today</small><div><b class="wo-count" data-n="' + offReq.length + '">' + offReq.length + '</b><span>' + (offReq.length ? (offReq.length - sick) + ' time off · ' + sick + ' sick' : 'everyone’s in') + '</span></div></div>'
      + '</div><div class="wo-ring" role="img" aria-label="' + ready + ' of ' + trucks.length + ' trucks ready">'
      + '<svg viewBox="0 0 150 150" aria-hidden="true"><defs><linearGradient id="wo-rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3B9BD6"/><stop offset="1" stop-color="#0058A3"/></linearGradient></defs>'
      + '<circle cx="75" cy="75" r="62" class="wo-ring-track"/>'
      + (frac > 0 ? '<circle cx="75" cy="75" r="62" class="wo-ring-arc" stroke="url(#wo-rg)" stroke-dasharray="' + (C * frac).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 75 75)"/><circle cx="' + kx.toFixed(1) + '" cy="' + ky.toFixed(1) + '" r="4.5" class="wo-ring-knob"/>' : '')
      + '</svg><div class="wo-ring-c"><b><span class="wo-count" data-n="' + ready + '">' + ready + '</span><small>/' + trucks.length + '</small></b><span>trucks ready</span></div></div></div>'
      + '<div class="wo-hr"></div><div class="wo-minis">'
      + mini('Inspections', inspectedToday, inUseToday, inspectedToday + ' of ' + inUseToday + ' done today', 'is-blue')
      + mini('Tools back', toolsIn, tools.length, toolsIn + ' of ' + tools.length + ' in', 'is-teal')
      + '<div class="wo-mini"><small>Time off to review</small><div class="wo-dots" aria-hidden="true">' + (pending ? new Array(Math.min(pending, 8) + 1).join('<i></i>') : '<i class="is-none"></i>') + '</div><em>' + (pending ? pending + ' waiting' : 'Nothing waiting') + '</em></div>'
      + '</div>');
  }
  function mini(label, n, of, cap, cls){ var p = of ? Math.min(100, n / of * 100) : 0; return '<div class="wo-mini ' + cls + '"><small>' + label + '</small><div class="wo-bar" role="img" aria-label="' + esc(cap) + '"><i style="width:' + p.toFixed(1) + '%"></i></div><em>' + esc(cap) + '</em></div>'; }

  // ---------- 2. Trucks today ----------
  async function trucksCard(){
    var card = document.getElementById('hq-trucks-card'); if(!card) return;
    var insp = await inspections() || [], pw = await pwLogs() || [];
    var list = truckNames(insp, pw).map(function(t){ return truckDay(t, insp, pw); });
    var order = { oos: 0, review: 1, road: 2, ready: 3, done: 4, idle: 5 };
    list.sort(function(a, b){ return order[a.state] - order[b.state] || a.name.localeCompare(b.name, undefined, { numeric: true }); });
    var out = list.filter(function(t){ return t.state === 'oos'; }).length, road = list.filter(function(t){ return t.state === 'road'; }).length;
    var sub = card.querySelector('.wo-sub'); if(sub) sub.textContent = road + ' on the road · ' + (list.length - out) + ' of ' + list.length + ' ready to drive' + (out ? ' · ' + out + ' out of service' : '');
    put(card.querySelector('.wo-trucks'), list.map(function(t){
      var s = STATE[t.state], failed = t.state === 'oos' ? (t.oos.groundingFailed || t.oos.failedItems || []) : t.state === 'review' ? (t.today.failedItems || []) : [];
      var why = t.state === 'oos' || t.state === 'review' ? (failed.length ? 'Not passed: ' + failed.join(', ') : 'See the inspection notes') : '';
      return '<button type="button" class="wo-tcard ' + s[1] + '" data-truck="' + esc(t.name) + '" aria-label="' + esc(t.name + ': ' + s[0]) + '">'
        + '<span class="wo-pop">' + TRUCK_SVG + '</span><h4>' + esc(t.name) + '</h4>'
        + '<p>' + esc(t.crew.length ? t.crew.map(first).join(', ') : t.state === 'idle' ? 'Nobody yet today' : 'No crew logged') + (why ? '<br>' + esc(why) : '') + '</p>'
        + '<span class="wo-pill"><i></i>' + s[0] + '</span>'
        + '<span class="wo-big">' + (t.last ? '<span class="wo-count" data-n="' + t.last.v + '" data-dec="1">' + h1(t.last.v) + '</span><small>hrs</small>' : '<small class="is-none">No hours logged</small>') + '</span></button>';
    }).join('') + '<button type="button" class="wo-add" data-wo="inspect" aria-label="Start a truck inspection" title="Start a truck inspection">' + ic('plus', 26) + '</button>');
  }

  // ---------- 3a. Pressure washer hours ----------
  var pwPick = null;
  async function pwCard(){
    var card = document.getElementById('hq-pw-card'); if(!card) return;
    var insp = await inspections() || [], pw = await pwLogs() || [], st = await settings() || {};
    var list = truckNames(insp, pw).map(function(t){ return truckDay(t, insp, pw); }).filter(function(t){ return t.last; });
    var body = card.querySelector('.wo-pw');
    if(!list.length){ put(body, '<p class="wo-empty">No engine hours logged yet. They come in from Start my day and PW Hours.</p>'); return; }
    list.sort(function(a, b){ return (b.last.p.ts || 0) - (a.last.p.ts || 0); });
    if(!pwPick || !list.some(function(t){ return t.name === pwPick; })) pwPick = list[0].name;
    var t = list.filter(function(x){ return x.name === pwPick; })[0];
    var rs = t.readings.map(function(p){ return { v: reading(p), p: p }; }).filter(function(x){ return x.v != null; });
    var prev = null; for(var i = rs.length - 2; i >= 0; i--){ if(rs[i].p.date !== t.last.p.date){ prev = rs[i]; break; } }
    var delta = prev ? t.last.v - prev.v : null;
    // hours used: the rise between readings, this week and over the last 30 days
    var now = new Date(), wk = new Date(now); wk.setHours(0, 0, 0, 0); wk.setDate(wk.getDate() - ((wk.getDay() + 6) % 7));
    var used = function(fromTs){ var tot = 0; for(var j = 1; j < rs.length; j++){ if((rs[j].p.ts || 0) >= fromTs){ var d = rs[j].v - rs[j - 1].v; if(d > 0 && d < 24) tot += d; } } return tot; };
    var week = used(wk.getTime()), month30 = used(Date.now() - 30 * 864e5);
    var days = {}; rs.forEach(function(x){ if((x.p.ts || 0) >= Date.now() - 30 * 864e5) days[x.p.date] = 1; });
    var nDays = Object.keys(days).length, perDay = nDays ? month30 / nDays : 0;
    var every = Number(st.serviceEvery) || 0, lastSvc = st.lastService && st.lastService[tag(t.name)] != null ? Number(st.lastService[tag(t.name)]) : null;
    var svc = '';
    if(every > 0){
      var base = lastSvc != null ? lastSvc : Math.floor(t.last.v / every) * every, next = base + every, left = next - t.last.v, p = Math.max(0, Math.min(100, (t.last.v - base) / every * 100));
      svc = '<div class="wo-svc' + (left <= 0 ? ' is-over' : left <= every * .1 ? ' is-soon' : '') + '"><div class="wo-svc-bar" role="img" aria-label="' + esc(left > 0 ? h1(left) + ' hours to the next service' : 'Service is due') + '"><i style="width:' + p.toFixed(1) + '%"></i></div>'
        + '<div class="wo-svc-cap"><b>' + (left > 0 ? h1(left) + ' h to the next service' : 'Service due now' + (left < 0 ? ' (' + h1(-left) + ' h over)' : '')) + '</b><span>at ' + h1(next) + ' h</span></div>'
        + (isAdmin() ? '<button type="button" class="wo-link" data-wo="serviced">Mark ' + esc(t.name) + ' serviced at ' + h1(t.last.v) + ' h</button>' : '') + '</div>';
    } else if(isAdmin()) svc = '<button type="button" class="wo-link wo-svc-set" data-wo="service-every">Set a service interval to count down to the next service</button>';
    var when = t.last.p.ts ? new Date(t.last.p.ts) : null;
    var whenTxt = when ? (t.last.p.date === todayKey() ? 'Today ' : when.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ' ') + when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : t.last.p.date || '';
    var sub = card.querySelector('.wo-sub'); if(sub) sub.textContent = list.length + ' truck' + (list.length === 1 ? '' : 's') + ' logging engine hours';
    put(body, (list.length > 1 ? '<div class="wo-pills" role="tablist" aria-label="Truck">' + list.map(function(x){ return '<button type="button" role="tab" aria-selected="' + (x.name === pwPick) + '" data-pw="' + esc(x.name) + '">' + esc(x.name) + '</button>'; }).join('') + '</div>' : '')
      + '<div class="wo-pw-top"><div><small>' + esc(t.name) + ' · engine hours</small><div class="wo-pw-val"><span class="wo-count" data-n="' + t.last.v + '" data-dec="1">' + h1(t.last.v) + '</span><span>h</span></div></div>'
      + '<div class="wo-pw-meta"><b>' + esc(whenTxt) + '</b>' + (t.last.p.employee ? 'read by ' + esc(first(t.last.p.employee)) : '') + (delta != null && delta >= 0 ? '<em>+' + h1(delta) + ' h since ' + esc(new Date(prev.p.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long' })) + '</em>' : '') + '</div></div>'
      + svc + '<div class="wo-hr"></div>'
      + '<div class="wo-cells"><div><b>' + h1(week) + ' h</b><span>this week</span></div><div><b>' + (perDay ? '≈ ' + h1(perDay) + ' h' : '—') + '</b><span>per day used</span></div><div><b>' + nDays + '</b><span>days used (30 d)</span></div></div>');
  }

  // ---------- 3b. Upsells this month: a wave toward the goal ----------
  var waveSvg = function(color, y){ return '<svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ' + y + ' Q 25 ' + (y - 10) + ' 50 ' + y + ' T 100 ' + y + ' T 150 ' + y + ' T 200 ' + y + ' T 250 ' + y + ' T 300 ' + y + ' T 350 ' + y + ' T 400 ' + y + ' V100 H0Z" fill="' + color + '"/></svg>'; };
  async function goalCard(){
    var card = document.getElementById('hq-goal-card'); if(!card) return;
    var st = await settings() || {};
    var rows = await data('ups', async function(){ var r = await HubDB.client.from('hub_upsells').select('data, created_by, created_at').order('created_at', { ascending: false }).limit(1000); if(r.error) throw r.error; return (r.data || []).map(function(x){ return Object.assign({}, x.data || {}, { by: x.created_by, at: Date.parse(x.created_at) }); }); });
    rows = rows || [];
    var m0 = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime(), mine = !isMgr();
    var scope = rows.filter(function(x){ return x.at >= m0 && (!mine || x.by === me().uid || x.staff_id === me().uid); });
    var appr = scope.filter(function(x){ return x.status === 'approved'; }).reduce(function(t, x){ return t + (Number(x.amount) || 0); }, 0);
    var wait = scope.filter(function(x){ return (x.status || 'submitted') === 'submitted'; }).reduce(function(t, x){ return t + (Number(x.amount) || 0); }, 0);
    var comm = scope.filter(function(x){ return x.status === 'approved'; }).reduce(function(t, x){ return t + (Number(x.amount) || 0) * (x.rate != null ? Number(x.rate) : .1); }, 0);
    var goal = Number(mine ? st.upsellGoalPerTech : st.upsellGoal) || 0;
    var pct = goal ? Math.round(appr / goal * 100) : null, fill = goal ? Math.max(4, Math.min(100, appr / goal * 100)) : (appr ? 50 : 4);
    var sub = card.querySelector('.wo-sub'); if(sub) sub.textContent = (mine ? 'Your upsells · ' : 'Team upsells · ') + new Date().toLocaleDateString('en-US', { month: 'long' });
    put(card.querySelector('.wo-goal'), '<div class="wo-bottle" role="img" aria-label="' + esc(money(appr) + ' approved' + (goal ? ', ' + pct + '% of the ' + money(goal) + ' goal' : '')) + '">'
      + '<div class="wo-wave w1" style="height:' + (fill + 2).toFixed(1) + '%">' + waveSvg('#3B9BD6', 10) + '</div><div class="wo-wave w2" style="height:' + fill.toFixed(1) + '%">' + waveSvg('#0074BA', 12) + '</div>'
      + '<div class="wo-pc' + (fill < 42 ? ' is-low' : '') + '">' + (pct != null ? '<span class="wo-count" data-n="' + pct + '">' + pct + '</span><small>%</small>' : '<small>No goal set</small>') + '</div></div>'
      + '<div class="wo-goal-txt"><small>Approved so far</small><b><span class="wo-count" data-n="' + Math.round(appr) + '" data-money="1">' + money(appr) + '</span></b><ul>'
      + '<li><i class="k1"></i>' + (mine ? 'Your goal' : 'Goal') + '<b>' + (goal ? money(goal) : '—') + '</b></li>'
      + '<li><i class="k2"></i>' + (mine ? 'You earn' : 'Commission') + '<b>' + money(comm) + '</b></li>'
      + '<li><i class="k3"></i>Waiting<b>' + money(wait) + '</b></li></ul>'
      + (isAdmin() ? '<button type="button" class="wo-link" data-wo="goal">' + (st.upsellGoal ? 'Change the goals' : 'Set a monthly goal') + '</button>' : '') + '</div>');
  }

  // ---------- clicks ----------
  document.addEventListener('click', async function(e){
    var b = e.target.closest && e.target.closest('[data-pw], [data-wo], .wo-tcard'); if(!b) return;
    if(b.hasAttribute('data-pw')){ pwPick = b.getAttribute('data-pw'); pwCard(); return; }
    var w = b.getAttribute('data-wo');
    if(b.classList.contains('wo-tcard') || w === 'inspect'){ if(window.goTo) window.goTo('truckinspect'); return; }
    try{
      if(w === 'goal'){
        var st = await settings() || {};
        var g = prompt('Monthly upsell goal for the team, in dollars', st.upsellGoal || ''); if(g == null) return;
        var gp = prompt('Monthly goal for each tech (shown to techs on their own dashboard), in dollars', st.upsellGoalPerTech || ''); if(gp == null) return;
        await saveSettings({ upsellGoal: Math.max(0, Number(String(g).replace(/[^0-9.]/g, '')) || 0), upsellGoalPerTech: Math.max(0, Number(String(gp).replace(/[^0-9.]/g, '')) || 0) });
        goalCard();
      }
      if(w === 'service-every'){
        var ev = prompt('Service the pressure washers every how many engine hours? (for example 100)', ''); if(ev == null) return;
        await saveSettings({ serviceEvery: Math.max(0, Number(ev) || 0) }); pwCard();
      }
      if(w === 'serviced'){
        var s2 = await settings() || {}, pw = await pwLogs() || [], insp = await inspections() || [];
        var t = truckDay(pwPick, insp, pw); if(!t.last) return;
        if(!confirm('Mark ' + pwPick + ' serviced at ' + h1(t.last.v) + ' hours? The countdown starts again from there.')) return;
        var ls = Object.assign({}, s2.lastService || {}); ls[tag(pwPick)] = t.last.v;
        await saveSettings({ lastService: ls }); pwCard();
        if(window.pwShowToast) pwShowToast(pwPick + ' marked serviced', 'green');
      }
    }catch(err){ if(window.pwShowToast) pwShowToast('Couldn’t save: ' + (err && err.message || err), 'red'); }
  });

  // ---------- once per session: rise in and count up ----------
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function countUp(root){
    root.querySelectorAll('.wo-count[data-n]:not(.is-counted), .wv-fig b:not(.is-counted)').forEach(function(el){
      el.classList.add('is-counted');
      var txt = el.textContent, target = el.hasAttribute('data-n') ? Number(el.getAttribute('data-n')) : Number(txt.replace(/[^0-9.]/g, ''));
      if(!isFinite(target) || target <= 0) return;
      var dec = el.hasAttribute('data-dec') ? 1 : 0, isMoney = el.hasAttribute('data-money') || /^\$/.test(txt), t0 = performance.now(), D = 700;
      var fmt = function(v){ if(el.hasAttribute('data-n')) return isMoney ? money(v) : dec ? h1(v) : String(Math.round(v)); return txt.replace(/[0-9][0-9,.]*/, (dec ? h1(v) : Math.round(v).toLocaleString('en-US'))); };
      (function step(now){ var k = Math.min(1, (now - t0) / D), e2 = 1 - Math.pow(1 - k, 3); el.textContent = fmt(target * e2); if(k < 1) requestAnimationFrame(step); else el.textContent = txt; })(t0);
    });
  }
  function entrance(){
    var dash = document.getElementById('hq-dash'); if(!dash || reduce) return;
    try{ if(sessionStorage.getItem('hq-dash-rose')) return; sessionStorage.setItem('hq-dash-rose', '1'); }catch(e){}
    var ws = Array.prototype.filter.call(dash.querySelectorAll('.hq-w'), function(w){ return w.offsetParent !== null; });
    ws.forEach(function(w, i){ w.style.setProperty('--rise-delay', Math.min(i, 10) * 60 + 'ms'); w.classList.add('wo-rise'); });
    setTimeout(function(){ countUp(dash); }, 120);
    setTimeout(function(){ ws.forEach(function(w){ w.classList.remove('wo-rise'); w.style.removeProperty('--rise-delay'); }); }, 1600);
  }

  // ---------- run ----------
  var busy = false, rose = false;
  async function run(){
    if(busy || !window.HubDB || !me().uid || !document.getElementById('hq-dash')) return;
    busy = true;
    try{ await Promise.all([manager(), trucksCard(), pwCard(), goalCard()].map(function(p){ return p.catch(function(e){ console.warn('Hero HQ: ops widget', e); }); })); }
    finally{ busy = false; }
    if(!rose){ rose = true; entrance(); }
  }
  window.hqOpsWidgets = { refresh: function(){ cache = {}; run(); } };
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(run, 1500); setTimeout(run, 4500); };
  if(window.authUser) setTimeout(run, 1500);
  setInterval(function(){ if(document.visibilityState === 'visible') run(); }, 60000);
  if(window.HubDB && HubDB.subscribe){ var t0 = 0, again = function(){ cache.insp = cache.pw = cache.ups = null; clearTimeout(t0); t0 = setTimeout(run, 500); };
    ['hub_truck_inspections', 'hub_pw_logs', 'hub_upsells'].forEach(function(t){ try{ HubDB.subscribe(t, again); }catch(e){} }); }
})();
