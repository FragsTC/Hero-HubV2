// Line the top bar up with the page: the search box starts where the content starts,
// and the icons on the right end where the content ends. Re-measured on resize,
// page changes and when the sidebar folds.
(function(){
  'use strict';
  var timer = 0;
  function bounds(){
    var scr = document.querySelector('.screen.active'); if(!scr || !scr.offsetWidth) return null;
    var L = Infinity, R = -Infinity;
    for(var i = 0; i < scr.children.length; i++){
      var el = scr.children[i]; if(!el.offsetWidth || !el.offsetHeight) continue;
      var pos = getComputedStyle(el).position; if(pos === 'fixed' || pos === 'absolute') continue;
      var r = el.getBoundingClientRect(); if(r.left < L) L = r.left; if(r.right > R) R = r.right;
    }
    return isFinite(L) ? { left: L, right: R } : null;
  }
  function align(){
    var bar = document.getElementById('m-topbar'), pill = document.getElementById('m-search-pill');
    if(!bar || bar.hidden) return;
    if(pill) pill.style.marginLeft = '';
    bar.style.paddingRight = '';
    if(document.body.classList.contains('hq-calc-full')) return;
    var b = bounds(); if(!b) return;
    if(pill && pill.offsetWidth){ var pl = pill.getBoundingClientRect().left; if(b.left > pl + 1) pill.style.marginLeft = (4 + b.left - pl) + 'px'; }
    var gap = bar.getBoundingClientRect().right - b.right, pr = parseFloat(getComputedStyle(bar).paddingRight) || 0;
    if(gap >= 8 && Math.abs(gap - pr) > 1) bar.style.paddingRight = gap + 'px';
  }
  function soon(){ requestAnimationFrame(align); clearTimeout(timer); timer = setTimeout(align, 260); }
  // A line and a soft shadow under the top bar once the page has scrolled, so content doesn't run into it.
  // The React top bar (src/chrome) keeps its own scrolled edge.
  function edge(){ if(window.hqChromeReact) return; var bar = document.getElementById('m-topbar'); if(bar) bar.classList.toggle('is-scrolled', (window.scrollY || document.documentElement.scrollTop) > 4); }
  window.addEventListener('scroll', edge, { passive: true });
  document.addEventListener('click', function(){ setTimeout(edge, 60); }, true);
  setTimeout(edge, 500);
  window.addEventListener('resize', soon);
  document.addEventListener('click', function(){ setTimeout(soon, 0); }, true);
  if(window.ResizeObserver){
    var ro = new ResizeObserver(soon);
    var watch = function(){ document.querySelectorAll('.screen').forEach(function(s){ if(!s.__hqRo){ s.__hqRo = 1; ro.observe(s); } }); };
    watch(); setInterval(watch, 2000);
  }
  new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  soon();
})();
