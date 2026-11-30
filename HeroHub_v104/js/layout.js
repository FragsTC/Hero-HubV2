// Hero Hub layout, after the MaterialM admin template: light/dark theme, the sidebar (fixed on wide screens, a
// slide-in drawer opened from the top bar's menu button on phones and tablets), the top bar
// (theme, announcements, account menu), a breadcrumb on every tool screen, and a two-panel Team Chat (channels on
// the left, the conversation on the right). All styling is in css/materialm.css.
(function(){
  'use strict';
  var icon = function(n, s){ return window.hhIcon ? window.hhIcon(n, s) : ''; };
  var esc = window.hhEsc || function(v){ return String(v == null ? '' : v); };
  function me(){ return window.authUser || null; }
  function signedIn(){ return !!me() && document.body.classList.contains('hub-authenticated'); }
  function desktop(){ return window.innerWidth >= 1180; }
  function initials(name){ return String(name || '?').trim().split(/\s+/).slice(0, 2).map(function(p){ return p[0] || ''; }).join('').toUpperCase() || '?'; }
  var ROLE_LABELS = { admin: 'Administrator', manager: 'Manager', sales: 'Sales', field: 'Field Tech' };

  // ---------- theme (light unless the person picked dark) ----------
  function theme(){ return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
  function applyTheme(mode){
    mode = mode === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    document.documentElement.style.colorScheme = mode;
    try{ localStorage.setItem('hh-theme', mode); }catch(e){}
    paintTopbar();
  }
  window.hhApplyTheme = applyTheme;
  window.hhToggleTheme = function(){ applyTheme(theme() === 'dark' ? 'light' : 'dark'); };

  // ---------- sidebar ----------
  var NAV = [
    ['Home', [['home', 'home', 'Dashboard', 'home']]],
    ['Apps', [['chat', 'teamchat', 'Team Chat', 'messages'], ['operations', 'timeoff', 'Time Off', 'calendar-event'], ['chat', 'announcements', 'Announcements', 'speakerphone']]],
    ['Operations', [['operations', 'assets', 'Assets', 'tool'], ['operations', 'truckinspect', 'Truck Inspection', 'truck'], ['tools', 'pwlog', 'PW Hours Log', 'clock-hour-4']]],
    ['Team', [['operations', 'profiles', 'Employee Profiles', 'users'], ['operations', 'leaderboard', 'Leaderboard', 'trophy']]],
    ['Sales', [['tools', 'heroclub', 'Hero Club', 'star'], ['tools', 'pricing', 'Pricing Calculator', 'calculator'], ['tools', 'commercial', 'Commercial Quote', 'building-skyscraper'], ['tools', 'touchup', 'Touch-Up Calculator', 'brush']]],
    ['Admin', [['admin', 'admin', 'Admin Panel', 'settings']]]
  ];
  function ensureDesktopShell(){
    var side = document.getElementById('hh-desktop-sidebar');
    var wide = desktop() && signedIn();
    document.body.classList.toggle('hh-desktop-ui', wide);
    if(!signedIn()){ if(side){ side.hidden = true; closeDrawer(true); } return; }
    if(!side){
      side = document.createElement('aside'); side.id = 'hh-desktop-sidebar'; side.className = 'm-sidebar'; side.setAttribute('aria-label', 'Main menu');
      // MaterialM's two-part sidebar: an icon rail (logo, one button per menu section, the signed-in person) and the menu panel.
      var RAIL_ICONS = { Home: 'home', Apps: 'apps', Operations: 'tool', Team: 'users', Sales: 'calculator', Admin: 'settings' };
      var html = '<div class="m-rail"><a class="m-rail-logo m-brand" href="#" aria-label="Hero Hub dashboard"><img src="assets/hero-hub-sidebar-icon.jpeg" alt=""></a><div class="m-rail-list">';
      NAV.forEach(function(group, i){ html += '<button type="button" class="m-rail-btn' + (i ? '' : ' is-active') + '" data-rail="' + group[0] + '" aria-label="' + group[0] + ' menu" title="' + group[0] + '">' + icon(RAIL_ICONS[group[0]] || 'apps', 25) + '</button>'; });
      html += '</div><div class="m-rail-user"><button type="button" class="m-account-btn" id="m-side-account" aria-label="Account"><span class="m-avatar" id="hh-side-avatar"></span></button></div></div>' +
        '<div class="m-panel"><div class="m-panel-head"><button type="button" class="m-icon-btn m-drawer-close" id="m-drawer-close" aria-label="Close menu">' + icon('x', 22) + '</button></div><nav class="hh-desktop-nav">';
      NAV.forEach(function(group){
        html += '<div class="m-nav-label" data-section="' + group[0] + '">' + group[0] + '</div>';
        group[1].forEach(function(it){
          html += '<button type="button" data-desk-tab="' + it[0] + '" data-go="' + it[1] + '"><span class="hh-desktop-icon">' + icon(it[3], 18) + '</span><span>' + it[2] + '</span></button>';
        });
      });
      html += '</nav></div>';
      side.innerHTML = html;
      document.body.appendChild(side);
      var back = document.createElement('div'); back.id = 'm-drawer-backdrop'; back.className = 'm-drawer-backdrop'; back.hidden = true;
      back.onclick = function(){ closeDrawer(); };
      document.body.appendChild(back);
      side.querySelector('.m-brand').onclick = function(e){ e.preventDefault(); closeDrawer(true); goHome(); };
      document.getElementById('m-drawer-close').onclick = function(){ closeDrawer(); };
      document.getElementById('m-side-account').onclick = function(e){ e.stopPropagation(); closeDrawer(true); var b = document.getElementById('m-account-btn'); if(b) b.click(); };
      side.querySelectorAll('.m-rail-btn').forEach(function(rb){
        rb.onclick = function(){
          if(desktop() && document.body.classList.contains('m-mini')) setMini(false);
          side.querySelectorAll('.m-rail-btn').forEach(function(x){ x.classList.toggle('is-active', x === rb); });
          var lab = side.querySelector('.m-nav-label[data-section="' + rb.getAttribute('data-rail') + '"]');
          if(lab) lab.scrollIntoView({ block: 'start', behavior: 'smooth' });
        };
      });
      side.querySelectorAll('button[data-go]').forEach(function(btn){
        btn.addEventListener('click', function(){
          var go = btn.getAttribute('data-go');
          closeDrawer(true);
          if(go === 'home') goHome(); else if(typeof window.goTo === 'function') window.goTo(go);
        });
      });
      side.addEventListener('keydown', function(e){
        if(e.key === 'Escape') closeDrawer();
        if(e.key === 'Tab' && side.classList.contains('is-open')){
          // Keep focus inside the open drawer.
          var f = Array.prototype.filter.call(side.querySelectorAll('a, button'), function(el){ return el.offsetParent !== null; });
          if(!f.length) return;
          if(e.shiftKey && document.activeElement === f[0]){ e.preventDefault(); f[f.length - 1].focus(); }
          else if(!e.shiftKey && document.activeElement === f[f.length - 1]){ e.preventDefault(); f[0].focus(); }
        }
      });
      if(typeof hubApplyRoleTabs === 'function') try{ hubApplyRoleTabs(); }catch(e){}
    }
    side.hidden = false;
    side.classList.toggle('m-drawer', !wide);
    if(wide){ closeDrawer(true); side.inert = false; side.removeAttribute('aria-hidden'); }
    else if(!side.classList.contains('is-open')){ side.inert = true; side.setAttribute('aria-hidden', 'true'); }
  }
  // ---------- the drawer (phones and tablets) ----------
  function openDrawer(){
    var side = document.getElementById('hh-desktop-sidebar'), back = document.getElementById('m-drawer-backdrop'), btn = document.getElementById('m-menu-btn');
    if(!side || desktop()) return;
    side.inert = false; side.removeAttribute('aria-hidden');
    back.hidden = false;
    requestAnimationFrame(function(){ side.classList.add('is-open'); back.classList.add('is-open'); });
    document.body.classList.add('m-drawer-open');
    if(btn) btn.setAttribute('aria-expanded', 'true');
    var first = side.querySelector('button[data-go].active') || side.querySelector('button[data-go]');
    setTimeout(function(){ if(first) first.focus(); }, 60);
  }
  function closeDrawer(silent){
    var side = document.getElementById('hh-desktop-sidebar'), back = document.getElementById('m-drawer-backdrop'), btn = document.getElementById('m-menu-btn');
    if(!side || !side.classList.contains('is-open')){ document.body.classList.remove('m-drawer-open'); return; }
    side.classList.remove('is-open');
    if(back){ back.classList.remove('is-open'); setTimeout(function(){ if(!back.classList.contains('is-open')) back.hidden = true; }, 260); }
    document.body.classList.remove('m-drawer-open');
    if(!desktop()){ side.inert = true; side.setAttribute('aria-hidden', 'true'); }
    if(btn){ btn.setAttribute('aria-expanded', 'false'); if(!silent) btn.focus(); }
  }
  window.hhOpenMenu = openDrawer; window.hhCloseMenu = closeDrawer;
  function setMini(on){
    document.body.classList.toggle('m-mini', !!on);
    try{ localStorage.setItem('hh-mini-sidebar', on ? '1' : '0'); }catch(e){}
    var btn = document.getElementById('m-menu-btn');
    if(btn && desktop()){ btn.setAttribute('aria-expanded', on ? 'false' : 'true'); btn.setAttribute('aria-label', on ? 'Show menu' : 'Hide menu'); }
  }
  try{ if(localStorage.getItem('hh-mini-sidebar') === '1') document.body.classList.add('m-mini'); }catch(e){}
  window.ensureDesktopShell = ensureDesktopShell;
  function goHome(){ if(typeof hubSwitchTab === 'function') hubSwitchTab('home'); else window.goTo('home'); }

  // ---------- top bar ----------
  function buildTopbar(){
    var bar = document.getElementById('m-topbar');
    if(!signedIn()){ if(bar) bar.hidden = true; document.body.classList.remove('m-topbar-on'); return; }
    if(!bar){
      bar = document.createElement('header'); bar.id = 'm-topbar'; bar.className = 'm-topbar';
      bar.innerHTML =
        '<button type="button" class="m-icon-btn m-menu-btn" id="m-menu-btn" aria-label="Open menu" aria-controls="hh-desktop-sidebar" aria-expanded="false">' + icon('menu-2', 24) + '</button>' +
        '<a class="m-topbar-brand" href="#" aria-label="Hero Hub home"><img src="assets/hero-hub-sidebar-icon.jpeg" alt=""><span>Hero Hub</span></a>' +
        '<div class="m-topbar-right">' +
          '<button type="button" class="m-icon-btn" id="m-theme-btn"></button>' +
          '<button type="button" class="m-icon-btn" id="m-bell-top" aria-label="Announcements">' + icon('bell', 22) + '</button>' +
          '<div class="m-account"><button type="button" class="m-account-btn" id="m-account-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Account"><span class="m-avatar" id="m-account-initials"></span></button>' +
            '<div class="m-menu" id="m-account-menu" role="menu" hidden>' +
              '<div class="m-menu-title">User Profile</div>' +
              '<div class="m-menu-head"><span class="m-avatar is-xl" id="m-menu-initials"></span><div><strong id="m-menu-name"></strong><span id="m-menu-role"></span><span class="m-menu-mail">' + icon('mail', 18) + '<span id="m-menu-meta"></span></span></div></div>' +
              '<button type="button" role="menuitem" data-go="profiles"><span class="m-menu-ic">' + icon('users', 24) + '</span><span class="m-menu-item-text"><strong>Team directory</strong><span>Everyone\'s contact details</span></span></button>' +
              '<button type="button" role="menuitem" id="m-menu-theme"></button>' +
              '<button type="button" role="menuitem" class="m-menu-logout" id="m-menu-signout">Logout</button>' +
              '<p class="m-menu-credit">Icons: Solar by 480 Design, CC BY 4.0</p>' +
            '</div></div>' +
        '</div>';
      document.body.appendChild(bar);
      bar.querySelector('.m-topbar-brand').onclick = function(e){ e.preventDefault(); goHome(); };
      // Wide screens: the menu button folds the menu panel away and leaves the icon rail (the template's mini sidebar).
      // Phones and tablets: it opens the drawer.
      document.getElementById('m-menu-btn').onclick = function(){
        if(desktop()){ setMini(!document.body.classList.contains('m-mini')); return; }
        var side = document.getElementById('hh-desktop-sidebar'); if(side && side.classList.contains('is-open')) closeDrawer(); else openDrawer();
      };
      document.getElementById('m-theme-btn').onclick = window.hhToggleTheme;
      document.getElementById('m-menu-theme').onclick = function(){ closeMenu(); window.hhToggleTheme(); };
      document.getElementById('m-bell-top').onclick = function(){ window.goTo('announcements'); };
      document.getElementById('m-menu-signout').onclick = function(){ closeMenu(); if(typeof authSignOut === 'function') authSignOut(); };
      bar.querySelector('[data-go="profiles"]').onclick = function(){ closeMenu(); window.goTo('profiles'); };
      var btn = document.getElementById('m-account-btn'), menu = document.getElementById('m-account-menu');
      btn.onclick = function(e){ e.stopPropagation(); var open = menu.hidden; menu.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false'); };
      document.addEventListener('click', function(e){ if(!menu.hidden && !menu.contains(e.target)) closeMenu(); });
      document.addEventListener('keydown', function(e){ if(e.key === 'Escape'){ closeMenu(); closeDrawer(); } });
    }
    bar.hidden = false;
    document.body.classList.add('m-topbar-on');
    if(desktop()){ var mb = document.getElementById('m-menu-btn'), mini = document.body.classList.contains('m-mini'); if(mb){ mb.setAttribute('aria-expanded', mini ? 'false' : 'true'); mb.setAttribute('aria-label', mini ? 'Show menu' : 'Hide menu'); } }
    paintTopbar();
  }
  function closeMenu(){ var m = document.getElementById('m-account-menu'), b = document.getElementById('m-account-btn'); if(m) m.hidden = true; if(b) b.setAttribute('aria-expanded', 'false'); }
  function paintTopbar(){
    var u = me(); if(!u) return;
    var dark = theme() === 'dark';
    var tb = document.getElementById('m-theme-btn');
    if(tb){ tb.innerHTML = icon(dark ? 'sun' : 'moon', 22); tb.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode'); }
    var mt = document.getElementById('m-menu-theme'); if(mt) mt.innerHTML = '<span class="m-menu-ic is-secondary">' + icon(dark ? 'sun' : 'moon', 24) + '</span><span class="m-menu-item-text"><strong>' + (dark ? 'Light mode' : 'Dark mode') + '</strong><span>Switch the colour theme</span></span>';
    ['m-account-initials', 'm-menu-initials'].forEach(function(id){ var e = document.getElementById(id); if(e) e.textContent = initials(u.username); });
    var n = document.getElementById('m-menu-name'); if(n) n.textContent = u.username;
    var m = document.getElementById('m-menu-meta'); if(m) m.textContent = u.email || '';
    var r = document.getElementById('m-menu-role'); if(r) r.textContent = ROLE_LABELS[u.role] || '';
    var items = window.annItems || [], last = parseInt(localStorage.getItem('wh-ann-last') || '0', 10);
    var unread = items.filter(function(a){ return (a.ts || 0) > last; }).length;
    var bell = document.getElementById('m-bell-top');
    if(bell){
      var dot = bell.querySelector('.m-dot');
      if(unread && !dot){ dot = document.createElement('span'); dot.className = 'm-dot'; bell.appendChild(dot); }
      if(!unread && dot) dot.remove();
      bell.setAttribute('aria-label', unread ? unread + ' unread announcement' + (unread === 1 ? '' : 's') : 'Announcements');
    }
  }

  // ---------- page header: title on the left, breadcrumb on the right ----------
  function buildBreadcrumbs(){
    document.querySelectorAll('.tool-screen .tool-topbar').forEach(function(bar){
      var title = bar.querySelector('.m-static-title');
      if(!title && bar.closest('#teamchat')){
        title = document.createElement('span'); title.className = 'tool-topbar-name m-static-title'; title.textContent = 'Team Chat';
        bar.insertBefore(title, bar.querySelector('#tc-header-ch'));
      }
      title = title || bar.querySelector('.tool-topbar-name');
      if(!title) return;
      var label = title.textContent.replace(/^\W+\s*/, '');
      var here = bar.querySelector('.m-crumb-here');
      if(here){ here.textContent = label; return; }
      var crumbs = document.createElement('nav'); crumbs.className = 'm-crumbs'; crumbs.setAttribute('aria-label', 'Breadcrumb');
      crumbs.innerHTML = '<a href="#" aria-label="Dashboard">' + icon('home', 18) + '</a><span aria-hidden="true">/</span><span class="m-crumb-here" aria-current="page"></span>';
      crumbs.querySelector('a').onclick = function(e){ e.preventDefault(); goHome(); };
      crumbs.querySelector('.m-crumb-here').textContent = label;
      bar.appendChild(crumbs);
    });
  }

  // ---------- dashboard stat cards: tinted icon chips ----------
  function paintStatCards(){
    var tones = ['is-error', 'is-secondary', 'is-success', 'is-primary'], icons = ['alert-triangle', 'check', 'tool', 'calendar-event'];
    document.querySelectorAll('#employee-dashboard .ed-card').forEach(function(card, i){
      if(card.dataset.mTone) return;
      card.dataset.mTone = tones[i % 4]; card.classList.add('m-pastel', tones[i % 4]);
      var chip = document.createElement('span'); chip.className = 'm-pastel-icon'; chip.innerHTML = icon(icons[i % 4], 22);
      card.insertBefore(chip, card.firstChild);
    });
  }

  // ---------- Team Chat: channel list beside the conversation ----------
  function buildChatList(){
    var root = document.getElementById('teamchat'); if(!root) return;
    var list = document.getElementById('m-tc-list');
    if(!list){
      root.classList.add('m-chat');
      var body = document.createElement('div'); body.className = 'm-chat-body';
      list = document.createElement('aside'); list.id = 'm-tc-list'; list.className = 'm-chat-list'; list.setAttribute('aria-label', 'Channels');
      var pane = document.createElement('section'); pane.className = 'm-chat-pane';
      var bar = root.querySelector('.tool-topbar');
      Array.prototype.slice.call(root.children).forEach(function(el){ if(el !== bar) pane.appendChild(el); });
      var paneHead = document.createElement('div'); paneHead.className = 'm-chat-pane-head';
      paneHead.innerHTML = '<button type="button" class="m-icon-btn m-chat-back" aria-label="Back to channels">' + icon('chevron-left', 22) + '</button><span class="m-chat-av m-chat-av-dot" id="m-chat-ch-icon"></span><div><strong id="m-chat-ch-name"></strong><span id="m-chat-ch-sub"></span></div>';
      paneHead.querySelector('.m-chat-back').onclick = function(){ root.classList.remove('m-chat-reading'); };
      var emo = document.getElementById('tc-emoji-btn'); if(emo) emo.innerHTML = icon('mood-smile', 24);
      pane.insertBefore(paneHead, pane.firstChild);
      body.appendChild(list); body.appendChild(pane); root.appendChild(body);
    }
    paintChatList();
  }
  function lastMsg(id){ var m = (window.tcMessages || {})[id] || []; return m[m.length - 1]; }
  function ago(ts){ if(!ts) return ''; var s = Math.round((Date.now() - ts) / 1000); if(s < 60) return 'now'; var m = Math.round(s / 60); if(m < 60) return m + (m === 1 ? ' minute' : ' minutes'); var h = Math.round(m / 60); if(h < 24) return h + (h === 1 ? ' hour' : ' hours'); var d = Math.round(h / 24); return d + (d === 1 ? ' day' : ' days'); }
  var CH_ICONS = { general: 'chat', jobs: 'tool', scheduling: 'calendar-event', sales: 'calculator', touchup: 'brush', supplies: 'apps', settings: 'settings' };
  var CH_TONES = { general: 'is-primary', jobs: 'is-success', scheduling: 'is-secondary', sales: 'is-warning', touchup: 'is-error', supplies: 'is-primary', settings: 'is-secondary' };
  function paintChatList(){
    var list = document.getElementById('m-tc-list'); if(!list) return;
    var chans = (window.TC_CHANNELS_REF || []).filter(function(c){ return !c.isSettings; });
    var active = (document.getElementById('tc-dropdown-label') || {}).textContent || '';
    var u = me();
    // ChatProfile + search + ChatListing, after the template's chats app.
    var q = (list.__q || '').toLowerCase();
    var html = '<div class="m-chat-me"><span class="m-avatar is-54 m-chat-av-dot">' + esc(initials(u && u.username)) + '</span><div><strong>' + esc(u ? u.username : '') + '</strong><span>' + esc(ROLE_LABELS[u && u.role] || '') + '</span></div></div>' +
      '<div class="m-chat-search"><input type="search" id="m-tc-search" placeholder="Search channels" aria-label="Search channels and messages" value="' + esc(list.__q || '') + '">' + icon('search', 20) + '</div><ul>';
    chans.forEach(function(c){
      var m = lastMsg(c.id), isActive = active.indexOf(c.label) >= 0;
      if(q && (c.label + ' ' + (m ? m.sender + ' ' + m.text : '')).toLowerCase().indexOf(q) < 0) return;
      var seen = (window.tcLastSeen || {})[c.id] || 0;
      var unread = isActive ? 0 : ((window.tcMessages || {})[c.id] || []).filter(function(x){ return x.ts > seen && x.sender !== (u && u.username); }).length;
      html += '<li><button type="button" data-ch="' + esc(c.id) + '" class="' + (isActive ? 'is-active' : '') + '"' + (isActive ? ' aria-current="true"' : '') + '>' +
        '<span class="m-chat-av ' + (CH_TONES[c.id] || 'is-primary') + '">' + icon(CH_ICONS[c.id] || 'messages', 20) + '</span>' +
        '<span class="m-chat-li-main"><strong>' + esc(c.label) + '</strong><span>' + (m ? esc(m.sender + ': ' + m.text) : 'No messages yet') + '</span></span>' +
        '<span class="m-chat-li-meta"><time>' + (m ? ago(m.ts) : '') + '</time>' + (unread ? '<b>' + unread + '</b>' : '') + '</span></button></li>';
    });
    html += '</ul>';
    if(list.__html !== html){ var focused = document.activeElement && document.activeElement.id === 'm-tc-search'; list.innerHTML = html; list.__html = html;
      var sb = document.getElementById('m-tc-search'); if(sb){ sb.oninput = function(){ list.__q = sb.value; paintChatList(); }; if(focused){ sb.focus(); sb.setSelectionRange(sb.value.length, sb.value.length); } }
      list.querySelectorAll('button[data-ch]').forEach(function(b){ b.onclick = function(){ if(window._tcSetCh) window._tcSetCh(b.getAttribute('data-ch')); document.getElementById('teamchat').classList.add('m-chat-reading'); setTimeout(paintChatList, 50); }; }); }
    var cur = chans.filter(function(c){ return active.indexOf(c.label) >= 0; })[0] || chans[0];
    if(cur){
      var ic = document.getElementById('m-chat-ch-icon'); if(ic){ ic.className = 'm-chat-av m-chat-av-dot ' + (CH_TONES[cur.id] || 'is-primary'); ic.innerHTML = icon(CH_ICONS[cur.id] || 'messages', 20); }
      var nm = document.getElementById('m-chat-ch-name'); if(nm) nm.textContent = cur.label;
      var sub = document.getElementById('m-chat-ch-sub'), on = document.getElementById('tc-online-count'); if(sub && on) sub.textContent = on.textContent.toLowerCase();
    }
  }

  window.hhPaintChatList = function(){ try{ paintChatList(); }catch(e){} };

  // The sidebar highlights the screen that is showing, however it was opened.
  function markNav(){
    var side = document.getElementById('hh-desktop-sidebar'); if(!side) return;
    var cur = document.querySelector('.screen.active'); var id = cur ? cur.id : 'home';
    side.querySelectorAll('button[data-go]').forEach(function(b){
      var on = b.getAttribute('data-go') === id;
      b.classList.toggle('active', on);
      if(on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }

  // ---------- wiring ----------
  function tick(){ ensureDesktopShell(); buildTopbar(); buildBreadcrumbs(); markNav(); if(me()){ paintStatCards(); buildChatList(); } }
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(tick, 300); setTimeout(tick, 1500); };
  document.addEventListener('DOMContentLoaded', function(){ applyTheme(theme()); setTimeout(tick, 600); });
  if(document.readyState !== 'loading') setTimeout(tick, 600);
  setInterval(function(){ if(me()){ paintTopbar(); paintChatList(); paintStatCards(); buildBreadcrumbs(); markNav(); } }, 1000);
  window.addEventListener('resize', function(){ ensureDesktopShell(); buildTopbar(); });
  // After sign-out the shell goes away with the session.
  setInterval(function(){ if(!signedIn()){ ensureDesktopShell(); buildTopbar(); } }, 1000);
  setInterval(function(){
    if(typeof window.goTo === 'function' && !window.goTo.__ml){ var priorGo = window.goTo; window.goTo = function(){ var r = priorGo.apply(this, arguments); setTimeout(tick, 80); return r; }; for(var k in priorGo) if(priorGo.hasOwnProperty(k)) window.goTo[k] = priorGo[k]; window.goTo.__ml = true; }
  }, 500);
})();
