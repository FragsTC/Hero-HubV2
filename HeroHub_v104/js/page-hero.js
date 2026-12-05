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
  // Keep every hero's bell dot in step with the unread count.
  document.addEventListener('hh-notify-change', function(){
    var n = unread();
    document.querySelectorAll('.pgh [data-pgh="bell"]').forEach(function(b){ b.setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' unread' : '')); var d = b.querySelector('.pgh-dot'); if(d) d.hidden = !n; });
  });
})();
