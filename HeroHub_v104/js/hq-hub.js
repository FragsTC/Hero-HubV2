// Hero HQ hub: the manager dashboard on laptops and desktops (1024 px and wider; css/hq-hub.css). PREVIEW.
// Managers and admins get one screen that answers "how is the week going and what needs me":
//  - a navy band: this week's money (ServiceMinder jobs, Durham and Cary) against the week goal, a line of money
//    done and booked against the goal pace, and four numbers (open to book, jobs today, crew, Durham and Cary);
//  - Needs you: one tile per thing waiting on a manager, most urgent first, each with its button;
//  - Trucks right now: what each truck is doing from today's jobs;
//  - Last 8 weeks: weekly money against the goal (a line, never bars);
//  - Pipeline: quotes this week, upsells this month against goal, average job, jobs done this week;
//  - Team today and the latest shout out.
// Everything comes from what the app already loads (hub_sm_jobs, the dashboard cards' counts, js/today.js,
// hqRecentQuotes, hub_upsell_goal, hub_recognition); nothing new is stored. The old widget cards stay in the page
// (hidden, so their counts keep loading); the Company calendar card still shows below the hub.
// Turn it off for this device with ?hub=0 (on again with ?hub=1).
(function(){
  'use strict';
  var DESK = '(min-width: 1024px)', TZ = 'America/New_York';
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 18) : ''; }
  function me(){ return window.authUser || {}; }
  function db(){ return window.HubDB && window.HubDB.client; }
  function isMgr(){ var r = String(me().role || '').toLowerCase(); return r === 'manager' || r === 'admin'; }
  function ymd(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ try{ return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }catch(e){ return ymd(new Date()); } }
  function dayOf(k){ var p = String(k).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(k, n){ var d = dayOf(k); d.setDate(d.getDate() + n); return ymd(d); }
  function monday(k){ var d = dayOf(k), w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return ymd(d); }
  function money(n){ return '$' + Math.round(Number(n || 0)).toLocaleString('en-US'); }
  function kmoney(n){ n = Number(n || 0); return n >= 10000 ? '$' + (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : money(n); }
  function plural(n, a, b){ return n + ' ' + (n === 1 ? a : (b || a + 's')); }
  function num(el){ if(!el) return null; var n = parseInt(String(el.textContent || '').replace(/[^\d-]/g, ''), 10); return isNaN(n) ? null : n; }
  function first(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }
  function clock(iso){ var d = new Date(iso); var h = d.getHours(), m = d.getMinutes(); return ((h + 11) % 12 + 1) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' AM' : ' PM'); }
  function go(screen, then){
    if(typeof window.hubSwitchTab === 'function') try{ window.hubSwitchTab('operations'); }catch(e){}
    setTimeout(function(){ if(typeof window.goTo === 'function') window.goTo(screen); if(then) setTimeout(then, 250); }, 120);
  }
  async function safe(p){ try{ return await p; }catch(e){ return null; } }
  function rows(r){ return r && !r.error && Array.isArray(r.data) ? r.data : Array.isArray(r) ? r : []; }

  // On unless turned off on this device.
  (function(){ var m = /[?&]hub=(0|1)/.exec(location.search); if(m) try{ localStorage.setItem('hq-hub', m[1]); }catch(e){} })();
  function readMkt(){ try{ var v = localStorage.getItem('hq-hub-mkt'); return v === 'durham' || v === 'cary' ? v : 'all'; }catch(e){ return 'all'; } }
  function inMkt(j){ return S.mkt === 'all' || (S.mkt === 'cary' ? j.acct === 'cary' : j.acct !== 'cary'); }
  function goal(){ return S.mkt === 'all' ? S.goal : 0; }
  function wanted(){ try{ return localStorage.getItem('hq-hub') !== '0'; }catch(e){ return true; } }
  function desk(){ return !!(window.matchMedia && matchMedia(DESK).matches); }
  function on(){ return wanted() && isMgr() && desk(); }
  // Phones and tablets under 1024 px: the same numbers go in the phone Home (js/mob-dash.js), under its header.
  function phoneOn(){ return wanted() && isMgr() && !desk(); }
  function mobRender(){ if(phoneOn() && window.hqMobDash && window.hqMobDash.render) try{ window.hqMobDash.render(); }catch(e){} }

  var S = { all: null, jobs: null, weeks: null, goal: 27000, mkt: readMkt(), sort: { k: 'day', dir: 1 }, more: false, quotes: null, ups: null, shout: null, loadedAt: 0, jobsErr: false };

  // ---------- data ----------
  async function weekGoal(){
    // app_settings widget_goals {"YYYY-MM": month amount} is set for the phone widgets: month / workdays x 5.
    var t = today(), mk = t.slice(0, 7);
    var r = await safe(db().from('app_settings').select('value').eq('key', 'widget_goals').maybeSingle());
    var v = r && r.data && r.data.value; if(typeof v === 'string') try{ v = JSON.parse(v); }catch(e){ v = null; }
    var amt = v && Number(v[mk]); if(!amt) return 27000;
    var d = dayOf(mk + '-01'), wd = 0; while(ymd(d).slice(0, 7) === mk){ var w = d.getDay(); if(w && w < 6) wd++; d.setDate(d.getDate() + 1); }
    if(mk.slice(5) === '12') wd -= 2;   // closed Dec 24 and 25
    return Math.round(amt / Math.max(1, wd) * 5 / 100) * 100;
  }
  async function loadJobs(){
    var c = db(); if(!c) return;
    var demo = !!(window.HQDemo && window.HQDemo.active);
    if(!demo){ var m = await safe(c.rpc('hub_sm_me')); var me1 = m && m.data; if(Array.isArray(me1)) me1 = me1[0]; if(!me1 || me1.can !== true){ S.jobs = []; S.jobsErr = 'no-access'; return; } }
    var t = today(), mon = monday(t), from = addDays(mon, -49), to = addDays(mon, 4);
    var r = await safe(c.rpc('hub_sm_jobs', { p_from: from, p_to: to, p_as: null }));
    if(!r || r.error){ S.jobsErr = 'failed'; S.jobs = S.jobs || []; return; }
    S.jobsErr = false;
    var all = rows(r).filter(function(j){ return j && j.status !== 4; });
    all.forEach(function(j){ j.day = String(j.start || '').slice(0, 10); j.amt = Number(j.total || 0); });
    S.all = all; filterJobs();
  }
  // The market switch (All, Durham, Cary) filters every money figure; the week goal is for both together.
  function filterJobs(){
    if(!S.all) return;
    var t = today(), mon = monday(t), all = S.all.filter(inMkt);
    S.jobs = all.filter(function(j){ return j.day >= mon; });
    S.weeks = [];
    for(var i = 7; i >= 0; i--){
      var a = addDays(mon, -7 * i), b = addDays(a, 6);
      S.weeks.push({ mon: a, sum: all.filter(function(j){ return j.day >= a && j.day <= b; }).reduce(function(s, j){ return s + j.amt; }, 0) });
    }
  }
  async function loadSide(){
    var c = db(); if(!c) return;
    var t = today(), res = await Promise.all([
      weekGoal(),
      safe(window.hqRecentQuotes ? window.hqRecentQuotes() : null),
      safe(c.rpc('hub_upsell_goal', { p_month: t.slice(0, 7) })),
      safe(c.from('hub_recognition').select('*').order('created_at', { ascending: false }).limit(1))
    ]);
    S.goal = res[0] || 27000;
    S.quotes = Array.isArray(res[1]) ? res[1] : (S.quotes || []);
    var g = res[2] && !res[2].error ? res[2].data : null; S.ups = Array.isArray(g) ? g[0] : g;
    var sh = rows(res[3])[0]; S.shout = sh ? Object.assign({}, sh.data || {}, sh) : null;
  }
  async function load(){
    if(!on() && !phoneOn()) return;
    await Promise.all([loadJobs(), loadSide()]);
    S.loadedAt = Date.now();
    paint(); mobRender();
  }

  // ---------- pieces ----------
  function week(){
    var t = today(), mon = monday(t), days = [], jobs = S.jobs || [];
    for(var i = 0; i < 5; i++){
      var k = addDays(mon, i), js = jobs.filter(function(j){ return j.day === k; });
      var done = js.filter(function(j){ return j.status === 3; }).reduce(function(s, j){ return s + j.amt; }, 0);
      var all = js.reduce(function(s, j){ return s + j.amt; }, 0);
      days.push({ key: k, done: done, booked: all, jobs: js, isToday: k === t, past: k < t });
    }
    var done = days.reduce(function(s, d){ return s + d.done; }, 0), booked = days.reduce(function(s, d){ return s + d.booked; }, 0);
    var wk = (S.all || []).filter(function(j){ return j.day >= mon && j.day <= addDays(mon, 4); }), cary = wk.filter(function(j){ return j.acct === 'cary'; }).reduce(function(s, j){ return s + j.amt; }, 0), both = wk.reduce(function(s, j){ return s + j.amt; }, 0);
    var nDone = jobs.filter(function(j){ return j.status === 3; });
    var idx = days.findIndex(function(d){ return d.isToday; }); if(idx < 0) idx = t > addDays(mon, 4) ? 5 : 0;
    var paceNow = goal() * (idx + (idx < 5 ? 0.5 : 0)) / 5;
    return { days: days, done: done, booked: booked, cary: cary, durham: both - cary, both: both, nDone: nDone.length, avg: nDone.length ? nDone.reduce(function(s, j){ return s + j.amt; }, 0) / nDone.length : 0,
      ahead: done >= paceNow * 0.97, idx: idx };
  }
  // Money through the week as a line: solid for done, dotted for booked, dashed for the goal pace.
  function paceChart(w){
    var W = 560, H = 170, top = 14, base = 140, G = goal(), max = Math.max(G, w.booked, 1) * 1.05;
    function y(v){ return base - (v / max) * (base - top); }
    function x(i){ return 20 + i * (W - 40) / 5; }
    var cd = [0], cb = [0], sd = 0, sb = 0;
    w.days.forEach(function(d){ sd += d.done; sb += d.booked; cd.push(sd); cb.push(sb); });
    var last = Math.min(w.idx + 1, 5);
    var solid = cd.slice(0, last + 1).map(function(v, i){ return x(i) + ',' + y(v).toFixed(1); }).join(' ');
    var dotted = cb.slice(last).map(function(v, i){ return x(i + last) + ',' + y(v).toFixed(1); }).join(' ');
    var area = 'M' + x(0) + ' ' + base + ' L' + solid.split(' ').join(' L') + ' L' + x(last) + ' ' + base + ' Z';
    var labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(function(l, i){ var d = w.days[i], cx = (x(i) + x(i + 1)) / 2; return '<text x="' + cx + '" y="' + (H - 6) + '" text-anchor="middle" class="' + (d.isToday ? 'is-today' : '') + '">' + (d.isToday ? 'Today' : l) + '</text>'; }).join('');
    var gy = y(G);
    var hov = w.days.map(function(d, i){ return '<rect x="' + x(i) + '" y="0" width="' + (x(i + 1) - x(i)) + '" height="' + base + '" class="hov"><title>' + esc(dayOf(d.key).toLocaleDateString('en-US', { weekday: 'long' }) + ': ' + money(d.done) + ' done' + (d.booked > d.done ? ', ' + money(d.booked - d.done) + ' still booked' : '') + ', ' + plural(d.jobs.length, 'job')) + '</title></rect>'; }).join('');
    return '<svg class="hub-pace" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(money(w.done) + ' done and ' + money(w.booked) + ' booked' + (G ? ' against a goal of ' + money(G) : '')) + '">' +
      '<line x1="20" x2="' + (W - 20) + '" y1="' + base + '" y2="' + base + '" class="ax"></line>' +
      (G ? '<line x1="20" x2="' + (W - 20) + '" y1="' + gy + '" y2="' + gy + '" class="goal-l"></line><text x="' + (W - 20) + '" y="' + (gy - 6) + '" text-anchor="end" class="goal-t">Goal ' + esc(kmoney(G)) + '</text>' +
      '<line x1="' + x(0) + '" y1="' + base + '" x2="' + x(5) + '" y2="' + gy + '" class="pace"></line>' : '') +
      '<path d="' + area + '" class="area"></path><polyline points="' + solid + '" class="done"></polyline>' +
      (last < 5 ? '<polyline points="' + dotted + '" class="booked"></polyline>' : '') +
      '<circle cx="' + x(last) + '" cy="' + y(cd[last]).toFixed(1) + '" r="5.5" class="now"></circle>' + labels + hov + '</svg>';
  }
  // Weekly money for the last 8 weeks against the goal: a line with dots, this week hollow (still filling).
  function weeksChart(){
    var ws = S.weeks || []; if(!ws.length) return '';
    var W = 520, H = 170, top = 16, base = 136, G = goal(), max = Math.max(G, 1, Math.max.apply(null, ws.map(function(w){ return w.sum; }))) * 1.1;
    function y(v){ return base - (v / max) * (base - top); }
    function x(i){ return 24 + i * (W - 48) / (ws.length - 1); }
    var pts = ws.map(function(w, i){ return x(i) + ',' + y(w.sum).toFixed(1); });
    var area = 'M' + x(0) + ' ' + base + ' L' + pts.slice(0, -1).join(' L') + ' L' + x(ws.length - 2) + ' ' + base + ' Z', gy = y(G);
    return '<svg class="hub-weeks" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Money each week for the last 8 weeks">' +
      (G ? '<line x1="24" x2="' + (W - 24) + '" y1="' + gy + '" y2="' + gy + '" class="goal-l"></line><text x="' + (W - 24) + '" y="' + (gy - 7) + '" text-anchor="end" class="goal-t">Goal ' + esc(kmoney(G)) + '</text>' : '') +
      '<path d="' + area + '" class="area"></path><polyline points="' + pts.slice(0, -1).join(' ') + '" class="line"></polyline>' +
      '<polyline points="' + pts.slice(-2).join(' ') + '" class="line is-now"></polyline>' +
      ws.map(function(w, i){ var over = G && w.sum >= G, now = i === ws.length - 1; return '<circle cx="' + x(i) + '" cy="' + y(w.sum).toFixed(1) + '" r="' + (now ? 5 : 4.5) + '" class="pt' + (over ? ' is-over' : '') + (now ? ' is-now' : '') + '"><title>' + esc('Week of ' + dayOf(w.mon).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ': ' + money(w.sum)) + '</title></circle>'; }).join('') +
      ws.map(function(w, i){ if(i % 2 || i === ws.length - 2) { if(i !== ws.length - 1) return ''; } return '<text x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="' + (i === ws.length - 1 ? 'end' : 'middle') + '">' + (i === ws.length - 1 ? 'This week' : esc(dayOf(w.mon).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))) + '</text>'; }).join('') + '</svg>';
  }
  // One Activity-style ring: a faint track and a rounded arc; green once it passes 100%.
  function ring(pct, size, color, label){
    var r = size / 2 - 6, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct)), col = pct >= 1 ? 'var(--hub-green)' : color;
    return '<svg class="hub-ring" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" style="stroke:' + col + '" class="trk"></circle>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" style="stroke:' + col + '" stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')" class="arc"></circle>' +
      (label ? '<text x="50%" y="50%" dy=".35em" text-anchor="middle">' + esc(label) + '</text>' : '') + '</svg>';
  }

  // Needs you: what's waiting, from the counts the dashboard cards and js/today.js already load.
  function needs(){
    var out = [], td = window.hqTodayData || {}, T = window.hqDashDesk && window.hqDashDesk.tiles;
    function tv(id){ try{ return T && T[id] ? T[id][4]() : null; }catch(e){ return null; } }
    var oos = $('fo-oos-banner'), oosT = oos && !oos.hidden ? (oos.querySelector('strong') || {}).textContent : '';
    if(oosT) out.push({ k: 'oos', tone: 'bad', tag: 'Urgent', title: oosT.charAt(0).toUpperCase() + oosT.slice(1), sub: ((oos.querySelector('span:not(.fo-oos-ic)') || {}).textContent || '').trim(), btn: 'Review', primary: true, go: function(){ go('truckinspect', function(){ if(window.truckSetFilter) window.truckSetFilter('oos'); }); } });
    var late = tv('board_late'), urg = tv('board_urgent'), lateN = late ? parseInt(late.v, 10) || 0 : 0, urgN = urg ? parseInt(urg.v, 10) || 0 : 0;
    if(lateN || urgN) out.push({ k: 'board', tone: 'bad', tag: lateN ? 'Overdue' : 'Urgent', title: lateN ? plural(lateN, 'board item') + ' overdue' : plural(urgN, 'urgent board item'), sub: lateN && urgN ? plural(urgN, 'urgent item') + ' too' : 'From every board', btn: 'Open boards', go: function(){ go('boards'); } });
    var upq = num($('hq-upq-count')); if(upq) out.push({ k: 'ups', tone: 'warn', big: upq, title: 'Upsells to approve', sub: 'Your team logged them', btn: 'Review', primary: true, go: function(){ go('upsells'); } });
    var ck = tv('checks_out'); if(ck && ck.hot){ var cn = parseInt(String(ck.sub), 10) || 0; out.push({ k: 'checks', tone: 'warn', big: cn, amt: ck.v, title: 'Checks with techs', sub: 'Not received yet', btn: 'Collect', go: function(){ go('checks'); } }); }
    var pto = num($('ed-admin-pto')); if(pto) out.push({ k: 'pto', tone: 'info', big: pto, title: plural(pto, 'time off request') .replace(/^\d+ /, '').replace(/^./, function(c){ return c.toUpperCase(); }), sub: 'Waiting for a yes or no', btn: 'Review', go: function(){ go('timeoff', function(){ if(typeof window.showManagerEntry === 'function') window.showManagerEntry(); }); } });
    var tu = $('tu-home'), tuT = tu && !tu.hidden ? ((tu.querySelector('b') || {}).textContent || '') : '', tuN = parseInt(tuT, 10) || 0;
    if(tuN) out.push({ k: 'tu', tone: /overdue/.test(tuT) ? 'warn' : 'info', big: tuN, title: 'Touch-ups open', sub: (tuT.split(',')[1] || '').trim() || 'Waiting on a return visit', btn: 'Open', go: function(){ go('touchups'); } });
    var ws = td.weekSum, bad = ws ? (ws.failed || 0) + (ws.missed || 0) : 0, iss = (td.issues || []).length;
    if(bad || iss) out.push({ k: 'insp', tone: 'info', big: bad + iss, title: 'Truck inspections', sub: [iss ? plural(iss, 'open issue') : '', ws && ws.missed ? ws.missed + ' missed this week' : '', ws && ws.failed ? ws.failed + ' with issues' : ''].filter(Boolean).join(', '), btn: 'Review', go: function(){ go('truckinspect'); } });
    var rep = (td.repair || []).length; if(rep) out.push({ k: 'rep', tone: 'info', big: rep, title: rep === 1 ? 'Tool needs repair' : 'Tools need repair', sub: (td.repair || []).slice(0, 2).join(', '), btn: 'Open', go: function(){ go('assets'); } });
    return out;
  }
  function needsHtml(list){
    if(!list.length) return '<div class="hub-clear">' + ic('check-circle', 28) + '<div><b>You’re all clear</b><span>Nothing is waiting on you right now.</span></div></div>';
    return '<div class="hub-needs">' + list.map(function(n, i){
      return '<div class="hub-need is-' + n.tone + '">' +
        (n.tag ? '<span class="hub-tag"><i></i>' + esc(n.tag) + '</span>' : '<span class="hub-lb">' + esc(n.title) + '</span>') +
        (n.tag ? '<b class="hub-nt">' + esc(n.title) + '</b>' : '<span class="hub-nb"><b>' + n.big + '</b>' + (n.amt ? '<span>' + esc(n.amt) + '</span>' : '') + '</span>') +
        '<span class="hub-ns">' + esc(n.sub || '') + '</span>' +
        '<button type="button" class="hq-tbtn' + (n.primary ? ' is-primary' : '') + '" data-need="' + i + '">' + esc(n.btn) + '</button></div>';
    }).join('') + '</div>';
  }
  // Trucks right now: each truck's job on site, else its next one, else done for the day.
  function trucksHtml(w){
    var t = today(), tj = (w.days.filter(function(d){ return d.key === t; })[0] || { jobs: [] }).jobs, by = {};
    tj.forEach(function(j){ var tr = (j.agents || []).map(function(a){ return a.truck; }).filter(Boolean)[0] || 'No truck'; (by[tr] = by[tr] || []).push(j); });
    var names = Object.keys(by).sort(function(a, b){ return a.localeCompare(b, 'en', { numeric: true }); });
    if(S.jobsErr === 'no-access') return '<p class="hub-empty">Jobs show here once you’re on the ServiceMinder jobs list.</p>';
    if(!names.length) return '<p class="hub-empty">' + (S.jobs ? 'No jobs on the schedule today.' : 'Loading today’s jobs…') + '</p>';
    var LIM = 7;
    return '<ul class="hub-trucks">' + names.slice(0, LIM).map(function(n){
      var js = by[n].sort(function(a, b){ return String(a.start).localeCompare(String(b.start)); });
      var on = js.filter(function(j){ return j.status === 2; })[0], nx = js.filter(function(j){ return j.status === 1; })[0];
      var city = function(j){ return (j.cust && j.cust.city) || ''; };
      var st = on ? ['On site', 'on'] : nx ? ['Next ' + clock(nx.start), 'next'] : ['Done', 'done'];
      var what = on ? on.service + (city(on) ? ', ' + city(on) : '') : nx ? nx.service + (city(nx) ? ', ' + city(nx) : '') : plural(js.length, 'job') + ', ' + money(js.reduce(function(s, j){ return s + j.amt; }, 0));
      return '<li><b>' + esc(n) + '</b><span>' + esc(what) + '</span><em class="is-' + st[1] + '">' + esc(st[0]) + '</em></li>';
    }).join('') + '</ul>' + (names.length > LIM ? '<button type="button" class="hub-link" data-hub-go="jobs">' + (names.length - LIM) + ' more trucks</button>' : '');
  }
  function teamHtml(){
    var tm = (window.hqTodayData || {}).team; if(!tm || !tm.total) return '<p class="hub-empty">Loading the crew…</p>';
    var w = tm.working.length, idle = tm.idle.map(function(p){ return first(p.name); }), off = tm.off.map(function(p){ return first(p.name); });
    return '<div class="hub-team">' + ring(w / tm.total, 84, 'var(--m-primary)', w + '/' + tm.total) +
      '<div class="hub-team-rows"><div><span>Working</span><b>' + w + '</b></div>' +
      '<div><span>Not started</span><b class="' + (idle.length ? 'is-warn' : '') + '">' + (idle.length ? esc(idle.slice(0, 3).join(', ') + (idle.length > 3 ? ' +' + (idle.length - 3) : '')) : 'Nobody') + '</b></div>' +
      '<div><span>Off today</span><b>' + (off.length ? esc(off.join(', ')) : 'Nobody') + '</b></div></div></div>';
  }
  function pipeHtml(w){
    var t = today(), mon = monday(t), q = (S.quotes || []).filter(function(x){ var at = x.at || x.created_at || x.date; var d = typeof at === 'number' ? ymd(new Date(at)) : String(at || '').slice(0, 10); return d >= mon; });
    var qSum = q.reduce(function(s, x){ return s + Number(x.total || x.amount || x.price || 0); }, 0);
    var u = S.ups || {}, uDone = Number(u.sold || u.done || u.total || 0), uGoal = Number(u.goal || u.target || 0);
    function cell(lb, v, sub, extra){ return '<div class="hub-pc">' + (extra || '') + '<div><span class="hub-lb">' + esc(lb) + '</span><b>' + v + '</b><span class="hub-ns">' + sub + '</span></div></div>'; }
    return cell('Quotes this week', esc(money(qSum)), esc(plural(q.length, 'quote')) + ' built') +
      cell('Upsells this month', esc(money(uDone)), uGoal ? esc(Math.round(uDone / uGoal * 100) + '% of ' + money(uGoal)) : 'This month', uGoal ? ring(uDone / uGoal, 52, 'var(--hq-gold, #F5C542)') : '') +
      cell('Average job', esc(money(w.avg)), 'Jobs done this week') +
      cell('Jobs done', String(w.nDone), esc('of ' + plural((S.jobs || []).length, 'job') + ' this week'));
  }
  function shoutHtml(){
    var s = S.shout; if(!s) return '<p class="hub-empty">No shout outs yet this week.</p>';
    var to = s.to || s.to_name || s.employee || '', from = s.from || s.from_name || s.created_by_name || '', msg = s.reason || s.message || s.note || s.text || '';
    return '<p class="hub-quote">' + esc(msg) + '</p><span class="hub-ns">' + esc([to ? 'For ' + to : '', from ? 'from ' + from : ''].filter(Boolean).join(', ')) + '</span>';
  }

  // This week's jobs: a sortable table (click a heading), 12 rows until "Show all".
  var STN = { 1: 'Booked', 2: 'On site', 3: 'Done' };
  var COLS = [['day', 'Day'], ['cust', 'Customer'], ['service', 'Service'], ['truck', 'Truck'], ['mkt', 'Market'], ['status', 'Status'], ['amt', 'Amount']];
  function jv(j, k){
    if(k === 'day') return String(j.start || '');
    if(k === 'cust') return (j.cust && j.cust.name) || '';
    if(k === 'truck') return ((j.agents || []).map(function(a){ return a.truck; }).filter(Boolean)[0]) || '';
    if(k === 'mkt') return j.acct === 'cary' ? 'Cary' : 'Durham';
    if(k === 'amt') return j.amt; if(k === 'status') return j.status;
    return j[k] || '';
  }
  function jobsTable(){
    var k = S.sort.k, dir = S.sort.dir, list = (S.jobs || []).slice().sort(function(a, b){ var x = jv(a, k), y = jv(b, k); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })) * dir; });
    var show = S.more ? list : list.slice(0, 12);
    return '<div class="hub-tbl-wrap"><table class="hub-tbl"><thead><tr>' + COLS.map(function(c){ var on = c[0] === k; return '<th' + (c[0] === 'amt' ? ' class="num"' : '') + ' aria-sort="' + (on ? (dir > 0 ? 'ascending' : 'descending') : 'none') + '"><button type="button" data-sort="' + c[0] + '">' + c[1] + (on ? ic(dir > 0 ? 'chevron-down' : 'chevron-down', 14).replace('<svg', '<svg class="' + (dir > 0 ? 'up' : '') + '"') : '') + '</button></th>'; }).join('') + '</tr></thead><tbody>' +
      show.map(function(j){ return '<tr><td>' + esc(dayOf(j.day).toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + clock(j.start)) + '</td><td>' + esc(jv(j, 'cust')) + '</td><td>' + esc(j.service || '') + '</td><td>' + esc(jv(j, 'truck')) + '</td><td>' + esc(jv(j, 'mkt')) + '</td><td><span class="hub-st is-' + j.status + '">' + esc(STN[j.status] || '') + '</span></td><td class="num">' + esc(money(j.amt)) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' + (list.length > 12 ? '<button type="button" class="hub-link" data-hub-go="more">' + (S.more ? 'Show fewer' : 'Show all ' + list.length) + '</button>' : '');
  }

  // ---------- paint ----------
  var lastNeeds = [];
  function root(){
    var dash = $('employee-dashboard'); if(!dash) return null;
    var r = $('hq-hub');
    if(!r){ r = document.createElement('section'); r.id = 'hq-hub'; r.className = 'hub'; r.setAttribute('aria-label', 'Dashboard'); var bar = $('hq-dash-bar'); dash.insertBefore(r, bar || dash.firstChild); r.addEventListener('click', click); }
    return r;
  }
  function paint(){
    var html = document.documentElement;
    if(!on()){ html.classList.remove('hq-hub-on'); var old = $('hq-hub'); if(old) old.hidden = true; return; }
    var r = root(); if(!r) return;
    html.classList.add('hq-hub-on'); r.hidden = false;
    var t = today(), w = week(), G = goal(), pct = G ? w.booked / G : 0, open = Math.max(0, G - w.booked), mk = { all: 'Durham and Cary', durham: 'Durham', cary: 'Cary' }[S.mkt];
    var tj = (w.days.filter(function(d){ return d.isToday; })[0] || { jobs: [] }).jobs, tDone = tj.filter(function(j){ return j.status === 3; }).length, tOn = tj.filter(function(j){ return j.status === 2; }).length;
    var tm = (window.hqTodayData || {}).team;
    var dateTx = dayOf(t).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    lastNeeds = needs();
    var loading = !S.jobs;
    r.innerHTML =
      '<div class="hub-band' + (loading ? ' is-loading' : '') + '"><div class="hub-money">' +
        '<div class="hub-top"><span>' + esc(dateTx) + '</span>' + (G && S.jobs && S.jobs.length ? '<span class="hub-pace-tag ' + (w.ahead ? 'is-ok' : 'is-behind') + '"><i></i>' + (w.ahead ? 'On pace' : 'Behind pace') + '</span>' : '') +
          '<div class="hq-seg hub-mkt" style="--n:3;--i:' + ['all', 'durham', 'cary'].indexOf(S.mkt) + '" role="group" aria-label="Market">' + ['all', 'durham', 'cary'].map(function(k){ return '<button type="button" data-mkt="' + k + '" aria-pressed="' + (S.mkt === k) + '">' + { all: 'All', durham: 'Durham', cary: 'Cary' }[k] + '</button>'; }).join('') + '</div></div>' +
        '<div class="hub-big"><b>' + esc(money(w.booked)) + '</b><span>' + (G ? 'of ' + esc(money(G)) + ' this week' + (pct >= 1 ? ', goal hit' : '') : esc(mk) + ' this week, ' + Math.round(w.both ? w.booked / w.both * 100 : 0) + '% of the total') + '</span></div>' +
        (S.jobs && S.jobs.length ? paceChart(w) : '<p class="hub-band-msg">' + (S.jobsErr === 'no-access' ? 'Money and jobs show once you’re on the ServiceMinder jobs list.' : S.jobsErr ? 'Couldn’t load jobs from ServiceMinder. They’ll try again in a few minutes.' : 'Loading this week’s jobs…') + '</p>') +
      '</div><div class="hub-kpis">' +
        (G ? '<div><span>Open to book</span><b class="' + (open ? 'is-gold' : 'is-ok') + '">' + (open ? esc(money(open)) : 'Goal met') + '</b><small>' + (open ? 'to reach ' + esc(kmoney(G)) + ' by Friday' : esc(money(w.booked - G)) + ' over') + '</small></div>'
          : '<div><span>Done so far</span><b>' + esc(money(w.done)) + '</b><small>' + esc(money(w.booked - w.done)) + ' still booked</small></div>') +
        '<div><span>Jobs today</span><b>' + tDone + ' <em>of ' + tj.length + ' done</em></b><small>' + (tOn ? tOn + ' on site now' : tj.length - tDone ? plural(tj.length - tDone, 'job') + ' to go' : 'All done') + '</small></div>' +
        '<div><span>Crew</span><b>' + (tm ? tm.working.length + ' <em>of ' + tm.total + ' working</em>' : '–') + '</b><small class="' + (tm && tm.idle.length ? 'is-warn' : '') + '">' + (tm ? (tm.idle.length ? tm.idle.length + ' haven’t started' : 'Everyone’s in') : '') + '</small></div>' +
        '<div><span>Durham · Cary</span><b>' + esc(kmoney(w.durham)) + ' <em>· ' + esc(kmoney(w.cary)) + '</em></b><small>' + (w.avg ? 'Average job ' + esc(money(w.avg)) : 'This week') + '</small></div>' +
      '</div></div>' +
      '<div class="hub-row"><article class="hub-card hub-span2"><header><h2>Needs you</h2><span class="hub-ns">' + (lastNeeds.length ? plural(lastNeeds.length, 'thing') + ', most urgent first' : '') + '</span></header>' + needsHtml(lastNeeds) + '</article>' +
        '<article class="hub-card"><header><h2>Trucks right now</h2><button type="button" class="hub-link" data-hub-go="jobs">Jobs</button></header>' + trucksHtml(w) + '</article></div>' +
      '<div class="hub-row"><article class="hub-card hub-span2"><header><h2>Last 8 weeks</h2><span class="hub-ns">Jobs done and booked, ' + esc(mk) + '</span></header>' + (S.weeks ? weeksChart() : '<p class="hub-empty">Loading…</p>') + '</article>' +
        '<article class="hub-card"><header><h2>Team today</h2><span class="hub-ns">' + (tm && tm.working[0] ? 'First in ' + esc(new Date(tm.working[0].start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) : '') + '</span></header>' + teamHtml() + '</article></div>' +
      '<div class="hub-row"><article class="hub-card hub-span2 hub-pipe">' + pipeHtml(w) + '</article>' +
        '<article class="hub-card hub-shout"><header><h2>Latest shout out</h2><button type="button" class="hub-link" data-hub-go="shout">Send one</button></header>' + shoutHtml() + '</article></div>' +
      (S.jobs && S.jobs.length ? '<article class="hub-card hub-jobs"><header><h2>This week’s jobs</h2><span class="hub-ns">' + esc(plural(S.jobs.length, 'job') + ', ' + mk + ', ' + money(w.booked)) + '</span></header>' + jobsTable() + '</article>' : '');
  }
  // Phone Home: this week's money with the pace line, four numbers, what needs you, trucks and the last 8 weeks.
  function phoneHtml(){
    if(!phoneOn()) return '';
    var w = week(), G = goal(), pct = G ? w.booked / G : 0, open = Math.max(0, G - w.booked), mk = { all: 'Durham and Cary', durham: 'Durham', cary: 'Cary' }[S.mkt];
    var tj = (w.days.filter(function(d){ return d.isToday; })[0] || { jobs: [] }).jobs, tDone = tj.filter(function(j){ return j.status === 3; }).length, tOn = tj.filter(function(j){ return j.status === 2; }).length;
    var tm = (window.hqTodayData || {}).team;
    // Checks to collect has its own card on the phone Home, right under this.
    lastNeeds = needs().filter(function(n){ return n.k !== 'checks'; });
    var hasJobs = S.jobs && S.jobs.length;
    return '<div class="hub hub-m">' +
      '<section class="hub-band' + (S.jobs ? '' : ' is-loading') + '" aria-label="This week"><div class="hub-money">' +
        '<div class="hub-top"><span>This week' + (G && hasJobs ? ', <b class="hub-pace-tag ' + (w.ahead ? 'is-ok' : 'is-behind') + '"><i></i>' + (w.ahead ? 'on pace' : 'behind pace') + '</b>' : '') + '</span>' +
          '<div class="hq-seg hub-mkt" style="--n:3;--i:' + ['all', 'durham', 'cary'].indexOf(S.mkt) + '" role="group" aria-label="Market">' + ['all', 'durham', 'cary'].map(function(k){ return '<button type="button" data-mkt="' + k + '" aria-pressed="' + (S.mkt === k) + '">' + { all: 'All', durham: 'Durham', cary: 'Cary' }[k] + '</button>'; }).join('') + '</div></div>' +
        '<div class="hub-big"><b>' + esc(money(w.booked)) + '</b><span>' + (G ? 'of ' + esc(money(G)) + (pct >= 1 ? ', goal hit' : '') : esc(mk) + ', ' + Math.round(w.both ? w.booked / w.both * 100 : 0) + '% of the total') + '</span></div>' +
        (hasJobs ? paceChart(w) : '<p class="hub-band-msg">' + (S.jobsErr === 'no-access' ? 'Money and jobs show once you’re on the ServiceMinder jobs list.' : S.jobsErr ? 'Couldn’t load jobs from ServiceMinder.' : 'Loading this week’s jobs…') + '</p>') +
      '</div><div class="hub-kpis">' +
        (G ? '<div><span>Open to book</span><b class="' + (open ? 'is-gold' : 'is-ok') + '">' + (open ? esc(kmoney(open)) : 'Goal met') + '</b><small>' + (open ? 'by Friday' : esc(kmoney(w.booked - G)) + ' over') + '</small></div>'
          : '<div><span>Done so far</span><b>' + esc(kmoney(w.done)) + '</b><small>' + esc(kmoney(w.booked - w.done)) + ' booked</small></div>') +
        '<div><span>Jobs today</span><b>' + tDone + ' <em>of ' + tj.length + '</em></b><small>' + (tOn ? tOn + ' on site now' : tj.length - tDone ? (tj.length - tDone) + ' to go' : 'All done') + '</small></div>' +
        '<div><span>Crew</span><b>' + (tm ? tm.working.length + ' <em>of ' + tm.total + '</em>' : '–') + '</b><small class="' + (tm && tm.idle.length ? 'is-warn' : '') + '">' + (tm ? (tm.idle.length ? tm.idle.length + ' not started' : 'Everyone’s in') : '') + '</small></div>' +
        '<div><span>Durham · Cary</span><b>' + esc(kmoney(w.durham)) + ' <em>· ' + esc(kmoney(w.cary)) + '</em></b><small>' + (w.avg ? 'Avg job ' + esc(money(w.avg)) : 'This week') + '</small></div>' +
      '</div></section>' +
      '<article class="hub-card"><header><h2>Needs you</h2><span class="hub-ns">' + (lastNeeds.length ? plural(lastNeeds.length, 'thing') : '') + '</span></header>' +
        needsHtml(S.mMore ? lastNeeds : lastNeeds.slice(0, 4)) + (lastNeeds.length > 4 ? '<button type="button" class="hub-link hub-needs-more" data-hub-go="mmore">' + (S.mMore ? 'Show less' : 'Show ' + (lastNeeds.length - 4) + ' more') + '</button>' : '') + '</article>' +
      (hasJobs ? '<article class="hub-card"><header><h2>Trucks right now</h2><button type="button" class="hub-link" data-hub-go="jobs">Jobs</button></header>' + trucksHtml(w) + '</article>' : '') +
      (S.weeks && hasJobs ? '<article class="hub-card"><header><h2>Last 8 weeks</h2><span class="hub-ns">' + esc(mk) + '</span></header>' + weeksChart() + '</article>' : '') +
    '</div>';
  }
  function click(e){
    var b = e.target.closest('[data-need]'); if(b){ var n = lastNeeds[+b.getAttribute('data-need')]; if(n && n.go) n.go(); return; }
    var m = e.target.closest('[data-mkt]'); if(m){ S.mkt = m.getAttribute('data-mkt'); try{ localStorage.setItem('hq-hub-mkt', S.mkt); }catch(x){} filterJobs(); paint(); mobRender(); return; }
    var so = e.target.closest('[data-sort]'); if(so){ var sk = so.getAttribute('data-sort'); S.sort = { k: sk, dir: S.sort.k === sk ? -S.sort.dir : (sk === 'amt' ? -1 : 1) }; paint(); return; }
    var g = e.target.closest('[data-hub-go]'); if(!g) return;
    var k = g.getAttribute('data-hub-go');
    if(k === 'jobs') go('smjobs');
    if(k === 'more'){ S.more = !S.more; paint(); }
    if(k === 'mmore'){ S.mMore = !S.mMore; mobRender(); }
    if(k === 'shout'){ var s = document.querySelector('#hq-shoutouts button, #hq-shoutouts .btn-primary'); if(s) s.click(); else go('leaderboard'); }
  }

  // ---------- start ----------
  var tick = 0, started = false;
  function start(){
    if(started) { load(); return; } started = true;
    paint(); load();
    // The counts other cards load arrive over the first seconds: repaint as they come, then every half minute.
    var n = 0, fast = setInterval(function(){ paint(); if(++n > 12) clearInterval(fast); }, 1500);
    setInterval(function(){ if(document.hidden) return; if(Date.now() - S.loadedAt > 5 * 60000) load(); else paint(); }, 30000);
    document.addEventListener('hq:today', function(){ paint(); mobRender(); });
    document.addEventListener('click', function(e){ if(e.target.closest && e.target.closest('#mdash .hub-m')) click(e); });
    if(window.matchMedia) matchMedia(DESK).addEventListener('change', function(){ paint(); if((on() || phoneOn()) && !S.loadedAt) load(); });
  }
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(start, 400); };
  if(me().uid) setTimeout(start, 400);
  window.hqHub = { refresh: load, paint: paint, phone: phoneHtml, data: function(){ return S; } };
})();
