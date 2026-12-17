// Hero HQ Settings: the signed-in person's own settings, opened from the account menu (top right) or the search.
//   Appearance    - light, dark, shop (the shop TV's look, always dark) or follow the device (window.hhSetThemeMode in js/layout.js).
//   Notifications - phone notifications on this device (window.hhNotify in js/notify.js: the same subscribe / unsubscribe
//                   as the account menu's toggle).
//   Sign-in       - Face ID / Touch ID sign-in for this device and the list of devices that have it (js/passkey.js),
//                   and changing your password (HubDB.setPassword).
//   Profile       - your name, email and role, read-only; your job title (hub_staff.title). Only admins may update
//                   hub_staff (its RLS policy), so an admin edits their own title here and everyone else sees it read-only.
//   About         - the app version and "Get latest version" (asks the service worker for a new release, then reloads).
//   ServiceMinder - admins on the pilot list only (js/smjobs-setup.js): sync status, agent links, home trucks, the pilot list
//                   (owner) and View Jobs As (owner). Placed after App errors.
//   App errors    - admins only: what js/error-report.js sent to hub_client_errors in the last 7 days, grouped by
//                   fingerprint, with "Copy details" for a bug report. RLS lets only admins read the table.
// While html.hq-rsettings is set (src/settings, the React page; ?settings=old turns it off per device) this file draws
// nothing: it keeps the data and the saves (window.hqSettings) and fires 'hq:settings-changed' where it used to redraw.
(function(){
  'use strict';
  function $(id){ return document.getElementById(id); }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s){ return window.hhIcon ? window.hhIcon(n, s || 20) : ''; }
  function me(){ return window.authUser || {}; }
  function role(){ return String(me().role || '').toLowerCase(); }
  function toast(msg, ok){ if(window.hhNotice) window.hhNotice(msg, ok === false ? 'error' : 'success'); else if(window.pwShowToast) window.pwShowToast(msg, ok === false ? 'red' : 'green'); }
  function snack(msg, kind){ if(window.hhSnack) window.hhSnack(msg, { kind: kind || 'ok' }); else toast(msg, kind !== 'error'); }
  var ROLE_LABELS = { admin: 'Administrator', manager: 'Manager', sales: 'Sales', field: 'Field Tech' };

  var S = { staff: null, staffLoaded: false, push: null, titleBusy: false, updating: false, errs: null };

  function version(){ return String(window.HERO_HUB_VERSION || '').replace(/-materialm$/, '') || 'Unknown'; }
  // Right after a tap the new theme may still be fading in (a view transition), so the tapped choice wins for a moment.
  function mode(){ if(S.pick) return S.pick; return typeof window.hhThemeMode === 'function' ? window.hhThemeMode() : (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'); }

  // ---------- markup ----------
  // Each section is a Home-style card (css/pp-cards.css): a small label on top, an optional headline (head) and line
  // (sub, laptops only unless there's a headline), then its rows in soft panels (css/pp-cards-admin.css).
  var TONE = { warning: 'y', primary: 'b', secondary: 'b', success: 'g', error: 'p' };
  function section(id, icon, tone, title, sub, body, head){
    return '<section class="pc pc-' + (TONE[tone] || 'b') + ' st-sec" id="st-' + id + '" aria-labelledby="st-' + id + '-t"><div class="pc-top st-sec-top"><h3 class="pc-l" id="st-' + id + '-t">' + esc(title) + '</h3></div>' +
      (head ? '<div class="pc-h">' + head + '</div>' : '') + (sub && (head || !ph()) ? '<p class="pc-s">' + esc(sub) + '</p>' : '') + '<div class="pc-rows st-rows">' + body + '</div></section>';
  }
  // Phones and small tablets (under 1024px, js/page-hero.js): the blue hero with your profile, a sliding theme toggle,
  // switches with coloured icon tiles, and Sign out in red at the bottom. Laptops keep the layout below unchanged.
  function ph(){ return !!(window.hqHero && window.hqHero.phone && window.hqHero.phone()); }
  // Two tile icons the shared set doesn't have (Face ID, the bell list's speaker), drawn like the rest.
  var TILE = { face: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 10v.01M15 10v.01M9.5 15a3.5 3.5 0 0 0 5 0"/>',
    news: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>' };
  function tileIc(n){ return TILE[n] ? '<svg class="st-tsvg" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + TILE[n] + '</svg>' : ic(n, 21); }
  function tiled(html, icon, tone){ return ph() ? html.replace('<div class="st-row', '<div class="st-row has-tile').replace('<div class="st-row-l">', '<span class="st-tile is-' + tone + '" aria-hidden="true">' + tileIc(icon) + '</span><div class="st-row-l">') : html; }
  function initialsOf(n){ var p = String(n || '').trim().split(/\s+/).filter(Boolean); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function heroHtml(){
    if(!ph()) return '';
    var u = me(), st = S.staff || {}, name = st.display_name || u.username || 'You', title = st.title || ROLE_LABELS[role()] || 'Team member';
    var cls = 'st-hero' + (S.heroIn ? ' is-settled' : ''); S.heroIn = true;   // comes in once per visit, not on every re-render
    return window.hqHero({ icon: 'settings', title: 'Settings', sub: 'This device', cls: cls,
      body: '<div class="st-me"><span class="st-me-av" aria-hidden="true">' + esc(initialsOf(name)) + '</span><div class="st-me-t"><b>' + esc(name) + '</b><small>' + esc(title) + '</small></div>' +
        '<button type="button" class="st-me-edit" data-st-dir aria-label="Edit your profile in the Team Directory">Edit</button></div>' });
  }
  function row(label, help, control, extra){
    return '<div class="st-row' + (extra ? ' ' + extra : '') + '"><div class="st-row-l"><strong>' + label + '</strong>' + (help ? '<span>' + help + '</span>' : '') + '</div>' + (control ? '<div class="st-row-c">' + control + '</div>' : '') + '</div>';
  }

  function appearanceHtml(){
    var m = mode(), opts = [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['shop', 'Shop', 'trophy'], ['system', 'System', 'settings']];
    var idx = Math.max(0, opts.map(function(o){ return o[0]; }).indexOf(m)), slide = ph();
    if(slide) return section('look', 'sun', 'warning', 'Appearance', '',
      '<div class="fx-seg st-theme st-seg" data-i="' + idx + '" style="--i:' + idx + '" role="radiogroup" aria-label="Theme"><i class="st-thumb" aria-hidden="true"></i>' + opts.map(function(o){
        return '<button type="button" role="radio" aria-checked="' + (m === o[0]) + '" class="' + (m === o[0] ? 'on' : '') + '" data-st-theme="' + o[0] + '"><span>' + o[1] + '</span></button>';
      }).join('') + '</div><p class="st-applies">' + (m === 'shop' ? 'The shop TV’s look. Stays dark day and night.' : 'Applies on this device only.') + '</p>' + xmasRow());
    return section('look', 'sun', 'warning', 'Appearance', 'How Hero HQ looks on this device.',
      row('Theme', m === 'system' ? 'Follows your phone or computer’s setting.' : m === 'shop' ? 'The shop TV’s look. Stays dark day and night, on this device only.' : 'Applies on this device only.',
        '<div class="fx-seg st-theme' + (slide ? ' st-seg" data-i="' + idx + '" style="--i:' + idx : '') + '" role="radiogroup" aria-label="Theme">' + (slide ? '<i class="st-thumb" aria-hidden="true"></i>' : '') + opts.map(function(o){
          return '<button type="button" role="radio" aria-checked="' + (m === o[0]) + '" class="' + (m === o[0] ? 'on' : '') + '" data-st-theme="' + o[0] + '">' + ic(o[2], 18) + '<span>' + o[1] + '</span></button>';
        }).join('') + '</div>', 'is-stack') + xmasRow());
  }
  // Christmas theme (js/hq-xmas.js) sits on top of the theme above. The row shows only until it ends (Jan 5 2027).
  function xmasRow(){
    var x = window.hqXmas; if(!x || !x.inSeason) return '';
    var on = x.on();
    return row('Christmas theme', 'Garland, lights and holiday colors. Turns off on its own after Jan 5. On this device only.',
      '<button type="button" role="switch" class="sb-switch st-sw' + (on ? ' is-on' : '') + '" aria-checked="' + on + '" aria-label="Christmas theme on this device" data-st-xmas="' + (on ? 'off' : 'on') + '"><span></span></button>');
  }

  function pushHtml(){
    var p = S.push, pill, help, btn = '';
    if(!p){ pill = '<span class="fx-pill">Checking…</span>'; help = 'Time off decisions, @mentions and urgent notices.'; }
    else if(p.on){ pill = '<span class="fx-pill ok"><span class="d"></span>On</span>'; help = 'You get time off decisions, @mentions and urgent notices on this device, even when Hero HQ is closed.'; btn = '<button type="button" class="fx-btn" data-st-push="off">Turn off</button>'; }
    else if(p.needsHomeScreen){ pill = '<span class="fx-pill warn"><span class="d"></span>Off</span>'; help = 'On iPhone, add Hero HQ to your Home Screen first: tap Share, then “Add to Home Screen”, and open it from there.'; }
    else if(!p.supported){ pill = '<span class="fx-pill"><span class="d"></span>Not available</span>'; help = 'This browser can’t show phone notifications. You still see them under the bell.'; }
    else if(p.permission === 'denied'){ pill = '<span class="fx-pill bad"><span class="d"></span>Blocked</span>'; help = 'Notifications are blocked for Hero HQ. Allow them in this browser’s site settings, then come back here.'; }
    else { pill = '<span class="fx-pill"><span class="d"></span>Off</span>'; help = 'Turn them on to get time off decisions, @mentions and urgent notices on this device.'; btn = '<button type="button" class="fx-btn primary" data-st-push="on">' + ic('bell', 18) + 'Turn on</button>'; }
    var stack = 'is-stack-sm';
    if(ph()){
      // Phones: a sliding switch in place of the Turn on / Turn off button (same action). When it can't be turned on
      // here, the switch shows off and disabled, and the line under the title says why.
      pill = ''; stack = '';
      if(p && btn) help = 'Pop up even when Hero HQ is closed';
      else if(!p) help = 'Checking this device…';
      else if(p.needsHomeScreen) help = 'Add Hero HQ to your Home Screen first, then open it from there';
      else if(!p.supported) help = 'This browser can’t show them';
      else if(p.permission === 'denied') help = 'Blocked. Allow them in this browser’s site settings';
      btn = '<button type="button" role="switch" class="sb-switch st-sw' + (p && p.on ? ' is-on' : '') + '" aria-checked="' + !!(p && p.on) + '" aria-label="Phone notifications on this device"' + (p && btn ? ' data-st-push="' + (p.on ? 'off' : 'on') + '"' : ' disabled') + '><span></span></button>';
      return section('push', 'bell', 'primary', 'Notifications', '',
        tiled(row('Phone notifications', help, btn), 'bell', 'sky') +
        tiled(row('Under the bell', 'Everything shows in the list too', '<button type="button" class="st-go" data-st-bell aria-label="Open the list">' + ic('chevron-right', 20) + '</button>'), 'news', 'mint') +
        tiled(row('Number on the icon', badgeHelp(), '<button type="button" class="fx-btn" data-st-badge>Test</button>'), 'apps', 'peach'));
    }
    return section('push', 'bell', 'primary', 'Notifications', 'Phone notifications for this device.',
      tiled(row('Phone Notifications ' + pill, help, btn, stack), 'bell', 'sky') +
      tiled(row('In the app', 'Everything also shows under the bell at the top, on every device.', '<button type="button" class="fx-btn" data-st-bell>Open the list</button>', 'is-stack-sm'), 'apps', 'mint') +
      tiled(row('Number on the icon', badgeHelp(), '<button type="button" class="fx-btn" data-st-badge>Test</button>', 'is-stack-sm'), 'apps', 'peach'));
  }

  // "Number on the icon": puts a 3 on the Hero HQ icon so you can check your phone shows it, and says why not if it can't.
  function badgeHelp(){ return S.badgeMsg || 'Puts a 3 on the Hero HQ icon. Close the app to check it.'; }
  function testBadge(){
    var why = '';
    var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    var perm = typeof Notification === 'undefined' ? 'none' : Notification.permission;
    if(!('setAppBadge' in navigator)) why = standalone ? 'This phone can’t put numbers on the icon (needs iOS 16.4 or later).' : 'Open Hero HQ from its Home Screen icon, then try again.';
    else if(perm !== 'granted') why = 'Turn on phone notifications above first. The number needs them.';
    if(why){ S.badgeMsg = why; render(); snack(why, 'info'); return; }
    try{ if(navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'hh-badge', n: 3 }); }catch(e){}
    navigator.setAppBadge(3).then(function(){
      S.badgeMsg = 'Sent a 3 to the icon. Go to your Home Screen and look; it goes back to your real count when you return. No number? Check Settings › Notifications › Hero HQ › Badges, and that a Focus isn’t hiding badges.';
      render(); snack('Sent a 3 to the Hero HQ icon. Check your Home Screen.');
    }, function(e){ S.badgeMsg = 'Your phone refused it' + (e && e.name ? ' (' + e.name + ')' : '') + '.'; render(); snack(S.badgeMsg, 'error'); });
  }

  function signInHtml(){
    return section('signin', 'lock', 'secondary', 'Sign-In', 'How you get into Hero HQ.',
      (window.hqPasskey ? window.hqPasskey.settingsHtml(ph() ? function(l, h, c, x){
        // Phones: "Face ID" and the first part of the line under it ("On for this iPhone").
        var t = String(l).replace(/^Sign in with /i, ''); t = t.charAt(0).toUpperCase() + t.slice(1);
        return tiled(row(t, String(h || '').split(/[.:]/)[0], c, x), 'face', 'peach');
      } : row) : '') +
      (ph() ? tiled(row('Password', 'At least 8 characters', '<button type="button" class="st-go" data-st-pass aria-label="Change password">' + ic('chevron-right', 20) + '</button>'), 'key', 'butter')
        : row('Password', 'At least 8 characters. You stay signed in on this device.', '<button type="button" class="fx-btn" data-st-pass>' + ic('key', 18) + 'Change password</button>', 'is-stack-sm')));
  }

  function demoOn(){ return !!(document.body && document.body.classList.contains('hq-demo-on')) || /[?&]demo\b/.test(location.search); }
  function profileHtml(){
    var u = me(), st = S.staff || {}, admin = role() === 'admin', title = st.title || '';
    var titleCtl;
    if(!S.staffLoaded) titleCtl = '<span class="st-ro fx-muted">Loading…</span>';
    else if(admin) titleCtl = '<form class="st-title-form" data-st-title-form novalidate><input class="fx-input" id="st-title" maxlength="60" placeholder="e.g. Crew lead" value="' + esc(title) + '" aria-label="Job title"><button type="submit" class="fx-btn primary"' + (S.titleBusy ? ' disabled' : '') + '>' + (S.titleBusy ? 'Saving…' : 'Save') + '</button></form>';
    else titleCtl = '<span class="st-ro">' + (title ? esc(title) : '<span class="fx-muted">Not set</span>') + '</span>';
    return section('profile', 'user', 'success', 'Profile', 'How you show up to the team.',
      row('Name', '', '<span class="st-ro">' + esc(u.username || '') + '</span>', ph() ? 'st-dup' : '') +
      row('Email', '', '<span class="st-ro">' + esc(u.email || '—') + '</span>') +
      row('Role', '', '<span class="st-ro">' + esc(ROLE_LABELS[role()] || 'Team member') + '</span>', ph() ? 'st-dup' : '') +
      row('Job title', admin ? 'Shows in the Team Directory.' : 'Ask an admin to change this.', titleCtl, admin ? 'is-stack' : '') +
      // Laptops and tablets: Sign Out (Exit Demo in the demo) as the profile's last row, in view without scrolling and
      // clear of the demo banner. Phones have their own Sign Out button under the list.
      (ph() ? '' : row(demoOn() ? 'Exit demo' : 'Sign out', demoOn() ? 'Leave the demo for the sign-in page. Nothing you did here is kept.' : 'Signs you out of Hero HQ on this device.',
        '<button type="button" class="fx-btn st-signout-row" data-st-signout>' + ic('logout', 18) + (demoOn() ? 'Exit demo' : 'Sign out') + '</button>', 'is-stack-sm')) +
      (admin ? '' : '<p class="st-note">' + ic('info', 16) + '<span>To change your name, email or role, ask an admin. Your photo, phone and sizes are on your profile in the <button type="button" class="fx-link" data-st-dir>Team Directory</button>.</span></p>'));
  }

  function aboutHtml(){
    return section('about', 'info', 'primary', 'About', 'Hero HQ for Window Hero staff.',
      row('Version', 'New versions install on their own when the app opens. Get it now if someone told you about a fix.', '<span class="st-ver">' + esc(version()) + '</span>') +
      '<div class="st-row st-row-act"><button type="button" class="fx-btn" data-st-update' + (S.updating ? ' disabled' : '') + '>' + ic('refresh', 18) + (S.updating ? 'Getting the Latest…' : 'Get latest version') + '</button></div>');
  }

  // ---------- app errors (admins) ----------
  function ago(t){
    var s = Math.max(0, (Date.now() - t) / 1000);
    if(s < 90) return 'just now';
    if(s < 3600) return Math.round(s / 60) + ' min ago';
    if(s < 86400) return Math.round(s / 3600) + ' h ago';
    var d = Math.round(s / 86400); return d === 1 ? 'yesterday' : d + ' days ago';
  }
  function groupErrors(rows){
    var by = {}, out = [];
    (rows || []).forEach(function(r){
      var g = by[r.fingerprint];
      if(!g){ g = by[r.fingerprint] = { fp: r.fingerprint, message: r.message, count: 0, people: {}, last: 0, first: Infinity, latest: r, routes: {}, versions: {}, devices: {} }; out.push(g); }
      var t = Date.parse(r.last_at || r.created_at) || 0, c = Date.parse(r.created_at) || t;
      g.count += +r.count || 1;
      if(r.user_id) g.people[r.user_id] = 1;
      if(t > g.last){ g.last = t; g.latest = r; }
      if(c < g.first) g.first = c;
      if(r.route) g.routes[r.route] = 1;
      if(r.app_version) g.versions[r.app_version] = 1;
      if(r.device || r.ua) g.devices[[r.device, r.ua].filter(Boolean).join(', ')] = 1;
    });
    out.forEach(function(g){ g.nPeople = Object.keys(g.people).length; });
    return out.sort(function(a, b){ return b.count - a.count || b.last - a.last; });
  }
  function errorDetails(g){
    var r = g.latest || {};
    var ver = function(v){ return String(v).replace(/-materialm$/, ''); };
    return [
      'Hero HQ app error',
      'Message: ' + g.message,
      'Seen: ' + g.count + (g.count === 1 ? ' time' : ' times') + ', ' + g.nPeople + (g.nPeople === 1 ? ' person' : ' people'),
      'First seen: ' + new Date(g.first).toISOString(),
      'Last seen: ' + new Date(g.last).toISOString(),
      'Where: ' + (r.source ? r.source + (r.line ? ':' + r.line + (r.col ? ':' + r.col : '') : '') : 'unknown'),
      'Screens: ' + (Object.keys(g.routes).join(', ') || 'unknown'),
      'App versions: ' + (Object.keys(g.versions).map(ver).join(', ') || 'unknown'),
      'Devices: ' + (Object.keys(g.devices).join(' | ') || 'unknown'),
      'Role: ' + (r.role || 'unknown') + (r.standalone ? ', installed app' : ', browser'),
      'Fingerprint: ' + g.fp,
      r.stack ? 'Stack:\n' + r.stack : 'Stack: none'
    ].join('\n');
  }
  function errorsHtml(){
    if(role() !== 'admin') return '';
    var e = S.errs, body, head = '', sub = '';
    if(!e) body = '<p class="st-err-empty fx-muted">Loading…</p>';
    else if(e.error) body = '<p class="st-err-empty">Couldn’t load app errors. <button type="button" class="fx-link" data-st-err-reload>Try again</button></p>';
    else if(!e.groups.length){ body = ''; head = 'No app errors'; sub = 'Nothing went wrong on staff devices in the last 7 days.'; }
    else body = '<ul class="st-err-list">' + e.groups.map(function(g, i){
      var r = g.latest || {}, meta = [
        '<span class="st-err-n">' + g.count + (g.count === 1 ? ' time' : ' times') + '</span>',
        g.nPeople + (g.nPeople === 1 ? ' person' : ' people'),
        'last seen ' + ago(g.last),
        r.app_version ? 'v' + esc(String(r.app_version).replace(/-materialm$/, '')) : '',
        r.route ? esc(r.route) : ''
      ].filter(Boolean);
      return '<li class="st-err"><div class="st-err-l"><p class="st-err-msg" title="' + esc(g.message) + '">' + esc(g.message) + '</p><p class="st-err-meta">' + meta.join('<span aria-hidden="true">, </span>') + '</p></div>' +
        '<button type="button" class="fx-btn st-err-copy" data-st-err-copy="' + i + '">Copy details</button></li>';
    }).join('') + '</ul>';
    var total = e && e.groups ? e.groups.reduce(function(n, g){ return n + g.count; }, 0) : 0;
    if(total){ head = total + ' <small>' + (total === 1 ? 'error' : 'errors') + ' this week</small>'; sub = 'Problems Hero HQ hit on staff devices. Only admins see this.'; }
    else if(!head) sub = 'Problems Hero HQ hit on staff devices in the last 7 days. Only admins see this.';
    return section('errors', 'alert-triangle', 'error', 'App errors', sub, body, head);
  }

  // ServiceMinder (js/smjobs-setup.js): admins on the pilot list only; the section is '' for everyone else.
  function smHtml(){
    var b = window.hqSmSetup ? window.hqSmSetup.sectionHtml() : '';
    return b ? section('sm', 'calendar-event', 'secondary', 'ServiceMinder', 'Jobs copied from ServiceMinder. Hero HQ never changes anything there.', b) : '';
  }

  function reactOn(){ return document.documentElement.classList.contains('hq-rsettings'); }
  function changed(){ try{ document.dispatchEvent(new CustomEvent('hq:settings-changed')); }catch(e){} }
  function render(){
    if(reactOn()){ changed(); return; }
    var root = $('hq-settings'); if(!root) return;
    if(window.HQField) window.HQField.watch(root); else root.classList.add('fd');
    var focusId = document.activeElement && root.contains(document.activeElement) ? document.activeElement.getAttribute('data-st-theme') : null;
    if(ph()){
      // Phones: the mockup's order. Profile, About and App errors open from the version line under Sign out.
      root.innerHTML = heroHtml() + '<div class="st-list">' + appearanceHtml() + pushHtml() + signInHtml() + '</div>' +
        // Get the latest version is out in the open on phones and the Duo: it was buried under the version line.
        '<button type="button" class="st-update" data-st-update' + (S.updating ? ' disabled' : '') + '>' + ic('refresh', 20) + '<span>' + (S.updating ? 'Getting the latest…' : 'Get latest version') + '</span><small>' + esc(version()) + '</small></button>' +
        '<button type="button" class="st-signout" data-st-signout>' + ic('logout', 20) + 'Sign out</button>' +
        '<button type="button" class="st-verline" data-st-more aria-expanded="' + !!S.more + '" aria-controls="st-more">Hero HQ ' + esc(version()) + '<span>' + (S.more ? 'Hide details' : 'Profile, version and more') + '</span></button>' +
        '<div class="st-list" id="st-more"' + (S.more ? '' : ' hidden') + '>' + profileHtml() + aboutHtml() + errorsHtml() + smHtml() + '</div>';
    } else
    root.innerHTML = heroHtml() + '<div class="st-grid"><div class="st-col">' + appearanceHtml() + pushHtml() + signInHtml() + '</div><div class="st-col">' + profileHtml() + aboutHtml() + '</div></div>' + errorsHtml() + smHtml() +
      '';
    // The Quick button's card is React (src/quick): put its element back after each redraw.
    if(window.hqQuick && window.hqQuick.placeSettings) try{ window.hqQuick.placeSettings(root); }catch(e){}
    // The theme toggle's thumb slides from the last choice shown to the new one.
    var sg = root.querySelector('.st-seg');
    if(sg){ var to = +sg.getAttribute('data-i'); if(S.segShown != null && S.segShown !== to){ sg.style.setProperty('--i', S.segShown); void sg.offsetWidth; sg.style.setProperty('--i', to); } S.segShown = to; }
    if(focusId){ var f = root.querySelector('[data-st-theme="' + focusId + '"]'); if(f) f.focus(); }
  }

  // ---------- data ----------
  async function loadPush(){
    try{ S.push = window.hhNotify && window.hhNotify.status ? await window.hhNotify.status() : { supported: false }; }
    catch(e){ S.push = { supported: false }; }
    if(active() || reactOn()) render();
  }
  async function loadStaff(){
    var u = me(); if(!u.uid || !window.HubDB){ S.staffLoaded = true; return; }
    try{
      var res = await HubDB.client.from('hub_staff').select('title, display_name, email, role').eq('user_id', u.uid).maybeSingle();
      S.staff = (res && res.data) || {};
    }catch(e){ S.staff = {}; }
    S.staffLoaded = true;
    if(active() || reactOn()) render();
  }
  async function loadErrors(){
    if(role() !== 'admin' || !window.HubDB){ S.errs = null; return; }
    try{
      var since = new Date(Date.now() - 7 * 86400000).toISOString();
      var res = await HubDB.client.from('hub_client_errors')
        .select('fingerprint, message, source, line, col, stack, app_version, route, device, ua, role, standalone, count, user_id, created_at, last_at')
        .gte('last_at', since).order('last_at', { ascending: false }).limit(1000);
      if(res && res.error) throw res.error;
      S.errs = { groups: groupErrors((res && res.data) || []) };
    }catch(e){ S.errs = { error: true, groups: [] }; }
    if(active() || reactOn()) render();
  }
  function active(){ var s = $('settings'); return !!(s && s.classList.contains('active')); }
  function open(){ S.push = S.push || null; S.heroIn = false; render(); loadPush(); loadStaff(); loadErrors(); if(window.hqPasskey) window.hqPasskey.load(); if(window.hqSmSetup){ window.hqSmSetup.bind($('hq-settings')); window.hqSmSetup.load(); } }

  // ---------- actions ----------
  function passwordDialog(){
    var d = $('st-pass-dlg');
    if(!d){ d = document.createElement('div'); d.id = 'st-pass-dlg'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    var opener = document.activeElement;
    d.innerHTML = '<div class="sa-dialog-card st-pass-card" role="dialog" aria-modal="true" aria-labelledby="st-pass-t"><div class="sa-dialog-head"><h5 id="st-pass-t">Change password</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>' +
      '<form class="sa-dialog-body" novalidate><div class="field-row"><label class="field-label" for="st-pass1">New password</label><input class="field-input" id="st-pass1" type="password" autocomplete="new-password" minlength="8" required aria-describedby="st-pass-err"></div>' +
      '<div class="field-row"><label class="field-label" for="st-pass2">Type it again</label><input class="field-input" id="st-pass2" type="password" autocomplete="new-password" minlength="8" required aria-describedby="st-pass-err"></div>' +
      '<p class="sa-err hq-field-hint is-error" id="st-pass-err" role="alert" hidden></p>' +
      '<div class="fo-dialog-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary">Save password</button></div></form></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    d.querySelector('form').onsubmit = async function(e){
      e.preventDefault();
      var a = $('st-pass1').value, b = $('st-pass2').value, er = $('st-pass-err'), btn = d.querySelector('[type=submit]');
      var fail = function(m, f){ er.textContent = m; er.hidden = false; if(f){ f.setAttribute('aria-invalid', 'true'); f.focus(); } };
      er.hidden = true; $('st-pass1').removeAttribute('aria-invalid'); $('st-pass2').removeAttribute('aria-invalid');
      if(a.length < 8) return fail('Use at least 8 characters.', $('st-pass1'));
      if(a !== b) return fail('The two passwords don’t match.', $('st-pass2'));
      btn.disabled = true; btn.textContent = 'Saving…';
      try{ await HubDB.setPassword(a); close(); toast('Password changed'); }
      catch(x){ btn.disabled = false; btn.textContent = 'Save password'; fail('Couldn’t save that password: ' + ((x && x.message) || 'try again') + '.'); }
    };
    if(window.hqPwMeter) window.hqPwMeter($('st-pass1'));   // strength bar and rules under the new password
    ['st-pass1', 'st-pass2'].forEach(function(id){ $(id).addEventListener('input', function(){ this.removeAttribute('aria-invalid'); }); });
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var f = $('st-pass1'); if(f) f.focus(); }, 50);
  }

  function copyError(b){
    var g = S.errs && S.errs.groups && S.errs.groups[+b.getAttribute('data-st-err-copy')]; if(!g) return;
    var text = errorDetails(g);
    var done = function(){ b.textContent = 'Copied'; setTimeout(function(){ b.textContent = 'Copy details'; }, 1600); };
    var fallback = function(){
      try{ var t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); var ok = document.execCommand('copy'); t.remove(); if(ok) done(); else toast('Couldn’t copy. Try again.', false); }
      catch(e){ toast('Couldn’t copy. Try again.', false); }
    };
    try{ if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback(); }catch(e){ fallback(); }
  }

  // value: the new title (the React page passes it); the legacy page reads its own field.
  async function saveTitle(value){
    if(role() !== 'admin' || S.titleBusy) return false;
    var v = String((value != null ? value : ($('st-title') || {}).value) || '').trim().slice(0, 60);
    if(v === String((S.staff || {}).title || '')){ toast('Job title saved'); return true; }
    S.titleBusy = true; render();
    var ok = true;
    try{ await HubDB.updateStaff(me().uid, { title: v || null }); S.staff = Object.assign({}, S.staff, { title: v }); toast('Job title saved'); }
    catch(e){ ok = false; toast('Couldn’t save your job title: ' + ((e && e.message) || 'try again'), false); }
    S.titleBusy = false; render();
    return ok;
  }

  // Ask the service worker for the newest release; when one is waiting, switch to it, then reload either way.
  async function getLatest(){
    if(S.updating) return;
    // The demo lives only in this page: a reload would wipe everything tried so far, so it says so and stays put.
    if(window.HQDemo){ snack('Not Available in the Demo. The demo always runs the latest version.', 'info'); return; }
    S.updating = true; render();
    var reload = function(){ try{ location.reload(); }catch(e){} };
    try{
      var reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if(reg){
        try{ await reg.update(); }catch(e){}
        var w = reg.waiting || reg.installing;
        if(w){
          await new Promise(function(done){
            var t = setTimeout(done, 6000);
            var onState = function(){ if(w.state === 'installed' && w === reg.installing) w.postMessage({ type: 'HERO_HUB_SKIP_WAITING' }); if(w.state === 'activated' || w.state === 'redundant'){ clearTimeout(t); done(); } };
            w.addEventListener('statechange', onState);
            if(w.state === 'installed') w.postMessage({ type: 'HERO_HUB_SKIP_WAITING' });
          });
        }
      }
    }catch(e){}
    reload();
  }

  document.addEventListener('click', function(e){
    var root = $('hq-settings'); if(!root || !root.contains(e.target)) return;
    var b = e.target.closest('button'); if(!b) return;
    if(b.hasAttribute('data-st-xmas')){ if(window.hqXmas) window.hqXmas.set(b.getAttribute('data-st-xmas') === 'on'); render(); return; }
    if(b.hasAttribute('data-st-theme')){ S.pick = b.getAttribute('data-st-theme'); var pt = { x: e.clientX || 0, y: e.clientY || 0 }; render(); if(window.hhSetThemeMode) window.hhSetThemeMode(S.pick, pt.x || pt.y ? pt : null); clearTimeout(S.pickT); S.pickT = setTimeout(function(){ S.pick = null; if(active() || reactOn()) render(); }, 900); return; }
    if(b.hasAttribute('data-st-push')){
      if(!window.hhNotify) return;
      b.disabled = true;
      if(b.classList.contains('sb-switch')){ b.classList.toggle('is-on', b.getAttribute('data-st-push') === 'on'); b.setAttribute('aria-busy', 'true'); }
      else b.textContent = b.getAttribute('data-st-push') === 'on' ? 'Turning on…' : 'Turning off…';
      (b.getAttribute('data-st-push') === 'on' ? window.hhNotify.enable() : window.hhNotify.disable()).then(loadPush, loadPush);
      return;
    }
    if(b.hasAttribute('data-st-badge')){ testBadge(); return; }
    if(b.hasAttribute('data-st-bell')){ if(window.hhNotify){ e.stopPropagation(); window.hhNotify.open(); } return; }
    if(b.hasAttribute('data-st-pass')){ passwordDialog(); return; }
    if(b.hasAttribute('data-st-update')){ getLatest(); return; }
    if(b.hasAttribute('data-st-dir')){ window.goTo('profiles'); return; }
    if(b.hasAttribute('data-st-more')){ S.more = !S.more; render(); if(S.more){ var mo = $('st-more'); if(mo && mo.scrollIntoView) mo.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } return; }
    if(b.hasAttribute('data-st-signout')){ if(typeof window.authSignOut === 'function') window.authSignOut(); return; }
    if(b.hasAttribute('data-st-err-reload')){ S.errs = null; render(); loadErrors(); return; }
    if(b.hasAttribute('data-st-err-copy')){ copyError(b); return; }
  });
  document.addEventListener('submit', function(e){ if(e.target && e.target.matches && e.target.matches('[data-st-title-form]')){ e.preventDefault(); saveTitle(); } });

  // ---------- data for the React page (src/settings) ----------
  // state() is a fresh copy each time something changed, so the page can compare it.
  var snap = null;
  document.addEventListener('hq:settings-changed', function(){ snap = null; });
  window.hqSettings = {
    state: function(){ return snap || (snap = { staff: S.staff, staffLoaded: S.staffLoaded, push: S.push, titleBusy: S.titleBusy, updating: S.updating, errs: S.errs, badgeMsg: S.badgeMsg || '' }); },
    open: open,
    version: version,
    roleLabel: function(r){ return ROLE_LABELS[String(r || '').toLowerCase()] || 'Team member'; },
    demo: demoOn,
    saveTitle: saveTitle,
    getLatest: getLatest,
    testBadge: testBadge,
    badgeHelp: badgeHelp,
    // on: true / false. Resolves once the device answered and the status is read again.
    push: function(on){ if(!window.hhNotify) return Promise.resolve(); return (on ? window.hhNotify.enable() : window.hhNotify.disable()).then(loadPush, loadPush); },
    openBell: function(){ if(window.hhNotify && window.hhNotify.open) window.hhNotify.open(); },
    setPassword: function(p){ return HubDB.setPassword(p); },
    reloadErrors: function(){ S.errs = null; render(); return loadErrors(); },
    errorDetails: errorDetails,
    ago: ago,
    signOut: function(){ if(typeof window.authSignOut === 'function') window.authSignOut(); }
  };
  document.addEventListener('hh-theme-change', function(){ if(active() || reactOn()) render(); });
  document.addEventListener('hq-xmas-change', function(){ if(active() || reactOn()) render(); });
  document.addEventListener('hh-notify-change', function(){ if(active()) loadPush(); });
  document.addEventListener('hq-sm-setup-change', function(){ if(active() || reactOn()) render(); });
  document.addEventListener('hq-passkey-change', function(){ if(active() || reactOn()) render(); });
  // Crossing 1024px swaps the phone layout (hero, switches) for the laptop one and back.
  if(window.matchMedia){ var mq = window.matchMedia('(max-width: 1023px)'), onMq = function(){ if(active() || reactOn()) render(); }; if(mq.addEventListener) mq.addEventListener('change', onMq); else if(mq.addListener) mq.addListener(onMq); }

  // Open: render whenever the Settings screen becomes the active one, however it was reached.
  function watch(){
    var s = $('settings'); if(!s || s.__stWatch) return; s.__stWatch = 1;
    var was = s.classList.contains('active');
    new MutationObserver(function(){ var now = s.classList.contains('active'); if(now && !was) open(); was = now; }).observe(s, { attributes: true, attributeFilter: ['class'] });
    if(was) open();
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
