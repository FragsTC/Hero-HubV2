// Upsells: techs log the extra work they sell on a job; a manager approves or declines it. Approved upsells earn the
// tech a commission (10% of the upsell, kept on each record as data.rate so a later change doesn't rewrite history),
// totalled per month for payroll, and count on the Leaderboard (the database adds the Leaderboard entry itself).
// Table hub_upsells (calculator repo migration hub_upsells): techs see their own, managers see and decide everyone's.
(function(){
  'use strict';
  var TABLE = 'hub_upsells', RATE = 0.10;
  var SERVICES = ['Screen detailing', 'Sill detailing', 'Interior windows', 'Gutter cleaning', 'Gutter guard brush-off', 'House washing',
    'Pressure washing', 'Roof washing', 'Solar panels', 'Skylights', 'Hero Club membership', 'Other'];
  var rows = null, month = monthKey(new Date()), filter = 'all', loading = false, animNext = true;

  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function me(){ return window.authUser || {}; }
  function isManager(){ var r = String(me().role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function money(n){ n = Math.round((Number(n) || 0) * 100) / 100; return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function money2(n){ return '$' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function dkey(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function monthKey(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function monthName(k){ var p = k.split('-'); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); }
  function shiftMonth(k, n){ var p = k.split('-'); return monthKey(new Date(+p[0], +p[1] - 1 + n, 1)); }
  function fmtDay(k){ return k ? new Date(String(k).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : ''; }
  function initials(n){ var p = String(n || '').trim().split(/\s+/).filter(Boolean); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function status(x){ return x.status || 'submitted'; }
  // Product lines: a record may hold a service and products (data.products, filled by hub_upsell_log on the server:
  // product_id, name, qty, price, earn, place, with price and earn as they were at the sale). amount = the service part
  // plus the products. A tech earns 10% (data.rate) of the service part plus each product's fixed earning per unit.
  // Records saved before products existed have no data.products, so they earn 10% of the amount exactly as before.
  function lines(x){ return x && Array.isArray(x.products) ? x.products.filter(function(p){ return p && Number(p.qty) > 0; }) : []; }
  function prodTotal(x){ return lines(x).reduce(function(t, p){ return t + (Number(p.qty) || 0) * (Number(p.price) || 0); }, 0); }
  function prodEarn(x){ return lines(x).reduce(function(t, p){ return t + (Number(p.qty) || 0) * (Number(p.earn) || 0); }, 0); }
  function svcAmt(x){ return Math.max((Number(x.amount) || 0) - prodTotal(x), 0); }
  function earnsOf(x){ return svcAmt(x) * (x.rate != null ? Number(x.rate) : RATE) + prodEarn(x); }
  function earned(x){ return status(x) === 'approved' ? earnsOf(x) : 0; }
  function lineText(p){ return (p.name || 'Product') + ' × ' + (Number(p.qty) || 0); }
  function prodText(x){ return lines(x).map(lineText).join(', '); }
  function label(x){ return x.service || prodText(x) || 'Upsell'; }
  function anyProducts(list){ return (list || []).some(function(x){ return lines(x).length > 0; }); }
  function mine(x){ return x.staff_id === me().uid || x.by === me().uid; }
  function who(x){ return x.employee || x.byName || 'Someone'; }
  // The upsell RPCs (hub_upsell_log / _status / _delete) arrive with the products migration. Until it has run, the
  // old direct writes keep every flow working; a missing function reads as PGRST202 (or 42883 from Postgres).
  function rpcMissing(err){ var c = err && err.code, m = String(err && err.message || ''); return c === 'PGRST202' || c === '42883' || /could not find the function|function .* does not exist/i.test(m); }
  // A sentence the server raised on purpose (raise exception ... P0001), like "Pick where the products came from."
  function serverSays(err){ var m = String(err && err.message || '').trim(); return err && err.code === 'P0001' && m && m.length < 160 ? m : ''; }

  // The React page (src/upsells, on unless this device has ?upsells=old) draws #up-body. This file then only keeps the
  // menu's waiting count and the log dialog (window.hqUpsellLog).
  function reactOn(){ try{ return !!(window.hqUpsells && window.hqUpsells.on()); }catch(e){ return false; } }

  async function load(){
    if(!window.HubDB || !me().uid || loading || reactOn()) return;
    loading = true;
    try{
      var r = await HubDB.client.from(TABLE).select('id, data, created_by, created_by_name, created_at').order('created_at', { ascending: false }).limit(1000);
      if(r.error) throw r.error;
      rows = (r.data || []).map(function(x){ return Object.assign({}, x.data || {}, { id: x.id, by: x.created_by, byName: x.created_by_name, at: x.created_at }); });
    }catch(e){ rows = rows || null; if(!rows) rows = 'error'; }
    loading = false;
    render();
  }

  // ---------- page ----------
  // Layout: month switcher; a summary card (commission, sold, approved, waiting) beside "What's selling" (approved
  // upsells by service type for the month, or the last 6 months of approved dollars); then, for managers, payroll
  // beside the month's list (waiting ones first, with Approve / Decline on each), and for techs their own list.
  var view = 'type';
  try{ if(localStorage.getItem('hq-up-view') === 'month') view = 'month'; }catch(e){}
  function monthOf(x){ return String(x.date || x.at || '').slice(0, 7); }
  function amt(x){ return Number(x.amount) || 0; }
  function sum(list, f){ return list.reduce(function(t, x){ return t + f(x); }, 0); }
  function shortMonth(k){ var p = k.split('-'); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('en-US', { month: 'short' }); }
  function longMonth(k){ var p = k.split('-'); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('en-US', { month: 'long' }); }
  function kMoney(n){ return n >= 1000 ? '$' + (Math.round(n / 100) / 10).toFixed(1) + 'k' : money(Math.round(n)); }
  function plural(n, w){ return n + ' ' + w + (n === 1 ? '' : 's'); }
  function visible(x){ return isManager() || mine(x); }
  function approvedIn(k){ return (Array.isArray(rows) ? rows : []).filter(function(x){ return monthOf(x) === k && status(x) === 'approved' && visible(x); }); }
  function reduced(){ try{ return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){ return false; } }
  function seg(attr, cur, opts, label){
    return '<div class="up-seg" role="tablist" aria-label="' + esc(label) + '">' + opts.map(function(o){
      return '<button type="button" role="tab" class="' + (cur === o[0] ? 'is-on' : '') + '" aria-selected="' + (cur === o[0]) + '" ' + attr + '="' + o[0] + '">' + o[1] + (o[2] ? ' <em>' + o[2] + '</em>' : '') + '</button>';
    }).join('') + '</div>';
  }

  // "What's selling", by type: the month's approved upsells grouped by service, biggest dollars first.
  // Dollars by type: the service part under its service, product lines under "Products" (a mixed sale counts in both).
  function byType(list){
    var by = {};
    var add = function(k, a){ var t = by[k] || (by[k] = { name: k, n: 0, amt: 0 }); t.n++; t.amt += a; };
    list.forEach(function(x){
      var p = prodTotal(x);
      if(x.service || !p) add(x.service || 'Other', p ? svcAmt(x) : amt(x));
      if(p) add('Products', p);
    });
    return Object.keys(by).map(function(k){ return by[k]; }).sort(function(a, b){ return b.amt - a.amt || b.n - a.n || (a.name < b.name ? -1 : 1); });
  }
  function vizType(){
    var appr = approvedIn(month);
    if(!appr.length) return window.hqEmpty({ icon: 'activity', compact: true, title: 'Nothing approved in ' + monthName(month) + ' yet',
      text: isManager() ? 'Approved upsells show here by service.' : 'Once a manager approves your upsells, they show here by service.' });
    var list = byType(appr);
    var mx = list[0].amt || 1, tot = sum(list, function(t){ return t.amt; }) || 1, top = list[0];
    var pct = Math.round(top.amt / tot * 100), now = month === monthKey(new Date());
    return '<div class="up-types">' + list.map(function(t, i){
        return '<div class="up-tr" title="' + esc(t.name + ', ' + plural(t.n, 'upsell') + ', ' + money(t.amt)) + '"><span class="up-tn">' + esc(t.name) + '<span>, ' + t.n + '</span></span>'
          + '<span class="up-track"><i style="--w:' + (t.amt / mx).toFixed(4) + ';--i:' + Math.min(i, 10) + '"></i></span><b>' + money(t.amt) + '</b></div>';
      }).join('') + '</div>'
      + (list.length > 1 || appr.length > 1 ? '<p class="up-vnote"><span class="up-pill is-ok">Top seller</span><span>' + esc(top.name) + ' is ' + (pct >= 100 ? 'all' : pct + '%') + ' of ' + esc(longMonth(month)) + (now ? ' so far' : '') + '.</span></p>' : '');
  }
  // "What's selling", by month: approved dollars for the 6 months ending with the one picked, with a dash at each
  // month's team goal (managers only; a tech's bars are their own sales).
  function vizMonth(){
    var keys = [-5, -4, -3, -2, -1, 0].map(function(n){ return shiftMonth(month, n); });
    var vals = keys.map(function(k){ var a = approvedIn(k); return { k: k, n: a.length, amt: sum(a, amt) }; });
    // Goal dashes for managers only: a tech's bars are their own sales, which don't compare to a team goal.
    var gl = keys.map(function(k){ var g = isManager() && goalOf(k); return g && g.goal ? g.goal : 0; });
    var mx = Math.max.apply(null, vals.map(function(v){ return v.amt; }).concat(gl));
    if(!Math.max.apply(null, vals.map(function(v){ return v.amt; }))) return window.hqEmpty({ icon: 'activity', compact: true, title: 'No approved upsells in these 6 months', text: 'Approved upsells add up here month by month.' });
    var best = vals.reduce(function(b, v){ return v.amt > b.amt ? v : b; }, vals[0]);
    var cur = vals[5], prev = vals[4], now = month === monthKey(new Date());
    var tail = '';
    if(best !== cur){
      if(cur.amt > prev.amt) tail = ' ' + longMonth(cur.k) + ' is ahead of ' + longMonth(prev.k) + (now ? ' so far' : '') + '.';
      else if(cur.amt < prev.amt && !now) tail = ' ' + longMonth(cur.k) + ' came in under ' + longMonth(prev.k) + '.';
    }
    return '<div class="up-months">' + vals.map(function(v, i){
        return '<button type="button" class="up-mc' + (i === 5 ? ' is-now' : '') + (v === best ? ' is-best' : '') + '" data-up-goto="' + v.k + '"'
          + ' aria-label="' + esc(monthName(v.k) + ': ' + money(v.amt) + ' from ' + plural(v.n, 'approved upsell')) + '" title="' + esc(monthName(v.k) + ', ' + money(v.amt) + ', ' + plural(v.n, 'upsell')) + '">'
          + '<span class="up-mbp"><i style="--h:' + Math.max(v.amt / mx * 100, v.amt ? 4 : 0).toFixed(2) + '%;--i:' + i + '"></i>'
          + (gl[i] ? '<s class="up-gtick' + (v.amt >= gl[i] ? ' is-hit' : '') + '" style="bottom:' + (gl[i] / mx * 100).toFixed(2) + '%" title="Goal ' + esc(money(gl[i])) + '"></s>' : '') + '</span>'
          + '<b>' + kMoney(v.amt) + '</b><span>' + esc(shortMonth(v.k)) + '</span></button>';
      }).join('') + '</div>'
      + '<p class="up-vnote"><span class="up-pill">Best month</span><span>' + esc(longMonth(best.k)) + ', ' + money(best.amt) + '.' + esc(tail) + '</span></p>'
      + (gl.some(Boolean) ? '<p class="up-vnote up-gnote"><s class="up-gtick is-key" aria-hidden="true"></s><span>Dashes mark each month’s team goal, goal hit in ' + plural(vals.filter(function(v, i){ return gl[i] && v.amt >= gl[i]; }).length, 'month') + ' of these 6.</span></p>' : '');
  }
  function vizHtml(){ return view === 'month' ? vizMonth() : vizType(); }

  // ---------- team goal ----------
  // One dollar goal a month for the whole team's approved upsells (table hub_upsell_goals, migration hq_upsell_goal).
  // A goal carries forward to later months until a manager changes it. Techs only see their own upsell rows, so the
  // team total comes from the database (hub_upsell_goal), not from `rows`.
  var goals = {};   // 'YYYY-MM' -> { goal, sold, set_in } | 'loading' | 'error'
  function goalOf(k){ var g = goals[k]; return g && typeof g === 'object' ? g : null; }
  // A forced reload keeps the goal on screen until the new numbers land (no skeleton flash); only the newest
  // request for a month is painted.
  var goalSeq = {};
  function loadGoal(k, force){
    if(!window.HubDB || !HubDB.client || (!force && goals[k] && goals[k] !== 'error')) return Promise.resolve();
    var had = goalOf(k), seq = goalSeq[k] = (goalSeq[k] || 0) + 1;
    if(!had) goals[k] = 'loading';
    return HubDB.client.rpc('hub_upsell_goal', { p_month: k }).then(function(r){
      if(r.error) throw r.error;
      if(seq !== goalSeq[k]) return;
      var d = r.data || {};
      goals[k] = { goal: d.goal == null ? null : Number(d.goal), sold: Number(d.sold) || 0, set_in: d.set_in || null };
    }).catch(function(){ if(seq === goalSeq[k] && !had) goals[k] = 'error'; }).then(function(){ if(seq === goalSeq[k]) paintGoal(k); });
  }
  // After an upsell is logged, approved, declined or deleted, the team total for its month changes on the server.
  function refreshGoal(x){ var k = x && String(x.date || x.at || '').slice(0, 7); if(k && goals[k]) loadGoal(k, true); }
  // Dollars typed as text: an optional $, commas only as thousands separators, at most two decimals. NaN otherwise.
  function parseMoney(v){
    var t = String(v == null ? '' : v).replace(/\s+/g, '').replace(/^\$/, '');
    if(!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{0,2})?$|^\.\d{1,2}$/.test(t)) return NaN;
    return Math.round(parseFloat(t.replace(/,/g, '')) * 100) / 100;
  }
  var MAX_AMOUNT = 1000000;   // the same cap as Checks
  function loadGoals(keys, force){ return Promise.all(keys.map(function(k){ return loadGoal(k, force); })); }
  function paintGoal(k){
    if(k === month){ var el = $('up-goal'); if(el){ el.outerHTML = goalHtml(); countGoal(); } var hg = $('up-hgoal'); if(hg) hg.outerHTML = heroGoalHtml(); }
    if(view === 'month'){ var v = $('up-viz'); if(v && [-5, -4, -3, -2, -1, 0].some(function(n){ return shiftMonth(month, n) === k; })) v.innerHTML = vizHtml(); }
  }
  function countGoal(){
    var b = document.querySelector('#up-goal [data-up-count]'); if(!b || reduced() || !animNextGoal) return;
    animNextGoal = false;
    var to = +b.getAttribute('data-up-count'), t0 = performance.now();
    (function step(t){ var p = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - p, 3); b.textContent = money(Math.round(to * e)); if(p < 1) requestAnimationFrame(step); })(t0);
  }
  var animNextGoal = true;
  function daysLeft(k){
    if(k !== monthKey(new Date())) return 0;
    var d = new Date(), end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return end.getDate() - d.getDate() + 1;
  }
  // The goal strip under the summary. Managers see the bar split by tech; techs see their part and the rest of the team.
  function goalHtml(){
    var g = goals[month], mgr = isManager();
    if(g === 'loading' || g == null) return '<div class="up-goal is-wait" id="up-goal" aria-hidden="true"></div>';
    if(g === 'error') return '<div class="up-goal" id="up-goal"><p class="up-goal-note">The team goal couldn’t load. <button type="button" class="rq-link" data-up-goal-retry>Try again</button></p></div>';
    if(g.goal == null) return mgr
      ? '<div class="up-goal is-none" id="up-goal"><span class="up-goal-ic" aria-hidden="true">' + ic('trophy', 18) + '</span><span>No team goal for ' + esc(longMonth(month)) + '.</span><button type="button" class="rq-link" data-up-goal-edit>Set a goal</button></div>'
      : '<div id="up-goal" hidden></div>';
    var goal = g.goal, sold = g.sold, left = Math.max(goal - sold, 0), hit = sold >= goal, now = month === monthKey(new Date());
    var segs = [], legend = [];
    var appr = (Array.isArray(rows) ? rows : []).filter(function(x){ return monthOf(x) === month && status(x) === 'approved'; });
    if(mgr){
      var by = {};
      appr.forEach(function(x){ var k = x.staff_id || who(x); var t = by[k] || (by[k] = { name: who(x), amt: 0 }); t.amt += amt(x); });
      var list = Object.keys(by).map(function(k){ return by[k]; }).sort(function(a, b){ return b.amt - a.amt; });
      var top = list.slice(0, 4), rest = sum(list.slice(4), function(t){ return t.amt; });
      top.forEach(function(t, i){ segs.push({ amt: t.amt, cls: 'k' + (i + 1), tip: t.name + ', ' + money(t.amt) }); legend.push('<span><i class="k' + (i + 1) + '"></i>' + esc(String(t.name).split(/\s+/)[0]) + '</span>'); });
      if(rest > 0){ segs.push({ amt: rest, cls: 'kx', tip: 'Everyone else, ' + money(rest) }); legend.push('<span><i class="kx"></i>Everyone else</span>'); }
    } else {
      var mineAmt = sum(appr.filter(mine), amt), others = Math.max(sold - mineAmt, 0);
      if(mineAmt > 0){ segs.push({ amt: mineAmt, cls: 'k1', tip: 'You, ' + money(mineAmt) }); legend.push('<span><i class="k1"></i>You ' + money(mineAmt) + '</span>'); }
      if(others > 0){ segs.push({ amt: others, cls: 'kx', tip: 'Rest of the team, ' + money(others) }); legend.push('<span><i class="kx"></i>Rest of the team</span>'); }
    }
    var scale = Math.max(goal, sold) || 1, x = 0;
    var bar = segs.map(function(sg, i){ var w = sg.amt / scale * 100, h = '<i class="' + sg.cls + '" style="left:' + x.toFixed(3) + '%;width:' + w.toFixed(3) + '%;--i:' + i + '" title="' + esc(sg.tip) + '"></i>'; x += w; return h; }).join('');
    var dl = daysLeft(month);
    var status_ = hit ? '<span class="up-pill is-ok">Goal hit</span><span>' + (sold > goal ? money(sold - goal) + ' over' : 'Right on target') + '</span>'
      : '<b>' + money(left) + '</b><span> to go' + (now && dl ? ', ' + dl + ' day' + (dl === 1 ? '' : 's') + ' left' : now ? '' : ', ended') + '</span>';
    return '<div class="up-goal' + (hit ? ' is-hit' : '') + '" id="up-goal">'
      + '<div class="up-goal-h"><span class="up-lbl">' + esc(longMonth(month)) + ' team goal</span>'
      + (mgr ? '<button type="button" class="rq-link up-goal-edit" data-up-goal-edit aria-label="Edit the ' + esc(longMonth(month)) + ' goal">Edit</button>' : '') + '</div>'
      + '<div class="up-goal-n"><b data-up-count="' + Math.round(sold) + '">' + money(Math.round(sold)) + '</b><span>of ' + money(goal) + '</span><em>' + Math.min(Math.round(sold / goal * 100), 999) + '%</em></div>'
      + '<div class="up-goal-bar" role="img" aria-label="' + esc(money(Math.round(sold)) + ' of a ' + money(goal) + ' goal') + '">' + bar + (sold > goal ? '<b class="up-goal-mark" style="left:' + (goal / scale * 100).toFixed(3) + '%"></b>' : '') + '</div>'
      + '<div class="up-goal-f"><span class="up-goal-st">' + status_ + '</span>' + (legend.length ? '<span class="up-goal-lg">' + legend.join('') + '</span>' : '') + '</div></div>';
  }
  // ---------- phones (js/page-hero.js; css/pgx-money.css), as the approved mockup ----------
  // Hero: commission and the month's team goal as a white bar (managers tap it to set or change the goal). Then what's
  // waiting (managers approve in one tap; the row opens the full list with Decline) and who sold what. Month switching,
  // what's selling, payroll and the full list open from the last row.
  // Each person gets a colour by where they rank this month, so neighbours never share one.
  var TONES = ['mint', 'sky', 'peach', 'butter'], phoneMore = false, toneOf = {};
  function tone(name){ if(!(name in toneOf)) toneOf[name] = TONES[Object.keys(toneOf).length % TONES.length]; return toneOf[name]; }
  function shortName(n){ var p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0] + '.' : (p[0] || 'Someone'); }
  function avc(name, z){ var t = tone(name); return '<span class="pgm-av pgm-t-' + t + '"' + (z ? ' style="width:' + z + 'px;height:' + z + 'px;font-size:' + Math.round(z * .36) + 'px"' : '') + ' aria-hidden="true">' + esc(initials(name)) + '</span>'; }
  function heroGoalHtml(){
    var g = goals[month], mgr = isManager();
    if(g === 'loading' || g == null) return '<div id="up-hgoal" class="pgx-hgoal is-wait" aria-hidden="true"></div>';
    if(g === 'error') return '<div id="up-hgoal" class="pgx-hgoal"><button type="button" class="pgh-chip" data-up-goal-retry>The team goal didn’t load. Try again</button></div>';
    var sold = Math.round(g.sold || 0), pct = g.goal ? Math.min(100, sold / g.goal * 100) : 0;
    // The goal's state in one line (it used to sit in the summary card under the hero): what's left and the days to do it,
    // or the goal hit. With no goal the bar's own "Set a goal" says it, so nothing more is added.
    var now = month === monthKey(new Date()), dl = daysLeft(month), st = '';
    if(g.goal != null) st = sold >= g.goal ? 'Goal hit, ' + (sold > g.goal ? money(sold - g.goal) + ' over' : 'right on target')
      : money(Math.max(g.goal - sold, 0)) + ' to go' + (now && dl ? ', ' + dl + ' day' + (dl === 1 ? '' : 's') + ' left' : now ? '' : ', ended');
    var inner = '<span class="pgx-bar"><i style="--w:' + pct.toFixed(2) + '%"></i></span>'
      + '<span class="pgx-barl"><span>' + (mgr ? '' : 'Team ') + money(sold) + ' sold</span><span>' + (g.goal != null ? 'Goal ' + money(g.goal) : mgr ? 'Set a goal' : 'No goal set') + '</span></span>'
      + (st ? '<span class="pgx-gst">' + esc(st) + '</span>' : '');
    return mgr ? '<button type="button" id="up-hgoal" class="pgx-hgoal pgx-hgbtn" data-up-goal-edit aria-label="' + esc(money(sold) + ' sold. ' + (g.goal != null ? 'Goal ' + money(g.goal) + '. Change the ' + longMonth(month) + ' goal' : 'Set a ' + longMonth(month) + ' goal')) + '">' + inner + '</button>'
      : '<div id="up-hgoal" class="pgx-hgoal" role="img" aria-label="' + esc(money(sold) + ' sold' + (g.goal != null ? ' of a ' + money(g.goal) + ' team goal' : '')) + '">' + inner + '</div>';
  }
  // Phones: the hero is the one place for commission, sold, the goal and the approved / waiting counts (the laptop's
  // summary card isn't drawn under it, so nothing shows twice).
  function heroHtml(earn, nAppr, nWait, mySold, prods){
    if(!window.hqHero) return '';
    var mgr = isManager();
    return hqHero({ icon: 'activity', title: 'Upsells', sub: monthName(month), cls: 'pgx-up', body:
      '<div class="pgh-sub pgx-lbl">' + (mgr ? 'Commission owed' : 'You’ve earned') + '</div>'
      + '<div class="pgh-big pgx-tight"><span id="up-hn">' + money(earn) + '</span><u>' + Math.round(RATE * 100) + (prods ? '% + product pay' : '% of approved') + '</u></div>'
      + heroGoalHtml()
      + '<div class="pgx-upst">' + (mgr ? '' : '<span><b>' + money(mySold) + '</b> sold</span>') + '<span><b>' + nAppr + '</b> approved</span><span' + (nWait ? ' class="is-wait"' : '') + ' title="' + (mgr ? 'From the team, all months' : 'Yours, all months') + '"><b>' + nWait + '</b> waiting</span></div>',
      aside: heroAside() });
  }
  function phoneUi(){ return !!(window.hqHero && hqHero.phone && hqHero.phone()); }
  // Duo only (css/page-hero.css .pgh-split): a side card beside the hero on the inner screen, under it on the cover.
  // Managers: the month's top three sellers by approved dollars, the viewer's own row highlighted (or their rank under
  // the three). Techs only get their own upsells from the database, so they can't be ranked: theirs is "Your month".
  function ordinal(n){ var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function firstName(n){ return String(n || '').trim().split(/\s+/)[0] || 'Someone'; }
  function heroAside(){
    var mgr = isManager(), now = month === monthKey(new Date()), mo = longMonth(month);
    var inMonth = (Array.isArray(rows) ? rows : []).filter(function(x){ return monthOf(x) === month && visible(x); });
    var appr = inMonth.filter(function(x){ return status(x) === 'approved'; });
    var calm = function(t, s){ return '<div class="up-ha-calm"><span class="up-ha-ic" aria-hidden="true">' + ic('trophy', 20) + '</span><b>' + esc(t) + '</b><small>' + esc(s) + '</small></div>'; };
    var row = function(av, name, sub, tag, cls, tagCls){ return '<div class="pgh-ar' + (cls ? ' ' + cls : '') + '">' + av + '<span class="pgh-am"><b>' + name + '</b><small>' + esc(sub) + '</small></span><span class="pgh-tag' + (tagCls ? ' ' + tagCls : '') + '">' + esc(tag) + '</span></div>'; };
    if(mgr){
      var by = {}, meId = me().uid;
      appr.forEach(function(x){ var k = x.staff_id || who(x); var t = by[k] || (by[k] = { k: k, name: who(x), amt: 0 }); t.amt += amt(x); });
      var list = Object.keys(by).map(function(k){ return by[k]; }).sort(function(a, b){ return b.amt - a.amt || (a.name < b.name ? -1 : 1); });
      var html;
      if(!list.length) html = calm('No approved upsells yet ' + (now ? 'this month' : 'in ' + mo), 'Approve what the team logs and the top three show here.');
      else {
        var myI = -1; list.forEach(function(t, i){ if(t.k === meId) myI = i; });
        html = '<div class="pgh-al' + (myI > 2 ? ' up-ha-tight' : '') + '">' + list.slice(0, 3).map(function(t, i){
          var you = i === myI;
          return row('<span class="pgh-aav' + (you ? ' is-me' : '') + '" aria-hidden="true">' + esc(initials(t.name)) + '</span>', esc(firstName(t.name)) + (you ? ' <em class="up-ha-you">You</em>' : ''),
            money(t.amt) + ' approved', ordinal(i + 1), 'up-ha-r' + (you ? ' is-me' : ''), i === 0 ? 'up-ha-1' : '');
        }).join('') + '</div>'
          + (myI > 2 ? '<p class="up-ha-me">You’re ' + ordinal(myI + 1) + ', ' + esc(money(list[myI].amt)) + ' approved</p>' : '');
      }
      return { title: 'Top sellers', meta: mo, label: 'Top sellers, ' + mo, cls: 'up-split', html: html };
    }
    var wait = inMonth.filter(function(x){ return status(x) === 'submitted'; });
    var rowsH = [];
    if(appr.length) rowsH.push(row('<span class="pgh-aav is-me" aria-hidden="true">' + ic('check', 16) + '</span>', 'Approved', money(sum(appr, amt)) + ', ' + plural(appr.length, 'upsell'), '+' + money2(sum(appr, earned)), '', 'is-ok'));
    if(wait.length) rowsH.push(row('<span class="pgh-aav" aria-hidden="true">' + ic('clock-hour-4', 16) + '</span>', 'Waiting on a manager', money(sum(wait, amt)) + ', ' + plural(wait.length, 'upsell'), 'earns ' + money2(sum(wait, earnsOf)), '', 'is-amber'));
    if(appr.length){
      var top = byType(appr)[0];
      rowsH.push(row('<span class="pgh-aav" aria-hidden="true">' + ic('activity', 16) + '</span>', esc(top.name), money(top.amt) + ', ' + plural(top.n, 'upsell'), 'Top', '', ''));
    }
    return { title: 'Your month', meta: mo, label: 'Your upsells, ' + mo, cls: 'up-split',
      html: appr.length || wait.length ? '<div class="pgh-al">' + rowsH.slice(0, 3).join('') + '</div>'
        : calm('No approved upsells yet ' + (now ? 'this month' : 'in ' + mo), 'Log one after a job. It counts once a manager approves it.') };
  }
  // Home-style cards (css/pp-cards.css; css/pp-cards-score.css): a small label, one headline with a dot legend, rows in
  // soft panels. Each row opens the full list (filtered to what it shows); managers approve from the row's own button.
  function pcard(tone, label, head, sub, inner, cls){
    return '<section class="pc pc-' + tone + ' upp-card' + (cls ? ' ' + cls : '') + '" aria-label="' + esc(label) + '"><div class="pc-top"><span class="pc-l">' + esc(label) + '</span></div>'
      + '<div class="pc-h">' + head + '</div>' + (sub || '') + (inner || '') + '</section>';
  }
  function legend(items){ return '<div class="pc-lg">' + items.map(function(x){ return '<span><i class="pc-d ' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + '</div>'; }
  function phoneHtml(scope, appr, waitingAll){
    var mgr = isManager(), h = '<div class="pgm">', chev = ic('chevron-right', 16);
    toneOf = {};
    var sold = {}; appr.forEach(function(x){ sold[who(x)] = (sold[who(x)] || 0) + amt(x); });
    Object.keys(sold).sort(function(a, b){ return sold[b] - sold[a]; }).forEach(tone);
    var wait = waitingAll.slice().sort(function(a, b){ return String(a.date || '').localeCompare(String(b.date || '')); });
    var when = month === monthKey(new Date()) ? 'this month' : longMonth(month);
    var waitTechs = {}; wait.forEach(function(x){ waitTechs[x.staff_id || who(x)] = 1; });
    var nWt = Object.keys(waitTechs).length;
    h += pcard('y', mgr ? 'Waiting on you' : 'Waiting for approval',
      wait.length ? esc(money(sum(wait, amt))) + ' <small>waiting</small>' : 'All caught up',
      wait.length ? legend([['is-y', plural(wait.length, 'upsell') + ' to ' + (mgr ? 'approve' : 'be approved')], mgr ? ['', 'from ' + plural(nWt, 'tech')] : ['is-g', 'earns ' + esc(money2(sum(wait, earnsOf)))]])
        : '<div class="pc-s">' + (mgr ? 'Nothing waiting for approval.' : 'Nothing waiting on a manager.') + '</div>',
      wait.length ? '<div class="pc-rows">' + wait.map(function(x){
        var name = x.customer || label(x), line = esc(x.customer ? label(x) : mgr ? shortName(who(x)) : fmtDay(x.date));
        if(mgr) return '<div class="pc-r upp-r" data-up-prow="' + esc(x.id) + '"><button type="button" class="upp-open" data-up-pmore aria-label="' + esc(name + ', ' + money(x.amount) + ', see it in the full list') + '">' + avc(who(x)) + '<span class="pc-t"><b>' + esc(name) + '</b><span>' + line + ', ' + esc(money(x.amount)) + '</span></span></button>'
          + '<button type="button" class="pgm-pillb upp-ok" data-up-papprove="' + esc(x.id) + '" aria-label="Approve ' + esc(name) + '">Approve</button></div>';
        return '<button type="button" class="pc-r" data-up-prow="' + esc(x.id) + '" data-up-pmore aria-label="' + esc(name + ', ' + money(x.amount) + ', see it in the full list') + '"><span class="pc-ic">' + ic('clock-hour-4', 20) + '</span><span class="pc-t"><b>' + esc(name) + '</b><span>' + line + ', earns ' + esc(money2(earnsOf(x))) + '</span></span><span class="pc-amt">' + money(x.amount) + '</span>' + chev + '</button>';
      }).join('') + '</div>' : '');
    if(mgr){
      var by = {};
      appr.forEach(function(x){ var k = x.staff_id || who(x); var t = by[k] || (by[k] = { name: who(x), amt: 0, n: 0 }); t.amt += amt(x); t.n++; });
      var list = Object.keys(by).map(function(k){ return by[k]; }).sort(function(a, b){ return b.amt - a.amt; }), mx = list.length ? list[0].amt || 1 : 1;
      h += pcard('g', 'Sold by tech, ' + when, list.length ? esc(money(sum(appr, amt))) + ' <small>approved</small>' : 'Nothing approved yet',
        list.length ? legend([['is-g', plural(appr.length, 'upsell')], ['', plural(list.length, 'tech')]]) : '<div class="pc-s">Approve what the team logs and it adds up here.</div>',
        list.length ? '<div class="pc-rows">' + list.map(function(t){ return '<button type="button" class="pc-r upp-tech" data-up-plist="approved" aria-label="' + esc(t.name + ', ' + money(t.amt) + ' approved, see the full list') + '">' + avc(t.name) + '<span class="pc-t"><b>' + esc(shortName(t.name)) + '</b><span class="upp-bar"><i style="--w:' + (t.amt / mx * 100).toFixed(1) + '%;--c:var(--pgx-' + tone(t.name) + 'k)"></i></span></span><span class="pc-amt">' + money(t.amt) + '</span>' + chev + '</button>'; }).join('') + '</div>' : '', 'upp-sold');
    } else {
      h += pcard('g', 'Approved, ' + when, appr.length ? esc(money2(sum(appr, earned))) + ' <small>earned</small>' : 'Nothing approved yet',
        appr.length ? legend([['is-g', plural(appr.length, 'upsell') + ' approved'], ['', esc(money(sum(appr, amt))) + ' sold']]) : '<div class="pc-s">Log one after a job. It counts once a manager approves it.</div>',
        appr.length ? '<div class="pc-rows">' + appr.map(function(x){ return '<button type="button" class="pc-r" data-up-plist="approved" aria-label="' + esc((x.customer || label(x)) + ', see the full list') + '"><span class="pc-ic">' + ic('check', 20) + '</span><span class="pc-t"><b>' + esc(x.customer || label(x)) + '</b><span>' + esc((x.customer ? label(x) + ', ' : '') + (x.date ? new Date(String(x.date).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')) + '</span></span><span class="pc-amt">+' + money2(earned(x)) + '</span>' + chev + '</button>'; }).join('') + '</div>' : '');
    }
    return h + '<button type="button" class="pgm-card pgm-morebtn" data-up-pmore aria-expanded="' + phoneMore + '"><span class="pgm-grow"><b>All upsells</b><small>Other months, what’s selling' + (mgr ? ', payroll' : '') + ' and every upsell</small></span>' + ic('chevron-down', 20) + '</button></div>';
  }
  // Managers: set, change or clear the goal from the month on view onward.
  function editGoal(){
    if(!isManager()) return;
    var g = goalOf(month) || {}, from = longMonth(month);
    var body = document.createElement('div');
    body.className = 'up-goal-form';
    body.innerHTML = '<label class="m3-field"><span>Team goal for ' + esc(from) + '</span><input id="up-goal-amt" inputmode="decimal" autocomplete="off" placeholder="$3,000" value="' + (g.goal ? esc(String(g.goal)) : '') + '"></label>'
      + '<p class="up-goal-help">Approved upsells from the whole team count toward it. It stays the goal for the months after ' + esc(from) + ' until you change it.</p>'
      + (g.set_in && g.set_in !== month && g.goal ? '<p class="up-goal-help">Right now the goal comes from ' + esc(monthName(g.set_in)) + '.</p>' : '');
    var input = body.querySelector('input');
    input.addEventListener('input', function(){ input.closest('.m3-field').classList.remove('is-bad'); });
    async function save(amount){
      try{
        var r = await HubDB.client.rpc('hub_upsell_goal_save', { p_month: month, p_amount: amount });
        if(r.error) throw r.error;
        var d = r.data || {};
        goals[month] = { goal: d.goal == null ? null : Number(d.goal), sold: Number(d.sold) || 0, set_in: d.set_in || null };
        Object.keys(goals).forEach(function(k){ if(k > month) delete goals[k]; });   // later months may inherit it
        animNextGoal = true; paintGoal(month);
        if(view === 'month') loadGoals([-5, -4, -3, -2, -1, 0].map(function(n){ return shiftMonth(month, n); }), true);
        if(window.hhSnack) hhSnack(amount == null ? from + ' goal cleared' : from + ' goal set to ' + money(amount));
        return true;
      }catch(err){
        var m = String(err && err.message || err).replace(/^.*?:\s*/, '');
        if(window.hhSnack) hhSnack('Couldn’t save the goal: ' + m, { kind: 'error' }); else alert(m);
        return false;
      }
    }
    var actions = [{ label: 'Cancel', kind: 'text', run: function(){} }];
    if(g.goal && g.set_in === month) actions.unshift({ label: 'Clear goal', kind: 'text', run: function(){ return save(null); } });
    actions.push({ label: 'Save goal', kind: 'filled', run: function(){
      var v = parseFloat(String(input.value).replace(/[$,\s]/g, ''));
      if(!(v >= 1) || v >= 10000000){ input.closest('.m3-field').classList.add('is-bad'); if(window.hhSnack) hhSnack('Enter a goal in dollars, like 3000.', { kind: 'error' }); input.focus(); return false; }
      return save(Math.round(v * 100) / 100);
    } });
    window.hhSheet({ title: g.goal ? 'Edit team goal' : 'Set a team goal', body: body, actions: actions });
    setTimeout(function(){ input.focus(); input.select(); }, 250);
  }

  function render(){
    var host = $('up-body'); if(!host || reactOn()) return;
    if(rows === null){ host.innerHTML = '<div class="up-loading">' + (window.hhSkeleton ? '' : 'Loading…') + '</div>'; if(window.hhSkeleton) hhSkeleton(host.firstChild, 4); return; }
    if(rows === 'error'){ host.innerHTML = '<div class="empty-state">Upsells couldn’t load. Check your signal and reopen this page.</div>'; return; }
    var mgr = isManager(), thisMonth = monthKey(new Date());
    loadGoal(month);
    if(view === 'month' && mgr) loadGoals([-5, -4, -3, -2, -1, 0].map(function(n){ return shiftMonth(month, n); }));
    setTimeout(countGoal, 0);
    var inMonth = rows.filter(function(x){ return monthOf(x) === month; });
    var scope = mgr ? inMonth : inMonth.filter(mine);
    var appr = scope.filter(function(x){ return status(x) === 'approved'; });
    var sold = sum(appr, amt);
    var earn = sum(appr, earned);
    var waitingAll = rows.filter(function(x){ return status(x) === 'submitted' && (mgr || mine(x)); });
    var waitElsewhere = waitingAll.filter(function(x){ return monthOf(x) !== month; });
    var prods = anyProducts(scope);
    var html = heroHtml(earn, appr.length, waitingAll.length, sold, prods) + phoneHtml(scope, appr, waitingAll), phone = phoneUi();

    html += '<div class="up-month"><button type="button" class="rq-icon-btn" data-up-month="-1" aria-label="Previous month">' + ic('chevron-left', 20) + '</button>'
      + '<strong>' + esc(monthName(month)) + '</strong>'
      + '<button type="button" class="rq-icon-btn" data-up-month="1" aria-label="Next month"' + (month >= thisMonth ? ' disabled' : '') + '>' + ic('chevron-right', 20) + '</button>'
      + (month !== thisMonth ? '<button type="button" class="rq-link" data-up-month="0">This month</button>' : '') + '</div>';

    // Nothing at all in this month (logged, waiting, approved or declined): keep the summary (and the goal strip, so
    // managers can still set a goal) and show one empty card in place of What's selling, Payroll and the list.
    var none = !scope.length;
    var newest = waitElsewhere.map(monthOf).sort().pop();
    var elsewhere = waitElsewhere.length ? '<p class="up-elsewhere">' + ic('clock-hour-4', 18) + '<span>' + plural(waitElsewhere.length, 'more upsell') + ' waiting from other months.</span><button type="button" class="rq-link" data-up-goto="' + newest + '" data-up-wait>Show ' + esc(longMonth(newest)) + '</button></p>' : '';
    html += '<div class="up-grid' + (mgr ? '' : ' is-me') + (none ? ' is-none' : '') + '">';
    // summary (laptops; on phones the hero above carries all of it)
    if(!phone) html += '<section class="up-card up-sum" style="--i:0"><span class="up-sum-ic" aria-hidden="true">' + ic('dollar', 34) + '</span>'
      + '<div class="up-sum-main"><span class="up-lbl">' + (mgr ? 'Commission owed' : 'You’ve earned') + '</span>'
      + '<b class="up-big" data-up-count="' + earn + '">' + money2(earn) + '</b>'
      + '<small>' + Math.round(RATE * 100) + (prods ? '% of approved services, plus product pay' : '% of approved upsells') + '</small>'
      + '<div class="up-minis"><div class="up-mini-sold"><b>' + money(sold) + '</b><span>sold</span></div><div><b>' + appr.length + '</b><span>approved</span></div>'
      + '<div class="' + (waitingAll.length ? 'is-wait' : '') + '" title="' + (mgr ? 'From the team, all months' : 'Yours, all months') + '"><b>' + waitingAll.length + '</b><span>waiting</span></div></div></div>'
      + goalHtml() + '</section>';
    if(none){
      html += '<section class="up-card up-none" style="--i:1">' + elsewhere
        + window.hqEmpty({ icon: 'dollar', title: 'No upsells in ' + longMonth(month) + (month === thisMonth ? ' yet' : ''),
            text: mgr ? 'When a tech logs an upsell it shows up here for you to approve.' : 'Log one after a job and your manager approves it.',
            action: { label: 'Log an upsell', onclick: 'hqUpsellLog()' } })
        + '</section></div>';
      host.innerHTML = html;
      host.classList.toggle('up-anim', animNext); host.classList.toggle('pgm-open', phoneMore);
      if(animNext && window.hqHero && hqHero.phone() && earn) hqHero.count($('up-hn'), earn, money);
      animNext = false;
      return;
    }
    // what's selling
    html += '<section class="up-card up-sell" style="--i:1"><div class="up-card-head"><span class="up-ico" aria-hidden="true">' + ic('activity', 16) + '</span><h3>What’s selling</h3>'
      + seg('data-up-view', view, [['type', 'By type'], ['month', 'By month']], 'What’s selling view') + '</div>'
      + '<div id="up-viz" class="up-viz">' + vizHtml() + '</div></section>';

    // managers: payroll by tech
    if(mgr){
      var byTech = {};
      appr.forEach(function(x){ var k = x.staff_id || who(x); var t = byTech[k] || (byTech[k] = { name: who(x), n: 0, sold: 0, earn: 0 }); t.n++; t.sold += amt(x); t.earn += earned(x); });
      var techs = Object.keys(byTech).map(function(k){ return byTech[k]; }).sort(function(a, b){ return b.earn - a.earn; });
      var top = techs.length ? techs[0].sold || 1 : 1;
      html += '<section class="up-card up-pay" style="--i:2"><div class="up-card-head"><h3>Payroll, ' + esc(longMonth(month)) + '</h3>' + (techs.length ? '<button type="button" class="btn-secondary up-copy" data-up-copy>' + ic('document', 16) + '<span>Copy for payroll</span></button>' : '') + '</div>'
        + (techs.length ? '<div class="up-table-wrap"><table class="up-table"><thead><tr><th>Tech</th><th class="up-share">Share</th><th class="m-num">Sold</th><th class="m-num">Commission</th></tr></thead><tbody>'
          + techs.map(function(t, i){ return '<tr><td><span class="up-who"><span class="rq-av">' + esc(initials(t.name)) + '</span><span><span class="up-who-n">' + esc(t.name) + '</span><small>' + plural(t.n, 'upsell') + '</small></span></span></td>'
            + '<td class="up-share"><span class="up-track is-p"><i style="--w:' + (t.sold / top).toFixed(4) + ';--i:' + Math.min(i, 10) + '"></i></span></td>'
            + '<td class="m-num">' + money(t.sold) + '</td><td class="m-num"><b>' + money2(t.earn) + '</b></td></tr>'; }).join('')
          + '</tbody><tfoot><tr><td>Total</td><td class="up-share"></td><td class="m-num">' + money(sold) + '</td><td class="m-num"><b>' + money2(earn) + '</b></td></tr></tfoot></table></div>'
          : window.hqEmpty({ icon: 'dollar', compact: true, title: 'No approved upsells in ' + monthName(month) + ' yet', text: 'Commission per tech shows here once upsells are approved.' }))
        + '</section>';
    }

    // the month's list (managers see waiting ones first)
    var list = scope.filter(function(x){ return filter === 'all' || status(x) === filter; });
    if(mgr) list = list.filter(function(x){ return status(x) === 'submitted'; }).concat(list.filter(function(x){ return status(x) !== 'submitted'; }));
    var counts = { all: scope.length, submitted: 0, approved: 0, declined: 0 }; scope.forEach(function(x){ counts[status(x)] = (counts[status(x)] || 0) + 1; });
    html += '<section class="up-card up-all" style="--i:3"><div class="up-card-head"><h3>' + (mgr ? 'All upsells' : 'Your upsells') + '</h3>'
      + seg('data-up-filter', filter, [['all', 'All', counts.all], ['submitted', 'Waiting', counts.submitted], ['approved', 'Approved', counts.approved], ['declined', 'Declined', counts.declined]], 'Filter by status') + '</div>'
      + elsewhere
      + (list.length ? '<ul class="up-list">' + list.map(function(x, i){ return item(x, i); }).join('') + '</ul>'
        : window.hqEmpty({ icon: 'dollar', title: scope.length ? 'Nothing with this status' : 'No upsells in ' + monthName(month) + ' yet',
            text: scope.length ? 'Pick another filter to see the rest.' : (mgr ? 'When a tech logs an upsell, it shows up here for you to approve.' : 'Sold a customer something extra on a job? Log it and earn ' + Math.round(RATE * 100) + '% once a manager approves it.'),
            action: scope.length ? null : { label: 'Log an upsell', onclick: 'hqUpsellLog()' } }))
      + '</section>';
    html += '</div>';

    host.innerHTML = html;
    host.classList.toggle('up-anim', animNext); host.classList.toggle('pgm-open', phoneMore);
    var b = host.querySelector('.up-big[data-up-count]'); if(b && animNext) countUp(b, earn);
    if(animNext && window.hqHero && hqHero.phone() && earn) hqHero.count($('up-hn'), earn, money);
    animNext = false;
  }
  function countUp(el, to){
    if(!to || reduced() || !window.requestAnimationFrame) return;
    var t0 = 0, dur = 700;
    var step = function(t){ if(!t0) t0 = t; var k = Math.min(1, (t - t0) / dur); k = 1 - Math.pow(1 - k, 3); el.textContent = money2(to * k); if(k < 1) requestAnimationFrame(step); else el.textContent = money2(to); };
    el.textContent = money2(0); requestAnimationFrame(step);
  }
  function setView(v){
    if(v === view) return;
    var dir = v === 'month' ? 1 : -1; view = v;
    try{ localStorage.setItem('hq-up-view', v); }catch(e){}
    var box = $('up-viz'); if(!box){ render(); return; }
    document.querySelectorAll('#up-body [data-up-view]').forEach(function(b){ var on = b.getAttribute('data-up-view') === v; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
    box.innerHTML = vizHtml();
    if(v === 'month' && isManager()) loadGoals([-5, -4, -3, -2, -1, 0].map(function(n){ return shiftMonth(month, n); }));
    box.classList.remove('is-in-l', 'is-in-r'); void box.offsetWidth; box.classList.add(dir > 0 ? 'is-in-r' : 'is-in-l');
  }

  function item(x, i){
    var st = status(x), mgr = isManager(), own = mine(x);
    var acts = '';
    if(mgr && st === 'submitted') acts = '<div class="up-acts"><button type="button" class="btn-deny" data-up-set="declined" data-id="' + esc(x.id) + '">Decline</button><button type="button" class="btn-primary up-approve" data-up-set="approved" data-id="' + esc(x.id) + '">' + ic('check', 16) + '<span>Approve</span></button></div>';
    else if(mgr && st !== 'submitted') acts = '<button type="button" class="rq-link up-undo" data-up-set="submitted" data-id="' + esc(x.id) + '">Undo ' + (st === 'approved' ? 'approval' : 'decline') + '</button>';
    var canDel = mgr || (own && st === 'submitted');
    var flow = st === 'approved' ? '<i></i>Logged<em></em><i></i>Approved'
      : st === 'declined' ? '<i></i>Logged<em class="n"></em><i class="is-err"></i>Declined'
      : '<i></i>Logged<em class="n"></em><i class="n is-wait"></i>' + (mgr ? 'Waiting for you' : 'Waiting for a manager');
    return '<li class="up-item is-' + st + '" style="--i:' + Math.min(i, 12) + '">'
      + (mgr || !own ? '<span class="rq-av up-av" aria-hidden="true">' + esc(initials(who(x))) + '</span>' : '<span class="up-item-ic" aria-hidden="true">' + ic('dollar', 18) + '</span>')
      + '<div class="up-item-main"><strong>' + esc(x.service || (lines(x).length ? 'Products' : 'Upsell')) + (x.customer ? ' <span class="up-for">· for ' + esc(x.customer) + '</span>' : '') + '</strong>'
        + '<span class="up-meta">' + esc(fmtDay(x.date)) + (mgr || !own ? ', ' + esc(who(x)) : '') + (x.address ? ', ' + esc(x.address) : '') + '</span>'
        + prodLinesHtml(x)
        + (x.notes ? '<p class="up-note">' + esc(x.notes) + '</p>' : '')
        + (x.managerNote ? '<p class="up-note is-mgr">' + ic('info', 14) + esc(x.managerNote) + '</p>' : '')
        + '<div class="up-flow">' + flow + '</div></div>'
      + '<div class="up-item-side"><span class="up-amt-row"><b>' + money(x.amount) + '</b>'
        + (canDel ? '<button type="button" class="rq-icon-btn up-del" data-up-del="' + esc(x.id) + '" aria-label="Delete this upsell">' + ic('trash', 16) + '</button>' : '') + '</span>'
        + (st === 'approved' ? '<span class="up-pill is-ok up-earned">+' + money2(earned(x)) + '</span>' : st === 'submitted' ? '<small>earns ' + money2(earnsOf(x)) + '</small>' : '<span class="up-pill is-err">Declined</span>')
        + acts + '</div>'
      + '</li>';
  }

  // The product lines on a list row: "Faucet cover × 3  $45", the service part first when the sale has both, and the
  // place the units came off (they go back there if it's declined or deleted).
  function prodLinesHtml(x){
    var ls = lines(x); if(!ls.length) return '';
    var from = ls.map(function(p){ return p.place; }).filter(function(v, i, a){ return v && a.indexOf(v) === i; });
    var row = function(name, val){ return '<li><span>' + esc(name) + '</span><b>' + esc(val) + '</b></li>'; };
    return '<ul class="up-plines" aria-label="Products sold">'
      + (x.service ? row(x.service, money(svcAmt(x))) : '')
      + ls.map(function(p){ return row(lineText(p), money((Number(p.qty) || 0) * (Number(p.price) || 0))); }).join('')
      + '</ul>'
      + (from.length ? '<span class="up-pfrom">' + ic('truck', 14) + 'From ' + esc(from.map(placeName).join(', ')) + '</span>' : '');
  }

  // ---------- upsells waiting for approval (managers): the count on the menu's Upsells item ----------
  var queue = null;
  async function loadQueue(){
    if(!isManager() || !window.HubDB) return;
    try{
      var r = await HubDB.client.from(TABLE).select('id, data, created_by, created_by_name, created_at').eq('data->>status', 'submitted').order('created_at', { ascending: false }).limit(50);
      if(r.error) throw r.error;
      queue = (r.data || []).map(function(x){ return Object.assign({}, x.data || {}, { id: x.id, by: x.created_by, byName: x.created_by_name, at: x.created_at }); })
        .filter(function(x){ return status(x) === 'submitted'; });
    }catch(e){ return; }
    renderWidget();
  }
  // Crossing the phone / laptop line (rotating a tablet, the Duo unfolding) redraws, so the summary card comes and goes
  // with the hero instead of showing twice or not at all.
  try{
    var upMq = window.matchMedia('(max-width: 1023px)');
    var onMq = function(){ if($('up-body') && document.querySelector('#upsells.active') && Array.isArray(rows)) render(); };
    if(upMq.addEventListener) upMq.addEventListener('change', onMq); else if(upMq.addListener) upMq.addListener(onMq);
  }catch(e){}
  function renderWidget(){
    if(queue && window.hhNavCount) window.hhNavCount('upsells', queue.length);
  }

  // ---------- actions ----------
  async function setStatus(id, st){
    var x = (Array.isArray(rows) ? rows : []).concat(queue || []).filter(function(r){ return r.id === id; })[0]; if(!x) return;
    var note = '';
    if(st === 'declined'){
      note = prompt('Why is this upsell declined? The tech will see this.', '');
      if(note === null) return;
    }
    var data = Object.assign({}, x); ['id', 'by', 'byName', 'at'].forEach(function(k){ delete data[k]; });
    data.status = st;
    if(st === 'submitted'){ delete data.decidedBy; delete data.decidedByName; delete data.decidedAt; delete data.managerNote; }
    else { data.decidedBy = me().uid || me().username || ''; data.decidedByName = me().username || ''; data.decidedAt = Date.now(); if(note) data.managerNote = note.trim(); }
    if(st === 'approved' && data.rate == null) data.rate = RATE;
    var li = document.querySelector('#up-body .up-item [data-id="' + CSS.escape(id) + '"]'); li = li && li.closest('.up-item');
    var pli = document.querySelector('#up-body [data-up-prow="' + CSS.escape(id) + '"]'); if(pli) pli.classList.add('pgm-out');
    if(li) li.classList.add(st === 'approved' ? 'is-leaving-ok' : 'is-leaving');
    try{
      // Every status change goes through hub_upsell_status, which also moves product units (a decline puts them back
      // on the place they came off; undoing it takes them off again). Who decided and the note ride on the record
      // afterwards. Before the products migration has run, the old direct update does all of it.
      var r = await HubDB.client.rpc('hub_upsell_status', { p_id: id, p_status: st, p_note: (st === 'declined' && data.managerNote) ? data.managerNote : null });
      if(r.error && rpcMissing(r.error)){
        r = await HubDB.client.from(TABLE).update({ data: data }).eq('id', id);
        if(r.error) throw r.error;
      } else if(r.error) throw r.error;
      // hub_upsell_status writes who decided (decidedBy uid, decidedByName, decidedAt, managerNote) itself.
    }catch(e){ if(pli) pli.classList.remove('pgm-out'); if(li) li.classList.remove('is-leaving', 'is-leaving-ok'); hhNotice(serverSays(e) || 'That didn’t save. Check your signal and try again.', 'error'); return; }
    Object.assign(x, data);
    refreshGoal(x);
    if(Array.isArray(rows)){ var inRows = rows.filter(function(r){ return r.id === id; })[0]; if(inRows && inRows !== x) Object.assign(inRows, data); }
    queue = (queue || []).filter(function(r){ return r.id !== id; }).concat(st === 'submitted' ? [x] : []);
    renderWidget();
    // Approve and Decline are one tap from a list, so each says what happened with an Undo (back to waiting).
    var said = st === 'approved' ? 'Approved. ' + who(x) + ' earns ' + money2(earned(x)) + '.' : st === 'declined' ? 'Declined. ' + who(x) + ' has been told.' : '';
    if(said && typeof window.hhSnack === 'function') window.hhSnack(said, { action: 'Undo', ms: 6000, onAction: function(){ setStatus(id, 'submitted'); } });
    else if(said) hhNotice(said, 'success');
    if($('up-body') && document.querySelector('#upsells.active')) setTimeout(render, li || pli ? 320 : 0);
  }
  // After hub_upsell_status: who decided, when, and the decline note, merged into the record as it is now on the
  // server (so nothing the server wrote is overwritten). The status itself is not touched here.
  async function patchMeta(id, data){
    try{
      var cur = await HubDB.client.from(TABLE).select('data').eq('id', id).limit(1);
      var d = cur && !cur.error && cur.data && cur.data[0] && cur.data[0].data; if(!d) return;
      var next = Object.assign({}, d);
      ['decidedBy', 'decidedAt', 'managerNote'].forEach(function(k){ if(data[k] === undefined) delete next[k]; else next[k] = data[k]; });
      if(JSON.stringify(next) === JSON.stringify(d)) return;
      await HubDB.client.from(TABLE).update({ data: next }).eq('id', id);
    }catch(e){}
  }
  async function remove(id){
    var x = (rows || []).filter(function(r){ return r.id === id; })[0]; if(!x) return;
    var back = lines(x).length && status(x) !== 'declined' ? ' The products go back to ' + lines(x).map(function(p){ return placeName(p.place); }).filter(function(v, i, a){ return v && a.indexOf(v) === i; }).join(' and ') + '.' : '';
    if(!await hqConfirm('Delete this upsell (' + label(x) + ', ' + money(x.amount) + ')?' + (status(x) === 'approved' ? ' It also comes off the Leaderboard and payroll.' : '') + back)) return;
    try{
      // hub_upsell_delete puts product units back first (unless it was declined); the old direct delete before the
      // products migration has run.
      var r = await HubDB.client.rpc('hub_upsell_delete', { p_id: id });
      if(r.error && rpcMissing(r.error)) r = await HubDB.client.from(TABLE).delete().eq('id', id);
      if(r.error) throw r.error;
    }
    catch(e){ hhNotice(serverSays(e) || 'That upsell couldn’t be deleted. Check your signal and try again.', 'error'); return; }
    rows = rows.filter(function(r){ return r.id !== id; }); render(); refreshGoal(x); hhNotice('Upsell deleted.', 'success');
  }
  function copyPayroll(){
    var appr = (rows || []).filter(function(x){ return String(x.date || x.at || '').slice(0, 7) === month && status(x) === 'approved'; });
    var byTech = {};
    appr.forEach(function(x){ var k = who(x); var t = byTech[k] || (byTech[k] = { n: 0, sold: 0, earn: 0, units: 0 }); t.n++; t.sold += Number(x.amount) || 0; t.earn += earned(x); t.units += lines(x).reduce(function(u, p){ return u + (Number(p.qty) || 0); }, 0); });
    var out = ['Upsell commission, ' + monthName(month) + ' (' + Math.round(RATE * 100) + (anyProducts(appr) ? '% of approved services, plus the set pay per product' : '% of approved upsells') + ')'];
    Object.keys(byTech).sort().forEach(function(k){ var t = byTech[k]; out.push(k + ': ' + money2(t.earn) + ' (' + t.n + ' upsell' + (t.n === 1 ? '' : 's') + ', ' + money2(t.sold) + ' sold' + (t.units ? ', ' + t.units + ' product' + (t.units === 1 ? '' : 's') : '') + ')'); });
    var total = appr.reduce(function(t, x){ return t + earned(x); }, 0);
    out.push('Total: ' + money2(total));
    var text = out.join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function(){ hhNotice('Copied. Paste it into payroll or a message.', 'success'); }, function(){ prompt('Copy this for payroll:', text); });
  }

  // ---------- products (hub_products; js/products.js edits them) ----------
  // Active products in their set order, read when the log dialog opens (kept for a minute). Before the products
  // migration has run the table isn't there: the list is empty and the dialog is the service-only form it always was.
  var products = null, productsTs = 0;
  async function loadProducts(){
    if(products && Date.now() - productsTs < 60000) return products;
    try{
      var r = await HubDB.client.from('hub_products').select('id, name, photo, price, earn, pos').eq('active', true).order('pos', { ascending: true });
      if(r.error) throw r.error;
      products = (r.data || []).filter(function(p){ return p && p.id && p.name; }); productsTs = Date.now();
    }catch(e){ products = products || []; }
    return products;
  }
  // A product photo: a full URL as is; a path in the private photo store through a signed link (js/products.js may
  // offer its own resolver as hqProducts.photoUrl).
  var PHOTO_BUCKET = 'hub-asset-uploads';
  function photoUrl(path){
    path = String(path || ''); if(!path) return Promise.resolve('');
    if(/^(https?:|data:|blob:)/.test(path)) return Promise.resolve(path);
    try{ if(window.hqProducts && typeof hqProducts.photoUrl === 'function') return Promise.resolve(hqProducts.photoUrl(path)).catch(function(){ return ''; }); }catch(e){}
    return window.HubDB && HubDB.fileUrl ? HubDB.fileUrl(PHOTO_BUCKET, path).catch(function(){ return ''; }) : Promise.resolve('');
  }
  // Trucks: the one a person drives (Team Directory, js/app.js empProfileData) and every truck Hero HQ knows, as
  // js/asset-trucks.js lists them. Stock places are 'shop' or a truck name exactly as written there.
  function truckOf(uid){
    var p = (window.empProfileData || []).filter(function(r){ return r && uid && (r.staffId === uid || r.id === 'login-' + uid); })[0];
    return p ? String(p.truck || '').trim() : '';
  }
  function truckNames(){
    var seen = {}, out = [];
    var add = function(t){ t = String(t || '').trim(); var k = t.toLowerCase(); if(!t || seen[k]) return; seen[k] = 1; out.push(t); };
    (window.TRUCK_DEFAULTS || ['Truck 1', 'Truck 2', 'Truck 3', 'Truck 4', 'Truck 5']).forEach(add);
    (window.empProfileData || []).forEach(function(p){ if(p) add(p.truck); });
    return out.sort(function(a, b){ return a.localeCompare(b, undefined, { numeric: true }); });
  }
  function placeName(pl){ return pl === 'shop' ? 'the shop' : String(pl || ''); }
  var MINUS = '<svg class="hh-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12h12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var PLUS = '<svg class="hh-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 6v12M6 12h12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

  // ---------- saving an upsell (no DOM) ----------
  // Used by the legacy dialog below and by the React log sheet (src/upsells/LogSheet.jsx through window.hqUpsellData).
  // data: the record as the form built it (staff_id, employee, service, amount = the service part, customer, address,
  // date, notes, rate, status, ...). picked: the products with qty > 0 ({ id, name, price, earn, qty }). place: where
  // the units came from when the form asked ('' otherwise). Resolves with the record as stored (id, by, byName, at,
  // product lines filled, amount = service + products); throws with a sentence to show when it can't save.
  async function saveUpsell(data, picked, place){
    data = Object.assign({}, data); picked = picked || [];
    var uid = me().uid, name = me().username || '';
    var amount = Number(data.amount) || 0;
    var pTot = picked.reduce(function(t, p){ return t + (Number(p.qty) || 0) * (Number(p.price) || 0); }, 0);
    if(picked.length){ data.products = picked.map(function(p){ return { product_id: p.id, qty: p.qty }; }); if(place) data.place = place; }
    var id = null;
    try{
      // hub_upsell_log saves it, fills each product's name, price and pay as they are now, adds them to the amount
      // and takes the units off the truck. Before the products migration has run, a service-only upsell is
      // inserted directly as it always was.
      var r = await HubDB.client.rpc('hub_upsell_log', { p_data: data });
      if(r.error && rpcMissing(r.error) && !picked.length){
        id = HubDB.newId();
        r = await HubDB.client.from(TABLE).insert({ id: id, data: data });
        if(r.error) throw r.error;
      } else if(r.error) throw r.error;
      else id = typeof r.data === 'string' ? r.data : (r.data && (r.data.id || r.data.hub_upsell_log)) || HubDB.newId();
    }catch(ex){
      var e = new Error(serverSays(ex) || (rpcMissing(ex) ? 'Products can’t be logged yet. Log the service on its own for now.' : 'That didn’t save. Check your signal and try again.'));
      e.cause = ex; throw e;
    }
    // What the server stored, drawn now; the next load brings the record exactly as saved.
    var pl = place || truckOf(data.staff_id) || '';
    if(picked.length){
      data.products = picked.map(function(p){ return { product_id: p.id, name: p.name, qty: p.qty, price: Number(p.price) || 0, earn: Number(p.earn) || 0, place: pl }; });
      data.amount = Math.round((amount + pTot) * 100) / 100;
      delete data.place;
    }
    data.id = id; data.by = uid; data.byName = name; data.at = new Date().toISOString();
    // The React page and Home read again; the React page opens the month it was logged in.
    try{ document.dispatchEvent(new CustomEvent('hq:upsells-changed', { detail: { month: String(data.date).slice(0, 7), id: id } })); document.dispatchEvent(new CustomEvent('hq:home-refresh')); }catch(e){}
    return data;
  }
  // What the React log sheet needs from this file: the service list, products, trucks and the save above.
  window.hqUpsellData = {
    SERVICES: SERVICES.slice(), RATE: RATE, MAX_AMOUNT: MAX_AMOUNT,
    loadProducts: loadProducts, photoUrl: photoUrl, truckOf: truckOf, truckNames: truckNames, parseMoney: parseMoney,
    staff: function(){ return window.HubDB && HubDB.staffDirectory ? HubDB.staffDirectory().then(function(l){ return (l || []).filter(function(s){ return s.active !== false; }); }).catch(function(){ return []; }) : Promise.resolve([]); },
    save: saveUpsell
  };

  // ---------- log dialog ----------
  // What was sold: a service (with its amount) and / or products at their set price, picked with a stepper. The total
  // is the service plus the products. Products come off the truck of the person it's for; when they have no truck in
  // the Team Directory, or a manager logs it for someone else, "Came from" asks which truck (or the shop).
  // With the React page on, the React sheet opens instead (window.hqUpsellLogSheet, set by src/upsells); this dialog
  // stays for ?upsells=old and for the moment before the React page has loaded.
  window.hqUpsellLog = function(){
    if(reactOn() && typeof window.hqUpsellLogSheet === 'function') return window.hqUpsellLogSheet();
    return legacyLog();
  };
  async function legacyLog(){
    var mgr = isManager(), uid = me().uid, name = me().username || '';
    var d = document.getElementById('up-dialog');
    if(!d){ d = document.createElement('div'); d.id = 'up-dialog'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    var opener = document.activeElement;
    var staffSel = '';
    var listP = mgr ? HubDB.staffDirectory().catch(function(){ return []; }) : Promise.resolve([]);
    var prodP = loadProducts();
    var list = [], prods = [];
    try{ list = (await listP || []).filter(function(s){ return s.active !== false; }); }catch(e){}
    try{ prods = (await prodP || []).slice(); }catch(e){}
    if(mgr){
      if(!list.some(function(s){ return s.user_id === uid; })) list.unshift({ user_id: uid, display_name: name });
      staffSel = '<div class="field-row"><label class="field-label" for="up-staff">Who sold it?</label><select class="field-input" id="up-staff">' + list.map(function(s){ return '<option value="' + esc(s.user_id) + '"' + (s.user_id === uid ? ' selected' : '') + '>' + esc(s.display_name) + (s.user_id === uid ? ' (you)' : '') + '</option>'; }).join('') + '</select></div>';
    }
    var hasP = prods.length > 0, qty = {};
    var prodHtml = hasP ? '<fieldset class="up-prods" id="up-prods"><legend class="field-label">Products <span class="up-opt">(set price)</span></legend><ul class="up-pl">'
      + prods.map(function(p){
        var nm = esc(p.name);
        return '<li class="up-p" data-pid="' + esc(p.id) + '"><span class="up-p-img" aria-hidden="true">' + ic('tag', 20) + '</span>'
          + '<span class="up-p-t"><b>' + nm + '</b><small>' + money2(p.price) + ' each</small></span>'
          + '<span class="up-step" role="group" aria-label="' + nm + ' quantity"><button type="button" class="up-step-b" data-up-dec aria-label="One fewer ' + nm + '" disabled>' + MINUS + '</button>'
          + '<output class="up-step-n" aria-live="polite" aria-label="' + nm + ' quantity">0</output>'
          + '<button type="button" class="up-step-b" data-up-inc aria-label="One more ' + nm + '">' + PLUS + '</button></span></li>';
      }).join('') + '</ul></fieldset>'
      + '<div class="field-row up-from" id="up-from-row" hidden><label class="field-label" for="up-from">Came from</label><select class="field-input" id="up-from"></select><p class="up-from-h" id="up-from-h"></p></div>' : '';
    d.innerHTML = '<div class="sa-dialog-card up-dialog-card" role="dialog" aria-modal="true" aria-labelledby="up-dialog-t"><div class="sa-dialog-head"><h5 id="up-dialog-t">Log an upsell</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>'
      + '<form class="sa-dialog-body hq-event-form" novalidate>'
      + staffSel
      + '<div class="row2"><div class="field-row"><label class="field-label" for="up-svc">What did you sell?</label><select class="field-input" id="up-svc"><option value="" selected disabled>Choose a service</option>'
        + (hasP ? '<option value="__none">None, products only</option>' : '')
        + SERVICES.map(function(s){ return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('') + '</select>'
        + '<input class="field-input up-other" id="up-other" type="text" maxlength="80" placeholder="What was it?" hidden></div>'
        + '<div class="field-row" id="up-amt-row"><label class="field-label" for="up-amt">' + (hasP ? 'Service amount' : 'Upsell amount') + '</label><div class="up-amt"><span>$</span><input class="field-input" id="up-amt" type="text" inputmode="decimal" autocomplete="off" maxlength="16" placeholder="0"></div></div></div>'
      + prodHtml
      + '<p class="up-preview" id="up-preview" aria-live="polite"></p>'
      + '<div class="row2"><div class="field-row"><label class="field-label" for="up-cust">Customer Name <span class="sa-req" aria-hidden="true">*</span></label><input class="field-input" id="up-cust" type="text" maxlength="80" placeholder="Customer’s name" required aria-required="true" autocomplete="off"></div>'
        + '<div class="field-row"><label class="field-label" for="up-date">Job date</label><input class="field-input" id="up-date" type="date" value="' + dkey(new Date()) + '" max="' + dkey(new Date()) + '"></div></div>'
      + '<div class="field-row"><label class="field-label" for="up-addr">Customer address <span class="sa-req" aria-hidden="true">*</span></label><input class="field-input" id="up-addr" type="text" maxlength="120" placeholder="Street and city" required aria-required="true" autocomplete="off"></div>'
      + '<div class="field-row"><label class="field-label" for="up-notes">Notes <span class="up-opt">(optional)</span></label><textarea class="field-input" id="up-notes" rows="2" maxlength="400" placeholder="Anything the manager should know, like the invoice number"></textarea></div>'
      + '<p class="up-err" id="up-err" role="alert" hidden></p>'
      + '<div class="sb-dialog-actions hq-event-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary" data-save>' + (mgr ? 'Save upsell' : 'Send for approval') + '</button></div></form></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    // photos fill in as their links arrive
    prods.forEach(function(p){
      if(!p.photo) return;
      photoUrl(p.photo).then(function(u){
        var box = u && d.querySelector('.up-p[data-pid="' + CSS.escape(p.id) + '"] .up-p-img'); if(!box) return;
        var im = new Image(); im.alt = ''; im.decoding = 'async'; im.onload = function(){ box.innerHTML = ''; box.appendChild(im); box.classList.add('has-img'); }; im.src = u;
      });
    });
    var svc = '';
    var staffId = function(){ return mgr && $('up-staff') ? $('up-staff').value : uid; };
    var units = function(){ return prods.reduce(function(t, p){ return t + (qty[p.id] || 0); }, 0); };
    var pTotal = function(){ return prods.reduce(function(t, p){ return t + (qty[p.id] || 0) * (Number(p.price) || 0); }, 0); };
    var pEarn = function(){ return prods.reduce(function(t, p){ return t + (qty[p.id] || 0) * (Number(p.earn) || 0); }, 0); };
    var svcAmount = function(){ if(svc === '__none') return 0; var v = parseMoney($('up-amt').value); return isNaN(v) ? 0 : v; };
    // "Came from": only with products, and only when the person has no truck or a manager logs for someone else.
    var fromKey = '';
    var syncFrom = function(){
      var row = $('up-from-row'); if(!row) return;
      var who_ = staffId(), truck = truckOf(who_), need = units() > 0 && (!truck || (mgr && who_ !== uid));
      row.hidden = !need;
      var key = who_ + '|' + truck; if(key === fromKey) return; fromKey = key;
      var sel = $('up-from'), keep = sel.value;
      var opts = (truck ? [truck] : []).concat(['shop']).concat(truckNames().filter(function(t){ return t.toLowerCase() !== truck.toLowerCase(); }));
      sel.innerHTML = (truck ? '' : '<option value="" selected disabled>Pick a truck or the shop</option>')
        + opts.map(function(o){ return '<option value="' + esc(o) + '">' + esc(o === 'shop' ? 'Shop' : o) + (o === truck ? ' (their truck)' : '') + '</option>'; }).join('');
      if(keep && opts.indexOf(keep) >= 0) sel.value = keep; else if(truck) sel.value = truck;
      $('up-from-h').textContent = truck ? 'The units come off this place. They go back if it’s declined.' : 'No truck in the Team Directory for them, so say where the units came from.';
    };
    var preview = function(){
      var s = svcAmount(), pt = pTotal(), tot = s + pt, p = $('up-preview');
      var earn = s * RATE + pEarn(), them = mgr && staffId() !== uid;
      var parts = pt > 0 && s > 0 ? ' (' + money2(s) + ' service + ' + money2(pt) + ' products)' : '';
      p.innerHTML = tot > 0 ? ic('dollar', 16) + '<span>' + (pt > 0 ? 'Total <b>' + money2(tot) + '</b>' + esc(parts) + '. ' : '') + (them ? 'They earn ' : 'You earn ') + '<b>' + money2(earn) + '</b>'
        + (pt > 0 ? '' : ' (' + Math.round(RATE * 100) + '%)') + (mgr ? '' : ' once a manager approves it') + '.</span>' : '';
      p.classList.toggle('is-on', tot > 0);
      syncFrom();
    };
    var setQty = function(li, n){
      var id = li.getAttribute('data-pid'); n = Math.max(0, Math.min(99, n)); qty[id] = n;
      li.querySelector('.up-step-n').textContent = n; li.classList.toggle('is-on', n > 0);
      li.querySelector('[data-up-dec]').disabled = n <= 0; li.querySelector('[data-up-inc]').disabled = n >= 99;
      preview();
    };
    d.querySelectorAll('.up-p').forEach(function(li){
      li.querySelector('[data-up-inc]').onclick = function(){ setQty(li, (qty[li.getAttribute('data-pid')] || 0) + 1); };
      li.querySelector('[data-up-dec]').onclick = function(){ setQty(li, (qty[li.getAttribute('data-pid')] || 0) - 1); };
    });
    $('up-svc').onchange = function(){
      svc = this.value; var o = $('up-other'); o.hidden = svc !== 'Other'; if(!o.hidden) o.focus();
      var none = svc === '__none'; $('up-amt-row').hidden = none; if(none) $('up-amt').value = '';
      preview();
    };
    $('up-amt').oninput = preview; if($('up-staff')) $('up-staff').onchange = preview;
    d.querySelector('form').onsubmit = async function(e){
      e.preventDefault();
      var err = $('up-err'), fail = function(m, f){ err.textContent = m; err.hidden = false; if(f && $(f)) $(f).focus(); return false; };
      err.hidden = true;
      var none = svc === '__none';
      var service = none ? '' : svc === 'Other' ? $('up-other').value.trim() : svc;
      var amount = svcAmount();
      var customer = $('up-cust').value.trim();
      var picked = prods.filter(function(p){ return (qty[p.id] || 0) > 0; });
      if(none && !picked.length) return fail('Add at least one product, or pick the service you sold.', 'up-svc');
      if(!none && !service) return fail(svc === 'Other' ? 'Say what you sold.' : 'Pick what you sold.', svc === 'Other' ? 'up-other' : 'up-svc');
      var amtRaw = none ? '' : $('up-amt').value.trim(), amtVal = parseMoney(amtRaw);
      if(!none && !amtRaw) return fail(hasP ? 'Enter the service amount in dollars.' : 'Enter the upsell amount in dollars.', 'up-amt');
      if(!none && isNaN(amtVal)) return fail('Type the amount in dollars and cents, like 250.00.', 'up-amt');
      if(!none && amtVal < 0.01) return fail('The amount has to be at least $0.01.', 'up-amt');
      if(amount + pTotal() >= MAX_AMOUNT) return fail('That amount looks too big. An upsell has to be under ' + money(MAX_AMOUNT) + '.', 'up-amt');
      if(!customer) return fail('Add the customer’s name so a manager can check the invoice.', 'up-cust');
      if(!$('up-addr').value.trim()) return fail('Add the customer’s address so a manager can match it to the job.', 'up-addr');
      var fromRow = $('up-from-row'), place = fromRow && !fromRow.hidden ? $('up-from').value : '';
      if(picked.length && fromRow && !fromRow.hidden && !place) return fail('Pick where the products came from.', 'up-from');
      var staff = staffId();
      var staffName = mgr && $('up-staff') ? $('up-staff').options[$('up-staff').selectedIndex].text.replace(/ \(you\)$/, '') : name;
      var data = { staff_id: staff, employee: staffName, service: service, amount: amount, customer: customer, address: $('up-addr').value.trim(),
        date: $('up-date').value || dkey(new Date()), notes: $('up-notes').value.trim(), rate: RATE, status: mgr ? 'approved' : 'submitted', ts: Date.now() };
      if(mgr){ data.decidedBy = name; data.decidedAt = Date.now(); }
      var btn = d.querySelector('[data-save]'), label_ = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
      try{
        var sel = picked.map(function(p){ return { id: p.id, name: p.name, price: p.price, earn: p.earn, qty: qty[p.id] }; });
        var saved = await saveUpsell(data, sel, place);
        if(Array.isArray(rows)) rows.unshift(saved);
        month = String(saved.date).slice(0, 7); filter = 'all';
        close(); render(); refreshGoal(saved);
        if(picked.length) setTimeout(load, 800);
        hhNotice(mgr ? 'Saved and approved. ' + staffName + ' earns ' + money2(earnsOf(saved)) + '.' : 'Sent to a manager for approval. You’ll get a notification when it’s decided.', 'success');
        var first = document.querySelector('#up-body .up-item'); if(first) first.classList.add('is-new');
      }catch(ex){ fail(ex.message); }
      btn.disabled = false; btn.textContent = label_;
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var f = mgr ? $('up-staff') : $('up-svc'); if(f) f.focus(); }, 60);
  }

  // ---------- events and wiring ----------
  document.addEventListener('click', function(e){
    var host = $('up-body'); if(!host || !host.contains(e.target)) return;
    var t = e.target.closest('button'); if(!t) return;
    if(t.hasAttribute('data-up-month')){ var n = +t.getAttribute('data-up-month'); month = n === 0 ? monthKey(new Date()) : shiftMonth(month, n); render(); return; }
    if(t.hasAttribute('data-up-filter')){ filter = t.getAttribute('data-up-filter'); render(); return; }
    if(t.hasAttribute('data-up-papprove')){ setStatus(t.getAttribute('data-up-papprove'), 'approved'); return; }
    if(t.hasAttribute('data-up-plist')){ phoneMore = true; filter = t.getAttribute('data-up-plist'); render(); var la = host.querySelector('.up-all'); if(la) la.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); return; }
    if(t.hasAttribute('data-up-pmore')){
      var row = t.closest('[data-up-prow]');
      if(row){ phoneMore = true; filter = 'submitted'; render(); var l = host.querySelector('.up-all'); if(l) l.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); return; }
      phoneMore = !phoneMore; t.setAttribute('aria-expanded', String(phoneMore)); host.classList.toggle('pgm-open', phoneMore); return; }
    if(t.hasAttribute('data-up-view')){ setView(t.getAttribute('data-up-view')); return; }
    if(t.hasAttribute('data-up-goto')){ month = t.getAttribute('data-up-goto'); if(t.hasAttribute('data-up-wait')) filter = 'submitted'; render(); return; }
    if(t.hasAttribute('data-up-set')){ setStatus(t.getAttribute('data-id'), t.getAttribute('data-up-set')); return; }
    if(t.hasAttribute('data-up-del')){ remove(t.getAttribute('data-up-del')); return; }
    if(t.hasAttribute('data-up-copy')){ copyPayroll(); return; }
    if(t.hasAttribute('data-up-goal-edit')){ editGoal(); return; }
    if(t.hasAttribute('data-up-goal-retry')){ loadGoal(month, true); return; }
  });
  function wire(){
    var screen = $('upsells'); if(!screen || screen.__wired) return; screen.__wired = true;
    new MutationObserver(function(){ if(screen.classList.contains('active')){ animNext = true; render(); signedIn(); } }).observe(screen, { attributes: true, attributeFilter: ['class'] });
  }
  var live = false, liveT = 0;
  var liveQ = false;
  function signedIn(){
    wire();
    if(isManager()){
      loadQueue();
      if(!liveQ && window.HubDB && HubDB.subscribe){ liveQ = true; var qt = 0; HubDB.subscribe(TABLE, function(){ clearTimeout(qt); qt = setTimeout(loadQueue, 500); }); }
    }
    var s = $('upsells'); if(!(s && s.classList.contains('active')) || reactOn()) return;
    load();
    if(!live && window.HubDB && HubDB.subscribe){ live = true; HubDB.subscribe(TABLE, function(){ clearTimeout(liveT); liveT = setTimeout(function(){ var s = $('upsells'), on = s && s.classList.contains('active'); Object.keys(goals).forEach(function(k){ if((k !== month || !on) && goals[k] !== 'loading') delete goals[k]; }); if(on){ load(); loadGoal(month, true); } else rows = rows && rows !== 'error' ? rows : null; }, 400); }); }
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  // The React page approved, declined, deleted or logged something: the menu count reads the queue again.
  var qT = 0;
  document.addEventListener('hq:upsells-changed', function(){ clearTimeout(qT); qT = setTimeout(loadQueue, 300); });
  // The React page could not load on this device: this page draws after all.
  document.addEventListener('hq:upsells-fallback', function(){ if(window.authUser) signedIn(); });
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(signedIn, 1000); };
  if(window.authUser) setTimeout(signedIn, 1000);
})();
