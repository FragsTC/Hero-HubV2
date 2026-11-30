
// ── HERO HUB 5.0 AUTH CORE ──
function hh50ReadJSON(key){
  try { return JSON.parse(localStorage.getItem(key) || sessionStorage.getItem(key) || 'null'); }
  catch(e) { return null; }
}


// Hero Hub 5.7.6: normalize auth state so Safari and iOS Home Screen PWA resolve the same user/role.
function hh576NormalizeUser(user){
  if(!user) return null;
  var clean = Object.assign({}, user);
  clean.username = clean.username || clean.name || clean.displayName || clean.user || '';
  var uname = String(clean.username || '').trim();
  var lower = uname.toLowerCase();
  if(lower === 'tim' || lower === 'timothy' || lower === 'tim cook'){
    clean.username = 'Tim';
    clean.role = 'admin';
    clean.tiles = ROLE_TILES && ROLE_TILES.admin ? ROLE_TILES.admin.slice() : clean.tiles || [];
  } else {
    clean.role = clean.role || 'field';
    clean.tiles = clean.tiles || (ROLE_TILES && ROLE_TILES[clean.role] ? ROLE_TILES[clean.role].slice() : []);
  }
  return clean;
}
function hh576RecoverStoredUser(){
  var u = null;
  try { u = hh50ReadJSON('heroHubUser') || hh50ReadJSON('wh-auth') || hh50ReadJSON('authUser') || hh50ReadJSON('currentUser'); } catch(e) {}
  try {
    if(!u){
      var name = localStorage.getItem('username') || localStorage.getItem('wh-chat-user') || sessionStorage.getItem('username') || sessionStorage.getItem('wh-chat-user') || '';
      if(name) u = { username: name, role: String(name).toLowerCase()==='tim' ? 'admin' : 'field' };
    }
  } catch(e) {}
  return hh576NormalizeUser(u);
}

function hh50PersistUser(user){
  if(!user) return null;
  var clean = (typeof hh576NormalizeUser==='function' ? hh576NormalizeUser(user) : Object.assign({}, user));
  clean.username = clean.username || clean.name || clean.displayName || clean.user || '';
  clean.role = clean.role || 'field';
  window.currentUser = clean;
  window.authUser = clean;
  try { authUser = clean; } catch(e) {}
  try { localStorage.setItem('heroHubUser', JSON.stringify(clean)); } catch(e) {}
  try { sessionStorage.setItem('heroHubUser', JSON.stringify(clean)); } catch(e) {}
  try { localStorage.setItem('wh-auth', JSON.stringify({ username: clean.username, email: clean.email || '', uid: clean.uid || '', role: clean.role, provider: clean.authProvider || clean.provider || 'legacy', ts: Date.now() })); } catch(e) {}
  try { sessionStorage.setItem('wh-auth', JSON.stringify({ username: clean.username, email: clean.email || '', uid: clean.uid || '', role: clean.role, provider: clean.authProvider || clean.provider || 'legacy', ts: Date.now() })); } catch(e) {}
  try { localStorage.setItem('username', clean.username); localStorage.setItem('wh-chat-user', clean.username); } catch(e) {}
  try { sessionStorage.setItem('username', clean.username); sessionStorage.setItem('wh-chat-user', clean.username); } catch(e) {}
  try { if(typeof hh5715RenderAccountStatus === 'function') setTimeout(hh5715RenderAccountStatus, 0); } catch(e) {}
  return clean;
}

function hh50GetUser(){
  var u = window.currentUser || window.authUser || (typeof authUser !== 'undefined' ? authUser : null) ||
    hh50ReadJSON('heroHubUser') || hh50ReadJSON('wh-auth') || hh50ReadJSON('authUser') || hh50ReadJSON('currentUser');
  if(u && (u.username || u.name)) return hh50PersistUser(u);
  var recovered = (typeof hh576RecoverStoredUser==='function') ? hh576RecoverStoredUser() : null;
  if(recovered && (recovered.username || recovered.name)) return hh50PersistUser(recovered);
  return null;
}


function hh50ClearUser(){
  try { localStorage.removeItem('wh-auth'); } catch(e) {}
  try { localStorage.removeItem('heroHubUser'); } catch(e) {}
  try { localStorage.removeItem('authUser'); } catch(e) {}
  try { localStorage.removeItem('currentUser'); } catch(e) {}
  try { localStorage.removeItem('username'); } catch(e) {}
  window.currentUser = null;
  window.authUser = null;
  try { authUser = null; } catch(e) {}
}

// Extracted from original index.html inline script block.

// ══════════════════════════════════════════
// AUTH SYSTEM
// ══════════════════════════════════════════
const AUTH_FB = (window.WH_CONFIG && window.WH_CONFIG.realtimeDatabaseUrl) || 'https://window-hero-chat-default-rtdb.firebaseio.com';
const AUTH_KEY = (window.WH_CONFIG && window.WH_CONFIG.realtimeDatabaseApiKey) || ''; 
const TIM_PHONE = (window.WH_CONFIG && window.WH_CONFIG.manager && window.WH_CONFIG.manager.phone) || '+19195551234';

const ROLE_TILES = {
  admin:  ['dashboard','teamchat','timeoff','assets','truckinspect','profiles','leaderboard','heroclub','pricing','commercial','admin','announcements','pwlog','touchup'],
  manager:['dashboard','teamchat','timeoff','assets','truckinspect','profiles','leaderboard','heroclub','pricing','commercial','announcements','pwlog','touchup'],
  field:  ['dashboard','teamchat','timeoff','assets','truckinspect','profiles','leaderboard','heroclub','announcements','pwlog'],
  sales:  ['dashboard','teamchat','timeoff','profiles','leaderboard','heroclub','pricing','commercial','announcements'],
  custom: []
};

const ALL_TILES = [
  {id:'dashboard', label:'Dashboard'},
  {id:'teamchat',  label:'Team Chat'},
  {id:'timeoff',   label:'PTO'},
  {id:'assets',    label:'Assets'},
  {id:'truckinspect', label:'Truck Inspection'},
  {id:'profiles',  label:'Employee Profiles'},
  {id:'leaderboard', label:'Leaderboard'},
  {id:'heroclub',  label:'Hero Club'},
  {id:'pricing',   label:'Pricing Calculator'},
  {id:'commercial',label:'Commercial Quote Builder'},
  {id:'admin',     label:'Admin Panel'},
  {id:'announcements', label:'Announcements'},
  {id:'pwlog',     label:'PW Hours Log'},
  {id:'touchup',   label:'Touch-Up Calculator'}
];

var authUser = window.authUser || null; window.authUser = authUser;


// Hero Hub 5.7.14 Hybrid Auth Pilot helpers.
// This release supports Firebase email/password login first, with a legacy
// username/password fallback during migration so existing users are not locked out.
var HH_FIREBASE_AUTH_READY = false;
var HH_AUTH_APP = null;
function hh5713AuthConfig(){
  var cfg = (window.WH_CONFIG && window.WH_CONFIG.assetFirebase) || {};
  if(!cfg || !cfg.apiKey || !cfg.authDomain || !cfg.projectId) return null;
  // Firebase web API keys are public identifiers, but they must be the correct
  // key for the Firebase project where Authentication is enabled. If Firebase
  // returns auth/invalid-api-key, update WH_CONFIG.assetFirebase.apiKey from
  // Firebase Console > Project settings > Your apps > Web app config.
  return cfg;
}
function hh5713Auth(){
  try{
    if(!window.firebase || !firebase.initializeApp || !firebase.auth) return null;
    var cfg = hh5713AuthConfig();
    if(!cfg) return null;
    if(!HH_AUTH_APP){
      try{ HH_AUTH_APP = firebase.app('heroHubAuth'); }
      catch(e){ HH_AUTH_APP = firebase.initializeApp(cfg,'heroHubAuth'); }
    }
    return firebase.auth(HH_AUTH_APP);
  }catch(e){ return null; }
}
async function hh5713FindUserByUid(uid){
  if(!uid) return null;
  // v96: support both the migration-safe structure users/{firebaseUid}
  // and legacy records such as users/tim with a uid/firebaseUid/authUid field.
  var direct = await authGet('users/'+uid);
  if(direct){
    direct._key = uid;
    if(!direct.uid) direct.uid = uid;
    return direct;
  }
  var users = await authGet('users');
  if(!users) return null;
  var keys = Object.keys(users);
  for(var i=0;i<keys.length;i++){
    var rec = users[keys[i]] || {};
    if(String(rec.uid||rec.firebaseUid||rec.authUid||'') === String(uid)){
      rec._key = keys[i];
      rec.uid = rec.uid || rec.firebaseUid || rec.authUid || uid;
      return rec;
    }
  }
  return null;
}

function hh96ProtectedUserFields(existing){
  existing = existing || {};
  var keep = {};
  ['uid','firebaseUid','authUid','email','role','username','name','created','createdAt','authProvider','active','employeeId','profileId'].forEach(function(k){
    if(existing[k] !== undefined && existing[k] !== null && existing[k] !== '') keep[k] = existing[k];
  });
  return keep;
}
async function hh96SafePutUser(key,next){
  var existing = await authGet('users/'+key);
  var merged = Object.assign({}, hh96ProtectedUserFields(existing), next || {});
  if(existing && existing.uid && !merged.uid) merged.uid = existing.uid;
  if(existing && existing.email && !merged.email) merged.email = existing.email;
  if(!merged.created && !merged.createdAt){ merged.created = Date.now(); merged.createdAt = merged.created; }
  await authPut('users/'+key, merged);
  return merged;
}
function hh96AuthLinkLabel(u,key){
  var uid = String((u&& (u.uid||u.firebaseUid||u.authUid)) || '');
  if(uid) return '<span class="hh-auth-link-badge ok">AUTH LINKED</span>';
  return '<span class="hh-auth-link-badge warn" title="Firebase Auth UID is missing from this Realtime Database user record">UID MISSING</span>';
}
function hh5713EmailLike(value){
  return /@/.test(String(value||''));
}
async function hh5713FindLegacyUser(loginValue){
  var value = String(loginValue||'').trim();
  var lower = value.toLowerCase();
  var candidates = [];
  function add(v){ v=String(v||'').trim(); if(v && candidates.indexOf(v)<0) candidates.push(v); }
  add(lower);
  if(hh5713EmailLike(value)){
    var local = lower.split('@')[0] || '';
    add(local);
    add(local.replace(/[^a-z0-9]/g,''));
    if(local.indexOf('.')>0) add(local.split('.')[0]);
  }
  for(var i=0;i<candidates.length;i++){
    var key=candidates[i];
    var rec=await authGet('users/'+key);
    if(!rec) rec=await authGet('users/'+key.charAt(0).toUpperCase()+key.slice(1));
    if(!rec) rec=await authGet('users/'+key.toUpperCase());
    if(rec){rec._key=key;return rec;}
  }
  var all=await authGet('users');
  if(all){
    var keys=Object.keys(all);
    for(var j=0;j<keys.length;j++){
      var u=all[keys[j]]||{};
      var email=String(u.email||'').toLowerCase();
      var uname=String(u.username||keys[j]||'').toLowerCase();
      if(email===lower || uname===lower || (hh5713EmailLike(value) && uname===(lower.split('@')[0]||'').split('.')[0])){
        u._key=keys[j];return u;
      }
    }
  }
  return null;
}
async function hh5713LoadFirebaseSession(){
  var a = hh5713Auth();
  if(!a) return false;
  var fbUser = a.currentUser;
  if(!fbUser) return false;
  var userData = await hh5713FindUserByUid(fbUser.uid);
  if(!userData) return false;
  var role = userData.role || 'field';
  var freshTiles = ROLE_TILES[role] || userData.tiles || [];
  var merged = Array.from(new Set([...(userData.tiles||[]), ...freshTiles]));
  authUser = hh576NormalizeUser({
    username: userData.username || fbUser.displayName || fbUser.email,
    email: fbUser.email || userData.email || '',
    uid: fbUser.uid,
    role: role,
    tiles: merged,
    authProvider: 'firebase'
  });
  authPersistUser();
  try{ localStorage.setItem('wh-auth', JSON.stringify({username:authUser.username, email:authUser.email, uid:authUser.uid, role:authUser.role, provider:'firebase', ts:Date.now()})); }catch(e){}
  try{ localStorage.setItem('wh-chat-user',authUser.username); }catch(e){}
  try{ if(userData._key) authPut('users/'+userData._key+'/lastLogin',Date.now()); }catch(e){}
  return true;
}


// Hero Hub 5.7.15 Auth Stabilization helpers.
// Renders current auth provider/role and keeps sign-out behavior consistent
// during the Firebase + legacy hybrid migration period.
function hh5715AccountSnapshot(){
  var u = null;
  try{ u = window.authUser || window.currentUser || authUser || null; }catch(e){ u = window.authUser || window.currentUser || null; }
  if(!u){ try{ u = hh50ReadJSON('wh-auth') || hh50ReadJSON('heroHubUser') || null; }catch(e){} }
  var provider = String((u && (u.authProvider || u.provider)) || '').toLowerCase();
  if(!provider){
    try{
      var saved = hh50ReadJSON('wh-auth');
      provider = String((saved && saved.provider) || '').toLowerCase();
    }catch(e){}
  }
  if(!provider && u && u.uid) provider = 'firebase-ready';
  if(!provider) provider = 'legacy';
  return {
    username: (u && (u.username || u.name || u.displayName || u.email)) || '',
    email: (u && u.email) || '',
    uid: (u && u.uid) || '',
    role: (u && u.role) || '',
    provider: provider
  };
}
function hh5715ProviderLabel(provider){
  provider = String(provider||'').toLowerCase();
  if(provider === 'firebase') return 'Secure';
  if(provider === 'firebase-ready') return 'Ready';
  return 'Backup';
}
function hh5715RenderAccountStatus(){
  try{
    var snap = hh5715AccountSnapshot();
    var nameEl = document.getElementById('hh-account-name');
    var metaEl = document.getElementById('hh-account-meta');
    var pillEl = document.getElementById('hh-account-provider');
    if(!nameEl && !metaEl && !pillEl) return;
    var name = snap.username || 'Signed in user';
    var role = snap.role ? String(snap.role).charAt(0).toUpperCase()+String(snap.role).slice(1) : 'Role pending';
    var pieces = [];
    if(snap.email) pieces.push(snap.email);
    pieces.push(role);
    if(nameEl) nameEl.textContent = name;
    if(metaEl) metaEl.textContent = pieces.join(' • ');
    if(pillEl){
      pillEl.textContent = hh5715ProviderLabel(snap.provider);
      pillEl.className = 'hh-auth-pill ' + (snap.provider === 'firebase' ? 'ok' : (snap.uid ? 'ready' : 'legacy'));
    }
  }catch(e){}
}
try{ window.hh5715RenderAccountStatus = hh5715RenderAccountStatus; }catch(e){}


// Hero Hub 5.7.22 Final Auth UI Cleanup.
// Migration diagnostics are retired for the single-admin secure baseline.
function hh5716GetUsersForMigration(){ return Promise.resolve({}); }
function hh5716CurrentFirebaseUid(){ return ''; }
function hh5716CopyText(){ return Promise.resolve(); }
function hh5716CopyCurrentUid(){ return; }
function hh5716ShowMigrationChecklist(){ return; }
function hh5716RenderMigrationTools(){
  try{
    var card=document.getElementById('hh-migration-tools-card');
    if(card) card.remove();
  }catch(e){}
}
function hh5716Escape(v){ return String(v==null?'':v); }
try{
  window.hh5716RenderMigrationTools=hh5716RenderMigrationTools;
  window.hh5716CopyCurrentUid=hh5716CopyCurrentUid;
  window.hh5716ShowMigrationChecklist=hh5716ShowMigrationChecklist;
}catch(e){}


function authPersistUser(){
  return hh50PersistUser(typeof authUser !== 'undefined' ? authUser : window.authUser);
}

function authUrl(path){ return AUTH_FB+'/'+path+'.json'; }
async function authGet(path){
  try{const r=await fetch(authUrl(path));if(!r.ok)return null;return await r.json();}catch{return null;}
}
async function authPut(path,data){
  try{await fetch(authUrl(path),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});}catch{}
}
async function authDel(path){
  try{await fetch(authUrl(path),{method:'DELETE'});}catch{}
}

async function hashPass(pass){
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pass+'wh-salt-2026'));
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}

function showLogin(){
  document.getElementById('login-form-wrap').style.display='';
  document.getElementById('login-forgot').style.display='none';
  document.getElementById('login-setup').style.display='none';
  document.getElementById('login-force-change').style.display='none';
}
function showForgot(){
  document.getElementById('login-form-wrap').style.display='none';
  document.getElementById('login-forgot').style.display='';
  document.getElementById('login-setup').style.display='none';
  document.getElementById('login-force-change').style.display='none';
  const s=document.getElementById('forgot-sms');if(s)s.href='sms:'+TIM_PHONE;
}
function showSetup(){
  document.getElementById('login-form-wrap').style.display='none';
  document.getElementById('login-forgot').style.display='none';
  document.getElementById('login-setup').style.display='';
  document.getElementById('login-force-change').style.display='none';
}
function showForceChange(){
  document.getElementById('login-form-wrap').style.display='none';
  document.getElementById('login-forgot').style.display='none';
  document.getElementById('login-setup').style.display='none';
  document.getElementById('login-force-change').style.display='';
}
function toggleLoginPass(){const el=document.getElementById('login-pass');el.type=el.type==='password'?'text':'password';}
function toggleSetupPass(){const el=document.getElementById('setup-pass');el.type=el.type==='password'?'text':'password';}

// ── FORCED PASSWORD CHANGE ──
var _forceChangeUserKey = null;

async function authForceChangePassword(){
  var pass1 = (document.getElementById('force-change-pass').value || '');
  var pass2 = (document.getElementById('force-change-confirm').value || '');
  var errEl = document.getElementById('force-change-error');
  var btn = document.getElementById('force-change-btn');
  errEl.textContent = '';

  if(!pass1 || !pass2){ errEl.textContent = 'Please fill in both fields.'; return; }
  if(pass1.length < 6){ errEl.textContent = 'Password must be at least 6 characters.'; return; }
  if(pass1 !== pass2){ errEl.textContent = 'Passwords do not match.'; return; }

  btn.textContent = 'Saving…'; btn.disabled = true;
  try {
    var newHash = await hashPass(pass1);
    var key = _forceChangeUserKey;
    if(!key){
      errEl.textContent = 'Session error. Please sign in again.';
      btn.textContent = 'Set Password & Continue'; btn.disabled = false;
      return;
    }
    await authPut('users/' + key + '/passwordHash', newHash);
    await authPut('users/' + key + '/mustChangePassword', false);
    await authPut('users/' + key + '/passwordChangedAt', Date.now());
    _forceChangeUserKey = null;
    document.getElementById('force-change-pass').value = '';
    document.getElementById('force-change-confirm').value = '';
    authEnterHub();
  } catch(e) {
    errEl.textContent = 'Failed to save. Try again.';
  }
  btn.textContent = 'Set Password & Continue'; btn.disabled = false;
}

// Check if user needs forced password change and redirect if so
function authCheckForceChange(userData, userKey){
  if(userData && userData.mustChangePassword === true){
    _forceChangeUserKey = userKey;
    showForceChange();
    return true;
  }
  return false;
}

async function authLogin(){
  const loginValue=(document.getElementById('login-user').value||'').trim();
  const username=loginValue.toLowerCase();
  const pass=document.getElementById('login-pass').value;
  const errEl=document.getElementById('login-error');
  const btn=document.getElementById('login-btn');
  if(!loginValue||!pass){errEl.textContent='Please enter email/username and password.';return;}
  btn.textContent='Signing in…';btn.disabled=true;errEl.textContent='';
  try{
    // Firebase Auth path: use email/password and then map auth.uid to Realtime Database users/<key>/uid.
    // If Firebase Auth is not configured correctly yet, continue into the legacy path
    // instead of locking out the operator during migration.
    if(hh5713EmailLike(loginValue)){
      var auth = hh5713Auth();
      if(auth){
        try{
          var cred = await auth.signInWithEmailAndPassword(loginValue, pass);
          var loaded = await hh5713LoadFirebaseSession();
          if(!loaded){
            try{ await auth.signOut(); }catch(e){}
            errEl.textContent='Firebase login worked, but no matching Hero Hub user UID was found. Add this Auth UID to Realtime Database users.';
            btn.textContent='Sign In';btn.disabled=false;return;
          }
          // Check if admin set a temp password requiring change on first login
          var _fbUserData = await hh5713FindUserByUid(cred.user.uid);
          if(_fbUserData && _fbUserData.mustChangePassword === true){
            _forceChangeUserKey = _fbUserData._key || cred.user.uid;
            showForceChange();
            btn.textContent='Sign In';btn.disabled=false;return;
          }
          authEnterHub();
          btn.textContent='Sign In';btn.disabled=false;return;
        }catch(fbErr){
          console.warn('Hero Hub Firebase Auth attempt failed. Email logins will not fall back to legacy password checks.', fbErr);
          try{ localStorage.setItem('wh-last-firebase-auth-error', JSON.stringify({code:fbErr&&fbErr.code?fbErr.code:'unknown', message:fbErr&&fbErr.message?fbErr.message:String(fbErr||''), ts:Date.now()})); }catch(e){}
          var fbCode = fbErr && fbErr.code ? String(fbErr.code) : 'auth/error';
          if(fbCode === 'auth/invalid-api-key'){
            errEl.textContent='Firebase Auth config needs the correct web API key. Legacy username login still works.';
          }else if(fbCode === 'auth/wrong-password' || fbCode === 'auth/invalid-credential'){
            errEl.textContent='Firebase password was rejected. Reset this Firebase Auth user password, then try again. Legacy username login still works with Tim.';
          }else if(fbCode === 'auth/user-not-found'){
            errEl.textContent='No Firebase Auth user exists for this email yet. Legacy username login still works with Tim.';
          }else{
            errEl.textContent='Firebase sign-in failed: '+fbCode.replace('auth/','').replace(/-/g,' ')+'. Legacy username login still works with Tim.';
          }
          btn.textContent='Sign In';btn.disabled=false;return;
        }
      }else{
        errEl.textContent='Firebase Auth is not initialized. Legacy username login still works with Tim.';
        btn.textContent='Sign In';btn.disabled=false;return;
      }
    }

    // Legacy username/password fallback for users not migrated to Firebase Auth yet.
    let userData=await hh5713FindLegacyUser(loginValue);
    if(!userData){errEl.textContent='Username not found. Contact an admin for access.';btn.textContent='Sign In';btn.disabled=false;return;}
    const hash=await hashPass(pass);
    if(hash!==userData.passwordHash){errEl.textContent='Incorrect password.';btn.textContent='Sign In';btn.disabled=false;return;}
    authUser=hh576NormalizeUser({username:userData.username||username,role:userData.role||'field',tiles:userData.tiles||ROLE_TILES[userData.role||'field'],uid:userData.uid||'',authProvider:'legacy'}); authPersistUser();
    try{localStorage.setItem('wh-auth',JSON.stringify({username:authUser.username,role:authUser.role,uid:authUser.uid||'',provider:'legacy',ts:Date.now()}));}catch{}
    try{localStorage.setItem('wh-chat-user',authUser.username);}catch{}
    authPut('users/'+(userData._key||username)+'/lastLogin',Date.now());
    // Check if admin set a temp password requiring change on first login
    if(authCheckForceChange(userData, userData._key||username)){
      btn.textContent='Sign In';btn.disabled=false;return;
    }
    authEnterHub();
  }catch(e){
    var msg = (e && e.code) ? e.code.replace('auth/','').replace(/-/g,' ') : 'Connection error';
    errEl.textContent='Sign-in failed: '+msg+'.';
  }
  btn.textContent='Sign In';btn.disabled=false;
}

async function authSetup(){
  const code=(document.getElementById('setup-code').value||'').trim().toUpperCase();
  const username=(document.getElementById('setup-user').value||'').trim();
  const pass=document.getElementById('setup-pass').value;
  const errEl=document.getElementById('setup-error');
  if(!code||!username||!pass){errEl.textContent='Please fill in all fields.';return;}
  if(pass.length<6){errEl.textContent='Password must be at least 6 characters.';return;}
  const validCode=await authGet('invite-code');
  if(!validCode||validCode!==code){errEl.textContent='Invalid invite code. Contact Tim.';return;}
  const existing=await authGet('users/'+username.toLowerCase());
  if(existing){errEl.textContent='That username is already taken.';return;}
  const hash=await hashPass(pass);
  const userKey=username.toLowerCase();
  await authPut('users/'+userKey,{username:username,role:'field',tiles:ROLE_TILES['field'],passwordHash:hash,created:Date.now(),lastLogin:Date.now()});
  try{localStorage.setItem('wh-auth',JSON.stringify({username:username,role:'field',ts:Date.now()}));}catch{}
  try{localStorage.setItem('wh-chat-user',username);}catch{}
  authUser=hh576NormalizeUser({username:username,role:'field',tiles:ROLE_TILES['field']}); authPersistUser(); authPersistUser();
  authEnterHub();
}

function authEnterHub(){
  authPersistUser();
  // Mark body as authenticated so desktop sidebar and other gated UI can render
  try{ document.body.classList.add('hub-authenticated'); document.body.classList.remove('hub-needs-login'); }catch(e){}
  setTimeout(function(){
    // Trigger desktop sidebar now that auth is confirmed
    if(typeof ensureDesktopShell==='function') ensureDesktopShell();
    // Inject theme toggle into the freshly-created sidebar
    if(typeof hhInjectThemeToggles==='function') setTimeout(hhInjectThemeToggles, 100);
    if(typeof hh50ShowHub==='function'){
      hh50ShowHub();
    }else if(typeof hh43ShowHub==='function'){
      hh43ShowHub();
    }else{
      goTo('home');
      if(typeof authBuildHomeGrid==='function') authBuildHomeGrid();
      if(typeof hubApplyRoleTabs==='function') hubApplyRoleTabs();
      if(typeof hubGreeting==='function') hubGreeting();
      if(typeof hubInitTabs==='function') hubInitTabs();
    }
    // iOS Home Screen PWAs start in an isolated standalone session.
    // Refresh the dashboard immediately after login so it does not keep the
    // pre-login "there" greeting or the non-admin hidden sections.
    if(typeof hh50GetUser==='function') hh50GetUser();
    if(typeof hubGreeting==='function') { hubGreeting(); setTimeout(hubGreeting,120); setTimeout(hubGreeting,700); }
    if(typeof hubApplyRoleTabs==='function') { hubApplyRoleTabs(); setTimeout(hubApplyRoleTabs,250); }
    if(typeof employeeDashboardLoad==='function') { setTimeout(employeeDashboardLoad,80); setTimeout(employeeDashboardLoad,350); setTimeout(employeeDashboardLoad,1200); }
    if(typeof hh541LoadOperationsWeather==='function') setTimeout(function(){hh541LoadOperationsWeather(false);},250);
    if(typeof hh5715RenderAccountStatus==='function') { hh5715RenderAccountStatus(); setTimeout(hh5715RenderAccountStatus,250); setTimeout(hh5715RenderAccountStatus,900); }
    if(typeof hh576PwaSafariParityRefresh==='function') setTimeout(function(){hh576PwaSafariParityRefresh('authEnterHub');},500);
  },30);
}

function authBuildHomeGrid(){
  if(!authUser)return;
  const tiles=authUser.tiles||[];
  document.querySelectorAll('.hub-grid .tool-card').forEach(function(card){
    const onclick=card.getAttribute('onclick')||'';
    const match=onclick.match(/goTo\('(\w+)'\)/);
    if(!match)return;
    const tileId=match[1];
    if(tileId==='admin'){
      card.style.display=authUser.role==='admin'?'':'none';
    } else if(authUser.role==='admin'){
      // Admins see everything
      card.style.display='';
    } else {
      card.style.display=tiles.indexOf(tileId)>=0?'':'none';
    }
  });
  // Belt-and-suspenders: directly force admin tile visibility
  if(authUser.role==='admin'){
    document.querySelectorAll('.hub-grid .tool-card').forEach(function(card){
      var onclick=card.getAttribute('onclick')||'';
      if(onclick.includes("'admin'"))card.style.display='';
    });
  }
}

async function authSignOut(){
  try{ var a=hh5713Auth(); if(a) await a.signOut(); }catch(e){}
  authUser=null;
  ['wh-auth','heroHubUser','authUser','currentUser','username','wh-chat-user','hh-current-user','hh-auth','wh-user','wh-last-firebase-auth-error'].forEach(function(k){
    try{localStorage.removeItem(k);}catch(e){}
    try{sessionStorage.removeItem(k);}catch(e){}
  });
  // Clear Firebase compat Auth cache keys for this app only. This does not delete
  // app data; it prevents stale Firebase sessions from surviving a hybrid sign-out.
  try{
    Object.keys(localStorage).forEach(function(k){ if(/^firebase:authUser:/i.test(k) || /^firebase:host:/i.test(k)) localStorage.removeItem(k); });
    Object.keys(sessionStorage).forEach(function(k){ if(/^firebase:authUser:/i.test(k) || /^firebase:host:/i.test(k)) sessionStorage.removeItem(k); });
  }catch(e){}
  try{hh50ClearUser();}catch(e){}
  try{ if(typeof hh5715RenderAccountStatus==='function') hh5715RenderAccountStatus(); }catch(e){}
  try{document.body.classList.remove('hub-authenticated');document.body.classList.add('hub-needs-login');}catch(e){}
  try{goTo('login');}catch(e){}
  // Ensure stubborn iOS/Safari PWA local state and service-worker-cached UI refresh after sign-out.
  setTimeout(function(){ try{ window.location.replace(window.location.pathname + '?signedout=' + Date.now()); }catch(e){ window.location.reload(); } },120);
}
try{ window.authSignOut = authSignOut; window.hhAuthStatus = hh5715AccountSnapshot; }catch(e){}

async function authCheckSession(){
  try{
    // Firebase Auth session takes priority once a user has migrated.
    try{
      var a = hh5713Auth();
      if(a){
        await new Promise(function(resolve){
          var done=false;
          var unsub=a.onAuthStateChanged(function(){ if(done)return; done=true; try{unsub();}catch(e){} resolve(); });
          setTimeout(function(){ if(done)return; done=true; try{unsub();}catch(e){} resolve(); },1200);
        });
        if(await hh5713LoadFirebaseSession()){
          // Check if force password change is still pending
          var fbCurrentUser = a.currentUser;
          if(fbCurrentUser){
            var fbUserRec = await hh5713FindUserByUid(fbCurrentUser.uid);
            if(fbUserRec && fbUserRec.mustChangePassword === true){
              _forceChangeUserKey = fbUserRec._key || fbCurrentUser.uid;
              document.querySelectorAll('.screen').forEach(function(s){s.classList.remove('active');s.style.display='none';});
              var loginScr=document.getElementById('login');
              if(loginScr){loginScr.style.display='flex';loginScr.classList.add('active');}
              showForceChange();
              return true;
            }
          }
          authEnterHub();
          return true;
        }
      }
    }catch(e){}

    // Legacy local session fallback remains for non-migrated users during 5.7.14 pilot rollout.
    let saved=null;
    try{saved=JSON.parse(localStorage.getItem('wh-auth')||'null');}catch(e){saved=null;}
    if(!saved||!saved.username){
      try{saved=JSON.parse(localStorage.getItem('heroHubUser')||'null');}catch(e){}
    }
    if(!saved||!saved.username){
      const fallbackName=localStorage.getItem('username')||localStorage.getItem('wh-chat-user');
      if(fallbackName)saved={username:fallbackName,role:'',ts:Date.now()};
    }
    if(!saved||!saved.username)return false;
    if(Date.now()-saved.ts>30*24*60*60*1000)return false;
    const userData=await authGet('users/'+saved.username.toLowerCase());
    if(!userData)return false;
    const role=userData.role||'field';
    const freshTiles=ROLE_TILES[role]||userData.tiles||[];
    const merged=Array.from(new Set([...(userData.tiles||[]),...freshTiles]));
    authUser={username:userData.username||saved.username,email:userData.email||saved.email||'',role:role,uid:userData.uid||saved.uid||'',tiles:merged,authProvider:saved.provider||'legacy'}; authPersistUser();
    authPut('users/'+saved.username.toLowerCase()+'/tiles',merged);
    try{localStorage.setItem('wh-chat-user',authUser.username);}catch{}
    // Block session restore if password change is still required
    if(userData.mustChangePassword === true){
      _forceChangeUserKey = saved.username.toLowerCase();
      document.querySelectorAll('.screen').forEach(function(s){s.classList.remove('active');s.style.display='none';});
      var loginScr=document.getElementById('login');
      if(loginScr){loginScr.style.display='flex';loginScr.classList.add('active');}
      showForceChange();
      return true;
    }
    authEnterHub();
    return true;
  }catch{return false;}
}

// ── ADMIN FUNCTIONS ──

function adminNewUserSelectedModules(){
  return Array.prototype.slice.call(document.querySelectorAll('#admin-new-modules input[type="checkbox"]:checked')).map(function(el){return el.value;});
}
function adminSetNewUserModules(tiles){
  tiles = tiles || [];
  document.querySelectorAll('#admin-new-modules input[type="checkbox"]').forEach(function(el){
    el.checked = tiles.indexOf(el.value) >= 0;
  });
}
function adminApplyRolePreset(){
  var roleEl = document.getElementById('admin-new-role');
  if(!roleEl) return;
  adminSetNewUserModules((ROLE_TILES[roleEl.value] || []).slice());
}
function adminRenderNewUserModules(){
  var wrap = document.getElementById('admin-new-modules');
  if(!wrap || wrap.getAttribute('data-ready') === '1') return;
  wrap.innerHTML = ALL_TILES.map(function(t){
    return '<label class="admin-new-module-option" style="display:inline-flex;align-items:center;gap:6px;border:1px solid var(--border2);border-radius:999px;padding:7px 10px;font-size:12px;font-weight:700;color:var(--text2);cursor:pointer;user-select:none">'
      + '<input type="checkbox" value="'+t.id+'" style="accent-color:var(--blue)">'
      + '<span>'+t.label+'</span>'
      + '</label>';
  }).join('');
  wrap.setAttribute('data-ready','1');
  wrap.querySelectorAll('input[type="checkbox"]').forEach(function(el){
    el.addEventListener('change', function(){
      var roleEl = document.getElementById('admin-new-role');
      if(roleEl) roleEl.value = 'custom';
    });
  });
  adminApplyRolePreset();
}

async function adminLoad(){
  adminRenderNewUserModules();
  const code=await authGet('invite-code');
  const codeEl=document.getElementById('admin-invite-code');
  if(codeEl)codeEl.textContent=code||'Loading…';
  if(!code){const nc=adminGenCode();await authPut('invite-code',nc);if(codeEl)codeEl.textContent=nc;}
  const users=await authGet('users');
  const list=document.getElementById('admin-user-list');
  if(!list)return;
  if(!users){list.innerHTML='<div style="color:var(--text2);font-size:13px">No users yet.</div>';return;}
  list.innerHTML='';
  Object.entries(users).forEach(function([key,u]){
    const div=document.createElement('div');
    div.style.cssText='background:var(--off);border:1px solid var(--border);border-radius:10px;padding:12px 14px;margin-bottom:8px';
    const tiles=u.tiles||[];
    const lastLogin=u.lastLogin?new Date(u.lastLogin).toLocaleDateString('en-US',{month:'short',day:'numeric'}):'Never';
    const tempPwBadge=u.mustChangePassword?'<span style="display:inline-block;background:var(--amber);color:#fff;font-size:10px;font-weight:700;border-radius:100px;padding:2px 8px;margin-left:6px;vertical-align:middle">TEMP PW</span>':'';
    div.setAttribute('data-key',key);
    div.innerHTML=
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">'
      +'<div><div class="admin-user-name" style="font-weight:700;font-size:15px">'+(u.username||u.name||key)+tempPwBadge+'</div>'
      +'<div style="font-size:11px;color:var(--text2)">'+(u.email?(u.email+' · '):'')+'Last login: '+lastLogin+' '+hh96AuthLinkLabel(u,key)+'</div></div>'
      +'<div style="display:flex;gap:6px;align-items:center">'
      +'<select data-key="'+key+'" class="admin-role-sel" style="background:var(--off);border:1px solid var(--border2);border-radius:6px;padding:5px 8px;font-size:12px;color:var(--text-primary);font-family:inherit">'
      +'<option value="admin"'+(u.role==='admin'?' selected':'')+'>Admin</option>'
      +'<option value="field"'+(u.role==='field'?' selected':'')+'>Field Tech</option>'
      +'<option value="sales"'+(u.role==='sales'?' selected':'')+'>Sales</option>'
      +'<option value="manager"'+(u.role==='manager'?' selected':'')+'>Manager</option>'
      +'<option value="custom"'+(u.role==='custom'?' selected':'')+'>Custom</option>'
      +'</select>'
      +'<button data-key="'+key+'" data-name="'+u.username+'" class="admin-reset-btn" style="background:var(--amber);border:none;border-radius:6px;color:#fff;font-size:11px;font-weight:700;padding:5px 12px;min-width:58px;cursor:pointer;font-family:inherit;white-space:nowrap;text-align:center">Reset</button>'
      +'<button data-key="'+key+'" data-name="'+u.username+'" class="admin-del-btn" style="background:var(--red);border:none;border-radius:6px;color:#fff;font-size:12px;font-weight:700;padding:5px 8px;cursor:pointer;font-family:inherit">✕</button>'
      +'</div></div>'
      +'<div style="display:flex;flex-wrap:wrap;gap:5px">'
      +ALL_TILES.map(function(t){
        const on=tiles.indexOf(t.id)>=0;
        return '<span data-key="'+key+'" data-tile="'+t.id+'" class="admin-tile-btn" style="padding:3px 9px;border-radius:100px;border:1px solid '+(on?'var(--blue)':'var(--border2)')+';background:'+(on?'rgba(91,155,213,0.15)':'transparent')+';font-size:11px;font-weight:600;color:'+(on?'var(--blue)':'var(--text2)')+';cursor:pointer;user-select:none">'+t.label+'</span>';
      }).join('')
      +'</div>';
    list.appendChild(div);
  });
  // Attach events via delegation
  list.querySelectorAll('.admin-role-sel').forEach(function(el){
    el.onchange=function(){adminChangeRole(el.dataset.key,el.value);};
  });
  list.querySelectorAll('.admin-reset-btn').forEach(function(el){
    el.onclick=function(){adminResetPass(el.dataset.key,el.dataset.name);};
  });
  list.querySelectorAll('.admin-del-btn').forEach(function(el){
    el.onclick=function(){adminDeleteUser(el.dataset.key,el.dataset.name);};
  });
  list.querySelectorAll('.admin-tile-btn').forEach(function(el){
    el.onclick=function(){adminToggleTile(el.dataset.key,el.dataset.tile);};
  });
}

function adminGenCode(){
  const c='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return 'WH-'+Array.from({length:5},()=>c[Math.floor(Math.random()*c.length)]).join('');
}
async function adminRegenCode(){
  const code=adminGenCode();
  await authPut('invite-code',code);
  document.getElementById('admin-invite-code').textContent=code;
}
async function adminChangeRole(key,role){
  const tiles=ROLE_TILES[role]||[];
  await authPut('users/'+key+'/role',role);
  await authPut('users/'+key+'/tiles',tiles);
  setTimeout(adminLoad,500);
}
async function adminToggleTile(key,tileId){
  const userData=await authGet('users/'+key);
  if(!userData)return;
  let tiles=userData.tiles||[];
  if(tiles.indexOf(tileId)>=0)tiles=tiles.filter(function(t){return t!==tileId;});
  else tiles.push(tileId);
  await authPut('users/'+key+'/tiles',tiles);
  await authPut('users/'+key+'/role','custom');
  setTimeout(adminLoad,500);
}
async function adminResetPass(key,username){
  const newPass=prompt('New temporary password for '+username+' (min 6 chars):');
  if(!newPass||newPass.length<4){alert('Password too short.');return;}
  const hash=await hashPass(newPass);
  await authPut('users/'+key+'/passwordHash',hash);
  await authPut('users/'+key+'/mustChangePassword',true);
  setTimeout(adminLoad,500);
  alert('Done! Tell '+username+' their temp password is: '+newPass+'\nThey will be prompted to set a new one on next login.');
}
async function adminDeleteUser(key,username){
  if(!confirm('Delete '+username+'? Cannot be undone.'))return;
  await authDel('users/'+key);
  adminLoad();
}
function adminUserKeyFromName(name){
  var base = String(name||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  return base || ('user-'+Date.now());
}
async function adminEmailExists(email){
  var all = await authGet('users');
  if(!all) return false;
  var target = String(email||'').trim().toLowerCase();
  return Object.keys(all).some(function(k){ return String((all[k]||{}).email||'').trim().toLowerCase() === target; });
}
async function adminAddUser(){
  adminRenderNewUserModules();
  const username=(document.getElementById('admin-new-user').value||'').trim();
  const email=(document.getElementById('admin-new-email').value||'').trim().toLowerCase();
  const role=document.getElementById('admin-new-role').value;
  const pass=document.getElementById('admin-new-pass').value;
  const tiles=adminNewUserSelectedModules();
  if(!username||!email||!role||!pass){alert('Please enter full name, email, role, and temporary password.');return;}
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){alert('Please enter a valid email address.');return;}
  if(pass.length<6){alert('Temporary password must be at least 6 characters.');return;}
  if(!tiles.length){alert('Select at least one module.');return;}
  let key=adminUserKeyFromName(username);
  const existing=await authGet('users/'+key);
  if(existing){alert(username+' already exists. Use a unique full name or edit the existing user.');return;}
  if(await adminEmailExists(email)){alert('A user with this email already exists.');return;}
  const hash=await hashPass(pass);
  await hh96SafePutUser(key,{username:username,name:username,email:email,role:role,tiles:tiles,passwordHash:hash,active:true,created:Date.now(),createdAt:Date.now(),authProvider:'legacy',mustChangePassword:true});
  document.getElementById('admin-new-user').value='';
  document.getElementById('admin-new-email').value='';
  document.getElementById('admin-new-pass').value='';
  document.getElementById('admin-new-role').value='field';
  adminSetNewUserModules(ROLE_TILES.field||[]);
  adminLoad();
  alert(username+' added! Login email: '+email+' Temp password: '+pass);
}

// ── BIOMETRIC AUTH (WebAuthn / Face ID / Touch ID) ──
const BIOMETRIC_RP = { name: 'Hero Hub', id: location.hostname };

function biometricSupported(){
  return !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
}

function biometricGetLabel(){
  var ua = navigator.userAgent;
  if(/iPhone|iPad/.test(ua)) return { label: 'Sign in with Face ID', icon: '🔒' };
  if(/Android/.test(ua)) return { label: 'Sign in with Fingerprint', icon: '👆' };
  return { label: 'Sign in with Biometrics', icon: '🔒' };
}

function bufferToBase64(buf){
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}
function base64ToBuffer(b64){
  var bin = atob(b64); var buf = new Uint8Array(bin.length);
  for(var i=0;i<bin.length;i++) buf[i]=bin.charCodeAt(i);
  return buf.buffer;
}

// Check if current device has a credential saved
async function biometricHasCredential(){
  try{
    var saved = localStorage.getItem('wh-biometric-user');
    if(!saved) return null;
    var data = JSON.parse(saved);
    // Check Firebase has credential for this user+device
    var r = await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/biometric-credentials/'+encodeURIComponent(data.username)+'/'+data.deviceId+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU');
    var val = await r.json();
    if(val && val.credentialId) return data;
    return null;
  } catch(e){ return null; }
}

// Register biometric credential after password login
async function biometricRegister(username){
  if(!biometricSupported()) return false;
  try{
    var userId = new TextEncoder().encode(username);
    var challenge = crypto.getRandomValues(new Uint8Array(32));

    var credential = await navigator.credentials.create({ publicKey: {
      challenge: challenge,
      rp: BIOMETRIC_RP,
      user: { id: userId, name: username, displayName: username },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      timeout: 60000
    }});

    if(!credential) return false;

    var deviceId = bufferToBase64(credential.rawId).slice(0,16);
    var credentialId = bufferToBase64(credential.rawId);

    // Save to Firebase
    await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/biometric-credentials/'+encodeURIComponent(username)+'/'+deviceId+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU', {
      method: 'PUT', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ credentialId: credentialId, username: username, created: Date.now() })
    });

    // Save device mapping locally
    localStorage.setItem('wh-biometric-user', JSON.stringify({ username: username, deviceId: deviceId, credentialId: credentialId }));
    return true;
  } catch(e){ console.log('Biometric register error:', e); return false; }
}

// Authenticate with biometric
async function biometricAuthenticate(){
  try{
    var saved = localStorage.getItem('wh-biometric-user');
    if(!saved) return null;
    var data = JSON.parse(saved);

    var challenge = crypto.getRandomValues(new Uint8Array(32));
    var credentialId = base64ToBuffer(data.credentialId);

    var assertion = await navigator.credentials.get({ publicKey: {
      challenge: challenge,
      allowCredentials: [{ type: 'public-key', id: credentialId }],
      userVerification: 'required',
      timeout: 60000
    }});

    if(!assertion) return null;

    // Load user data from Firebase
    var r = await fetch('https://window-hero-chat-default-rtdb.firebaseio.com/users/'+data.username.toLowerCase()+'.json?auth=AIzaSyCzQOYyM_zOAM-w8nVDgrkYt5ZbZ-7PrZU');
    var userData = await r.json();
    if(!userData) return null;

    return hh576NormalizeUser({ username: userData.username || data.username, role: userData.role || 'field', tiles: userData.tiles || [] });
  } catch(e){ console.log('Biometric auth error:', e); return null; }
}

// Login with biometric
window.biometricLogin = async function(){
  var btn = document.getElementById('biometric-btn');
  if(btn){ btn.style.opacity='0.6'; btn.style.pointerEvents='none'; }
  try{
    var userData = await biometricAuthenticate();
    if(userData){
      authUser = hh576NormalizeUser(userData); authPersistUser(); authPersistUser();
      try{ localStorage.setItem('wh-auth', JSON.stringify({username:authUser.username,role:authUser.role,ts:Date.now()})); }catch(e){}
      try{ localStorage.setItem('wh-chat-user', authUser.username); }catch(e){}
      authEnterHub();
    } else {
      document.getElementById('login-error').textContent = 'Biometric failed. Try your password.';
    }
  } catch(e){
    document.getElementById('login-error').textContent = 'Biometric failed. Try your password.';
  }
  if(btn){ btn.style.opacity=''; btn.style.pointerEvents=''; }
};

// Offer to set up biometrics after password login
async function biometricOfferSetup(){
  if(!biometricSupported() || !authUser) return;
  // Check if already set up
  var existing = await biometricHasCredential();
  if(existing) return;
  // Show offer toast
  var toast = document.createElement('div');
  toast.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:var(--navy);color:#fff;border-radius:14px;padding:14px 18px;z-index:500;box-shadow:0 8px 24px rgba(11,28,53,0.3);width:calc(100% - 40px);max-width:360px;box-sizing:border-box';
  var lbl = biometricGetLabel();
  toast.innerHTML = '<div style="font-size:13px;font-weight:600;margin-bottom:10px;display:flex;align-items:center;gap:8px"><span style="font-size:20px">'+lbl.icon+'</span> Enable '+lbl.label.replace('Sign in with ','')+'?</div>'
    + '<div style="font-size:12px;color:rgba(255,255,255,0.6);margin-bottom:12px">Sign in faster next time without typing your password.</div>'
    + '<div style="display:flex;gap:8px">'
    + '<button id="bio-enable-btn" style="flex:1;background:#5b9bd5;border:none;border-radius:8px;color:#fff;font-size:13px;font-weight:700;padding:10px;cursor:pointer;font-family:inherit">Enable</button>'
    + '<button id="bio-dismiss-btn" style="flex:1;background:rgba(255,255,255,0.1);border:none;border-radius:8px;color:#fff;font-size:13px;font-weight:700;padding:10px;cursor:pointer;font-family:inherit">Not now</button>'
    + '</div>';
  document.body.appendChild(toast);
  var enableBtn = document.getElementById('bio-enable-btn');
  var dismissBtn = document.getElementById('bio-dismiss-btn');
  if(enableBtn) enableBtn.onclick = function(){ biometricSetupYes(toast); };
  if(dismissBtn) dismissBtn.onclick = function(){ toast.remove(); };
}

window.biometricSetupYes = async function(toast){
  if(toast) toast.remove();
  if(!authUser) return;
  var ok = await biometricRegister(authUser.username);
  if(ok){
    // Show success
    var t = document.createElement('div');
    t.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#2e9e64;color:#fff;border-radius:10px;padding:12px 20px;z-index:500;font-size:13px;font-weight:600;box-shadow:0 4px 12px rgba(0,0,0,0.2)';
    var lbl = biometricGetLabel();
    t.textContent = lbl.icon + ' ' + lbl.label.replace('Sign in with ','') + ' enabled!';
    document.body.appendChild(t);
    setTimeout(function(){ t.remove(); }, 3000);
  }
};

// On login screen load - show biometric button if credential exists
async function biometricCheckOnLoad(){
  if(!biometricSupported()) return;
  var existing = await biometricHasCredential();
  var btn = document.getElementById('biometric-btn');
  if(!btn) return;
  if(existing){
    var lbl = biometricGetLabel();
    btn.style.display = 'flex';
    document.getElementById('biometric-icon').textContent = lbl.icon;
    document.getElementById('biometric-label').textContent = lbl.label;
  } else {
    btn.style.display = 'none';
  }
}

// Patch goTo for admin and auth
const _origGoToAuth=window.goTo||goTo;
window.goTo=function(id){
  _origGoToAuth(id);
  if(id==='admin'){adminLoad(); if(typeof adminDashboardLoad==='function')setTimeout(adminDashboardLoad,300);}
  if(id==='truckinspect' && typeof truckInit==='function'){truckInit();}
  if(id==='home' && typeof employeeDashboardLoad==='function'){setTimeout(employeeDashboardLoad,250);}
  if(id==='announcements' && typeof annLoad==='function'){annLoad();}
  if(id==='home')authBuildHomeGrid(); if(typeof hubApplyRoleTabs==='function')hubApplyRoleTabs();
};

// Production bootstrap intentionally avoids writing default admin credentials.
// Invite codes and admin users must be managed through Firebase by an authorized admin.
async function authBootstrap(){
  return true;
}

// Init
(async function(){
  await authBootstrap();
  const ok=await authCheckSession();
  if(!ok){
    document.querySelectorAll('.screen').forEach(function(s){s.classList.remove('active');s.style.display='none';});
    var login=document.getElementById('login');
    if(login){login.style.display='flex';login.classList.add('active');}
    document.body.classList.add('hub-needs-login'); document.body.classList.remove('hub-authenticated');
    biometricCheckOnLoad();
  }
})();
