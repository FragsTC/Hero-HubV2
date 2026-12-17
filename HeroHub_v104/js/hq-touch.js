// Two small pieces that work on every page:
// 1. Pull down to refresh. The installed app (Home Screen icon) has no browser reload, so pulling the page down from
//    the very top fills a small blue ring; let go once it's full and the open page loads its data again in place
//    and says "Up to date". In a browser tab the browser's own pull to refresh is left alone.
// 2. Keyboard focus stays inside an open pop-up window. Tab and Shift+Tab cycle through the window's own controls,
//    focus moves into a window when it opens, and goes back to where it was when it closes.
(function(){
  'use strict';

  // ---------- shared: the pop-up window on top, if any ----------
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
  function shown(el){
    if(!el || !el.isConnected || el.closest('[hidden], [inert]')) return false;
    if(!el.getClientRects().length) return false;
    var cs = getComputedStyle(el);
    if(cs.visibility === 'hidden' || cs.display === 'none') return false;
    // Parked windows: faded out with clicks off, or moved off the screen.
    if(cs.pointerEvents === 'none' && parseFloat(cs.opacity) === 0) return false;
    var r = el.getBoundingClientRect();
    return r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight;
  }
  function topModal(){
    var l = document.querySelectorAll('[aria-modal="true"], dialog[open]');
    for(var i = l.length - 1; i >= 0; i--) if(shown(l[i])) return l[i];
    return null;
  }
  function focusables(root){
    return Array.prototype.filter.call(root.querySelectorAll(FOCUSABLE), function(el){ return shown(el) && el.tabIndex >= 0; });
  }
  window.hqTopModal = topModal;

  // ---------- 2. focus stays in the open window ----------
  var lastOutside = null, current = null, pending = false;
  document.addEventListener('focusin', function(e){
    var m = topModal(), t = e.target;
    if(!m){ if(t && t !== document.body) lastOutside = t; return; }
    if(!m.contains(t)){
      // Focus wandered behind the window (a click on the page under it, a script): put it back.
      var f = focusables(m), to = f[0];
      if(!to){ if(!m.hasAttribute('tabindex')) m.setAttribute('tabindex', '-1'); to = m; }
      try{ to.focus({ preventScroll: true }); }catch(err){}
    }
  });
  document.addEventListener('keydown', function(e){
    if(e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    var m = topModal(); if(!m) return;
    var f = focusables(m); if(!f.length){ e.preventDefault(); return; }
    var a = document.activeElement, first = f[0], last = f[f.length - 1];
    if(!m.contains(a)){ e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if(e.shiftKey && a === first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && a === last){ e.preventDefault(); first.focus(); }
  });
  // Windows opening and closing: move focus in, and back out to where it was.
  function check(){
    pending = false;
    var m = topModal();
    if(m === current) return;
    var was = current; current = m;
    if(m){
      if(!m.contains(document.activeElement)){
        // Give the window's own code a moment to focus its first field.
        setTimeout(function(){
          if(topModal() !== m || m.contains(document.activeElement)) return;
          var f = focusables(m); if(f[0]) try{ f[0].focus({ preventScroll: true }); }catch(err){}
        }, 80);
      }
    } else if(was){
      setTimeout(function(){
        var a = document.activeElement;
        if(topModal() || (a && a !== document.body && a.isConnected && shown(a))) return;
        if(lastOutside && lastOutside.isConnected && shown(lastOutside)) try{ lastOutside.focus({ preventScroll: true }); }catch(err){}
      }, 80);
    }
  }
  function queue(){ if(!pending){ pending = true; requestAnimationFrame(check); } }
  function startWatch(){
    new MutationObserver(queue).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open', 'class', 'aria-modal', 'inert'] });
  }
  if(document.body) startWatch(); else document.addEventListener('DOMContentLoaded', startWatch);

  // ---------- 1. pull down to refresh ----------
  var THRESH = 80, MAX = 130;
  function standalone(){ try{ return !!((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true); }catch(e){ return false; } }
  function enabled(){ return standalone() || document.documentElement.hasAttribute('data-ptr-test'); }
  function scrolledInside(el){
    for(; el && el !== document.body && el !== document.documentElement; el = el.parentElement){
      if(el.scrollTop > 0){ var oy = getComputedStyle(el).overflowY; if(oy === 'auto' || oy === 'scroll') return true; }
    }
    return false;
  }
  function blocked(t){
    var b = document.body;
    if(b.classList.contains('mc-open') || b.classList.contains('m-drawer-open')) return true;
    if(topModal() || document.querySelector('.m3-sheet.is-open, .m3-scrim.is-open, .hq-dlg-scrim, .rc-layer, .m-cmdk')) return true;
    if(t && t.closest && t.closest('input, textarea, select, [contenteditable="true"], .mc, .m3-sheet, .rc-sheet, .hh-notify-panel, .bd-kanban, canvas, video, [data-no-ptr]')) return true;
    return scrolledInside(t);
  }
  var ptr = null, ring = null, sx = 0, sy = 0, dist = 0, on = false, busy = false;
  var CIRC = 2 * Math.PI * 9;
  function build(){
    if(ptr) return;
    ptr = document.createElement('div'); ptr.className = 'hq-ptr'; ptr.setAttribute('aria-hidden', 'true');
    ptr.innerHTML = '<span class="hq-ptr-dot"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-width="2.4" stroke-linecap="round">' +
      '<circle cx="12" cy="12" r="9" class="hq-ptr-track"/><circle cx="12" cy="12" r="9" class="hq-ptr-arc" transform="rotate(-90 12 12)" stroke-dasharray="' + CIRC.toFixed(2) + '" stroke-dashoffset="' + CIRC.toFixed(2) + '"/></svg></span>';
    document.body.appendChild(ptr);
    ring = ptr.querySelector('.hq-ptr-arc');
  }
  function paint(d){
    build();
    var p = Math.min(1, d / THRESH), y = Math.min(MAX, d) * 0.6;
    ptr.classList.add('is-on');
    ptr.classList.toggle('is-ready', p >= 1);
    ptr.style.transform = 'translate(-50%, ' + Math.round(y) + 'px)';
    ptr.style.opacity = String(Math.min(1, p * 1.6));
    ring.setAttribute('stroke-dashoffset', (CIRC * (1 - p * 0.92)).toFixed(2));
  }
  function hide(){
    if(!ptr) return;
    ptr.classList.remove('is-on', 'is-ready', 'is-busy');
    ptr.style.transform = ''; ptr.style.opacity = '';
  }
  // Refresh in place: the open page loads its data again without tearing the app down (a full reload blanked the
  // screen, flashed other pages and jumped back).
  function curScreen(){ var a = document.querySelector('.screen.active'); return a ? a.id : ''; }
  function reloadPage(){
    var id = curScreen(), y = window.scrollY || 0;
    try{
      if(id === 'home' && typeof window.hubSwitchTab === 'function') window.hubSwitchTab('home');
      else if(id && id !== 'login' && typeof window.goTo === 'function') window.goTo(id);
    }catch(e){ if(window.console) console.error(e); }
    try{ window.scrollTo(0, y); }catch(e){}
    try{ if(window.hhNotify && window.hhNotify.reload) window.hhNotify.reload(); }catch(e){}
    try{ document.dispatchEvent(new CustomEvent('hq-refresh', { detail: { screen: id } })); }catch(e){}
  }
  // A pull also checks for a new version in the background. It never reloads: if one is ready, the Update ready bar shows.
  function checkVersion(){
    try{
      if(!navigator.serviceWorker || !navigator.serviceWorker.getRegistration) return;
      navigator.serviceWorker.getRegistration().then(function(r){ return r && r.update(); }).then(function(){ if(typeof window.hhOfferUpdate === 'function') window.hhOfferUpdate(); }).catch(function(){});
    }catch(e){}
  }
  function refresh(){
    busy = true;
    ptr.classList.add('is-busy');
    ptr.style.transform = 'translate(-50%, ' + Math.round(THRESH * 0.6) + 'px)';
    var t0 = Date.now();
    // Pull to refresh only reloads the open page's data, never the whole app (a full reload flashed the page).
    // New versions come through the Update ready bar and Settings > Get latest version instead.
    Promise.resolve().then(function(){
      reloadPage();
      // Keep the ring turning a moment so the refresh reads as one calm step.
      setTimeout(function(){
        hide(); busy = false;
        if(typeof window.hhSnack === 'function') window.hhSnack('Up to date');
        checkVersion();
      }, Math.max(0, 700 - (Date.now() - t0)));
    });
  }
  document.addEventListener('touchstart', function(e){
    on = false; dist = 0;
    if(busy || e.touches.length !== 1 || !enabled()) return;
    if((window.scrollY || document.documentElement.scrollTop || 0) > 0) return;
    if(blocked(e.target)) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; on = true;
  }, { passive: true });
  document.addEventListener('touchmove', function(e){
    if(!on) return;
    var t = e.touches[0], dy = t.clientY - sy, dx = Math.abs(t.clientX - sx);
    if(dist === 0 && (dy < 6 || dx > dy)){ if(dy < -4 || dx > 10) on = false; return; }   // not a pull down
    if((window.scrollY || 0) > 0 && dist === 0){ on = false; return; }
    dist = Math.max(0, dy);
    paint(dist);
  }, { passive: true });
  function end(){
    if(!on) return; on = false;
    if(dist >= THRESH) refresh(); else hide();
    dist = 0;
  }
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', function(){ on = false; dist = 0; hide(); }, { passive: true });
  // After the reload: a short "Up to date".
  var said = false; try{ said = sessionStorage.getItem('hq-ptr') === '1'; if(said) sessionStorage.removeItem('hq-ptr'); }catch(e){}
  if(said){
    var tries = 0;
    (function say(){
      if(typeof window.hhSnack === 'function' && document.body) return void setTimeout(function(){ window.hhSnack('Up to date'); }, 600);
      if(++tries < 40) setTimeout(say, 150);
    })();
  }
  window.hqPullRefresh = { threshold: THRESH };
})();
