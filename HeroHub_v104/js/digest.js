// Hero HQ Weekly summary (#digest): managers and admins. A week's numbers, worked out live by the database
// (public.hub_weekly_digest) with the same function the Monday 8:00 notification uses, so the page and the
// notification always agree. Arrows step a week back or forward (up to the current week).
//   KPIs              upsells approved ($), trucks inspected (done of needed), open truck repairs (once that table
//                     exists), washer oil changes due (overdue + due soon)
//   Truck inspections once a week per truck that ran, due Monday: this week's status and the 8 weeks before
//   Washer service    public.hub_pw_service_status(): engine hours since the last oil change against each washer's
//                     interval. Managers set the interval inline and log a service (public.hub_pw_service_save), with undo.
//                     This is the current state, not per week.
//   Off next week     approved time off in the week after the one shown
//   Tools still out   tools whose latest custody record is a check out from before the week after
(function(){
  'use strict';
  var esc = function(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ic = function(n, s){ return window.hhIcon ? window.hhIcon(n, s || 20) : ''; };
  var MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], WD = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  var WD7 = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  var DUE_SOON = 0.85;
  var state = { week: '', data: null, err: '', busy: false, seq: 0, anim: true,
    pw: null, pwErr: '', pwSeq: 0, pwBusy: '', edit: '', editErr: '', flash: '' };

  function role(){ return String((window.authUser || {}).role || '').toLowerCase(); }
  function isMgr(){ return role() === 'admin' || role() === 'manager'; }
  function key(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parse(k){ var p = String(k).slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); }
  function addDays(k, n){ var d = parse(k); d.setDate(d.getDate() + n); return key(d); }
  function monday(k){ var d = parse(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return key(d); }
  function today(){ return key(new Date()); }
  function thisMonday(){ return monday(today()); }
  function lastMonday(){ return addDays(thisMonday(), -7); }
  function short(k){ var d = parse(k); return MON[d.getMonth()] + ' ' + d.getDate(); }
  function wd(k){ return WD[parse(k).getDay()]; }
  function daysBetween(a, b){ return Math.round((parse(b) - parse(a)) / 864e5); }
  function range(a, b){
    var x = parse(a), y = parse(b);
    var tail = y.getFullYear() !== new Date().getFullYear() ? ', ' + y.getFullYear() : '';
    return x.getMonth() === y.getMonth() ? MON[x.getMonth()] + ' ' + x.getDate() + ' – ' + y.getDate() + tail : short(a) + ' – ' + short(b) + tail;
  }
  // Consecutive days grouped into runs: [['2026-11-30','2026-12-01'], ['2026-12-03']]
  function runs(list){
    var ds = (list || []).map(function(x){ return String(x).slice(0, 10); }).sort(), out = [];
    ds.forEach(function(k){ var r = out[out.length - 1]; if(r && addDays(r[r.length - 1], 1) === k) r.push(k); else if(!r || r[r.length - 1] !== k) out.push([k]); });
    return out;
  }
  function runLabel(r){ return r.length === 1 ? wd(r[0]) : wd(r[0]) + ' – ' + wd(r[r.length - 1]); }
  function money(n){ n = Number(n) || 0; return '$' + n.toLocaleString('en-US', { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 }); }
  function num(n){ return (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 1 }); }
  function hrs(n){ n = Math.round((Number(n) || 0) * 10) / 10; return num(n) + ' h'; }
  function plural(n, one, many){ return num(n) + ' ' + (Number(n) === 1 ? one : (many || one + 's')); }
  function and(list){ return list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]; }
  function initials(name){ var p = String(name || '').trim().split(/\s+/).filter(Boolean); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function reduced(){ return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function rpc(name, args){ return window.HubDB.client.rpc(name, args); }
  function snack(msg, opts){
    if(typeof window.hhSnack === 'function') return window.hhSnack(msg, opts || {});
    if(typeof window.hhToast === 'function') window.hhToast(msg, opts && opts.kind === 'error' ? 'error' : 'ok');
  }

  function root(){ return document.getElementById('digest-root'); }
  // The React page (src/digest, html.hq-rdigest) draws this page; this file keeps the data and the saves
  // (window.hqDigest below) and says hq:digest-changed whenever there is something new to draw.
  // ?digest=old turns the React page off on this device and this file draws again.
  function reactOn(){ return document.documentElement.classList.contains('hq-rdigest') && !!window.hqDigestUI; }
  function say(){ try{ document.dispatchEvent(new CustomEvent('hq:digest-changed')); }catch(e){} }

  // ---------------- data ----------------
  async function load(week){
    state.week = week || state.week || lastMonday();
    var mine = ++state.seq;
    state.busy = true; state.err = ''; state.anim = true; render();
    try{
      var res = await rpc('hub_weekly_digest', { p_week_start: state.week });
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
  // Phones: the week's approved upsells by the day they were logged (hero bars) and who sold the most (Tech of the
  // week), read from the upsells themselves. Kept per week; a failed read leaves the bars flat and the card out.
  var upDays = {};
  async function loadUpDays(week){
    if(upDays[week] || !window.HubDB) return;
    upDays[week] = 'loading';
    try{
      var r = await HubDB.client.from('hub_upsells').select('data, created_by_name').order('created_at', { ascending: false }).limit(2000);
      if(r.error) throw r.error;
      var end = addDays(week, 6), days = [0, 0, 0, 0, 0, 0, 0], by = {};
      (r.data || []).forEach(function(x){
        var u = x.data || {}, dk = String(u.date || '').slice(0, 10);
        if(u.status !== 'approved' || dk < week || dk > end) return;
        var a = Number(u.amount) || 0, who = u.employee || x.created_by_name || 'Someone';
        days[daysBetween(week, dk)] += a; by[who] = (by[who] || 0) + a;
      });
      var top = Object.keys(by).sort(function(a, b){ return by[b] - by[a]; })[0];
      upDays[week] = { days: days, top: top ? { name: top, amt: by[top] } : null };
    }catch(e){ upDays[week] = 'error'; }
    if(state.week === week || (!state.week && week === lastMonday())) render();
  }
  async function loadPw(){
    var mine = ++state.pwSeq;
    state.pwErr = '';
    try{
      var res = await rpc('hub_pw_service_status', {});
      if(mine !== state.pwSeq) return;
      if(res && res.error) throw res.error;
      state.pw = Array.isArray(res && res.data) ? res.data : [];
    }catch(e){
      if(mine !== state.pwSeq) return;
      console.warn('Hero HQ: washer service', e);
      state.pw = null; state.pwErr = (e && e.message) || 'Something went wrong.';
    }
    state.anim = false; render();
  }

  // ---------------- washers ----------------
  function pwState(w){
    var iv = Number(w.interval) || 0, s = w.since;
    if(!iv) return 'n';
    if(s == null) return 'none';
    s = Number(s) || 0;
    return s >= iv ? 'err' : s >= iv * DUE_SOON ? 'warn' : 'ok';
  }
  function pwCounts(){
    var o = { overdue: [], soon: [], unset: [] };
    (state.pw || []).forEach(function(w){ var c = pwState(w); if(c === 'err') o.overdue.push(w.truck); else if(c === 'warn') o.soon.push(w.truck); else if(c === 'n') o.unset.push(w.truck); });
    return o;
  }
  function ring(frac, tone, inner){
    var R = 33, C = 2 * Math.PI * R, f = Math.max(0, Math.min(1, frac || 0));
    return '<span class="dg-ring is-' + tone + '"><svg viewBox="0 0 76 76" width="76" height="76" aria-hidden="true">' +
      '<circle class="t" cx="38" cy="38" r="' + R + '"/>' +
      (f > 0 ? '<circle class="v" cx="38" cy="38" r="' + R + '" stroke-dasharray="' + C.toFixed(2) + '" style="--c:' + C.toFixed(2) + ';--o:' + (C * (1 - f)).toFixed(2) + '" stroke-dashoffset="' + (C * (1 - f)).toFixed(2) + '"/>' : '') +
      '</svg><span class="dg-ring-in">' + inner + '</span></span>';
  }
  function pwIv(w){
    var k = esc(w.truck), iv = Number(w.interval) || 0;
    if(state.edit === w.truck){
      return '<span class="dg-pwin" data-k="' + k + '"><label>Every <input type="number" min="1" max="9999" step="1" inputmode="numeric" value="' + (iv || '') + '" placeholder="50" aria-label="Hours between oil changes for ' + k + '"' +
        (state.editErr ? ' class="bad" aria-invalid="true"' : '') + (state.pwBusy ? ' disabled' : '') + '> h</label>' +
        '<button type="button" class="fx-btn primary sm" data-dg="iv-save" data-k="' + k + '"' + (state.pwBusy ? ' disabled' : '') + '>Save</button>' +
        '<button type="button" class="fx-btn ghost sm" data-dg="iv-cancel" data-k="' + k + '">Cancel</button>' +
        (state.editErr ? '<span class="dg-pwerr" role="alert">' + esc(state.editErr) + '</span>' : '') + '</span>';
    }
    return '<button type="button" class="dg-pwi' + (iv ? '' : ' is-set') + '" data-dg="iv" data-k="' + k + '" aria-label="' + (iv ? 'Change' : 'Set') + ' oil change interval for ' + k + '">' +
      (iv ? 'Every ' + num(iv) + ' h' : 'Set interval') + ic('edit', 13) + '</button>';
  }
  function pwCell(w){
    var c = pwState(w), iv = Number(w.interval) || 0, s = w.since == null ? null : Number(w.since) || 0, inner, frac = 0;
    if(c === 'n') inner = '<b>—</b><small>no interval</small>';
    else if(c === 'none') inner = '<b>—</b><small>no hours</small>';
    else { var left = Math.round((iv - s) * 10) / 10; frac = s / iv; inner = '<b>' + hrs(Math.abs(left)) + '</b><small>' + (left > 0 ? 'to service' : 'over') + '</small>'; }
    var meta = w.meter == null ? 'No hours logged yet' :
      'Meter ' + hrs(w.meter) + ', ' + (w.has_service && w.serviced_on ? 'serviced ' + short(w.serviced_on) : 'no service logged');
    var tone = c === 'err' ? 'err' : c === 'warn' ? 'warn' : c === 'ok' ? 'ok' : 'n';
    var svc = (c === 'err' || c === 'warn') ? '<button type="button" class="fx-btn sm ' + (c === 'err' ? 'primary' : '') + ' dg-svc" data-dg="svc" data-k="' + esc(w.truck) + '"' + (state.pwBusy ? ' disabled' : '') + '>' + ic('check', 16) + 'Log service</button>' : '';
    var status = c === 'err' ? 'Overdue' : c === 'warn' ? 'Due soon' : c === 'n' ? 'Needs an interval' : c === 'none' ? 'No hours logged yet' : 'OK';
    return '<div class="dg-pw is-' + tone + (state.flash === w.truck ? ' dg-rise' : '') + '" data-k="' + esc(w.truck) + '" aria-label="' + esc(w.truck + ': ' + status) + '">' +
      ring(frac, tone, inner) +
      '<div class="dg-pw-b"><b class="dg-pw-t">' + esc(w.truck) + '</b><div class="dg-mut">' + esc(meta) + '</div>' + pwIv(w) + svc + '</div></div>';
  }
  function pwNote(){
    var o = pwCounts(), none = (state.pw || []).filter(function(w){ return pwState(w) === 'none'; }).map(function(w){ return w.truck; });
    var un = o.unset.length ? and(o.unset) + (o.unset.length > 1 ? ' have' : ' has') + ' no oil change interval yet.' : '';
    if(!o.overdue.length && !o.soon.length){
      if(o.unset.length) return '<span class="dg-pill n">Needs setup</span><span>' + esc(un) + '</span>';
      if(none.length === (state.pw || []).length) return '<span class="dg-pill n">No hours yet</span><span>Engine hours show here once they’re logged.</span>';
      return '<span class="dg-pill ok">All good</span><span>No washer is close to an oil change.</span>';
    }
    var due = o.overdue.concat(o.soon);
    return (o.overdue.length ? '<span class="dg-pill err">' + o.overdue.length + ' overdue</span>' : '') +
      (o.soon.length ? '<span class="dg-pill warn">' + o.soon.length + ' due soon</span>' : '') +
      '<span>' + esc(and(due) + (due.length > 1 ? ' need' : ' needs') + ' an oil change.' + (un ? ' ' + un : '')) + '</span>';
  }
  function pwCard(){
    var body;
    if(state.pwErr && !state.pw) body = '<div class="dg-inline-err"><span>Couldn’t load washer service. ' + esc(state.pwErr) + '</span><button type="button" class="fx-btn sm" data-dg="pw-retry">Try again</button></div>';
    else if(!state.pw) body = '<div class="dg-pws" aria-busy="true">' + [0, 1].map(function(){ return '<div class="dg-skel" style="height:84px"></div>'; }).join('') + '</div>';
    else if(!state.pw.length) body = window.hqEmpty ? window.hqEmpty({ icon: 'washer', compact: true, title: 'No washers yet', text: 'Washers show up here once engine hours are logged for a truck.' }) : '<p class="dg-empty">No washers yet.</p>';
    else body = '<div class="dg-pws">' + state.pw.map(pwCell).join('') + '</div><div class="dg-note" id="dg-pw-note">' + pwNote() + '</div>';
    return '<section class="fx-card dg-card dg-c5 dg-wide dg-rise" style="--i:5" id="dg-pw-card"><div class="dg-ch"><span class="dg-ico">' + ic('gauge', 18) + '</span><h3>Pressure washer service</h3><span class="dg-r dg-mut">Oil change interval set per washer</span></div>' + body + '</section>';
  }
  function findPw(k){ return (state.pw || []).filter(function(w){ return w.truck === k; })[0]; }
  function args(o){
    return Object.assign({ p_truck: null, p_interval: null, p_set_interval: false, p_serviced_on: null, p_serviced_meter: null, p_set_service: false, p_log_service: false }, o);
  }
  async function pwSave(a, flash, onOk){
    state.pwBusy = a.p_truck; state.anim = false; render();
    try{
      var res = await rpc('hub_pw_service_save', a);
      if(res && res.error) throw res.error;
      if(Array.isArray(res && res.data)) state.pw = res.data; else await loadPw();
      if(onOk) onOk();
      state.pwBusy = ''; state.flash = flash || ''; state.anim = false; render(); state.flash = '';
      return true;
    }catch(e){
      console.warn('Hero HQ: washer service save', e);
      state.pwBusy = ''; state.anim = false; render();
      snack((e && e.message) || 'Couldn’t save. Try again.', { kind: 'error' });
      return false;
    }
  }
  async function saveInterval(k){
    var w = findPw(k); if(!w) return;
    var inp = root().querySelector('.dg-pwin[data-k="' + cssEsc(k) + '"] input');
    var raw = inp ? String(inp.value).trim() : '', v = Math.round(Number(raw));
    if(!raw || !(v > 0) || v >= 10000){ state.editErr = !raw ? 'Enter the hours between oil changes.' : 'Enter hours between 1 and 9999.'; state.anim = false; render(); focusEdit(); return; }
    var prev = w.interval == null ? null : Number(w.interval);
    if(prev === v){ state.edit = ''; state.editErr = ''; state.anim = false; render(); return; }
    state.editErr = '';
    var ok = await pwSave(args({ p_truck: k, p_interval: v, p_set_interval: true }), k, function(){ state.edit = ''; });
    if(!ok){ focusEdit(); return; }
    snack(k + ' oil change set to every ' + num(v) + ' h', { action: 'Undo', onAction: function(){ pwSave(args({ p_truck: k, p_interval: prev, p_set_interval: true }), k).then(function(r){ if(r) snack(prev ? k + ' back to every ' + num(prev) + ' h' : k + ' interval cleared'); }); } });
  }
  async function logService(k){
    var w = findPw(k); if(!w) return;
    var prev = { on: w.has_service ? w.serviced_on : null, m: w.has_service ? w.serviced_meter : null };
    var ok = await pwSave(args({ p_truck: k, p_log_service: true }), k);
    if(!ok) return;
    snack(k + ' washer service logged', { action: 'Undo', onAction: function(){ pwSave(args({ p_truck: k, p_serviced_on: prev.on, p_serviced_meter: prev.m, p_set_service: true }), k).then(function(r){ if(r) snack(k + ' service removed'); }); } });
  }
  function cssEsc(s){ return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/"/g, '\\"'); }
  function focusEdit(){ var i = root() && root().querySelector('.dg-pwin input'); if(i){ i.focus(); try{ i.select(); }catch(e){} } }

  // ---------------- pieces ----------------
  function pill(tone, text){ return '<span class="dg-pill ' + tone + '">' + text + '</span>'; }
  function kpi(o, i){
    return '<section class="fx-card dg-card dg-kpi dg-rise' + (o.cls ? ' ' + o.cls : '') + '" style="--i:' + i + '"><div class="dg-kh"><span class="dg-kl"><span class="dg-ico ' + (o.tone || '') + '">' + ic(o.icon, 18) + '</span><span class="dg-lbl">' + esc(o.label) + '</span></span>' +
      '</div><div class="dg-kv">' +
      '<div class="dg-big" data-to="' + (Number(o.value) || 0) + '" data-money="' + (o.money ? 1 : 0) + '">' + (o.money ? money(o.value) : num(o.value)) + '</div>' +
      (o.pill ? pill(o.pill[0], esc(o.pill[1])) : '') + '</div>' +
      '<div class="dg-mut dg-kd">' + o.sub + '</div></section>';
  }
  var ST = {
    passed: { t: 'ok', ic: 'check', l: 'Passed' }, late: { t: 'warn', ic: 'clock-hour-4', l: 'Late' }, failed: { t: 'err', ic: 'x', l: 'Failed' },
    missed: { t: 'err', ic: 'alert-triangle', l: 'Missed' }, due: { t: 'due', ic: 'clock-hour-4', l: 'Due Monday' }, idle: { t: 'n', ic: 'minus', l: 'Didn’t run' }
  };
  var SQ = { passed: 'Passed', late: 'Late', failed: 'Failed', missed: 'Missed', idle: 'Didn’t run', due: 'Not inspected yet' };
  function chipSub(t){
    var by = t.by ? ', ' + t.by : '';
    if(t.status === 'passed' || t.status === 'failed') return (t.date ? wd(t.date) : 'This week') + by;
    if(t.status === 'late') return (t.date ? wd(t.date) + ', ' : '') + 'was due Monday' + by;
    if(t.status === 'missed') return 'Ran with no inspection';
    if(t.status === 'due') return 'Not inspected yet';
    return 'No inspection needed';
  }
  function inspCard(ins, w){
    var trucks = ins.trucks || [], needed = Number(ins.needed) || 0, done = Number(ins.done) || 0;
    var right = needed ? num(done) + ' of ' + num(needed) + ' done' : trucks.length ? 'No trucks ran' : '';
    var body;
    if(!trucks.length) body = window.hqEmpty ? window.hqEmpty({ icon: 'truck', compact: true, title: 'No trucks to show', text: 'No truck logged washer hours or an inspection this week or the 8 weeks before.' }) : '<p class="dg-empty">No trucks to show.</p>';
    else body = '<div class="dg-tiw"><span class="dg-th">Truck</span><span class="dg-th">This week</span><span class="dg-th dg-tih">8 weeks before</span>' +
      trucks.map(function(t, r){
        var s = ST[t.status] || ST.idle, hist = (t.history || []).slice(-8);
        while(hist.length < 8) hist.unshift('idle');
        return '<span class="dg-tn">' + esc(t.truck) + '</span>' +
          '<span class="dg-tst ' + s.t + '">' + (s.ic === 'minus' ? '<span class="dg-dash" aria-hidden="true"></span>' : ic(s.ic, 16)) + '<span><b>' + s.l + '</b><span class="dg-mut">' + esc(chipSub(t)) + '</span></span></span>' +
          '<span class="dg-tih dg-h8" role="img" aria-label="' + esc(t.truck + ', 8 weeks before: ' + hist.map(function(h){ return SQ[h] || h; }).join(', ')) + '">' +
          hist.map(function(h, i){ var wk = addDays(w, -7 * (8 - i)); return '<i class="' + esc(h) + '" style="--i:' + (r * 8 + i) + '" title="' + esc(t.truck + ', week of ' + short(wk) + ', ' + (SQ[h] || h)) + '"></i>'; }).join('') + '</span>';
      }).join('') + '</div>' +
      '<div class="dg-legend dg-mut"><span><i class="dg-lg passed"></i>Passed</span><span><i class="dg-lg late"></i>Late</span><span><i class="dg-lg failed"></i>Failed</span><span><i class="dg-lg missed"></i>Missed</span><span><i class="dg-lg idle"></i>Didn’t run</span></div>';
    return '<section class="fx-card dg-card dg-c7 dg-wide dg-rise" style="--i:4"><div class="dg-ch"><span class="dg-ico">' + ic('clipboard-check', 18) + '</span><h3>Truck inspections</h3><span class="dg-sub">Once a week, due Monday</span>' +
      (right ? '<span class="dg-r dg-mut">' + right + '</span>' : '') + '</div>' + body + '</section>';
  }
  function offCard(d, cur){
    var off = d.time_off || [], ns = d.next_start, title = ns === cur ? 'Off this week' : ns === addDays(cur, 7) ? 'Off next week' : 'Off the week after';
    var body;
    if(!off.length) body = window.hqEmpty ? window.hqEmpty({ icon: 'calendar-event', compact: true, title: 'Nobody’s off', text: 'No approved time off that week.' }) : '<p class="dg-empty">Nobody has time off that week.</p>';
    else {
      var lanes = off.map(function(p, i){
        var rs = runs(p.dates).filter(function(r){ var a = daysBetween(ns, r[0]); return a >= 0 && a < 7; });
        return '<div class="dg-lane"><span class="dg-who"><span class="dg-av">' + esc(initials(p.name)) + '</span><span class="dg-nm">' + esc(p.name) + '</span></span><div class="dg-bars">' +
          rs.map(function(r){ var a = daysBetween(ns, r[0]), n = Math.min(r.length, 7 - a);
            return '<i class="dg-bar" style="--i:' + (i + 2) + ';left:calc(' + a + ' * 100% / 7 + 2px);width:calc(' + n + ' * 100% / 7 - 4px)" title="' + esc(p.name + ', ' + runLabel(r)) + '"><span>' + (n > 1 ? esc(runLabel(r)) : 'Off') + '</span></i>'; }).join('') +
          '</div></div>';
      }).join('');
      var list = off.map(function(p){
        var n = (p.dates || []).length;
        return '<li><span class="dg-av">' + esc(initials(p.name)) + '</span><div class="dg-li"><div class="dg-tt">' + esc(p.name) + '</div><div class="dg-mut">' + esc(runs(p.dates).map(runLabel).join(', ')) + '</div></div>' + pill('warn', plural(n, 'day')) + '</li>';
      }).join('');
      body = '<div class="dg-gantt"><div class="dg-axis"><span></span>' + WD7.map(function(x, i){ return '<span>' + x + ' ' + parse(addDays(ns, i)).getDate() + '</span>'; }).join('') + '</div>' + lanes + '</div>' +
        '<ul class="dg-list dg-offl">' + list + '</ul>';
    }
    return '<section class="fx-card dg-card dg-c7 dg-off dg-rise" style="--i:6"><div class="dg-ch"><span class="dg-ico warn">' + ic('calendar-event', 18) + '</span><h3>' + title + '</h3><span class="dg-r dg-mut">' + esc(range(ns, d.next_end)) + '</span></div>' + body + '</section>';
  }
  function toolsCard(d){
    var list = (d.tools || {}).list || [], t0 = today();
    var body = !list.length ? (window.hqEmpty ? window.hqEmpty({ icon: 'tool', compact: true, title: 'Every tool is back', text: 'Nothing checked out is still out.' }) : '<p class="dg-empty">Every tool was checked back in.</p>') :
      '<ul class="dg-list">' + list.map(function(t){
        var n = t.since ? Math.max(0, daysBetween(t.since, t0)) : null;
        return '<li><span class="dg-av">' + esc(t.employee ? initials(t.employee) : '?') + '</span><div class="dg-li"><div class="dg-tt">' + esc([t.tag, t.asset].filter(Boolean).join(', ')) + '</div><div class="dg-mut">' + esc((t.employee || 'No one named') + (t.since ? ', since ' + short(t.since) : '')) + '</div></div>' +
          (n != null ? pill(n >= 7 ? 'err' : 'warn', plural(n, 'day')) : '') + '</li>';
      }).join('') + '</ul>';
    return '<section class="fx-card dg-card dg-c5 dg-rise" style="--i:7"><div class="dg-ch"><span class="dg-ico warn">' + ic('tool', 18) + '</span><h3>Tools still out</h3><span class="dg-r dg-mut">Checked out before ' + esc(short(d.next_start)) + '</span></div>' + body + '</section>';
  }

  // ---------------- phones (js/page-hero.js; css/pgx-money.css), as the approved mockup ----------------
  // Hero: the week's approved upsells over bars for Monday to Friday; chips for last week and the week before; three
  // tiles (trucks inspected, open repairs, oil changes due); Tech of the week. Other weeks, the truck inspections,
  // washer service, time off and tools open from the last row.
  var phoneMore = false;
  function shortName(n){ var p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0] + '.' : (p[0] || 'Someone'); }
  function heroHtml(w, we, d, kt){
    if(!window.hqHero) return '';
    var up = (d && d.upsells) || {}, u = upDays[w], days = u && u.days ? u.days.slice(0, 5) : [0, 0, 0, 0, 0], mx = Math.max.apply(null, days.concat([1]));
    var fresh = u && u.days && !u.shown; if(fresh) u.shown = true;
    var bars = '<div class="hq-daynums pgm-hb' + (fresh ? ' is-in' : '') + '" role="img" aria-label="' + esc('Approved upsells by the day they were logged: ' + WD7.slice(0, 5).map(function(x, i){ return x + ' ' + money(days[i]); }).join(', ')) + '">'
      + WD7.slice(0, 5).map(function(x, i){ return '<div class="' + (days[i] && days[i] === mx ? 'is-top' : '') + '"><b>' + (days[i] ? money(days[i]) : '–') + '</b><small>' + x + '</small></div>'; }).join('') + '</div>';
    // A week with no approved upsells says so in one sentence over a flat Monday-to-Friday strip, not an empty chart.
    if(d && !Number(up.amount) && !Number(up.approved)){
      var flat = '<div class="pgx-days" aria-hidden="true">' + WD7.slice(0, 5).map(function(x){ return '<div><i></i>' + x + '</div>'; }).join('') + '</div>';
      return hqHero({ icon: 'activity', title: 'Summary', sub: 'Weekly, sent Mondays 8:00', label: 'Weekly Summary', cls: 'pgx-dg is-quiet',
        body: '<div class="pgx-small">' + esc(range(w, we)) + '</div><div class="pgx-say">A quiet week</div><p class="pgh-sub">No upsells were approved, so there’s nothing to chart.</p>' + flat });
    }
    // Lead with what needs someone this week (red first, then amber), then the upsells chart.
    var need = (kt || []).filter(function(k){ return k.dot === 'is-r'; }).concat((kt || []).filter(function(k){ return k.dot === 'is-y'; }))[0];
    var body = (need ? '<div class="pgx-need">' + esc(need.lg) + '</div>' : '') + '<div class="pgh-sub pgx-lbl">' + esc(range(w, we)) + ', upsells</div>' +
      (d ? '<div class="pgh-big pgx-tight"><span id="dg-hn">' + money(Number(up.amount) || 0) + '</span></div>' : '<div class="pgh-big pgx-tight pgx-wait" aria-hidden="true">&nbsp;</div>') + bars;
    return hqHero({ icon: 'activity', title: 'Summary', sub: 'Weekly, sent Mondays 8:00', label: 'Weekly Summary', cls: 'pgx-dg', body: body });
  }
  function phoneHtml(w, d, kt){
    var lw = lastMonday(), wb = addDays(lw, -7);
    var h = '<div class="pgm"><div class="pgm-chips" role="group" aria-label="Week"><button type="button" class="' + (w === lw ? 'on' : '') + '" aria-pressed="' + (w === lw) + '" data-dg="pwk" data-w="' + lw + '">Last week</button>'
      + '<button type="button" class="' + (w === wb ? 'on' : '') + '" aria-pressed="' + (w === wb) + '" data-dg="pwk" data-w="' + wb + '">Week before</button>'
      + (w !== lw && w !== wb ? '<button type="button" class="on" aria-pressed="true">' + esc(range(w, addDays(w, 6))) + '</button>' : '') + '</div>';
    if(d && kt.length){
      // The week as one Hero card (css/pp-cards-time.css): trucks inspected as the headline, the rest as a dot legend.
      var k0 = kt[0];
      h += '<section class="pc pc-b dg-pc-wk" aria-label="This week’s trucks"><div class="pc-top"><span class="pc-l">' + esc(range(w, addDays(w, 6))) + '</span></div>'
        + '<div class="pc-h">' + esc(k0.head) + (k0.l ? ' <small>' + esc(k0.l) + '</small>' : '') + '</div>'
        + '<div class="pc-lg">' + kt.filter(function(k){ return k.lg; }).map(function(k){ return '<span><i class="pc-d ' + k.dot + '"></i>' + esc(k.lg) + '</span>'; }).join('') + '</div></section>';
      var u = upDays[w];
      if(u && u.top) h += '<section class="pc pc-g dg-pc-tech" aria-label="Tech of the week"><div class="pc-top"><span class="pc-l">Tech of the week</span></div>'
        + '<div class="pc-rows"><div class="pc-r"><span class="pc-ic dg-pc-av" aria-hidden="true">' + esc(initials(u.top.name)) + '</span><span class="pc-t"><b>' + esc(shortName(u.top.name)) + '</b><span>Most in upsells</span></span><span class="pc-amt">' + esc(money(u.top.amt)) + '</span><span class="dg-pc-cup" aria-hidden="true">' + ic('trophy', 20) + '</span></div></div></section>';
    }
    return h + '<button type="button" class="pc pc-b pgm-morebtn" data-dg="pmore" aria-expanded="' + phoneMore + '"><span class="pc-ic" aria-hidden="true">' + ic('activity', 20) + '</span><span class="pc-t"><b>More this week</b><span>Other weeks, truck inspections, washer service, time off and tools</span></span>' + ic('chevron-down', 20) + '</button></div>';
  }

  // ---------------- page ----------------
  // The hero only plays its entrance once per visit; repaints (loading, then data, then washer edits) keep it still.
  function render(){
    if(reactOn()){ say(); return; }
    var el = root(), had = !!(el && el.querySelector('.pgh'));
    renderPage();
    var h = el && el.querySelector('.pgh'); if(h && had) h.classList.add('pgx-still');
    var n = document.getElementById('dg-hn'), d = state.data, k = state.week || lastMonday();
    if(n && d && state.heroCounted !== k){
      state.heroCounted = k;
      if(window.hqHero && hqHero.phone() && Number((d.upsells || {}).amount)) hqHero.count(n, Number(d.upsells.amount), function(v){ return money(Math.round(v)); });
    }
  }
  function renderPage(){
    var el = root(); if(!el) return;
    if(!isMgr()){ el.innerHTML = '<div class="fx-card dg-msg"><strong>For managers</strong><span>The weekly summary is for managers and admins.</span></div>'; return; }
    var w = state.week || lastMonday(), we = addDays(w, 6), cur = thisMonday();
    var label = w === lastMonday() ? 'Last week' : w === cur ? 'This week so far' : Math.round(daysBetween(w, cur) / 7) + ' weeks ago';
    var head = '<div class="dg-head">' +
      '<div class="dg-week"><button type="button" class="dg-nav" data-dg="wk" data-d="-1" aria-label="Earlier week">' + ic('chevron-left', 20) + '</button>' +
      '<div class="dg-week-t"><h2 id="dg-week-title">' + esc(range(w, we)) + '</h2><span>' + esc(label) + '</span></div>' +
      '<button type="button" class="dg-nav" data-dg="wk" data-d="1" aria-label="Later week"' + (w >= cur ? ' disabled' : '') + '>' + ic('chevron-right', 20) + '</button>' +
      (w !== lastMonday() ? '<button type="button" class="fx-btn sm ghost" data-dg="wk" data-d="0">Last week</button>' : '') + '</div>' +
      '<span class="dg-pill n dg-sent">' + ic('bell', 15) + 'Sent to managers Monday 8:00</span></div>';
    var d = state.data;
    if(window.hqHero && hqHero.phone()) loadUpDays(w);
    var kt = [];
    if(d){
      var ki = d.inspections || {}, kn = Number(ki.needed) || 0, kd = Number(ki.done) || 0, kf = Number(ki.failed) || 0, kr = d.repairs, ku = d.upsells || {};
      var kw = state.pw ? (function(o){ return { overdue: o.overdue.length, soon: o.soon.length }; })(pwCounts()) : { overdue: Number((d.washers || {}).overdue) || 0, soon: Number((d.washers || {}).due_soon) || 0 };
      // Each: the old tile's figure and words, plus a headline and a legend line for the phone's week card.
      kt.push({ t: 'sky', icon: 'truck', v: num(kd), l: kn ? 'trucks inspected' : '', head: kn ? num(kd) + ' of ' + num(kn) : 'No trucks ran', e: !kn ? ['', 'None needed'] : kd < kn ? ['dn', (kn - kd) + ' left'] : kf ? ['dn', kf + ' failed'] : ['up', 'All done'],
        dot: !kn ? '' : kd < kn || kf ? 'is-y' : 'is-g', lg: !kn ? '' : kd < kn ? (kn - kd) + ' left to inspect' : kf ? kf + ' failed' : 'All inspected' });
      kt.push(kr ? { t: 'mint', icon: 'tool', v: num(kr.open), l: 'Open repairs', e: Number(kr.open) ? ['dn', 'To fix'] : ['up', 'None open'], dot: Number(kr.open) ? 'is-r' : 'is-g', lg: Number(kr.open) ? plural(kr.open, 'open repair') : 'No open repairs' }
        : { t: 'mint', icon: 'dollar', v: num(ku.approved), l: 'Upsells approved', e: Number(ku.pending) ? ['dn', num(ku.pending) + ' waiting'] : ['up', 'All decided'], dot: Number(ku.pending) ? 'is-y' : 'is-g', lg: Number(ku.pending) ? num(ku.pending) + ' upsells waiting' : plural(ku.approved, 'upsell') + ' approved' });
      kt.push({ t: 'butter', icon: 'gauge', v: num(kw.overdue + kw.soon), l: 'Oil changes', e: kw.overdue ? ['dn', kw.overdue + ' overdue'] : kw.soon ? ['dn', kw.soon + ' due soon'] : ['up', 'All good'],
        dot: kw.overdue ? 'is-r' : kw.soon ? 'is-y' : 'is-g', lg: kw.overdue ? plural(kw.overdue, 'oil change') + ' overdue' + (kw.soon ? ', ' + kw.soon + ' due soon' : '') : kw.soon ? plural(kw.soon, 'oil change') + ' due soon' : 'Oil changes all good' });
    }
    head = heroHtml(w, we, d, kt) + phoneHtml(w, d, kt) + head;
    el.classList.toggle('pgm-open', phoneMore);
    var fresh = state.anim; state.anim = false;
    el.classList.toggle('dg-anim', fresh && !reduced());
    if(state.err && !d){
      el.innerHTML = head + '<div class="fx-card dg-msg"><span class="dg-ico err">' + ic('alert-triangle', 18) + '</span><strong>Couldn’t load the summary</strong><span>' + esc(state.err) + '</span><button type="button" class="fx-btn sm" data-dg="retry">Try again</button></div>';
      return;
    }
    if(!d){
      el.innerHTML = head + '<div class="dg-g" aria-busy="true"><span class="dg-sr">Loading the weekly summary</span>' + [0, 1, 2, 3].map(function(){ return '<div class="dg-skel dg-kpi"></div>'; }).join('') +
        '<div class="dg-skel dg-c7 dg-wide" style="height:280px"></div><div class="dg-skel dg-c5 dg-wide" style="height:280px"></div></div>';
      return;
    }
    var up = d.upsells || {}, ins = d.inspections || {}, rep = d.repairs, trucks = ins.trucks || [];
    var needed = Number(ins.needed) || 0, done = Number(ins.done) || 0, failed = Number(ins.failed) || 0;
    var notDone = trucks.filter(function(t){ return t.status === 'missed' || t.status === 'due'; }).map(function(t){ return t.truck; });
    var wc;
    if(state.pw){ var o = pwCounts(); wc = { overdue: o.overdue.length, soon: o.soon.length, unset: o.unset.length }; }
    else { var ws = d.washers || {}; wc = { overdue: Number(ws.overdue) || 0, soon: Number(ws.due_soon) || 0, unset: Number(ws.unset) || 0 }; }
    var noWashers = !!state.pw && !state.pw.length;
    var cards = [
      { cls: 'dg-kup', icon: 'dollar', tone: 'ok', label: 'Upsells approved', value: Number(up.amount) || 0, money: true,
        sub: esc(plural(up.approved, 'upsell')),
        pill: Number(up.pending) ? ['warn', num(up.pending) + ' waiting'] : Number(up.approved) ? ['ok', 'All decided'] : ['n', 'None yet'] },
      { cls: 'dg-kt', icon: 'truck', tone: '', label: 'Trucks inspected', value: done,
        sub: needed ? esc('of ' + plural(needed, 'truck') + (notDone.length ? ', ' + and(notDone) + ' not done' : failed ? ', ' + plural(failed, 'failed', 'failed') : '')) : 'No trucks ran',
        pill: !needed ? ['n', 'None needed'] : done < needed ? ['warn', (needed - done) + ' left'] : failed ? ['err', failed + ' failed'] : ['ok', 'All done'] },
      rep ? { cls: 'dg-kt', icon: 'tool', tone: 'warn', label: 'Open truck repairs', value: Number(rep.open) || 0,
        sub: Number(rep.open) ? 'Not marked fixed yet' : 'Nothing open', pill: Number(rep.open) ? ['warn', 'To fix'] : ['ok', 'None open'] } : null,
      { cls: 'dg-kt', icon: 'gauge', tone: wc.overdue ? 'err' : 'warn', label: 'Washer oil changes due', value: wc.overdue + wc.soon,
        sub: esc(wc.overdue + wc.soon ? num(wc.overdue) + ' overdue, ' + num(wc.soon) + ' due soon' : wc.unset ? plural(wc.unset, 'washer') + ' with no interval' : noWashers ? 'No washers yet' : 'None due'),
        pill: wc.overdue ? ['err', wc.overdue + ' overdue'] : wc.soon ? ['warn', wc.soon + ' due soon'] : wc.unset ? ['n', 'Needs setup'] : noWashers ? ['n', 'No washers'] : ['ok', 'All good'] }
    ].filter(Boolean);
    el.innerHTML = head +
      '<div class="dg-g' + (cards.length === 3 ? ' is-3' : '') + '"' + (state.busy ? ' aria-busy="true"' : '') + '>' +
        cards.map(kpi).join('') + inspCard(ins, w) + pwCard() + offCard(d, cur) + toolsCard(d) +
      '</div>';
    if(fresh) countUp(el);
    if(state.edit) focusEdit();
  }
  function countUp(el){
    if(reduced()) return;
    el.querySelectorAll('.dg-big[data-to]').forEach(function(b){
      var to = Number(b.dataset.to) || 0, m = b.dataset.money === '1', t0 = performance.now(), D = 700;
      if(!to) return;
      var step = function(t){
        var k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3), v = to * e;
        if(!b.isConnected) return;
        b.textContent = k < 1 ? (m ? money(Math.round(v)) : num(Math.round(v))) : (m ? money(to) : num(to));
        if(k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  function go(dir){
    var cur = thisMonday(), w = state.week || lastMonday();
    if(dir === 0) w = lastMonday();
    else if(dir === 1 || dir === -1){ w = addDays(w, 7 * dir); if(w > cur) w = cur; }
    state.data = null; state.edit = ''; state.editErr = '';
    load(w);
  }
  window.hqDigestWeek = function(dir){ if(dir == null){ state.data = null; load(state.week); if(!state.pw) loadPw(); } else go(dir); };
  // A notification link can name the week: #digest:2026-11-23.
  window.hqOpenDigest = function(week){
    var w = /^\d{4}-\d{2}-\d{2}$/.test(week || '') ? monday(week) : lastMonday();
    var scr = document.getElementById('digest'), wasOn = !!(scr && scr.classList.contains('active'));
    if(w !== state.week){ state.week = w; state.data = null; }
    if(typeof window.goTo === 'function') window.goTo('digest');
    if(wasOn) load(w);
  };

  function bind(el){
    if(el.__dgBound) return; el.__dgBound = true;
    el.addEventListener('click', function(e){
      if(reactOn()) return;
      var b = e.target.closest('[data-dg]'); if(!b || b.disabled || !el.contains(b)) return;
      var a = b.dataset.dg, k = b.dataset.k;
      if(a === 'wk') go(Number(b.dataset.d));
      else if(a === 'pwk'){ if(b.dataset.w !== (state.week || lastMonday())){ state.data = null; state.edit = ''; load(b.dataset.w); } }
      else if(a === 'pmore'){ phoneMore = !phoneMore; b.setAttribute('aria-expanded', String(phoneMore)); el.classList.toggle('pgm-open', phoneMore); }
      else if(a === 'retry') window.hqDigestWeek(null);
      else if(a === 'pw-retry'){ state.pwErr = ''; state.anim = false; render(); loadPw(); }
      else if(a === 'iv'){ state.edit = k; state.editErr = ''; state.anim = false; render(); }
      else if(a === 'iv-cancel'){ state.edit = ''; state.editErr = ''; state.anim = false; render(); var t = el.querySelector('.dg-pwi[data-k="' + cssEsc(k) + '"]'); if(t) t.focus(); }
      else if(a === 'iv-save') saveInterval(k);
      else if(a === 'svc') logService(k);
    });
    el.addEventListener('keydown', function(e){
      if(reactOn()) return;
      var inp = e.target.closest && e.target.closest('.dg-pwin input'); if(!inp) return;
      var k = inp.closest('.dg-pwin').dataset.k;
      if(e.key === 'Enter'){ e.preventDefault(); saveInterval(k); }
      else if(e.key === 'Escape'){ e.preventDefault(); state.edit = ''; state.editErr = ''; state.anim = false; render(); var t = el.querySelector('.dg-pwi[data-k="' + cssEsc(k) + '"]'); if(t) t.focus(); }
    });
    el.addEventListener('input', function(e){
      if(reactOn()) return;
      if(e.target.closest && e.target.closest('.dg-pwin input') && state.editErr){ state.editErr = ''; e.target.classList.remove('bad'); e.target.removeAttribute('aria-invalid'); var m = el.querySelector('.dg-pwerr'); if(m) m.remove(); }
    });
  }

  // Load when the screen opens, however it was opened.
  function watch(){
    var scr = document.getElementById('digest'), el = root(); if(!scr || !el){ return setTimeout(watch, 300); }
    bind(el);
    var was = false;
    new MutationObserver(function(){
      var on = scr.classList.contains('active');
      if(on && !was){ state.heroCounted = ''; upDays = {}; var oh = !reactOn() && el.querySelector('.pgh'); if(oh) oh.remove(); if(!state.data) load(state.week || lastMonday()); else { state.anim = true; render(); } if(isMgr()) loadPw(); }
      was = on;
    }).observe(scr, { attributes: true, attributeFilter: ['class'] });
  }
  // The data and saves the React page uses (src/digest/data.js). It keeps its own small view state (the interval being
  // edited, the phone's More row); the week, the numbers and the washers stay here.
  window.hqDigest = {
    state: function(){ return { week: state.week || lastMonday(), data: state.data, err: state.err, busy: state.busy, pw: state.pw, pwErr: state.pwErr, pwBusy: state.pwBusy, mgr: isMgr(), up: upDays }; },
    load: function(w){ return load(w); },
    go: go,
    loadPw: loadPw,
    loadUpDays: loadUpDays,
    // A washer save (public.hub_pw_service_save): resolves true or false; a failure has already shown its snack.
    save: function(o){ return pwSave(args(o)); },
    // The legacy page draws again (the React page could not); used by src/digest/start.js.
    drawLegacy: function(){ state.anim = true; render(); }
  };
  watch();
  say();
})();
