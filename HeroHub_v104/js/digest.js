// Hero HQ Weekly summary (#digest): managers and admins. Last week's numbers, worked out live by the database
// (public.hub_weekly_digest, migration 20261204010000) with the same function the Monday 8:00 notification uses, so
// the page and the notification always agree. Arrows step a week back or forward (up to the current week, so far).
//   Upsells        approved upsells dated that week: count and dollars, plus how many still wait for a decision
//   Inspections    failed (Needs Review / Out of Service), and missed: a truck logged Pressure Washer Hours that day
//                  with no inspection of it the same day
//   Truck repairs  open repairs, once the repairs table exists (the card is left out until then)
//   PW hours       engine hours logged that week
//   Off next week  approved time off in the week after (names and days; sick days are just "off")
//   Tools still out  tools whose latest custody record is a check out from before that Monday
(function(){
  'use strict';
  var esc = function(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ic = function(n, s){ return window.hhIcon ? window.hhIcon(n, s || 20) : ''; };
  var MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], WD = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  var state = { week: '', data: null, err: '', busy: false, seq: 0 };

  function role(){ return String((window.authUser || {}).role || '').toLowerCase(); }
  function isMgr(){ return role() === 'admin' || role() === 'manager'; }
  function key(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parse(k){ var p = String(k).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); }
  function addDays(k, n){ var d = parse(k); d.setDate(d.getDate() + n); return key(d); }
  // Monday of the week a day falls in (weeks run Monday to Sunday).
  function monday(k){ var d = parse(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return key(d); }
  function thisMonday(){ return monday(key(new Date())); }
  function lastMonday(){ return addDays(thisMonday(), -7); }
  function short(k){ var d = parse(k); return MON[d.getMonth()] + ' ' + d.getDate(); }
  function range(a, b){
    var x = parse(a), y = parse(b);
    var tail = x.getFullYear() !== new Date().getFullYear() ? ', ' + y.getFullYear() : '';
    return x.getMonth() === y.getMonth() ? MON[x.getMonth()] + ' ' + x.getDate() + '–' + y.getDate() + tail : short(a) + ' – ' + short(b) + tail;
  }
  // "Mon", "Tue–Thu", "Mon, Wed"
  function days(list){
    var ds = (list || []).map(String).sort(), runs = [];
    ds.forEach(function(k){ var r = runs[runs.length - 1]; if(r && addDays(r[r.length - 1], 1) === k) r.push(k); else runs.push([k]); });
    return runs.map(function(r){ var a = WD[parse(r[0]).getDay()]; return r.length === 1 ? a : a + '–' + WD[parse(r[r.length - 1]).getDay()]; }).join(', ');
  }
  function money(n){ n = Number(n) || 0; return '$' + n.toLocaleString('en-US', { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 }); }
  function num(n){ return (Number(n) || 0).toLocaleString('en-US'); }
  function plural(n, one, many){ return num(n) + ' ' + (Number(n) === 1 ? one : (many || one + 's')); }

  function root(){ return document.getElementById('digest-root'); }

  async function load(week){
    state.week = week || state.week || lastMonday();
    var mine = ++state.seq;
    state.busy = true; state.err = ''; render();
    try{
      var res = await window.HubDB.client.rpc('hub_weekly_digest', { p_week_start: state.week });
      if(mine !== state.seq) return;
      if(res && res.error) throw res.error;
      if(!res || !res.data) throw new Error('The weekly summary isn’t set up yet.');
      state.data = res.data;
    }catch(e){
      if(mine !== state.seq) return;
      console.warn('Hero HQ: weekly summary', e);
      state.data = null; state.err = (e && e.message) || 'Something went wrong.';
    }
    state.busy = false; render();
  }

  function stat(o){
    return '<div class="fx-card dg-stat' + (o.tone ? ' is-' + o.tone : '') + '">' +
      '<div class="dg-stat-h"><span class="dg-ic">' + ic(o.icon, 20) + '</span><span>' + esc(o.label) + '</span></div>' +
      '<strong class="fx-num">' + o.value + '</strong>' +
      '<small>' + o.sub + '</small></div>';
  }
  function listCard(title, sub, rows, empty){
    return '<section class="fx-card dg-list"><div class="dg-list-h"><h3>' + esc(title) + '</h3>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' +
      (rows.length ? '<ul>' + rows.join('') + '</ul>' : '<p class="dg-empty">' + esc(empty) + '</p>') + '</section>';
  }
  function row(main, side, tone){ return '<li><span>' + main + '</span>' + (side ? '<em class="' + (tone ? 'is-' + tone : '') + '">' + side + '</em>' : '') + '</li>'; }

  function render(){
    var el = root(); if(!el) return;
    if(!isMgr()){ el.innerHTML = '<div class="fx-card dg-msg"><strong>For managers</strong><span>The weekly summary is for managers and admins.</span></div>'; return; }
    var w = state.week || lastMonday(), we = addDays(w, 6), cur = thisMonday();
    var label = w === lastMonday() ? 'Last week' : w === cur ? 'This week so far' : 'Week of ' + short(w);
    var head = '<div class="dg-head">' +
      '<div class="dg-week"><button type="button" class="fx-btn ghost ico" onclick="hqDigestWeek(-1)" aria-label="Previous week">' + ic('chevron-left', 20) + '</button>' +
      '<div class="dg-week-t"><h2 class="fx-h2" id="dg-week-title">' + esc(range(w, we)) + '</h2><span>' + esc(label) + '</span></div>' +
      '<button type="button" class="fx-btn ghost ico" onclick="hqDigestWeek(1)" aria-label="Next week"' + (w >= cur ? ' disabled' : '') + '>' + ic('chevron-right', 20) + '</button></div>' +
      (w !== lastMonday() ? '<button type="button" class="fx-btn sm" onclick="hqDigestWeek(0)">Last week</button>' : '') +
      '</div>';
    var d = state.data;
    if(state.err && !d){
      el.innerHTML = head + '<div class="fx-card dg-msg"><strong>Couldn’t load the summary</strong><span>' + esc(state.err) + '</span><button type="button" class="fx-btn sm" onclick="hqDigestWeek(null)">Try again</button></div>';
      return;
    }
    if(!d){ el.innerHTML = head + '<div class="dg-grid" aria-busy="true">' + [0, 1, 2, 3].map(function(){ return '<div class="fx-card dg-stat is-skel"></div>'; }).join('') + '</div>'; return; }
    var up = d.upsells || {}, ins = d.inspections || {}, pw = d.pw || {}, tools = d.tools || {}, rep = d.repairs, off = d.time_off || [];
    var cards = [
      stat({ icon: 'dollar', label: 'Upsells approved', value: money(up.amount), tone: 'success',
        sub: plural(up.approved, 'upsell') + (Number(up.pending) ? ' · ' + num(up.pending) + ' waiting' : '') }),
      stat({ icon: 'truck', label: 'Truck inspections', value: num(Number(ins.failed) + Number(ins.missed)) + '<span class="dg-of"> to look at</span>', tone: (Number(ins.failed) + Number(ins.missed)) ? 'warning' : '',
        sub: num(ins.failed) + ' failed · ' + num(ins.missed) + ' missed · ' + num(ins.done) + ' done' }),
      rep ? stat({ icon: 'tool', label: 'Open truck repairs', value: num(rep.open), tone: Number(rep.open) ? 'error' : '', sub: Number(rep.open) ? 'Not marked fixed yet' : 'Nothing open' }) : '',
      stat({ icon: 'clock-hour-4', label: 'Pressure washer hours', value: (Number(pw.hours) || 0).toFixed(1), sub: plural(pw.truck_days, 'truck day') + ' logged' })
    ].filter(Boolean);
    var offRows = off.map(function(p){ return row(esc(p.name), esc(days(p.dates))); });
    var toolRows = (tools.list || []).map(function(t){ return row('<b>' + esc(t.tag) + '</b> ' + esc(t.asset || ''), esc((t.employee ? t.employee + ' · ' : '') + 'since ' + short(t.since)), 'warning'); });
    var missRows = (ins.missed_list || []).map(function(m){ return row(esc(m.truck), esc(WD[parse(m.date).getDay()] + ', ' + short(m.date)), 'warning'); });
    el.innerHTML = head +
      '<div class="dg-grid' + (cards.length === 3 ? ' is-3' : '') + '"' + (state.busy ? ' aria-busy="true"' : '') + '>' + cards.join('') + '</div>' +
      '<div class="dg-cols">' +
        listCard('Off ' + (d.next_start === cur ? 'this week' : 'the week after'), range(d.next_start, d.next_end), offRows, 'Nobody has time off that week.') +
        listCard('Tools still out', 'Checked out before ' + short(d.next_start), toolRows, 'Every tool was checked back in.') +
        listCard('Missed inspections', 'A truck went out without one', missRows, 'Every truck that went out was inspected.') +
      '</div>' +
      '<p class="dg-foot">Managers get this as a notification every Monday at 8:00.</p>';
  }

  window.hqDigestWeek = function(dir){
    var cur = thisMonday(), w = state.week || lastMonday();
    if(dir === 0) w = lastMonday();
    else if(dir === 1 || dir === -1){ w = addDays(w, 7 * dir); if(w > cur) w = cur; }
    state.data = null;
    load(w);
  };
  // A notification link can name the week: #digest:2026-11-23.
  window.hqOpenDigest = function(week){
    var w = /^\d{4}-\d{2}-\d{2}$/.test(week || '') ? monday(week) : lastMonday();
    var scr = document.getElementById('digest'), wasOn = !!(scr && scr.classList.contains('active'));
    if(w !== state.week){ state.week = w; state.data = null; }
    if(typeof window.goTo === 'function') window.goTo('digest');
    if(wasOn) load(w);
  };

  // Load when the screen opens, however it was opened.
  function watch(){
    var scr = document.getElementById('digest'); if(!scr){ return setTimeout(watch, 300); }
    var was = false;
    new MutationObserver(function(){
      var on = scr.classList.contains('active');
      if(on && !was){ if(!state.data) load(state.week || lastMonday()); else render(); }
      was = on;
    }).observe(scr, { attributes: true, attributeFilter: ['class'] });
  }
  watch();
  window.hqDigest = { state: state, load: load, render: render };
})();
