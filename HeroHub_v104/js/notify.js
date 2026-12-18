// Hero HQ notifications: the bell's list (from hub_notifications, live) and phone notifications (Web Push).
//
// The database adds a notification when time off is asked for or decided, an urgent announcement is posted, someone
// is @mentioned in Team Chat, or a truck inspection needs review (migrations/20261130040000_hub_notifications.sql in
// the pricing calculator repo). The hub-push Edge Function sends each one to the phones the person turned
// notifications on for. This file:
//   - shows the bell's dropdown with the person's notifications, keeps the unread count live, marks them read;
//   - offers "Turn on notifications" (asks the browser only when the button is tapped, which iPhones require);
//   - saves this device's push subscription for the signed-in person, and removes it when they sign out;
//   - opens the right screen when a notification is tapped.
(function(){
  'use strict';
  var LIST_LIMIT = 30;
  // #boards?item=<id> opens that item on its board.
  var ROUTE = /^#(timeoff|teamchat|announcements|truckinspect|assets|pwlog|profiles|heroclub|home|reports|leaderboard|points|uniforms|boards|digest|checks|touchups|bids|products|upsells)(?::([\w-]{1,40})|\?item=([\w-]{1,40}))?$/;
  var DISMISS_KEY = 'hh-notify-dismissed';
  var ENDPOINT_KEY = 'hh-push-endpoint';
  var WANTED_KEY = 'hh-push-wanted';   // set once the person turns notifications on here; cleared when they turn them off

  var items = [], uid = null, channel = null, panel = null, started = false;
  var shownUnread = {}; // ids that were unread when the list opened: they stay highlighted until it closes
  // A notification tapped while the app was closed opens it at e.g. /#timeoff; remember it until sign-in finishes.
  var pendingRoute = ROUTE.test(location.hash || '') ? location.hash : '';

  function db(){ return window.HubDB && window.HubDB.client; }
  // The React chrome (src/chrome) draws the bell's list, the "Turn on notifications" card and the account menu row
  // while it is on; this file then keeps the list, the counts and the push wiring and draws none of them.
  function rc(){ return !!window.hqChromeReact; }
  function react(){ return rc() && window.hqChrome && window.hqChrome.notify; }
  function esc(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v); }
  function icon(n, s){ return window.hhIcon ? window.hhIcon(n, s) : ''; }
  function toast(msg, ok){ if(window.pwShowToast) window.pwShowToast(msg, ok === false ? 'red' : 'green'); }
  function store(k, v){ try{ if(v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); }catch(e){} }
  function read(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }

  // ---------- what this device can do ----------
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function standalone(){ return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function pushSupported(){ return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function needsHomeScreen(){ return isIOS && !standalone(); }
  function permission(){ return ('Notification' in window) ? Notification.permission : 'unsupported'; }

  async function currentSubscription(){
    if(!pushSupported()) return null;
    try{
      var reg = await navigator.serviceWorker.getRegistration();
      return reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
    }catch(e){ return null; }
  }

  function b64ToBytes(b64){
    var s = (b64 + '===='.slice((b64.length % 4) || 4)).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(s), out = new Uint8Array(raw.length);
    for(var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  // The VAPID public key: from config if it was ever put there, otherwise from the hub-push function (staff only).
  async function publicKey(){
    var cfg = window.WH_CONFIG || {};
    if(cfg.vapidPublicKey) return cfg.vapidPublicKey;
    try{
      var res = await db().functions.invoke('hub-push', { method: 'GET' });
      return (res && res.data && res.data.publicKey) || '';
    }catch(e){ return ''; }
  }

  async function saveSubscription(sub){
    var j = sub.toJSON ? sub.toJSON() : sub;
    var res = await db().rpc('hub_push_subscribe', {
      p_endpoint: j.endpoint, p_p256dh: j.keys && j.keys.p256dh, p_auth: j.keys && j.keys.auth, p_user_agent: ua.slice(0, 300)
    });
    if(res.error) throw res.error;
    store(ENDPOINT_KEY, j.endpoint);
  }

  // ---------- turning phone notifications on and off ----------
  var busy = false;
  async function enable(){
    if(busy) return; busy = true;
    try{
      if(needsHomeScreen()){ showCard('ios'); return; }
      if(!pushSupported()){ toast('This browser can’t show phone notifications.', false); return; }
      // Ask first, straight from the tap: iPhones only allow the question during a tap.
      var perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if(perm !== 'granted'){
        hideCard();
        // Say what to do next, with a way there (Settings > Notifications).
        var nextMsg = perm === 'denied' ? 'Notifications are blocked in this browser. Allow them in its site settings, then tap Notifications again.' : 'Notifications are still off. Turn them on any time from the menu or Settings.';
        if(window.hhSnack) window.hhSnack(nextMsg, { kind: 'info', action: 'Settings', onAction: function(){ if(window.goTo) window.goTo('settings'); } });
        else toast(nextMsg, false);
        return;
      }
      var key = await publicKey();
      if(!key){ hideCard(); toast('Notifications aren’t set up yet. Ask an admin.', false); return; }
      var reg = await navigator.serviceWorker.ready;
      var sub = await reg.pushManager.getSubscription();
      if(sub && sub.options && sub.options.applicationServerKey){
        // A subscription made with an older key can't receive pushes any more: start again.
        var had = new Uint8Array(sub.options.applicationServerKey), want = b64ToBytes(key);
        if(had.length !== want.length || had.some(function(b, i){ return b !== want[i]; })){ try{ await sub.unsubscribe(); }catch(e){} sub = null; }
      }
      if(!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      await saveSubscription(sub);
      store(WANTED_KEY, '1');
      hideCard();
      toast('✓ Notifications are on for this device');
    }catch(e){
      console.warn('Hero HQ: turning on notifications failed', e);
      toast('Couldn’t turn on notifications: ' + ((e && e.message) || e), false);
    }finally{ busy = false; paintToggle(); changed(); }
  }

  // Removes this device from the person's list (and, when asked, stops the browser's subscription).
  async function forgetDevice(unsubscribe){
    var sub = await currentSubscription();
    var endpoint = (sub && sub.endpoint) || read(ENDPOINT_KEY);
    if(endpoint && db()){ try{ await db().from('hub_push_subscriptions').delete().eq('endpoint', endpoint); }catch(e){} }
    if(unsubscribe && sub){ try{ await sub.unsubscribe(); }catch(e){} }
    store(ENDPOINT_KEY, null);
  }

  async function disable(){
    if(busy) return; busy = true;
    try{ await forgetDevice(true); store(WANTED_KEY, null); store(DISMISS_KEY, String(Date.now())); toast('Notifications are off for this device'); }
    finally{ busy = false; paintToggle(); changed(); }
  }
  // Settings (js/settings.js) repaints its Notifications row when this fires.
  function changed(){ try{ document.dispatchEvent(new CustomEvent('hh-notify-change')); }catch(e){} }
  // What the Settings page shows: can this device get them, is it on, is it blocked.
  async function status(){
    return { supported: pushSupported(), needsHomeScreen: needsHomeScreen(), permission: await permissionNow(), on: await isOn(), busy: busy };
  }

  // Safari and some desktop browsers can report "default" here after a reload even though the person said yes;
  // the push manager's own answer is the reliable one, so ask it too.
  async function permissionNow(){
    var p = permission(); if(p === 'granted' || p === 'denied' || !pushSupported()) return p;
    try{
      var reg = await navigator.serviceWorker.getRegistration();
      if(reg && reg.pushManager && reg.pushManager.permissionState){ var st = await reg.pushManager.permissionState({ userVisibleOnly: true }); if(st === 'granted' || st === 'denied') return st; }
    }catch(e){}
    return p;
  }

  // On = this browser holds a push subscription. If the app lost its note of it (cleared storage, a new endpoint),
  // file it again quietly instead of asking the person to turn notifications on again.
  async function isOn(){
    var sub = await currentSubscription();
    if(!sub) return false;
    if(read(ENDPOINT_KEY) !== sub.endpoint && db()){ try{ await saveSubscription(sub); }catch(e){} }
    return true;
  }

  async function toggle(){ if(await isOn()) return disable(); return enable(); }

  // ---------- "Turn on notifications" card ----------
  var card = null, cardMode = '';
  function hideCard(){ if(cardMode){ cardMode = ''; changed(); } if(card){ card.remove(); card = null; } }
  function dismissCard(){ store(DISMISS_KEY, String(Date.now())); hideCard(); }
  function showCard(mode){
    hideCard();
    if(rc()){ cardMode = mode; changed(); return; }
    card = document.createElement('div');
    card.className = 'hh-notify-card'; card.setAttribute('role', 'region'); card.setAttribute('aria-label', 'Notifications');
    var ios = mode === 'ios';
    card.innerHTML = '<span class="hh-notify-card-ic">' + icon('bell', 22) + '</span>' +
      '<div class="hh-notify-card-text"><strong>' + (ios ? 'Get notifications on your iPhone' : 'Turn on notifications') + '</strong>' +
      '<span>' + (ios ? 'Add Hero HQ to your Home Screen to get notifications: tap Share, then “Add to Home Screen”, and open it from there.'
                      : 'Get time off decisions, @mentions and urgent notices on this device, even when Hero HQ is closed.') + '</span></div>' +
      '<div class="hh-notify-card-actions">' +
        (ios ? '' : '<button type="button" class="btn-primary hh-notify-on">Turn on</button>') +
        '<button type="button" class="btn-ghost hh-notify-later">' + (ios ? 'Got it' : 'Not now') + '</button></div>';
    document.body.appendChild(card);
    var on = card.querySelector('.hh-notify-on'); if(on) on.onclick = function(){ enable(); };
    card.querySelector('.hh-notify-later').onclick = function(){ store(DISMISS_KEY, String(Date.now())); hideCard(); };
  }
  async function maybeOfferCard(){
    if(read(WANTED_KEY) === '1') return quietResubscribe();   // they already said yes on this device: never ask again
    var dismissed = parseInt(read(DISMISS_KEY) || '0', 10);
    if(dismissed && Date.now() - dismissed < 14 * 864e5) return;
    if(needsHomeScreen()){ showCard('ios'); return; }
    if(!pushSupported()) return;
    if(await isOn()){ store(WANTED_KEY, '1'); return; }
    var p = await permissionNow();
    if(p === 'denied') return;
    if(p === 'granted'){ store(WANTED_KEY, '1'); return quietResubscribe(); }  // allowed already: no need to ask
    showCard('offer');
  }
  // Allowed, but the subscription went missing: make a new one without a prompt (allowed sites don't need one).
  async function quietResubscribe(){
    try{
      if(!pushSupported() || await isOn() || (await permissionNow()) !== 'granted') return;
      var key = await publicKey(); if(!key) return;
      var reg = await navigator.serviceWorker.ready;
      var sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      await saveSubscription(sub); paintToggle();
    }catch(e){ console.warn('Hero HQ: re-subscribing for notifications failed', e); }
  }

  // ---------- account menu and command palette ----------
  async function paintToggle(){
    if(rc()) return changed();
    var b = document.getElementById('m-menu-notify'); if(!b) return;
    var on = await isOn(), denied = permission() === 'denied';
    b.innerHTML = '<span class="m-menu-ic is-warning">' + icon('bell', 24) + '</span><span class="m-menu-item-text"><strong data-pop="Notifications">Notifications: ' + (on ? 'On' : 'Off') + '</strong><span>' +
      (on ? 'Tap to turn off on this device' : needsHomeScreen() ? 'Add Hero HQ to your Home Screen first' : denied ? 'Blocked in this browser’s settings' : 'Tap to get them on this device') + '</span></span>';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  window.hhPaletteExtras = function(){
    return [{ group: 'Actions', label: 'Turn Notifications On/Off', icon: 'bell', words: 'notifications push alerts phone bell mute', run: function(){ toggle(); } },
            { group: 'Actions', label: 'Show notifications', icon: 'bell', words: 'notifications inbox alerts bell unread', run: function(){ setTimeout(openPanel, 60); } }];
  };

  // ---------- the bell's list ----------
  function unread(){ return items.filter(function(n){ return !n.read_at; }).length; }
  function annUnread(){
    if(typeof window.hhAnnUnread === 'function') return window.hhAnnUnread();   // the shared count (js/preload.js)
    var list = window.annItems || [], last = parseInt(read('wh-ann-last') || '0', 10);
    return list.filter(function(a){ return (a.ts || 0) > last; }).length;
  }
  function paintBell(){
    try{ document.dispatchEvent(new CustomEvent('hq:nav')); }catch(e){}
    var bell = rc() ? null : document.getElementById('m-bell-top');
    if(!bell){
      var c = unread();
      if(loaded && c !== lastBadge){ lastBadge = c; setIconNumber(c); }
      if(c !== lastN){ lastN = c; changed(); }
      return;
    }
    var n = unread(), badge = bell.querySelector('.hh-bell-count');
    if(n && !badge){ badge = document.createElement('span'); badge.className = 'hh-bell-count'; bell.appendChild(badge); }
    if(badge){ if(n) badge.textContent = n > 9 ? '9+' : String(n); else badge.remove(); }
    bell.classList.toggle('has-count', !!n);
    bell.setAttribute('aria-haspopup', 'true');
    bell.setAttribute('aria-expanded', panel && !panel.hidden ? 'true' : 'false');
    bell.setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' unread' : ''));
    // The top bar repaints every second, so only touch the icon number when the count really changes. Setting it on
    // every repaint wiped any number set elsewhere (a push, the Settings test) and asked iOS for a new badge each second.
    // Wait for the first load, so opening the app doesn't clear a number a push just set.
    if(loaded && n !== lastBadge){ lastBadge = n; setIconNumber(n); }
    // The other bells (the Duo's side dock, page headers) repaint on this event; tell them when the count moves.
    if(n !== lastN){ lastN = n; changed(); }
  }
  var lastN = -1, lastBadge = -1, loaded = false;
  // Coming back to the app: set the icon number again from the real count, so a number left from elsewhere (the
  // Settings test, or reading alerts on another device) doesn't stay on the icon.
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible'){ lastBadge = -1; paintBell(); } });
  // Asks the phone to show n on the Hero HQ icon (0 clears it), from the page and from the service worker.
  function setIconNumber(n){
    try{ if('setAppBadge' in navigator){ (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(function(){}); } }catch(e){}
    try{ if(navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'hh-badge', n: n }); }catch(e){}
  }

  function when(ts){
    var d = new Date(ts), s = (Date.now() - d.getTime()) / 1000;
    if(s < 60) return 'just now';
    if(s < 3600) return Math.floor(s / 60) + 'm ago';
    if(s < 86400) return Math.floor(s / 3600) + 'h ago';
    if(s < 7 * 86400) return Math.floor(s / 86400) + 'd ago';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  var KIND_TONE = { pto_request: 'is-primary', pto_decided: 'is-success', urgent_announcement: 'is-error', announcement_nudge: 'is-warning', mention: 'is-secondary', dm: 'is-primary', group: 'is-success', project: 'is-warning', inspection: 'is-warning', shoutout: 'is-success', low_supply: 'is-warning', uniform_order: 'is-primary', uniform_update: 'is-success', board_item: 'is-primary', board_comment: 'is-secondary', board_done: 'is-success', board_due: 'is-warning', digest: 'is-primary', client_errors: 'is-error', bid_new: 'is-primary', weather_day: 'is-warning', callback: 'is-warning' };
  var KIND_ICON = { pto_request: 'calendar-event', pto_decided: 'calendar-event', urgent_announcement: 'speakerphone', announcement_nudge: 'speakerphone', mention: 'chat', dm: 'messages', group: 'users', project: 'building-skyscraper', inspection: 'truck', shoutout: 'star', low_supply: 'tool', uniform_order: 'shirt', uniform_update: 'shirt', board_item: 'layout-kanban', board_comment: 'chat', board_done: 'check-circle', board_due: 'calendar-event', digest: 'activity', client_errors: 'alert-triangle', bid_new: 'clipboard-check', weather_day: 'cloud-rain', callback: 'tool' };

  function renderPanel(){
    if(!panel) return;
    var annN = annUnread();
    panel.innerHTML = '<div class="hh-np-head"><strong>Notifications</strong>' +
      // Opening the list already marks it read on the server; the button stays while rows are still highlighted.
      (unread() || Object.keys(shownUnread).length ? '<button type="button" class="hh-np-readall">Mark all read</button>' : '') + '</div>' +
      (items.length ? '<ul class="hh-np-list">' + items.map(function(n){
        return '<li><button type="button" class="hh-np-item' + (n.read_at && !shownUnread[n.id] ? '' : ' is-unread') + '" data-id="' + esc(n.id) + '">' +
          '<span class="hh-np-ic ' + (KIND_TONE[n.kind] || 'is-primary') + '">' + icon(KIND_ICON[n.kind] || 'bell', 20) + '</span>' +
          '<span class="hh-np-text"><strong>' + esc(n.title) + '</strong>' + (n.body ? '<span>' + esc(n.body) + '</span>' : '') +
          '<time>' + esc(when(n.created_at)) + '</time></span></button></li>';
      }).join('') + '</ul>'
      : '<div class="hh-np-empty">' + icon('bell', 28) + '<span>You’re all caught up.</span></div>') +
      '<button type="button" class="hh-np-foot">' + icon('speakerphone', 18) + '<span>Announcements' + (annN ? ', ' + annN + ' new' : '') + '</span></button>';
    var all = panel.querySelector('.hh-np-readall'); if(all) all.onclick = function(e){ e.stopPropagation(); shownUnread = {}; markRead(null); };
    panel.querySelectorAll('.hh-np-item').forEach(function(b){
      b.onclick = function(){
        var n = items.find(function(x){ return String(x.id) === b.dataset.id; });
        closePanel(); if(!n) return;
        markRead([n.id]); go(n.kind === 'pto_request' && n.url === '#timeoff' ? '#timeoff:review' : n.url);
      };
    });
    panel.querySelector('.hh-np-foot').onclick = function(){ closePanel(); if(window.goTo) window.goTo('announcements'); };
  }
  // anchor: the bell that was tapped (the phone Home screen has its own; the top bar's is hidden there)
  var anchorEl = null;
  // The desktop sidebar (src/side) draws its own list beside its Notifications row. While it is on, anything that
  // opens the list without naming a bell (search's "Show notifications", the top bar) goes there instead.
  function sidePanel(what, anchor){
    if(anchor && anchor.getBoundingClientRect && anchor.id !== 'm-bell-top') return false;
    try{ return typeof window.hqSideNotify === 'function' && window.hqSideNotify(what) === true; }catch(e){ return false; }
  }
  function openPanel(anchor){
    if(sidePanel('open', anchor)) return;
    if(react()) return window.hqChrome.notify.open(anchor);
    var bell = anchor && anchor.getBoundingClientRect ? anchor : document.getElementById('m-bell-top');
    if(bell && !bell.getClientRects().length) bell = document.querySelector('[data-md="bell"]') || bell;
    if(!bell) return; anchorEl = bell;
    if(!panel){
      panel = document.createElement('div'); panel.id = 'hh-notify-panel'; panel.className = 'hh-notify-panel'; panel.hidden = true;
      panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Notifications');
      document.body.appendChild(panel);
      document.addEventListener('click', function(e){
        if(panel && !panel.hidden && !panel.contains(e.target) && !e.target.closest('#m-bell-top, [data-md="bell"], [data-sd-row="__bell"]')) closePanel();
      });
      document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && panel && !panel.hidden) closePanel(); });
    }
    shownUnread = {};
    items.forEach(function(n){ if(!n.read_at) shownUnread[n.id] = 1; });
    renderPanel();
    panel.hidden = false;
    var r = bell.getBoundingClientRect(), top;
    if(bell.classList.contains('hq-dk-a')){
      // The Duo's side dock: the bell sits halfway down the screen, so dropping the list below it left a sliver.
      // Open it beside the dock instead, as tall as the screen allows, lined up with the bell where it fits.
      var h = Math.min(560, window.innerHeight - 20);
      top = Math.max(10, Math.min(Math.round(r.top - 16), window.innerHeight - h - 10));
      panel.style.right = Math.max(10, Math.round(window.innerWidth - r.left + 10)) + 'px';
    }else{
      top = Math.round(r.bottom + 8);
      panel.style.right = Math.max(10, Math.round(window.innerWidth - r.right - 8)) + 'px';
    }
    panel.style.top = top + 'px';
    panel.style.setProperty('--np-top', top + 'px'); // caps the height so it ends above the tab bar
    paintBell();
    // Opening the list counts as reading what's in it (they stay highlighted until it closes).
    var ids = items.filter(function(n){ return !n.read_at; }).map(function(n){ return n.id; });
    if(ids.length) markRead(ids, true);
    var first = panel.querySelector('button'); if(first) first.focus({ preventScroll: true });
  }
  function closePanel(){ if(react()) window.hqChrome.notify.close(); if(panel && !panel.hidden){ panel.hidden = true; shownUnread = {}; paintBell(); } }
  function togglePanel(anchor){ if(sidePanel('toggle', anchor)) return; if(react()) return window.hqChrome.notify.toggle(anchor); if(panel && !panel.hidden) closePanel(); else openPanel(anchor); }

  async function markRead(ids, quiet){
    var now = new Date().toISOString(), set = ids ? ids.map(String) : null;
    items.forEach(function(n){ if(!n.read_at && (!set || set.indexOf(String(n.id)) >= 0)) n.read_at = now; });
    if(!quiet) renderPanel();
    paintBell();
    if(!db() || !uid) return;
    var q = db().from('hub_notifications').update({ read_at: now }).eq('user_id', uid).is('read_at', null);
    if(ids) q = q.in('id', ids);
    var res = await q; if(res.error) console.warn('Hero HQ: marking notifications read failed', res.error.message);
  }

  async function load(){
    if(!db() || !uid) return;
    var res = await db().from('hub_notifications').select('id, kind, title, body, url, ref, created_at, read_at')
      .order('created_at', { ascending: false }).limit(LIST_LIMIT);
    if(res.error){ console.warn('Hero HQ: loading notifications failed', res.error.message); return; }
    items = res.data || []; loaded = true;
    paintBell(); if(panel && !panel.hidden) renderPanel();
  }

  function live(){
    if(channel || !db() || !uid) return;
    channel = db().channel('hub-notify-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_notifications', filter: 'user_id=eq.' + uid }, function(p){
        if(p.eventType === 'INSERT' && p.new){
          if(!items.some(function(n){ return n.id === p.new.id; })) items.unshift(p.new);
          items = items.slice(0, LIST_LIMIT);
          if(window.hhMarkLive) try{ window.hhMarkLive('m-bell-top'); }catch(e){}
        }else if(p.eventType === 'UPDATE' && p.new){
          items = items.map(function(n){ return n.id === p.new.id ? Object.assign({}, n, p.new) : n; });
        }else if(p.eventType === 'DELETE' && p.old){
          items = items.filter(function(n){ return n.id !== p.old.id; });
        }
        paintBell(); if(panel && !panel.hidden) renderPanel();
      })
      .subscribe();
  }

  // ---------- going to the right place ----------
  // Can this person open that page? goTo() (js/app.js) quietly refuses pages outside their role's tiles.
  function canOpen(id){
    if(id === 'home' || id === 'settings') return true;
    var u = window.currentUser || window.authUser; if(!u) return true;
    if(String(u.role || '').toLowerCase() === 'admin') return true;
    return (u.tiles || []).indexOf(id) >= 0;
  }
  function say(msg){
    try{ if(typeof window.hhSnack === 'function') return window.hhSnack(msg, { kind: 'info' }); }catch(e){}
    toast(msg, false);
  }
  var PAGE_NAME = { boards: 'Boards', bids: 'Bids', reports: 'Reports', profiles: 'Profiles', products: 'Products', upsells: 'Upsells', touchups: 'Touch-Ups', checks: 'Checks', truckinspect: 'Truck inspections', assets: 'Tools & equipment', digest: 'Digest' };
  function go(url){
    var m = ROUTE.exec(url || ''); if(!m || typeof window.goTo !== 'function') return;
    if(m[1] === 'home'){ window.goTo('home'); return; }
    if(!canOpen(m[1])){ say((PAGE_NAME[m[1]] || 'That page') + ' isn\u2019t available for your role.'); return; }
    // A chat notification names its conversation (#teamchat:<channel>, dm-<sender>, gr-<group>, pj-<project>): open
    // that conversation itself, on a phone too (not just the chat list).
    if(m[1] === 'teamchat' && m[2] && window.tcOpenConv){ window.tcOpenConv(m[2]); return; }
    if(m[1] === 'timeoff' && m[2] === 'review' && window.hqOpenTimeoffReview){ window.hqOpenTimeoffReview(); return; }
    if(m[1] === 'digest' && window.hqOpenDigest){ window.hqOpenDigest(m[2] || ''); return; }
    window.goTo(m[1]);
    if(m[1] === 'assets' && m[2]) setTimeout(function(){ try{ if(typeof assetTab === 'function') assetTab(m[2]); }catch(e){} }, 300);
    if(m[1] === 'reports' && m[2]) setTimeout(function(){ try{ if(window.hqReportsTab) window.hqReportsTab(m[2]); }catch(e){} }, 250);
    if(m[1] === 'touchups' && m[2]) setTimeout(function(){ try{ if(window.hqTouchups) window.hqTouchups.open(m[2]); }catch(e){} }, 50);
    if(m[1] === 'announcements' && m[2]) setTimeout(function(){ try{ if(window.hqAnn) window.hqAnn.open(m[2]); }catch(e){} }, 50);
    if(m[1] === 'checks' && m[2]) setTimeout(function(){ try{ if(window.hqChecks) window.hqChecks.open(m[2]); }catch(e){} }, 50);
    if(m[1] === 'boards' && m[3]) setTimeout(function(){ try{ if(window.hqBoards) window.hqBoards.openItem(m[3]); }catch(e){} }, 50);
    // '#truckinspect:maint' is the maintenance reminder; any other id is a repair.
    if(m[1] === 'truckinspect' && m[2]) setTimeout(function(){ try{ if(m[2] === 'maint'){ if(window.fiOpenMaint) window.fiOpenMaint(); } else if(window.fiOpenRepair) window.fiOpenRepair(m[2]); }catch(e){} }, 300);
    if(m[1] === 'teamchat' && m[2]) setTimeout(function(){ try{ if(window._tcSetCh) window._tcSetCh(m[2]); }catch(e){} }, 250);
  }
  if('serviceWorker' in navigator){
    navigator.serviceWorker.addEventListener('message', function(e){
      var d = e.data || {}; if(d.type !== 'HERO_HUB_OPEN') return;
      if(d.id != null) markRead([d.id]);
      go(d.url);
    });
  }

  // ---------- signing in and out ----------
  async function start(){
    var s = window.HubDB ? await window.HubDB.session() : null;
    if(!s) return;
    if(started && uid === s.user.id) { load(); return; }
    started = true; uid = s.user.id;
    await load(); live();
    // Keep this device's subscription filed under whoever is signed in now (and refresh its last-seen time).
    try{
      var sub = await currentSubscription();
      if(sub){ await saveSubscription(sub); store(WANTED_KEY, '1'); }
    }catch(e){}
    paintToggle();
    if(pendingRoute){ var r = pendingRoute; pendingRoute = ''; try{ history.replaceState(null, '', location.pathname + location.search); }catch(e){} setTimeout(function(){ go(r); }, 600); }
    setTimeout(maybeOfferCard, 2500);
  }

  var priorAfter = window.hhAfterSignIn;
  // Already signed in when this file loaded (a restored session): start anyway.
  setTimeout(function(){ if(document.body.classList.contains('hub-authenticated')) start(); }, 3000);
  window.hhAfterSignIn = function(){ if(priorAfter) try{ priorAfter(); }catch(e){} setTimeout(start, 500); setTimeout(start, 2000); };

  // Before signing out, take this device off the person's list so the next person on a shared phone doesn't get
  // their notifications. The browser subscription goes too; the next person turns it on for themselves.
  var priorSignOut = window.authSignOut;
  if(typeof priorSignOut === 'function'){
    window.authSignOut = async function(){
      try{ await Promise.race([forgetDevice(true), new Promise(function(r){ setTimeout(r, 2500); })]); }catch(e){}
      try{ if(channel && db()) db().removeChannel(channel); }catch(e){}
      channel = null; started = false; uid = null; items = []; hideCard(); closePanel();
      return priorSignOut.apply(this, arguments);
    };
  }

  // The account menu's button is drawn by layout.js; paint it whenever the menu opens.
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('#m-menu-notify');
    // The menu closes first, so the browser's question and the answer that follows aren't hidden behind it.
    if(b){ e.stopPropagation(); if(window.hhCloseAccountMenu) window.hhCloseAccountMenu(); toggle(); return; }
    if(e.target.closest && e.target.closest('#m-account-btn, [data-md="account"]')) setTimeout(paintToggle, 0);
  }, true);

  window.hhNotify = { count: unread, setIconNumber: setIconNumber, status: status, start: start, togglePanel: togglePanel, paint: paintBell, enable: enable, disable: disable, toggle: toggle, isOn: isOn, open: openPanel, close: closePanel, unread: unread, go: go,
    // For the sidebar's list: the rows, how a kind looks, mark read, open one, and the announcements count.
    list: function(){ return items.slice(); }, look: function(kind){ return { icon: KIND_ICON[kind] || 'bell', tone: (KIND_TONE[kind] || 'is-primary').replace('is-', '') }; },
    read: function(ids, quiet){ return markRead(ids || null, quiet); }, annUnread: annUnread, when: when,
    // For the React chrome: the "Turn on notifications" card ('' | 'offer' | 'ios'), and its two buttons.
    card: function(){ return cardMode; }, dismissCard: dismissCard,
    needsHomeScreen: needsHomeScreen, permission: permission, kinds: function(){ return { tone: KIND_TONE, icon: KIND_ICON }; },
    openItem: function(id){ var n = items.find(function(x){ return String(x.id) === String(id); }); if(!n) return; markRead([n.id]); go(n.kind === 'pto_request' && n.url === '#timeoff' ? '#timeoff:review' : n.url); }, reload: function(){ try{ return load(); }catch(e){} } };
})();
