// Hero HQ "Shop" theme extras (css/shop.css). Only while Settings > Appearance is Shop (html[data-skin="shop"]):
//   - initials circles on the Leaderboard take one hue per person;
//   - page-header cut-out corners (notches) are cut into the card's glass instead of patched over (see notches()).
// The shop TV's podium, Live pill and points ticker used to be added to the old Home here; Home is React now
// (src/home) and does not show them.
(function(){
  'use strict';
  var HUES = [160, 210, 25, 190, 45, 340, 130, 0, 200, 15];
  function on(){ return document.documentElement.getAttribute('data-skin') === 'shop'; }
  function hue(s){ var h = 0; s = String(s || ''); for(var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return HUES[h % HUES.length]; }
  function paint(){
    if(!on()){ notches(); return; }
    // initials circles in the Leaderboard take one hue per person
    [].forEach.call(document.querySelectorAll('.pgx-pod .pgx-pa:not([data-shop-h]), #leaderboard .lbp-av:not([data-shop-h])'), function(el){ el.setAttribute('data-shop-h', ''); el.style.setProperty('--h', hue(el.closest('[title]') ? el.closest('[title]').getAttribute('title') : el.textContent)); });
    notches();
  }
  // Cut-out corners (the search / bell notch on the right, the initials notch on the left): other themes paint a patch in
  // the page colour over the card. Shop's page is a moving glow, so a patch shows as a dark square. Instead the card's
  // glass is cut to shape (css/shop.css, [data-shop-n]); here each card learns which notches it has and their size.
  var NOTCH = '.md-notch, .md-lnotch, .pgh-notch, .pgh-lnotch, .bq-lnotch, .lb-notch';
  function notches(){
    var seen = new Set();
    if(on()) [].forEach.call(document.querySelectorAll(NOTCH), function(n){
      var c = n.parentElement; if(!c || !n.offsetParent || getComputedStyle(n).position !== 'absolute') return;
      var nr = n.getBoundingClientRect(), cr = c.getBoundingClientRect(); if(!nr.width || !cr.width) return;
      var side = Math.abs(nr.right - cr.right) < 3 ? 'r' : Math.abs(nr.left - cr.left) < 3 ? 'l' : ''; if(!side || Math.abs(nr.top - cr.top) > 3) return;
      // a notch that sits in a plain column wrapper (Home's right column) belongs to the card under it in that corner
      if(!c.hasAttribute('data-shop-n') && getComputedStyle(c).backgroundImage === 'none' && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(c).backgroundColor)){
        var under = [].filter.call(c.children, function(k){ if(k === n || !k.offsetParent) return false; var kr = k.getBoundingClientRect();
          return Math.abs(kr.top - cr.top) < 3 && (side === 'r' ? Math.abs(kr.right - cr.right) < 3 : Math.abs(kr.left - cr.left) < 3); })[0];
        if(!under) return;
        c = under; cr = c.getBoundingClientRect();
      }
      n.setAttribute('data-shop-notch', '');
      var had = seen.has(c) ? c.getAttribute('data-shop-n') : ''; seen.add(c);
      c.setAttribute('data-shop-n', (had + side).split('').sort().join('').replace(/(.)\1/, '$1'));
      c.style.setProperty(side === 'r' ? '--snr-w' : '--snl-w', Math.round(nr.width) + 'px');
      c.style.setProperty(side === 'r' ? '--snr-h' : '--snl-h', Math.round(nr.height) + 'px');
    });
    [].forEach.call(document.querySelectorAll('[data-shop-n]'), function(c){ if(!seen.has(c)) c.removeAttribute('data-shop-n'); });
    if(!on()) [].forEach.call(document.querySelectorAll('[data-shop-notch]'), function(n){ n.removeAttribute('data-shop-notch'); });
  }
  document.addEventListener('hh-theme-change', paint);
  var queued = false;
  new MutationObserver(function(){ if(queued || (!on() && !document.querySelector('[data-shop-n]'))) return; queued = true; requestAnimationFrame(function(){ queued = false; paint(); }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  // the theme switch animates, so data-skin changes a moment after hh-theme-change: follow the attribute itself
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] });
  var rz = 0; window.addEventListener('resize', function(){ clearTimeout(rz); rz = setTimeout(function(){ if(on() || document.querySelector('[data-shop-n]')) notches(); }, 150); });
  window.hqShop = { paint: paint };
  if(document.readyState !== 'loading') paint(); else document.addEventListener('DOMContentLoaded', paint);
})();
