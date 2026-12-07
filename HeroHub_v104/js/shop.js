// Hero HQ "Shop" theme extras (css/shop.css). Only while Settings > Appearance is Shop (html[data-skin="shop"]):
// Home gets the shop TV's pieces, from this week's real points (window.hqPoints in js/preload.js):
//   - a Live pill and the "week ends in" countdown (weeks end Sunday 23:59 New York time, window.hqPointRange)
//   - the podium (top three: spotlight, gold card with shine and crown, spinning ring, thin rank numbers) and the
//     next two in chase rows (you are highlighted)
//   - a ticker of the week's points (who scored what)
// Phones and the Duo: added to the phone Home (#mdash, js/mob-dash.js) under the header; on the wide Duo at the top of
// the left column. Desktop: one row above the dashboard grid. Nothing is added in any other theme.
(function(){
  'use strict';
  var HUES = [160, 210, 25, 190, 45, 340, 130, 0, 200, 15];
  var S = { rows: null, at: 0, loading: false, tick: null };
  function on(){ return document.documentElement.getAttribute('data-skin') === 'shop'; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function hue(s){ var h = 0; s = String(s || ''); for(var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return HUES[h % HUES.length]; }
  function initials(n){ return String(n || '').trim().split(/\s+/).map(function(p){ return p.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?'; }
  function short(n){ var p = String(n || '').trim().split(/\s+/); return p.length > 1 ? p[0] + ' ' + p[p.length - 1].charAt(0) + '.' : (p[0] || ''); }
  function first(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }
  function meId(){ var u = window.authUser || {}; return String(u.uid || '').toLowerCase(); }
  function plural(n, a, b){ return n + ' ' + (n === 1 ? a : (b || a + 's')); }

  async function load(force){
    if(S.loading || (!force && S.rows && Date.now() - S.at < 60000) || typeof window.hqPoints !== 'function' || typeof window.hqPointRange !== 'function') return;
    S.loading = true;
    try{ var r = window.hqPointRange('week'); S.rows = await window.hqPoints(r.from, r.to); }
    catch(e){ S.rows = S.rows || []; }
    S.loading = false; S.at = Date.now(); paint(true);
  }

  // ---------- pieces ----------
  function countdown(){
    var end = window.hqPointRange ? window.hqPointRange('week').to.getTime() : Date.now();
    var s = Math.max(0, Math.floor((end - Date.now()) / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    var two = function(n){ return String(n).padStart(2, '0'); };
    return '<span class="shop-cd" role="timer" aria-label="Week ends in ' + plural(d, 'day') + ', ' + plural(h, 'hour') + ', ' + plural(m, 'minute') + '"><span aria-hidden="true">Week ends in</span>' +
      '<b aria-hidden="true">' + d + '<small>days</small></b><b aria-hidden="true">' + two(h) + '<small>hrs</small></b><b aria-hidden="true">' + two(m) + '<small>min</small></b></span>';
  }
  function live(){ return '<div class="shop-live"><span class="shop-pill"><i aria-hidden="true"></i>Live</span>' + countdown() + '</div>'; }
  function av(r, cls){ return '<span class="' + cls + '" style="--h:' + hue(r.name) + '" aria-hidden="true"><span>' + esc(initials(r.name)) + '</span></span>'; }
  function crown(){ return '<svg class="shop-crown" viewBox="0 0 26 18" fill="currentColor" aria-hidden="true"><path d="M1 4l6 5 6-8 6 8 6-5-2 13H3z"/></svg>'; }
  function card(r, k){
    if(!r) return '';
    return '<div class="shop-pc r' + k + '" role="listitem" aria-label="' + ['', 'First', 'Second', 'Third'][k] + ': ' + esc(r.name) + ', ' + plural(r.total, 'point') + '">' +
      (k === 1 ? '<span class="shop-sheen" aria-hidden="true"></span>' : '') + '<span class="shop-rk" aria-hidden="true">' + k + '</span>' + (k === 1 ? crown() : '') +
      av(r, 'shop-av') + '<span class="shop-nm" aria-hidden="true">' + esc(short(r.name)) + '</span><span class="shop-pt" aria-hidden="true">' + r.total + '</span></div>';
  }
  function why(r){
    var bits = [];
    if(r.upsells) bits.push(plural(r.upsells, 'upsell'));
    if(r.reviews) bits.push(plural(r.reviews, 'five-star'));
    if(r.asked) bits.push(r.asked + ' asked by name');
    return bits.slice(0, 2).join(', ');
  }
  function podium(){
    var rows = (S.rows || []).filter(function(r){ return r.total > 0; });
    var head = '<div class="shop-pod-h"><h3>This week</h3><button type="button" data-shop-go="leaderboard">Leaderboard</button></div>';
    if(!S.rows) return '<section class="shop-pod" aria-label="This week’s leaders">' + head + '<div class="shop-empty">Loading the week…</div></section>';
    if(!rows.length) return '<section class="shop-pod" aria-label="This week’s leaders">' + head + '<div class="shop-empty">No points yet this week. Approved upsells and five-star reviews put people on the podium.</div></section>';
    var top = rows[0].total || 1, me = meId(), chase = rows.slice(3, 5);
    var mine = rows.findIndex(function(r){ return r.staff_id === me; });
    if(mine > 4) chase = [rows[3], rows[mine]];
    return '<section class="shop-pod" aria-label="This week’s leaders">' + head +
      '<div class="shop-stage" role="list">' + card(rows[1], 2) + card(rows[0], 1) + card(rows[2], 3) + '</div>' +
      (chase.length ? '<div class="shop-chase">' + chase.map(function(r){
        var n = rows.indexOf(r) + 1, w = why(r);
        return '<div class="shop-lr' + (r.staff_id === me ? ' me' : '') + '"><span class="n">' + n + '</span><span class="a" style="--h:' + hue(r.name) + '" aria-hidden="true">' + esc(initials(r.name)) + '</span>' +
          '<span class="t">' + esc(short(r.name)) + (r.staff_id === me ? ' (you)' : '') + (w ? '<small>' + esc(w) + '</small>' : '') + '</span>' +
          '<span class="p">' + r.total + '<i aria-hidden="true"><b style="width:' + Math.max(4, Math.round(r.total / top * 100)) + '%"></b></i></span></div>';
      }).join('') + '</div>' : '') + '</section>';
  }
  function spotlight(){
    var r = (S.rows || []).filter(function(x){ return x.total > 0; })[0]; if(!r) return '';
    var w = why(r);
    return '<section class="shop-spot" aria-label="Spotlight: ' + esc(r.name) + '"><span class="shop-sheen" aria-hidden="true"></span><h3>Spotlight</h3><div class="shop-spot-b">' + av(r, 'shop-av') +
      '<span><b>' + esc(r.name) + '</b>' + (w ? '<small>' + esc(w) + ' this week</small>' : '') + '<span class="pts"><em>' + r.total + '</em>' + (r.total === 1 ? 'point' : 'points') + '</span></span></div></section>';
  }
  function ticker(){
    var items = [];
    (S.rows || []).filter(function(r){ return r.total > 0; }).slice(0, 8).forEach(function(r, i){
      var nm = '<b>' + esc(first(r.name)) + '</b>';
      if(i === 0) items.push(nm + ' leads the week with ' + plural(r.total, 'point'));
      if(r.upsells) items.push(nm + ' ' + plural(r.upsells, 'approved upsell') + ' <em>+' + r.upsells * 3 + '</em>');
      if(r.reviews) items.push(nm + ' ' + plural(r.reviews, 'five-star review') + ' <em>+' + r.reviews * 5 + '</em>');
      if(r.asked) items.push(nm + ' asked for by name <em>+' + r.asked * 5 + '</em>');
      if(r.compliments) items.push(nm + ' ' + plural(r.compliments, 'customer compliment') + ' <em>+' + r.compliments * 2 + '</em>');
    });
    if(!items.length) return '';
    var run = items.map(function(t){ return '<span>' + t + '</span>'; }).join('');
    return '<div class="shop-tk" role="marquee" aria-label="This week’s points"><b><i aria-hidden="true"></i>Live</b><div class="shop-tk-w"><div class="shop-tk-r" style="--tk-s:' + Math.max(24, items.length * 7) + 's">' + run + '' + run.replace(/<span>/g, '<span aria-hidden="true">') + '</div></div></div>';
  }

  // ---------- placing them ----------
  function phoneBlock(){ var d = document.createElement('div'); d.className = 'shop-only shop-block'; d.innerHTML = live() + podium() + ticker(); return d; }
  function deskBlock(){ var d = document.createElement('section'); d.className = 'shop-desk shop-block'; d.setAttribute('aria-label', 'This week in the shop');
    d.innerHTML = podium() + '<div class="shop-side">' + live() + spotlight() + ticker() + '</div>'; return d; }
  function paint(force){
    var md = document.getElementById('mdash'), grid = document.getElementById('hq-dash');
    if(!on()){ [].forEach.call(document.querySelectorAll('.shop-block'), function(b){ b.remove(); }); notches(); return; }
    if(md && document.body.classList.contains('mdash-on')){
      var old = md.querySelector('.shop-block');
      if(force || !old){
        if(old) old.remove();
        var b = phoneBlock(), col = md.querySelector('.md-cols > .md-col'), hero = md.querySelector(':scope > .md-hero');
        if(col) col.insertBefore(b, col.firstChild); else if(hero) hero.insertAdjacentElement('afterend', b); else md.insertBefore(b, md.firstChild);
      }
    }
    if(grid && grid.parentNode && !document.body.classList.contains('mdash-on')){
      var od = grid.parentNode.querySelector(':scope > .shop-desk');
      if(force || !od){ if(od) od.remove(); grid.parentNode.insertBefore(deskBlock(), grid); }
    }
    // initials circles elsewhere on Home and in the Leaderboard list take one hue per person, like the podium's
    [].forEach.call(document.querySelectorAll('#mdash .md-ra:not([data-shop-h]), .pgx-pod .pgx-pa:not([data-shop-h]), #leaderboard .lbp-av:not([data-shop-h])'), function(el){ el.setAttribute('data-shop-h', ''); el.style.setProperty('--h', hue(el.closest('[title]') ? el.closest('[title]').getAttribute('title') : el.textContent)); });
    if(!S.rows) load();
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
  function tickCountdown(){ if(!on()) return; [].forEach.call(document.querySelectorAll('.shop-block .shop-cd'), function(el){ el.outerHTML = countdown(); }); }

  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-shop-go]'); if(!b) return;
    if(typeof window.goTo === 'function') window.goTo(b.getAttribute('data-shop-go'));
  });
  document.addEventListener('hh-theme-change', function(){ paint(true); if(on()) load(); });
  var queued = false;
  new MutationObserver(function(){ if(queued || (!on() && !document.querySelector('.shop-block, [data-shop-n]'))) return; queued = true; requestAnimationFrame(function(){ queued = false; paint(false); }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  // the theme switch animates, so data-skin changes a moment after hh-theme-change: follow the attribute itself
  new MutationObserver(function(){ paint(true); if(on()) load(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] });
  var rz = 0; window.addEventListener('resize', function(){ clearTimeout(rz); rz = setTimeout(function(){ if(on() || document.querySelector('[data-shop-n]')) notches(); }, 150); });
  setInterval(tickCountdown, 30000);
  setInterval(function(){ if(on() && document.visibilityState === 'visible') load(); }, 120000);
  window.hqShop = { refresh: function(){ return load(true); }, paint: paint };
  if(document.readyState !== 'loading') paint(false); else document.addEventListener('DOMContentLoaded', function(){ paint(false); });
})();
