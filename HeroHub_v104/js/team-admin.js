// Team Directory is the one place for people. Everyone sees the directory; admins also see each person's
// access and sign-in status, add people here, and manage access from the profile editor (Sign-in & access).
// Loaded after app.js, page-profiles.js and uniforms.js; wraps their directory functions.
(function(){
  'use strict';
  var esc = function(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var ic = function(n, s){ return window.hhIcon ? window.hhIcon(n, s || 18) : ''; };
  var ROLES = [['field','Field Tech'],['sales','Sales'],['manager','Manager'],['admin','Admin']];
  var ROLE_NAME = { field:'Field Tech', sales:'Sales', manager:'Manager', admin:'Admin' };
  var ROLE_TONE = { field:'pill-green', sales:'pill-amber', manager:'pill-violet', admin:'pill-violet' };

  function me(){ try{ return (typeof hh50GetUser === 'function' ? hh50GetUser() : null) || window.authUser || null; }catch(e){ return null; } }
  function isAdmin(){ var u = me(); return String((u && u.role) || '').toLowerCase() === 'admin'; }
  function myUid(){ var u = me(); return (u && u.uid) || ''; }

  var S = { staff: {}, signins: {}, loaded: false, filter: 'all' };
  window.hqTeam = S;
  // React pages (src/profiles: html.hq-rprofiles, src/admin: html.hq-radmin) draw these screens themselves; then this
  // file only keeps the data and the saves (window.hqTeamData) and draws nothing.
  function rProfiles(){ return document.documentElement.classList.contains('hq-rprofiles'); }
  function rAdmin(){ return document.documentElement.classList.contains('hq-radmin'); }
  function profilesChanged(){ try{ document.dispatchEvent(new CustomEvent('hq:profiles-changed')); }catch(e){} }

  async function loadAdmin(){
    if(!isAdmin() || !window.HubDB) return;
    try{
      var list = await HubDB.staff();
      var m = {}; (list || []).forEach(function(s){ m[s.user_id] = s; }); S.staff = m;
    }catch(e){}
    try{
      var r = await HubDB.client.rpc('hub_staff_signins');
      if(!r.error){ var g = {}; (r.data || []).forEach(function(x){ g[x.user_id] = x; }); S.signins = g; }
    }catch(e){}
    S.loaded = true;
    if(rProfiles()) profilesChanged();
  }

  function uidOf(x){ return x ? (x.staffId || (String(x.id || '').indexOf('login-') === 0 ? String(x.id).slice(6) : '')) : ''; }
  function rowById(id){ return (window.empProfileData || []).filter(function(r){ return r.id === id; })[0]; }

  function ago(t){
    var d = (Date.now() - new Date(t).getTime()) / 1000;
    if(d < 3600) return 'just now';
    if(d < 86400) return Math.floor(d / 3600) + 'h ago';
    if(d < 86400 * 2) return 'yesterday';
    if(d < 86400 * 30) return Math.floor(d / 86400) + 'd ago';
    return new Date(t).toLocaleDateString(undefined, { month:'short', day:'numeric' });
  }
  // { key: active|never|off|none, label, tone }
  function statusOf(uid){
    var st = uid && S.staff[uid];
    if(!st) return { key:'none', label:'No login', tone:'' };
    if(!st.active) return { key:'off', label:'Access off', tone:'is-off' };
    var si = S.signins[uid];
    if(!si || !si.last_sign_in_at) return { key:'never', label:'Hasn’t signed in', tone:'is-never' };
    return { key:'active', label:'Active', sub:ago(si.last_sign_in_at), tone:'is-active' };
  }
  function passes(x){
    var f = S.filter; if(f === 'all') return true;
    var uid = uidOf(x), st = uid && S.staff[uid];
    if(f === 'off') return statusOf(uid).key === 'off';
    if(f === 'never') return statusOf(uid).key === 'never';
    if(!st) return false;
    if(f === 'field') return st.role === 'field' || st.role === 'sales';
    if(f === 'mgr') return st.role === 'manager';
    if(f === 'admin') return st.role === 'admin';
    return true;
  }

  // ---- Directory list: inactive logins for admins ----
  var load0 = window.empProfileLoad;
  if(typeof load0 === 'function'){
    window.empProfileLoad = async function(){
      var r = await load0.apply(this, arguments);
      if(isAdmin()){
        await loadAdmin();
        var rows = window.empProfileData || [], have = {};
        rows.forEach(function(x){ var u = uidOf(x); if(u) have[u] = 1; });
        var key = function(v){ return String(v || '').trim().toLowerCase(); };
        Object.keys(S.staff).forEach(function(uid){
          var st = S.staff[uid]; if(st.active || have[uid] || !st.display_name) return;
          if(rows.some(function(x){ return key(x.name) === key(st.display_name) || (st.email && key(x.email) === key(st.email)); })) return;
          rows.push({ id:'login-' + uid, name:st.display_name, email:st.email || '', role:ROLE_NAME[st.role] || 'Team member', staffId:uid, fromLogin:true, inactive:true });
        });
        rows.sort(function(a, b){ return String(a.name || '').localeCompare(String(b.name || '')); });
        window.empProfileData = rows;
        window.empProfileRender();
      }
      return r;
    };
  }

  // ---- Directory table: Access + Sign-in columns, filter chips, Add person ----
  function toolbar(){
    var bar = document.querySelector('#profiles .m-table-toolbar'); if(!bar) return;
    var admin = isAdmin();
    var add = bar.querySelector('.hq-team-add');
    if(admin && !add){
      add = document.createElement('button'); add.type = 'button'; add.className = 'btn-primary hq-team-add';
      add.innerHTML = ic('user-plus') + '<span>Add person</span>'; add.onclick = function(){ window.hqTeamAdd(); };
      bar.appendChild(add);
    }
    if(add) add.style.display = admin ? '' : 'none';
    var card = bar.parentNode, chips = card.querySelector('.hq-team-chips');
    if(admin && !chips){
      chips = document.createElement('div'); chips.className = 'hq-team-chips'; chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Filter people');
      bar.insertAdjacentElement('afterend', chips);
      chips.addEventListener('click', function(e){ var b = e.target.closest('[data-f]'); if(!b) return; S.filter = b.getAttribute('data-f'); window.empProfileRender(); });
    }
    if(chips){
      chips.style.display = admin ? '' : 'none';
      if(admin){
        var all = window.empProfileData || [];
        var n = function(f){ var keep = S.filter; S.filter = f; var c = all.filter(passes).length; S.filter = keep; return c; };
        chips.innerHTML = [['all','All'],['field','Field & sales'],['mgr','Managers'],['admin','Admins'],['never','Hasn’t signed in'],['off','Access off']].map(function(c){
          var k = n(c[0]); if(c[0] !== 'all' && c[0] !== S.filter && !k) return '';
          return '<button type="button" class="hq-chip' + (S.filter === c[0] ? ' is-on' : '') + '" data-f="' + c[0] + '" aria-pressed="' + (S.filter === c[0]) + '">' + c[1] + ' <span>' + k + '</span></button>';
        }).join('');
      }
    }
  }

  function decorate(){
    var grid = document.getElementById('emp-profile-grid'); if(!grid) return;
    var table = grid.querySelector('table.m-table'); if(!table) return;
    var head = table.querySelector('thead tr');
    if(head && !head.querySelector('.emp-c-access')){
      var act = head.querySelector('.m-actions-col');
      var a = document.createElement('th'); a.className = 'emp-c-access'; a.textContent = 'Access';
      var s = document.createElement('th'); s.className = 'emp-c-sign'; s.textContent = 'Sign-in';
      head.insertBefore(a, act); head.insertBefore(s, act);
    }
    table.querySelectorAll('tbody tr.emp-row').forEach(function(tr){
      var btn = tr.querySelector('[onclick*="empProfileEdit(\'"]');
      var m = btn && /empProfileEdit\('([^']+)'\)/.exec(btn.getAttribute('onclick'));
      var x = m && rowById(m[1]), uid = uidOf(x), st = uid && S.staff[uid], stt = statusOf(uid);
      if(x && x.inactive) tr.classList.add('is-inactive');
      tr.setAttribute('data-team', x ? x.id : '');
      var act = tr.querySelector('.m-actions-col');
      var a = document.createElement('td'); a.className = 'emp-c-access'; a.setAttribute('data-label', 'Access');
      // Access only when it says something the Role column doesn't (a Field Tech with Field Tech access reads "Same").
      var accName = st ? (ROLE_NAME[st.role] || st.role) : '', roleName = x && x.role ? String(x.role) : '';
      a.innerHTML = !st ? '<span class="hq-muted">—</span>' : accName.toLowerCase() === roleName.toLowerCase() ? '<span class="hq-muted" title="Same as the role">Same</span>' : '<span class="pill ' + (ROLE_TONE[st.role] || '') + '">' + esc(accName) + '</span>';
      var s = document.createElement('td'); s.className = 'emp-c-sign'; s.setAttribute('data-label', 'Sign-in');
      s.innerHTML = stt.key === 'none' ? '<span class="hq-muted">No login</span>' : '<span class="hq-signin ' + stt.tone + '"><i aria-hidden="true"></i>' + esc(stt.label) + (stt.sub ? ' <small>' + esc(stt.sub) + '</small>' : '') + '</span>';
      tr.insertBefore(a, act); tr.insertBefore(s, act);
      // Status dot on the face: green signed in, amber hasn't yet, grey access off.
      var av = tr.querySelector('.emp-c-user .m-avatar');
      if(av && stt.key !== 'none'){ av.classList.add('hq-av-dot', 'is-' + stt.key); av.setAttribute('title', stt.label); }
      var det = tr.nextElementSibling; if(det && det.classList.contains('emp-detail')){ var td = det.querySelector('td[colspan]'); if(td) td.setAttribute('colspan', '8'); }
    });
  }

  // A small Copy next to each email (the row itself opens details, so this copies without toggling it).
  function copyButtons(){
    document.querySelectorAll('#emp-profile-grid tr.emp-row .m-user-cell').forEach(function(cell){
      if(cell.querySelector('.hq-team-copy')) return;
      var line = cell.querySelector(':scope > div > span'); if(!line) return;
      var email = String(line.textContent || '').split(' \u00b7 ')[0].trim();
      if(!/^[^\s@]+@[^\s@]+$/.test(email)) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'hq-team-copy';
      b.setAttribute('data-copy', email); b.setAttribute('aria-label', 'Copy ' + email); b.textContent = 'Copy';
      cell.appendChild(b);
    });
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('#emp-profile-grid .hq-team-copy'); if(!b) return;
    e.stopPropagation();   // keep the row closed; hq-ui's data-copy listener sits on document, so copy here
    var text = b.getAttribute('data-copy');
    try{ if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function(){}); }catch(err){}
    b.classList.add('hq-copied'); b.textContent = 'Copied';
    clearTimeout(b._hqT); b._hqT = setTimeout(function(){ b.classList.remove('hq-copied'); b.textContent = 'Copy'; }, 1600);
  }, true);
  document.addEventListener('keydown', function(e){ if(e.key === 'Enter' && e.target.closest && e.target.closest('#emp-profile-grid .hq-team-copy')) e.stopPropagation(); }, true);

  // ---- Phones and small tablets (under 1024 px; css/pgx-team.css): everyone's initials in the blue page hero
  // (js/page-hero.js), a coloured tag per person for their access, and a tap opens their phone, truck and status. ----
  var TAGS = { field: ['Field Tech', 'mint'], sales: ['Sales', 'butter'], manager: ['Manager', 'sky'], admin: ['Admin', 'sky'] };
  function tagOf(x){
    var uid = uidOf(x), st = uid && S.staff[uid];
    if(st && TAGS[st.role]) return TAGS[st.role];
    var r = String((x && x.role) || '').toLowerCase();
    return /owner|manager|admin/.test(r) ? TAGS.manager : /sales/.test(r) ? TAGS.sales : /office/.test(r) ? ['Office', 'peach'] : /field|tech|crew/.test(r) ? TAGS.field : ['Team', 'plain'];
  }
  function ini(n){ return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function(w){ return w[0] || ''; }).join('').toUpperCase() || '?'; }
  function rowOfTr(tr){
    var id = tr.getAttribute('data-team'); if(id) return rowById(id);
    var b = tr.querySelector('.hq-shout-btn'), n = b && b.getAttribute('data-name');
    return n ? (window.empProfileData || []).filter(function(r){ return (r.name || '') === n; })[0] : null;
  }
  // Phones: filter by access with a row of chips (admins also get Hasn't signed in and Access off when anyone is).
  var P = { role: '' }, ORDER = ['Field Tech', 'Sales', 'Manager', 'Office', 'Admin', 'Team'];
  function phoneOn(){ return !!(window.hqHero && window.hqHero.phone()); }
  function phoneChips(all){
    var card = document.querySelector('#profiles .m-table-card'), bar = card && card.querySelector('.m-table-toolbar'); if(!bar) return;
    var row = card.querySelector('.pgx-chips');
    if(!row){ row = document.createElement('div'); row.className = 'pgx-chips'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Filter people'); (card.querySelector('.hq-team-chips') || bar).insertAdjacentElement('afterend', row); }
    var have = {}; all.forEach(function(x){ if(!x.inactive) have[tagOf(x)[0]] = 1; });
    if(P.role && !have[P.role]) P.role = '';
    var keep = S.filter, n = function(f){ S.filter = f; var c = all.filter(passes).length; S.filter = keep; return c; };
    var list = [['', 'All']].concat(ORDER.filter(function(r){ return have[r]; }).map(function(r){ return [r, r]; }));
    if(isAdmin() && S.loaded) [['never', 'Hasn’t signed in'], ['off', 'Access off']].forEach(function(c){ if(n(c[0]) || S.filter === c[0]) list.push(['!' + c[0], c[1]]); });
    var cur = S.filter !== 'all' ? '!' + S.filter : P.role;
    row.innerHTML = list.map(function(c){ return '<button type="button" data-pgx-f="' + esc(c[0]) + '" class="' + (cur === c[0] ? 'is-on' : '') + '" aria-pressed="' + (cur === c[0]) + '">' + esc(c[1]) + '</button>'; }).join('');
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('#profiles [data-pgx-f], #profiles [data-pgx-find], #profiles [data-pgx-afind]'); if(!b) return;
    if(b.hasAttribute('data-pgx-find') || b.hasAttribute('data-pgx-afind')){
      var scr = document.getElementById('profiles'), on = !scr.classList.contains('pgx-find');
      scr.classList.toggle('pgx-find', on);
      scr.querySelectorAll('[data-pgx-find], [data-pgx-afind]').forEach(function(x){ x.setAttribute('aria-expanded', String(on)); });
      var q = document.getElementById('emp-profile-search');
      if(on && q) q.focus(); else if(q && q.value){ q.value = ''; window.empProfileRender(); }
      return;
    }
    var f = b.getAttribute('data-pgx-f');
    if(f.charAt(0) === '!'){ S.filter = f.slice(1); P.role = ''; } else { S.filter = 'all'; P.role = f; }
    window.empProfileRender();
  });
  // "Working today" is Home's Team Today count on every layout: the crew (active staff who aren't managers or admins,
  // plus anyone who logged a Start today) minus who has approved time off today. Home's numbers (js/today.js,
  // window.hqTodayData.team) are used when they're loaded; otherwise the same crew rule over the directory, with the
  // same approved-time-off-today source this page already reads.
  function crewToday(all, wk){
    var tm = window.hqTodayData && window.hqTodayData.team;
    if(tm && tm.total){ var o = (tm.off || []).length; return { total: tm.total, working: tm.total - o, off: o }; }
    var crew = all.filter(function(x){
      var uid = uidOf(x), st = uid && S.staff[uid], r = String((st && st.role) || '').toLowerCase();
      if(r) return r !== 'admin' && r !== 'manager';
      return tagOf(x)[1] !== 'sky';
    });
    var off = crew.filter(function(x){ return wk.today[keyOf(x)]; }).length;
    return { total: crew.length, working: crew.length - off, off: off };
  }
  document.addEventListener('hq:today', function(){ if(rProfiles()){ profilesChanged(); return; } var s = document.getElementById('profiles'); if(s && s.classList.contains('active')) try{ phoneTeam(); }catch(e){} });
  function phoneTeam(){
    var scr = document.getElementById('profiles'), body = scr && scr.querySelector('.tool-body'); if(!body) return;
    var host = document.getElementById('pgx-team-hero');
    if(!host){ host = document.createElement('div'); host.id = 'pgx-team-hero'; body.insertBefore(host, body.firstChild); }
    // Each row: a coloured tag, the job title under the name, and the face tinted to match (all hidden on wide screens).
    document.querySelectorAll('#emp-profile-grid tr.emp-row').forEach(function(tr){
      var x = rowOfTr(tr); if(!x) return;
      var t = tagOf(x), cell = tr.querySelector('.emp-c-user .m-user-cell > div');
      if(!tr.querySelector('.pgx-c-tag')){ var td = document.createElement('td'); td.className = 'pgx-c-tag'; tr.insertBefore(td, tr.children[1] || null); }
      tr.querySelector('.pgx-c-tag').innerHTML = '<span class="pgx-tag is-' + t[1] + '">' + esc(t[0]) + '</span>';
      if(cell){ var j = cell.querySelector('.pgx-job'); if(!j){ j = document.createElement('small'); j.className = 'pgx-job'; cell.appendChild(j); } j.textContent = x.role || x.email || ''; }
      var av = tr.querySelector('.emp-c-user .m-avatar'); if(av) av.classList.add('pgx-av', 'is-' + t[1]);
    });
    var everyone = window.empProfileData || [], all = everyone.filter(function(x){ return !x.inactive; });
    phoneChips(everyone);
    // Search people sits in the hero's cut-out; on the Duo's inner screen the side card's cut-out is the visible one,
    // so its search button opens the same search (its own hook, data-pgx-afind).
    var fx = scr.classList.contains('pgx-find');
    var find = '<button type="button" class="pgh-rb" data-pgx-find aria-label="Search people" aria-expanded="' + fx + '">' + ic('search', 20) + '</button>';
    var afind = '<button type="button" class="pgh-rb" data-pgx-afind aria-label="Search people" aria-expanded="' + fx + '">' + ic('search', 20) + '</button>';
    var swap = function(h){ var k = 0; return h.replace(/<button type="button" class="pgh-rb" data-pgh="search"[^>]*>[\s\S]*?<\/button>/g, function(m){ return k++ === 0 ? find : afind; }); };
    var still = !!host.querySelector('.pgh');
    if(!all.length){ host.innerHTML = window.hqHero ? swap(window.hqHero({ icon: 'users', title: 'Team Directory', cls: 'pgx-team-hero' + (still ? ' pgx-still' : ''),
      body: '<div class="pgx-tm-eh">No one here yet</div><div class="pgx-hsub">' + (isAdmin() ? 'Add each person with Add person and they show up here.' : 'People show up here once an admin adds them.') + '</div>' })) : ''; return; }
    var online = {}; try{ (window.tcOnlineList ? window.tcOnlineList() : []).forEach(function(o){ if(o && o.uid) online[o.uid] = 1; }); }catch(e){}
    var on = all.filter(function(x){ return online[uidOf(x)]; }).length;
    var ph = phoneOn(), wk = offWeek(all);
    var cc = crewToday(all, wk), work = cc.working, max = all.length > 7 ? 6 : 7;
    var faces = all.slice(0, max).map(function(x, i){ var t = tagOf(x), o = wk.today[keyOf(x)]; return '<span class="pgx-face is-' + t[1] + (o ? ' pgx-is-off' : '') + '" style="--i:' + i + '" title="' + esc(x.name || '') + (o ? ', off today' : online[uidOf(x)] ? ', online now' : '') + '">' + esc(ini(x.name)) + (online[uidOf(x)] ? '<i></i>' : '') + '</span>'; }).join('')
      + (all.length > max ? '<span class="pgx-face is-more" style="--i:' + max + '">+' + (all.length - max) + '</span>' : '');
    var big = work ? '<div class="pgh-big pgx-tm-big"><span>' + work + '</span><u>working today</u></div>' : '<div class="pgx-tm-eh">Everyone’s off today</div>';
    var line = [on ? on + ' online now' : 'No one online right now'];
    if(work && cc.off) line.push(cc.off + ' off today');
    host.innerHTML = window.hqHero ? swap(window.hqHero({ icon: 'users', title: 'Team Directory', sub: all.length + (all.length === 1 ? ' person' : ' people'), cls: 'pgx-team-hero' + (still ? ' pgx-still' : ''),
      body: big + '<div class="pgx-faces" aria-hidden="true">' + faces + '</div><div class="pgx-hsub">' + esc(line.join(', ')) + '</div>' +
        // The page's job: find someone (or, for admins, add someone).
        '<div class="pgh-acts"><button type="button" data-pgx-find>' + ic('search', 18) + 'Find someone</button>' + (isAdmin() ? '<button type="button" onclick="hqTeamAdd()">Add person</button>' : '') + '</div>', aside: ph ? offAside(wk) : null })) : '';
  }

  // ---- Who's off (Duo side card, css/page-hero.css "hero fill: team"): approved time off (and, for managers, requests
  // still waiting) from today through the next six days, one row per person. The data is what Time Off has already
  // loaded (js/timeoff.js, window.whTimeOffRequests); until it has any, one light read of hub_time_off_requests (staff:
  // the hub_team_time_off function, names and dates only), refreshed when the table changes. ----
  var TO = { rows: null, busy: false, live: false };
  function isMgr(){ var u = me(); return /^(admin|manager)$/.test(String((u && u.role) || '').toLowerCase()); }
  function norm(n){ return String(n || '').trim().toLowerCase(); }
  function keyOf(x){ return uidOf(x) || ('n:' + norm(x && x.name)); }
  function dk(d){ return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function weekKeys(){ var t = new Date(), out = []; for(var i = 0; i < 7; i++) out.push(dk(new Date(t.getFullYear(), t.getMonth(), t.getDate() + i))); return out; }
  // [{ staff_id, name, status: approved|pending, dates }]
  function toRows(){
    var got = [];
    liveOff();
    try{ got = typeof window.whTimeOffRequests === 'function' ? window.whTimeOffRequests() || [] : []; }catch(e){ got = []; }
    if(got.length) return got.map(function(r){ return { staff_id: r.staff_id || '', name: r.employee || '', status: r.status === 'sick' ? 'approved' : r.status,
      dates: Array.isArray(r.dates) ? r.dates : (r.date ? [r.date] : []) }; });
    if(!TO.rows) loadOff();
    return TO.rows || [];
  }
  async function loadOff(){
    if(TO.busy || !window.HubDB || !HubDB.client) return;
    TO.busy = true;
    try{
      var w = weekKeys(), rows = [];
      if(isMgr()){
        var r = await HubDB.client.from('hub_time_off_requests').select('id, status, data').in('status', ['approved', 'pending']);
        if(r && r.error) throw r.error;
        rows = ((r && r.data) || []).map(function(x){ var d = x.data || {}; return { staff_id: d.staff_id || '', name: d.employee || '', status: x.status,
          dates: Array.isArray(d.dates) ? d.dates : (d.date ? [d.date] : []) }; });
      } else {
        var t = await HubDB.client.rpc('hub_team_time_off', { p_from: w[0], p_to: w[6] });
        if(t && t.error) throw t.error;
        rows = ((t && t.data) || []).filter(function(x){ return x && x.kind === 'off'; }).map(function(x){ return { staff_id: x.staff_id || '', name: x.name || '', status: 'approved', dates: (x.dates || []).map(String) }; });
      }
      TO.rows = rows;
    }catch(e){ TO.rows = TO.rows || []; console.warn('team: time off unavailable', e); }
    TO.busy = false;
    repaint();
  }
  // A change to time off repaints the header (after Time Off's own reload, which waits 250 ms).
  function liveOff(){
    if(TO.live || !window.HubDB || !HubDB.subscribe) return;
    TO.live = true; var tm = 0;
    try{ HubDB.subscribe('hub_time_off_requests', function(){ clearTimeout(tm); tm = setTimeout(function(){ TO.rows = null; repaint(); }, 700); }); }catch(e){}
  }
  function repaint(){ if(rProfiles()){ profilesChanged(); return; } var s = document.getElementById('profiles'); if(s && s.classList.contains('active')) try{ phoneTeam(); }catch(e){ console.warn('team hero', e); } }
  // { today: { key: true } (approved off today), list: [{ name, ds, approved, today }] sorted today first, then by date }
  function offWeek(all){
    var w = weekKeys(), inW = {}, mgr = isMgr(), byUid = {}, byName = {};
    w.forEach(function(k){ inW[k] = 1; });
    (window.empProfileData || []).forEach(function(x){ if(uidOf(x)) byUid[uidOf(x)] = x; if(x.name) byName[norm(x.name)] = x; });
    var act = {}; all.forEach(function(x){ act[keyOf(x)] = 1; });
    var P = {}, today = {};
    toRows().forEach(function(r){
      if(r.status !== 'approved' && !(r.status === 'pending' && mgr)) return;
      var hit = (r.dates || []).map(String).filter(function(d){ return inW[d]; }); if(!hit.length) return;
      var x = (r.staff_id && byUid[r.staff_id]) || byName[norm(r.name)] || null;
      var k = x ? keyOf(x) : (r.staff_id || ('n:' + norm(r.name)));
      if(x && x.inactive) return;
      var p = P[k] || (P[k] = { name: (x && x.name) || r.name || 'Someone', dates: {}, approved: false, today: false });
      hit.forEach(function(d){ p.dates[d] = 1; });
      if(r.status === 'approved'){ p.approved = true; if(hit.indexOf(w[0]) >= 0){ p.today = true; if(act[k]) today[k] = 1; } }
    });
    var list = Object.keys(P).map(function(k){ var p = P[k]; p.ds = Object.keys(p.dates).sort(); return p; })
      .sort(function(a, b){ return (b.today - a.today) || a.ds[0].localeCompare(b.ds[0]) || a.name.localeCompare(b.name); });
    return { today: today, list: list, days: w };
  }
  function whenOf(ds, days){
    var idx = ds.map(function(d){ return days.indexOf(d); }).filter(function(i){ return i >= 0; }).sort(function(a, b){ return a - b; });
    var name = function(i){ if(i === 0) return 'Today'; var p = days[i].split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-US', { weekday: 'short' }); };
    var runs = []; idx.forEach(function(i){ var r = runs[runs.length - 1]; if(r && i === r[1] + 1) r[1] = i; else runs.push([i, i]); });
    return runs.map(function(r){ return r[0] === r[1] ? name(r[0]) : name(r[0]) + ' to ' + name(r[1]); }).join(', ');
  }
  function offAside(wk){
    var rows = wk.list.slice(0, 3).map(function(p){
      var first = String(p.name).trim().split(/\s+/)[0] || p.name;
      var tag = p.today ? '<span class="pgh-tag is-amber">Off today</span>' : p.approved ? '<span class="pgh-tag">Approved</span>' : '<span class="pgh-tag pgx-tm-wait">Waiting</span>';
      return '<button type="button" class="pgh-ar" data-pgx-toff aria-label="' + esc(p.name + ', ' + whenOf(p.ds, wk.days) + '. Open Time Off') + '"><span class="pgh-aav" aria-hidden="true">' + esc(ini(p.name)) + '</span>'
        + '<span class="pgh-am"><b>' + esc(first) + '</b><small>' + esc(whenOf(p.ds, wk.days)) + '</small></span>' + tag + '</button>';
    }).join('');
    var more = wk.list.length > 3 ? '<p class="pgh-aq pgx-tm-more">and ' + (wk.list.length - 3) + ' more</p>' : '';
    return { title: 'Who’s off', meta: 'This week', label: 'Who’s off this week', cls: 'pgx-tm-split',
      html: rows ? '<div class="pgh-al">' + rows + '</div>' + more
        : '<div class="pgx-tm-calm"><span class="pgx-tm-calm-ic" aria-hidden="true">' + ic('check-circle', 22) + '</span><b>Everyone’s in this week</b><small>Approved time off shows up here.</small></div>' };
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('#profiles [data-pgx-toff]'); if(!b) return;
    if(typeof window.hubSwitchTab === 'function') try{ window.hubSwitchTab('operations'); }catch(err){}
    setTimeout(function(){ if(typeof window.goTo === 'function') window.goTo('timeoff'); }, 120);
  });
  if(window.matchMedia){ var mq = window.matchMedia('(max-width: 1023px)'), again = function(){ if(rProfiles()) return; var s = document.getElementById('profiles'); if(s && s.classList.contains('active') && window.empProfileRender) window.empProfileRender(); };
    if(mq.addEventListener) mq.addEventListener('change', again); else if(mq.addListener) mq.addListener(again); }
  // Phones: Add person is the floating button (admins only), as on the other pages.
  if(typeof window.hhFab === 'function') window.hhFab('profiles', { label: 'Add person', icon: 'plus', show: isAdmin, run: function(){ window.hqTeamAdd(); } });

  // ---- The people list as a Home-style card (css/pp-cards.css, css/pp-cards-admin.css): "6 people" on top with a dot
  // per access level, then the rows (soft panels under 1024 px). With no one in it, a headline and one line, and Add
  // person kept for admins. ----
  var DOT = { 'Field Tech': 'is-g', 'Sales': 'is-y', 'Manager': 'is-b', 'Office': 'is-p', 'Admin': 'is-n', 'Team': 'is-m' };
  function teamCard(){
    var card = document.querySelector('#profiles .m-table-card'), grid = document.getElementById('emp-profile-grid'); if(!card || !grid) return;
    card.classList.add('pc', 'pc-b', 'hq-team-pc');
    var head = document.getElementById('hq-team-head');
    if(!head){ head = document.createElement('div'); head.id = 'hq-team-head'; head.className = 'hq-team-head'; card.insertBefore(head, card.firstChild); }
    var everyone = window.empProfileData || [], all = everyone.filter(function(x){ return !x.inactive; });
    var lead = '<div class="pc-top"><span class="pc-l">Team</span></div>';
    var empty = grid.querySelector('.hq-empty');
    if(!everyone.length){
      // No one at all: the headline says so; the empty block below keeps only its Add person button.
      head.innerHTML = lead + '<div class="pc-h">No one here yet</div><div class="pc-s">' + (isAdmin() ? 'Add each person with Add person and they show up here.' : 'People show up here once an admin adds them.') + '</div>';
      grid.classList.add('hq-team-empty');
      return;
    }
    grid.classList.remove('hq-team-empty');
    var n = {}; all.forEach(function(x){ var t = tagOf(x)[0]; n[t] = (n[t] || 0) + 1; });
    var lg = ORDER.filter(function(r){ return n[r]; }).map(function(r){ return '<span><i class="pc-d ' + DOT[r] + '"></i>' + n[r] + ' ' + esc(r === 'Field Tech' ? (n[r] === 1 ? 'field tech' : 'field techs') : r === 'Manager' ? (n[r] === 1 ? 'manager' : 'managers') : r === 'Admin' ? (n[r] === 1 ? 'admin' : 'admins') : r === 'Sales' ? 'in sales' : r === 'Office' ? 'in the office' : r.toLowerCase()) + '</span>'; }).join('');
    head.innerHTML = lead + '<div class="pc-h">' + all.length + ' <small>' + (all.length === 1 ? 'person' : 'people') + '</small></div>' + (lg ? '<div class="pc-lg">' + lg + '</div>' : '');
    // A search or filter with no match: a headline and a line in place of the empty block.
    if(empty){
      var t = empty.querySelector('.hq-empty-t'), p = empty.querySelector('p');
      grid.innerHTML = '<div class="hq-team-none" role="status"><div class="pc-h">' + esc(t ? t.textContent : 'No one matches') + '</div><div class="pc-s">' + esc(p ? p.textContent : 'Try another name or location.') + '</div></div>';
    }
  }

  var render0 = window.empProfileRender;
  if(typeof render0 === 'function'){
    window.empProfileRender = function(){
      if(rProfiles()) return render0.apply(this, arguments);
      var admin = isAdmin(), all = window.empProfileData;
      var role = phoneOn() && S.filter === 'all' ? P.role : '';
      if(Array.isArray(all) && ((admin && S.filter !== 'all') || role)) window.empProfileData = all.filter(function(x){ return (!admin || passes(x)) && (!role || tagOf(x)[0] === role); });
      var r;
      try{ r = render0.apply(this, arguments); } finally { window.empProfileData = all; }
      try{ toolbar(); if(admin && S.loaded) decorate(); copyButtons(); }catch(e){ console.warn('team admin', e); }
      try{ phoneTeam(); }catch(e){ console.warn('team hero', e); }
      // Empty-state action goes to Add person, not the Admin Panel.
      var empty = document.querySelector('#emp-profile-grid [onclick*="goTo(\'admin\')"]');
      if(empty){ empty.setAttribute('onclick', 'hqTeamAdd()'); }
      var t = document.querySelector('#emp-profile-grid .hq-empty p, #emp-profile-grid .m-empty-text');
      if(t && /Admin Panel/.test(t.textContent)) t.textContent = 'Add each person with Add person and they show up here.';
      try{ teamCard(); }catch(e){ console.warn('team card', e); }
      return r;
    };
    for(var k in render0) if(Object.prototype.hasOwnProperty.call(render0, k)) window.empProfileRender[k] = render0[k];
  }

  // ---- Profile editor: Sign-in & access (admins) ----
  function section(){
    var sec = document.getElementById('emp-ed-access');
    if(sec) return sec;
    var host = document.querySelector('#emp-profile-editor .emp-ed-body'); if(!host) return null;
    sec = document.createElement('section'); sec.id = 'emp-ed-access'; sec.className = 'emp-ed-sec hq-access'; sec.hidden = true;
    sec.innerHTML = '<div class="emp-ed-sec-title">' + ic('key', 16) + ' Sign-in &amp; access <small>admins only</small></div>'
      + '<div class="hq-access-grid">'
      + '<div class="field-row"><label class="field-label" for="hq-acc-role">Access level</label><select class="field-input" id="hq-acc-role">' + ROLES.map(function(r){ return '<option value="' + r[0] + '">' + r[1] + '</option>'; }).join('') + '</select><small class="hq-acc-hint">What they can open in Hero HQ.</small></div>'
      + '<div class="field-row"><span class="field-label">Can sign in</span><label class="hq-switch"><input type="checkbox" id="hq-acc-active"><span class="hq-switch-track" aria-hidden="true"></span><span class="hq-switch-text" id="hq-acc-active-text">On</span></label><small class="hq-acc-hint">Off keeps their profile and history, but they can’t sign in.</small></div>'
      + '</div>'
      + '<div class="hq-access-foot"><div class="hq-access-status" id="hq-acc-status"></div>'
      + '<button type="button" class="btn-secondary hq-acc-reset" id="hq-acc-reset">' + ic('mail', 16) + '<span>Send reset link</span></button></div>'
      + '<p class="hq-acc-self" id="hq-acc-self" hidden>You can’t change your own access. Ask another admin.</p>';
    host.appendChild(sec);
    var chk = sec.querySelector('#hq-acc-active');
    chk.addEventListener('change', function(){ sec.querySelector('#hq-acc-active-text').textContent = chk.checked ? 'On' : 'Off'; });
    sec.querySelector('#hq-acc-reset').addEventListener('click', async function(){
      var email = sec.getAttribute('data-email'), b = this;
      if(!email){ alert('This person has no email on their login.'); return; }
      b.disabled = true;
      try{ await HubDB.sendPasswordReset(email); if(window.hhSnack) hhSnack('Reset link sent to ' + email); else alert('Reset link sent to ' + email + '.'); }
      catch(e){ alert('Couldn’t send the reset link: ' + e.message); }
      b.disabled = false;
    });
    return sec;
  }
  function hideSection(){ var s = document.getElementById('emp-ed-access'); if(s){ s.hidden = true; s.removeAttribute('data-uid'); } }

  function fillSection(id){
    var sec = section(); if(!sec) return;
    var x = rowById(id), uid = uidOf(x), st = uid && S.staff[uid];
    if(!isAdmin() || !st){ hideSection(); return; }
    sec.hidden = false;
    sec.setAttribute('data-uid', uid); sec.setAttribute('data-email', st.email || '');
    var self = uid === myUid();
    var role = sec.querySelector('#hq-acc-role'), chk = sec.querySelector('#hq-acc-active');
    role.value = st.role || 'field'; chk.checked = !!st.active;
    sec.querySelector('#hq-acc-active-text').textContent = chk.checked ? 'On' : 'Off';
    role.disabled = self; chk.disabled = self;
    sec.querySelector('#hq-acc-self').hidden = !self;
    var stt = statusOf(uid), si = S.signins[uid];
    var line = '<span class="hq-signin ' + stt.tone + '"><i aria-hidden="true"></i>' + esc(stt.label) + '</span>';
    if(si && si.last_sign_in_at) line += '<small>Last signed in ' + esc(new Date(si.last_sign_in_at).toLocaleString(undefined, { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' })) + '</small>';
    else if(si && si.created_at) line += '<small>Login added ' + esc(new Date(si.created_at).toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' })) + '</small>';
    if(st.email) line += '<small>' + esc(st.email) + '</small>';
    sec.querySelector('#hq-acc-status').innerHTML = line;
    sec.querySelector('#hq-acc-reset').disabled = !st.email;
  }

  var open0 = window.empProfileOpenEditor;
  if(typeof open0 === 'function'){
    window.empProfileOpenEditor = function(){ var r = open0.apply(this, arguments); hideSection(); return r; };
  }
  var edit0 = window.empProfileEdit;
  if(typeof edit0 === 'function'){
    window.empProfileEdit = function(id){
      var r = edit0.apply(this, arguments);
      if(isAdmin()){
        if(S.loaded) fillSection(id);
        else loadAdmin().then(function(){ var cur = (document.getElementById('emp-profile-id') || {}).value; if(cur === id) fillSection(id); });
      }
      return r;
    };
  }

  // Save: the profile first (the original), then the login (name, title, access, can sign in) if anything changed.
  var save0 = window.empProfileSave;
  if(typeof save0 === 'function'){
    window.empProfileSave = async function(){
      var sec = document.getElementById('emp-ed-access');
      var uid = sec && !sec.hidden ? sec.getAttribute('data-uid') : '';
      var st = uid && S.staff[uid];
      var name = ((document.getElementById('emp-profile-name') || {}).value || '').trim();
      var title = (document.getElementById('emp-profile-role') || {}).value || '';
      var role = (document.getElementById('hq-acc-role') || {}).value, active = !!(document.getElementById('hq-acc-active') || {}).checked;
      var r = await save0.apply(this, arguments);
      var modal = document.getElementById('emp-profile-editor-modal');
      var saved = !modal || modal.style.display === 'none';
      if(!saved || !st || !isAdmin()) return r;
      var f = {};
      if(name && name.slice(0, 60) !== st.display_name) f.display_name = name.slice(0, 60);
      if(title && title !== st.title) f.title = title;
      if(uid !== myUid()){
        if(role && role !== st.role){
          if(st.role === 'admin' && role !== 'admin' && Object.keys(S.staff).filter(function(k){ return S.staff[k].role === 'admin' && S.staff[k].active; }).length <= 1){ alert('They’re the last admin, so their access stays Admin.'); }
          else f.role = role;
        }
        if(active !== !!st.active) f.active = active;
      }
      if(!Object.keys(f).length) return r;
      try{
        await HubDB.updateStaff(uid, f);
        Object.keys(f).forEach(function(k){ st[k] = f[k]; });
        if(window.hhSnack) hhSnack(f.active === false ? (name || 'They') + ' can’t sign in now' : f.active === true ? (name || 'They') + ' can sign in again' : 'Access saved');
        // Someone switched off still shows for admins; switched back on drops the "inactive" mark.
        var x = (window.empProfileData || []).filter(function(row){ return uidOf(row) === uid; })[0];
        if(x){ if(f.active === false && x.fromLogin) x.inactive = true; if(f.active === true) delete x.inactive; }
        try{ await HubDB.staff(); }catch(e){}
        window.empProfileRender();
      }catch(e){ alert('The profile saved, but their access didn’t: ' + e.message); }
      return r;
    };
  }

  document.addEventListener('DOMContentLoaded', function(){ var i = document.querySelector('.hq-people-moved [data-hq-icon]'); if(i) i.innerHTML = ic('users', 24); });

  // ---- Data for the React Team Directory (src/profiles) ----
  // Access save: the login's name, job title, access level and Can sign in. Resolves { saved: [...fields], msg } or
  // throws. Never your own access, never the last admin's.
  async function saveAccess(uid, want){
    var st = uid && S.staff[uid]; if(!st || !isAdmin()) return { saved: [] };
    var f = {}, note = '';
    if(want.name && want.name.slice(0, 60) !== st.display_name) f.display_name = want.name.slice(0, 60);
    if(want.title && want.title !== st.title) f.title = want.title;
    if(uid !== myUid()){
      if(want.role && want.role !== st.role){
        if(lastAdmin(uid) && want.role !== 'admin') note = 'They’re the last admin, so their access stays Admin.';
        else f.role = want.role;
      }
      if(want.active != null && !!want.active !== !!st.active) f.active = !!want.active;
    }
    if(!Object.keys(f).length) return { saved: [], note: note };
    await HubDB.updateStaff(uid, f);
    Object.keys(f).forEach(function(k){ st[k] = f[k]; });
    var x = (window.empProfileData || []).filter(function(row){ return uidOf(row) === uid; })[0];
    if(x){ if(f.active === false && x.fromLogin) x.inactive = true; if(f.active === true) delete x.inactive; }
    try{ await HubDB.staff(); }catch(e){}
    profilesChanged();
    var who = want.name || 'They';
    return { saved: Object.keys(f), note: note, msg: f.active === false ? who + ' can’t sign in now' : f.active === true ? who + ' can sign in again' : 'Access saved' };
  }
  function lastAdmin(uid){
    var st = S.staff[uid]; if(!st || st.role !== 'admin') return false;
    return Object.keys(S.staff).filter(function(k){ return S.staff[k].role === 'admin' && S.staff[k].active; }).length <= 1;
  }
  window.hqTeamData = {
    loadAdmin: loadAdmin, statusOf: statusOf,
    staffOf: function(uid){ return (uid && S.staff[uid]) || null; }, signinOf: function(uid){ return (uid && S.signins[uid]) || null; }, uidOf: uidOf, tagOf: tagOf, keyOf: keyOf, isAdmin: isAdmin, isMgr: isMgr, myUid: myUid,
    // Admin filter: 'all' | 'field' | 'mgr' | 'admin' | 'never' | 'off'.
    passes: function(x, f){ var keep = S.filter; S.filter = f || 'all'; try{ return passes(x); } finally { S.filter = keep; } },
    offWeek: function(all){ return offWeek(all); },
    crewToday: crewToday, whenOf: whenOf, ini: ini,
    saveAccess: saveAccess, lastAdmin: lastAdmin,
    sendReset: function(email){ return HubDB.sendPasswordReset(email); },
    online: function(){ var o = {}; try{ (window.tcOnlineList ? window.tcOnlineList() : []).forEach(function(p){ if(p && p.uid) o[p.uid] = 1; }); }catch(e){} return o; },
    ROLES: ROLES, ROLE_NAME: ROLE_NAME, ORDER: ORDER,
    // After Add person: read the staff list and the directory again.
    afterAdd: async function(){ try{ await loadAdmin(); if(typeof window.empProfileLoad === 'function') await window.empProfileLoad(); }catch(e){} }
  };

  // ---- Add person (the Add User dialog, now opened from Team Directory) ----
  window.hqTeamAdd = function(){
    if(!isAdmin()){ alert('Only an admin can add people.'); return; }
    var d = document.getElementById('admin-add-dialog'); if(!d) return;
    if(d.parentNode !== document.body) document.body.appendChild(d);
    var t = document.getElementById('admin-add-title'); if(t) t.textContent = 'Add person';
    if(typeof window.sbAdminDialog === 'function') window.sbAdminDialog(true);
  };
  var add0 = window.adminAddUser;
  if(typeof add0 === 'function'){
    window.adminAddUser = async function(){
      var r = await add0.apply(this, arguments);
      try{ await loadAdmin(); if(typeof window.empProfileLoad === 'function') window.empProfileLoad(); }catch(e){}
      return r;
    };
  }

  // ---- Admin Panel on phones and small tablets (css/pgx-team.css): today at a glance as four coloured tiles in the
  // blue page hero that count up, what needs attention with one action per row, recent activity as a timeline, and
  // Open Team. The numbers are the ones adminDashboardLoad (js/app.js) already works out; wide screens are unchanged. ----
  var TONES = ['sky', 'mint', 'peach', 'butter'];
  function toneOf(n){ var h = 0; n = String(n || ''); for(var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0; return TONES[h % 4]; }
  function statCard(i){ var c = document.querySelectorAll('#admin-dashboard-section .admin-stat-card')[i]; if(c) c.click(); }
  function num(id){ var t = ((document.getElementById(id) || {}).textContent || '').trim(); return /^\d+$/.test(t) ? +t : null; }
  function dates(r){ var d = (r.dates && r.dates.length ? r.dates.slice().sort() : [r.date]).filter(Boolean), f = function(s){ return new Date(s + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
    return !d.length ? 'time' : d.length === 1 ? f(d[0]) : f(d[0]) + ' – ' + f(d[d.length - 1]); }
  var VERB = { 'Check Out': 'checked out', 'Check In': 'returned', 'New Asset': 'added', 'Edit Asset': 'updated', 'Assign Truck': 'put on a truck:' };
  function verb(e){ return e.type === 'Maintenance' ? (e.status === 'Needs Repair' ? 'reported a problem with' : e.backInService ? 'put back in service' : 'serviced') : VERB[e.type]; }
  // "Today", "Yesterday", or "Dec 3" for an entry's date (YYYY-MM-DD) or time stamp.
  function day(v){
    var d = typeof v === 'number' ? new Date(v) : /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? new Date(v + 'T12:00:00') : null; if(!d || isNaN(d)) return String(v || '');
    var t = new Date(); t.setHours(0, 0, 0, 0); var k = new Date(d); k.setHours(0, 0, 0, 0); var diff = Math.round((t - k) / 864e5);
    return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  // "Luis Garza" -> "Luis G."; a day as "Today", "Yesterday", "Tue" this week, else "Dec 3"
  function short(n){ var w = String(n || '').trim().split(/\s+/); return w.length > 1 ? w[0] + ' ' + w[w.length - 1].charAt(0).toUpperCase() + '.' : w[0] || ''; }
  function dayShort(v){ var t = day(v); if(t === 'Today' || t === 'Yesterday') return t; var d = typeof v === 'number' ? new Date(v) : new Date(v + 'T12:00:00'); return Date.now() - d < 6 * 864e5 ? d.toLocaleDateString('en-US', { weekday: 'short' }) : t; }
  var trucksOut = [];
  async function loadTrucksOut(){
    try{ if(typeof hh51FetchJsonCached === 'function' && typeof truckOutOfService === 'function') trucksOut = truckOutOfService(Object.values(await hh51FetchJsonCached('inspections', 'hub_truck_inspections', 30000) || {})); }catch(e){}
  }
  // Needs attention as data, for the React Admin page: repairs, time off waiting, trucks out of service, recent log.
  window.hqAdminAttention = async function(){
    await loadTrucksOut();
    var inv = [], log = [], reqs = [];
    try{ if(typeof assetBuildInventory === 'function') inv = Object.values(assetBuildInventory()); }catch(e){}
    try{ if(typeof assetEntriesNewest === 'function') log = assetEntriesNewest().filter(function(e){ return e.type !== 'Debug'; }).slice(0, 6); }catch(e){}
    try{ reqs = (window.whTimeOffRequests ? window.whTimeOffRequests() : []).filter(function(r){ return r.status === 'pending' && !r.teamOnly; }); }catch(e){}
    var repair = inv.filter(function(i){ return i.status === 'Needs Repair'; });
    return {
      repair: repair.map(function(i){ var h = (i.history || [])[(i.history || []).length - 1] || {}, by = h.employee || h.createdBy, d = i.lastDate || h.date;
        return { tag: i.tag, title: (i.asset || i.tag) + ' needs repair', sub: [by ? 'Reported by ' + short(by) : (i.notes || 'Needs a look'), d ? dayShort(d) : ''].filter(Boolean).join(', ') }; }),
      timeoff: reqs.map(function(r){ var w = r.submittedTs ? Math.floor((Date.now() - r.submittedTs) / 864e5) : -1;
        return { id: r.id, title: short(r.employee || 'Someone') + ' asked for ' + dates(r) + ' off', sub: [r.hours ? r.hours + ' hrs' : 'Time off', w < 0 ? '' : w < 1 ? 'sent today' : 'waiting ' + w + (w === 1 ? ' day' : ' days')].filter(Boolean).join(', ') }; }),
      trucks: trucksOut.map(function(x){ return { truck: x.truck, title: x.truck + ' is out of service', sub: String(x.notes || '').trim() || (x.groundingFailed || x.failedItems || []).join(', ') || 'Failed inspection' }; }),
      log: log.map(function(e){ var who = short(e.employee || e.createdBy || 'Someone'), v = verb(e), thing = String(e.asset || e.tag || 'equipment'),
        what = v ? v + (e.type === 'Assign Truck' ? ' ' + thing + (e.truck ? ' on ' + e.truck : '') : ' the ' + thing.charAt(0).toLowerCase() + thing.slice(1)) : String(e.type || 'Updated').toLowerCase() + ', ' + thing;
        return { who: who, what: what.charAt(0).toUpperCase() + what.slice(1), when: e.date ? day(e.date) : e.ts ? day(e.ts) : '', status: e.status || '' }; })
    };
  };
  function phoneAdmin(){
    if(rAdmin()) return;
    var scr = document.getElementById('admin'), anchor = document.getElementById('admin-dashboard-section'); if(!scr || !anchor || !window.hqHero) return;
    var host = document.getElementById('pgx-admin');
    if(!host){ host = document.createElement('div'); host.id = 'pgx-admin'; host.className = 'pgx-admin'; anchor.parentNode.insertBefore(host, anchor); }
    var inv = [], log = [], reqs = [];
    try{ if(typeof assetBuildInventory === 'function') inv = Object.values(assetBuildInventory()); }catch(e){}
    try{ if(typeof assetEntriesNewest === 'function') log = assetEntriesNewest().filter(function(e){ return e.type !== 'Debug'; }).slice(0, 5); }catch(e){}
    try{ reqs = (window.whTimeOffRequests ? window.whTimeOffRequests() : []).filter(function(r){ return r.status === 'pending' && !r.teamOnly; }); }catch(e){}
    var g = [['ad-assets-out', 'Checked out', 'tool', 'sky'], ['ad-assets-repair', 'Needs repair', 'tool', 'peach'], ['ad-announcements', 'Unread news', 'speakerphone', 'butter'], ['ad-timeoff', 'Time off waiting', 'calendar-event', 'mint']];
    var vals = g.map(function(x){ return num(x[0]); }), ready = vals.some(function(v){ return v != null; });
    var count = ready && !host.__counted, still = !!host.querySelector('.pgh');
    // Once the numbers are in, only the counts above 0 show; all four at 0 become one sentence.
    var show = g.map(function(x, i){ return !ready || vals[i] == null || vals[i] > 0; }), shown = show.filter(Boolean).length;
    var glance = ready && !shown ? '<div class="pgx-gl-none"><div class="pgx-gl-say">All quiet today</div><div class="pgh-sub">No tools out, nothing needs repair, no unread news and no time off waiting.</div></div>'
      : '<div class="pgx-glance">' + g.map(function(x, i){
      if(!show[i]) return '';
      return '<button type="button" class="pgx-gl" data-pgx-stat="' + i + '" style="--i:' + i + '"><span class="pgx-tl is-' + x[3] + '">' + ic(x[2], 18) + '</span><b data-n="' + (vals[i] == null ? '' : vals[i]) + '">' + (vals[i] == null ? '–' : count ? '0' : vals[i]) + '</b><small>' + x[1] + '</small></button>';
    }).join('') + '</div>' + (shown < g.length ? '<div class="pgh-sub pgx-gl-rest">Everything else is clear.</div>' : '');
    var repair = inv.filter(function(i){ return i.status === 'Needs Repair'; });
    var att = repair.slice(0, 4).map(function(i){ var h = (i.history || [])[(i.history || []).length - 1] || {}, by = h.employee || h.createdBy, d = i.lastDate || h.date;
        return { ic: 'tool', tone: 'peach', t: (i.asset || i.tag) + ' needs repair', s: [by ? 'Reported by ' + short(by) : (i.notes || 'Needs a look'), d ? dayShort(d) : ''].filter(Boolean).join(', '), a: 'Fix', go: 'repair' }; })
      .concat(reqs.slice(0, 4).map(function(r){ var w = r.submittedTs ? Math.floor((Date.now() - r.submittedTs) / 864e5) : -1;
        return { ic: 'calendar-event', tone: 'butter', t: short(r.employee || 'Someone') + ' asked for ' + dates(r) + ' off', s: [r.hours ? r.hours + ' hrs' : 'Time off', w < 0 ? '' : w < 1 ? 'sent today' : 'waiting ' + w + (w === 1 ? ' day' : ' days')].filter(Boolean).join(', '), a: 'Review', go: 'timeoff' }; }))
      .concat(trucksOut.slice(0, 4).map(function(x){ return { ic: 'truck', tone: 'peach', t: x.truck + ' is out of service', s: String(x.notes || '').trim() || (x.groundingFailed || x.failedItems || []).join(', ') || 'Failed inspection', a: 'Open', go: 'truck' }; }));
    // Needs attention and Recent activity as Home-style cards (css/pp-cards.css): a headline, a dot legend, then rows
    // in soft panels; a row that does something is the whole row, with a chevron.
    var chev = ic('chevron-right', 16);
    var nRep = repair.length, nReq = reqs.length, nTr = trucksOut.length, nAll = nRep + nReq + nTr;
    var attHtml = '<section class="pc pc-' + (att.length ? 'y' : 'g') + ' pgx-pc-att" aria-label="Needs attention"><div class="pc-top"><span class="pc-l">Needs attention</span></div>'
      + (att.length ? '<div class="pc-h">' + nAll + ' <small>' + (nAll === 1 ? 'thing needs you' : 'things need you') + '</small></div>'
        + '<div class="pc-lg">' + [[nRep, 'is-r', 'to fix'], [nReq, 'is-y', 'time off'], [nTr, 'is-r', nTr === 1 ? 'truck out' : 'trucks out']].filter(function(x){ return x[0]; }).map(function(x){ return '<span><i class="pc-d ' + x[1] + '"></i>' + x[0] + ' ' + x[2] + '</span>'; }).join('') + '</div>'
        + '<div class="pc-rows">' + att.map(function(x, i){ return '<button type="button" class="pc-r pgx-row" style="--i:' + i + '" data-pgx-att="' + x.go + '" aria-label="' + esc(x.a + ': ' + x.t) + '"><span class="pc-ic">' + ic(x.ic, 20) + '</span><span class="pc-t"><b>' + esc(x.t) + '</b><span>' + esc(x.s) + '</span></span>' + chev + '</button>'; }).join('') + '</div>'
        : '<div class="pc-h">Nothing needs you</div><div class="pc-s">Repairs, time off requests and trucks out of service show up here.</div>') + '</section>';
    var allToday = log.every(function(e){ return day(e.date || e.ts) === 'Today'; });
    var actHtml = log.length ? '<section class="pc pc-b pgx-pc-act" aria-label="Recent activity"><div class="pc-top"><span class="pc-l">Recent activity, ' + (allToday ? 'today' : 'latest') + '</span></div><div class="pc-rows">' + log.map(function(e, i){
      var who = short(e.employee || e.createdBy || 'Someone'), tone = toneOf(who), v = verb(e), thing = String(e.asset || e.tag || 'equipment'), what = v ? v + (e.type === 'Assign Truck' ? ' ' + thing + (e.truck ? ' on ' + e.truck : '') : ' the ' + thing.charAt(0).toLowerCase() + thing.slice(1)) : String(e.type || 'Updated').toLowerCase() + ', ' + thing;
      return '<div class="pc-r pgx-row" style="--i:' + i + '"><span class="pgx-av is-' + tone + '">' + esc(ini(who)) + '</span><span class="pc-t"><b>' + esc(who) + '</b><span>' + esc(what.charAt(0).toUpperCase() + what.slice(1)) + '</span></span><span class="pgx-when">' + esc(e.date ? day(e.date) : e.ts ? day(e.ts) : '') + '</span></div>';
    }).join('') + '</div></section>' : '';
    host.innerHTML = window.hqHero({ icon: 'shield-check', title: 'Admin', sub: 'Today at a glance', cls: 'pgx-admin-hero' + (still ? ' pgx-still' : ''), body: glance })
      + '<div class="pgx-admin-body' + (host.__body ? ' pgx-still' : '') + '">' + (ready ? attHtml + actHtml : '')
      + '<button type="button" class="pgx-ghost" data-pgx-team>' + ic('users', 20) + 'Open team</button>'
      + (document.getElementById('hq-wording') ? '<button type="button" class="pgx-ghost is-quiet" data-pgx-wording aria-expanded="' + scr.classList.contains('pgx-wording') + '">' + ic('edit', 20) + 'Edit wording</button>' : '') + '</div>';
    if(ready) host.__body = true;
    if(count && window.hqHero.phone()){
      host.__counted = true;
      host.querySelectorAll('.pgx-gl b[data-n]').forEach(function(b, i){ var to = +b.getAttribute('data-n'); if(b.getAttribute('data-n') === '') return; setTimeout(function(){ window.hqHero.count(b, to, function(n){ return String(Math.round(n)); }); }, i * 90); });
    } else if(ready) host.__counted = true;
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('#pgx-admin [data-pgx-stat], #pgx-admin [data-pgx-att], #pgx-admin [data-pgx-team], #pgx-admin [data-pgx-wording]'); if(!b) return;
    if(b.hasAttribute('data-pgx-wording')){ var on = document.getElementById('admin').classList.toggle('pgx-wording'); b.setAttribute('aria-expanded', String(on)); if(on){ var w = document.getElementById('hq-wording'); if(w) w.scrollIntoView({ behavior: 'smooth', block: 'start' }); } return; }
    if(b.hasAttribute('data-pgx-team')){ window.goTo('profiles'); return; }
    if(b.hasAttribute('data-pgx-stat')){ statCard(+b.getAttribute('data-pgx-stat')); return; }
    if(b.getAttribute('data-pgx-att') === 'repair') statCard(1);
    else if(b.getAttribute('data-pgx-att') === 'truck'){ window.goTo('truckinspect'); setTimeout(function(){ if(typeof window.truckSetFilter === 'function') window.truckSetFilter('oos'); }, 250); }
    else { window.goTo('timeoff'); setTimeout(function(){ if(window.hqTimeoffPane) window.hqTimeoffPane('review'); }, 250); }
  });
  var dash0 = window.adminDashboardLoad;
  if(typeof dash0 === 'function'){
    window.adminDashboardLoad = async function(){ var r = await dash0.apply(this, arguments); if(window.hqHero && window.hqHero.phone()) await loadTrucksOut(); try{ phoneAdmin(); }catch(e){ console.warn('admin hero', e); } return r; };
  }
  // Paint the hero the moment the page opens (numbers fill in once adminDashboardLoad has them).
  var go0 = window.goTo;
  if(typeof go0 === 'function'){
    window.goTo = function(id){ var r = go0.apply(this, arguments); if(id === 'admin'){ try{ var h = document.getElementById('pgx-admin'); if(h){ h.__counted = h.__body = false; h.innerHTML = ''; } phoneAdmin(); }catch(e){} } return r; };
    for(var gk in go0) if(Object.prototype.hasOwnProperty.call(go0, gk)) window.goTo[gk] = go0[gk];
  }

})();
