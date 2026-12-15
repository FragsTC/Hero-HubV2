// Hero HQ dashboard "Today" card (the "today" widget in js/dashboard.js) and "Team today" card (the "team" widget).
// Managers and admins: truck inspections this week (one a week, due Monday; see truckWeek below), trucks out (a Start
// my day / PW Hours start today with no end after it, the same rule as the field screens' truck status in
// js/field-data.js), who's off (approved time off covering today; names only, never the type or reason), open truck
// issues (failed checks on inspections still Needs Review / Out of Service) and tools that need repair (Tools &
// Equipment status). Field and sales staff: who's off and the gear checked out to them.
// Team today (managers): who's working (a Start logged today; start time on hover), who's off and who hasn't started.
// Jobs aren't tracked in Hero HQ (they live in ServiceMinder), so neither card shows any.
// Each row opens its screen. Everything is read from tables the screens already use; nothing new is stored.
(function(){
  'use strict';
  function $(id){ return document.getElementById(id); }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s){ return window.hhIcon ? window.hhIcon(n, s || 20) : ''; }
  function me(){ return window.authUser || {}; }
  function norm(v){ return String(v || '').trim().toLowerCase(); }
  function mgr(){ var r = String(me().role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function today(){ if(typeof assetToday === 'function') return assetToday(); var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function F(){ return window.HQField; }
  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function list(names, max){ max = max || 3; var shown = names.slice(0, max).join(', '); return names.length > max ? shown + ' and ' + (names.length - max) + ' more' : shown; }
  function first(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }
  function initials(n){ return String(n || '').trim().split(/\s+/).map(function(p){ return p.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?'; }
  function clock(ts){ return ts ? new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''; }
  function reduced(){ return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }

  // ---------- truck inspections: once a week, due Monday ----------
  // Dates are the app's YYYY-MM-DD day keys (assetToday), so the week is worked out on those strings.
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function ymdUTC(s){ var p = String(s).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function addDays(s, n){ var d = ymdUTC(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dow(s){ return ymdUTC(s).getUTCDay(); }
  function weekOf(t){ var mon = addDays(t, -((dow(t) + 6) % 7)); return { mon: mon, sun: addDays(mon, 6), today: t }; }
  function sameTruck(a, b){ return String(a || '').trim().toUpperCase() === String(b || '').trim().toUpperCase(); }
  // One entry per truck for the Monday–Sunday week holding `t`:
  //   ok   "Done Mon"        inspected on Monday, nothing failed
  //   warn "Late, Wed"      first inspected after Monday, nothing failed
  //   bad  "Failed"          an inspection this week is still Needs Review / Out of Service
  //   bad  "Missed"          Monday has passed, the truck ran this week (a Start was logged) and has no inspection
  //   pri  "Due Mon"         it's Monday and the truck isn't inspected yet
  //   idle "Not due"         no inspection and the truck hasn't run since Monday
  function truckWeek(trucks, insp, pw, t){
    var w = weekOf(t || today());
    return (trucks || []).filter(function(tr){ return tr && tr.active !== false; }).map(function(tr){
      var name = tr.name || tr;
      var mine = (insp || []).filter(function(x){ return x && sameTruck(x.truck, name) && x.date >= w.mon && x.date <= w.today; })
        .sort(function(a, b){ return (a.ts || 0) - (b.ts || 0) || String(a.date).localeCompare(String(b.date)); });
      var ran = (pw || []).filter(function(p){ return p && p.type === 'Start' && sameTruck(p.truck, name) && p.date >= w.mon && p.date <= w.today; })
        .sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); });
      var out = { truck: name, who: '', date: '' };
      if(mine.length){
        var bad = mine.filter(function(x){ return x.status === 'Needs Review' || x.status === 'Out of Service'; }).pop();
        var firstI = mine[0];
        out.who = (bad || firstI).employee || ''; out.date = (bad || firstI).date;
        // Inspected, but a check failed: named the way the Truck Inspections page names it.
        if(bad){ out.key = 'failed'; out.tone = 'bad'; out.label = bad.status === 'Out of Service' ? 'Out of service' : 'Needs review'; out.detail = 'Inspected ' + DAYS[dow(bad.date)] + ', ' + out.label.toLowerCase(); }
        else if(firstI.date === w.mon){ out.key = 'done'; out.tone = 'ok'; out.label = 'Done Mon'; out.detail = 'Inspected Monday'; }
        else { out.key = 'late'; out.tone = 'warn'; out.label = 'Late, ' + DAYS[dow(firstI.date)]; out.detail = 'Inspected ' + DAYS[dow(firstI.date)] + ', due Monday'; }
      } else if(w.today === w.mon){
        out.key = 'due'; out.tone = 'pri'; out.label = 'Due Mon'; out.detail = 'Due today'; out.who = ran[0] ? ran[0].employee || '' : '';
      } else if(ran.length){
        out.key = 'missed'; out.tone = 'bad'; out.label = 'Missed'; out.detail = 'Ran ' + DAYS[dow(ran[ran.length - 1].date)] + ' with no inspection'; out.who = ran[0].employee || '';
      } else {
        out.key = 'idle'; out.tone = 'idle'; out.label = 'Not due'; out.detail = 'Hasn’t run this week';
      }
      return out;
    });
  }
  // The one count of the week, shared by Home and the Truck Inspections page: `need` is every truck due an inspection
  // (all but "Not due"), `done` every truck inspected this week, including ones whose inspection found a problem.
  function weekSummary(rows){
    var need = rows.filter(function(r){ return r.key !== 'idle'; }).length, done = rows.filter(function(r){ return r.key === 'done' || r.key === 'late' || r.key === 'failed'; }).length;
    return { need: need, done: done, failed: rows.filter(function(r){ return r.key === 'failed'; }).length, missed: rows.filter(function(r){ return r.key === 'missed'; }).length };
  }
  window.hqTruckWeek = { compute: truckWeek, summary: weekSummary, weekOf: weekOf };

  var busy = false, again = false, live = false, timer = 0;

  async function data(){
    var full = mgr();
    var jobs = [
      full ? HubDB.client.from('hub_time_off_requests').select('id, status, data').eq('status', 'approved')
        : HubDB.client.rpc('hub_team_time_off', { p_from: today(), p_to: today() }).then(function(res){
            return { data: ((res && res.data) || []).filter(function(x){ return x.kind === 'off'; }).map(function(x){ return { id: x.ref, status: 'approved', data: { staff_id: x.staff_id, employee: x.name, dates: (x.dates || []).map(String) } }; }) };
          }),
      HubDB.staffDirectory ? HubDB.staffDirectory().catch(function(){ return []; }) : Promise.resolve([]),
      HubDB.getMap('hub_asset_events').catch(function(){ return null; })
    ];
    if(full){
      jobs.push(HubDB.getMap('hub_pw_logs').catch(function(){ return {}; }));
      jobs.push(HubDB.getMap('hub_truck_inspections').catch(function(){ return {}; }));
      jobs.push(F() ? F().loadFleet().catch(function(){ return null; }) : Promise.resolve(null));
    }
    var r = await Promise.all(jobs);
    var staff = (r[1] || []).filter(Boolean), names = {}; staff.forEach(function(s){ if(s.user_id) names[s.user_id] = s.display_name; });
    var t = today(), seen = {}, off = [], offKeys = {};
    ((r[0] && r[0].data) || []).forEach(function(x){
      var d = x.data || {}, dates = Array.isArray(d.dates) ? d.dates : (d.date ? [d.date] : []);
      if(dates.indexOf(t) < 0) return;
      var n = names[d.staff_id] || d.employee || ''; if(!n) return;
      var k = d.staff_id || norm(n); if(seen[k]) return; seen[k] = 1; off.push(n);
      if(d.staff_id) offKeys[d.staff_id] = 1; offKeys[norm(n)] = 1;
    });
    off.sort(function(a, b){ return a.localeCompare(b); });
    // The asset log is shared with Tools & Equipment (assetBuildInventory in app.js reads assetLatestData).
    if(r[2]){ try{ assetLatestData = r[2]; }catch(e){ window.assetLatestData = r[2]; } }
    var inv = typeof assetBuildInventory === 'function' ? Object.values(assetBuildInventory()).filter(function(i){ return i.tag !== 'CONSUMABLE' && i.status !== 'Retired'; }) : [];
    var out = { off: off, full: full };
    if(full){
      var pw = Object.values(r[3] || {}).filter(Boolean).sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); });
      var insp = Object.values(r[4] || {}).filter(Boolean);
      var trucks = F() ? F().trucks(insp) : [];
      out.rolling = []; out.shop = []; out.issues = [];
      trucks.forEach(function(tr){
        var st = F().state(tr.name, pw, insp);
        if(st.inUse) out.rolling.push({ name: tr.name, who: st.inUse.employee || '' });
        else if(st.shop) out.shop.push(tr.name);
        st.issues.forEach(function(i){ out.issues.push({ truck: tr.name, label: i.label || 'Note' }); });
      });
      out.week = truckWeek(trucks, insp, pw, t);
      out.weekSum = weekSummary(out.week);
      out.repair = inv.filter(function(i){ return i.status === 'Needs Repair'; }).map(function(i){ return i.asset || i.tag; });
      out.team = team(staff, pw, offKeys, t);
    } else {
      var u = me();
      out.mine = inv.filter(function(i){
        if(!(i.status === 'Checked Out' || (i.status === 'Needs Repair' && i.employee))) return false;
        var co = null; for(var k = (i.history || []).length - 1; k >= 0; k--){ if(i.history[k].type === 'Check Out'){ co = i.history[k]; break; } }
        return (co && co.staff_id && u.uid && co.staff_id === u.uid) || norm(i.employee) === norm(u.username);
      }).map(function(i){ return i.asset || i.tag; });
    }
    window.hqTodayData = out; try{ document.dispatchEvent(new CustomEvent('hq:today', { detail: out })); }catch(e){}
    return out;
  }

  // ---------- team today ----------
  // The crew: active staff who aren't managers or admins, plus anyone (any role) who logged a Start today.
  function team(staff, pw, offKeys, t){
    var people = [], byKey = {};
    function add(id, name, crew){
      var k = id || norm(name); if(!k || byKey[k]) return byKey[k];
      var p = { id: id || '', name: name || 'Someone', crew: crew, start: 0, ended: false, off: false };
      byKey[k] = p; if(name) byKey[norm(name)] = byKey[norm(name)] || p; people.push(p); return p;
    }
    staff.forEach(function(s){
      if(!s || s.active === false) return;
      var r = String(s.role || '').toLowerCase();
      add(s.user_id, s.display_name || String(s.email || '').split('@')[0], r !== 'admin' && r !== 'manager');
    });
    (pw || []).filter(function(p){ return p && p.date === t && (p.type === 'Start' || p.type === 'End'); }).forEach(function(p){
      var who = (p.staff_id && byKey[p.staff_id]) || byKey[norm(p.employee)] || (p.type === 'Start' ? add(p.staff_id, p.employee, true) : null);
      if(!who) return;
      if(p.type === 'Start'){ if(!who.start || (p.ts || 0) < who.start) who.start = p.ts || who.start || 1; who.lastStart = Math.max(who.lastStart || 0, p.ts || 0); who.ended = false; }
      else if((p.ts || 0) > (who.lastStart || 0)) who.ended = true;
    });
    people.forEach(function(p){ p.off = !!(offKeys[p.id] || offKeys[norm(p.name)]); });
    var crew = people.filter(function(p){ return p.crew || p.start; });
    var working = crew.filter(function(p){ return p.start; }).sort(function(a, b){ return a.start - b.start; });
    var offL = crew.filter(function(p){ return !p.start && p.off; }).sort(function(a, b){ return a.name.localeCompare(b.name); });
    var idle = crew.filter(function(p){ return !p.start && !p.off; }).sort(function(a, b){ return a.name.localeCompare(b.name); });
    return { total: crew.length, working: working, off: offL, idle: idle };
  }

  // tone: ok | warn | bad | pri | idle
  function row(go, icon, tone, title, detail, count){
    return '<li><button type="button" class="hq-td-row" data-td-go="' + esc(go) + '"><span class="hq-td-ic is-' + tone + '" aria-hidden="true">' + ic(icon, 20) + '</span>' +
      '<span class="hq-td-main"><strong>' + esc(title) + '</strong>' + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</span>' +
      (count ? '<span class="hq-td-n is-' + tone + '">' + esc(count) + '</span>' : '') + '<span class="hq-td-go" aria-hidden="true">' + ic('chevron-right', 18) + '</span></button></li>';
  }
  function offRow(d){
    return d.off.length ? row('calendar', 'calendar-event', 'pri', plural(d.off.length, 'person', 'people') + ' off today', list(d.off, 4), String(d.off.length))
      : row('calendar', 'calendar-event', 'ok', 'Everyone’s working', 'No approved time off today.', '');
  }
  function html(d){
    if(!d.full){
      return offRow(d) + (d.mine.length ? row('assets', 'tool', 'warn', 'You have ' + plural(d.mine.length, 'tool') + ' out', list(d.mine), String(d.mine.length))
        : row('assets', 'tool', 'ok', 'All your gear is returned', 'Nothing checked out to you.', ''));
    }
    var r = d.rolling, trucksRow = r.length
      ? row('truckinspect', 'truck', 'pri', plural(r.length, 'truck') + ' out', list(r.map(function(t){ return t.name + (t.who ? ' (' + first(t.who) + ')' : ''); })), String(r.length))
      : row('truckinspect', 'truck', 'idle', 'All trucks in the yard', d.shop.length ? list(d.shop) + (d.shop.length === 1 ? ' is' : ' are') + ' in the shop.' : 'Nobody has started a truck yet today.', '');
    var issueTrucks = {}; d.issues.forEach(function(i){ (issueTrucks[i.truck] = issueTrucks[i.truck] || []).push(i.label); });
    var issueDetail = Object.keys(issueTrucks).map(function(t){ return t + ': ' + issueTrucks[t].join(', '); });
    var issuesRow = d.issues.length ? row('truckinspect', 'alert-triangle', 'bad', plural(d.issues.length, 'open truck issue'), list(issueDetail, 2), String(d.issues.length))
      : row('truckinspect', 'check-circle', 'ok', 'No open truck issues', 'Every inspection passed or is resolved.', '');
    var repairRow = d.repair.length ? row('assets:repair', 'tool', 'warn', plural(d.repair.length, 'tool needs', 'tools need') + ' repair', list(d.repair), String(d.repair.length))
      : row('assets:repair', 'tool', 'ok', 'No tools need repair', 'Every tool is in working order.', '');
    return trucksRow + offRow(d) + issuesRow + repairRow;
  }
  // The week's inspections, one tile per truck, above the rows (managers).
  function weekHtml(d){
    var rows = d.week || [];
    if(!rows.length) return '';
    var s = d.weekSum, sub = s.need ? s.done + ' of ' + s.need + ' inspected' : 'Due Monday';
    return '<div class="hq-tw-head"><span>Inspections this week</span><small>' + esc(sub) + '</small></div>' +
      '<div class="hq-tw-grid">' + rows.map(function(x, i){
        var tip = x.truck + ', ' + x.label + (x.who ? ', ' + x.who : '');
        return '<button type="button" class="hq-tw-truck is-' + x.tone + '" data-td-go="truckinspect" data-week="' + esc(x.key) + '" style="--i:' + i + '" title="' + esc(tip + ' (' + x.detail + ')') + '" aria-label="' + esc(tip + '. ' + x.detail) + '">' +
          '<span class="hq-tw-n"><i class="hq-tw-dot" aria-hidden="true"></i><span class="hq-plate">' + esc(x.truck) + '</span></span>' +
          '<span class="hq-tw-s">' + esc(x.label) + '</span>' +
          (x.who ? '<span class="hq-av" aria-hidden="true">' + esc(initials(x.who)) + '</span>' : '<span class="hq-av is-none" aria-hidden="true">—</span>') + '</button>';
      }).join('') + '</div>';
  }
  // Manager overview's "Inspections today" tile becomes "Inspections this week" (done / trucks that needed one).
  // app.js keeps writing today's count into #ed-admin-inspections; that number is hidden (css/desk.css) and this one shown.
  function patchOverview(d){
    var el = $('ed-admin-inspections'); if(!el || !d.weekSum) return;
    var tile = el.parentNode, mine = $('hq-insp-week');
    if(!mine){ mine = document.createElement('strong'); mine.id = 'hq-insp-week'; tile.insertBefore(mine, el); tile.classList.add('hq-insp-tile'); }
    mine.textContent = d.weekSum.need ? d.weekSum.done + '/' + d.weekSum.need : '0';
    var lab = mine.parentNode.querySelector(':scope > span:not(.hh-mo-ic)'); if(lab) lab.textContent = 'Inspections this week';
    var bad = d.weekSum.failed + d.weekSum.missed, meta = $('hh-mo-oos-meta');
    tile.classList.toggle('hq-insp-bad', bad > 0);
    tile.setAttribute('data-hq-insp', bad ? [d.weekSum.failed ? d.weekSum.failed + ' with issues' : '', d.weekSum.missed ? d.weekSum.missed + ' missed' : ''].filter(Boolean).join(', ') : '');
    if(meta && !meta.textContent && bad) meta.textContent = tile.getAttribute('data-hq-insp');
  }

  // ---------- Team today card ----------
  function donut(parts, total){
    var s = 112, w = 14, rr = (s - w) / 2, C = 2 * Math.PI * rr, off = 0, gap = total > 1 ? 2 : 0;
    var arcs = parts.filter(function(p){ return p.v > 0; }).map(function(p){
      var len = Math.max(0, p.v / total * C - (parts.filter(function(q){ return q.v > 0; }).length > 1 ? gap : 0));
      var a = '<circle class="hq-tm-arc" cx="' + s / 2 + '" cy="' + s / 2 + '" r="' + rr + '" fill="none" style="stroke:' + p.c + '" stroke-width="' + w + '" stroke-dasharray="' + (reduced() ? len : 0) + ' ' + C + '" data-len="' + len.toFixed(2) + '" data-c="' + C.toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '"><title>' + esc(p.l + ': ' + p.v) + '</title></circle>';
      off += p.v / total * C; return a;
    }).join('');
    return '<div class="hq-tm-donut"><svg width="' + s + '" height="' + s + '" viewBox="0 0 ' + s + ' ' + s + '" aria-hidden="true"><circle cx="' + s / 2 + '" cy="' + s / 2 + '" r="' + rr + '" fill="none" style="stroke:var(--hq-track)" stroke-width="' + w + '"/>' + arcs + '</svg>' +
      '<div class="hq-tm-mid"><b>' + parts[0].v + '</b><span>working</span></div></div>';
  }
  function teamHtml(tm){
    if(!tm.total) return window.hqEmpty ? window.hqEmpty({ icon: 'users', compact: true, title: 'No crew yet', text: 'People added in Team show up here.' }) : '<p class="hq-td-err">No crew yet.</p>';
    var parts = [{ v: tm.working.length, c: 'var(--m-primary)', l: 'Working' }, { v: tm.off.length, c: 'var(--m-warning)', l: 'Off' }, { v: tm.idle.length, c: 'var(--hq-idle)', l: 'Not started' }];
    var MAX = 7, shown = tm.working.slice(0, MAX), more = tm.working.length - shown.length;
    var stack = tm.working.length ? '<span class="hq-tm-stack">' + shown.map(function(p, i){
      var tip = p.name + ', started ' + clock(p.start) + (p.ended ? ', done for the day' : '');
      return '<span class="hq-av" tabindex="0" role="img" style="--i:' + i + '" aria-label="' + esc(tip) + '" data-tip="' + esc(tip) + '">' + esc(initials(p.name)) + '</span>';
    }).join('') + (more > 0 ? '<span class="hq-av is-more" title="' + esc(tm.working.slice(MAX).map(function(p){ return p.name; }).join(', ')) + '">+' + more + '</span>' : '') + '</span>'
      : '<span class="hq-tm-none">Nobody yet</span>';
    var firstIn = tm.working.length ? '<span class="hq-tm-first">First in ' + esc(clock(tm.working[0].start).replace(/\s?[AP]M$/, '')) + '</span>' : '';
    var rest = tm.off.map(function(p){ return [p, 'Off', 'warn']; }).concat(tm.idle.map(function(p){ return [p, 'Not started', 'n']; }));
    var LIM = 6, restShown = rest.slice(0, LIM);
    return '<div class="hq-tm-body"><div class="hq-tm-sum">' + donut(parts, tm.total) +
      '<div class="hq-tm-legend">' + parts.map(function(p){ return '<span><i style="background:' + p.c + '"></i>' + esc(p.l) + '<b>' + p.v + '</b></span>'; }).join('') + '</div></div>' +
      '<div class="hq-tm-lists"><div class="hq-tm-work"><span class="hq-tm-lbl">Working</span>' + stack + firstIn + '</div>' +
      (rest.length ? '<ul class="hq-tm-people">' + restShown.map(function(x, i){
        return '<li style="--i:' + i + '"><span class="hq-av" aria-hidden="true">' + esc(initials(x[0].name)) + '</span><b>' + esc(x[0].name) + '</b><span class="hq-pill is-' + x[2] + '">' + x[1] + '</span></li>';
      }).join('') + (rest.length > LIM ? '<li class="hq-tm-more">and ' + (rest.length - LIM) + ' more</li>' : '') + '</ul>'
        : '<p class="hq-tm-all">' + ic('check-circle', 18) + '<span>Everyone has started.</span></p>') + '</div></div>';
  }
  function paintTeam(d){
    var card = $('hq-team-card'); if(!card) return;
    card.hidden = !d.full;
    if(!d.full) return;
    var sub = $('hq-team-sub'); if(sub) sub.textContent = d.team.total ? plural(d.team.total, 'person', 'people') : '';
    var box = $('hq-team-body'); if(!box) return;
    var h = teamHtml(d.team); if(box.__html === h) return;
    var firstPaint = !box.__html; box.__html = h; box.innerHTML = h; box.removeAttribute('aria-busy');
    card.classList.toggle('is-enter', firstPaint && !reduced());
    requestAnimationFrame(function(){ requestAnimationFrame(function(){
      box.querySelectorAll('.hq-tm-arc').forEach(function(a){ a.setAttribute('stroke-dasharray', a.getAttribute('data-len') + ' ' + a.getAttribute('data-c')); });
    }); });
  }

  async function render(){
    var ul = $('hq-today-list'); if(!ul || !window.HubDB || !me().uid) return;
    if(busy){ again = true; return; }
    busy = true;
    var dt = $('hq-today-date'); if(dt) dt.textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    var card = $('hq-today-card'); if(card) card.classList.toggle('is-light', !mgr());
    var wk = $('hq-today-week');
    if(!wk && card){ wk = document.createElement('div'); wk.id = 'hq-today-week'; wk.className = 'hq-tw'; card.insertBefore(wk, ul); }
    var tc = $('hq-team-card'); if(tc) tc.hidden = !mgr();
    try{
      var d = await data();
      ul.innerHTML = html(d);
      ul.removeAttribute('aria-busy');
      if(wk){ var wh = d.full ? weekHtml(d) : ''; if(wk.__html !== wh){ wk.__html = wh; wk.innerHTML = wh; } wk.hidden = !wh; }
      if(d.full){ patchOverview(d); paintTeam(d); } else paintTeam(d);
    }catch(e){
      console.warn('Hero HQ: Today card', e);
      ul.innerHTML = '<li class="hq-td-err">Couldn’t load today’s summary. Check your signal, then tap Refresh.</li>';
      ul.removeAttribute('aria-busy');
      var tb = $('hq-team-body'); if(tb && !tb.__html) tb.innerHTML = '<p class="hq-td-err">Couldn’t load the team. Check your signal.</p>';
    }finally{
      busy = false;
      if(again){ again = false; setTimeout(render, 50); }
    }
    if(!live && HubDB.subscribe){
      live = true;
      var soon = function(){ clearTimeout(timer); timer = setTimeout(render, 600); };
      ['hub_time_off_requests', 'hub_asset_events', 'hub_pw_logs', 'hub_truck_inspections'].forEach(function(t){ try{ HubDB.subscribe(t, soon); }catch(e){} });
    }
  }
  window.hqTodayRender = render;

  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('#hq-today-card [data-td-go]'); if(!b) return;
    if(document.querySelector('.hq-dash.is-editing')) return;
    var go = b.getAttribute('data-td-go'), id = go.split(':')[0];
    window.goTo(id);
    if(go === 'assets:repair') setTimeout(function(){ if(typeof assetTab === 'function') try{ assetTab('all'); }catch(x){} if(typeof window.fdToolsStatus === 'function') window.fdToolsStatus('Needs Repair'); }, 250);
  });

  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(render, 300); };
  // Refresh when the dashboard is opened again (goHome / goTo('home')).
  function watch(){
    var h = $('home'); if(!h || h.__tdWatch) return; h.__tdWatch = 1;
    var was = h.classList.contains('active');
    new MutationObserver(function(){ var now = h.classList.contains('active'); if(now && !was) render(); was = now; }).observe(h, { attributes: true, attributeFilter: ['class'] });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  if(me().uid) setTimeout(render, 400);
})();
