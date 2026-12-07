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
  function initials(){
    var u = window.authUser || {}, n = String(u.username || u.displayName || '').trim();
    return n.split(/\s+/).map(function(p){ return p.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?';
  }
  // The account button in a cut-out of the hero's top-left corner, like Home on a foldable's inner screen.
  function lnotch(){ return '<div class="pgh-lnotch"><button type="button" class="pgh-av" data-pgh="account" aria-haspopup="menu" aria-expanded="false" aria-label="Account and settings">' + esc(initials()) + '</button></div>'; }
  function hero(o){
    o = o || {};
    var a = o.aside;
    var h = '<section class="pgh' + (o.tone === 'dark' ? ' is-dark' : '') + (o.cls ? ' ' + o.cls : '') + (a ? ' has-aside' : '') + '" aria-label="' + esc(o.label || o.title || '') + '">' + notch() + (a ? lnotch() : '') +
      '<div class="pgh-who">' + (o.icon ? '<span class="pgh-ic" aria-hidden="true">' + ic(o.icon, 22) + '</span>' : '') +
      '<div class="pgh-tt"><h1 class="pgh-title">' + (o.titleHtml || esc(o.title || '')) + '</h1>' + (o.sub != null && o.sub !== '' ? '<span class="pgh-subt">' + (o.subHtml || esc(o.sub)) + '</span>' : '') + '</div></div>' +
      (o.body || '') + '</section>';
    if(!a) return h;
    // A second card beside the hero (Duo inner screen) or under it (Duo cover screen): { title, meta, html, label, cls }.
    // Beside it, search and the bell move to its corner and the account button takes the hero's left corner.
    return '<div class="pgh-split' + (a.cls ? ' ' + a.cls : '') + '">' + h + '<section class="pgh-aside" aria-label="' + esc(a.label || a.title || '') + '">' + notch().replace('pgh-notch', 'pgh-notch is-aside') +
      '<div class="pgh-ah"><h2>' + esc(a.title || '') + '</h2>' + (a.meta ? '<span>' + esc(a.meta) + '</span>' : '') + '</div>' + (a.html || '') + '</section></div>';
  }
  hero.phone = function(){ return !!MQ.matches; };
  hero.count = function(el, to, fmt, from){
    if(!el) return; fmt = fmt || function(n){ return '$' + Math.round(n).toLocaleString('en-US'); }; from = from || 0;
    if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches){ el.textContent = fmt(to); return; }
    var t0 = performance.now(), d = 900;
    (function step(t){ var k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if(k < 1) requestAnimationFrame(step); })(t0);
  };
  window.hqHero = hero;

  // The hero slides in once, when you arrive on a page. Pages redraw their hero when you tap something in it (a tab,
  // a day, a filter), and that redraw used to replay the slide-in, so the header flashed on every tap. A hero drawn
  // more than a moment after its page opened is marked still.
  var shownAt = {};
  function scrOf(el){ var s = el.closest && el.closest('.screen'); return s; }
  new MutationObserver(function(recs){
    var now = Date.now();
    recs.forEach(function(r){
      if(r.type === 'attributes'){
        var t = r.target;
        if(t.classList && t.classList.contains('screen') && t.classList.contains('active') && !(r.oldValue || '').split(/\s+/).includes('active')) shownAt[t.id] = now;
        return;
      }
      r.addedNodes.forEach(function(n){
        if(n.nodeType !== 1) return;
        var list = n.classList && n.classList.contains('pgh') ? [n] : (n.querySelectorAll ? n.querySelectorAll('.pgh') : []);
        Array.prototype.forEach.call(list, function(h){
          var sc = scrOf(h); if(!sc || !sc.classList.contains('active')) return;
          if(shownAt[sc.id] == null) shownAt[sc.id] = now;
          if(now - shownAt[sc.id] > 600) h.classList.add('pgh-still');
        });
      });
    });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });

  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-pgh]'); if(!b) return;
    var a = b.getAttribute('data-pgh');
    if(a === 'search'){ var p = document.getElementById('m-search-pill'); if(p) p.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, metaKey: true, bubbles: true })); }
    else if(a === 'account'){ if(window.hhAccountMenu) window.hhAccountMenu(b); else if(window.goTo) window.goTo('settings'); }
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
    // The visible cut-out: in a split header it's the side card's on the inner screen, the hero's otherwise.
    var n = null;
    if(MQ.matches && !ob.hidden){ var ns = document.querySelectorAll('.screen.active .pgh-notch'); for(var i = 0; i < ns.length && !n; i++) if(ns[i].getClientRects().length) n = ns[i]; }
    var h = n && n.closest('.pgh, .pgh-aside');
    var cur = document.querySelector('.pgh.has-ob, .pgh-aside.has-ob');
    if(cur && cur !== h) cur.classList.remove('has-ob');
    if(n){ if(ob.parentNode !== n){ obBusy = true; n.insertBefore(ob, n.firstChild); obBusy = false; } if(!h.classList.contains('has-ob')) h.classList.add('has-ob'); }
    else if(obHome && ob.parentNode !== obHome){ obBusy = true; obHome.insertBefore(ob, obNext && obNext.parentNode === obHome ? obNext : null); obBusy = false; }
  }
  function watchOutbox(){
    if(!window.MutationObserver) return;
    new MutationObserver(placeOutbox).observe(document.body, { childList: true, subtree: true });
    var scr = document.querySelectorAll('.screen'); for(var i = 0; i < scr.length; i++) new MutationObserver(placeOutbox).observe(scr[i], { attributes: true, attributeFilter: ['class'] });
    if(MQ.addEventListener){ MQ.addEventListener('change', placeOutbox); var MW = window.matchMedia('(min-width: 720px)'); if(MW.addEventListener) MW.addEventListener('change', placeOutbox); }
    placeOutbox();
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchOutbox); else watchOutbox();

  // Keep every hero's bell dot in step with the unread count.
  document.addEventListener('hh-notify-change', function(){
    var n = unread();
    document.querySelectorAll('.pgh [data-pgh="bell"]').forEach(function(b){ b.setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' unread' : '')); var d = b.querySelector('.pgh-dot'); if(d) d.hidden = !n; });
  });
})();
