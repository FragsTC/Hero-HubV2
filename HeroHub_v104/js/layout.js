// Hero Hub 8 layout, after the MaterialM admin template: a top bar (theme, bell, account), a title card with a
// breadcrumb on every tool screen, a blue welcome card and pastel stat cards on the dashboard, and a two-panel
// Team Chat (channels on the left, the conversation on the right). Styling is in css/theme.css.
(function(){
  'use strict';
  var icon = function(n, s){ return window.hhIcon ? window.hhIcon(n, s) : ''; };
  var esc = window.hhEsc || function(v){ return String(v == null ? '' : v); };
  function me(){ return window.authUser || null; }
  function desktop(){ return window.innerWidth >= 1180; }
  function initials(name){ return String(name || '?').trim().split(/\s+/).slice(0, 2).map(function(p){ return p[0] || ''; }).join('').toUpperCase() || '?'; }
  var ROLE_LABELS = { admin: 'Administrator', manager: 'Manager', sales: 'Sales', field: 'Field Tech' };
  function theme(){ return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }

  // ---------- top bar ----------
  function buildTopbar(){
    var bar = document.getElementById('m-topbar');
    if(!me() || !document.body.classList.contains('hub-authenticated')){ if(bar) bar.hidden = true; document.body.classList.remove('m-topbar-on'); return; }
    if(!bar){
      bar = document.createElement('header'); bar.id = 'm-topbar'; bar.className = 'm-topbar';
      bar.innerHTML =
        '<div class="m-topbar-left"><a class="m-topbar-brand" href="#" aria-label="Hero Hub home"><img src="assets/hero-hub-sidebar-icon.jpeg" alt=""><span>Hero Hub</span></a></div>' +
        '<div class="m-topbar-right">' +
          '<button type="button" class="m-icon-btn m-plain" id="m-theme-btn"></button>' +
          '<button type="button" class="m-icon-btn m-plain" id="m-bell-top" aria-label="Announcements">' + icon('bell', 22) + '</button>' +
          '<div class="m-account"><button type="button" class="m-account-btn" id="m-account-btn" aria-haspopup="menu" aria-expanded="false"><span class="m-avatar-lg" id="m-account-initials"></span></button>' +
            '<div class="m-menu" id="m-account-menu" role="menu" hidden>' +
              '<div class="m-menu-head"><span class="m-avatar-lg" id="m-menu-initials"></span><div><strong id="m-menu-name"></strong><span id="m-menu-meta"></span></div></div>' +
              '<button type="button" role="menuitem" data-go="profiles">' + icon('users', 18) + '<span>Team directory</span></button>' +
              '<button type="button" role="menuitem" id="m-menu-theme">' + icon('moon', 18) + '<span>Dark mode</span></button>' +
              '<button type="button" role="menuitem" class="is-danger" id="m-menu-signout">' + icon('logout', 18) + '<span>Sign out</span></button>' +
            '</div></div>' +
        '</div>';
      document.body.appendChild(bar);
      bar.querySelector('.m-topbar-brand').onclick = function(e){ e.preventDefault(); if(typeof hubSwitchTab === 'function') hubSwitchTab('home'); window.goTo('home'); };
      var toggle = function(){ if(typeof window.hhToggleTheme === 'function') window.hhToggleTheme(); setTimeout(paintTopbar, 50); };
      document.getElementById('m-theme-btn').onclick = toggle;
      document.getElementById('m-menu-theme').onclick = function(){ closeMenu(); toggle(); };
      document.getElementById('m-bell-top').onclick = function(){ if(typeof hubSwitchTab === 'function') hubSwitchTab('chat'); setTimeout(function(){ window.goTo('announcements'); }, 120); };
      document.getElementById('m-menu-signout').onclick = function(){ closeMenu(); if(typeof authSignOut === 'function') authSignOut(); };
      bar.querySelector('[data-go="profiles"]').onclick = function(){ closeMenu(); window.goTo('profiles'); };
      var btn = document.getElementById('m-account-btn'), menu = document.getElementById('m-account-menu');
      btn.onclick = function(e){ e.stopPropagation(); var open = menu.hidden; menu.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false'); };
      document.addEventListener('click', function(e){ if(!menu.hidden && !menu.contains(e.target)) closeMenu(); });
      document.addEventListener('keydown', function(e){ if(e.key === 'Escape') closeMenu(); });
    }
    bar.hidden = false;
    document.body.classList.add('m-topbar-on');
    paintTopbar();
  }
  function closeMenu(){ var m = document.getElementById('m-account-menu'), b = document.getElementById('m-account-btn'); if(m) m.hidden = true; if(b) b.setAttribute('aria-expanded', 'false'); }
  function paintTopbar(){
    var u = me(); if(!u) return;
    var dark = theme() === 'dark';
    var tb = document.getElementById('m-theme-btn');
    if(tb){ tb.innerHTML = icon(dark ? 'sun' : 'moon', 22); tb.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode'); }
    var mt = document.getElementById('m-menu-theme'); if(mt) mt.innerHTML = icon(dark ? 'sun' : 'moon', 18) + '<span>' + (dark ? 'Light mode' : 'Dark mode') + '</span>';
    ['m-account-initials', 'm-menu-initials'].forEach(function(id){ var e = document.getElementById(id); if(e) e.textContent = initials(u.username); });
    var n = document.getElementById('m-menu-name'); if(n) n.textContent = u.username;
    var m = document.getElementById('m-menu-meta'); if(m) m.textContent = (ROLE_LABELS[u.role] || '') + (u.email ? ' · ' + u.email : '');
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

  // ---------- title card + breadcrumb on tool screens ----------
  function buildBreadcrumbs(){
    document.querySelectorAll('.tool-screen .tool-topbar').forEach(function(bar){
      if(bar.querySelector('.m-crumbs')) { var c = bar.querySelector('.m-crumb-here'), t = bar.querySelector('.m-static-title') || bar.querySelector('.m-title') || bar.querySelector('.tool-topbar-name'); if(c && t) c.textContent = t.textContent.replace(/^\W+\s*/, ''); return; }
      if(bar.closest('#teamchat') && !bar.querySelector('.m-static-title')){
        var st = document.createElement('span'); st.className = 'm-title m-static-title'; st.textContent = 'Team Chat';
        var hdr = bar.querySelector('#tc-header-ch'); bar.insertBefore(st, hdr || null);
      }
      var title = bar.querySelector('.m-static-title') || bar.querySelector('.tool-topbar-name'); if(!title) return;
      // The older stylesheets style .tool-topbar-name in dozens of ways (a "Hero Hub" label, 30px black type);
      // the title gets its own class so only the new styles apply.
      bar.querySelectorAll('.tool-topbar-name').forEach(function(t){ if(t.id !== 'tc-header-ch'){ t.classList.remove('tool-topbar-name'); t.classList.add('m-title'); } });
      var crumbs = document.createElement('nav'); crumbs.className = 'm-crumbs'; crumbs.setAttribute('aria-label', 'Breadcrumb');
      crumbs.innerHTML = '<a href="#" aria-label="Dashboard">' + icon('home', 18) + '</a><span aria-hidden="true">/</span><span class="m-crumb-here" aria-current="page"></span>';
      crumbs.querySelector('a').onclick = function(e){ e.preventDefault(); if(typeof hubSwitchTab === 'function') hubSwitchTab('home'); window.goTo('home'); };
      crumbs.querySelector('.m-crumb-here').textContent = title.textContent.replace(/^\W+\s*/, '');
      bar.appendChild(crumbs);
    });
  }

  // ---------- dashboard: welcome card + pastel stats ----------
  function buildWelcome(){
    var head = document.querySelector('#employee-dashboard .ed-head'); var u = me();
    if(!head || !u) return;
    head.classList.add('m-welcome');
    if(!head.querySelector('.m-welcome-stats')){
      var stats = document.createElement('div'); stats.className = 'm-welcome-stats';
      stats.innerHTML = '<div><strong id="m-wel-1">—</strong><span>Working today</span></div><div><strong id="m-wel-2">—</strong><span>Tools out</span></div>';
      var textCol = head.firstElementChild; (textCol || head).appendChild(stats);
      var art = document.createElement('div'); art.className = 'm-welcome-art'; art.setAttribute('aria-hidden', 'true');
      art.innerHTML = '<img src="assets/hero-hub.png" alt="">';
      head.appendChild(art);
    }
    var w = document.getElementById('hh-mobile-working'), t = document.getElementById('hh-mobile-assets-out');
    var w1 = document.getElementById('m-wel-1'), w2 = document.getElementById('m-wel-2');
    if(w1 && w) w1.textContent = w.textContent; if(w2 && t) w2.textContent = t.textContent;
    var tones = ['is-error', 'is-secondary', 'is-success', 'is-primary'], icons = ['alert-triangle', 'check', 'tool', 'calendar-event'];
    document.querySelectorAll('#employee-dashboard .ed-card').forEach(function(card, i){
      if(card.dataset.mTone) return;
      card.dataset.mTone = tones[i % 4]; card.classList.add('m-pastel', tones[i % 4]);
      var sq = card.querySelector('i, .ed-card-icon, [class*="icon"]');
      var chip = document.createElement('span'); chip.className = 'm-pastel-icon'; chip.innerHTML = icon(icons[i % 4], 22);
      if(sq) sq.replaceWith(chip); else card.insertBefore(chip, card.firstChild);
    });
  }

  // ---------- Team Chat: channel list beside the conversation ----------
  function buildChatList(){
    var root = document.getElementById('teamchat'); if(!root || !me()) return;
    var list = document.getElementById('m-tc-list');
    if(!list){
      root.classList.add('m-chat');
      var body = document.createElement('div'); body.className = 'm-chat-body';
      list = document.createElement('aside'); list.id = 'm-tc-list'; list.className = 'm-chat-list'; list.setAttribute('aria-label', 'Channels');
      var pane = document.createElement('section'); pane.className = 'm-chat-pane';
      // Move the conversation pieces (everything after the title bar) into the right-hand pane.
      var bar = root.querySelector('.tool-topbar');
      Array.prototype.slice.call(root.children).forEach(function(el){ if(el !== bar) pane.appendChild(el); });
      var paneHead = document.createElement('div'); paneHead.className = 'm-chat-pane-head';
      paneHead.innerHTML = '<span class="m-chat-ch-icon" id="m-chat-ch-icon"></span><div><strong id="m-chat-ch-name"></strong><span id="m-chat-ch-sub"></span></div>';
      pane.insertBefore(paneHead, pane.firstChild);
      body.appendChild(list); body.appendChild(pane); root.appendChild(body);
    }
    paintChatList();
  }
  function lastMsg(id){ var m = (window.tcMessages || {})[id] || []; return m[m.length - 1]; }
  function ago(ts){ if(!ts) return ''; var s = Math.round((Date.now() - ts) / 1000); if(s < 60) return 'now'; var m = Math.round(s / 60); if(m < 60) return m + 'm'; var h = Math.round(m / 60); if(h < 24) return h + 'h'; return Math.round(h / 24) + 'd'; }
  var CH_ICONS = { general: 'messages', jobs: 'tool', scheduling: 'calendar-event', sales: 'calculator', touchup: 'brush', supplies: 'apps', settings: 'settings' };
  var CH_TONES = { general: 'is-primary', jobs: 'is-success', scheduling: 'is-secondary', sales: 'is-warning', touchup: 'is-error', supplies: 'is-primary', settings: 'is-secondary' };
  function paintChatList(){
    var list = document.getElementById('m-tc-list'); if(!list) return;
    var chans = (window.TC_CHANNELS_REF || []).filter(function(c){ return !c.isSettings; });
    var active = (document.getElementById('tc-dropdown-label') || {}).textContent || '';
    var u = me();
    var html = '<div class="m-chat-me"><span class="m-avatar-lg">' + esc(initials(u && u.username)) + '</span><div><strong>' + esc(u ? u.username : '') + '</strong><span>' + esc(ROLE_LABELS[u && u.role] || '') + '</span></div></div>' +
      '<div class="m-chat-list-label">Channels</div><ul>';
    chans.forEach(function(c){
      var m = lastMsg(c.id), isActive = active.indexOf(c.label) >= 0;
      var seen = (window.tcLastSeen || {})[c.id] || 0;
      var unread = isActive ? 0 : ((window.tcMessages || {})[c.id] || []).filter(function(x){ return x.ts > seen && x.sender !== (u && u.username); }).length;
      html += '<li><button type="button" data-ch="' + esc(c.id) + '" class="' + (isActive ? 'is-active' : '') + '"' + (isActive ? ' aria-current="true"' : '') + '>' +
        '<span class="m-chip ' + (CH_TONES[c.id] || 'is-primary') + '">' + icon(CH_ICONS[c.id] || 'messages', 20) + '</span>' +
        '<span class="m-chat-li-main"><strong>' + esc(c.label) + '</strong><span>' + (m ? esc(m.sender + ': ' + m.text) : 'No messages yet') + '</span></span>' +
        '<span class="m-chat-li-meta"><time>' + (m ? ago(m.ts) : '') + '</time>' + (unread ? '<b>' + unread + '</b>' : '') + '</span></button></li>';
    });
    html += '</ul>';
    if(list.__html !== html){ list.innerHTML = html; list.__html = html;
      list.querySelectorAll('button[data-ch]').forEach(function(b){ b.onclick = function(){ if(window._tcSetCh) window._tcSetCh(b.getAttribute('data-ch')); setTimeout(paintChatList, 50); }; }); }
    var cur = chans.filter(function(c){ return active.indexOf(c.label) >= 0; })[0] || chans[0];
    if(cur){
      var ic = document.getElementById('m-chat-ch-icon'); if(ic){ ic.className = 'm-chat-ch-icon m-chip ' + (CH_TONES[cur.id] || 'is-primary'); ic.innerHTML = icon(CH_ICONS[cur.id] || 'messages', 22); }
      var nm = document.getElementById('m-chat-ch-name'); if(nm) nm.textContent = cur.label;
      var sub = document.getElementById('m-chat-ch-sub'), on = document.getElementById('tc-online-count'); if(sub && on) sub.textContent = on.textContent.toLowerCase();
    }
  }

  // Older code sets a few sizes as inline !important styles, which no stylesheet can override; set them here.
  function forceInline(){
    var set = function(el, props){ if(!el) return; Object.keys(props).forEach(function(k){ el.style.setProperty(k, props[k], 'important'); }); };
    var logo = document.querySelector('#hh-desktop-sidebar .hh-desktop-brand img');
    set(logo, { width: '40px', height: '40px', 'min-height': '0', 'min-width': '0', 'max-height': '40px', 'object-fit': 'cover', position: 'static', transform: 'none', margin: '0' });
    if(desktop()) document.querySelectorAll('.tool-screen .tool-topbar .back-btn').forEach(function(b){ set(b, { display: 'none' }); });
    else document.querySelectorAll('.tool-screen .tool-topbar .back-btn').forEach(function(b){ b.style.removeProperty('display'); });
    // Each screen sits beside the 270px sidebar with a 32px gutter.
    var home = document.getElementById('home');
    if(home){ if(desktop()) set(home, { 'padding-left': '302px', 'padding-right': '32px', 'margin-left': '0' }); else ['padding-left', 'padding-right', 'margin-left'].forEach(function(k){ home.style.removeProperty(k); }); }
    document.querySelectorAll('.tool-screen.active, .hub-tab-panel.active').forEach(function(sc){
      if(desktop()) set(sc, { 'margin-left': sc.classList.contains('hub-tab-panel') ? '270px' : '0', 'padding-left': sc.classList.contains('hub-tab-panel') ? '32px' : '302px', 'padding-right': '32px', width: 'auto', 'max-width': 'none' });
      else ['margin-left', 'padding-left', 'padding-right', 'width', 'max-width'].forEach(function(k){ sc.style.removeProperty(k); });
    });
    var chat = document.getElementById('teamchat');
    if(chat && chat.classList.contains('m-chat')){
      set(document.getElementById('tc-inputbar'), { position: 'static', left: 'auto', right: 'auto', bottom: 'auto', width: 'auto', transform: 'none' });
      set(document.getElementById('tc-header-ch'), { display: 'none' });
      if(document.body.classList.contains('m-topbar-on')) set(chat, { 'padding-top': '78px' });
      if(desktop()){
        set(chat.querySelector('.m-chat-body'), { display: 'flex' });
        set(chat.querySelector('.m-chat-pane'), { display: 'flex', 'flex-direction': 'column', 'min-height': '0' });
      }
      set(document.getElementById('tc-messages'), desktop()
        ? { 'min-height': '0', 'height': 'auto', 'max-height': 'none', 'flex': '1 1 auto', background: 'transparent' }
        : { 'min-height': '0', 'height': 'max(220px, calc(100dvh - 480px))', 'max-height': 'none', 'overflow-y': 'auto', background: 'transparent' });
      set(document.getElementById('tc-inputbar'), { background: 'transparent', 'flex': '0 0 auto' });
    }
  }

  // ---------- wiring ----------
  function tick(){ buildTopbar(); buildBreadcrumbs(); if(me()){ buildWelcome(); buildChatList(); } forceInline(); }
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(tick, 300); setTimeout(tick, 1500); };
  document.addEventListener('DOMContentLoaded', function(){ setTimeout(tick, 600); });
  if(document.readyState !== 'loading') setTimeout(tick, 600);
  setInterval(function(){ if(me()){ paintTopbar(); paintChatList(); buildWelcome(); buildBreadcrumbs(); forceInline(); } }, 2000);
  window.addEventListener('resize', function(){ buildTopbar(); });
  var priorGo = null;
  setInterval(function(){
    if(typeof window.goTo === 'function' && !window.goTo.__ml){ priorGo = window.goTo; window.goTo = function(id){ var r = priorGo.apply(this, arguments); setTimeout(tick, 80); return r; }; window.goTo.__ml = true; for(var k in priorGo) if(priorGo.hasOwnProperty(k)) window.goTo[k] = priorGo[k]; window.goTo.__ml = true; }
  }, 500);
})();
