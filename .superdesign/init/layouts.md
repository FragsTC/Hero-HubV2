# Layouts: Hero HQ app shell (phones and foldables)

The app is one `index.html` with every page as `<div class="screen" id="...">`; `goTo(id)` (js/app.js, wrapped by
js/auth.js, js/m3.js, js/mob-dash.js) shows one and hides the rest. There are no layout components; the shell is built
by scripts at runtime:

| Shell part | Built by | Styled by | Shows on |
|---|---|---|---|
| Phone pill tab bar `.m3-nav.md-pillnav` | js/m3.js `buildNav()` | css/m3.css (base), css/mob-dash.css (pill), css/pgx-polish.css (labels) | < 700px (CSS under 768px) |
| Navigation rail `body.m3-rail .m3-nav` | js/m3.js `buildNav()` | css/m3.css | 700-1179px (includes the foldable inner screen) |
| Foldable side dock `body.hq-side .m3-nav.md-pillnav` | js/m3.js (`sideStrip`, `dockDecor`, `dockGestures`) | css/mob-dash.css "Side dock" | Foldable outer screen (status bar down one side) |
| Page header card `.pgh` | js/page-hero.js `window.hqHero()` | css/page-hero.css | Every page except Home, < 1024px |
| Home hero `.md-hero` | js/mob-dash.js | css/mob-dash.css | Home, < 1024px (see components.md) |
| Wide-phone Home grid `body.mdash-wide` | js/mob-dash.js `two()` | css/mob-dash.css "Wide phones" | 720-1023px |
| Top bar `#m-topbar` | js/layout.js `buildTopbar()` (lines 452-512) | css/materialm.css | Hidden on phones whenever a `.pgh` or the Home hero is showing |
| Desktop sidebar | js/layout.js `ensureDesktopShell()` | css/materialm.css | >= 1180px (not part of phone mockups) |

On phone Home the top bar is hidden; the hero carries the account button, search and bell (in its notch).

## 1. Navigation destinations

`js/layout.js` lines 71-78: the full menu (sidebar / drawer / "More"). Phone bar and rail take the first 4 allowed of
`DEST` in js/m3.js plus "More".

`js/layout.js` lines 71-78

```js
  var NAV = [
    ['Home', [['home', 'home', 'Dashboard', 'home']]],
    ['Apps', [['chat', 'teamchat', 'Chat', 'messages'], ['operations', 'timeoff', 'Time Off', 'calendar-event'], ['operations', 'uniforms', 'Uniforms', 'shirt'], ['operations', 'boards', 'Boards', 'layout-kanban'], ['chat', 'announcements', 'Announcements', 'speakerphone'], ['chat', 'calendar', 'Calendar', 'calendar-event']]],
    ['Operations', [['operations', 'myday', 'Start / End Day', 'sunrise'], ['operations', 'assets', 'Tools & Equipment', 'tool'], ['operations', 'truckinspect', 'Truck Inspections', 'truck'], ['operations', 'reports', 'Field Reports', 'clipboard-check'], ['operations', 'forms', 'Forms', 'document'], ['operations', 'checks', 'Checks', 'cheque'], ['tools', 'pwlog', 'Pressure Washer Hours', 'clock-hour-4']]],
    ['Team', [['operations', 'profiles', 'Team Directory', 'users'], ['operations', 'leaderboard', 'Leaderboard', 'trophy'], ['operations', 'digest', 'Weekly summary', 'activity']]],
    ['Sales', [['tools', 'heroclub', 'Hero Club', 'star'], ['tools', 'upsells', 'Upsells', 'dollar'], ['tools', 'pricing', 'Residential Quote', 'calculator'], ['tools', 'calc', 'Commercial & Drone Quote', 'building-skyscraper'], ['tools', 'touchup', 'Touch-Up Quote', 'brush']]],
    ['Admin', [['admin', 'admin', 'Admin Panel', 'settings']]]
  ];
```

`js/m3.js` lines 196-212

```js
  // ================= navigation bar / rail =================
  // The 4 destinations + More. If someone can't open one (their tiles), the next one in the list takes its place.
  var DEST = [
    ['home', 'Home', 'home'], ['teamchat', 'Chat', 'messages'], ['boards', 'Boards', 'layout-kanban'], ['timeoff', 'Time Off', 'calendar-event'],
    ['myday', 'My Day', 'sunrise'], ['announcements', 'News', 'speakerphone'], ['upsells', 'Upsells', 'dollar'], ['truckinspect', 'Trucks', 'truck']
  ];
  var DOCK_EXTRA = [['checks', 'Checks', 'cheque'], ['calendar', 'Calendar', 'calendar-days']];
  function sideItem(id){ var s = document.getElementById('hh-desktop-sidebar'); return s && s.querySelector('.m-nav-item[data-item="' + id + '"]'); }
  function allowed(id){
    if(id === 'home') return true;
    var it = sideItem(id); if(!it) return false;
    return it.style.display !== 'none' && !it.hidden;
  }
  function badge(id){ var it = sideItem(id), b = it && it.querySelector('.m-nav-badge'); return b && !b.hidden ? b.textContent.trim() : ''; }
  var nav = null, lastKey = '', liquid = null;
  function navGo(go){
    if(go === 'more'){ if(window.hhOpenDrawer) window.hhOpenDrawer(); return false; }
```

## 2. Nav bar and rail builder (js/m3.js)

Mode: `phone` < 700px builds the pill bar (`md-pillnav`, `body.m3-bnav`, `body.md-pill-on`); `rail` 700-1179px builds the
rail (`body.m3-rail`); `desk` >= 1180px uses the desktop sidebar. Markup per item:
`<button class="m3-nav-i" data-m3-go="home" aria-current="page"><span class="m3-nav-ic">{svg}<b class="m3-nav-badge"></b></span><span>Home</span></button>`.
The side-dock helpers `dockDecor` (238), `pillTo` (259), `dockGestures` (308) and `badgeTo` (338) are omitted here: they
draw the glass, the gliding pill and the hold-to-preview "Ticker" animation.

`js/m3.js` lines 7-14

```js
(function(){
  'use strict';
  var PHONE = 700, DESK = 1180;
  function icon(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 22) : ''; }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function signedIn(){ return !!window.authUser && document.body.classList.contains('hub-authenticated'); }
  function mode(){ var w = window.innerWidth; return w >= DESK ? 'desk' : w >= PHONE ? 'rail' : 'phone'; }
  function curScreen(){ var s = document.querySelector('.screen.active'); return s ? s.id : 'home'; }
```

`js/m3.js` lines 348-430

```js
  function buildNav(){
    if(!nav){
      nav = document.createElement('nav'); nav.className = 'm3-nav'; nav.setAttribute('aria-label', 'Main');
      nav.addEventListener('click', function(e){
        if(skipClick){ skipClick = false; return; }   // a thumb slide already opened its page
        var b = e.target.closest('[data-m3-go]'); if(!b || b.classList.contains('mn-tab')) return; // the liquid bar calls navGo itself
        navGo(b.getAttribute('data-m3-go'));
      });
      dockGestures();
      document.body.appendChild(nav);
    }
    var picks = DEST.filter(function(d){ return allowed(d[0]); }).slice(0, 4);
    // The side dock (foldable iPhone, outer screen) has room for two more: Checks and Calendar.
    if(sideNow) DOCK_EXTRA.forEach(function(d){ if(allowed(d[0]) && !picks.some(function(p){ return p[0] === d[0]; })) picks.push(d); });
    // Phones get the dark pill bar (css/mob-dash.css): plain buttons, the current one a white pill with its label.
    // The liquid bar (js/hq-meniscus.js) stays available but is no longer used; the tablet rail keeps plain buttons.
    var pill = mode() === 'phone';
    var useLiquid = false;
    var key = (pill ? 'pill:' : 'rail:') + (sideNow ? 'side:' : '') + picks.map(function(p){ return p[0]; }).join(',');
    if(key !== lastKey){
      lastKey = key;
      if(liquid){ liquid.destroy(); liquid = null; }
      nav.className = 'm3-nav' + (pill ? ' md-pillnav' : ''); dk = null;
      document.body.classList.toggle('md-pill-on', pill);
      nav.style.cssText = '';
      if(useLiquid){
        nav.innerHTML = '';
        var items = picks.map(function(p){ return { id: p[0], label: p[1], icon: icon(p[2], 24) }; });
        items.push({ id: 'more', label: 'More', icon: icon('apps', 24) });
        liquid = window.hqMeniscus(nav, { items: items, index: navIndex(items), onSelect: function(i, it){ return navGo(it.id); } });
        liquid.items = items;
        paintNav();
        return;
      }
      nav.innerHTML = '<button type="button" class="m3-nav-logo" data-m3-go="home" aria-label="Hero HQ dashboard"><img src="assets/hero-hq-icon.svg" alt=""></button>' +
        '<button type="button" class="m3-nav-fab" id="m3-rail-fab" hidden></button>' +
        picks.map(function(p){ return '<button type="button" class="m3-nav-i" data-m3-go="' + p[0] + '" data-name="' + p[1] + '" data-ic="' + p[2] + '"><span class="m3-nav-ic">' + icon(p[2], 24) + '<b class="m3-nav-badge" hidden></b></span><span>' + p[1] + '</span></button>'; }).join('') +
        '<button type="button" class="m3-nav-i" data-m3-go="more" data-name="More" data-ic="apps" aria-label="More pages"><span class="m3-nav-ic">' + icon('apps', 24) + '</span><span>More</span></button>';
      document.getElementById('m3-rail-fab').onclick = function(){ runFab(); };
      if(pill && sideNow){ dockDecor(); dockFit(); if(document.fonts) document.fonts.ready.then(function(){ if(nav.classList.contains('md-pillnav')) dockFit(); }); }
    }
    paintNav();
  }
  // Side dock: the current page's name sits low in a round pill, where the curve leaves about 34px.
  // All names share one size, shrunk just enough for the longest (Calendar, Time Off) to keep clear of the edge.
  function dockFit(){
    var c = dockFit.c || (dockFit.c = document.createElement('canvas').getContext('2d'));
    var sps = [].slice.call(nav.querySelectorAll('.m3-nav-i > span:not(.m3-nav-ic)')), fs = 9.5, k = 1;
    sps.forEach(function(sp){ sp.style.fontSize = ''; });
    sps.forEach(function(sp){
      var cs = getComputedStyle(sp); fs = parseFloat(cs.fontSize) || 9.5;
      c.font = cs.fontWeight + ' ' + fs + 'px ' + cs.fontFamily;
      k = Math.min(k, 34 / c.measureText(sp.textContent).width);
    });
    if(k < 1) sps.forEach(function(sp){ sp.style.fontSize = Math.max(7.5, fs * k).toFixed(2) + 'px'; });
  }
  // Which liquid-bar tab is current: the page's own tab, else More (a page reached from the list), none on sign-in.
  function navIndex(items){
    var cur = curScreen(), i;
    for(i = 0; i < items.length; i++) if(items[i].id === cur) return i;
    return cur === 'login' ? -1 : items.length - 1;
  }
  function paintNav(){
    if(!nav) return;
    if(liquid){
      var li = navIndex(liquid.items);
      liquid.set(li, true);   // no-op unless the page changed or the bead is off its tab
      liquid.items.forEach(function(it, i){ if(it.id !== 'more') liquid.badge(i, badge(it.id)); });
      return;
    }
    var cur = curScreen(), inPicks = false;
    nav.querySelectorAll('[data-m3-go]').forEach(function(b){
      var go = b.getAttribute('data-m3-go'); if(b.classList.contains('m3-nav-logo')) return;
      var on = go === cur; if(on) inPicks = true;
      if(on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      var bd = b.querySelector('.m3-nav-badge');
      if(bd){ var t = go === 'more' ? '' : badge(go); badgeTo(bd, t); if(t) b.setAttribute('aria-label', b.textContent.replace(t, '').trim() + ', ' + t + ' new'); else b.removeAttribute('aria-label'); }
    });
    var more = nav.querySelector('[data-m3-go="more"]');
    if(more){ if(!inPicks && cur !== 'login') more.setAttribute('aria-current', 'page'); else more.removeAttribute('aria-current'); }
    if(dk) pillTo(nav.querySelector('.m3-nav-i[aria-current="page"]'), dk.pillY != null);
  }

```

`js/m3.js` lines 466-489

```js
  // ================= wiring =================
  // Foldable iPhone, outer screen: the status bar runs down one side and the phone reports a wide inset on that side only.
  // Ordinary iPhones report no side inset upright and both sides when turned, so they never match.
  var probe = null, sideNow = '';
  function sideStrip(){
    if(!probe){ probe = document.createElement('div'); probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
      document.body.appendChild(probe); }
    var cs = getComputedStyle(probe), l = parseFloat(cs.paddingLeft) || 0, r = parseFloat(cs.paddingRight) || 0;
    var side = mode() !== 'phone' ? '' : (r >= 30 && l < 4) ? 'r' : (l >= 30 && r < 4) ? 'l' : '';
    if(side === sideNow) return; sideNow = side;
    document.body.classList.toggle('hq-side', !!side);
    document.body.classList.toggle('hq-side-r', side === 'r');
    document.body.classList.toggle('hq-side-l', side === 'l');
  }
  window.hqSideStrip = function(){ return sideNow; };
  function apply(){
    sideStrip();
    var on = signedIn(), m = mode();
    document.body.classList.toggle('m3-bnav', on && m === 'phone');
    document.body.classList.toggle('m3-rail', on && m === 'rail');
    if(on && m !== 'desk') buildNav(); else if(nav) paintNav();
    paintFab();
  }
```

## 3. Nav bar and rail base CSS (css/m3.css)

`css/m3.css` lines 1-42

```css
/* Material 3 pieces shared by every screen (js/m3.js builds them):
   - phones (< 700px): a navigation bar along the bottom
   - tablets (700-1179px): a navigation rail down the left side
   - desktops (1180px+) keep the sidebar from css/materialm.css
   - a floating main action button (FAB) on phones and tablets
   - the snackbar (short message with an optional Undo / Retry button)
   - one sheet: slides up from the bottom on phones, opens from the right on wider screens
   - tabs, filter chips, radio rows, outlined fields and a date range picker that screens can use */

:root { --m3-bnav-h: 80px; --m3-rail-w: 88px; }

/* ---------- navigation bar (phones) ---------- */
.m3-nav { display: none; }
body.m3-bnav .m3-nav { position: fixed; left: 0; right: 0; bottom: 0; z-index: 905; display: flex; align-items: stretch; height: calc(var(--m3-bnav-h) + env(safe-area-inset-bottom, 0px)); padding: 0 4px env(safe-area-inset-bottom, 0px); background: var(--m-surface); border-top: 1px solid var(--m-border); box-shadow: 0 -4px 16px rgba(17, 28, 45, .06); transition: transform .22s cubic-bezier(.2, .8, .2, 1); }
body.m3-bnav.m3-nav-hide .m3-nav { transform: translateY(110%); }
.m3-nav-i { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 0; border: 0; background: none; color: var(--m-text-2, var(--m-text-3)); font: 600 12px/1.2 var(--m-font); letter-spacing: .01em; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.m3-nav-i > span:last-child { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.m3-nav-ic { position: relative; width: 64px; height: 32px; border-radius: 16px; display: grid; place-items: center; transition: background .2s ease; }
.m3-nav-i[aria-current="page"] { color: var(--m-text); }
.m3-nav-i[aria-current="page"] .m3-nav-ic { background: var(--m-primary-light); color: var(--m-primary-text); }
.m3-nav-badge { position: absolute; top: -3px; left: 36px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--m-error); color: #fff; font: 700 11px/18px var(--m-font); text-align: center; }
/* The page leaves room for the bar */
body.m3-bnav { --m-bottom-nav-h: calc(var(--m3-bnav-h) + env(safe-area-inset-bottom, 0px)); }
body.m3-bnav.m-topbar-on .screen:not(#login) { padding-bottom: calc(var(--m3-bnav-h) + env(safe-area-inset-bottom, 0px) + 96px); }
body.m3-bnav .rq-bar { bottom: calc(var(--m3-bnav-h) + env(safe-area-inset-bottom, 0px) + 10px); }
body.m3-bnav .uni-cart.m-card { bottom: calc(var(--m3-bnav-h) + env(safe-area-inset-bottom, 0px)); }
body.m3-bnav .hq-notices { bottom: calc(var(--m3-bnav-h) + env(safe-area-inset-bottom, 0px) + 12px); }
/* The ☰ button isn't needed when "More" is in the bar or rail */
body.m3-bnav #m-menu-btn, body.m3-rail #m-menu-btn { display: none; }

/* ---------- navigation rail (tablets) ---------- */
body.m3-rail .m3-nav { position: fixed; top: 0; bottom: 0; left: 0; z-index: 925; width: var(--m3-rail-w); display: flex; flex-direction: column; align-items: center; gap: 4px; padding: calc(env(safe-area-inset-top, 0px) + 14px) 0 calc(env(safe-area-inset-bottom, 0px) + 14px) env(safe-area-inset-left, 0px); background: var(--m-surface); border-right: 1px solid var(--m-border); overflow-y: auto; }
body.m3-rail .m3-nav-logo { display: grid; place-items: center; width: 48px; height: 48px; margin-bottom: 6px; border: 0; background: none; padding: 0; cursor: pointer; }
body.m3-rail .m3-nav-logo img { width: 40px; height: 40px; }
.m3-nav-logo, .m3-nav-fab { display: none; }
body.m3-rail .m3-nav-fab:not([hidden]) { display: grid; place-items: center; width: 56px; height: 56px; margin: 4px 0 18px; border: 0; border-radius: 16px; background: var(--m-primary-light); color: var(--m-primary-text); box-shadow: 0 2px 6px rgba(17, 28, 45, .12); cursor: pointer; }
body.m3-rail .m3-nav-i { flex: none; width: 100%; padding: 6px 0 8px; }
body.m3-rail .m3-nav-ic { width: 56px; }
body.m3-rail .m3-nav-badge { left: 32px; }
body.m3-rail .m-topbar { left: var(--m3-rail-w); }
body.m3-rail .m-topbar-brand { display: none; }
body.m3-rail .screen { margin-left: var(--m3-rail-w); }
```

`css/m3.css` lines 195-207

```css
/* ---------- Side status bar (foldable iPhone, outer screen) ----------
   That screen runs the status bar and camera down one side, and the phone reports a wide inset on that side only.
   js/m3.js sets body.hq-side (+ hq-side-r / hq-side-l) only then, on phone widths; ordinary iPhones never match
   (no side inset upright, both sides when turned), so none of this applies to them. The nav dock is in css/mob-dash.css. */
body.hq-side .screen { margin-left: env(safe-area-inset-left, 0px); margin-right: env(safe-area-inset-right, 0px); }
body.hq-side .m-topbar { padding-left: calc(env(safe-area-inset-left, 0px) + 12px); padding-right: calc(env(safe-area-inset-right, 0px) + 12px); }
body.hq-side .m3-sheet.is-bottom, body.hq-side .m3-snack-host, body.hq-side .bd-panel { padding-left: env(safe-area-inset-left, 0px); padding-right: env(safe-area-inset-right, 0px); }
body.hq-side .m3-sheet.is-side { padding-right: env(safe-area-inset-right, 0px); }

/* Phones: the floating action button matches the approved page mockup (round-ended pill). */
@media (max-width: 1023.98px) {
  .m3-fab { border-radius: 28px; gap: 8px; font: 700 16px/1 var(--m-font); box-shadow: 0 8px 20px rgba(0, 116, 186, .35); }
}
```

## 4. Phone pill tab bar (css/mob-dash.css + css/pgx-polish.css)

A floating navy capsule 16px from the sides and 14px from the bottom, 66px tall. Each item shows icon and label (12px);
the current page is a white pill with navy text. Dark theme: `#1F2D3E` with a 1px `#2E3E52` inset ring.

`css/mob-dash.css` lines 150-184

```css
/* ===== dark pill tab bar (phones) ===== */
@media (max-width: 767px) {
  html body .m3-nav.md-pillnav { position: fixed; left: 16px; right: 16px; bottom: calc(14px + env(safe-area-inset-bottom, 0px)); top: auto; width: auto; height: 66px;
    border-radius: 99px; background: #10202E; display: flex; align-items: center; justify-content: space-between; padding: 0 8px; gap: 2px;
    box-shadow: 0 12px 30px rgba(16,32,46,.28); z-index: 900; border: 0; flex-direction: row; }
  [data-theme="dark"] html body .m3-nav.md-pillnav, html[data-theme="dark"] body .m3-nav.md-pillnav, .dark .m3-nav.md-pillnav { background: #1F2D3E; box-shadow: 0 12px 30px rgba(0,0,0,.5), inset 0 0 0 1px #2E3E52; }
  .m3-nav.md-pillnav .m3-nav-logo, .m3-nav.md-pillnav .m3-nav-fab { display: none !important; }
  .m3-nav.md-pillnav .m3-nav-i { flex: 0 0 auto; width: 50px; height: 50px; min-width: 0; margin: 0; padding: 0; border: 0; border-radius: 99px; background: none;
    display: flex; align-items: center; justify-content: center; gap: 8px; color: rgba(255,255,255,.82); font-weight: 600; font-size: 15px; position: relative; }
  .m3-nav.md-pillnav .m3-nav-i > span:not(.m3-nav-ic) { display: none; }
  html body .m3-nav.md-pillnav .m3-nav-i .m3-nav-ic { color: inherit !important; background: none !important; width: auto; height: auto; padding: 0; position: relative; display: grid; place-items: center; }
  .m3-nav.md-pillnav .m3-nav-i .m3-nav-ic svg { width: 22px; height: 22px; }
  html body .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] { width: auto; padding: 0 18px; background: #fff; color: #10202E !important; }
  html body .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] > span { color: #10202E !important; }
  .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] > span:not(.m3-nav-ic) { display: inline; }
  .m3-nav.md-pillnav .m3-nav-i:focus-visible { outline: 2px solid #6CB8EC; outline-offset: 2px; }
  .m3-nav.md-pillnav .m3-nav-badge { position: absolute; top: -6px; right: -10px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: #FF6B55; color: #fff; font: 700 11px/18px var(--m-font, system-ui); box-shadow: 0 0 0 2px #10202E; }
  body.m3-bnav.md-pill-on { --m3-bnav-h: 80px; }
  body.md-pill-on.m3-nav-hide .m3-nav.md-pillnav { transform: translateY(120px); }
  .m3-nav.md-pillnav { transition: transform .25s ease; }
  @media (max-width: 359px){ html body .m3-nav.md-pillnav { left: 10px; right: 10px; padding: 0 6px; gap: 0; } .m3-nav.md-pillnav .m3-nav-i { width: 44px; height: 44px; } html body .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] { padding: 0 12px; } .m3-nav.md-pillnav .m3-nav-i > span { font-size: 13px; } }
}

  /* nav icons: plain line icons, no tonal fills */
@media (max-width: 767px) {
  .m3-nav.md-pillnav .m3-nav-i .m3-nav-ic, .m3-nav.md-pillnav .m3-nav-i .m3-nav-ic * { fill: none; }
  .m3-nav.md-pillnav .m3-nav-i .m3-nav-ic svg { color: currentColor; stroke: currentColor; }
  .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] .m3-nav-ic::before { display: none; }
}

/* On the phone home the hero carries search, the bell and the account button, so the top bar steps aside. */
@media (max-width: 1023px) {
  body.mdash-on.mdash-home #m-topbar { display: none !important; }
  html body.mdash-on.mdash-home #home.screen { padding-top: calc(env(safe-area-inset-top, 0px) + 10px) !important; padding-left: 0 !important; padding-right: 0 !important; }
}
```

`css/pgx-polish.css` lines 7-15

```css
@media (max-width: 767px) {
  /* Tab bar: every item keeps its label, so you can read it at a glance. The current page is the white pill. */
  html body:not(.hq-side) .m3-nav.md-pillnav { padding: 0 6px; gap: 2px; }
  html body:not(.hq-side) .m3-nav.md-pillnav .m3-nav-i,
  html body:not(.hq-side) .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] { flex: 1 1 0; width: auto; height: 54px; padding: 0 2px; flex-direction: column; gap: 3px; border-radius: 27px; }
  html body:not(.hq-side) .m3-nav.md-pillnav .m3-nav-i > span:not(.m3-nav-ic) { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 12px/1.1 var(--m-font, system-ui); color: inherit; }
  html body:not(.hq-side) .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] > span:not(.m3-nav-ic) { font-weight: 700; }
  html body:not(.hq-side) .m3-nav.md-pillnav .m3-nav-i .m3-nav-ic svg { width: 21px; height: 21px; }
  html body:not(.hq-side) .m3-nav.md-pillnav .m3-nav-i:not([aria-current="page"]) { color: rgba(255,255,255,.9) !important; }
```

## 5. Foldable side dock (css/mob-dash.css "Side dock")

Foldable iPhone outer screen (about 453 x 667, status bar down the right): no bottom bar; a 52px glass column stands in
the status-bar strip, low for the thumb. Light mode: frosted white glass with a navy current-page pill (white icon, name
underneath); dark mode: smoked glass with a white pill. Holding the dock grows a "Ticker" bump sideways with the name.

`css/mob-dash.css` lines 186-298

```css
/* ---------- Side dock (foldable iPhone, outer screen) ----------
   When the status bar runs down one side (body.hq-side-r / hq-side-l, set by js/m3.js), the bar stands up in that strip
   as a glass dock, 52px wide like the Claude app's side buttons. A white pill marks the current page (icon filled, name
   under it). Ticker: hold the dock and its glass grows out sideways at that row with the name (js/m3.js draws the shape). */
@media (max-width: 767px) {
  body.hq-side { --m3-bnav-h: 0px; --mn-lift: 0px; --dk-ga: .3; --dk-gb: 12px; --dk-pill: #fff; --dk-on: #10202E; }
  html body.hq-side.m3-bnav.m-topbar-on .screen:not(#login) { padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 40px); }
  /* sits low for the thumb, centred under the status bar but never past the strip's inner edge */
  html body.hq-side .m3-nav.md-pillnav { top: auto; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); width: 52px; height: auto;
    flex-direction: column; justify-content: flex-start; padding: 5px 3px; gap: 3px; border-radius: 26px; isolation: isolate;
    background: transparent !important; box-shadow: none !important; touch-action: none; overflow: visible;
    -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
    transition: transform .32s cubic-bezier(.2,.8,.2,1); }
  html body.hq-side-r .m3-nav.md-pillnav { left: auto; right: max(1px, min(calc(env(safe-area-inset-right, 0px) * .56 - 26px), calc(env(safe-area-inset-right, 0px) - 53px))); }
  html body.hq-side-l .m3-nav.md-pillnav { right: auto; left: max(1px, min(calc(env(safe-area-inset-left, 0px) * .56 - 26px), calc(env(safe-area-inset-left, 0px) - 53px))); }
  /* glass: the dock at rest, and the Ticker surface (dock + one row) while holding */
  .hq-dk-base, .hq-dk-bp, .hq-dk-ft { position: absolute; pointer-events: none; z-index: -2;
    background: linear-gradient(180deg, rgba(255,255,255,.18), rgba(255,255,255,.04) 45%), rgba(14,28,44,calc(var(--dk-ga) + .32));
    -webkit-backdrop-filter: blur(var(--dk-gb)) saturate(1.9); backdrop-filter: blur(var(--dk-gb)) saturate(1.9); }
  html[data-theme="dark"] .hq-dk-base, html[data-theme="dark"] .hq-dk-bp, html[data-theme="dark"] .hq-dk-ft, .dark .hq-dk-base, .dark .hq-dk-bp, .dark .hq-dk-ft {
    background: linear-gradient(180deg, rgba(255,255,255,.16), rgba(255,255,255,.03) 45%), rgba(20,33,50,var(--dk-ga)); }
  .hq-dk-base { inset: 0; border-radius: 26px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.16), inset 0 1px 0 rgba(255,255,255,.3), 0 12px 30px rgba(16,32,46,.28); }
  html[data-theme="dark"] .hq-dk-base, .dark .hq-dk-base { box-shadow: inset 0 0 0 1px rgba(255,255,255,.16), inset 0 1px 0 rgba(255,255,255,.3), 0 12px 30px rgba(0,0,0,.45); }
  /* Ticker (js/m3.js): a glass piece slides out from under the dock at the held row, carrying the name; small
     curved fillets join it to the dock. Only transforms and opacity animate, so it keeps pace on the phone. */
  .hq-dk-ex { position: absolute; right: 100%; top: 0; width: 0; height: 50px; pointer-events: none; z-index: -1; visibility: hidden; transition: transform .24s cubic-bezier(.2,.8,.2,1); }
  .m3-nav.is-tk .hq-dk-ex { visibility: visible; }
  .hq-dk-cl { position: absolute; right: -2px; top: -40px; width: 302px; height: 130px; overflow: hidden; }
  .hq-dk-bp { position: absolute; right: 0; top: 40px; height: 50px; width: 80px; overflow: hidden; z-index: 0; border-radius: 25px 0 0 25px;
    background: rgba(14,28,44,calc(var(--dk-ga) + .32)); box-shadow: inset 0 1px 0 rgba(255,255,255,.22), 0 10px 22px rgba(16,32,46,.28);
    transform: translateX(100%); transition: transform .17s cubic-bezier(.4,0,1,1), width .24s cubic-bezier(.2,.8,.2,1); }
  .m3-nav.is-held .hq-dk-bp { transform: none; transition: transform .26s cubic-bezier(.2,.8,.2,1), width .24s cubic-bezier(.2,.8,.2,1); }
  .hq-dk-ft { right: -2px; width: 14px; height: 12px; z-index: 0; opacity: 0; transition: opacity .1s;
    -webkit-mask: radial-gradient(circle at 0 0, transparent 11.75px, #000 12px); mask: radial-gradient(circle at 0 0, transparent 11.75px, #000 12px); }
  .hq-dk-ft.is-t { top: -12px; }
  .hq-dk-ft.is-b { top: 50px; -webkit-mask: radial-gradient(circle at 0 100%, transparent 11.75px, #000 12px); mask: radial-gradient(circle at 0 100%, transparent 11.75px, #000 12px); }
  .m3-nav.is-held .hq-dk-ft { opacity: 1; transition: opacity .12s .1s; }
  .m3-nav.is-tk .hq-dk-base { box-shadow: none; transition: box-shadow .12s; background: var(--dk-solid, #243347) !important; }
  /* one shadow for the bump and both fillets together, so it follows the curves instead of a box under the bump */
  .m3-nav .hq-dk-bp { box-shadow: none !important; }
  .m3-nav .hq-dk-ex { filter: drop-shadow(0 3px 5px rgba(0,0,0,.28)); clip-path: polygon(-400px -40px, 0 -40px, 0 -12px, 2px -12px, 2px 62px, 0 62px, 0 90px, -400px 90px); }
  body.hq-side-l .m3-nav .hq-dk-ex { clip-path: polygon(400px -40px, 0 -40px, 0 -12px, -2px -12px, -2px 62px, 0 62px, 0 90px, 400px 90px); }
  /* the bump and fillets are solid, in the colour the dock shows at that row, so what is behind them cannot tint them */
  .m3-nav .hq-dk-bp, .m3-nav .hq-dk-ft { background: var(--dk-solid, #243347) !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
  html:not([data-theme="dark"]) body.hq-side { --dk-solid: #F8FAFE; }
  body.hq-side-l .hq-dk-ex { right: auto; left: 100%; }
  body.hq-side-l .hq-dk-cl { right: auto; left: -2px; }
  body.hq-side-l .hq-dk-bp { right: auto; left: 0; border-radius: 0 25px 25px 0; transform: translateX(-100%); }
  body.hq-side-l .m3-nav.is-held .hq-dk-bp { transform: none; }
  body.hq-side-l .hq-dk-ft { right: auto; left: -2px; -webkit-mask: radial-gradient(circle at 100% 0, transparent 11.75px, #000 12px); mask: radial-gradient(circle at 100% 0, transparent 11.75px, #000 12px); }
  body.hq-side-l .hq-dk-ft.is-b { -webkit-mask: radial-gradient(circle at 100% 100%, transparent 11.75px, #000 12px); mask: radial-gradient(circle at 100% 100%, transparent 11.75px, #000 12px); }
  .hq-dk-w { position: absolute; right: 0; top: 0; width: 200px; height: 50px; overflow: hidden;
    -webkit-mask-image: linear-gradient(180deg, transparent, #000 30%, #000 70%, transparent); mask-image: linear-gradient(180deg, transparent, #000 30%, #000 70%, transparent); }
  body.hq-side-l .hq-dk-w { right: auto; left: 0; }
  .hq-dk-r { display: flex; flex-direction: column; align-items: flex-end; transition: transform .24s cubic-bezier(.2,.8,.2,1); }
  body.hq-side-l .hq-dk-r { align-items: flex-start; }
  .hq-dk-r span { height: 50px; flex: none; display: flex; align-items: center; padding: 0 6px 0 12px; font: 700 16px/1 var(--m-font, system-ui); letter-spacing: -.01em; color: #fff; white-space: nowrap; text-shadow: 0 1px 3px rgba(0,0,0,.5); }
  body.hq-side-l .hq-dk-r span { padding: 0 12px 0 6px; }
  /* the white pill marks the current page and glides (js/m3.js stretches it) */
  .hq-dk-pill { position: absolute; left: 3px; top: 0; width: 46px; height: 50px; border-radius: 23px; background: var(--dk-pill); z-index: -1; pointer-events: none;
    box-shadow: 0 2px 8px rgba(0,0,0,.18); transition: transform .32s cubic-bezier(.2,.8,.2,1), opacity .1s; }
  .m3-nav.is-held .hq-dk-pill { opacity: 0 !important; }
  /* items: 46x50, icon only; the current one shows its name small under a filled icon */
  html body.hq-side .m3-nav.md-pillnav .m3-nav-i, html body.hq-side .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] { width: 46px; height: 50px; padding: 0; border-radius: 23px;
    background: none !important; color: #C9D4DE !important; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; position: relative;
    transition: color .16s ease-out; -webkit-tap-highlight-color: transparent; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] { color: var(--dk-on) !important; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-i > .m3-nav-ic { color: inherit !important; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-i > span:not(.m3-nav-ic) { display: block; font: 700 9.5px/1 var(--m-font, system-ui); letter-spacing: -.01em; white-space: nowrap; max-height: 0; opacity: 0; overflow: hidden; color: inherit !important; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] > span:not(.m3-nav-ic) { max-height: 12px; opacity: 1; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-ic { width: 22px; height: 22px; transition: transform .14s cubic-bezier(.2,.8,.2,1), width .16s, height .16s; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] .m3-nav-ic { width: 20px; height: 20px; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-ic svg { position: absolute; inset: 0; width: 100% !important; height: 100% !important; transition: opacity .18s ease-out, transform .22s cubic-bezier(.2,.8,.2,1); }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-ic .hq-dk-f { opacity: 0; transform: scale(.8); }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-i[aria-current="page"].hq-dk-hasf .hq-dk-o { opacity: 0; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-ic .hq-dk-f [fill="currentColor"] { fill: currentColor; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-ic .hq-dk-f .hq-dk-in { stroke: var(--dk-pill); }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-ic .hq-dk-f .hq-dk-inf { fill: var(--dk-pill); }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-i[aria-current="page"] .hq-dk-f { opacity: 1; transform: none; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-i:active .m3-nav-ic { transform: scale(.88); transition-duration: .08s; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-ic::before { display: none !important; }
  /* while holding: the pill steps aside, the current page goes back to plain, the row under the thumb lights white */
  html body.hq-side .m3-nav.md-pillnav.is-held .m3-nav-i { color: #C9D4DE !important; }
  html body.hq-side .m3-nav.md-pillnav.is-held .m3-nav-i.is-over { color: #fff !important; }
  html body.hq-side .m3-nav.md-pillnav.is-held .m3-nav-i > span:not(.m3-nav-ic) { opacity: 0; }
  html body.hq-side .m3-nav.md-pillnav.is-held .m3-nav-i .hq-dk-f { opacity: 0; }
  html body.hq-side .m3-nav.md-pillnav.is-held .m3-nav-i .hq-dk-o { opacity: 1 !important; }
  html body.hq-side .m3-nav.md-pillnav .m3-nav-badge { position: absolute; top: -8px; right: -10px; box-shadow: 0 0 0 2px rgba(20,33,50,.9); }
  /* light mode: the same glass, frosted white instead of smoked; navy pill, dark icons and names */
  html:not([data-theme="dark"]) body.hq-side { --dk-pill: #10202E; --dk-on: #fff; }
  html:not([data-theme="dark"]) .hq-dk-base, html:not([data-theme="dark"]) .hq-dk-bp, html:not([data-theme="dark"]) .hq-dk-ft {
    background: linear-gradient(180deg, rgba(255,255,255,.55), rgba(255,255,255,.12) 45%), rgba(255,255,255,calc(var(--dk-ga) + .14)); }
  html:not([data-theme="dark"]) .hq-dk-base { box-shadow: inset 0 0 0 1px rgba(255,255,255,.7), inset 0 1px 0 rgba(255,255,255,.95), 0 0 0 1px rgba(16,32,46,.07), 0 12px 30px rgba(16,32,46,.16); }
  html:not([data-theme="dark"]) .hq-dk-bp { box-shadow: inset 0 1px 0 rgba(255,255,255,.95), 0 10px 22px rgba(16,32,46,.16); }
  html:not([data-theme="dark"]) .m3-nav.is-tk .hq-dk-base { box-shadow: none; }
  html:not([data-theme="dark"]) .m3-nav .hq-dk-ex { filter: drop-shadow(0 3px 5px rgba(16,32,46,.14)); }
  html:not([data-theme="dark"]) .hq-dk-r span { color: #10202E; text-shadow: 0 1px 2px rgba(255,255,255,.6); }
  html:not([data-theme="dark"]) .hq-dk-pill { box-shadow: 0 2px 8px rgba(16,32,46,.25); }
  html:not([data-theme="dark"]) body.hq-side .m3-nav.md-pillnav .m3-nav-i:not([aria-current]), html:not([data-theme="dark"]) body.hq-side .m3-nav.md-pillnav.is-held .m3-nav-i { color: #3E4D5E !important; }
  html:not([data-theme="dark"]) body.hq-side .m3-nav.md-pillnav.is-held .m3-nav-i.is-over { color: #10202E !important; }
  html:not([data-theme="dark"]) body.hq-side .m3-nav.md-pillnav .m3-nav-badge { box-shadow: 0 0 0 2px rgba(255,255,255,.95); }
  /* tuck off the edge while scrolling down (js/m3.js); also while typing */
  body.hq-side-r .m3-nav.md-pillnav.is-tuck, body.hq-side-r.md-pill-on.m3-nav-hide .m3-nav.md-pillnav { transform: translateX(90px); transition: transform .22s cubic-bezier(.4,0,1,1); }
  body.hq-side-l .m3-nav.md-pillnav.is-tuck, body.hq-side-l.md-pill-on.m3-nav-hide .m3-nav.md-pillnav { transform: translateX(-90px); transition: transform .22s cubic-bezier(.4,0,1,1); }
  @media (prefers-reduced-motion: reduce) {
    .hq-dk-pill, .hq-dk-ex, .hq-dk-bp, .hq-dk-r, html body.hq-side .m3-nav.md-pillnav .m3-nav-ic, html body.hq-side .m3-nav.md-pillnav .m3-nav-ic svg { transition: opacity .12s !important; transform: none; }
    .hq-dk-pill { transition: none !important; }
    html body.hq-side .m3-nav.md-pillnav, body.hq-side .m3-nav.md-pillnav.is-tuck { transform: none !important; transition: opacity .2s !important; }
    body.hq-side .m3-nav.md-pillnav.is-tuck { opacity: 0; pointer-events: none; }
  }
  body.hq-side .m3-fab { bottom: calc(16px + env(safe-area-inset-bottom, 0px)); }
  body.hq-side .m3-snack-host, body.hq-side .m3-ftb, body.hq-side .hq-notices, body.hq-side .rq-bar { bottom: calc(10px + env(safe-area-inset-bottom, 0px)); }
}
```

## 6. Page header card: `hqHero` (js/page-hero.js, whole file)

Every page on phones opens with this blue card (navy with `tone:'dark'`): a concave notch cut into the top-right corner in
`--m-bg` holding the search and bell buttons, a round icon + title + sub line, then a page-specific body
(`.pgh-big` number, `.pgh-sub`, `.pgh-chips`, `.pgh-btn`). Sparkles sit under the notch.

`js/page-hero.js` lines 1-74

```js
// Hero HQ page hero (phones and small tablets, under 1024 px; css/page-hero.css): the blue card each page opens on,
// with the page's key number and the search and bell cut-out in its top corner, like the phone Home (js/mob-dash.js).
// While the open page has one, the top bar steps aside (CSS only). Laptops and desktops never show it.
//
//   window.hqHero({ icon, title, sub, body, tone, label })  -> HTML string
//     icon   hhIcon name for the round icon beside the title     title / sub   the page name and one short line
//     body   HTML under the title (use .pgh-big, .pgh-sub, .pgh-chips / .pgh-chip, or page classes)
//     tone   '' (Hero HQ blue) or 'dark'                          label  aria-label for the section (default: title)
//   window.hqHero.phone()  -> true under 1024 px
//   window.hqHero.count(el, to, fmt, from)  counts a number up once (respects reduced motion)
(function(){
  'use strict';
  var MQ = window.matchMedia ? window.matchMedia('(max-width: 1023px)') : { matches: false };
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; }
  function unread(){ try{ return window.hhNotify && typeof window.hhNotify.unread === 'function' ? window.hhNotify.unread() : 0; }catch(e){ return 0; } }
  function notch(){
    var n = unread();
    return '<div class="pgh-notch"><button type="button" class="pgh-rb" data-pgh="search" aria-label="Search">' + ic('search', 20) + '</button>' +
      '<button type="button" class="pgh-rb" data-pgh="bell" aria-label="Notifications' + (n ? ', ' + n + ' unread' : '') + '">' + ic('bell', 20) + '<i class="pgh-dot"' + (n ? '' : ' hidden') + '></i></button></div>';
  }
  function hero(o){
    o = o || {};
    return '<section class="pgh' + (o.tone === 'dark' ? ' is-dark' : '') + (o.cls ? ' ' + o.cls : '') + '" aria-label="' + esc(o.label || o.title || '') + '">' + notch() +
      '<div class="pgh-who">' + (o.icon ? '<span class="pgh-ic" aria-hidden="true">' + ic(o.icon, 22) + '</span>' : '') +
      '<div class="pgh-tt"><h1 class="pgh-title">' + (o.titleHtml || esc(o.title || '')) + '</h1>' + (o.sub != null && o.sub !== '' ? '<span class="pgh-subt">' + (o.subHtml || esc(o.sub)) + '</span>' : '') + '</div></div>' +
      (o.body || '') + '</section>';
  }
  hero.phone = function(){ return !!MQ.matches; };
  hero.count = function(el, to, fmt, from){
    if(!el) return; fmt = fmt || function(n){ return '$' + Math.round(n).toLocaleString('en-US'); }; from = from || 0;
    if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches){ el.textContent = fmt(to); return; }
    var t0 = performance.now(), d = 900;
    (function step(t){ var k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if(k < 1) requestAnimationFrame(step); })(t0);
  };
  window.hqHero = hero;

  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-pgh]'); if(!b) return;
    var a = b.getAttribute('data-pgh');
    if(a === 'search'){ var p = document.getElementById('m-search-pill'); if(p) p.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, metaKey: true, bubbles: true })); }
    else if(a === 'bell'){ if(window.hhNotify && window.hhNotify.togglePanel) window.hhNotify.togglePanel(b); else if(window.goTo) window.goTo('announcements'); }
  });
  // Offline saves: the top bar's "waiting to send" button (js/outbox.js, #m-outbox) steps into the open page's hero
  // cut-out while the top bar is hidden, and goes back when it's shown again. The node itself moves, so its id and
  // its popover keep working; a hero that re-renders gets it again.
  var ob = null, obHome = null, obNext = null, obBusy = false;
  var obWatched = false;
  function placeOutbox(){
    if(obBusy) return;
    ob = ob || document.getElementById('m-outbox'); if(!ob) return;
    if(!obWatched && window.MutationObserver){ obWatched = true; new MutationObserver(placeOutbox).observe(ob, { attributes: true, attributeFilter: ['hidden'] }); }
    if(!obHome){ obHome = ob.parentNode; obNext = ob.nextSibling; }
    var h = MQ.matches && !ob.hidden ? document.querySelector('.screen.active .pgh') : null, n = h && h.querySelector('.pgh-notch');
    var cur = document.querySelector('.pgh.has-ob');
    if(cur && cur !== h) cur.classList.remove('has-ob');
    if(n){ if(ob.parentNode !== n){ obBusy = true; n.insertBefore(ob, n.firstChild); obBusy = false; } if(!h.classList.contains('has-ob')) h.classList.add('has-ob'); }
    else if(obHome && ob.parentNode !== obHome){ obBusy = true; obHome.insertBefore(ob, obNext && obNext.parentNode === obHome ? obNext : null); obBusy = false; }
  }
  function watchOutbox(){
    if(!window.MutationObserver) return;
    new MutationObserver(placeOutbox).observe(document.body, { childList: true, subtree: true });
    var scr = document.querySelectorAll('.screen'); for(var i = 0; i < scr.length; i++) new MutationObserver(placeOutbox).observe(scr[i], { attributes: true, attributeFilter: ['class'] });
    if(MQ.addEventListener) MQ.addEventListener('change', placeOutbox);
    placeOutbox();
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchOutbox); else watchOutbox();

  // Keep every hero's bell dot in step with the unread count.
  document.addEventListener('hh-notify-change', function(){
    var n = unread();
    document.querySelectorAll('.pgh [data-pgh="bell"]').forEach(function(b){ b.setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' unread' : '')); var d = b.querySelector('.pgh-dot'); if(d) d.hidden = !n; });
  });
})();
```

## 7. Page header card CSS (css/page-hero.css, whole file)

`css/page-hero.css` lines 1-136

```css
/* Hero HQ page hero (js/page-hero.js): phones and small tablets only. */
.pgh { display: none; }
@media (max-width: 1023px) {
  .pgh { --pgh-bg: var(--m-bg, #EEF2F6); --pgh-card: var(--m-surface, #fff);
    display: block; position: relative; background: #0074BA; color: #fff; border-radius: 30px; padding: 16px; margin: 0 0 14px;
    font-feature-settings: 'tnum' 1; }
  .pgh.is-dark { background: #10202E; }
  [data-theme="dark"] .pgh.is-dark, .dark .pgh.is-dark { background: #0B1520; box-shadow: inset 0 0 0 1px #24344A; }
  .pgh * { box-sizing: border-box; }
  .pgh-notch { position: absolute; top: 0; right: 0; width: 118px; height: 62px; background: var(--pgh-bg); border-bottom-left-radius: 26px;
    display: flex; gap: 8px; justify-content: flex-end; padding: 0 0 8px 10px; }
  .pgh-notch::before, .pgh-notch::after { content: ''; position: absolute; width: 26px; height: 26px; background: radial-gradient(circle at 0 100%, transparent 25.5px, var(--pgh-bg) 26px); }
  .pgh-notch::before { top: 0; left: -26px; } .pgh-notch::after { bottom: -26px; right: 0; }
  .pgh .pgh-rb { width: 52px; height: 52px; border-radius: 50%; background: var(--pgh-card); color: var(--m-text, #10202E); display: grid; place-items: center; position: relative; flex: none; border: 0; padding: 0; cursor: pointer; }
  .pgh .pgh-rb svg { width: 20px; height: 20px; }
  .pgh .pgh-rb:focus-visible { outline: 2px solid #0074BA; outline-offset: 2px; }
  .pgh-dot { position: absolute; top: 13px; right: 14px; width: 9px; height: 9px; border-radius: 50%; background: #E0533D; border: 2px solid var(--pgh-card); }
  .pgh-dot[hidden] { display: none; }
  .pgh-who { display: flex; align-items: center; gap: 11px; padding-right: 120px; min-height: 46px; }
  .pgh-ic { width: 44px; height: 44px; border-radius: 50%; background: rgba(255,255,255,.2); display: grid; place-items: center; flex: none; color: #fff; }
  .pgh-ic svg { width: 22px; height: 22px; }
  .pgh-tt { min-width: 0; }
  .pgh .pgh-title { display: block; margin: 0; font-size: 19px; font-weight: 700; line-height: 1.2; letter-spacing: -.01em; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pgh-subt { display: block; font-size: 13px; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pgh-big { font-size: 46px; font-weight: 800; letter-spacing: -.03em; line-height: 1; margin-top: 22px; }
  .pgh-big u { text-decoration: none; font-size: 17px; font-weight: 600; letter-spacing: 0; opacity: .85; margin-left: 6px; }
  .pgh-sub { font-size: 14px; opacity: .88; margin-top: 6px; }
  .pgh-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
  .pgh-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 99px; font-size: 13px; font-weight: 700; background: rgba(255,255,255,.18); color: #fff; border: 0; }
  .pgh-chip.red { background: #FFE1DB; color: #9B2C1C; }
  .pgh-chip.ok { background: #D7F5E6; color: #0F6143; }
  .pgh .pgh-btn { display: flex; width: 100%; align-items: center; justify-content: center; gap: 9px; min-height: 52px; border-radius: 99px; background: #fff; color: #0074BA; font: 700 16px var(--m-font, Inter, sans-serif); margin-top: 16px; border: 0; cursor: pointer; }
  .pgh .pgh-btn:active { transform: scale(.98); }
  /* The open page's hero carries search and the bell, so the top bar steps aside. */
  body:has(.screen.active .pgh) #m-topbar { display: none !important; }
  html body.m-topbar-on .screen.active:has(.pgh):not(#login) { padding-top: calc(env(safe-area-inset-top, 0px) + 10px) !important; }
}
@media (max-width: 1023px) and (prefers-reduced-motion: no-preference) {
  .pgh { animation: pgh-in .34s cubic-bezier(.2,.8,.2,1) both; }
  @keyframes pgh-in { from { opacity: 0; transform: translateY(8px); } }
}
/* The "waiting to send" button (js/outbox.js) sits in the cut-out while the top bar is hidden (js/page-hero.js). */
@media (max-width: 1023px) {
  .pgh.has-ob .pgh-notch { width: auto; }
  .pgh.has-ob .pgh-who { padding-right: 184px; }
  .pgh-notch .m-outbox { margin: 0; height: 52px; }
  .pgh-notch .m-outbox-pill { height: 52px; min-width: 52px; padding: 0 12px; gap: 4px; border-radius: 26px; font-size: 0; justify-content: center; }
  .pgh-notch .m-outbox-pill .m-outbox-n { font-size: 14px; font-weight: 700; }
}
/* Commercial & Drone Quote (js/calc.js): a short header, then the calculator; its own action row steps aside. */
@media (max-width: 1023px) {
  #calc:has(#hq-calc-hero .pgh) > .tool-topbar { display: none !important; }
  #hq-calc-hero .pgh { margin-bottom: 12px; }
  #hq-calc-hero .pgh-chip { min-height: 36px; padding: 6px 14px; cursor: pointer; }
  #hq-calc-hero .pgh-chip svg { width: 16px; height: 16px; }
  body.hq-calc-full #hq-calc-hero { display: none; }
}

/* Window Hero sparkles: four-pointed stars like the ones beside the logo, white at low opacity, tucked into the corner
   just under the search and bell cut-out, small and faint so they never sit behind text or bars. One background layer, so nothing overflows. */
:root { --hq-sparkles: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='164' height='64' viewBox='0 0 164 64'%3E%3Cpath fill='%23fff' fill-opacity='0.13' d='M112 12Q114.64 31.36 134 34Q114.64 36.64 112 56Q109.36 36.64 90 34Q109.36 31.36 112 12Z'/%3E%3Cpath fill='%23fff' fill-opacity='0.16' d='M146 3Q147.08 10.92 155 12Q147.08 13.08 146 21Q144.92 13.08 137 12Q144.92 10.92 146 3Z'/%3E%3Cpath fill='%23fff' fill-opacity='0.12' d='M72 16Q72.72 21.28 78 22Q72.72 22.72 72 28Q71.28 22.72 66 22Q71.28 21.28 72 16Z'/%3E%3Cpath fill='%23fff' fill-opacity='0.11' d='M150 46Q150.72 51.28 156 52Q150.72 52.72 150 58Q149.28 52.72 144 52Q149.28 51.28 150 46Z'/%3E%3C/svg%3E"); }
@media (max-width: 1023px) { html .pgh:is(*, .is-dark.is-dark) { background-image: var(--hq-sparkles); background-position: right 6px top 64px; background-size: 164px 64px; background-repeat: no-repeat; } }
```

## 8. Wide phones (foldable inner screen, 720-1023px): `body.mdash-wide`

Home becomes two cards across the top (hero 1.1fr | team goal or My upsells 1fr) and two columns below. The hero's
top-left corner is cut out for the account button (`.md-lnotch`); the right card's top-right corner holds search and the
bell (`.md-notch`). The 700-1179px rail sits on the left. The JS that builds it (`two()`) is quoted in pages.md.

`css/mob-dash.css` lines 300-336

```css
/* ---------- Wide phones (a foldable's inner screen, 720 to 1023px): two cards across the top, two columns below ----------
   The left card has its top-left corner cut out for the account button, the right card its top-right corner for search
   and the bell, so neither sits under the status bar. The page keeps clear of the screen's curved or notched edge. */
@media (min-width: 720px) and (max-width: 1023px) {
  body.mdash-wide #mdash { padding-left: max(18px, env(safe-area-inset-left, 0px)); padding-right: max(18px, env(safe-area-inset-right, 0px)); padding-top: 4px; }
  body.mdash-wide .md-top { display: grid; grid-template-columns: 1.1fr 1fr; gap: 14px; align-items: stretch; }
  body.mdash-wide .md-top > .md-hero { min-width: 0; display: flex; flex-direction: column; }
  body.mdash-wide .md-top > .md-hero > .md-spill { align-self: flex-start; }
  body.mdash-wide .md-top > .md-hero > :last-child { margin-top: auto; padding-top: 0; }
  body.mdash-wide .md-top > .md-hero > :nth-last-child(2) { margin-bottom: 16px; }
  /* dark mode: the thin outline on the navy cards can't follow the cut-out corners, so it goes */
  [data-theme="dark"] body.mdash-wide #mdash :is(.md-top > .md-hero.is-dark, .md-side > .md-trend), .dark body.mdash-wide #mdash :is(.md-top > .md-hero.is-dark, .md-side > .md-trend) { box-shadow: none; }
  /* the left cut-out, a mirror of the right one */
  .md-lnotch { position: absolute; top: 0; left: 0; width: 66px; height: 66px; background: var(--md-bg); border-bottom-right-radius: 26px; padding: 0 10px 10px 0; display: grid; }
  .md-lnotch::before, .md-lnotch::after { content: ''; position: absolute; width: 26px; height: 26px;
    background: radial-gradient(circle at 100% 100%, transparent 25.5px, var(--md-bg) 26px); }
  .md-lnotch::before { top: 0; right: -26px; } .md-lnotch::after { bottom: -26px; left: 0; }
  #mdash .md-lnotch .md-av { width: 56px; height: 56px; background: #10202E; color: #fff; font-size: 16px; }
  [data-theme="dark"] #mdash .md-lnotch .md-av, .dark #mdash .md-lnotch .md-av { background: var(--md-card); color: var(--md-ink); }
  .md-who.is-w { padding: 0 0 0 64px; min-height: 40px; margin-top: -4px; }
  /* the right card: the team goal (managers) or My upsells (techs), with search and the bell in its corner */
  .md-side { position: relative; display: flex; min-width: 0; }
  .md-side .md-notch { z-index: 2; }
  #mdash .md-side > .md-goal { margin-top: 0; border-radius: 30px; padding: 20px; display: flex; flex-direction: column; flex: 1; }
  #mdash .md-side > .md-goal .l { padding-right: 120px; }
  #mdash .md-side > .md-goal .v { font-size: 46px; margin-top: auto; padding-top: 16px; }
  #mdash .md-side > .md-goal > .md-go { display: none; }
  #mdash .md-side > .md-trend { border-radius: 30px; flex: 1; min-height: 236px; padding-top: 20px; }
  #mdash .md-side > .md-trend :is(.l, .s) { padding-left: 20px; padding-right: 130px; }
  #mdash .md-side > .md-trend .big { padding-left: 20px; font-size: 40px; }
  #mdash .md-side > .md-trend .tag { margin-left: 20px; }
  body.mdash-wide .md-cols { display: grid; grid-template-columns: 1.1fr 1fr; gap: 0 14px; align-items: start; }
  body.mdash-wide .md-col { min-width: 0; }
  body.mdash-wide .md-col > .md-sh:first-child { margin-top: 20px; }
  body.mdash-wide .md-col > .md-eq-slot:first-child + .md-week, body.mdash-wide .md-col > .md-week:first-child { margin-top: 16px; }
  body.mdash-wide .md-col .md-bento .md-t { min-height: 150px; }
}
```

