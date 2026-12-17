// Hero HQ "today" data: one shared answer to "what is going on today", worked out once for the whole app.
// Home (React, src/home) and the Team page read it as window.hqTodayData and hear about changes through hq:today.
// Managers and admins: truck inspections this week (one a week, due Monday; see truckWeek below), trucks out (a Start
// my day / PW Hours start today with no end after it, the same rule as the field screens' truck status in
// js/field-data.js), who's off (approved time off covering today; names only, never the type or reason), open truck
// issues (failed checks on inspections still Needs Review / Out of Service), tools that need repair, and the crew
// (who's working, off, or hasn't started). Field and sales staff: who's off and the gear checked out to them.
// Everything is read from tables the screens already use; nothing new is stored. Nothing is drawn here.
(function(){
  'use strict';
  function $(id){ return document.getElementById(id); }
  function me(){ return window.authUser || {}; }
  function norm(v){ return String(v || '').trim().toLowerCase(); }
  function mgr(){ var r = String(me().role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function today(){ if(typeof assetToday === 'function') return assetToday(); var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function F(){ return window.HQField; }
  function first(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }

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

  // Work the day out again: at sign-in, when Home opens, and a moment after any of its tables change.
  async function refresh(){
    if(!window.HubDB || !me().uid) return;
    if(busy){ again = true; return; }
    busy = true;
    try{ await data(); }
    catch(e){ console.warn('Hero HQ: today data', e); }
    finally{
      busy = false;
      if(again){ again = false; setTimeout(refresh, 50); }
    }
    if(!live && HubDB.subscribe){
      live = true;
      var soon = function(){ clearTimeout(timer); timer = setTimeout(refresh, 600); };
      ['hub_time_off_requests', 'hub_asset_events', 'hub_pw_logs', 'hub_truck_inspections'].forEach(function(t){ try{ HubDB.subscribe(t, soon); }catch(e){} });
    }
  }

  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(refresh, 300); };
  // Refresh when Home is opened again (goHome / goTo('home')).
  function watch(){
    var h = $('home'); if(!h || h.__tdWatch) return; h.__tdWatch = 1;
    var was = h.classList.contains('active');
    new MutationObserver(function(){ var now = h.classList.contains('active'); if(now && !was) refresh(); was = now; }).observe(h, { attributes: true, attributeFilter: ['class'] });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  if(me().uid) setTimeout(refresh, 400);
})();
