// ── HERO HUB AUTH ──
// Sign-in is Supabase email + password (the same logins as the pricing calculator). Who someone is and what role
// they have comes from the database's hub_staff table; the database rules enforce it, this file only shapes the UI.
//
// The signed-in person is kept in `authUser` = { username, email, uid, role, tiles } and mirrored to localStorage so
// the rest of the app can read it synchronously. It holds no secrets; the real session is Supabase's.

function hh50ReadJSON(key){
  try { return JSON.parse(localStorage.getItem(key) || sessionStorage.getItem(key) || 'null'); }
  catch(e) { return null; }
}

const ROLE_TILES = {
  admin:  ['dashboard','teamchat','timeoff','myday','assets','truckinspect','profiles','leaderboard','points','heroclub','upsells','products','pricing','calc','admin','reports','announcements','calendar','pwlog','touchup','uniforms','boards','digest','forms','checks','touchups','bids','ontime','galaxy','hcmembers'],
  manager:['dashboard','teamchat','timeoff','myday','assets','truckinspect','profiles','leaderboard','points','heroclub','upsells','products','pricing','calc','reports','announcements','calendar','pwlog','touchup','uniforms','boards','digest','forms','checks','touchups','bids','ontime','galaxy','hcmembers'],
  field:  ['dashboard','teamchat','timeoff','myday','assets','truckinspect','profiles','leaderboard','points','heroclub','upsells','products','reports','announcements','calendar','pwlog','uniforms','forms','checks','touchups'],
  sales:  ['dashboard','teamchat','timeoff','profiles','leaderboard','points','heroclub','upsells','pricing','reports','announcements','calendar','uniforms','forms','checks']
};

const ALL_TILES = [
  {id:'dashboard', label:'Dashboard'},
  {id:'teamchat',  label:'Chat'},
  {id:'timeoff',   label:'PTO'},
  {id:'assets',    label:'Tools & equipment'},
  {id:'truckinspect', label:'Truck inspections'},
  {id:'profiles',  label:'Team Directory'},
  {id:'leaderboard', label:'Leaderboard'},
  {id:'heroclub',  label:'Hero Club'},
  {id:'upsells',   label:'Upsells'},
  {id:'products',  label:'Products'},
  {id:'smjobs',    label:'Jobs'},
  {id:'pricing',   label:'Residential Quote'},
  {id:'reports',   label:'Field Reports'},
  {id:'calc',      label:'Commercial & Drone Quote'},
  {id:'admin',     label:'Admin panel'},
  {id:'announcements', label:'Announcements'},
  {id:'calendar', label:'Calendar'},
  {id:'pwlog',     label:'Pressure washer hours'},
  {id:'touchup',   label:'Touch-Up Quote'},
  {id:'uniforms',   label:'Uniforms'},
  {id:'boards',     label:'Boards'},
  {id:'digest',     label:'Weekly summary'},
  {id:'galaxy',     label:'Customer galaxy'},
  {id:'hcmembers',  label:'Hero Club members'},
  {id:'forms',      label:'Forms'},
  {id:'checks',     label:'Checks'},
  {id:'touchups',   label:'Touch-Ups'},
  {id:'bids',       label:'Bids'},
  {id:'ontime',     label:'On-Time'}
];

const ROLE_LABELS = { admin:'Admin', manager:'Manager', sales:'Sales', field:'Field Tech' };

var authUser = null; window.authUser = null;

function hhUserFromStaff(staff){
  var role = ROLE_TILES[staff.role] ? staff.role : 'field';
  return {
    username: staff.display_name || (staff.email || '').split('@')[0] || 'Staff',
    email: staff.email || '',
    uid: staff.user_id,
    role: role,
    tiles: ROLE_TILES[role].slice()
  };
}

function hh50PersistUser(user){
  if(!user) return null;
  var clean = Object.assign({}, user);
  clean.role = ROLE_TILES[clean.role] ? clean.role : 'field';
  clean.tiles = ROLE_TILES[clean.role].slice();
  window.currentUser = clean;
  window.authUser = clean;
  authUser = clean;
  // The page's CSS hides manager-only panels by this, as a backstop to the JavaScript that hides them.
  try { document.documentElement.dataset.role = clean.role; } catch(e) {}
  try { localStorage.setItem('heroHubUser', JSON.stringify(clean)); } catch(e) {}
  try { localStorage.setItem('wh-chat-user', clean.username); localStorage.setItem('username', clean.username); } catch(e) {}
  try { setTimeout(hh5715RenderAccountStatus, 0); } catch(e) {}
  try { if(window.hqSm && window.hqSm.syncTile) window.hqSm.syncTile(clean); } catch(e) {}   // Jobs tile only while the pilot gate is open
  return clean;
}

function hh50GetUser(){
  var u = window.authUser || authUser || hh50ReadJSON('heroHubUser');
  return (u && u.username) ? hh50PersistUser(u) : null;
}

// ServiceMinder jobs kept on this phone (js/smjobs.js) go whenever a person is signed out.
function hhSmClearCache(){
  try{ if(window.hqSm && window.hqSm.clearCache) window.hqSm.clearCache(); else Object.keys(localStorage).forEach(function(k){ if(k.indexOf('hh-smjobs:') === 0) localStorage.removeItem(k); }); }catch(e){}
}
function hh50ClearUser(){
  hhSmClearCache();
  ['heroHubUser','wh-auth','authUser','currentUser','username','wh-chat-user','hh-current-user','hh-auth','wh-user'].forEach(function(k){
    try{ localStorage.removeItem(k); }catch(e){}
    try{ sessionStorage.removeItem(k); }catch(e){}
  });
  window.currentUser = null;
  window.authUser = null;
  authUser = null;
  try { delete document.documentElement.dataset.role; } catch(e) {}
}

function authPersistUser(){ return hh50PersistUser(authUser || window.authUser); }

function hh5715AccountSnapshot(){
  var u = window.authUser || authUser || {};
  return { username: u.username || '', email: u.email || '', uid: u.uid || '', role: u.role || '', provider: 'supabase' };
}
function hh5715RenderAccountStatus(){
  try{
    var snap = hh5715AccountSnapshot();
    var nameEl = document.getElementById('hh-account-name');
    var metaEl = document.getElementById('hh-account-meta');
    var pillEl = document.getElementById('hh-account-provider');
    if(nameEl) nameEl.textContent = snap.username || 'Signed in';
    if(metaEl) metaEl.textContent = [snap.email, ROLE_LABELS[snap.role] || ''].filter(Boolean).join(' • ');
    if(pillEl){ pillEl.textContent = 'Secure'; pillEl.className = 'hh-auth-pill ok'; }
  }catch(e){}
}
window.hh5715RenderAccountStatus = hh5715RenderAccountStatus;

// ── LOGIN SCREEN PANELS ──
// The React sign-in screen (src/login) follows the same panel and note through these, and hqAuth below.
var hhLoginPanelNow = 'login-form-wrap', hhLoginNoteNow = '';
function hhLoginTell(){ try{ document.dispatchEvent(new CustomEvent('hq:login-state', { detail: { panel: hhLoginPanelNow, note: hhLoginNoteNow } })); }catch(e){} }
function hhShowLoginPanel(id){
  ['login-form-wrap','login-forgot','login-setup','login-force-change'].forEach(function(p){
    var el = document.getElementById(p);
    if(el) el.style.display = (p === id) ? '' : 'none';
  });
  hhLoginPanelNow = id; hhLoginTell();
}
// A note on the sign-in form that isn't a typing mistake (an account that isn't on yet).
function hhLoginNote(msg){
  hhLoginNoteNow = msg || '';
  var errEl = document.getElementById('login-error'); if(errEl) errEl.textContent = hhLoginNoteNow;
  hhLoginTell();
}
function showLogin(){ hhShowLoginPanel('login-form-wrap'); }
function showForgot(){
  hhShowLoginPanel('login-forgot');
  var typed = (document.getElementById('login-user') || {}).value || '';
  var f = document.getElementById('forgot-email');
  if(f && !f.value) f.value = typed.trim();
  var m = document.getElementById('forgot-msg'); if(m) m.textContent = '';
}
function showSetup(){ hhShowLoginPanel('login-setup'); }
function showForceChange(){ hhShowLoginPanel('login-force-change'); }
function toggleLoginPass(){ var el=document.getElementById('login-pass'); el.type = el.type==='password' ? 'text' : 'password'; }

function hhEndBoot(){ var d=document.documentElement; if(!d.classList.contains('hh-boot')) return; d.classList.add('hh-boot-done'); d.classList.remove('hh-boot'); setTimeout(function(){ d.classList.remove('hh-boot-done'); }, 1200); }
function hhShowLoginScreen(){
  hhEndBoot();
  document.querySelectorAll('.screen').forEach(function(s){ s.classList.remove('active'); s.style.display='none'; });
  var login = document.getElementById('login');
  if(login){ login.style.display=''; login.classList.add('active'); }
  document.body.classList.add('hub-needs-login'); document.body.classList.remove('hub-authenticated');
}

function hhFriendlyAuthError(e){
  var msg = String((e && (e.message || e.code)) || '').toLowerCase();
  if(msg.indexOf('invalid login') >= 0 || msg.indexOf('invalid_credentials') >= 0) return 'That email and password don’t match. Check both, or use “Forgot password?”.';
  if(msg.indexOf('email not confirmed') >= 0) return 'Confirm your email first: open the link we sent you, then sign in.';
  if(msg.indexOf('rate') >= 0 || msg.indexOf('too many') >= 0) return 'Too many tries. Wait a few minutes, then try again.';
  if(msg.indexOf('fetch') >= 0 || msg.indexOf('network') >= 0) return 'Can’t reach Hero HQ. Check your connection and try again.';
  return 'Sign-in failed. Try again, or ask an admin for help.';
}

// After Supabase says who you are, load your staff record and either open the hub or say why not.
async function hhLoadStaffAndEnter(){
  var staff = await HubDB.me();
  if(!staff) return false;
  if(!staff.active){
    hhShowLoginScreen(); showLogin();
    hhLoginNote('You’re signed in, but an admin hasn’t turned on your account yet. Ask them to switch it on in the Admin Panel.');
    hhSmClearCache();
    await HubDB.signOut();
    return false;
  }
  authUser = hh50PersistUser(hhUserFromStaff(staff));
  authEnterHub();
  return true;
}

// ── SIGN-IN STEPS ──
// The work behind each sign-in form, with no drawing: each returns '' when it worked, or the message to show. The
// legacy form below and the React sign-in screen (src/login, through window.hqAuth) both call these.
function hqAuthCheck(email, pass){
  if(!email || !pass) return 'Enter your email and password.';
  if(email.indexOf('@') < 0) return 'Sign in with your work email address.';
  return '';
}
async function hqAuthSignIn(email, pass){
  email = String(email || '').trim(); pass = String(pass || '');
  var bad = hqAuthCheck(email, pass); if(bad) return bad;
  try{
    await HubDB.signIn(email, pass);
  }catch(e){ return hhFriendlyAuthError(e); }
  try{
    hhLoginNoteNow = '';
    var entered = await hhLoadStaffAndEnter();
    if(entered && window.hqPasskey) window.hqPasskey.offerAfterPassword();
    return entered ? '' : hhLoginNoteNow;
  }catch(e){ return hhFriendlyAuthError(e); }
}
async function hqAuthSendReset(email){
  email = String(email || '').trim();
  if(email.indexOf('@') < 0) return { ok: false, msg: 'Enter the email you sign in with.' };
  try{
    await HubDB.sendPasswordReset(email);
    return { ok: true, msg: 'If that email has a Hero HQ login, a reset link is on its way. Open it on this device.' };
  }catch(e){
    var f = hhFriendlyAuthError(e);
    return { ok: false, msg: /^Sign-in failed/.test(f) ? 'Couldn’t send the reset email. Check the address, or ask an admin to send one.' : f };
  }
}
async function hqAuthSetPassword(pass1, pass2){
  pass1 = String(pass1 || ''); pass2 = String(pass2 || '');
  if(!pass1 || !pass2) return 'Fill in both fields.';
  if(pass1.length < 8) return 'Use at least 8 characters.';
  if(pass1 !== pass2) return 'The two passwords don’t match.';
  try{
    await HubDB.setPassword(pass1);
    await hhLoadStaffAndEnter();
  }catch(e){ return 'Couldn’t save that password: ' + ((e && e.message) || 'try again') + '.'; }
  return '';
}
window.hqAuth = {
  signIn: hqAuthSignIn, sendReset: hqAuthSendReset, setPassword: hqAuthSetPassword,
  // After a passkey sign-in (js/passkey.js): load the staff record and open the hub. True once in.
  enterAfterPasskey: function(){ return hhLoadStaffAndEnter(); },
  panel: function(){ return hhLoginPanelNow; }, note: function(){ return hhLoginNoteNow; },
  show: function(id){ if(id === 'login-forgot') showForgot(); else hhShowLoginPanel(id); }
};

async function authLogin(){
  var email = (document.getElementById('login-user').value || '').trim();
  var pass = document.getElementById('login-pass').value || '';
  var errEl = document.getElementById('login-error');
  var btn = document.getElementById('login-btn');
  var bad = hqAuthCheck(email, pass);
  if(bad){ errEl.textContent = bad; return; }
  btn.textContent = 'Signing in…'; btn.disabled = true; errEl.textContent = '';
  var msg = await hqAuthSignIn(email, pass);
  if(!msg || msg === hhLoginNoteNow) document.getElementById('login-pass').value = '';
  if(msg) errEl.textContent = msg;
  btn.textContent = 'Sign in'; btn.disabled = false;
}

async function authSendReset(){
  var msg = document.getElementById('forgot-msg');
  var btn = document.getElementById('forgot-btn');
  btn.disabled = true; btn.textContent = 'Sending…';
  var r = await hqAuthSendReset((document.getElementById('forgot-email') || {}).value);
  msg.style.color = r.ok ? 'var(--green, #2e9e64)' : 'var(--red)';
  msg.textContent = r.msg;
  btn.disabled = false; btn.textContent = 'Email me a reset link';
}

// Shown after opening a password reset link: set a new password, then go in.
async function authForceChangePassword(){
  var errEl = document.getElementById('force-change-error');
  var btn = document.getElementById('force-change-btn');
  errEl.textContent = '';
  var p1 = document.getElementById('force-change-pass'), p2 = document.getElementById('force-change-confirm');
  btn.textContent = 'Saving…'; btn.disabled = true;
  var msg = await hqAuthSetPassword(p1.value, p2.value);
  if(msg) errEl.textContent = msg; else { p1.value = ''; p2.value = ''; }
  btn.textContent = 'Set password & continue'; btn.disabled = false;
}

function authEnterHub(){
  authPersistUser();
  // The sign-in form may have been scrolled; the dashboard opens at the top.
  try{ window.scrollTo(0, 0); }catch(e){}
  // Hide the sign-in screen first, so the app frame never shows it squeezed inside for a moment.
  try{ var lg = document.getElementById('login'); if(lg){ lg.classList.remove('active'); lg.style.display = 'none'; } }catch(e){}
  try{ var hm = document.getElementById('home'); if(hm && !document.querySelector('.screen.active')){ hm.style.display = 'block'; hm.classList.add('active'); } }catch(e){}
  try{ if(typeof window.hqWeatherBannerNow === 'function') window.hqWeatherBannerNow(); }catch(e){}
  try{ document.body.classList.add('hub-authenticated'); document.body.classList.remove('hub-needs-login'); }catch(e){}
  // Build the sidebar and top bar now, in the same frame the dashboard shows, so nothing jumps in later.
  try{ if(typeof window.hhLayoutTick==='function') window.hhLayoutTick(); }catch(e){}
  hhEndBoot();
  setTimeout(function(){
    if(typeof ensureDesktopShell==='function') ensureDesktopShell();
    if(typeof hh50ShowHub==='function'){
      hh50ShowHub();
    }else if(typeof hh43ShowHub==='function'){
      hh43ShowHub();
    }else{
      goTo('home');
      authBuildHomeGrid();
      if(typeof hubApplyRoleTabs==='function') hubApplyRoleTabs();
    }
    if(typeof hubApplyRoleTabs==='function') { hubApplyRoleTabs(); setTimeout(hubApplyRoleTabs,250); }
    if(typeof employeeDashboardLoad==='function') setTimeout(employeeDashboardLoad,80);
    if(typeof hh541LoadOperationsWeather==='function') setTimeout(function(){hh541LoadOperationsWeather(false);},250);
    hh5715RenderAccountStatus();
    if(typeof hhAfterSignIn==='function') hhAfterSignIn();
  },30);
}

function authBuildHomeGrid(){
  if(!authUser) return;
  var tiles = authUser.tiles || [];
  document.querySelectorAll('.hub-grid .tool-card').forEach(function(card){
    var match = (card.getAttribute('onclick') || '').match(/goTo\('(\w+)'\)/);
    if(!match) return;
    card.style.display = tiles.indexOf(match[1]) >= 0 ? '' : 'none';
  });
}

async function authSignOut(){
  // Demo mode: Sign Out (shown as Exit Demo) leaves the demo for the normal sign-in page.
  if(window.HQDemo && window.HQDemo.active){ window.location.replace(window.location.pathname); return; }
  hhSmClearCache();
  await HubDB.signOut();
  hh50ClearUser();
  try{ document.body.classList.remove('hub-authenticated'); document.body.classList.add('hub-needs-login'); }catch(e){}
  try{ goTo('login'); }catch(e){}
  setTimeout(function(){ try{ window.location.replace(window.location.pathname + '?signedout=' + Date.now()); }catch(e){ window.location.reload(); } },120);
}
window.authSignOut = authSignOut;

async function authCheckSession(){
  try{
    var s = await HubDB.session();
    if(!s){ hh50ClearUser(); return false; }
    return await hhLoadStaffAndEnter();
  }catch(e){
    console.warn('Hero HQ: session check failed', e);
    return false;
  }
}

// ── ADMIN PANEL: STAFF ──
function hhEsc(v){
  return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; });
}

function adminApplyRolePreset(){}

async function adminLoad(){
  var list = document.getElementById('admin-user-list');
  if(!list) return;
  if(!authUser || authUser.role !== 'admin'){ list.innerHTML = ''; return; }
  list.innerHTML = '<div class="m-muted">Loading…</div>';
  var rows;
  try{ rows = await HubDB.staff(); }
  catch(e){ list.innerHTML = '<div class="m-error-text">Couldn’t load staff: ' + hhEsc(e.message) + '</div>'; return; }
  if(!rows.length){ list.innerHTML = '<div class="m-muted">No staff yet.</div>'; return; }
  rows.sort(function(a,b){ return (a.active === b.active) ? String(a.display_name).localeCompare(b.display_name) : (a.active ? 1 : -1); });
  var ic = function(n){ return window.hhIcon ? window.hhIcon(n, 18) : ''; };
  var initials = function(n){ return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function(p){ return p[0] || ''; }).join('').toUpperCase(); };
  var tone = { admin: 'is-error', manager: 'is-warning', sales: 'is-secondary', field: 'is-primary' };
  // Crud table rows: avatar + name + email, role as a tonal chip (a select for everyone but yourself),
  // an on/off switch, then edit and reset-password icons.
  list.innerHTML = '<div class="m-table-wrap"><table class="m-table sb-crud-grid"><thead><tr><th>User</th><th>Role</th><th>Job title</th><th>Hire date</th><th>Active</th><th class="m-actions-col">Actions</th></tr></thead><tbody>' + rows.map(function(u){
    var me = u.user_id === authUser.uid;
    return '<tr class="admin-user-row" data-uid="' + hhEsc(u.user_id) + '" data-search="' + hhEsc((u.display_name + ' ' + u.email + ' ' + (ROLE_LABELS[u.role] || u.role) + ' ' + (u.title || '')).toLowerCase()) + '">'
      + '<td><div class="m-user-cell"><span class="m-avatar sb-crud-avatar">' + hhEsc(initials(u.display_name)) + '</span><div><strong class="admin-user-name">' + hhEsc(u.display_name) + (me ? ' (you)' : '') + '</strong><span>' + hhEsc(u.email) + '</span></div></div></td>'
      + '<td><span class="sb-role-chip ' + (tone[u.role] || 'is-primary') + '"><select class="admin-role-sel" aria-label="Role for ' + hhEsc(u.display_name) + '"' + (me ? ' disabled' : '') + '>'
      + ['admin','manager','sales','field'].map(function(r){ return '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + ROLE_LABELS[r] + '</option>'; }).join('')
      + '</select></span></td>'
      + '<td class="admin-title-cell"><input type="text" class="field-input admin-title" maxlength="40" value="' + hhEsc(u.title || '') + '" placeholder="e.g. Crew lead" aria-label="Job title for ' + hhEsc(u.display_name) + '" title="Shown next to their name in Team Chat"></td>'
      + '<td class="admin-hire-cell"><input type="date" class="field-input admin-hire" data-uid="' + hhEsc(u.user_id) + '" data-name="' + hhEsc(u.display_name) + '" aria-label="Hire date for ' + hhEsc(u.display_name) + '"><small class="admin-hire-note"></small></td>'
      + '<td><button type="button" role="switch" aria-checked="' + (u.active ? 'true' : 'false') + '" aria-label="' + (u.active ? 'Turn off ' : 'Turn on ') + hhEsc(u.display_name) + '" class="sb-switch' + (me ? '' : ' admin-active-btn') + (u.active ? ' is-on' : '') + '" data-active="' + (u.active ? '1' : '0') + '"' + (me ? ' disabled title="You can’t turn yourself off"' : '') + '><span></span></button></td>'
      + '<td class="m-actions-col"><button class="m-icon-btn admin-rename-btn" aria-label="Rename ' + hhEsc(u.display_name) + '" title="Rename">' + ic('pen-square') + '</button>'
      + '<button class="m-icon-btn admin-reset-btn" data-email="' + hhEsc(u.email) + '" aria-label="Send password reset to ' + hhEsc(u.display_name) + '" title="Send password reset">' + ic('key') + '</button>'
      + '</td></tr>';
  }).join('') + '</tbody></table></div><div class="m-empty sb-crud-nomatch" style="display:none"><strong>No users match.</strong></div>';
  if(typeof sbAdminFilter === 'function') sbAdminFilter();
  hqAdminHireDates(list);
  list.querySelectorAll('.admin-user-row').forEach(function(row){
    var uid = row.dataset.uid;
    var sel = row.querySelector('.admin-role-sel');
    if(sel) sel.onchange = function(){ adminUpdate(uid, { role: sel.value }); };
    // Job title: shown next to their name in Team Chat. Saved when the field is left (or Enter).
    var ttl = row.querySelector('.admin-title');
    if(ttl){
      var was = ttl.value;
      ttl.onkeydown = function(e){ if(e.key === 'Enter'){ e.preventDefault(); ttl.blur(); } if(e.key === 'Escape'){ ttl.value = was; ttl.blur(); } };
      ttl.onchange = function(){ var v = ttl.value.replace(/\s+/g, ' ').trim().slice(0, 40); if(v === was) return; was = v; adminUpdate(uid, { title: v }); };
    }
    var ren = row.querySelector('.admin-rename-btn');
    if(ren) ren.onclick = function(){
      var cur = row.querySelector('.admin-user-name').firstChild.textContent;
      var name = (prompt('Name shown in Hero HQ:', cur) || '').trim();
      if(name && name !== cur) adminUpdate(uid, { display_name: name.slice(0, 60) });
    };
    var reset = row.querySelector('.admin-reset-btn');
    if(reset) reset.onclick = async function(){
      try{ await HubDB.sendPasswordReset(reset.dataset.email); alert('Reset link sent to ' + reset.dataset.email + '.'); }
      catch(e){ alert('Couldn’t send the reset link: ' + e.message); }
    };
    var act = row.querySelector('.admin-active-btn');
    if(act) act.onclick = async function(){
      var on = act.dataset.active !== '1';
      if(!on && !await hqConfirm('Turn off this person’s access? They won’t be able to sign in to Hero HQ or the pricing calculator.', { ok: 'Turn off', danger: true })) return;
      adminUpdate(uid, { active: on });
    };
  });
}

// Crud table toolbar: search box and the Add User dialog.
function sbAdminFilter(){
  var q = ((document.getElementById('admin-user-search') || {}).value || '').trim().toLowerCase();
  var shown = 0;
  document.querySelectorAll('#admin-user-list .admin-user-row').forEach(function(r){ var ok = !q || (r.dataset.search || '').indexOf(q) >= 0; r.style.display = ok ? '' : 'none'; if(ok) shown++; });
  var none = document.querySelector('#admin-user-list .sb-crud-nomatch'); if(none) none.style.display = shown ? 'none' : '';
}
function sbAdminDialog(open){
  var d = document.getElementById('admin-add-dialog'); if(!d) return;
  d.style.display = open ? 'block' : 'none';
  // The "<name> is added" note belongs to the last person; it goes when the dialog opens again or the next person is typed in.
  var m = document.getElementById('admin-new-msg');
  if(open && m){ m.innerHTML = ''; m.textContent = ''; }
  if(!d._clearsNote){ d._clearsNote = true; d.addEventListener('input', function(e){ var mm = document.getElementById('admin-new-msg'); if(mm && mm.querySelector('.hq-login-send') && e.target && e.target.id !== 'admin-new-pass'){ mm.innerHTML = ''; } }); }
  if(open){ if(window.hhFillTruckList) try{ hhFillTruckList(); }catch(e){} var n = document.getElementById('admin-new-user'); if(n) setTimeout(function(){ n.focus(); }, 50); }
}
async function adminUpdate(uid, fields){
  try{ await HubDB.updateStaff(uid, fields); }
  catch(e){ alert('Couldn’t save: ' + e.message); }
  adminLoad();
}

// Data only, for the React Add person sheet (src/profiles): makes the login, sets name and access, and saves their
// Team Directory profile. f = { name, email, role, pass, title, phone, truck, hire }. Resolves { user, note } where note
// says the profile part failed; throws when the login itself couldn't be made.
async function adminCreatePerson(f){
  var name = String(f.name || '').trim(), email = String(f.email || '').trim().toLowerCase(), role = f.role || 'field', pass = String(f.pass || '');
  if(!name || email.indexOf('@') < 0) throw new Error('Enter their full name and email.');
  if(pass.length < 8) throw new Error('Give them a temporary password of at least 8 characters.');
  var user = await HubDB.createLogin(email, pass), note = '';
  if(user && user.id){
    await HubDB.updateStaff(user.id, { display_name: name.slice(0, 60), role: ROLE_TILES[role] ? role : 'field', active: true });
    var title = String(f.title || '').trim() || { field: 'Field Tech', sales: 'Sales', manager: 'Manager', admin: 'Manager' }[role] || 'Team Member';
    var pid = 'login-' + user.id;
    try{
      await HubDB.put('hub_profiles', pid, { id: pid, name: name.slice(0, 60), email: email, role: title, phone: String(f.phone || '').trim(), truck: String(f.truck || '').trim(),
        hireDate: String(f.hire || ''), staffId: user.id, homeVisibility: 'show', location: '', notes: '', updatedAt: Date.now() });
    }catch(e){ note = 'Their Team Directory profile couldn’t be saved: ' + e.message + '. You can add it from Team Directory.'; }
  }
  return { user: user, note: note };
}
// The welcome message an admin sends a new person (Hero HQ doesn't email anyone): { body, subject, sms, mail }.
function adminLoginMessage(name, email, pass, phone){
  var url = location.origin + '/';
  var first = String(name || '').trim().split(/\s+/)[0] || 'there';
  var body = 'Hi ' + first + ', welcome to Hero HQ, the Window Hero team app.\n\n'
    + 'Open: ' + url + '\nEmail: ' + email + '\nTemporary password: ' + pass + '\n\n'
    + 'On your phone, add it to your home screen so it works like an app. After you sign in, set your own password with \u201cForgot password?\u201d on the sign-in screen.';
  var subject = 'Your Hero HQ login';
  var digits = String(phone || '').replace(/[^\d+]/g, '');
  return { body: body, subject: subject,
    sms: 'sms:' + digits + (/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? '&' : '?') + 'body=' + encodeURIComponent(body),
    mail: 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body) };
}
window.adminCreatePerson = adminCreatePerson;
window.adminLoginMessage = adminLoginMessage;

async function adminAddUser(){
  var nameEl = document.getElementById('admin-new-user');
  var emailEl = document.getElementById('admin-new-email');
  var roleEl = document.getElementById('admin-new-role');
  var passEl = document.getElementById('admin-new-pass');
  var msg = document.getElementById('admin-new-msg');
  var name = (nameEl.value || '').trim();
  var email = (emailEl.value || '').trim().toLowerCase();
  var role = roleEl ? roleEl.value : 'field';
  var pass = passEl.value || '';
  var say = function(t, ok){ if(msg){ msg.textContent = t; msg.style.color = ok ? 'var(--green, #2e9e64)' : 'var(--red)'; } else alert(t); };
  if(!name || email.indexOf('@') < 0){ say('Enter their full name and email.'); return; }
  if(pass.length < 8){ say('Give them a temporary password of at least 8 characters.'); return; }
  say('Creating…', true);
  try{
    var user = await HubDB.createLogin(email, pass);
    var profileNote = '';
    if(user && user.id){
      await HubDB.updateStaff(user.id, { display_name: name.slice(0, 60), role: ROLE_TILES[role] ? role : 'field', active: true });
      // Their Team Directory profile, linked to the login (same id the directory uses for logins: login-<user id>).
      var val = function(id){ var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
      var title = val('admin-new-title') || { field: 'Field Tech', sales: 'Sales', manager: 'Manager', admin: 'Manager' }[role] || 'Team Member';
      var pid = 'login-' + user.id;
      try{
        await HubDB.put('hub_profiles', pid, { id: pid, name: name.slice(0, 60), email: email, role: title, phone: val('admin-new-phone'), truck: val('admin-new-truck'),
          hireDate: val('admin-new-hire'), staffId: user.id, homeVisibility: 'show', location: '', notes: '', updatedAt: Date.now() });
        if(typeof window.empProfileLoad === 'function') try{ window.empProfileLoad(); }catch(e){}
      }catch(e){ profileNote = ' (Their Team Directory profile couldn’t be saved: ' + e.message + '. You can add it from Team Directory.)'; }
    }
    var lastPhone = (document.getElementById('admin-new-phone') || {}).value || '';
    nameEl.value = ''; emailEl.value = ''; passEl.value = '';
    ['admin-new-title', 'admin-new-phone', 'admin-new-truck', 'admin-new-hire'].forEach(function(id){ var el = document.getElementById(id); if(el) el.value = ''; });
    say('', true);
    adminShowLoginDetails(msg, name, email, pass, lastPhone, profileNote);
  }catch(e){
    say('Couldn’t add them: ' + e.message);
  }
  adminLoad();
}

// After Add User: Hero HQ doesn't email anyone, so the admin sends the sign-in details from their own email or phone.
// The temporary password is only on this screen; it isn't stored anywhere.
function adminShowLoginDetails(host, name, email, pass, phone, note){
  if(!host) return;
  var url = location.origin + '/';
  var first = String(name || '').trim().split(/\s+/)[0] || 'there';
  var body = 'Hi ' + first + ', welcome to Hero HQ, the Window Hero team app.\n\n'
    + 'Open: ' + url + '\nEmail: ' + email + '\nTemporary password: ' + pass + '\n\n'
    + 'On your phone, add it to your home screen so it works like an app. After you sign in, set your own password with \u201cForgot password?\u201d on the sign-in screen.';
  var subject = 'Your Hero HQ login';
  var digits = String(phone || '').replace(/[^\d+]/g, '');
  var sms = 'sms:' + digits + (/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? '&' : '?') + 'body=' + encodeURIComponent(body);
  var mail = 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  host.style.color = '';
  host.innerHTML = '<div class="hq-login-send"><strong>' + hhEsc(name) + ' is added.</strong>'
    + '<span>Hero HQ doesn\u2019t email new people, so send them their sign-in details now. The temporary password isn\u2019t saved anywhere after you leave this screen.</span>'
    + '<div class="hq-login-send-acts"><a class="btn-primary" href="' + hhEsc(mail) + '">Email it</a>'
    + '<a class="btn-secondary" href="' + hhEsc(sms) + '">Text it</a>'
    + '<button type="button" class="btn-secondary" id="hq-login-copy">Copy</button></div>'
    + (note ? '<em>' + hhEsc(note) + '</em>' : '') + '</div>';
  var cp = document.getElementById('hq-login-copy');
  if(cp) cp.onclick = function(){ (navigator.clipboard ? navigator.clipboard.writeText(body) : Promise.reject()).then(function(){ cp.textContent = 'Copied'; }, function(){ prompt('Copy their sign-in details:', body); }); };
}

// Patch goTo for admin and auth
const _origGoToAuth = window.goTo || goTo;
window.goTo = function(id){
  _origGoToAuth(id);
  if(id==='admin'){ adminLoad(); if(typeof adminDashboardLoad==='function') setTimeout(adminDashboardLoad,300); }
  if(id==='truckinspect' && typeof truckInit==='function'){ truckInit(); }
  if(id==='home' && typeof employeeDashboardLoad==='function'){ setTimeout(employeeDashboardLoad,250); }
  if(id==='announcements' && typeof annLoad==='function'){ annLoad(); }
  if(id==='leaderboard' && typeof lbRender==='function'){ lbRender(); }
  if(id==='points' && window.hqPointsGuide){ window.hqPointsGuide.render(); }
  if(id==='home') authBuildHomeGrid();
  if(typeof hubApplyRoleTabs==='function') hubApplyRoleTabs();
};

// Init: a password reset link signs the person in for one purpose, setting a new password.
// When Supabase ends the session on its own (SIGNED_OUT, for example an expired session), the ServiceMinder jobs kept
// on this phone go, as on the sign-out paths.
HubDB.client.auth.onAuthStateChange(function(event){
  if(event === 'SIGNED_OUT') hhSmClearCache();
  if(event === 'PASSWORD_RECOVERY'){
    hhShowLoginScreen();
    showForceChange();
  }
});

(async function(){
  var recovering = /type=recovery/.test(location.hash || '');
  if(recovering) return; // onAuthStateChange shows the set-password panel
  var ok = await authCheckSession();
  if(!ok) hhShowLoginScreen();
})();


// Hire dates on Admin Panel → Users. Saved on the person's Team Directory profile (one is made if they don't have one
// yet). Time off uses it for the handbook's 90-day PTO rule, so the note under each date says when PTO starts.
function hqHireNote(k){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(k || '')) return 'Not set: no 90-day PTO check';
  var d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + 90);
  var t = new Date(); t.setHours(0, 0, 0, 0);
  return d <= t ? 'PTO eligible' : 'PTO from ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
async function hqAdminHireDates(list){
  var profiles = [];
  try{ profiles = await HubDB.list('hub_profiles'); }catch(e){}
  var mine = function(uid){ return profiles.filter(function(p){ return p && (p.staffId === uid || p.userId === uid || p.id === 'login-' + uid); }); };
  list.querySelectorAll('.admin-hire').forEach(function(inp){
    var uid = inp.dataset.uid, have = mine(uid), withDate = have.filter(function(p){ return /^\d{4}-\d{2}-\d{2}$/.test(p.hireDate || ''); })[0];
    var note = inp.parentNode.querySelector('.admin-hire-note');
    inp.value = withDate ? withDate.hireDate : '';
    note.textContent = hqHireNote(inp.value);
    inp.onchange = async function(){
      var v = inp.value, target = withDate || have[0];
      inp.disabled = true;
      try{
        if(target) await HubDB.patch('hub_profiles', target.id, { hireDate: v });
        else await HubDB.put('hub_profiles', 'login-' + uid, { name: inp.dataset.name, staffId: uid, hireDate: v, role: '', truck: '', skills: [], notes: '', homeVisibility: 'show' });
        note.textContent = hqHireNote(v);
        if(typeof pwShowToast === 'function') pwShowToast('✓ Hire date saved for ' + inp.dataset.name, 'green');
        if(typeof window.empProfileLoad === 'function') try{ window.empProfileLoad(); }catch(e){}
        profiles = await HubDB.list('hub_profiles'); have = mine(uid); withDate = have.filter(function(p){ return p.hireDate; })[0];
      }catch(e){ hhNotice('Couldn’t save the hire date: ' + (e && e.message || '')); }
      inp.disabled = false;
    };
  });
}

// Set Your Password (reset link): strength bar and rules under the new password, below its SHOW toggle.
// Desktop sidebar: one soft highlight that slides to the current page (css/desk.css .hq-nav-ind) instead of each
// button lighting up on its own. layout.js builds the menu and marks the current button .active; this only follows it.
document.addEventListener('DOMContentLoaded', function(){
  var p = document.getElementById('force-change-pass');
  if(p && window.hqPwMeter){
    window.hqPwMeter(p);
    var box = p.nextElementSibling, wrap = p.parentNode;
    if(box && box.classList.contains('hq-pw') && wrap && wrap.parentNode) wrap.insertAdjacentElement('afterend', box);
  }

  var nav = null, ind = null, raf = 0, mo = null, ro = null;
  function place(){
    raf = 0;
    if(!nav || !nav.isConnected) return;
    var b = nav.querySelector('.m-nav-item > button[data-go].active');
    if(!b || b.offsetParent === null){ if(ind.classList.contains('is-on')) ind.classList.remove('is-on'); return; }
    var nr = nav.getBoundingClientRect(), br = b.getBoundingClientRect();
    ind.style.width = br.width + 'px'; ind.style.height = br.height + 'px';
    ind.style.transform = 'translate(' + (br.left - nr.left + nav.scrollLeft) + 'px,' + (br.top - nr.top + nav.scrollTop) + 'px)';
    if(!ind.classList.contains('is-on')) ind.classList.add('is-on');
    if(!ind.classList.contains('is-ready')) requestAnimationFrame(function(){ requestAnimationFrame(function(){ if(ind) ind.classList.add('is-ready'); }); });
  }
  function queue(){ if(!raf) raf = requestAnimationFrame(place); }
  function hook(){
    var n = document.querySelector('#hh-desktop-sidebar .hh-desktop-nav');
    if(!n || n === nav) return;
    nav = n;
    ind = document.createElement('span'); ind.className = 'hq-nav-ind'; ind.setAttribute('aria-hidden', 'true');
    nav.insertBefore(ind, nav.firstChild); nav.classList.add('has-ind');
    if(mo) mo.disconnect();
    mo = new MutationObserver(function(list){ if(list.some(function(r){ return r.target !== ind; })) queue(); });
    mo.observe(nav, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    if(ro) ro.disconnect();
    if(window.ResizeObserver){ ro = new ResizeObserver(queue); ro.observe(nav); }
    queue();
  }
  hook();
  new MutationObserver(hook).observe(document.body, { childList: true });
  window.addEventListener('resize', queue);
});
