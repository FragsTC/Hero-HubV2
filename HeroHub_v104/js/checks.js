// Checks (More > Checks): checks collected at jobs.
// A tech logs a check (customer, address, amount, check number, date on the check, optional photo). The office is
// notified, can set when to be reminded, and marks it received when the check reaches the office. Every Monday at
// 8 AM Eastern each tech still holding checks is told to turn them in, and the people on the summary list get the
// count, the total and who logged each one (database: hub_checks, hub_check_settings and the hub_check_* functions,
// migration 20261207000000_hub_checks.sql in the pricing calculator repo).
(function(){
  'use strict';
  var BUCKET = 'hub-check-photos';
  var rows = [], loaded = false, chan = null, filter = null, staffList = [], settings = null;
  var pendingDelete = {};   // id -> timer: deleted after the Undo has gone
  function $(id){ return document.getElementById(id); }
  function db(){ return window.HubDB && window.HubDB.client; }
  function me(){ var a = window.authUser || {}; return a.uid || a.id || a.user_id || ''; }
  function isMgr(){ var r = String((window.authUser || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function initials(n){ var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function first(n){ return String(n || '').split(' ')[0]; }
  function snack(m, o){ if(window.hhSnack) return window.hhSnack(m, o || {}); if(window.hhToast) window.hhToast(m); }
  function errText(e){ var m = e && (e.message || e.error_description) || String(e || ''); return m.replace(/^DUPLICATE:\s*/, '').replace(/^.*?:\s*(?=[A-Z])/, ''); }
  function key(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ return key(new Date()); }
  function addDays(k, n){ var d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return key(d); }
  function fmtDate(k){ var t = today(); if(k === t) return 'Today'; if(k === addDays(t, 1)) return 'Tomorrow'; if(k === addDays(t, -1)) return 'Yesterday'; return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function fmtShort(k){ var t = today(); if(k === t) return 'today'; if(k === addDays(t, 1)) return 'tomorrow'; var d = new Date(k + 'T12:00:00'); return Math.abs(d - new Date()) < 6 * 864e5 ? d.toLocaleDateString('en-US', { weekday: 'short' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
  function fmtTime(ts){ var d = new Date(ts); return fmtDate(key(d)) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function money(n){ return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function moneyShort(n){ n = Number(n || 0); return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function overdue(r){ return r.status === 'out' && r.remind_on <= today(); }
  function stateOf(r){ return r.status === 'received' ? 'received' : overdue(r) ? 'overdue' : 'out'; }
  function mine(){ var u = me(); return rows.filter(function(r){ return r.created_by === u; }); }
  function visible(){ return (isMgr() ? rows : mine()).filter(function(r){ return !pendingDelete[r.id]; }); }
  function pill(r){
    var s = stateOf(r);
    if(s === 'received') return '<span class="ck-pill is-ok">' + ic('check', 14) + 'Received</span>';
    if(s === 'overdue') return '<span class="ck-pill is-late">Overdue</span>';
    return isMgr() ? '<span class="ck-pill is-wait">Remind ' + esc(fmtShort(r.remind_on)) + '</span>' : '<span class="ck-pill is-wait">With you</span>';
  }

  // ---------- data ----------
  // Until the first load lands the page shows its header with a loading state; if that load fails (or takes over
  // 20 s) it says so with a Try again button, and tries again by itself when the browser comes back online.
  // Once checks have loaded, a failed refresh keeps what is on screen.
  var loadErr = '', loading = false;
  async function load(){
    if(!db() || !window.authUser) return;
    if(!loaded){ loading = true; loadErr = ''; paintStatus(); }
    var since = new Date(); since.setDate(since.getDate() - 120);
    var res;
    try{
      res = await Promise.race([
        db().from('hub_checks').select('*').or('status.eq.out,created_at.gte.' + since.toISOString()).order('created_at', { ascending: false }).limit(500),
        new Promise(function(_, rej){ setTimeout(function(){ var e = new Error('It’s taking too long to reach Hero HQ. Try again in a moment.'); e.ckSlow = true; rej(e); }, 20000); })
      ]);
    }
    catch(e){ res = { error: e }; }
    if(res.error){
      if(window.console) console.warn('Hero HQ: checks', res.error);
      loading = false;
      if(!loaded){ loadErr = navigator.onLine === false ? 'You’re offline. Checks will load when you’re back online.' : (res.error && res.error.ckSlow ? res.error.message : 'Check your connection and try again.'); paintStatus(); }
      return;
    }
    rows = res.data || []; loaded = true; loading = false; loadErr = '';
    if(isMgr() && !settings){
      var s = null; try{ s = await db().from('hub_check_settings').select('summary_to').eq('id', 1).maybeSingle(); }catch(e){}
      settings = (s && s.data) || { summary_to: [] };
    }
    paint();
    if(!chan && db().channel){
      chan = db().channel('hub-checks-' + Math.random().toString(36).slice(2))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_checks' }, function(){ clearTimeout(load.t); load.t = setTimeout(load, 250); })
        .subscribe();
    }
  }
  async function rpc(fn, args){ var res = await db().rpc(fn, args); if(res.error) throw res.error; return res.data; }
  async function staff(){
    if(staffList.length) return staffList;
    try{ var st = window.HubDB && HubDB.staffDirectory ? await HubDB.staffDirectory() : []; staffList = (st || []).filter(function(s){ return s.active !== false && s.user_id; }); }catch(e){}
    return staffList;
  }
  function staffName(u){ var s = staffList.filter(function(x){ return x.user_id === u; })[0]; return s ? (s.display_name || s.email || '') : ''; }

  // ---------- the overview cards ----------
  // What matters is getting every check in, not how many came in: the cards show what is still out, what is past
  // its reminder (the three that have waited longest), how long each one has been out, and who is holding them.
  var WAY = 3;              // days past the reminder before a check counts as way overdue
  var STRIP_MAX = 10;       // the timeline runs from today to 10+ days out
  var BUCKETS = [['On time', 'Not at its reminder yet'], ['Past reminder', 'Past the reminder, up to ' + WAY + ' days'], ['Way overdue', 'More than ' + WAY + ' days past the reminder']];
  var shown = {};           // last number painted per counter, so repaints count from there and not from 0
  var animateNext = true;   // the first paint after loading grows the bars and counts up
  function daysBetween(a, b){ return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5); }
  function daysOut(r){ return Math.max(0, daysBetween(key(new Date(r.created_at)), today())); }
  function daysOver(r){ return r.remind_on ? daysBetween(r.remind_on, today()) : 0; }
  function bucket(r){ return !overdue(r) ? 0 : daysOver(r) > WAY ? 2 : 1; }
  var TONE = ['ok', 'warn', 'err'];
  function sumOf(a){ return a.reduce(function(t, r){ return t + Number(r.amount || 0); }, 0); }
  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : many); }
  function reduced(){ return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function counter(id, v, cls){ return '<div class="ck-big' + (cls ? ' ' + cls : '') + '" id="' + id + '" data-ck-count="' + v + '">' + moneyShort(reduced() ? v : id in shown ? shown[id] : animateNext ? 0 : v) + '</div>'; }
  function countUp(){
    document.querySelectorAll('#checks-root [data-ck-count]').forEach(function(el){
      var to = +el.getAttribute('data-ck-count'), from = el.id in shown ? shown[el.id] : animateNext ? 0 : to; shown[el.id] = to;
      if(from === to || reduced()){ el.textContent = moneyShort(to); return; }
      var t0 = performance.now(), dur = 700;
      (function step(now){
        var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        el.textContent = moneyShort(k < 1 ? Math.round(from + (to - from) * e) : to);
        if(k < 1 && el.isConnected) requestAnimationFrame(step);
      })(t0);
    });
  }
  function stillOutHtml(outs, mgr){
    var b = [0, 0, 0]; outs.forEach(function(r){ b[bucket(r)] += Number(r.amount || 0); });
    var tot = b[0] + b[1] + b[2];
    var bar = '<div class="ck-aging' + (tot ? '' : ' is-empty') + '" id="aging" role="img" aria-label="' + esc(BUCKETS.map(function(x, k){ return x[0] + ' ' + moneyShort(b[k]); }).join(', ')) + '">' +
      (tot ? b.map(function(v, k){ return v ? '<i class="ag' + k + '" style="flex-grow:' + v + '" data-tip="' + esc(BUCKETS[k][1] + ' · ' + moneyShort(v)) + '"></i>' : ''; }).join('') : '') + '</div>';
    var legend = tot ? '<div class="ck-agl">' + BUCKETS.map(function(x, k){ return '<span><i class="ck-dot is-' + TONE[k] + '"></i>' + x[0] + '<b>' + moneyShort(b[k]) + '</b></span>'; }).join('') + '</div>'
      : '<p class="ck-quiet">' + (mgr ? 'Every check is in.' : 'You\'re not holding any checks.') + '</p>';
    return '<section class="ck-card ckt" id="ck-stillout"><div class="ck-ch"><span class="ck-ico is-warn">' + ic('cheque', 18) + '</span><h3>Still out</h3><span class="ck-r">' + plural(outs.length, 'check', 'checks') + '</span></div>' +
      counter('ck-nr', tot) + bar + legend + (!mgr && tot ? '<p class="ck-quiet">Drop ' + (outs.length === 1 ? 'it' : 'them') + ' at the office. The office marks ' + (outs.length === 1 ? 'it' : 'them') + ' received.</p>' : '') + '</section>';
  }
  function chaseHTML(outs){
    var late = outs.filter(overdue).sort(function(a, b){ return (daysOver(b) - daysOver(a)) || String(a.created_at).localeCompare(String(b.created_at)); });
    if(!late.length) return '<p class="ck-quiet ck-chase-none">Nothing past the reminder. Nice.</p>';
    return '<div class="ck-chs">' + late.slice(0, 3).map(function(r){
      var d = daysOver(r), tip = d === 0 ? 'Reminder was today' : plural(d, 'day', 'days') + ' past the reminder';
      return '<button type="button" class="ck-chr" data-ck-open="' + esc(r.id) + '" aria-label="' + esc(r.customer + ', ' + money(r.amount) + ', ' + tip + ', ' + (r.created_by_name || '')) + '">' +
        '<span class="ck-av xs" aria-hidden="true">' + esc(initials(r.created_by_name)) + '</span>' +
        '<span class="ck-chn"><b>' + esc(r.customer) + '</b>' + (isMgr() ? '<span> · ' + esc(first(r.created_by_name)) + '</span>' : '') + '</span>' +
        '<span class="ck-pill is-' + (bucket(r) === 2 ? 'late' : 'wait') + '" data-tip="' + esc(tip) + '">' + (d === 0 ? 'Today' : d + 'd') + '</span>' +
        '<b class="ck-cha">' + moneyShort(r.amount) + '</b></button>';
    }).join('') + '</div>' + (late.length > 3 ? '<button type="button" class="ck-link ck-more" data-ck-filter="overdue">See all ' + late.length + ' overdue</button>' : '');
  }
  function pastHtml(outs){
    var late = outs.filter(overdue);
    return '<section class="ck-card ckt" id="ck-past"><div class="ck-ch"><span class="ck-ico is-err">' + ic('bell', 18) + '</span><h3>Past the reminder</h3><span class="ck-r">' + late.length + ' to chase</span></div>' +
      counter('ck-od', sumOf(late), late.length ? 'is-late' : '') + '<div id="ck-chase">' + chaseHTML(outs) + '</div></section>';
  }
  // Dot timeline: across = days since the check was logged, size = amount, colour = where it stands with its reminder.
  function stripHtml(outs){
    var body;
    if(!outs.length) body = '<p class="ck-quiet">Nothing out right now.</p>';
    else {
      var mx = Math.max.apply(null, outs.map(function(r){ return Number(r.amount || 0); }).concat([1]));
      var p = function(v){ return v / STRIP_MAX * 100; };
      body = '<div class="ck-strip" id="ck-strip">' + [2, 5, 8].map(function(t){ return '<i class="ck-gl" style="left:' + p(t) + '%"></i>'; }).join('') +
        outs.slice().sort(function(a, b){ return daysOut(a) - daysOut(b); }).map(function(r, i){
          var d = daysOut(r), k = bucket(r), sz = Math.round(30 + 24 * Math.sqrt(Number(r.amount || 0) / mx));
          var tip = r.customer + ' · ' + moneyShort(r.amount) + ' · ' + (d === 0 ? 'logged today' : plural(d, 'day', 'days') + ' out') + ' · ' + (r.created_by_name || '');
          return '<button type="button" class="ck-dotb is-' + TONE[k] + '" data-ck-open="' + esc(r.id) + '" data-days="' + d + '" data-size="' + sz + '" style="--x:' + p(Math.min(d, STRIP_MAX)) + '%;--y:50%;--s:' + sz + 'px;--i:' + i + '" data-tip="' + esc(tip) + '" aria-label="' + esc(tip) + '">' + esc(initials(r.created_by_name)) + '</button>';
        }).join('') + '</div>' +
        '<div class="ck-ax" aria-hidden="true">' + [0, 2, 5, 8, 10].map(function(t){ return '<span style="left:' + p(t) + '%">' + (t === 0 ? 'Today' : t === 10 ? '10+ days' : t + 'd') + '</span>'; }).join('') + '</div>';
    }
    return '<section class="ck-card ck-c8" id="ck-time"><div class="ck-ch"><span class="ck-ico">' + ic('clock-hour-4', 18) + '</span><h3>How long checks have been out</h3><span class="ck-sub">Each dot is a check. Bigger dot, bigger check.</span></div>' + body + '</section>';
  }
  // Spread the dots over three lanes so they don't sit on top of each other.
  function layoutStrip(){
    var st = $('ck-strip'); if(!st) return;
    var W = st.clientWidth; if(!W) return;
    var ys = [50, 24, 76], placed = [];
    Array.prototype.forEach.call(st.querySelectorAll('.ck-dotb'), function(b){
      var s = +b.getAttribute('data-size'), d = Math.min(+b.getAttribute('data-days'), STRIP_MAX);
      var px = Math.min(Math.max(d / STRIP_MAX * W, s / 2 + 4), W - s / 2 - 4);
      var gap = function(y){ return Math.min.apply(null, [Infinity].concat(placed.filter(function(q){ return q.y === y; }).map(function(q){ return Math.abs(q.px - px) - (q.s + s) / 2; }))); };
      var y = ys.filter(function(v){ return gap(v) >= 4; })[0];
      if(y == null) y = ys.reduce(function(a, v){ return gap(v) > gap(a) ? v : a; });
      placed.push({ px: px, y: y, s: s }); b.style.setProperty('--y', y + '%');
    });
  }
  var stripObs = window.ResizeObserver ? new ResizeObserver(function(){ layoutStrip(); }) : null;
  // The phone dot chart is laid out in pixels, so it is drawn again when its card changes width (Duo, rotation).
  var pstripW = 0, pstripObs = window.ResizeObserver ? new ResizeObserver(function(en){ var w = en[0] && en[0].contentRect.width; if(!w || Math.abs(w - pstripW) < 1) return; pstripW = w; drawPhoneStrip(visible().filter(function(r){ return r.status === 'out'; })); }) : null;
  window.addEventListener('resize', function(){ clearTimeout(layoutStrip.t); layoutStrip.t = setTimeout(layoutStrip, 120); });
  function holdHtml(outs){
    var m = {}, H = [];
    outs.forEach(function(r){
      var k = r.created_by || r.created_by_name;
      if(!m[k]){ m[k] = { name: r.created_by_name || staffName(r.created_by) || 'Unknown', amt: 0, n: 0, od: 0, way: false }; H.push(m[k]); }
      m[k].amt += Number(r.amount || 0); m[k].n++; if(overdue(r)) m[k].od++; if(bucket(r) === 2) m[k].way = true;
    });
    H.sort(function(a, b){ return b.amt - a.amt; });
    var mx = Math.max.apply(null, H.map(function(h){ return h.amt; }).concat([1]));
    var body = !H.length ? '<p class="ck-quiet">No one is holding a check.</p>' : H.map(function(h, i){
      return '<div class="ck-hd"><span class="ck-av xs" aria-hidden="true">' + esc(initials(h.name)) + '</span><div class="ck-hdm"><div class="ck-hdt"><b>' + esc(h.name) + '</b><span>' +
        (h.od ? '<em class="' + (h.way ? 'is-late' : 'is-wait') + '">' + h.od + ' overdue</em> · ' : '') + plural(h.n, 'check', 'checks') + ' · <b>' + moneyShort(h.amt) + '</b></span></div>' +
        '<div class="ck-hdbar"><i class="' + (h.way ? 'is-err' : h.od ? 'is-warn' : '') + '" style="width:' + (h.amt / mx * 100).toFixed(1) + '%;--i:' + i + '"></i></div></div></div>';
    }).join('');
    return '<section class="ck-card ck-c4" id="ck-holding"><div class="ck-ch"><span class="ck-ico">' + ic('users', 18) + '</span><h3>Who’s holding checks</h3></div><div id="ck-hold">' + body + '</div></section>';
  }

  // ---------- phone hero (js/page-hero.js) ----------
  // What's still out, counted up, and how many are past the reminder; when nothing is out, one calm card.
  function heroHtml(outs, mgr){
    if(!window.hqHero) return '';
    var late = outs.filter(overdue).length, tot = sumOf(outs), body;
    if(outs.length){
      body = '<div class="pgh-big"><span data-ck-count="' + tot + '" id="ck-hn">' + moneyShort(reduced() ? tot : 'ck-hn' in shown ? shown['ck-hn'] : animateNext ? 0 : tot) + '</span></div>' +
        '<div class="pgh-chips"><span class="pgh-chip">' + plural(outs.length, 'check', 'checks') + '</span>' +
        (late ? '<span class="pgh-chip red">' + late + ' past the reminder</span>' : '') + '</div>' +
        (mgr ? '' : '<p class="pgh-sub pgx-ck-note">Drop ' + (outs.length === 1 ? 'it' : 'them') + ' at the office. The office marks ' + (outs.length === 1 ? 'it' : 'them') + ' received.</p>');
    } else {
      var last = visible().filter(function(r){ return r.status === 'received' && r.received_at; }).sort(function(a, b){ return String(b.received_at).localeCompare(String(a.received_at)); })[0];
      body = '<svg class="pgx-ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" transform="rotate(-90 32 32)"/><path d="m21 33 8 8 15-17"/></svg>' +
        '<div class="pgh-big pgx-calm">' + (mgr ? 'Every check is in' : 'You’re not holding any checks') + '</div>' +
        '<p class="pgh-sub">' + (last ? 'Last one turned in ' + esc(fmtShort(key(new Date(last.received_at)))) + (mgr && last.created_by_name ? ' by ' + esc(first(last.created_by_name)) : '') + '.' : mgr ? 'Nothing is waiting to come in.' : 'Got a check at a job? Tap Log a check.') + '</p>';
    }
    return hqHero({ icon: 'cheque', title: 'Checks', sub: outs.length ? (mgr ? 'Still out' : 'With you') : 'All turned in', body: body, cls: 'pgx-ck' + (outs.length ? '' : ' is-calm'), aside: heroAside(outs, mgr) });
  }
  // Duo (css/page-hero.css): beside the hero on the inner screen, under it on the cover screen. While checks are out,
  // who is holding them (a tech: their own checks); when every check is in, what came in this week, by day.
  function heroAside(outs, mgr){
    if(outs.length){
      var rows;
      if(mgr){
        var m = {}, H = [];
        outs.forEach(function(r){
          var k = r.created_by || r.created_by_name;
          if(!m[k]){ m[k] = { name: r.created_by_name || staffName(r.created_by) || 'Unknown', amt: 0, n: 0, od: 0, old: 0 }; H.push(m[k]); }
          m[k].amt += Number(r.amount || 0); m[k].n++; if(overdue(r)) m[k].od++; m[k].old = Math.max(m[k].old, daysOut(r));
        });
        H.sort(function(a, b){ return b.amt - a.amt; });
        rows = H.slice(0, 3).map(function(h){
          return '<div class="pgh-ar"><span class="pgh-aav" aria-hidden="true">' + esc(initials(h.name)) + '</span><span class="pgh-am"><b>' + esc(h.name) + '</b><small>' + plural(h.n, 'check', 'checks') + ' · ' + (h.old ? plural(h.old, 'day', 'days') : 'today') + '</small></span>' +
            '<span class="pgh-tag' + (h.od ? ' is-red' : '') + '">' + esc(moneyShort(h.amt)) + '</span></div>';
        }).join('');
        return { title: 'Who’s holding checks', meta: H.length > 3 ? '3 of ' + H.length : '', label: 'Who’s holding checks', cls: 'ck-split', html: '<div class="pgh-al">' + rows + '</div>' };
      }
      var mineOut = outs.slice().sort(function(a, b){ return daysOut(b) - daysOut(a); });
      rows = mineOut.slice(0, 3).map(function(r){
        var d = daysOut(r);
        return '<button type="button" class="pgh-ar" data-ck-aopen="' + esc(r.id) + '"><span class="pgh-aav" aria-hidden="true">' + ic('cheque', 16) + '</span><span class="pgh-am"><b>' + esc(r.customer || 'Check') + '</b><small>' + (d ? plural(d, 'day', 'days') + ' with you' : 'Logged today') + '</small></span>' +
          '<span class="pgh-tag' + (overdue(r) ? ' is-red' : '') + '">' + esc(moneyShort(r.amount)) + '</span></button>';
      }).join('');
      return { title: 'Your checks', meta: mineOut.length > 3 ? '3 of ' + mineOut.length : '', label: 'Your checks', cls: 'ck-split', html: '<div class="pgh-al">' + rows + '</div>' };
    }
    // every check is in: this week (Monday on), by day
    var t = today(), wd = new Date(t + 'T12:00:00').getDay(), mon = addDays(t, -((wd + 6) % 7)), lastMon = addDays(mon, -7);
    var inWeek = function(r, a){ if(!r.received_at) return false; var k = key(new Date(r.received_at)); return k >= a && k < addDays(a, 7); };
    var recv = visible().filter(function(r){ return r.status === 'received'; });
    var wk = recv.filter(function(r){ return inWeek(r, mon); }), prevN = recv.filter(function(r){ return inWeek(r, lastMon); }).length;
    var per = [0, 0, 0, 0, 0, 0, 0];
    wk.forEach(function(r){ per[daysBetween(mon, key(new Date(r.received_at)))] += Number(r.amount || 0); });
    var mx = Math.max.apply(null, per.concat([1])), diff = wk.length - prevN;
    var cmp = !wk.length ? 'Nothing turned in yet this week' : plural(wk.length, 'check', 'checks') + (diff > 0 ? ' · ' + diff + ' more than last week' : diff < 0 ? ' · ' + (-diff) + ' fewer than last week' : ' · same as last week');
    var names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    var bars = '<div class="ckw-bars" role="img" aria-label="' + esc(names.map(function(n, i){ return n + ' ' + moneyShort(per[i]); }).join(', ')) + '">' + per.map(function(v, i){
      return '<span><i style="height:' + (v ? Math.max(6, v / mx * 100) : 0).toFixed(1) + '%"></i><small>' + names[i] + '</small></span>'; }).join('') + '</div>';
    return { title: 'Turned in this week', label: 'Turned in this week', cls: 'ck-split', html: '<div class="ckw-big">' + esc(moneyShort(sumOf(wk))) + '</div><p class="ckw-sub">' + esc(cmp) + '</p>' + bars };
  }

  // Before the first load: the phone hero with a loading line or the error and Try again; laptops get a skeleton
  // or an error card in their own style (phones hide .ck-state).
  function paintStatus(){
    var box = $('checks-root'); if(!box || loaded) return;
    var err = !loading && loadErr, hero = '';
    if(window.hqHero) hero = err
      ? hqHero({ icon: 'cheque', title: 'Checks', sub: 'Not loaded', cls: 'pgx-ck', body: '<div class="pgx-say">Couldn’t load checks</div><p class="pgh-sub">' + esc(loadErr) + '</p><button type="button" class="pgh-btn" data-ck-retry>' + ic('refresh', 20) + '<span>Try again</span></button>' })
      : hqHero({ icon: 'cheque', title: 'Checks', sub: 'Loading…', cls: 'pgx-ck', body: '<div class="pgx-ck-wait" aria-hidden="true"></div><p class="pgh-sub" role="status">Loading checks…</p>' });
    var desk = err
      ? '<div class="ck-state" role="alert">' + (window.hqEmpty ? window.hqEmpty({ icon: 'alert-triangle', card: true, title: 'Couldn’t load checks', text: loadErr, action: { label: 'Try again', icon: 'refresh', attrs: 'data-ck-retry' } }) : '<p>Couldn’t load checks. <button type="button" data-ck-retry>Try again</button></p>') + '</div>'
      : '<div class="ck-state" aria-busy="true"><span class="m-skel-sr">Loading checks…</span><div class="ck-grid"><section class="ck-card ck-c8 m-skel-card"><span class="m-skel m-skel-line" style="width:30%"></span><span class="m-skel m-skel-block"></span></section>'
        + '<section class="ck-card ck-c4 m-skel-card"><span class="m-skel m-skel-line" style="width:50%"></span><span class="m-skel m-skel-block"></span></section>'
        + '<section class="ck-card m-skel-card"><span class="m-skel m-skel-line" style="width:40%"></span><span class="m-skel m-skel-block"></span></section></div></div>';
    box.innerHTML = hero + desk;
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-ck-retry]'); if(!b || loading) return;
    b.disabled = true; load();
  });
  window.addEventListener('online', function(){ if(!loaded && !loading && loadErr) load(); });

  // ---------- phone blocks (css/pgx-money.css, .pgm): as the approved mockup ----------
  var phoneMore = false;
  function shortName(n){ var p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0] + '.' : (p[0] || 'Unknown'); }
  function moneyRound(n){ return '$' + Math.round(Number(n || 0)).toLocaleString('en-US'); }
  // The reminder line sits at the reminder most checks get (days from logging to the reminder).
  function reminderDays(){
    var c = {}; rows.forEach(function(r){ if(!r.remind_on || !r.created_at) return; var d = daysBetween(key(new Date(r.created_at)), r.remind_on); if(d > 0) c[d] = (c[d] || 0) + 1; });
    var best = null; Object.keys(c).forEach(function(d){ if(best == null || c[d] > c[best] || (c[d] === c[best] && +d > +best)) best = d; });
    return best == null ? null : +best;
  }
  // Hero-style cards (css/pp-cards.css, css/pp-cards-field.css): a small label, one big headline, then rows in soft panels.
  function pcTop(label, right){ return '<div class="pc-top"><span class="pc-l">' + esc(label) + '</span>' + (right ? '<span class="ckp-meta">' + esc(right) + '</span>' : '') + '</div>'; }
  function chev(){ return ic('chevron-right', 16); }
  function phoneRows(list, sub, lead){
    return '<div class="pc-rows">' + list.map(function(r){ return '<button type="button" class="pc-r" data-ck-popen="' + esc(r.id) + '"><span class="pc-ic" aria-hidden="true">' + (lead ? lead(r) : ic('cheque', 20)) + '</span><span class="pc-t"><b>' + esc(r.customer) + '</b><span>' + sub(r) + '</span></span><span class="pc-amt">' + moneyRound(r.amount) + '</span>' + chev() + '</button>'; }).join('') + '</div>';
  }
  // How long a check has been out, red once it is past its reminder.
  function ageHtml(r){ var d = daysOut(r), t = d ? plural(d, 'day', 'days') : 'today'; return overdue(r) ? '<em>' + t + '</em>' : t; }
  // Managers: every check still out, one row each. The check circle marks it received (with Undo in the snackbar).
  function collectHtml(outs){
    var list = outs.slice().sort(function(a, b){ return (overdue(b) - overdue(a)) || (daysOut(b) - daysOut(a)); });
    return '<section class="pc pc-g ckp-list" aria-label="Checks to collect">' + pcTop('Checks to collect') +
      '<div class="pc-h">' + moneyRound(sumOf(outs)) + '</div><div class="pc-s">' + plural(outs.length, 'check', 'checks') + ' still with techs</div>' +
      '<div class="pc-rows">' + list.map(function(r){
        var who = first(r.created_by_name) || 'Someone';
        return '<div class="pc-r ckp-r"><button type="button" class="ckp-open" data-ck-popen="' + esc(r.id) + '" aria-label="' + esc(r.customer + ', ' + moneyRound(r.amount) + ', ' + who + ', ' + (daysOut(r) ? plural(daysOut(r), 'day', 'days') + ' out' : 'logged today') + (overdue(r) ? ', past the reminder' : '')) + '">' +
          '<span class="pc-ic ckp-av" aria-hidden="true">' + esc(initials(r.created_by_name)) + '</span><span class="pc-t"><b>' + esc(r.customer) + '</b><span>' + esc(who) + ', ' + ageHtml(r) + '</span></span><span class="pc-amt">' + moneyRound(r.amount) + '</span></button>' +
          '<button type="button" class="ckp-chk" data-ck-receive="' + esc(r.id) + '" aria-label="Mark received: ' + esc(r.customer) + ', ' + moneyRound(r.amount) + '"><span aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span></button></div>';
      }).join('') + '</div></section>';
  }
  function phoneHtml(outs, mgr){
    var h = '<div class="pgm">';
    if(mgr && outs.length){
      h += collectHtml(outs);
      h += '<section class="pc pc-y ckp-strip" aria-label="How long they’ve been out">' + pcTop('How long they’ve been out', 'days') + '<div class="pgm-strip" id="ck-pstrip"></div>' +
        '<button type="button" class="pgm-tip" id="ck-ptip"><span class="pgm-muted">Tap a dot to see the check.</span></button></section>';
      var m = {}, H = [];
      outs.forEach(function(r){ var k = r.created_by || r.created_by_name; if(!m[k]){ m[k] = { name: r.created_by_name || staffName(r.created_by) || 'Unknown', amt: 0, list: [] }; H.push(m[k]); } m[k].amt += Number(r.amount || 0); m[k].list.push(r); });
      H.sort(function(a, b){ return b.amt - a.amt; });
      var mx = H[0].amt || 1;
      h += '<section class="pc pc-b pgm-dup ckp-hold" aria-label="Who’s holding checks">' + pcTop('Who’s holding checks', plural(H.length, 'person', 'people')) + '<div class="pc-rows">' + H.map(function(p){
        return '<div class="pgm-hold pc-r" data-ck-phold role="button" tabindex="0" aria-expanded="false"><span class="pgm-av" aria-hidden="true">' + esc(initials(p.name)) + '</span><div><div class="pgm-nm">' + esc(shortName(p.name)) + ' <span class="pgm-muted">· ' + p.list.length + '</span></div><div class="pgm-bar"><i style="--w:' + (p.amt / mx * 100).toFixed(1) + '%"></i></div></div><span class="pgm-amt">' + moneyRound(p.amt) + '</span>' +
          '<div class="pgm-more">' + p.list.slice().sort(function(a, b){ return daysOut(b) - daysOut(a); }).map(function(r){ return '<button type="button" data-ck-popen="' + esc(r.id) + '">' + esc(r.customer) + ' · ' + moneyRound(r.amount) + ' · ' + plural(daysOut(r), 'day', 'days') + '</button>'; }).join('') + '</div></div>';
      }).join('') + '</div></section>';
    } else if(outs.length){
      h += '<section class="pc pc-b ckp-list" aria-label="With you">' + pcTop('With you') + '<div class="pc-h">' + moneyRound(sumOf(outs)) + ' <small>to turn in</small></div><div class="pc-s">' + plural(outs.length, 'check', 'checks') + ' to drop at the office</div>' +
        phoneRows(outs.slice().sort(function(a, b){ return daysOut(b) - daysOut(a); }), function(r){ return '#' + esc(r.check_no) + ', ' + (overdue(r) ? '<em>past the reminder</em>' : 'logged ' + esc(fmtShort(key(new Date(r.created_at))))); }) + '</section>';
    }
    if(!outs.length || !mgr){
      var wk = addDays(today(), -6), ins = visible().filter(function(r){ return r.status === 'received' && r.received_at && key(new Date(r.received_at)) >= wk; }).sort(function(a, b){ return String(b.received_at).localeCompare(String(a.received_at)); });
      if(ins.length || !outs.length) h += '<section class="pc pc-g ckp-in' + (outs.length ? '' : ' pgm-dup') + '" aria-label="Turned in this week">' + pcTop('Turned in this week') +
        (ins.length ? '<div class="pc-h">' + moneyRound(sumOf(ins)) + ' <small>turned in</small></div><div class="pc-s">' + plural(ins.length, 'check', 'checks') + ' in the last 7 days</div>' + phoneRows(ins, function(r){ return esc(shortName(r.created_by_name)) + ', ' + esc(fmtShort(key(new Date(r.received_at)))); }, function(){ return ic('check', 20); })
          : '<div class="pc-h">None this week</div><div class="pc-s pgm-none">Nothing turned in this week.</div>') + '</section>';
    }
    h += '<button type="button" class="pc pgm-morebtn ckp-more" data-ck-pmore aria-expanded="' + phoneMore + '"><span class="pgm-grow"><b>All checks</b><small>Filters, received checks' + (mgr ? ' and the Monday summary' : '') + '</small></span>' + ic('chevron-down', 20) + '</button>';
    return h + '</div>';
  }
  // Dot chart: across = days out (to 21+), size = amount, colour = past its reminder (red), within 3 days of it
  // (amber) or not yet (blue). Dots stack upward where they would overlap.
  function drawPhoneStrip(outs){
    var s = $('ck-pstrip'); if(!s || !s.clientWidth) return;
    var W = s.clientWidth, max = 21, x = function(d){ return 8 + Math.min(d, max) / max * (W - 16); };
    var mxA = Math.max.apply(null, outs.map(function(r){ return Number(r.amount || 0); }).concat([1]));
    var rd = reminderDays();
    var h = '<div class="pgm-axis"></div>' + [0, 7, 14, 21].map(function(d){ return '<span class="pgm-tick" style="left:' + x(d) + 'px">' + (d === 21 ? '21+' : d) + '</span>'; }).join('') +
      (rd != null ? '<div class="pgm-rem" style="left:' + x(rd) + 'px"><span>Reminder</span></div>' : '');
    var placed = [];
    outs.slice().sort(function(a, b){ return daysOut(a) - daysOut(b); }).forEach(function(r, i){
      var d = daysOut(r), rr = 12 + Number(r.amount || 0) / mxA * 18, px = x(d), y = 26 + rr;
      placed.forEach(function(p){ if(Math.abs(p.x - px) < p.r + rr && Math.abs(p.y - y) < p.r + rr) y = p.y + p.r + rr + 2; });
      placed.push({ x: px, y: y, r: rr });
      var tone = overdue(r) ? 'bad' : r.remind_on && daysBetween(today(), r.remind_on) <= 3 ? 'amb' : 'blue';
      h += '<button type="button" class="pgm-dot is-' + tone + '" data-id="' + esc(r.id) + '" aria-label="' + esc(r.customer + ', ' + moneyRound(r.amount) + ', ' + plural(d, 'day', 'days') + ' out') + '" style="left:' + px + 'px;bottom:' + (y - rr + 18) + 'px;width:' + rr * 2 + 'px;height:' + rr * 2 + 'px;animation-delay:' + (.15 + i * .07) + 's"></button>';
    });
    s.innerHTML = h;
    var top = Math.max.apply(null, placed.map(function(p){ return p.y; }).concat([0]));
    s.style.height = Math.max(150, top + 22) + 'px';
  }

  // ---------- the page ----------
  function renderList(){
    var box = $('checks-root'); if(!box || !loaded) return;
    if(!filter) filter = isMgr() ? 'out' : 'all';
    var all = visible(), mgr = isMgr();
    var outs = all.filter(function(r){ return r.status === 'out'; }), late = outs.filter(overdue);
    var html = heroHtml(outs, mgr) + phoneHtml(outs, mgr) + '<div class="ck-grid' + (animateNext ? ' is-intro' : '') + (outs.length ? '' : ' is-allin') + (late.length ? '' : ' is-nolate') + '">' + stillOutHtml(outs, mgr) + pastHtml(outs) + (mgr ? stripHtml(outs) + holdHtml(outs) : '');
    var chips = mgr ? [['out', 'Not received'], ['overdue', 'Overdue'], ['received', 'Received'], ['all', 'All']] : [['all', 'All'], ['out', 'With me'], ['received', 'Received']];
    html += '<section class="ck-card ck-c12 ck-listcard"><div class="ck-head"><div class="m3-chips" role="group" aria-label="Show">' + chips.map(function(c){
      var on = filter === c[0];
      return '<button type="button" class="m3-chip" data-ck-filter="' + c[0] + '" aria-pressed="' + on + '">' + (on ? '<span class="m3-chip-ck">' + ic('check', 16) + '</span>' : '') + c[1] + (c[0] === 'overdue' && late.length ? ' <span class="m3-chip-n ck-late-n">' + late.length + '</span>' : '') + '</button>';
    }).join('') + '</div><button type="button" class="btn-primary ck-new-btn" data-ck-new>' + ic('plus', 18) + '<span>Log a check</span></button></div>';
    var list = all.filter(function(r){ var s = stateOf(r); return filter === 'all' || (filter === 'out' ? r.status === 'out' : s === filter); });
    if(filter === 'out' || filter === 'overdue') list = list.slice().sort(function(a, b){ return (overdue(b) - overdue(a)) || a.created_at.localeCompare(b.created_at); });
    if(!list.length){
      html += window.hqEmpty ? window.hqEmpty({ icon: filter === 'received' ? 'cheque' : 'check', compact: true, title: filter === 'received' ? 'No received checks yet' : filter === 'overdue' ? 'Nothing overdue' : mgr && filter === 'out' ? 'Every check is in' : 'No checks', text: filter === 'overdue' ? 'Every check is still inside its reminder.' : mgr ? 'When a tech logs a check at a job, you\'ll get a notification and it shows up here.' : 'Got a check at a job? Tap Log a check so the office knows it\'s coming.' })
        : '<p class="ck-empty">No checks.</p>';
    } else if(mgr){
      html += '<div class="ck-list is-table"><div class="ck-row ck-th" aria-hidden="true"><span></span><span>Customer</span><span>Collected by</span><span>Check #</span><span>Logged</span><span class="ck-amt">Amount</span><span>Status</span></div>' + list.map(rowHtml).join('') + '</div>';
    } else {
      var groups = [['With me', function(r){ return r.status === 'out'; }], ['Received', function(r){ return r.status === 'received'; }]];
      groups.forEach(function(g){ var gs = list.filter(g[1]); if(gs.length) html += '<section class="ck-group"><h3 class="ck-gh">' + g[0] + '</h3><div class="ck-list">' + gs.map(rowHtml).join('') + '</div></section>'; });
    }
    html += '</section></div>';
    if(mgr && settings) html += '<p class="ck-setting">' + ic('bell', 16) + '<span>Monday summary of checks not turned in goes to <b>' + esc((settings.summary_to || []).map(function(u){ return staffName(u) || 'someone'; }).join(', ') || 'nobody') + '</b></span><button type="button" class="ck-link" data-ck-summary>Change</button></p>';
    box.innerHTML = html;
    box.classList.toggle('pgm-open', phoneMore);
    drawPhoneStrip(outs);
    var ps = $('ck-pstrip'); if(ps && pstripObs){ pstripW = ps.clientWidth; pstripObs.disconnect(); pstripObs.observe(ps); }
    var st = $('ck-strip');
    if(st){ layoutStrip(); if(stripObs){ stripObs.disconnect(); stripObs.observe(st); } }
    countUp();
    animateNext = false;
  }
  function rowHtml(r){
    var mgr = isMgr(), s = stateOf(r);
    var sub = mgr ? first(r.created_by_name) + ' · #' + r.check_no + ' · ' + fmtShort(key(new Date(r.created_at)))
      : '#' + r.check_no + ' · ' + (r.status === 'received' ? 'received' + (r.received_by_name ? ' by ' + first(r.received_by_name) : '') + ', ' + fmtShort(key(new Date(r.received_at))) : 'logged ' + fmtTime(r.created_at));
    return '<button type="button" class="ck-row" data-ck-open="' + esc(r.id) + '">' +
      (mgr ? '<span class="ck-av" aria-hidden="true">' + esc(initials(r.created_by_name)) + '</span>' : '<span class="ck-lead is-' + s + '" aria-hidden="true">' + ic('cheque', 20) + '</span>') +
      '<span class="ck-tx"><b>' + esc(r.customer) + '</b><small>' + esc(sub) + '</small></span>' +
      '<span class="ck-who">' + esc(r.created_by_name) + '</span><span class="ck-no">#' + esc(r.check_no) + '</span><span class="ck-when">' + esc(fmtShort(key(new Date(r.created_at)))) + '</span>' +
      '<span class="ck-amt"><b>' + money(r.amount) + '</b>' + pill(r) + '</span></button>';
  }

  // ---------- one check ----------
  function canEdit(r){ return isMgr() || (r.created_by === me() && r.status === 'out'); }
  function detailHtml(r){
    var s = stateOf(r);
    var status = s === 'received' ? '<span class="is-ok">Received' + (r.received_by_name ? ' by ' + esc(r.received_by_name) : '') + ' · ' + esc(fmtTime(r.received_at)) + '</span>'
      : s === 'overdue' ? '<span class="is-late">Not received · overdue</span>' : '<span class="is-wait">Not received yet</span>';
    var h = '<div class="ck-hero"><b>' + money(r.amount) + '</b><small>Check #' + esc(r.check_no) + ' · dated ' + esc(fmtDate(r.check_date)) + '</small></div>' +
      '<dl class="ck-kv">' + (r.address ? '<dt>Job</dt><dd>' + esc(r.address) + '</dd>' : '') + (r.phone ? '<dt>Phone</dt><dd><a href="tel:' + esc(r.phone.replace(/[^\d+]/g, '')) + '">' + esc(r.phone) + '</a></dd>' : '') +
      '<dt>Collected by</dt><dd>' + esc(r.created_by_name || 'Unknown') + ' · ' + esc(fmtTime(r.created_at)) + '</dd><dt>Status</dt><dd>' + status + '</dd></dl>' +
      (r.note ? '<blockquote class="ck-note">' + esc(r.note) + '</blockquote>' : '') +
      (r.photo ? '<button type="button" class="ck-photo" data-ck-photo="' + esc(r.photo) + '" aria-label="Open the photo of the check"><span>' + ic('camera', 18) + ' Loading photo…</span></button>' : '');
    if(r.status === 'out' && isMgr()){
      h += '<div class="ck-rem">' + ic('bell', 18) + '<span>Remind us <b>' + esc(fmtDate(r.remind_on)) + '</b> · 9 AM</span></div>' +
        '<div class="ck-remchips" role="group" aria-label="Remind us">' + [['1', 'Tomorrow'], ['2', 'In 2 days'], ['7', 'Next week']].map(function(o){
          var d = addDays(today(), +o[0]); return '<button type="button" class="m3-chip" data-ck-remind="' + d + '" aria-pressed="' + (r.remind_on === d) + '">' + o[1] + '</button>';
        }).join('') + '<label class="m3-chip ck-pick">Pick date<input type="date" min="' + today() + '" data-ck-remind-pick aria-label="Pick a reminder date"></label></div>' +
        '<p class="ck-hint">If it\'s not marked received by then, you and ' + esc(first(r.created_by_name) || 'the tech') + ' get a reminder. Every Monday, techs holding checks are reminded to turn them in.</p>';
    } else if(r.status === 'out'){
      h += '<p class="ck-hint">' + ic('info', 16) + ' Bring it to the office. The office marks it received when they get it; you\'ll get a notification.</p>';
    }
    return h;
  }
  function openCheck(r){
    if(!window.hhSheet) return;
    var body = document.createElement('div'); body.className = 'ck-detail';
    body.innerHTML = detailHtml(r);
    var ph = body.querySelector('[data-ck-photo]');
    if(ph && window.HubDB && HubDB.fileUrl){
      HubDB.fileUrl(BUCKET, r.photo).then(function(u){
        if(!u){ ph.innerHTML = '<span>Photo not available</span>'; return; }
        ph.innerHTML = '<img src="' + esc(u) + '" alt="Photo of check #' + esc(r.check_no) + '" loading="lazy" decoding="async">';
        ph.onclick = function(){ window.open(u, '_blank', 'noopener'); };
      });
    }
    body.addEventListener('click', function(e){
      var t = e.target.closest('[data-ck-remind]'); if(!t) return;
      setRemind(r, t.getAttribute('data-ck-remind'), body);
    });
    body.addEventListener('change', function(e){ if(e.target.hasAttribute('data-ck-remind-pick') && e.target.value) setRemind(r, e.target.value, body); });
    var actions = [];
    if(r.status === 'out' && isMgr()) actions.push({ label: 'Mark received', kind: 'filled', run: function(){ receive(r); } });
    if(canEdit(r)){
      actions.push({ label: 'Delete', kind: 'danger', run: function(){ del(r); } });
      actions.push({ label: 'Edit', kind: 'text', run: function(){ setTimeout(function(){ openForm(r); }, 50); } });
    }
    window.hhSheet({ title: r.customer, body: body, actions: actions });
  }
  function setRemind(r, d, body){
    var was = r.remind_on; r.remind_on = d;
    rpc('hub_check_remind', { p_id: r.id, p_date: d }).then(function(){
      r.reminded_on = null; body.innerHTML = detailHtml(r); paint(); snack('We\'ll remind you ' + fmtDate(d).replace(/^(Today|Tomorrow)$/, function(x){ return x.toLowerCase(); }) + ' at 9 AM');
    }).catch(function(err){ r.remind_on = was; snack('Couldn\'t set the reminder: ' + errText(err), { kind: 'error' }); });
  }
  function receive(r){
    r.status = 'received'; r.received_at = new Date().toISOString(); r.received_by_name = (window.authUser || {}).username || ''; paint();
    rpc('hub_check_receive', { p_id: r.id }).then(function(){
      snack('Marked ' + money(r.amount) + ' from ' + r.customer + ' received', { action: 'Undo', onAction: function(){
        rpc('hub_check_receive', { p_id: r.id, p_undo: true }).then(load).catch(function(err){ snack('Couldn\'t undo: ' + errText(err), { kind: 'error' }); });
      } });
      load();
    }).catch(function(err){ r.status = 'out'; load(); snack('Couldn\'t save that: ' + errText(err), { kind: 'error' }); });
  }
  function del(r){
    pendingDelete[r.id] = setTimeout(function(){
      rpc('hub_check_delete', { p_id: r.id }).then(function(){ delete pendingDelete[r.id]; load(); })
        .catch(function(err){ delete pendingDelete[r.id]; paint(); snack('Couldn\'t delete: ' + errText(err), { kind: 'error' }); });
    }, 6500);
    paint();
    snack('Deleted the check from ' + r.customer, { action: 'Undo', onAction: function(){ clearTimeout(pendingDelete[r.id]); delete pendingDelete[r.id]; paint(); } });
  }
  window.addEventListener('pagehide', function(){
    Object.keys(pendingDelete).forEach(function(id){ clearTimeout(pendingDelete[id]); delete pendingDelete[id]; rpc('hub_check_delete', { p_id: id }).catch(function(){}); });
  });

  // ---------- log / edit ----------
  function shrink(file){
    return new Promise(function(res, rej){
      var u = URL.createObjectURL(file), img = new Image();
      img.onload = function(){
        var max = 1800, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function(b){ URL.revokeObjectURL(u); b ? res(b) : rej(new Error('Couldn’t read that photo.')); }, 'image/jpeg', 0.85);
      };
      img.onerror = function(){ URL.revokeObjectURL(u); rej(new Error('Couldn’t read that photo.')); };
      img.src = u;
    });
  }
  function openForm(edit){
    if(!window.hhSheet) return;
    var photo = { blob: null, url: '', path: edit ? edit.photo : null };
    var body = document.createElement('div'); body.className = 'ck-form';
    var f = function(id, label, v, extra){ return '<label class="m3-field"><span>' + label + '</span><input id="' + id + '" value="' + esc(v == null ? '' : v) + '"' + (extra || '') + '></label>'; };
    body.innerHTML = f('ck-customer', 'Customer name', edit && edit.customer, ' maxlength="120" autocomplete="off" autocapitalize="words"') +
      f('ck-address', 'Address / job', edit && edit.address, ' maxlength="200" autocomplete="off"') +
      f('ck-phone', 'Phone (optional)', edit && edit.phone, ' type="tel" maxlength="40" autocomplete="off"') +
      '<div class="ck-two">' + f('ck-amount', 'Amount', edit ? Number(edit.amount).toFixed(2) : '', ' inputmode="decimal" placeholder="$0.00" autocomplete="off"') +
      f('ck-no', 'Check #', edit && edit.check_no, ' inputmode="numeric" maxlength="30" autocomplete="off"') + '</div>' +
      f('ck-date', 'Date on the check', edit ? edit.check_date : today(), ' type="date"') +
      '<div class="ck-drop" id="ck-drop"><label class="ck-addphoto" id="ck-addphoto" tabindex="0"><input type="file" accept="image/*" capture="environment" id="ck-file" hidden><span class="ck-ph-in">' + phEmpty() + '</span></label></div>' +
      '<label class="m3-field"><span>Note (optional)</span><textarea id="ck-note" rows="2" maxlength="500">' + esc(edit ? edit.note : '') + '</textarea></label>';
    function phEmpty(){ return ic('camera', 20) + '<span><b>' + (photo.path ? 'Replace the photo' : 'Add photo of the check') + '</b><small>Tap to take one, or drop it here. Only managers see it.</small></span>'; }
    // Photo drop zone: tap to pick, or drag a photo onto it. A new photo shows as a thumbnail with a remove button.
    var drop = body.querySelector('#ck-drop'), zone = body.querySelector('#ck-addphoto'), fileIn = body.querySelector('#ck-file');
    function usePhoto(file){
      if(!file || !/^image\//.test(file.type || 'image/')) return;
      shrink(file).then(function(b){
        photo.blob = b; if(photo.url) URL.revokeObjectURL(photo.url); photo.url = URL.createObjectURL(b);
        zone.querySelector('.ck-ph-in').innerHTML = '<img class="ck-ph-thumb" src="' + photo.url + '" alt="Photo of the check"><span><b>Photo added</b><small>Tap to retake</small></span>';
        drop.classList.add('has-photo');
        if(!drop.querySelector('.ck-ph-x')){
          var x = document.createElement('button'); x.type = 'button'; x.className = 'ck-ph-x'; x.setAttribute('aria-label', 'Remove the photo'); x.innerHTML = ic('x', 16);
          x.addEventListener('click', function(){
            photo.blob = null; if(photo.url) URL.revokeObjectURL(photo.url); photo.url = ''; fileIn.value = '';
            zone.querySelector('.ck-ph-in').innerHTML = phEmpty(); drop.classList.remove('has-photo'); x.remove(); zone.focus();
          });
          drop.appendChild(x);
        }
      }).catch(function(err){ snack(err.message, { kind: 'error' }); });
    }
    fileIn.addEventListener('change', function(e){ usePhoto(e.target.files && e.target.files[0]); });
    zone.addEventListener('keydown', function(e){ if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); fileIn.click(); } });
    ['dragenter', 'dragover'].forEach(function(k){ zone.addEventListener(k, function(e){ e.preventDefault(); zone.classList.add('is-over'); }); });
    ['dragleave', 'drop'].forEach(function(k){ zone.addEventListener(k, function(e){ e.preventDefault(); zone.classList.remove('is-over'); if(k === 'drop') usePhoto(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]); }); });
    function val(id){ return body.querySelector('#' + id).value.trim(); }
    var forceNext = false;
    async function save(){
      var force = forceNext;
      var amt = parseFloat(val('ck-amount').replace(/[$,\s]/g, ''));
      var why = !val('ck-customer') ? 'Add the customer\'s name.' : !(amt > 0) ? 'Add the amount.' : amt >= 1000000 ? 'That amount looks too big.' : !val('ck-no') ? 'Add the check number.' : !val('ck-date') ? 'Add the date on the check.' : '';
      if(why){ snack(why, { kind: 'error' }); return false; }
      try{
        if(photo.blob){
          var path = me() + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
          var file; try{ file = new File([photo.blob], 'check.jpg', { type: 'image/jpeg' }); }catch(e){ file = photo.blob; }
          photo.path = await HubDB.upload(BUCKET, path, file); photo.blob = null;
        }
        var a = { p_customer: val('ck-customer'), p_address: val('ck-address'), p_phone: val('ck-phone'), p_amount: Math.round(amt * 100) / 100, p_check_no: val('ck-no'), p_check_date: val('ck-date'), p_photo: photo.path || null, p_note: val('ck-note') };
        if(edit){ a.p_id = edit.id; await rpc('hub_check_update', a); snack('Check updated'); }
        else { a.p_force = !!force; await rpc('hub_check_create', a); snack(isMgr() ? 'Check logged' : 'Check logged · the office knows it\'s coming'); }
        load(); return true;
      }catch(err){
        if(/DUPLICATE/.test(err && err.message || '')){
          forceNext = true;
          snack(errText(err) + '. Tap Save check again to log it anyway.', { kind: 'error' });
          return false;
        }
        snack('Couldn\'t save: ' + errText(err), { kind: 'error' }); return false;
      }
    }
    window.hhSheet({ title: edit ? 'Edit check' : 'Log a check', body: body, actions: [
      { label: 'Cancel', kind: 'text', run: function(){} },
      { label: edit ? 'Save' : 'Save check', kind: 'filled', run: function(){ return save(); } }
    ] });
    if(!edit) setTimeout(function(){ var c = body.querySelector('#ck-customer'); if(c) c.focus(); }, 250);
  }
  window.hqLogCheck = function(){ return openForm(null); };

  // Who gets the Monday summary.
  async function openSummary(){
    await staff();
    var who = (settings && settings.summary_to || []).slice();
    var body = document.createElement('div'); body.className = 'ck-form';
    var people = staffList.filter(function(s){ return /admin|manager/.test(String(s.role || '')); }).concat(staffList.filter(function(s){ return !/admin|manager/.test(String(s.role || '')) && who.indexOf(s.user_id) >= 0; }));
    body.innerHTML = '<p class="ck-hint">Every Monday at 8 AM they get how many checks haven\'t been turned in, the total, and who logged each one. They\'re also told whenever a check is logged.</p>' +
      people.map(function(s){ return '<label class="ck-person"><input type="checkbox" value="' + esc(s.user_id) + '"' + (who.indexOf(s.user_id) >= 0 ? ' checked' : '') + '><span class="ck-av sm">' + esc(initials(s.display_name)) + '</span>' + esc(s.display_name || s.email) + '</label>'; }).join('');
    window.hhSheet({ title: 'Monday check summary', body: body, actions: [
      { label: 'Cancel', kind: 'text', run: function(){} },
      { label: 'Save', kind: 'filled', run: function(){
        var pick = Array.prototype.map.call(body.querySelectorAll('input:checked'), function(i){ return i.value; });
        return rpc('hub_check_settings_set', { p_summary_to: pick }).then(function(){ settings.summary_to = pick; renderList(); snack('Saved'); })
          .catch(function(err){ snack('Couldn\'t save: ' + errText(err), { kind: 'error' }); return false; });
      } }
    ] });
  }

  // ---------- Home: a card when my checks are overdue ----------
  function renderHome(){
    var dash = $('employee-dashboard'); if(!dash) return;
    var box = $('ck-home');
    if(!box){ box = document.createElement('div'); box.id = 'ck-home'; box.className = 'ck-home'; var h = dash.querySelector('.ed-head'); dash.insertBefore(box, h ? h.nextSibling : dash.firstChild); }
    var late = mine().filter(function(r){ return overdue(r) && !pendingDelete[r.id]; });
    var total = late.reduce(function(t, r){ return t + Number(r.amount || 0); }, 0);
    box.innerHTML = late.length ? '<div class="ck-notice is-late"><span class="ck-lead">' + ic('cheque', 20) + '</span><span class="ck-tx"><b>Turn in ' + late.length + (late.length === 1 ? ' check' : ' checks') + ' at the office</b><small>' + money(total) + ' · ' + esc(late.map(function(r){ return r.customer; }).join(', ')) + '</small></span><button type="button" class="btn-primary" data-ck-go>Open</button></div>' : '';
    box.hidden = !late.length;
  }

  function paint(){ renderList(); renderHome(); }

  // Phone blocks: a dot shows its check in the tip (tap the tip to open it); a holder row opens their checks; the
  // last row shows the full list, its filters and the Monday summary setting.
  document.addEventListener('click', function(e){
    var root = $('checks-root'); if(!root || !e.target.closest || !root.contains(e.target)) return;
    var d = e.target.closest('.pgm-dot');
    if(d){ var r = rows.filter(function(x){ return x.id === d.getAttribute('data-id'); })[0]; if(!r) return;
      root.querySelectorAll('.pgm-dot.sel').forEach(function(x){ x.classList.remove('sel'); }); d.classList.add('sel');
      var tip = $('ck-ptip'); if(tip){ tip.setAttribute('data-ck-popen', r.id); tip.innerHTML = '<span><b>' + esc(r.customer) + '</b> · ' + esc(shortName(r.created_by_name)) + '</span><span><b>' + moneyRound(r.amount) + '</b> · ' + daysOut(r) + 'd</span>'; }
      return; }
    var rc = e.target.closest('[data-ck-receive]');
    if(rc){ var rr = rows.filter(function(x){ return x.id === rc.getAttribute('data-ck-receive'); })[0]; if(rr && rr.status === 'out' && isMgr()){ rc.disabled = true; receive(rr); } return; }
    var po = e.target.closest('[data-ck-popen]');
    if(po){ var pr = rows.filter(function(x){ return x.id === po.getAttribute('data-ck-popen'); })[0]; if(pr) openCheck(pr); return; }
    var h = e.target.closest('[data-ck-phold]');
    if(h){ var on = !h.classList.contains('open'); h.classList.toggle('open', on); h.setAttribute('aria-expanded', String(on)); return; }
    if(e.target.closest('[data-ck-pmore]')){ phoneMore = !phoneMore; root.classList.toggle('pgm-open', phoneMore); var b = e.target.closest('[data-ck-pmore]'); b.setAttribute('aria-expanded', String(phoneMore)); return; }
  });
  document.addEventListener('keydown', function(e){
    var h = (e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-ck-phold]') ? e.target : null;
    if(h){ e.preventDefault(); h.click(); }
  });
  document.addEventListener('click', function(e){
    var t = e.target.closest('[data-ck-open],[data-ck-aopen],[data-ck-new],[data-ck-filter],[data-ck-go],[data-ck-summary]'); if(!t) return;
    if(t.hasAttribute('data-ck-filter')){ filter = t.getAttribute('data-ck-filter'); renderList(); return; }
    if(t.hasAttribute('data-ck-new')){ openForm(null); return; }
    if(t.hasAttribute('data-ck-go')){ if(window.goTo) window.goTo('checks'); return; }
    if(t.hasAttribute('data-ck-summary')){ openSummary(); return; }
    var r = rows.filter(function(x){ return x.id === (t.getAttribute('data-ck-open') || t.getAttribute('data-ck-aopen')); })[0]; if(r) openCheck(r);
  });

  // Opened from a notification: '#checks' or '#checks:<id>'.
  function open(id){
    if(!id) return;
    var tries = 0;
    (function go(){ var r = rows.filter(function(x){ return x.id === id; })[0]; if(r) openCheck(r); else if(tries++ < 20) setTimeout(go, 300); })();
  }

  function start(){
    var fabTries = 0;
    (function fab(){ if(window.hhFab) window.hhFab('checks', { label: 'Log a check', icon: 'plus', run: function(){ openForm(null); } }); else if(fabTries++ < 40) setTimeout(fab, 100); })();
    var tries = 0;
    (function wait(){ if(window.authUser && db()){ if(isMgr()) staff().then(renderList); load(); } else if(tries++ < 120) setTimeout(wait, 500); })();
  }
  window.addEventListener('hh:signed-in', function(){ rows = []; loaded = false; shown = {}; animateNext = true; settings = null; filter = null; if(chan && db()){ try{ db().removeChannel(chan); }catch(e){} chan = null; } if(isMgr()) staff().then(renderList); load(); });
  // Overdue flips at midnight without a database change.
  setInterval(function(){ if(loaded) paint(); }, 60000);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.hqChecks = { reload: load, open: open, rows: function(){ return rows; } };
})();
