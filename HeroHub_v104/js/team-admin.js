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
      a.innerHTML = st ? '<span class="pill ' + (ROLE_TONE[st.role] || '') + '">' + esc(ROLE_NAME[st.role] || st.role) + '</span>' : '<span class="hq-muted">—</span>';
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

  var render0 = window.empProfileRender;
  if(typeof render0 === 'function'){
    window.empProfileRender = function(){
      var admin = isAdmin(), all = window.empProfileData;
      if(admin && S.filter !== 'all' && Array.isArray(all)) window.empProfileData = all.filter(passes);
      var r;
      try{ r = render0.apply(this, arguments); } finally { if(admin) window.empProfileData = all; }
      try{ toolbar(); if(admin && S.loaded) decorate(); copyButtons(); }catch(e){ console.warn('team admin', e); }
      // Empty-state action goes to Add person, not the Admin Panel.
      var empty = document.querySelector('#emp-profile-grid [onclick*="goTo(\'admin\')"]');
      if(empty){ empty.setAttribute('onclick', 'hqTeamAdd()'); }
      var t = document.querySelector('#emp-profile-grid .hq-empty p, #emp-profile-grid .m-empty-text');
      if(t && /Admin Panel/.test(t.textContent)) t.textContent = 'Add each person with Add person and they show up here.';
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

})();
