// Hero HQ: sign in with Face ID / Touch ID (passkeys).
//
// The phone keeps a private key that only unlocks with the person's face or finger; Hero HQ keeps the matching public
// key (hub_passkeys). The hub-passkey Edge Function checks each answer and hands back a one-time sign-in code, which
// Supabase trades for a session. Nothing about the face ever leaves the phone.
//
//   Sign-in screen  - when this device has a passkey (localStorage 'hh-passkey'), the screen leads with "Sign in with
//                     Face ID", and the password form is one tap away.
//   After a password sign-in - offers "Sign in with Face ID next time?" once a month until it's on.
//   Settings        - the switch for this device and every device that can sign in, each with Remove
//                     (settingsHtml(), re-rendered on 'hq-passkey-change').
//
// The challenge is fetched before the tap, so the tap itself opens Face ID (Safari only allows that straight from a tap).
(function(){
  'use strict';
  var LS = 'hh-passkey', NO = 'hh-passkey-offer-no', MONTH = 30 * 864e5;
  function $(id){ return document.getElementById(id); }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function db(){ return window.HubDB && window.HubDB.client; }
  function read(k){ try{ return JSON.parse(localStorage.getItem(k) || 'null'); }catch(e){ return null; } }
  function write(k, v){ try{ if(v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
  function toast(msg, ok){ if(window.hhNotice) window.hhNotice(msg, ok === false ? 'error' : 'success'); }
  function changed(){ try{ document.dispatchEvent(new CustomEvent('hq-passkey-change')); }catch(e){} }

  var ua = navigator.userAgent || '';
  var isIPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var isIPhone = /iPhone|iPod/.test(ua);
  function deviceName(){
    if(isIPhone) return 'iPhone'; if(isIPad) return 'iPad'; if(/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
    if(/Macintosh/.test(ua)) return 'Mac'; if(/Windows/.test(ua)) return 'Windows PC'; if(/CrOS/.test(ua)) return 'Chromebook'; return 'This browser';
  }
  // What the person calls it on this device.
  function bio(){
    if(isIPhone || isIPad) return 'Face ID'; if(/Macintosh/.test(ua)) return 'Touch ID'; if(/Android/.test(ua)) return 'fingerprint';
    if(/Windows/.test(ua)) return 'Windows Hello'; return 'passkey';
  }
  function supported(){ return !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create); }
  var platformP = null;
  function platform(){
    if(!supported()) return Promise.resolve(false);
    if(!platformP) platformP = (PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable ? PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable() : Promise.resolve(false)).catch(function(){ return false; });
    return platformP;
  }
  function local(){ var l = read(LS); return l && l.id ? l : null; }

  // ---------- base64url <-> bytes ----------
  function fromB64(s){ s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while(s.length % 4) s += '='; var b = atob(s), a = new Uint8Array(b.length); for(var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; }
  function toB64(buf){ var a = new Uint8Array(buf), s = ''; for(var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function createOpts(o){
    var p = Object.assign({}, o);
    p.challenge = fromB64(o.challenge);
    p.user = Object.assign({}, o.user, { id: fromB64(o.user.id) });
    p.excludeCredentials = (o.excludeCredentials || []).map(function(c){ return Object.assign({}, c, { id: fromB64(c.id) }); });
    delete p.hints; delete p.extensions;
    return { publicKey: p };
  }
  function getOpts(o){
    var p = Object.assign({}, o);
    p.challenge = fromB64(o.challenge);
    p.allowCredentials = (o.allowCredentials || []).map(function(c){ return Object.assign({}, c, { id: fromB64(c.id) }); });
    delete p.hints; delete p.extensions;
    return { publicKey: p };
  }
  function credJSON(c){
    var r = c.response, out = { id: c.id, rawId: toB64(c.rawId), type: c.type, clientExtensionResults: (c.getClientExtensionResults && c.getClientExtensionResults()) || {}, authenticatorAttachment: c.authenticatorAttachment || undefined, response: { clientDataJSON: toB64(r.clientDataJSON) } };
    if(r.attestationObject){ out.response.attestationObject = toB64(r.attestationObject); out.response.transports = r.getTransports ? r.getTransports() : []; }
    if(r.authenticatorData){ out.response.authenticatorData = toB64(r.authenticatorData); out.response.signature = toB64(r.signature); if(r.userHandle) out.response.userHandle = toB64(r.userHandle); }
    return out;
  }

  // ---------- server ----------
  async function call(body){
    var c = db(); if(!c) throw new Error('Hero HQ is still loading. Try again.');
    var res = await c.functions.invoke('hub-passkey', { method: 'POST', body: body });
    if(res.error){
      var msg = '', removed = false;
      try{ var j = await res.error.context.json(); msg = j.error; removed = !!j.removed; }catch(e){}
      var err = new Error(msg || 'Can’t reach Hero HQ. Check your connection and try again.'); err.removed = removed; throw err;
    }
    return res.data;
  }
  // A challenge lasts 5 minutes; one fetched in the last 4 is reused so the tap goes straight to Face ID.
  var pre = { register: null, signin: null };
  function prefetch(kind){
    var p = pre[kind];
    if(p && Date.now() - p.t < 240000) return p.promise;
    var body = kind === 'register' ? { action: 'register-options' } : { action: 'signin-options', credentialIds: local() ? [local().id] : [] };
    var promise = call(body);
    pre[kind] = { t: Date.now(), promise: promise };
    promise.catch(function(){ pre[kind] = null; });
    return promise;
  }
  function take(kind){ var p = prefetch(kind); pre[kind] = null; return p; }
  function cancelled(e){ return e && (e.name === 'NotAllowedError' || e.name === 'AbortError'); }

  async function enrol(){
    var o = await take('register');
    var cred;
    try{ cred = await navigator.credentials.create(createOpts(o.options)); }
    catch(e){
      if(e && e.name === 'InvalidStateError') throw new Error('This device already signs in with ' + bio() + '.');
      if(cancelled(e)) { var c = new Error('cancelled'); c.cancelled = true; throw c; }
      throw new Error('Your device couldn’t set up ' + bio() + '. Try again.');
    }
    var r = await call({ action: 'register-verify', challengeId: o.challengeId, response: credJSON(cred), deviceName: deviceName() });
    var u = window.authUser || {};
    write(LS, { id: r.credentialId, uid: u.uid || '', name: u.username || '', email: u.email || '' });
    write(NO, null);
    S.list = null; changed(); load();
    return r;
  }

  async function signIn(){
    var o = await take('signin');
    var cred;
    try{ cred = await navigator.credentials.get(getOpts(o.options)); }
    catch(e){ if(cancelled(e)){ var c = new Error('cancelled'); c.cancelled = true; throw c; } throw new Error(bio() + ' didn’t work. Try again, or use your password.'); }
    var r = await call({ action: 'signin-verify', challengeId: o.challengeId, response: credJSON(cred) });
    var v = await db().auth.verifyOtp({ token_hash: r.token_hash, type: 'magiclink' });
    if(v.error) throw new Error('Couldn’t sign you in. Try your password.');
    var l = local(); if(l && cred.id !== l.id) write(LS, Object.assign({}, l, { id: cred.id }));
  }

  // ---------- sign-in screen ----------
  var FACE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="c" d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path class="f" d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5a3.5 3.5 0 0 0 5 0"/><path class="k" d="m8 12.5 3 3 5-6"/></svg>';
  var FACE_SM = '<svg viewBox="0 0 24 24" aria-hidden="true" class="pk-ic"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5a3.5 3.5 0 0 0 5 0"/></svg>';
  function scan(id, cls){ return '<div class="pk-scan ' + (cls || '') + '" id="' + id + '">' + FACE + '<i class="pk-sw"></i></div>'; }
  function first(n){ return String(n || '').split(' ')[0]; }

  function loginBlock(){
    var wrap = $('login-form-wrap'); if(!wrap) return;
    var l = local(), block = $('login-passkey');
    if(!l || !supported()){ if(block) block.remove(); wrap.classList.remove('pk-mode'); return; }
    if(!block){ block = document.createElement('div'); block.id = 'login-passkey'; block.className = 'pk-login'; wrap.insertBefore(block, wrap.firstChild); }
    block.innerHTML = scan('pk-login-scan') +
      '<h2 class="pk-hi">Welcome back' + (l.name ? ', ' + esc(first(l.name)) : '') + '</h2>' +
      '<p class="pk-msg" id="pk-login-msg" role="status">Signed in on this ' + esc(deviceName() === 'This browser' ? 'device' : deviceName()) + ' before.</p>' +
      '<button type="button" class="pk-go" id="pk-login-btn">' + FACE_SM + '<span>Sign in with ' + esc(bio()) + '</span></button>' +
      '<button type="button" class="pk-alt" id="pk-login-pw">Use password instead</button>';
    wrap.classList.add('pk-mode');
    $('pk-login-btn').onclick = loginTap;
    $('pk-login-pw').onclick = function(){ wrap.classList.remove('pk-mode'); var e = $('login-user'); if(e){ if(!e.value && l.email) e.value = l.email; e.focus(); } };
    prefetch('signin').catch(function(){});
  }
  // A password form with a "Use Face ID" link back, when this device has one.
  function addBackLink(){
    var wrap = $('login-form-wrap'); if(!wrap || $('pk-login-back') || !local() || !supported()) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'pk-login-back'; b.className = 'pk-back';
    b.innerHTML = FACE_SM + '<span>Use ' + esc(bio()) + '</span>';
    b.onclick = function(){ wrap.classList.add('pk-mode'); };
    var btn = $('login-btn'); if(btn && btn.parentNode === wrap) wrap.insertBefore(b, btn.nextSibling); else wrap.appendChild(b);
  }
  async function loginTap(){
    var btn = $('pk-login-btn'), msg = $('pk-login-msg'), sc = $('pk-login-scan');
    btn.disabled = true; sc.className = 'pk-scan is-scan'; msg.textContent = 'Look at your ' + (isIPad ? 'iPad' : isIPhone ? 'phone' : 'device') + '…'; msg.classList.remove('is-err');
    try{
      await signIn();
      sc.className = 'pk-scan is-ok'; msg.textContent = 'It’s you.';
      setTimeout(async function(){
        var ok = typeof window.hhLoadStaffAndEnter === 'function' ? await window.hhLoadStaffAndEnter() : false;
        if(!ok){ sc.className = 'pk-scan'; btn.disabled = false; }
      }, 350);
    }catch(e){
      btn.disabled = false;
      if(e.cancelled){ sc.className = 'pk-scan'; msg.textContent = bio() + ' didn’t finish. Try again, or use your password.'; return; }
      sc.className = 'pk-scan is-bad'; msg.textContent = e.message; msg.classList.add('is-err');
      btn.querySelector('span').textContent = 'Try again';
      if(e.removed){ write(LS, null); setTimeout(function(){ var w = $('login-form-wrap'); if(w) w.classList.remove('pk-mode'); }, 2400); }
    }
  }

  // ---------- the offer after a password sign-in ----------
  async function offerAfterPassword(){
    if(!window.hhSheet || !(await platform())) return;
    var u = window.authUser || {}, l = local();
    if(l && l.uid === u.uid) return;
    var no = read(NO); if(no && no.uid === u.uid && Date.now() - no.t < MONTH) return;
    setTimeout(function(){ openEnrol('signin'); }, 600);
  }

  function openEnrol(from){
    if(!window.hhSheet) return;
    var u = window.authUser || {};
    prefetch('register').catch(function(){});
    var body = '<div class="pk-enrol">' + scan('pk-enrol-scan') +
      '<p class="pk-msg" id="pk-enrol-msg">Skip the password. Your ' + esc(deviceName() === 'This browser' ? 'device' : deviceName()) + ' checks it’s you, and your face or fingerprint never leaves it.</p></div>';
    var done = false;
    window.hhSheet({ title: from === 'signin' ? 'Sign in with ' + bio() + ' next time?' : 'Turn on ' + bio(), body: body,
      onClose: function(){ if(!done && from === 'signin') write(NO, { uid: u.uid, t: Date.now() }); },
      actions: [
        { label: 'Not now', kind: 'text', run: function(){} },
        { label: 'Turn on', kind: 'filled', run: function(sheet){
          var sc = $('pk-enrol-scan'), msg = $('pk-enrol-msg');
          sc.className = 'pk-scan is-scan'; msg.classList.remove('is-err'); msg.textContent = 'Saving a passkey for Hero HQ…';
          return enrol().then(function(){
            done = true; sc.className = 'pk-scan is-ok'; msg.textContent = bio() + ' is on. Next time, tap Sign in with ' + bio() + '.';
            return new Promise(function(res){ setTimeout(function(){ res(true); toast(bio() + ' is on for this ' + deviceName().replace('This browser', 'browser') + '.'); }, 1100); });
          }, function(e){
            sc.className = 'pk-scan' + (e.cancelled ? '' : ' is-bad');
            msg.textContent = e.cancelled ? 'Nothing was saved. Tap Turn on when you’re ready.' : e.message; if(!e.cancelled) msg.classList.add('is-err');
            return false;
          });
        } }
      ] });
  }

  // ---------- Settings ----------
  var S = { list: null, loading: false, err: false, avail: null };
  async function load(){
    var u = window.authUser || {}; if(!db() || !u.uid){ S.list = []; changed(); return; }
    if(S.loading) return; S.loading = true;
    platform().then(function(a){ if(S.avail !== a){ S.avail = a; changed(); } });
    try{
      var res = await db().from('hub_passkeys').select('id, credential_id, device_name, created_at, last_used_at').eq('user_id', u.uid).order('created_at', { ascending: false });
      if(res.error) throw res.error;
      S.list = res.data || []; S.err = false;
      var l = local();
      // This device's passkey was removed somewhere else: forget it here too.
      if(l && l.uid === u.uid && !S.list.some(function(r){ return r.credential_id === l.id; })) write(LS, null);
    }catch(e){ S.list = S.list || []; S.err = true; }
    S.loading = false; changed();
  }
  function day(t){
    if(!t) return ''; var d = new Date(t), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
    if(d.toDateString() === now.toDateString()) return 'today'; if(d.toDateString() === y.toDateString()) return 'yesterday';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function mine(){ var l = local(), u = window.authUser || {}; return l && l.uid === u.uid ? l.id : null; }
  function settingsHtml(row){
    var on = !!mine() && (S.list || []).some(function(r){ return r.credential_id === mine(); });
    var avail = S.avail !== false && supported();
    var help = !avail ? 'This browser can’t sign in with Face ID or a fingerprint.' : on ? 'On for this ' + deviceName().replace('This browser', 'browser') + '. You sign in by looking at your phone or touching the sensor.' : 'Skip the password: sign in by looking at your phone or touching the sensor.';
    var sw = '<button type="button" role="switch" class="sb-switch' + (on ? ' is-on' : '') + '" aria-checked="' + on + '" aria-label="Sign in with ' + esc(bio()) + ' on this device" data-pk-toggle' + (avail && S.list ? '' : ' disabled') + '><span></span></button>';
    var list;
    if(!S.list) list = '<p class="pk-none">Loading…</p>';
    else if(!S.list.length) list = '<p class="pk-none">None yet. You sign in with your password everywhere.</p>';
    else list = S.list.map(function(r){
      var me = r.credential_id === mine();
      return '<div class="pk-dev"><span class="pk-dev-ic" aria-hidden="true">' + devIcon(r.device_name) + '</span><div class="pk-dev-l"><strong>' + esc(r.device_name) + (me ? ' <em>This device</em>' : '') + '</strong><span>Added ' + esc(day(r.created_at)) + (r.last_used_at ? ', used ' + esc(day(r.last_used_at)) : '') + '</span></div>' +
        '<button type="button" class="pk-rm" data-pk-rm="' + esc(r.id) + '" aria-label="Remove ' + esc(r.device_name) + '">Remove</button></div>';
    }).join('');
    return row('Sign In with ' + esc(bio().replace(/^[a-z]/, function(c){ return c.toUpperCase(); })), help, sw) +
      '<div class="pk-devs"><p class="pk-devs-h">Devices that can sign in without a password</p>' + list + (S.err ? '<p class="pk-none is-err">Couldn’t load your devices. Close Settings and open it again.</p>' : '') + '</div>';
  }
  function devIcon(n){
    if(/iPad|tablet/i.test(n)) return '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M11 18h2"/></svg>';
    if(/iPhone|phone/i.test(n)) return '<svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M11 18.5h2"/></svg>';
    return '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>';
  }
  function confirmRemove(r){
    var me = r.credential_id === mine();
    window.hhSheet({ title: me ? 'Turn off ' + bio() + '?' : 'Remove ' + r.device_name + '?',
      body: '<p class="pk-msg">' + (me ? 'You’ll type your password to sign in on this device. Your other devices keep ' + esc(bio()) + '.' : esc(r.device_name) + ' will need your password next time. You can turn ' + esc(bio()) + ' back on from that device.') + '</p>',
      actions: [
        { label: 'Keep', kind: 'text', run: function(){} },
        { label: me ? 'Turn off' : 'Remove', kind: 'danger', run: async function(){ return remove(r); } }
      ] });
  }
  // Deletes one device's passkey. Resolves false (and says so) when it couldn't.
  async function remove(r){
    var me = r.credential_id === mine();
    var res = await db().from('hub_passkeys').delete().eq('id', r.id);
    if(res.error){ toast('Couldn’t remove it. Try again.', false); return false; }
    if(me) write(LS, null);
    S.list = (S.list || []).filter(function(x){ return x.id !== r.id; }); changed();
    toast(me ? bio() + ' is off on this device.' : r.device_name + ' removed.');
    return true;
  }
  // For the React Settings page (src/settings): what the Sign-in section shows. Read again on 'hq-passkey-change'.
  function state(){
    var id = mine();
    return { list: S.list, err: S.err, avail: S.avail !== false && supported(), on: !!id && (S.list || []).some(function(r){ return r.credential_id === id; }), mine: id };
  }
  document.addEventListener('click', function(e){
    var t = e.target.closest && e.target.closest('[data-pk-toggle],[data-pk-rm]'); if(!t || t.disabled) return;
    if(t.hasAttribute('data-pk-toggle')){
      var id = mine(), r = id && (S.list || []).find(function(x){ return x.credential_id === id; });
      if(r) confirmRemove(r); else openEnrol('settings');
      return;
    }
    var row = (S.list || []).find(function(x){ return x.id === t.getAttribute('data-pk-rm'); }); if(row) confirmRemove(row);
  });

  window.hqPasskey = { supported: supported, bio: bio, local: local, signIn: signIn, enrol: enrol, offerAfterPassword: offerAfterPassword, openEnrol: openEnrol, load: load, settingsHtml: settingsHtml, loginBlock: loginBlock, addBackLink: addBackLink,
    // For the React pages: what this device is called, the saved-passkey list (Settings), and fetching the challenge
    // before the tap. prefetch() is for sign-in (src/login); prefetch('register') is for adding one (src/settings).
    state: state, remove: remove, day: day, deviceName: deviceName,
    prefetch: function(kind){ return prefetch(kind === 'register' ? 'register' : 'signin').catch(function(){}); }, forget: function(){ write(LS, null); } };
  function boot(){ loginBlock(); addBackLink(); }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
