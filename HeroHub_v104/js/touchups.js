// Touch-ups (Operations > Touch-ups): return visits to fix a job, from the moment the call center, a customer call, a
// text or an email reports one until it is fixed. Each one moves Reported -> Scheduled -> Fixed. Managers and the
// office log them, set the date, give the verdict (Our miss / Not our fault / Goodwill) and mark them fixed; a tech
// sees only the ones they were on. Only "Our miss" (or no verdict yet) costs the crew the +5 no touch-ups bonus.
// Database: public.hub_callbacks (data jsonb), docs/migrations/20261207200000_hub_touchups.sql: techs read only their
// own, the crew is notified when one is logged, and managers hear at 8 AM on weekdays about ones still without a date
// two days after they came in. Photos go in the private bucket hub-asset-uploads.
(function(){
  'use strict';
  var BUCKET = 'hub-asset-uploads';
  var rows = [], loaded = false, loading = false, loadErr = '', chan = null, filter = 'open', staffList = [];
  var MISS = [['streaks', 'Streaks'], ['missed', 'Missed windows'], ['screens', 'Screens'], ['back', 'Back windows'], ['sills', 'Sills and tracks'], ['gutters', 'Gutters'], ['pw', 'Pressure washing'], ['other', 'Other']];
  var SRC = [['cc', 'Call center', 'users'], ['call', 'Customer call', 'chat'], ['text', 'Text', 'messages'], ['mail', 'Email', 'mail']];
  var VERDICT = [['our', 'Our miss'], ['not', 'Not our fault'], ['good', 'Goodwill']];
  function $(id){ return document.getElementById(id); }
  // While html.hq-rtouchups is set (src/touchups/mode.js), the React page draws Touch-Ups and the Touch-Up Quote. This
  // file still loads the data, follows the live channel and does every save; it tells the React page when to draw.
  function reactOn(){ return document.documentElement.classList.contains('hq-rtouchups'); }
  function ui(){ return reactOn() && window.hqTouchupsUI ? window.hqTouchupsUI : null; }
  function changed(){ try{ document.dispatchEvent(new CustomEvent('hq:touchups-changed')); }catch(e){} }
  function db(){ return window.HubDB && window.HubDB.client; }
  function me(){ var a = window.authUser || {}; return a.uid || a.id || a.user_id || ''; }
  function myName(){ var a = window.authUser || {}; return a.username || a.displayName || a.email || ''; }
  function isMgr(){ var r = String((window.authUser || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function snack(m, o){ if(window.hhSnack) return window.hhSnack(m, o || {}); if(window.hhToast) window.hhToast(m); }
  function errText(e){ var m = e && (e.message || e.error_description) || String(e || ''); return m.replace(/^.*?:\s*(?=[A-Z])/, ''); }
  function key(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ return key(new Date()); }
  function addDays(k, n){ var d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return key(d); }
  function daysAgo(k){ return Math.round((new Date(today() + 'T12:00:00') - new Date(k + 'T12:00:00')) / 864e5); }
  function fmtDate(k){ if(!k) return ''; var t = today(); if(k === t) return 'Today'; if(k === addDays(t, 1)) return 'Tomorrow'; if(k === addDays(t, -1)) return 'Yesterday'; return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : many); }
  function initials(n){ var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function first(n){ return String(n || '').split(' ')[0]; }
  function name(list, k){ var x = list.filter(function(i){ return i[0] === k; })[0]; return x ? x[1] : ''; }
  // Avatar tints from the name, so a person keeps one colour everywhere on the page.
  function tint(n){ var h = 0; String(n || '').split('').forEach(function(c){ h = (h * 31 + c.charCodeAt(0)) % 360; }); return 'hsl(' + h + ' 45% 42%)'; }
  function mondayOf(k){ var d = new Date(k + 'T12:00:00'), w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return key(d); }

  // ---------- state ----------
  function st(r){ return r.status === 'fixed' ? 'fixed' : r.status === 'scheduled' ? 'scheduled' : 'open'; }
  function reportedOn(r){ return /^\d{4}-\d{2}-\d{2}$/.test(r.reported || '') ? r.reported : key(new Date(r.at)); }
  function late(r){ return st(r) === 'open' && daysAgo(reportedOn(r)) >= 2; }
  function mine(r){ return (r.crew || []).indexOf(me()) >= 0; }
  function counts(r){ return r.verdict !== 'not' && r.verdict !== 'good'; }   // costs the no touch-ups bonus
  function visible(){ return isMgr() ? rows : rows.filter(mine); }
  function rank(r){ var s = st(r); return s === 'fixed' ? 3 : late(r) ? 0 : s === 'open' ? 1 : 2; }
  function sorted(list){
    return list.slice().sort(function(a, b){
      return rank(a) - rank(b) || (st(a) === 'scheduled' ? String(a.schedDate || '').localeCompare(String(b.schedDate || '')) : 0) ||
        (st(a) === 'fixed' ? String(b.fixedOn || '').localeCompare(String(a.fixedOn || '')) : reportedOn(a).localeCompare(reportedOn(b)));
    });
  }

  // ---------- data ----------
  async function load(){
    if(!db() || !window.authUser) return;
    if(!loaded){ loading = true; loadErr = ''; paintStatus(); }
    var res;
    try{
      res = await Promise.race([
        db().from('hub_callbacks').select('id, data, created_by, created_by_name, created_at').order('created_at', { ascending: false }).limit(500),
        new Promise(function(_, rej){ setTimeout(function(){ var e = new Error('It’s taking too long to reach Hero HQ. Try again in a moment.'); e.slow = true; rej(e); }, 20000); })
      ]);
    }catch(e){ res = { error: e }; }
    if(res.error){
      if(window.console) console.warn('Hero HQ: touch-ups', res.error);
      loading = false;
      if(!loaded){ loadErr = navigator.onLine === false ? 'You’re offline. Touch-ups will load when you’re back online.' : (res.error.slow ? res.error.message : 'Check your connection and try again.'); paintStatus(); }
      return;
    }
    rows = (res.data || []).map(function(x){ return Object.assign({}, x.data || {}, { id: x.id, by: x.created_by, byName: x.created_by_name, at: x.created_at }); });
    loaded = true; loading = false; loadErr = '';
    paint();
    loadExtras();
    if(!chan && db().channel){
      chan = db().channel('hub-touchups-' + Math.random().toString(36).slice(2))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_callbacks' }, function(){ clearTimeout(load.t); load.t = setTimeout(load, 250); })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_touchup_problems' }, function(){ clearTimeout(loadProblems.t); loadProblems.t = setTimeout(function(){ if(isMgr()) loadProblems(); }, 250); })
        .subscribe();
    }
  }
  async function staff(){
    if(staffList.length) return staffList;
    try{ var s = window.HubDB && HubDB.staffDirectory ? await HubDB.staffDirectory() : []; staffList = (s || []).filter(function(x){ return x.active !== false && x.user_id; }).sort(function(a, b){ return String(a.display_name).localeCompare(String(b.display_name)); }); }catch(e){}
    return staffList;
  }
  function stripped(r){ var d = Object.assign({}, r); ['id', 'by', 'byName', 'at'].forEach(function(k){ delete d[k]; }); return d; }
  async function save(r, changes){
    var res = await db().from('hub_callbacks').update({ data: Object.assign(stripped(r), changes) }).eq('id', r.id);
    if(res.error) throw res.error;
    Object.assign(r, changes); paint();
  }
  async function uploadPhotos(files){
    var out = [];
    for(var i = 0; i < files.length; i++){
      var f = files[i]; if(!/^image\//.test(f.type)) continue;
      if(f.size > 15 * 1024 * 1024){ snack('“' + f.name + '” is too big (over 15 MB), so it was left out.', { kind: 'error' }); continue; }
      out.push(await HubDB.upload(BUCKET, 'touchups/' + today() + '/' + Date.now() + '-' + i + '-' + f.name.replace(/[^\w.\-]+/g, '-'), f));
    }
    return out;
  }

  // ---------- pieces ----------
  function avs(r){ return '<span class="tu-avs" aria-label="Crew: ' + esc((r.crewNames || []).join(', ') || 'not set') + '">' + (r.crewNames || []).slice(0, 3).map(function(n){ return '<span class="tu-av" style="background:' + tint(n) + '" title="' + esc(n) + '">' + esc(initials(n)) + '</span>'; }).join('') + '</span>'; }
  function verdictTag(r){
    if(r.verdict === 'our') return '<span class="tu-tag is-bad">Our miss</span>';
    if(r.verdict === 'not') return '<span class="tu-tag">Not our fault</span>';
    if(r.verdict === 'good') return '<span class="tu-tag is-info">Goodwill</span>';
    return isMgr() ? '<span class="tu-tag is-warn">Needs verdict</span>' : '';
  }
  function missTags(r){ return (r.miss || []).map(function(k){ return '<span class="tu-tag is-plain">' + esc(name(MISS, k) || k) + '</span>'; }).join(''); }
  function whenLine(r){
    var s = st(r), rep = reportedOn(r), d = daysAgo(rep);
    if(s === 'fixed') return '<em class="is-g">Fixed</em>' + (r.fixedOn ? ' ' + esc(fmtDate(r.fixedOn)) : '') + (r.fixedBy ? ' by ' + esc(first(r.fixedBy)) : '');
    if(s === 'scheduled') return '<em class="is-y">' + esc(r.schedDate ? fmtDate(r.schedDate) : 'Scheduled') + '</em>' + (r.schedWho ? ', ' + esc(first(r.schedWho)) : '');
    return (late(r) ? '<em>Overdue.</em> ' : '') + 'Reported ' + (d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago');
  }
  var ICON = { open: ['alert-triangle', 'is-r'], scheduled: ['calendar-event', 'is-y'], fixed: ['check', 'is-g'] };
  function rowHtml(r){
    var s = st(r), i = ICON[s];
    return '<button type="button" class="tu-row' + (late(r) ? ' is-late' : '') + '" data-tu-open="' + esc(r.id) + '">' +
      '<span class="tu-ri ' + i[1] + '" aria-hidden="true">' + ic(i[0], 20) + '</span>' +
      '<span class="tu-rm"><b>' + esc(r.customer || 'Touch-Up') + '</b><span class="tu-rs">' + (r.address ? esc(r.address) + '<br>' : '') + whenLine(r) + '</span>' +
      '<span class="tu-rt">' + missTags(r) + verdictTag(r) + avs(r) + '</span></span></button>';
  }

  // ---------- the page header (phones) ----------
  function weekMine(){ var w0 = mondayOf(today()); return rows.filter(function(r){ return mine(r) && counts(r) && r.jobDate && r.jobDate >= w0; }); }
  function heroHtml(){
    if(!window.hqHero) return '';
    if(!isMgr()){
      var wk = weekMine();
      return hqHero({ icon: 'squeegee', title: 'Touch-Ups', sub: 'Your jobs', cls: 'pgx-tu', body: wk.length
        ? '<div class="pgh-big">' + wk.length + '<u>' + 'this week' + '</u></div><p class="pgh-sub">The +5 no touch-ups bonus is off for this week. A new week starts Monday.</p>'
        : '<div class="pgh-big tu-calm">None this week</div><p class="pgh-sub">Your +5 no touch-ups bonus is on track.</p>' });
    }
    var op = rows.filter(function(r){ return st(r) !== 'fixed'; }), lt = rows.filter(late).length, sc = rows.filter(function(r){ return st(r) === 'scheduled'; }).length;
    return hqHero({ icon: 'squeegee', title: 'Touch-Ups', sub: op.length ? (lt ? lt + ' overdue for a date' : 'Nothing overdue') : 'All caught up', cls: 'pgx-tu', body: op.length
      ? '<div class="pgh-big">' + op.length + '<u>open</u></div><div class="pgh-chips">' + (op.length - sc ? '<span class="pgh-chip' + (lt ? ' red' : '') + '">' + plural(op.length - sc, 'needs a date', 'need a date') + '</span>' : '') + (sc ? '<span class="pgh-chip">' + sc + ' scheduled</span>' : '') + (function(){ var K = kpis(), t = trend(K.n, K.prev); return t ? '<span class="pgh-chip">' + esc(t) + '</span>' : ''; })() + '</div>'
      : '<div class="pgh-big tu-calm">Nothing open</div><p class="pgh-sub">When the call center or a customer reports a miss, log it here.</p>' });
  }

  // ---------- tech list (techs only see their own) ----------
  function listHtml(){
    var list = visible().filter(function(r){ return daysAgo(reportedOn(r)) <= 60 || st(r) !== 'fixed'; });
    return '<section class="tu-card tu-listcard" aria-label="Touch-Ups"><div class="tu-ch"><h3 class="m-card-title">Yours, last 60 days</h3></div>' +
      (list.length ? '<div class="tu-list">' + sorted(list).map(rowHtml).join('') + '</div>' : '<div class="tu-none"><b>No Touch-Ups</b><p>Touch-ups on jobs you worked show here. Only ones marked “Our miss” cost the bonus.</p></div>') +
      '<p class="tu-note">' + ic('check', 18) + '<span>Only touch-ups marked “Our miss” cost the +5 no touch-ups bonus.</span></p></section>';
  }

  // =====================================================================================================================
  // The managers' hub (Touch-Ups hub mockup): header with thin counts, range and crew chips; Touch-Ups by Week; By Cause;
  // Open Touch-Ups; By Tech; Where Misses Cluster; Repeat Homes; Problems and Fixes. Laptops see it all on one page;
  // phones (under 1024px) get the blue header and three tabs: Overview, Open, Problems.
  // Problems live in public.hub_touchup_problems (docs/migrations/2026-12-08-touchup-problems.sql), written only through
  // hub_touchup_problem_save / _delete. Cost per touch-up: costMin / 60 x costPeople x labor rate + costRefund, the rate
  // in app_settings 'touchup_labor_rate'. Per $10k uses crew_days.revenue (the touch-up's crewId).
  // =====================================================================================================================
  var RANGES = [[30, '30 days', '30 days'], [90, '90 days', '90 days'], [365, '12 months', '12 months']];
  var PSTAT = { investigating: ['Investigating', 'is-warn'], measuring: ['Measuring', 'is-info'], worked: ['Worked', 'is-ok'], didnt_work: ['Didn’t work', 'is-bad'] };
  var hub = { range: 90, crew: '', our: false, measure: 'count', techBy: 'tech', pane: 'overview', probF: 'all', techAll: false };
  var crews = [], revenue = [], problems = [], laborRate = 0, extrasFor = '';
  function store(k, v){ try{ if(v === undefined) return localStorage.getItem('hh-tu-' + k); localStorage.setItem('hh-tu-' + k, v); }catch(e){} return null; }
  (function(){ var r = +store('range'); if(r === 30 || r === 90 || r === 365) hub.range = r; var p = store('pane'); if(/^(overview|open|problems)$/.test(p || '')) hub.pane = p; })();
  function dismissed(){ try{ return JSON.parse(localStorage.getItem('hh-tu-dismiss-' + me()) || '[]') || []; }catch(e){ return []; } }
  function dismiss(k){ var l = dismissed(); if(l.indexOf(k) < 0) l.push(k); try{ localStorage.setItem('hh-tu-dismiss-' + me(), JSON.stringify(l.slice(-200))); }catch(e){} }

  var extrasP = null;
  function loadExtras(force){
    if(!isMgr() || !db()) return Promise.resolve();
    if(extrasFor === me() && !force) return extrasP || Promise.resolve();
    extrasFor = me();
    return (extrasP = fetchExtras());
  }
  async function fetchExtras(){
    var since = addDays(today(), -560);
    var q = function(p){ return Promise.resolve(p).then(function(r){ return r && !r.error ? r.data : null; }, function(){ return null; }); };
    var out = await Promise.all([
      q(db().from('crews').select('id, name, sort').order('sort', { ascending: true })),
      q(db().from('crew_days').select('date, crew_id, revenue').gte('date', since).limit(5000)),
      q(db().from('app_settings').select('key, value').eq('key', 'touchup_labor_rate').maybeSingle()),
      loadProblems(true)
    ]);
    crews = (out[0] || []).filter(function(c){ return c && c.id; });
    revenue = (out[1] || []).map(function(x){ return { date: String(x.date || '').slice(0, 10), crew: x.crew_id || '', rev: Number(x.revenue) || 0 }; });
    var v = out[2] && out[2].value; laborRate = v && isFinite(+v.rate) ? +v.rate : 0;
    if(loaded) paint();
  }
  async function loadProblems(quiet){
    if(!db()) return null;
    try{
      var res = await db().from('hub_touchup_problems').select('*').order('created_at', { ascending: false }).limit(300);
      if(!res.error) problems = res.data || [];
    }catch(e){}
    if(!quiet && loaded) paint();
    return problems;
  }

  // ---------- numbers ----------
  function rangeLab(){ return RANGES.filter(function(x){ return x[0] === hub.range; })[0][2]; }
  function period(){ var b = today(), a = addDays(b, -(hub.range - 1)); return { a: a, b: b, pa: addDays(a, -hub.range), pb: addDays(a, -1) }; }
  function between(r, a, b){ var k = reportedOn(r); return k >= a && k <= b; }
  function scoped(){ return rows.filter(function(r){ return (!hub.crew || r.crewId === hub.crew) && (!hub.our || r.verdict === 'our'); }); }
  function costOf(r){ var m = +r.costMin || 0, p = +r.costPeople || (m ? 1 : 0), f = +r.costRefund || 0; return m / 60 * p * laborRate + f; }
  function hoursOf(r){ var m = +r.costMin || 0, p = +r.costPeople || (m ? 1 : 0); return m / 60 * p; }
  function hasCost(r){ return (+r.costMin || 0) > 0 || (+r.costRefund || 0) > 0; }
  function rev(a, b, crew){ var t = 0; revenue.forEach(function(x){ if(x.date >= a && x.date <= b && (!crew || x.crew === crew)) t += x.rev; }); return t; }
  function money(n){ return '$' + Math.round(n).toLocaleString('en-US'); }
  function num(n, d){ return (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
  function crewName(id){ var c = crews.filter(function(x){ return x.id === id; })[0]; return c ? c.name : ''; }
  function days(a, b){ return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5); }
  function shortDate(k){ return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
  function verdictKey(r){ return r.verdict === 'our' || r.verdict === 'not' || r.verdict === 'good' ? r.verdict : 'pend'; }
  function weeksBack(n){ var w0 = mondayOf(today()), out = []; for(var i = n - 1; i >= 0; i--){ var a = addDays(w0, -7 * i); out.push({ a: a, b: addDays(a, 6) }); } return out; }
  function people(list){ var m = {}; list.forEach(function(r){ (r.crew || []).forEach(function(id, i){ var n = (r.crewNames || [])[i] || ''; if(!m[id]) m[id] = { id: id, name: n, rows: [] }; if(n && !m[id].name) m[id].name = n; m[id].rows.push(r); }); }); return m; }
  function topKey(obj){ var best = '', n = 0; Object.keys(obj).forEach(function(k){ if(obj[k] > n){ n = obj[k]; best = k; } }); return best; }
  function causeCount(list){ var m = {}; list.forEach(function(r){ (r.miss || []).forEach(function(k){ m[k] = (m[k] || 0) + 1; }); }); return m; }
  function lc(s){ return String(s || '').toLowerCase(); }
  function normAddr(a){
    var s = lc(a).replace(/[.,#]/g, ' ').replace(/\s+/g, ' ').trim();
    var ab = { street: 'st', drive: 'dr', road: 'rd', avenue: 'ave', av: 'ave', parkway: 'pkwy', lane: 'ln', court: 'ct', boulevard: 'blvd', circle: 'cir', place: 'pl', terrace: 'ter', highway: 'hwy', north: 'n', south: 's', east: 'e', west: 'w' };
    return s.split(' ').map(function(w){ return ab[w] || w; }).join(' ');
  }
  function avg(a){ return a.length ? a.reduce(function(x, y){ return x + y; }, 0) / a.length : 0; }
  function niceTop(max){ if(max <= 0) return 3; if(hub.measure === 'count') return Math.max(1, Math.ceil(max / 3)) * 3; var raw = max / 3, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p, s = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10; s *= p; if(max >= 3 && s < 1) s = 1; return s * 3; }
  function fmtTick(v){ return hub.measure === 'cost' ? (v >= 1000 ? '$' + num(v / 1000, v % 1000 ? 1 : 0) + 'k' : '$' + Math.round(v)) : v % 1 ? num(v, 1) : String(v); }

  // ---------- pieces ----------
  function lab(t, cls){ return '<span class="tu-pill' + (cls ? ' ' + cls : '') + '">' + esc(t) + '</span>'; }
  function av(n, big){ return '<span class="tu-av' + (big ? ' is-big' : '') + '" style="background:' + tint(n) + '" title="' + esc(n) + '">' + esc(initials(n)) + '</span>'; }
  function grp(o){
    return '<section class="tu-grp ' + (o.cls || '') + '" aria-label="' + esc(o.aria || o.title) + '"' + (o.pane ? ' data-tu-pane="' + o.pane + '"' : '') + '>' +
      '<div class="tu-gh"><i class="tu-gdot" style="background:' + o.dot + '"></i><h3 class="tu-gn">' + esc(o.title) + '</h3>' + (o.n != null ? '<span class="tu-gc">' + o.n + '</span>' : '') +
      (o.sub ? '<span class="tu-gs">' + esc(o.sub) + '</span>' : '') + (o.tools ? '<span class="tu-gsp"></span>' + o.tools : '') + '</div>' + o.body + '</section>';
  }
  function seg(name, list, cur, aria, tabs){
    return '<div class="tu-seg" role="' + (tabs ? 'tablist' : 'group') + '" aria-label="' + esc(aria) + '">' + list.map(function(x){
      var on = String(cur) === String(x[0]);
      return '<button type="button" ' + (tabs ? 'role="tab" aria-selected="' + on + '"' : 'aria-pressed="' + on + '"') + ' class="' + (on ? 'on' : '') + '"' + (/\$/.test(x[1]) ? ' data-no-tc' : '') + ' data-tu-' + name + '="' + esc(x[0]) + '">' + esc(x[1]) + '</button>';
    }).join('') + '</div>';
  }
  function trend(cur, prev){ if(!prev) return ''; var d = Math.round((cur - prev) / prev * 100); return d === 0 ? 'Same as the ' + rangeLab() + ' before' : (d < 0 ? 'Down ' : 'Up ') + Math.abs(d) + '% in ' + rangeLab(); }

  // ---------- header ----------
  function kpis(){
    var list = scoped(), P = period();
    var op = list.filter(function(r){ return st(r) !== 'fixed'; }), lt = list.filter(late);
    var fx = list.filter(function(r){ return st(r) === 'fixed' && r.fixedOn && r.fixedOn >= P.a && r.fixedOn <= P.b; }).map(function(r){ return Math.max(0, days(reportedOn(r), r.fixedOn)); });
    var inP = list.filter(function(r){ return between(r, P.a, P.b); }), inPrev = list.filter(function(r){ return between(r, P.pa, P.pb); });
    var withCost = inP.filter(hasCost), cost = withCost.reduce(function(t, r){ return t + costOf(r); }, 0), hrs = withCost.reduce(function(t, r){ return t + hoursOf(r); }, 0);
    var R = rev(P.a, P.b, hub.crew), Rp = rev(P.pa, P.pb, hub.crew);
    return { open: op.length, late: lt.length, sched: op.filter(function(r){ return st(r) === 'scheduled'; }).length, fix: fx.length ? avg(fx) : null, n: inP.length, prev: inPrev.length,
      our: inP.filter(function(r){ return r.verdict === 'our'; }).length, cost: cost, hrs: hrs, costN: withCost.length,
      per: R > 0 ? inP.length / R * 1e4 : null, perPrev: Rp > 0 ? inPrev.length / Rp * 1e4 : null };
  }
  function headHtml(K){
    var thin = [];
    if(K.open) thin.push('<span class="tu-thin-c"><b>' + K.open + '</b><small>open</small></span>');
    if(K.late) thin.push('<span class="tu-thin-c is-late"><b>' + K.late + '</b><small>overdue</small></span>');
    if(K.fix != null) thin.push('<span class="tu-thin-c"><b>' + num(K.fix, 1) + '</b><small>days to fix</small></span>');
    var none = K.n ? 'Nothing open. ' + plural(K.n, 'touch-up', 'touch-ups') + ' in ' + rangeLab() + '.' : 'Nothing open';
    return '<div class="tu-hhead"><h2 class="tu-title">Touch-Ups</h2>' +
      (thin.length ? '<div class="tu-thin">' + thin.join('') + '</div>' : '<div class="tu-thin is-none">' + esc(none) + '</div>') +
      seg('range', RANGES, hub.range, 'Range') + '<span class="tu-gsp"></span>' +
      '<button type="button" class="btn-primary tu-log" data-tu-new>' + ic('plus', 20) + '<span>Log a touch-up</span></button></div>';
  }
  function toolsHtml(K){
    var chips = [['', 'All crews']].concat(crews.map(function(c){ return [c.id, c.name]; }));
    var costTx = K.costN ? (laborRate ? 'Cost: <b>' + money(K.cost) + '</b>, about ' + Math.round(K.hrs) + ' hrs' : 'Refunds: <b>' + money(K.cost) + '</b>, ' + Math.round(K.hrs) + ' hrs (no labor rate)') : 'No cost logged in ' + rangeLab();
    return '<div class="tu-tools"><div class="tu-chips" role="group" aria-label="Crew">' + chips.map(function(c){
        var on = hub.crew === c[0]; return '<button type="button" class="tu-vchip" aria-pressed="' + on + '" data-tu-crew="' + esc(c[0]) + '">' + esc(c[1]) + '</button>'; }).join('') +
      '<button type="button" class="tu-vchip" aria-pressed="' + hub.our + '" data-tu-our>Our misses</button></div><span class="tu-gsp"></span>' +
      '<span class="tu-cost">' + costTx + '</span><button type="button" class="tu-ratebtn" data-tu-rate data-no-tc>' + (laborRate ? 'Labor ' + money(laborRate) + '/hr' : 'Set labor rate') + '</button></div>';
  }

  // ---------- Touch-Ups by Week ----------
  function weekData(n){
    var list = scoped(), R = hub.measure === 'per';
    return weeksBack(n).map(function(w){
      var seg = { our: 0, pend: 0, not: 0, good: 0 }, c = 0;
      list.forEach(function(r){ if(between(r, w.a, w.b)){ c++; seg[verdictKey(r)] += hub.measure === 'cost' ? costOf(r) : 1; } });
      if(R){ var rv = rev(w.a, w.b, hub.crew); if(rv > 0) Object.keys(seg).forEach(function(k){ seg[k] = seg[k] / rv * 1e4; }); else seg = null; }
      return { w: w, seg: seg, c: c, tot: seg ? seg.our + seg.pend + seg.not + seg.good : 0 };
    });
  }
  function fixMarks(ws){ var a = ws[0].w.a, b = ws[ws.length - 1].w.b, m = {}; problems.forEach(function(p){ var d = String(p.fix_date || '').slice(0, 10); if(d && d >= a && d <= b){ var i = ws.findIndex(function(x){ return d >= x.w.a && d <= x.w.b; }); if(i >= 0 && !m[i]) m[i] = p; } }); return m; }
  function chartHtml(n, phone){
    var data = weekData(n), max = Math.max.apply(null, data.map(function(d){ return d.tot; }).concat([0])), top = niceTop(max), marks = fixMarks(data);
    var hasPend = data.some(function(d){ return d.seg && d.seg.pend; });
    var grid = [0, 1, 2, 3].map(function(i){ var v = top / 3 * i; return '<div class="tu-gl" style="bottom:' + (i / 3 * 100) + '%"><span>' + esc(fmtTick(Math.round(v * 100) / 100)) + '</span></div>'; }).join('');
    // Fix-marker labels: each takes the first of two lanes where the label before it has room to end, and is cut to
    // the columns left before the next label in its lane (--room), so two fixes a few weeks apart never overlap.
    var LBL = phone ? 4 : 6, lane = {}, laneEnd = [-1e9, -1e9], room = {};
    Object.keys(marks).map(Number).sort(function(a, b){ return a - b; }).forEach(function(i){
      var l = i - laneEnd[0] >= LBL ? 0 : i - laneEnd[1] >= LBL ? 1 : (laneEnd[0] <= laneEnd[1] ? 0 : 1);
      lane[i] = l; laneEnd[l] = i;
    });
    Object.keys(lane).map(Number).forEach(function(i){
      var nxt = Object.keys(lane).map(Number).filter(function(j){ return j > i && lane[j] === lane[i]; }).sort(function(a, b){ return a - b; })[0];
      room[i] = (nxt == null ? n : nxt) - i;
    });
    var cols = data.map(function(d, i){
      var s = d.seg, h = function(v){ return (d.tot ? v / d.tot * 100 : 0).toFixed(2) + '%'; };
      var tip = shortDate(d.w.a) + ': ' + (hub.measure === 'cost' ? money(d.tot) : hub.measure === 'per' ? (s ? num(d.tot, 2) + ' per $10k' : 'no revenue logged') : plural(d.c, 'touch-up', 'touch-ups'));
      var mk = marks[i] ? '<div class="tu-fix' + (lane[i] ? ' is-lane2' : '') + '" style="--room:' + room[i] + '"><span title="' + esc(marks[i].title) + '">' + esc(marks[i].title) + '</span></div>' : '';
      return '<div class="tu-col" title="' + esc(tip) + '">' + mk + (s && d.tot ? '<span class="tu-stack" style="height:' + (d.tot / top * 100).toFixed(2) + '%"><i class="v-good" style="height:' + h(s.good) + '"></i><i class="v-not" style="height:' + h(s.not) + '"></i><i class="v-pend" style="height:' + h(s.pend) + '"></i><i class="v-our" style="height:' + h(s.our) + '"></i></span>' : '') + '</div>';
    }).join('');
    var labs = data.map(function(d, i){ var show = phone ? (i === 0 || i === Math.floor(n / 2) || i === n - 1) : i % 4 === 0; return '<span>' + (show ? esc(shortDate(d.w.a)) : '') + '</span>'; }).join('');
    var leg = '<span><i class="v-our"></i>Our miss</span>' + (hasPend ? '<span><i class="v-pend"></i>No verdict yet</span>' : '') + '<span><i class="v-not"></i>Not our fault</span><span><i class="v-good"></i>Goodwill</span>';
    var foot = '', mi = Object.keys(marks).map(Number).sort(function(a, b){ return b - a; })[0];
    if(mi != null && hub.measure === 'count'){
      var before = data.slice(Math.max(0, mi - 8), mi).map(function(d){ return d.c; }), since = data.slice(mi).map(function(d){ return d.c; });
      if(before.length) foot = num(avg(before), 1) + ' a week before ' + shortDate(String(marks[mi].fix_date).slice(0, 10)) + ', <b>' + num(avg(since), 1) + ' since</b>';
    } else if(!phone){ var tot = data.reduce(function(t, d){ return t + d.tot; }, 0); foot = hub.measure === 'cost' ? '<b>' + money(tot) + '</b> in these ' + n + ' weeks' : hub.measure === 'per' ? (data.some(function(d){ return d.seg; }) ? '' : 'Per $10k needs produced revenue from crew days.') : '<b>' + plural(tot, 'touch-up', 'touch-ups') + '</b> in these ' + n + ' weeks'; }
    return '<div class="tu-chart' + (phone ? ' is-phone' : '') + '" style="--n:' + n + '"><div class="tu-plot" role="img" aria-label="Touch-Ups by Week, last ' + n + ' weeks">' + grid + '<div class="tu-cols-w">' + cols + '</div></div><div class="tu-xl" aria-hidden="true">' + labs + '</div>' +
      '<div class="tu-leg">' + leg + '<span class="tu-gsp"></span>' + (foot ? '<span class="tu-legf">' + foot + '</span>' : '') + '</div></div>';
  }

  // ---------- By Cause ----------
  function causeData(){
    var list = scoped(), P = period(), cur = causeCount(list.filter(function(r){ return between(r, P.a, P.b); })), prev = causeCount(list.filter(function(r){ return between(r, P.pa, P.pb); }));
    var keys = MISS.map(function(m){ return m[0]; }).filter(function(k){ return cur[k] || prev[k]; });
    var max = Math.max.apply(null, keys.map(function(k){ return Math.max(cur[k] || 0, prev[k] || 0); }).concat([1]));
    return keys.map(function(k){ return { k: k, name: name(MISS, k), n: cur[k] || 0, p: prev[k] || 0, max: max }; }).sort(function(a, b){ return b.n - a.n || b.p - a.p; });
  }
  function causeHtml(){
    var cs = causeData();
    if(!cs.length) return '<div class="tu-gb"><p class="tu-empty">No causes in ' + rangeLab() + '. Each touch-up’s “What was missed” fills this in.</p></div>';
    var up = cs.filter(function(c){ return c.n > c.p; }), drop = cs.slice().sort(function(a, b){ return (a.n - a.p) - (b.n - b.p); })[0];
    var say = (up.length === 0 ? 'No cause is going up.' : up.length === 1 ? up[0].name + ' is the only cause going up.' : up.slice(0, 2).map(function(c){ return c.name; }).join(' and ') + (up.length > 2 ? ' and others are' : ' are') + ' going up.') +
      (drop && drop.p - drop.n >= 2 ? ' ' + drop.name + ' fell from ' + drop.p + ' to ' + drop.n + '.' : '');
    return '<div class="tu-gb tu-causes">' + cs.map(function(c){
      var d = c.n - c.p;
      return '<div class="tu-cause"><span class="tu-cn">' + esc(c.name) + '</span><span class="tu-ctrack"><i style="width:' + (c.n / c.max * 100).toFixed(1) + '%"></i><u style="left:' + Math.min(99, c.p / c.max * 100).toFixed(1) + '%" title="' + c.p + ' the ' + esc(rangeLab()) + ' before"></u></span><b>' + c.n + '</b><span class="tu-cd ' + (d > 0 ? 'is-up' : d < 0 ? 'is-down' : '') + '">' + (d === 0 ? '0' : (d > 0 ? '+' : '−') + Math.abs(d)) + '</span></div>';
    }).join('') + '<p class="tu-say">' + esc(say) + '</p></div>';
  }

  // ---------- By Tech ----------
  function techData(){
    var P = period(), list = scoped().filter(function(r){ return between(r, P.a, P.b); }), ws = weeksBack(13), all = scoped();
    var groups = {};
    if(hub.techBy === 'crew') list.forEach(function(r){ var k = r.crewId || ''; (groups[k] = groups[k] || { id: k, name: k ? crewName(k) || k : 'No crew set', rows: [] }).rows.push(r); });
    else { var pm = people(list); Object.keys(pm).forEach(function(k){ groups[k] = pm[k]; }); }
    var out = Object.keys(groups).map(function(k){
      var g = groups[k], cc = causeCount(g.rows), crewsOf = {};
      g.rows.forEach(function(r){ if(r.crewId) crewsOf[r.crewId] = (crewsOf[r.crewId] || 0) + 1; });
      var crew = hub.techBy === 'crew' ? g.id : topKey(crewsOf), R = crew ? rev(P.a, P.b, crew) : 0;
      var mine = function(r){ return hub.techBy === 'crew' ? (r.crewId || '') === g.id : (r.crew || []).indexOf(g.id) >= 0; };
      return { id: g.id, name: g.name || 'Unknown', crew: hub.techBy === 'crew' ? '' : crewName(crew), n: g.rows.length, our: g.rows.filter(function(r){ return r.verdict === 'our'; }).length,
        rate: R > 0 ? g.rows.length / R * 1e4 : null, top: name(MISS, topKey(cc)) || '', spark: ws.map(function(w){ return all.filter(function(r){ return mine(r) && between(r, w.a, w.b); }).length; }) };
    }).sort(function(a, b){ return (b.rate || 0) - (a.rate || 0) || b.n - a.n || a.name.localeCompare(b.name); });
    return out;
  }
  function techHtml(){
    var T = techData(), maxR = Math.max.apply(null, T.map(function(t){ return t.rate || 0; }).concat([0.0001])), avgR = avg(T.filter(function(t){ return t.rate != null; }).map(function(t){ return t.rate; }));
    var maxS = Math.max.apply(null, [].concat.apply([1], T.map(function(t){ return t.spark; })));
    var who = hub.techBy === 'crew' ? 'Crew' : 'Tech';
    if(!T.length) return '<div class="tu-gb"><p class="tu-empty">No touch-ups in ' + rangeLab() + '. Pick the crew when you log one and they show here.</p></div>';
    var desk = '<div class="tu-tbl tu-tech-tbl"><div class="tu-th"><span>' + who + '</span><span>' + (hub.techBy === 'crew' ? '' : 'Crew') + '</span><span class="r">Touch-Ups</span><span class="r">Our misses</span><span>Per $10k produced</span><span>Top cause</span><span>13 weeks</span></div>' +
      T.map(function(t){
        return '<div class="tu-tr"><span class="tu-who">' + (hub.techBy === 'crew' ? '<i class="tu-gdot" style="background:var(--m-primary)"></i>' : av(t.name)) + '<b>' + esc(t.name) + '</b></span><span>' + esc(t.crew) + '</span><b class="r">' + t.n + '</b><span class="r">' + t.our + '</span>' +
          '<span class="tu-rate">' + (t.rate == null ? '<span class="tu-mute">No revenue</span>' : '<span class="tu-rtrack"><i class="' + (t.rate > avgR * 1.3 && T.length > 1 ? 'is-high' : '') + '" style="width:' + (t.rate / maxR * 100).toFixed(1) + '%"></i></span><b>' + num(t.rate, 2) + '</b>') + '</span>' +
          '<span>' + esc(t.top) + '</span><span class="tu-spark" aria-hidden="true">' + t.spark.map(function(v){ return '<i style="height:' + (3 + v / maxS * 17).toFixed(1) + 'px"></i>'; }).join('') + '</span></div>';
      }).join('') + '</div>';
    var shown = hub.techAll ? T : T.slice(0, 3);
    var phone = '<div class="tu-plist">' + shown.map(function(t){
      return '<div class="tu-prow">' + (hub.techBy === 'crew' ? '' : av(t.name, true)) + '<div class="tu-pm"><b>' + esc(t.name) + '</b><span>' + plural(t.n, 'touch-up', 'touch-ups') + (t.top ? ', ' + esc(t.top) : '') + '</span></div><b class="tu-pv">' + (t.rate == null ? t.n : num(t.rate, 2)) + '</b></div>';
    }).join('') + (T.length > 3 ? '<button type="button" class="tu-more" data-tu-techall>' + (hub.techAll ? 'Show fewer' : 'See All ' + T.length) + '</button>' : '') + '</div>';
    return desk + phone;
  }

  // ---------- Where Misses Cluster ----------
  function clusterData(){
    var P = period(), list = scoped().filter(function(r){ return between(r, P.a, P.b) && counts(r); });
    var byCrew = list.some(function(r){ return r.crewId; }), cols;
    if(byCrew){ var ids = {}; list.forEach(function(r){ ids[r.crewId || ''] = 1; }); cols = crews.filter(function(c){ return ids[c.id]; }).map(function(c){ return { id: c.id, name: c.name, kind: 'crew' }; }); Object.keys(ids).forEach(function(k){ if(k && !cols.some(function(c){ return c.id === k; })) cols.push({ id: k, name: k, kind: 'crew' }); }); if(ids['']) cols.push({ id: '', name: 'No crew', kind: 'crew' }); }
    else { var pm = people(list); cols = Object.keys(pm).map(function(k){ return { id: k, name: first(pm[k].name), full: pm[k].name, kind: 'tech', n: pm[k].rows.length }; }).sort(function(a, b){ return b.n - a.n; }).slice(0, 5); }
    var hit = function(r, c){ return c.kind === 'crew' ? (r.crewId || '') === c.id : (r.crew || []).indexOf(c.id) >= 0; };
    var causes = MISS.map(function(m){ return m[0]; }).filter(function(k){ return list.some(function(r){ return (r.miss || []).indexOf(k) >= 0; }); });
    var max = 0, best = null;
    var rowsOut = causes.map(function(k){
      var mine = list.filter(function(r){ return (r.miss || []).indexOf(k) >= 0; });
      var cells = cols.map(function(c){ var ids = mine.filter(function(r){ return hit(r, c); }).map(function(r){ return r.id; }); if(ids.length > max) max = ids.length; return { c: c, n: ids.length, ids: ids }; });
      cells.forEach(function(x){ if(!best || x.n > best.x.n) best = { k: k, x: x, tot: mine.length }; });
      return { k: k, cells: cells };
    });
    return { cols: cols, rows: rowsOut, max: max, best: best && best.x.n >= 2 ? best : null, byCrew: byCrew };
  }
  function clusterHtml(){
    var C = clusterData();
    if(!C.rows.length || !C.cols.length) return '<div class="tu-gb"><p class="tu-empty">No misses in ' + rangeLab() + '. When “Our miss” touch-ups pile up on one cause and one crew, it shows here.</p></div>';
    var g = 'grid-template-columns:minmax(96px,130px) repeat(' + C.cols.length + ',minmax(0,1fr))';
    var head = '<span></span>' + C.cols.map(function(c){ return '<span class="tu-hx">' + esc(c.name) + '</span>'; }).join('');
    var body = C.rows.map(function(r){
      return '<span class="tu-hn">' + esc(name(MISS, r.k)) + '</span>' + r.cells.map(function(x){
        var a = x.n / Math.max(1, C.max), top = C.best && x === C.best.x;
        return '<span class="tu-hc' + (x.n ? '' : ' is-zero') + (a > .5 ? ' is-dark' : '') + (top ? ' is-top' : '') + '" style="--a:' + (x.n ? (0.14 + a * 0.8).toFixed(2) : 0) + '" title="' + esc(name(MISS, r.k) + ', ' + x.c.name + ': ' + x.n) + '">' + (x.n || '') + '</span>';
      }).join('');
    }).join('');
    var B = C.best, say = B ? B.x.c.name + ' has ' + B.x.n + ' of the ' + B.tot + ' ' + lc(name(MISS, B.k)) + ' misses.' : 'No cause stands out on one ' + (C.byCrew ? 'crew' : 'tech') + ' yet.';
    return '<div class="tu-gb"><div class="tu-heat" style="' + g + '">' + head + body + '</div><div class="tu-heatf"><span>' + esc(say) + '</span>' +
      (B ? '<button type="button" class="tu-sbtn" data-tu-cluster>Open a problem</button>' : '') + '</div></div>';
  }

  // ---------- Open Touch-Ups ----------
  function openList(){
    var list = scoped(), P = period();
    list = list.filter(function(r){ var s = st(r); return filter === 'open' ? s !== 'fixed' : filter === 'date' ? s === 'open' : filter === 'fixed' ? s === 'fixed' && (!r.fixedOn || r.fixedOn >= P.a) : s === filter; });
    return sorted(list);
  }
  function statusLab(r){ var s = st(r); return s === 'fixed' ? lab('Fixed', 'is-ok') : late(r) ? lab('Overdue', 'is-bad') : s === 'open' ? lab('Needs a date', 'is-warn') : lab('Scheduled', 'is-info'); }
  function verdictLab(r){ return r.verdict === 'our' ? lab('Our miss', 'is-info') : r.verdict === 'not' ? lab('Not our fault') : r.verdict === 'good' ? lab('Goodwill', 'is-ok') : lab('Needs verdict', 'is-warn'); }
  function ago(k){ var d = daysAgo(k); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d + ' days ago'; }
  function openHtml(){
    var list = openList();
    var none = { open: ['Nothing open', 'Every touch-up has been fixed.'], date: ['Nothing waiting for a date', 'Touch-ups move to Scheduled once they have a date.'], scheduled: ['Nothing scheduled', 'Set a date on a touch-up and it shows here.'], fixed: ['Nothing fixed in ' + rangeLab(), 'Fixed touch-ups show here.'] }[filter];
    if(!list.length) return '<div class="tu-gb tu-none"><b>' + esc(none[0]) + '</b><p>' + esc(none[1]) + '</p></div>';
    var desk = '<div class="tu-tbl tu-open-tbl"><div class="tu-th"><span>Customer</span><span class="tu-c-addr">Address</span><span>Cause</span><span class="tu-c-crew">Crew</span><span>Status</span><span>Return visit</span><span>Verdict</span></div>' +
      list.map(function(r){
        var s = st(r), date = s === 'fixed' ? (r.fixedOn ? fmtDate(r.fixedOn) : 'Fixed') : r.schedDate ? fmtDate(r.schedDate) : 'No date';
        return '<button type="button" class="tu-tr" data-tu-open="' + esc(r.id) + '"><span class="tu-cust"><b>' + esc(r.customer || 'Touch-Up') + '</b><small>' + esc([name(SRC, r.source), ago(reportedOn(r))].filter(Boolean).join(', ')) + '</small><small class="tu-c-addr2">' + esc(r.address || '') + '</small></span>' +
          '<span class="tu-c-addr">' + esc(r.address || '') + '</span><span class="tu-labs">' + (r.miss || []).slice(0, 2).map(function(k){ return lab(name(MISS, k) || k); }).join('') + '</span>' +
          '<span class="tu-c-crew">' + avs(r) + '</span><span>' + statusLab(r) + '</span><span class="tu-date' + (s === 'open' ? ' is-none' : '') + '">' + esc(date) + '</span><span>' + verdictLab(r) + '</span></button>';
      }).join('') + '</div>';
    return desk + '<div class="tu-list tu-plist-open">' + list.map(rowHtml).join('') + '</div>';
  }

  // ---------- Repeat Homes ----------
  function repeatData(){
    var since = addDays(today(), -364), g = {};
    scoped().filter(function(r){ return reportedOn(r) >= since && r.address; }).forEach(function(r){ var k = normAddr(r.address); if(k) (g[k] = g[k] || []).push(r); });
    return Object.keys(g).filter(function(k){ return g[k].length > 1; }).map(function(k){
      var l = g[k], cc = causeCount(l), same = Object.keys(cc).filter(function(c){ return cc[c] > 1; });
      var cs = Object.keys(cc).sort(function(a, b){ return cc[b] - cc[a]; }).map(function(c){ return lc(name(MISS, c)) + (cc[c] > 1 ? ' twice' : ''); });
      var cw = {}; l.forEach(function(r){ var n = r.crewId ? crewName(r.crewId) : ''; if(n) cw[n] = 1; });
      var cn = Object.keys(cw), crewTx = cn.length ? (cn.length > 1 ? 'Crews ' + cn.join(' and ') : cn[0]) : '';
      var tx = cs.join(', '); tx = tx.charAt(0).toUpperCase() + tx.slice(1);
      return { addr: l.slice().sort(function(a, b){ return reportedOn(b).localeCompare(reportedOn(a)); })[0].address, n: l.length, same: same, causes: tx, crew: crewTx, rows: l, open: l.some(function(r){ return st(r) !== 'fixed'; }) };
    }).sort(function(a, b){ return b.n - a.n || (b.same.length - a.same.length); });
  }
  function repeatHtml(R){
    if(!R.length) return '<div class="tu-gb"><p class="tu-empty">No home has needed a second touch-up in 12 months.</p></div>';
    return '<div class="tu-tbl tu-rep-tbl"><div class="tu-th"><span>Home</span><span class="r">Visits</span></div>' + R.slice(0, 6).map(function(h){
      return '<div class="tu-tr"><span class="tu-home-c"><b>' + esc(h.addr) + '</b><span>' + (h.same.length ? lab('Same cause twice', 'is-bad') : '') + '<small>' + esc([h.causes, h.crew].filter(Boolean).join(', ')) + '</small></span></span><b class="r tu-big">' + h.n + '</b></div>';
    }).join('') + '</div><p class="tu-say tu-pad">Add a note in ServiceMinder so the next crew knows what went wrong last time.</p>';
  }

  // ---------- Patterns to Look At ----------
  function openProblemFor(cause, crew, tech){ return problems.some(function(p){ return (p.status === 'investigating' || p.status === 'measuring') && (p.cause || '') === (cause || '') && (p.scope_crew || '') === (crew || '') && (p.scope_tech || '') === (tech || ''); }); }
  function patterns(){
    var out = [], t0 = today(), a6 = addDays(t0, -41), p6a = addDays(t0, -83), p6b = addDays(t0, -42), list = rows.filter(counts);
    var recent = list.filter(function(r){ return reportedOn(r) >= a6; }), before = list.filter(function(r){ var k = reportedOn(r); return k >= p6a && k <= p6b; });
    var hasMiss = function(k){ return function(r){ return (r.miss || []).indexOf(k) >= 0; }; };
    // 1. a cause going up on one crew (or overall when crews aren't set)
    var scopes = crews.length && rows.some(function(r){ return r.crewId; }) ? crews.map(function(c){ return { id: c.id, name: c.name }; }) : [{ id: '', name: '' }];
    scopes.forEach(function(sc){
      MISS.forEach(function(m){
        var inS = function(r){ return !sc.id || r.crewId === sc.id; };
        var L = recent.filter(inS).filter(hasMiss(m[0])), Pn = before.filter(inS).filter(hasMiss(m[0])).length;
        if(L.length >= 3 && L.length >= 2 * Pn + 1 && !openProblemFor(m[0], sc.id, '')){
          var pm = people(L), all = Object.keys(pm).filter(function(k){ return pm[k].rows.length === L.length; }).map(function(k){ return first(pm[k].name); });
          out.push({ key: 'up:' + m[0] + ':' + sc.id, tone: 'bad', title: m[1] + (sc.id ? ' up on ' + sc.name : ' going up'),
            body: L.length + ' in the last 6 weeks, from ' + Pn + ' in the 6 before.' + (all.length && all.length <= 3 ? ' ' + all.join(' and ') + (all.length > 1 ? ' were' : ' was') + ' on all ' + L.length + '.' : ''),
            pre: { title: m[1] + (sc.id ? ' on ' + sc.name : ''), cause: m[0], scope_crew: sc.id, link: L.map(function(r){ return r.id; }) }, score: L.length - Pn + 10 });
        }
      });
    });
    // 2. a home that keeps coming back
    repeatData().forEach(function(h){
      if(h.n >= 3 || (h.open && h.same.length)){
        var nodate = h.rows.some(function(r){ return st(r) === 'open'; });
        out.push({ key: 'home:' + normAddr(h.addr), tone: 'warn', title: h.addr + ' keeps coming back',
          body: h.n + ' visits in 12 months' + (h.same.length ? ', ' + lc(name(MISS, h.same[0])) + ' ' + (h.rows.filter(hasMiss(h.same[0])).length === 2 ? 'twice' : h.rows.filter(hasMiss(h.same[0])).length + ' times') : '') + '.' + (h.open ? ' Open now' + (nodate ? ' with no date.' : '.') : ''),
          pre: { title: 'Repeat visits at ' + h.addr, cause: h.same[0] || '', link: h.rows.map(function(r){ return r.id; }) }, score: h.n + 5 });
      }
    });
    // 3. one tech getting more lately
    var pr = people(recent), pb = people(before);
    Object.keys(pr).forEach(function(id){
      var L = pr[id].rows.length, Pn = pb[id] ? pb[id].rows.length : 0;
      if(L >= 3 && L >= 2 * Pn + 1 && !openProblemFor('', '', id)){
        var top = topKey(causeCount(pr[id].rows));
        out.push({ key: 'tech:' + id, tone: 'bad', title: first(pr[id].name) + ' has more touch-ups lately', body: L + ' in the last 6 weeks, from ' + Pn + ' in the 6 before.' + (top ? ' Most often ' + lc(name(MISS, top)) + '.' : ''),
          pre: { title: 'Touch-Ups on ' + first(pr[id].name) + '’s jobs', cause: '', scope_tech: id, link: pr[id].rows.map(function(r){ return r.id; }) }, score: L - Pn + 4 });
      }
    });
    // 4. a cause bunched on one weekday
    var since = addDays(t0, -89), DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    MISS.forEach(function(m){
      var L = list.filter(function(r){ return reportedOn(r) >= since; }).filter(hasMiss(m[0]));
      if(L.length < 5) return;
      var wd = {}; L.forEach(function(r){ var k = /^\d{4}-\d{2}-\d{2}$/.test(r.jobDate || '') ? r.jobDate : reportedOn(r); var d = new Date(k + 'T12:00:00').getDay(); (wd[d] = wd[d] || []).push(r); });
      var d = topKey(Object.keys(wd).reduce(function(o, k){ o[k] = wd[k].length; return o; }, {}));
      if(d !== '' && wd[d].length / L.length >= 0.5){
        out.push({ key: 'day:' + m[0] + ':' + d, tone: 'warn', title: m[1] + ' cluster on ' + DAYS[d] + ' jobs', body: wd[d].length + ' of ' + L.length + ' ' + lc(m[1]) + ' in 90 days were on ' + DAYS[d] + ' jobs.',
          pre: { title: m[1] + ' on ' + DAYS[d] + ' jobs', cause: m[0], link: wd[d].map(function(r){ return r.id; }) }, score: wd[d].length });
      }
    });
    var gone = dismissed();
    return out.filter(function(p){ return gone.indexOf(p.key) < 0; }).sort(function(a, b){ return b.score - a.score; });
  }
  function patternsHtml(list){
    if(!list.length) return '';
    return '<div class="tu-pats">' + list.slice(0, 3).map(function(p, i){
      return '<div class="tu-pat is-' + p.tone + '"><i class="tu-gdot"></i><div><b>' + esc(p.title) + '</b><p>' + esc(p.body) + '</p><div class="tu-pat-a"><button type="button" class="tu-sbtn is-pri" data-tu-pat="' + i + '">Open a problem</button><button type="button" class="tu-sbtn is-quiet" data-tu-dismiss="' + esc(p.key) + '">Dismiss</button></div></div></div>';
    }).join('') + '</div>';
  }

  // ---------- Problems and Fixes ----------
  function matches(p, r){ return (!p.cause || (r.miss || []).indexOf(p.cause) >= 0) && (!p.scope_crew || r.crewId === p.scope_crew) && (!p.scope_tech || (r.crew || []).indexOf(p.scope_tech) >= 0); }
  function probStats(p){
    var t0 = today(), fd = String(p.fix_date || '').slice(0, 10), m = rows.filter(function(r){ return matches(p, r); });
    var cnt = function(a, b){ return m.filter(function(r){ return between(r, a, b); }).length; };
    var b, a, al;
    if(fd && fd <= t0){ b = cnt(addDays(fd, -56), addDays(fd, -1)) / 8; a = cnt(fd, t0) / Math.max(1, days(fd, t0) / 7); al = 'After'; }
    else { b = cnt(addDays(t0, -111), addDays(t0, -56)) / 8; a = cnt(addDays(t0, -55), t0) / 8; al = 'Now'; }
    var linked = rows.filter(function(r){ return r.problemId === p.id; }).length;
    var d = b > 0 ? Math.round((a - b) / b * 100) : null;
    var dt = d == null ? (a > 0 ? 'New' : 'None yet') : d === 0 ? 'No change' : (d < 0 ? 'Down ' : 'Up ') + Math.abs(d) + '%';
    var since = fd ? days(fd, t0) : 0;
    var note = p.status === 'investigating' ? (fd ? 'Fix starts ' + shortDate(fd) : 'No fix yet') : p.status === 'measuring' ? (p.review_date ? 'Review ' + shortDate(String(p.review_date).slice(0, 10)) : fd ? Math.min(6, Math.max(0, Math.floor(since / 7))) + ' of 6 weeks' : 'Set a fix date') :
      (p.result_note || (p.review_date ? 'Reviewed ' + shortDate(String(p.review_date).slice(0, 10)) : ''));
    return { b: b, a: a, al: al, d: d, dt: dt, linked: linked || m.length, note: note, max: Math.max(a, b, 0.01) };
  }
  function probList(){ return problems.filter(function(p){ return hub.probF === 'all' ? true : hub.probF === 'done' ? (p.status === 'worked' || p.status === 'didnt_work') : p.status === hub.probF; }); }
  function problemsHtml(pats){
    var list = probList();
    var tableRows = list.map(function(p){
      var S = probStats(p), sl = PSTAT[p.status] || PSTAT.investigating, fd = String(p.fix_date || '').slice(0, 10);
      var bar = function(l, v, cls){ return '<div class="tu-ba"><span>' + l + '</span><span class="tu-rtrack"><i class="' + cls + '" style="width:' + (v / S.max * 100).toFixed(1) + '%"></i></span><b>' + num(v, 2) + '</b></div>'; };
      var scope = [p.cause ? name(MISS, p.cause) : '', p.scope_crew ? crewName(p.scope_crew) || p.scope_crew : '', p.scope_tech ? (people(rows)[p.scope_tech] || {}).name || '' : ''].filter(Boolean);
      return '<button type="button" class="tu-tr tu-prob" data-tu-prob="' + esc(p.id) + '"><span class="tu-pt"><span class="tu-ptl"><b>' + esc(p.title) + '</b>' + scope.map(function(x){ return lab(x); }).join('') + '<small>' + plural(S.linked, 'touch-up', 'touch-ups') + '</small></span>' +
        '<span class="tu-why"><b>Why: </b>' + esc(p.why || 'Not found yet.') + '</span><span class="tu-why"><b>Fix: </b>' + esc(p.fix || 'Not set') + '</span></span>' +
        '<span class="tu-who">' + (p.owner_name ? av(p.owner_name) : '') + '<span><b>' + esc(p.owner_name || 'No owner') + '</b><small>' + esc(fd ? 'Since ' + shortDate(fd) : 'Opened ' + shortDate(String(p.created_at || today()).slice(0, 10))) + '</small></span></span>' +
        '<span class="tu-bas">' + bar('Before', S.b, 'is-neu') + bar(S.al, S.a, S.a > S.b ? 'is-high' : '') + '<span>a week, <b class="' + (S.d == null ? '' : S.d > 0 ? 'is-up' : S.d < 0 ? 'is-down' : '') + '">' + esc(S.dt) + '</b></span></span>' +
        '<span class="tu-res">' + lab(sl[0], sl[1]) + '<small>' + esc(S.note) + '</small></span>' +
        '<span class="tu-pcard"><span class="tu-pch"><b>' + esc(p.title) + '</b>' + lab(sl[0], sl[1]) + '</span><span class="tu-why"><b>Fix: </b>' + esc(p.fix || 'Not set yet.') + '</span><span class="tu-pba">' + num(S.b, 2) + ic('chevron-right', 16) + '<b>' + num(S.a, 2) + '</b> a week <b class="' + (S.d == null ? '' : S.d > 0 ? 'is-up' : S.d < 0 ? 'is-down' : '') + '">' + esc(S.dt) + '</b></span></span></button>';
    }).join('');
    var counts_ = { all: problems.length };
    var tabs = seg('probf', [['all', 'All'], ['investigating', 'Investigating'], ['measuring', 'Measuring'], ['done', 'Done']], hub.probF, 'Filter problems', true);
    var empty = problems.length ? '<div class="tu-gb tu-none"><b>None here</b><p>No problems with that result.</p></div>'
      : '<div class="tu-gb tu-none"><b>No problems logged yet</b><p>When a pattern shows up, open a problem: say why it happens, the fix you’re trying and who owns it. The weekly rate before and after the fix tells you if it worked.</p></div>';
    return grp({ title: 'Problems and fixes', dot: '#579bfc', n: counts_.all, sub: 'Before is the 8 weeks ahead of the fix', pane: 'problems', cls: 'tu-a-prob',
      tools: tabs + '<button type="button" class="btn-primary tu-log is-sm" data-tu-newprob>' + ic('plus', 18) + '<span>Log a problem</span></button>',
      body: (pats.length ? '<div class="tu-pats-h">Patterns to Look At</div>' + patternsHtml(pats) : '') +
        (list.length ? '<div class="tu-tbl tu-prob-tbl"><div class="tu-th"><span>Problem, why and fix</span><span>Owner</span><span>Rate before and after</span><span>Result</span></div>' + tableRows + '</div>' : empty) +
        '<button type="button" class="btn-secondary tu-log-p" data-tu-newprob>' + ic('plus', 18) + '<span>Log a problem</span></button>' });
  }

  // ---------- the hub ----------
  function kpiCardHtml(K){
    var cell = function(l, v, sub, cls){ return '<div class="tu-kpi"><span>' + esc(l) + '</span><b>' + v + '</b><small class="' + (cls || '') + '">' + esc(sub) + '</small></div>'; };
    var d = K.prev ? K.n - K.prev : 0;
    return '<section class="tu-kpis" aria-label="Last ' + esc(rangeLab()) + '" data-tu-pane="overview">' +
      cell('Touch-Ups', K.n, K.prev ? 'From ' + K.prev : 'In ' + rangeLab(), d < 0 ? 'is-down' : d > 0 ? 'is-up' : '') +
      (K.per != null ? cell('Per $10k', num(K.per, 2), K.perPrev != null ? 'Was ' + num(K.perPrev, 2) : 'Produced', K.perPrev != null && K.per < K.perPrev ? 'is-down' : K.perPrev != null && K.per > K.perPrev ? 'is-up' : '') : cell('Our misses', K.our, K.n ? Math.round(K.our / K.n * 100) + '% of them' : 'None', '')) +
      cell('Days to fix', K.fix == null ? '–' : num(K.fix, 1), K.fix == null ? 'Nothing fixed yet' : 'Average, report to fix', '') + '</section>';
  }
  function teachHtml(){
    var bars = [3, 5, 2, 4, 6, 3, 4, 2, 5, 3, 2, 4, 3, 1, 2, 3].map(function(v){ return '<i style="height:' + (v * 14) + '%"></i>'; }).join('');
    var step = function(icn, t, s){ return '<li><span class="tu-teach-i">' + ic(icn, 20) + '</span><span><b>' + t + '</b><small>' + s + '</small></span></li>'; };
    return '<section class="tu-grp tu-teach" aria-label="How Touch-Ups work"><div class="tu-teach-in"><div class="tu-teach-tx"><h3 class="tu-teach-h">Every return visit, in one place</h3>' +
      '<p>Log a touch-up whenever the call center, a text, an email or a customer reports a miss. Give it a verdict and a return date, and mark it fixed when the crew has been back.</p><ul>' +
      step('calendar-event', 'Touch-Ups by Week', 'Split into our miss, not our fault and goodwill, with the cost of each return visit.') +
      step('users', 'Causes, crews and repeat homes', 'Which misses keep coming back, on which crew, and the homes that needed a second visit.') +
      step('activity', 'Problems and fixes', 'Name a problem, try a fix, and see the weekly rate before and after.') +
      '</ul><button type="button" class="btn-primary tu-log" data-tu-new>' + ic('plus', 20) + '<span>Log a touch-up</span></button></div>' +
      '<div class="tu-ghost" aria-hidden="true"><div class="tu-ghost-b">' + bars + '</div><span>Your weekly chart fills in here</span></div></div></section>';
  }
  function hubHtml(){
    var K = kpis(), pats = patterns(), R = repeatData(), nOpen = scoped().filter(function(r){ return st(r) !== 'fixed'; }).length;
    var head = '<div class="tu-desk-head">' + headHtml(K) + (rows.length ? toolsHtml(K) : '') + '</div>';
    if(!rows.length) return head + '<div class="tu-hub is-empty">' + teachHtml() + (problems.length ? problemsHtml([]) : '') + '</div>';
    var ptabs = '<div class="tu-ptabs" role="tablist" aria-label="Show">' + [['overview', 'Overview', ''], ['open', 'Open', nOpen], ['problems', 'Problems', problems.length]].map(function(t){
      var on = hub.pane === t[0]; return '<button type="button" role="tab" aria-selected="' + on + '" data-tu-pane-b="' + t[0] + '">' + t[1] + (t[2] ? ' <span class="tu-ptn">' + t[2] + '</span>' : '') + '</button>'; }).join('') + '</div>';
    // Phones: the period, crew and labor-rate controls fold behind one line that says what's showing, so the
    // numbers come first. It stays open across redraws while you change them.
    var crewName = hub.crew ? ((crews.filter(function(c){ return c.id === hub.crew; })[0] || {}).name || 'One crew') : 'All crews';
    var filtSay = rangeLab() + ', ' + crewName.toLowerCase().replace(/^all crews$/, 'all crews') + (hub.our ? ', our misses' : '');
    var phoneTools = '<details class="tu-ptools tu-filt" data-tu-pane="overview"' + (window.__tuFiltOpen ? ' open' : '') + ' ontoggle="window.__tuFiltOpen=this.open">' +
      '<summary><span>Showing</span><b>' + esc(filtSay) + '</b>' + ic('chevron-down', 18) + '</summary><div class="tu-filt-b">' + seg('range', RANGES, hub.range, 'Range') + toolsHtml(K) + '</div></details>';
    var openTabs = seg('filter', [['open', 'Open'], ['date', 'No date'], ['scheduled', 'Scheduled'], ['fixed', 'Fixed']], filter, 'Show', true);
    return head + ptabs + '<div class="tu-hub" data-pane="' + hub.pane + '">' + phoneTools + kpiCardHtml(K) +
      grp({ title: 'Touch-Ups by Week', dot: '#579bfc', n: K.n, sub: 'In ' + rangeLab() + ', 26 weeks shown', pane: 'overview', cls: 'tu-a-week',
        tools: seg('measure', [['count', 'Count'], ['per', 'Per $10k'], ['cost', 'Cost']], hub.measure, 'Measure'),
        body: '<div class="tu-gb"><div class="tu-only-desk">' + chartHtml(26) + '</div><div class="tu-only-phone">' + chartHtml(13, true) + '</div></div>' }) +
      grp({ title: 'By cause', dot: '#fdab3d', n: causeData().length, sub: 'Tick is the ' + rangeLab() + ' before', pane: 'overview', cls: 'tu-a-cause', body: causeHtml() }) +
      grp({ title: 'Open Touch-Ups', dot: '#df2f4a', n: nOpen, sub: 'Oldest first, overdue on top', pane: 'open', cls: 'tu-a-open', tools: openTabs, body: openHtml() }) +
      grp({ title: 'By tech', dot: '#00c875', n: techData().length, sub: 'Everyone on the crew shares a touch-up. Per $10k uses the crew’s produced revenue.', pane: 'overview', cls: 'tu-a-tech',
        tools: seg('techby', [['tech', 'Tech'], ['crew', 'Crew']], hub.techBy, 'Group by'), body: techHtml() }) +
      grp({ title: 'Where misses cluster', dot: '#0074ba', sub: 'Our misses by cause and crew, no verdict yet counts too', cls: 'tu-a-clu', body: clusterHtml() }) +
      grp({ title: 'Repeat homes', dot: '#fdab3d', n: R.length, sub: 'More than one touch-up in 12 months', pane: 'overview', cls: 'tu-a-rep', body: repeatHtml(R) }) +
      problemsHtml(pats) + '</div>';
  }

  // ---------- painting ----------
  function paintStatus(){
    if(reactOn()){ changed(); return; }
    var box = $('touchups-root'); if(!box || loaded) return;
    var err = !loading && loadErr;
    var hero = window.hqHero ? (err
      ? hqHero({ icon: 'squeegee', title: 'Touch-Ups', sub: 'Not loaded', cls: 'pgx-tu', body: '<div class="pgh-big tu-calm">Couldn’t Load Touch-Ups</div><p class="pgh-sub">' + esc(loadErr) + '</p><button type="button" class="pgh-btn" data-tu-retry>' + ic('refresh', 20) + '<span>Try again</span></button>' })
      : hqHero({ icon: 'squeegee', title: 'Touch-Ups', sub: 'Loading…', cls: 'pgx-tu', body: '<p class="pgh-sub" role="status">Loading touch-ups…</p>' })) : '';
    box.innerHTML = '<div class="tu-page">' + hero + (err ? '<section class="tu-card tu-state" role="alert"><b>Couldn’t Load Touch-Ups</b><p>' + esc(loadErr) + '</p><button type="button" class="btn-secondary" data-tu-retry>Try again</button></section>'
      : '<section class="tu-card m-skel-card tu-state" aria-busy="true"><span class="m-skel m-skel-line" style="width:40%"></span><span class="m-skel m-skel-block"></span></section>') + '</div>';
  }
  function render(){
    if(reactOn()){ changed(); return; }
    var box = $('touchups-root'); if(!box || !loaded) return;
    var y = window.scrollY;
    box.innerHTML = isMgr() ? '<div class="tu-page is-mgr">' + heroHtml() + hubHtml() + '</div>' : '<div class="tu-page">' + heroHtml() + listHtml() + '</div>';
    if(Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
  }
  function paint(){ render(); navCount(); }
  function navCount(){
    if(!window.hhNavCount) return;
    var n = isMgr() ? rows.filter(function(r){ return st(r) === 'open'; }).length : rows.filter(function(r){ return mine(r) && st(r) !== 'fixed'; }).length;
    try{ window.hhNavCount('touchups', n); }catch(e){}
  }
  // ---------- one touch-up ----------
  function openOne(r){
    if(ui()){ if(r) ui().open(r.id); return; }
    if(!window.hhSheet || !r) return;
    var mgr = isMgr(), s = st(r), body = document.createElement('div'); body.className = 'tu-detail'; wireDates(body);
    var step = function(lab, cls){ return '<div class="' + cls + '"><i></i>' + esc(lab) + '</div>'; };
    var src = name(SRC, r.source);
    body.innerHTML = '<div class="tu-dh"><div><h3>' + esc(r.customer || 'Touch-Up') + '</h3>' + (r.address ? '<p>' + esc(r.address) + '</p>' : '') + (r.issue ? '<p>' + esc(r.issue) + '</p>' : '') + '</div>' + (late(r) ? '<span class="tu-tag is-bad">Overdue</span>' : '') + '</div>' +
      '<div class="tu-steps">' + step('Reported ' + fmtDate(reportedOn(r)), 'is-done') + step(s === 'open' ? 'Schedule' : 'Scheduled' + (r.schedDate ? ' ' + fmtDate(r.schedDate) : ''), s === 'open' ? 'is-now' : 'is-done') + step(s === 'fixed' ? 'Fixed' + (r.fixedOn ? ' ' + fmtDate(r.fixedOn) : '') : 'Fixed', s === 'fixed' ? 'is-done' : s === 'scheduled' ? 'is-now' : '') + '</div>' +
      '<div class="tu-rt">' + missTags(r) + '</div>' +
      '<dl class="tu-kv">' + (src ? '<dt>Came in by</dt><dd>' + esc(src) + '</dd>' : '') + (r.smJob ? '<dt>ServiceMinder</dt><dd>' + esc(r.smJob) + '</dd>' : '') +
        (r.jobDate ? '<dt>Original job</dt><dd>' + esc(fmtDate(r.jobDate)) + '</dd>' : '') + '<dt>Crew</dt><dd>' + esc((r.crewNames || []).join(', ') || 'Not set') + '</dd>' +
        (r.byName && mgr ? '<dt>Logged by</dt><dd>' + esc(r.byName) + '</dd>' : '') +
        ((r.photos || []).length ? '<dt>Photos</dt><dd>' + r.photos.map(function(p, i){ return '<button type="button" class="tu-link" data-tu-photo="' + esc(p) + '">Photo ' + (i + 1) + '</button>'; }).join(' ') + '</dd>' : '') + '</dl>' +
      (mgr ? '<div class="tu-form"><div class="tu-lab" id="tu-v-lab">Verdict <small>Only “Our miss” costs the crew the +5 no touch-ups bonus.</small></div><div class="m3-chips" role="radiogroup" aria-labelledby="tu-v-lab">' + VERDICT.map(function(v){ return '<button type="button" class="m3-chip" role="radio" data-tu-v="' + v[0] + '" aria-checked="' + (r.verdict === v[0]) + '">' + v[1] + '</button>'; }).join('') + '</div>' +
        (s !== 'fixed' ? '<div class="tu-two">' + dateField('tu-sched', 'Return visit', r.schedDate || '', 'Pick a day', { min: today() }) + '<label class="m3-field"><span>Who’s going (optional)</span><select id="tu-who"><option value="">Not set</option></select></label></div>' + calBox('tu-sched') : '') + extraFields(r) + '</div>'
        : '<p class="tu-quiet">' + (r.verdict === 'not' || r.verdict === 'good' ? 'This one doesn’t count against your bonus.' : r.verdict === 'our' ? 'Marked “Our miss”, so it counts against the +5 for that week.' : 'A manager hasn’t given a verdict yet.') + '</p>');
    body.addEventListener('click', function(e){
      var p = e.target.closest('[data-tu-photo]'); if(p){ HubDB.fileUrl(BUCKET, p.getAttribute('data-tu-photo')).then(function(u){ if(u) window.open(u, '_blank', 'noopener'); else snack('That photo couldn’t be opened.', { kind: 'error' }); }); return; }
      var v = e.target.closest('[data-tu-v]'); if(v){ var on = v.getAttribute('aria-checked') !== 'true'; body.querySelectorAll('[data-tu-v]').forEach(function(x){ x.setAttribute('aria-checked', String(x === v && on)); }); }
    });
    if(mgr && s !== 'fixed') staff().then(function(list){ var sel = body.querySelector('#tu-who'); if(!sel) return; list.forEach(function(p){ var o = document.createElement('option'); o.value = p.display_name || ''; o.textContent = p.display_name || p.email; if(p.display_name && p.display_name === r.schedWho) o.selected = true; sel.appendChild(o); }); });
    function picked(){ var b = body.querySelector('[data-tu-v][aria-checked="true"]'); return b ? b.getAttribute('data-tu-v') : ''; }
    function saveDetail(fix){
      var ch = Object.assign({ verdict: picked() }, extraValues(body));
      if(ch.bad){ snack(ch.bad, { kind: 'error' }); return Promise.resolve(false); }
      var d = body.querySelector('#tu-sched'), w = body.querySelector('#tu-who');
      if(d){ ch.schedDate = d.value; ch.schedWho = w ? w.value : ''; if(s !== 'fixed') ch.status = d.value ? 'scheduled' : 'open'; }
      if(fix){ ch.status = 'fixed'; ch.fixedOn = today(); ch.fixedBy = (w && w.value) || r.schedWho || myName(); }
      return save(r, ch).then(function(){ snack(fix ? 'Marked fixed' : ch.status === 'scheduled' && s === 'open' ? 'Scheduled for ' + fmtDate(ch.schedDate) : 'Touch-up saved'); return true; })
        .catch(function(e){ snack('Couldn’t save: ' + errText(e), { kind: 'error' }); return false; });
    }
    var actions = !mgr ? [{ label: 'Close', kind: 'text', run: function(){} }]
      : s === 'fixed' ? [{ label: 'Delete', kind: 'text', run: function(){ remove(r, sheet); return false; } }, { label: 'Reopen', kind: 'outlined', run: function(){ return save(r, { status: r.schedDate ? 'scheduled' : 'open', fixedOn: '', fixedBy: '' }).then(function(){ snack('Reopened'); return true; }); } }, { label: 'Save', kind: 'filled', run: function(){ return saveDetail(false); } }]
      : [{ label: 'Delete', kind: 'text', run: function(){ remove(r, sheet); return false; } }, { label: 'Mark fixed', kind: 'outlined', run: function(){ return saveDetail(true); } }, { label: 'Save', kind: 'filled', run: function(){ return saveDetail(false); } }];
    var sheet = window.hhSheet({ title: 'Touch-Up', body: body, wide: 520, actions: actions });
  }
  // Manager-only fields on one touch-up: the crew (team) it was, the cost of the return visit, the problem it belongs to.
  function extraFields(r){
    var cost = laborRate ? ' <small>At ' + money(laborRate) + ' an hour' + (hasCost(r) ? ', this one cost ' + money(costOf(r)) : '') + '.</small>' : ' <small>Set a labor rate on the page to turn time into dollars.</small>';
    return (crews.length ? selectHtml('tu-crewid', 'Crew', [['', 'Not set']].concat(crews.map(function(c){ return [c.id, c.name]; })), r.crewId) : '') +
      '<div class="tu-lab">Cost of the return visit' + cost + '</div><div class="tu-three">' +
      '<label class="m3-field"><span>Minutes</span><input id="tu-cmin" type="number" inputmode="numeric" min="0" max="1440" step="5" value="' + esc(r.costMin || '') + '" placeholder="On site"></label>' +
      '<label class="m3-field"><span>People</span><input id="tu-cppl" type="number" inputmode="numeric" min="0" max="20" step="1" value="' + esc(r.costPeople || '') + '" placeholder="Sent"></label>' +
      '<label class="m3-field"><span>Refund or credit</span><input id="tu-cref" type="number" inputmode="decimal" min="0" max="100000" step="1" value="' + esc(r.costRefund || '') + '" placeholder="Dollars"></label></div>' +
      (problems.length ? selectHtml('tu-prob', 'Problem', [['', 'Not linked']].concat(problems.map(function(p){ return [p.id, p.title]; })), r.problemId) : '');
  }
  function extraValues(body){
    var o = {}, n = function(id, max){ var el = body.querySelector('#' + id); if(!el) return undefined; var v = el.value.trim(); if(v === '') return ''; var x = Number(v); if(!isFinite(x) || x < 0 || x > max){ o.bad = 'Check the cost numbers.'; return ''; } return x; };
    var c = body.querySelector('#tu-crewid'); if(c) o.crewId = c.value;
    var m = n('tu-cmin', 1440), pp = n('tu-cppl', 20), f = n('tu-cref', 100000);
    if(m !== undefined){ o.costMin = m; o.costPeople = pp; o.costRefund = f; }
    var pr = body.querySelector('#tu-prob'); if(pr) o.problemId = pr.value;
    if(!o.bad) delete o.bad;
    return o;
  }
  async function remove(r, sheet){
    var ok = window.hqConfirm ? await window.hqConfirm('Delete this touch-up?\n\n' + (r.customer || '')) : window.confirm('Delete this touch-up?');
    if(!ok) return;
    try{ await removeNow(r); }catch(e){ snack('Couldn’t delete: ' + errText(e), { kind: 'error' }); return; }
    if(sheet) sheet.close(); snack('Touch-up deleted');
  }
  async function removeNow(r){
    var res = await db().from('hub_callbacks').delete().eq('id', r.id);
    if(res.error) throw res.error;
    rows = rows.filter(function(x){ return x !== r; }); paint();
  }


  // ---------- date fields: the app's own month calendar (js/hq-datepick.js), not the browser's ----------
  // A read-only field shows the day; the chosen YYYY-MM-DD sits in a hidden input with the field's id, so .value works as before.
  function dateField(id, label, val, ph, lim){
    return '<label class="m3-field tu-datef"><span>' + esc(label) + '</span><input type="text" readonly id="' + id + '-show" data-tu-date="' + id + '" value="' + esc(val ? fmtLong(val) : '') + '" placeholder="' + esc(ph) + '" aria-haspopup="dialog" aria-expanded="false"' +
      (lim.min ? ' data-min="' + lim.min + '"' : '') + (lim.max ? ' data-max="' + lim.max + '"' : '') + '></label><input type="hidden" id="' + id + '" value="' + esc(val) + '">';
  }
  function calBox(id){ return '<div class="tu-cal" id="' + id + '-cal" hidden></div>'; }
  function fmtLong(k){ return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); }
  function wireDates(body){
    body.addEventListener('click', function(e){
      var f = e.target.closest('[data-tu-date]'); if(f){ toggleCal(body, f); return; }
      var c = e.target.closest('[data-tu-clear]'); if(c){ var id = c.getAttribute('data-tu-clear'); setDate(body, id, ''); }
    });
    body.addEventListener('keydown', function(e){ var f = e.target.closest && e.target.closest('[data-tu-date]'); if(f && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown')){ e.preventDefault(); toggleCal(body, f); } });
  }
  function setDate(body, id, k){
    var h = body.querySelector('#' + id), show = body.querySelector('#' + id + '-show'), cal = body.querySelector('#' + id + '-cal');
    h.value = k; show.value = k ? fmtLong(k) : ''; if(cal){ cal.hidden = true; cal.innerHTML = ''; } show.setAttribute('aria-expanded', 'false'); show.focus();
  }
  function toggleCal(body, f){
    var id = f.getAttribute('data-tu-date'), cal = body.querySelector('#' + id + '-cal'); if(!cal || !window.hqDatePick) return;
    body.querySelectorAll('.tu-cal').forEach(function(x){ if(x !== cal){ x.hidden = true; x.innerHTML = ''; } });
    body.querySelectorAll('[data-tu-date]').forEach(function(x){ if(x !== f) x.setAttribute('aria-expanded', 'false'); });
    if(!cal.hidden){ cal.hidden = true; cal.innerHTML = ''; f.setAttribute('aria-expanded', 'false'); return; }
    cal.hidden = false; f.setAttribute('aria-expanded', 'true');
    var pick = document.createElement('div'), min = f.getAttribute('data-min'), max = f.getAttribute('data-max'), cur = body.querySelector('#' + id).value;
    cal.appendChild(pick);
    window.hqDatePick(pick, { value: cur, onPick: function(k){
      if(min && k < min){ snack('Pick today or a later day.', { kind: 'error' }); return; }
      if(max && k > max){ snack('The job can’t be in the future.', { kind: 'error' }); return; }
      setDate(body, id, k);
    } });
    if(cur){ var b = document.createElement('button'); b.type = 'button'; b.className = 'tu-link tu-clear'; b.setAttribute('data-tu-clear', id); b.textContent = 'Clear date'; cal.appendChild(b); }
    setTimeout(function(){ var d = pick.querySelector('[tabindex="0"]'); if(d) d.focus(); cal.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30);
  }

  // ---------- log a touch-up ----------
  function chipGroup(id, list, multi, icons){
    return '<div class="m3-chips tu-chips" id="' + id + '" role="' + (multi ? 'group' : 'radiogroup') + '">' + list.map(function(x, i){
      return '<button type="button" class="m3-chip" role="' + (multi ? 'checkbox' : 'radio') + '" data-v="' + esc(x[0]) + '" aria-checked="false">' + (icons && x[2] ? ic(x[2], 16) : '') + esc(x[1]) + '</button>'; }).join('') + '</div>';
  }
  function openForm(){
    if(ui()){ ui().add(); return; }
    if(!window.hhSheet || !isMgr()) return;
    var body = document.createElement('div'); body.className = 'tu-form'; wireDates(body);
    body.innerHTML = '<label class="m3-field"><span>Customer Name <i class="tu-req">*</i></span><input id="tu-customer" maxlength="120" autocomplete="off" placeholder="First and last name"></label>' +
      '<label class="m3-field"><span>Address <i class="tu-req">*</i></span><input id="tu-address" maxlength="200" autocomplete="off" placeholder="Street, city"></label>' +
      '<div class="tu-lab" id="tu-miss-lab">What was missed <i class="tu-req">*</i></div>' + chipGroup('tu-miss', MISS, true) +
      '<label class="m3-field"><span>Details (optional)</span><textarea id="tu-issue" rows="2" maxlength="500" placeholder="Which windows, what the customer said"></textarea></label>' +
      '<div class="tu-lab">Came in by</div>' + chipGroup('tu-src', SRC, false, true) +
      '<div class="tu-two">' + dateField('tu-job', 'Original job', '', 'Pick a day', { max: today() }) + '<label class="m3-field"><span>ServiceMinder job (optional)</span><input id="tu-sm" maxlength="40" autocomplete="off" placeholder="Job number"></label></div>' + calBox('tu-job') +
      (crews.length ? '<div class="tu-lab">Crew</div>' + chipGroup('tu-team', crews.map(function(c){ return [c.id, c.name]; }), false) : '') +
      '<div class="tu-lab">' + (crews.length ? 'Who was on the job' : 'Crew') + '</div><div class="m3-chips tu-chips" id="tu-crew" role="group"><span class="tu-quiet">Loading the team…</span></div>' +
      '<label class="tu-photo"><input type="file" id="tu-photos" accept="image/*" multiple>' + ic('camera', 20) + '<span>Add a photo</span><small>optional</small></label>';
    body.addEventListener('click', function(e){
      var c = e.target.closest('.tu-chips [data-v]'); if(!c) return;
      var g = c.parentNode, multi = g.getAttribute('role') === 'group', on = c.getAttribute('aria-checked') !== 'true';
      if(!multi) g.querySelectorAll('[data-v]').forEach(function(x){ x.setAttribute('aria-checked', 'false'); });
      c.setAttribute('aria-checked', String(multi ? on : true));
    });
    body.querySelector('#tu-photos').addEventListener('change', function(){ var n = this.files.length, l = body.querySelector('.tu-photo span'); l.textContent = n ? plural(n, 'photo', 'photos') + ' added' : 'Add a photo'; });
    staff().then(function(list){
      var g = body.querySelector('#tu-crew'); if(!g) return;
      var techs = list.filter(function(p){ return !/^(sales)$/.test(String(p.role || '')); });
      g.innerHTML = techs.length ? techs.map(function(p){ var n = p.display_name || p.email || ''; return '<button type="button" class="m3-chip tu-crewchip" role="checkbox" data-v="' + esc(p.user_id) + '" data-name="' + esc(n) + '" aria-checked="false"><span class="tu-av" style="background:' + tint(n) + '">' + esc(initials(n)) + '</span>' + esc(first(n)) + '</button>'; }).join('') : '<span class="tu-quiet">Couldn’t load the team.</span>';
    });
    function on(id){ return Array.prototype.slice.call(body.querySelectorAll('#' + id + ' [aria-checked="true"]')); }
    function submit(){
      var customer = body.querySelector('#tu-customer').value.trim(), address = body.querySelector('#tu-address').value.trim(), miss = on('tu-miss').map(function(b){ return b.getAttribute('data-v'); });
      if(!customer || !address || !miss.length){ snack(!customer ? 'Add the customer’s name.' : !address ? 'Add the address.' : 'Pick what was missed.', { kind: 'error' }); var f = body.querySelector(!customer ? '#tu-customer' : !address ? '#tu-address' : '#tu-miss [data-v]'); if(f) f.focus(); return false; }
      var crew = on('tu-crew'), src = on('tu-src')[0], files = body.querySelector('#tu-photos').files, team = on('tu-team')[0];
      return createNow({ customer: customer, address: address, miss: miss, issue: body.querySelector('#tu-issue').value.trim(),
          source: src ? src.getAttribute('data-v') : '', smJob: body.querySelector('#tu-sm').value.trim(), jobDate: body.querySelector('#tu-job').value,
          crew: crew.map(function(b){ return b.getAttribute('data-v'); }), crewNames: crew.map(function(b){ return b.getAttribute('data-name'); }),
          crewId: team ? team.getAttribute('data-v') : '' }, files).then(function(){
        snack('Touch-up logged' + (crew.length ? '. The crew has been told.' : '')); filter = 'open'; hub.pane = 'open'; return true;
      }).catch(function(e){ snack('Couldn’t log it: ' + errText(e), { kind: 'error' }); return false; });
    }
    window.hhSheet({ title: 'Log a touch-up', body: body, wide: 520, actions: [{ label: 'Cancel', kind: 'text', run: function(){} }, { label: 'Log touch-up', kind: 'filled', run: submit }] });
    setTimeout(function(){ var c = body.querySelector('#tu-customer'); if(c) c.focus(); }, 250);
  }

  // The insert behind "Log a touch-up" (this page's form and the React one). f: customer, address, miss[], issue,
  // source, smJob, jobDate, crew[], crewNames[], crewId. Photos upload first; the row is read back with load().
  function createNow(f, files){
    return uploadPhotos(files || []).then(function(photos){
      var data = { customer: f.customer, address: f.address, miss: f.miss, missNames: f.miss.map(function(k){ return name(MISS, k); }), issue: f.issue || '',
        source: f.source || '', smJob: f.smJob || '', jobDate: f.jobDate || '', reported: today(), crew: f.crew || [], crewNames: f.crewNames || [],
        status: 'open', verdict: '', photos: photos };
      if(f.crewId) data.crewId = f.crewId;
      return db().from('hub_callbacks').insert({ id: HubDB.newId(), data: data }).then(function(res){
        if(res.error) throw res.error;
        return load();
      });
    });
  }

  // ---------- hub controls ----------
  function hubClick(b){
    var g = function(k){ return b.getAttribute('data-tu-' + k); }, has = function(k){ return b.hasAttribute('data-tu-' + k); };
    if(has('range')){ hub.range = +g('range') || 90; store('range', String(hub.range)); }
    else if(has('crew')) hub.crew = g('crew') || '';
    else if(has('our')) hub.our = !hub.our;
    else if(has('measure')) hub.measure = g('measure');
    else if(has('techby')){ hub.techBy = g('techby'); hub.techAll = false; }
    else if(has('techall')) hub.techAll = !hub.techAll;
    else if(has('pane-b')){ hub.pane = g('pane-b'); store('pane', hub.pane); }
    else if(has('probf')) hub.probF = g('probf');
    else if(has('prob')){ var p = problems.filter(function(x){ return x.id === g('prob'); })[0]; if(p) openProblem(p); return; }
    else if(has('newprob')){ openProblem(null, {}); return; }
    else if(has('pat')){ var pt = patterns()[+g('pat')]; if(pt) openProblem(null, pt.pre, pt.key); return; }
    else if(has('dismiss')){ dismiss(g('dismiss')); snack('Pattern dismissed'); }
    else if(has('cluster')){
      var C = clusterData(), B = C.best; if(!B) return;
      var c = B.x.c; openProblem(null, { title: name(MISS, B.k) + ' on ' + (c.full || c.name), cause: B.k, scope_crew: c.kind === 'crew' ? c.id : '', scope_tech: c.kind === 'tech' ? c.id : '', link: B.x.ids }); return;
    }
    else if(has('rate')){ openRate(); return; }
    render();
    // Keep keyboard focus on the control that was pressed (the page is redrawn).
    var sel = HUBK.filter(has)[0], v = sel ? g(sel) : null;
    var back = sel && document.querySelector('#touchups-root [data-tu-' + sel + (v ? '="' + (window.CSS && CSS.escape ? CSS.escape(v) : v) + '"' : '') + ']');
    if(back && document.activeElement === document.body) try{ back.focus({ preventScroll: true }); }catch(e){}
  }

  // ---------- one problem (log or edit) ----------
  function selectHtml(id, label, opts, val){ return '<label class="m3-field"><span>' + esc(label) + '</span><select id="' + id + '">' + opts.map(function(o){ return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(val || '') ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>'; }
  function openProblem(p, pre, patKey){
    if(ui()){ ui().problem(p ? p.id : '', pre || {}, patKey || ''); return; }
    if(!window.hhSheet || !isMgr()) return;
    var v = p || Object.assign({ title: '', cause: '', scope_crew: '', scope_tech: '', why: '', fix: '', owner: me(), status: 'investigating', fix_date: '', review_date: '', result_note: '' }, pre || {});
    var body = document.createElement('div'); body.className = 'tu-form'; wireDates(body);
    var crewOpts = [['', 'Any crew']].concat(crews.map(function(c){ return [c.id, c.name]; }));
    body.innerHTML = '<label class="m3-field"><span>Problem <i class="tu-req">*</i></span><input id="tp-title" maxlength="120" autocomplete="off" placeholder="What keeps going wrong" value="' + esc(v.title) + '"></label>' +
      '<div class="tu-lab" id="tp-cause-lab">Cause</div><div class="m3-chips tu-chips" id="tp-cause" role="radiogroup" aria-labelledby="tp-cause-lab">' + MISS.map(function(m){ return '<button type="button" class="m3-chip" role="radio" data-v="' + m[0] + '" aria-checked="' + (v.cause === m[0]) + '">' + esc(m[1]) + '</button>'; }).join('') + '</div>' +
      '<div class="tu-two">' + (crews.length ? selectHtml('tp-crew', 'Crew (optional)', crewOpts, v.scope_crew) : '') + '<label class="m3-field"><span>Tech (optional)</span><select id="tp-tech"><option value="">Any tech</option></select></label></div>' +
      '<label class="m3-field"><span>Why it happens</span><textarea id="tp-why" rows="2" maxlength="1000" placeholder="What you found, or how you’ll find out">' + esc(v.why) + '</textarea></label>' +
      '<label class="m3-field"><span>The fix</span><textarea id="tp-fix" rows="2" maxlength="1000" placeholder="What the crews will do differently">' + esc(v.fix) + '</textarea></label>' +
      '<label class="m3-field"><span>Owner</span><select id="tp-owner"><option value="">No owner</option></select></label>' +
      '<div class="tu-lab" id="tp-st-lab">Result</div><div class="m3-chips tu-chips" id="tp-st" role="radiogroup" aria-labelledby="tp-st-lab">' + Object.keys(PSTAT).map(function(k){ return '<button type="button" class="m3-chip" role="radio" data-v="' + k + '" aria-checked="' + (v.status === k) + '">' + esc(PSTAT[k][0]) + '</button>'; }).join('') + '</div>' +
      '<div class="tu-two">' + dateField('tp-fixd', 'Fix started', String(v.fix_date || '').slice(0, 10), 'Pick a day', {}) + dateField('tp-rev', 'Review on', String(v.review_date || '').slice(0, 10), 'Pick a day', {}) + '</div>' + calBox('tp-fixd') + calBox('tp-rev') +
      '<label class="m3-field"><span>Result note (optional)</span><input id="tp-note" maxlength="300" autocomplete="off" placeholder="What the numbers showed" value="' + esc(v.result_note) + '"></label>' +
      (pre && pre.link && pre.link.length ? '<p class="tu-quiet">' + plural(pre.link.length, 'touch-up', 'touch-ups') + ' will be linked to this problem.</p>' : '');
    body.addEventListener('click', function(e){
      var c = e.target.closest('.tu-chips [data-v]'); if(!c) return;
      var g = c.parentNode, on = c.getAttribute('aria-checked') !== 'true';
      g.querySelectorAll('[data-v]').forEach(function(x){ x.setAttribute('aria-checked', 'false'); });
      c.setAttribute('aria-checked', String(g.id === 'tp-st' ? true : on));
    });
    staff().then(function(list){
      var o = body.querySelector('#tp-owner'), t = body.querySelector('#tp-tech'); if(!o) return;
      list.forEach(function(s){
        var a = document.createElement('option'); a.value = s.user_id; a.textContent = s.display_name || s.email; if(s.user_id === v.owner) a.selected = true; o.appendChild(a);
        if(!/^(sales)$/.test(String(s.role || ''))){ var b = document.createElement('option'); b.value = s.user_id; b.textContent = s.display_name || s.email; if(s.user_id === v.scope_tech) b.selected = true; t.appendChild(b); }
      });
    });
    function val(id){ var el = body.querySelector('#' + id); return el ? el.value.trim() : ''; }
    function picked(id){ var b = body.querySelector('#' + id + ' [aria-checked="true"]'); return b ? b.getAttribute('data-v') : ''; }
    function submit(){
      var d = { title: val('tp-title'), cause: picked('tp-cause'), scope_crew: val('tp-crew'), scope_tech: val('tp-tech'), why: val('tp-why'), fix: val('tp-fix'), owner: val('tp-owner'),
        status: picked('tp-st') || 'investigating', fix_date: val('tp-fixd'), review_date: val('tp-rev'), result_note: val('tp-note') };
      if(!d.title){ snack('Give the problem a short title.', { kind: 'error' }); body.querySelector('#tp-title').focus(); return false; }
      if(!p && pre && pre.link) d.link = pre.link;
      return saveProblemNow(p ? p.id : null, d, patKey).then(function(){
        snack(p ? 'Problem saved' : 'Problem logged'); hub.pane = 'problems'; return true;
      }).catch(function(e){ snack('Couldn’t save: ' + errText(e), { kind: 'error' }); return false; });
    }
    var actions = [{ label: 'Cancel', kind: 'text', run: function(){} }, { label: p ? 'Save' : 'Log problem', kind: 'filled', run: submit }];
    if(p) actions.unshift({ label: 'Delete', kind: 'text', run: function(){ removeProblem(p, sheet); return false; } });
    var sheet = window.hhSheet({ title: p ? 'Problem' : 'Log a problem', body: body, wide: 560, actions: actions });
    setTimeout(function(){ var c = body.querySelector('#tp-title'); if(c && !p) c.focus(); }, 250);
  }
  function saveProblemNow(id, d, patKey){
    return db().rpc('hub_touchup_problem_save', { p_id: id || null, p: d }).then(function(res){
      if(res.error) throw res.error;
      if(patKey) dismiss(patKey);
      return Promise.all([loadProblems(true), d.link ? load() : null]).then(function(){ paint(); });
    });
  }
  async function removeProblem(p, sheet){
    var ok = window.hqConfirm ? await window.hqConfirm('Delete this problem?\n\n' + p.title) : window.confirm('Delete this problem?');
    if(!ok) return;
    try{ await removeProblemNow(p); }catch(e){ snack('Couldn’t delete: ' + errText(e), { kind: 'error' }); return; }
    if(sheet) sheet.close(); snack('Problem deleted');
  }
  async function removeProblemNow(p){
    var res = await db().rpc('hub_touchup_problem_delete', { p_id: p.id });
    if(res.error) throw res.error;
    problems = problems.filter(function(x){ return x !== p; }); rows.forEach(function(r){ if(r.problemId === p.id) delete r.problemId; });
    paint();
  }
  // The labor rate behind touch-up cost (app_settings 'touchup_labor_rate', managers only).
  function openRate(){
    if(ui()){ ui().rate(); return; }
    if(!window.hhSheet || !isMgr()) return;
    var body = document.createElement('div'); body.className = 'tu-form';
    body.innerHTML = '<label class="m3-field"><span>Labor Rate, Dollars an Hour</span><input id="tu-rate" type="number" inputmode="decimal" min="0.5" max="500" step="0.5" placeholder="Loaded hourly cost" value="' + (laborRate || '') + '"></label>' +
      '<p class="tu-quiet">Cost of a touch-up = return-visit minutes ÷ 60 × people sent × this rate, plus any refund or credit.</p>';
    window.hhSheet({ title: 'Labor rate', body: body, wide: 440, actions: [{ label: 'Cancel', kind: 'text', run: function(){} }, { label: 'Save', kind: 'filled', run: function(){
      var inp = body.querySelector('#tu-rate'), raw = String(inp.value).trim(), r = Number(raw);
      // A blank field (or one the browser couldn't read as a number) is not a rate of 0.
      if(!raw || (inp.validity && inp.validity.badInput)){ snack('Enter the labor rate in dollars an hour.', { kind: 'error' }); inp.focus(); return false; }
      // 0 means "not set" everywhere on this page (no rate: refunds only, and the button reads Set Labor Rate), so it
      // is refused like a blank rather than saved as a rate that then reads as missing.
      if(isFinite(r) && r === 0){ snack('A labor rate can’t be 0. Enter what an hour of a tech’s time costs, from $0.50 to $500.', { kind: 'error' }); inp.focus(); return false; }
      if(!isFinite(r) || r < 0.5 || r > 500){ snack('Enter a rate from $0.50 to $500 an hour.', { kind: 'error' }); inp.focus(); return false; }
      return saveRateNow(r).then(function(){ snack('Labor rate saved'); return true; })
        .catch(function(e){ snack('Couldn’t save: ' + errText(e), { kind: 'error' }); return false; });
    } }] });
    setTimeout(function(){ var c = body.querySelector('#tu-rate'); if(c) c.focus(); }, 250);
  }

  function saveRateNow(r){
    return db().from('app_settings').upsert({ key: 'touchup_labor_rate', value: { rate: Math.round(r * 100) / 100 }, updated_by_email: (window.authUser || {}).email || null, updated_at: new Date().toISOString() }).then(function(res){
      if(res && res.error) throw res.error; laborRate = Math.round(r * 100) / 100; paint();
    });
  }

  // ---------- wiring ----------
  var HUBK = ['range', 'crew', 'our', 'measure', 'techby', 'techall', 'pane-b', 'probf', 'prob', 'newprob', 'pat', 'dismiss', 'cluster', 'rate'];
  document.addEventListener('click', function(e){
    var h = e.target.closest && e.target.closest(HUBK.map(function(k){ return '#touchups-root [data-tu-' + k + ']'; }).join(','));
    if(h){ hubClick(h); return; }
    var t = e.target.closest && e.target.closest('[data-tu-open],[data-tu-new],[data-tu-filter],[data-tu-retry],[data-tu-go]'); if(!t) return;
    if(t.hasAttribute('data-tu-retry')){ if(!loading){ t.disabled = true; load(); } return; }
    if(t.hasAttribute('data-tu-go')){ if(window.goTo) window.goTo('touchups'); return; }
    if(t.hasAttribute('data-tu-filter')){ filter = t.getAttribute('data-tu-filter'); render(); return; }
    if(t.hasAttribute('data-tu-new')){ openForm(); return; }
    var r = rows.filter(function(x){ return x.id === t.getAttribute('data-tu-open'); })[0]; if(r) openOne(r);
  });
  window.addEventListener('online', function(){ if(!loaded && !loading && loadErr) load(); });
  function openId(id){
    if(!id) return; var tries = 0;
    (function go(){ var r = rows.filter(function(x){ return x.id === id; })[0]; if(r) openOne(r); else if(tries++ < 20) setTimeout(go, 300); })();
  }
  function start(){
    var fabTries = 0;
    (function fab(){ if(window.hhFab) window.hhFab('touchups', { label: 'Log a touch-up', icon: 'plus', show: isMgr, run: openForm }); else if(fabTries++ < 40) setTimeout(fab, 100); })();
    var tries = 0;
    (function wait(){ if(window.authUser && db()){ load(); } else if(tries++ < 120) setTimeout(wait, 500); })();
  }
  window.addEventListener('hh:signed-in', function(){ rows = []; loaded = false; filter = 'open'; staffList = []; extrasFor = ''; problems = []; crews = []; revenue = []; laborRate = 0; if(chan && db()){ try{ db().removeChannel(chan); }catch(e){} chan = null; } load(); });
  // "Reported 2 days ago" and overdue move on at midnight without a database change.
  setInterval(function(){ if(loaded) paint(); }, 600000);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.hqTouchups = { reload: function(){ extrasFor = ''; return load().then(function(){ return loadExtras(); }); }, open: openId, add: openForm, addProblem: function(pre){ openProblem(null, pre); }, rows: function(){ return rows; }, problems: function(){ return problems; },
    // For the React page (src/touchups/data.js): what this file loaded, and the saves. Each save redraws through
    // hq:touchups-changed and rejects with the database error, so the page can say what failed.
    state: function(){ return { rows: rows, loaded: loaded, loading: loading, loadErr: loadErr, crews: crews, revenue: revenue, problems: problems, laborRate: laborRate, extras: extrasFor === me() && !!extrasP }; },
    save: function(id, changes){ var r = rows.filter(function(x){ return x.id === id; })[0]; return r ? save(r, changes) : Promise.reject(new Error('That touch-up is gone.')); },
    create: createNow,
    remove: function(id){ var r = rows.filter(function(x){ return x.id === id; })[0]; return r ? removeNow(r) : Promise.resolve(); },
    saveProblem: saveProblemNow,
    removeProblem: function(id){ var p = problems.filter(function(x){ return x.id === id; })[0]; return p ? removeProblemNow(p) : Promise.resolve(); },
    saveRate: saveRateNow,
    staff: staff,
    photoUrl: function(p){ return HubDB.fileUrl(BUCKET, p); },
    dismiss: function(k){ dismiss(k); changed(); },
    dismissed: dismissed,
    retry: function(){ if(!loading) load(); }
  };
  window.hqLogTouchup = function(){ if(window.goTo) window.goTo('touchups'); setTimeout(openForm, 120); };
})();
