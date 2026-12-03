// Hero HQ dashboard "Today" card (the "today" widget in js/dashboard.js).
// Managers and admins: trucks out (a Start my day / PW Hours start today with no end after it, the same rule as the
// field screens' truck status in js/field-data.js), who's off (approved time off covering today; names only, never the
// type or reason), open truck issues (failed checks on inspections still Needs Review / Out of Service) and tools that
// need repair (Tools & Equipment status). Field and sales staff: who's off and the gear checked out to them.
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
    var names = {}; (r[1] || []).forEach(function(s){ if(s && s.user_id) names[s.user_id] = s.display_name; });
    var t = today(), seen = {}, off = [];
    ((r[0] && r[0].data) || []).forEach(function(x){
      var d = x.data || {}, dates = Array.isArray(d.dates) ? d.dates : (d.date ? [d.date] : []);
      if(dates.indexOf(t) < 0) return;
      var n = names[d.staff_id] || d.employee || ''; if(!n) return;
      var k = d.staff_id || norm(n); if(seen[k]) return; seen[k] = 1; off.push(n);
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
      trucks.forEach(function(t){
        var st = F().state(t.name, pw, insp);
        if(st.inUse) out.rolling.push({ name: t.name, who: st.inUse.employee || '' });
        else if(st.shop) out.shop.push(t.name);
        st.issues.forEach(function(i){ out.issues.push({ truck: t.name, label: i.label || 'Note' }); });
      });
      out.repair = inv.filter(function(i){ return i.status === 'Needs Repair'; }).map(function(i){ return i.asset || i.tag; });
    } else {
      var u = me();
      out.mine = inv.filter(function(i){
        if(!(i.status === 'Checked Out' || (i.status === 'Needs Repair' && i.employee))) return false;
        var co = null; for(var k = (i.history || []).length - 1; k >= 0; k--){ if(i.history[k].type === 'Check Out'){ co = i.history[k]; break; } }
        return (co && co.staff_id && u.uid && co.staff_id === u.uid) || norm(i.employee) === norm(u.username);
      }).map(function(i){ return i.asset || i.tag; });
    }
    window.hqTodayData = out; try{ document.dispatchEvent(new CustomEvent("hq:today", { detail: out })); }catch(e){}
    return out;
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

  async function render(){
    var ul = $('hq-today-list'); if(!ul || !window.HubDB || !me().uid) return;
    if(busy){ again = true; return; }
    busy = true;
    var dt = $('hq-today-date'); if(dt) dt.textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    var card = $('hq-today-card'); if(card) card.classList.toggle('is-light', !mgr());
    try{
      var d = await data();
      ul.innerHTML = html(d);
      ul.removeAttribute('aria-busy');
    }catch(e){
      console.warn('Hero HQ: Today card', e);
      ul.innerHTML = '<li class="hq-td-err">Couldn’t load today’s summary. Check your signal, then tap Refresh.</li>';
      ul.removeAttribute('aria-busy');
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
