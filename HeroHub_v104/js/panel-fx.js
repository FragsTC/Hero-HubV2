// Hero HQ glass cards on wide screens (css/panel-theme.css): a soft light follows the pointer across a card.
// The card under the pointer gets --mx / --my (pixels from its top-left corner); the stylesheet draws the light.
(function(){
  'use strict';
  if(!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  var CARDS = '.hq-tile, .hq-pb-card, #hq-dash > .hq-w > section, #hq-dash > .hq-w > .ed-panel, #hq-dash > .hq-w > .hh-v23-panel, #hq-dash #m-widgets > .m-card';
  var raf = 0, ev = null;
  function paint(){
    raf = 0; if(!ev || !ev.target || !ev.target.closest) return;
    // A board card sits inside the High priority card: light both.
    var el = ev.target.closest(CARDS);
    while(el){
      var r = el.getBoundingClientRect();
      el.style.setProperty('--mx', Math.round(ev.clientX - r.left) + 'px');
      el.style.setProperty('--my', Math.round(ev.clientY - r.top) + 'px');
      el = el.parentElement ? el.parentElement.closest(CARDS) : null;
    }
  }
  document.addEventListener('pointermove', function(e){ if(window.innerWidth < 1024) return; ev = e; if(!raf) raf = requestAnimationFrame(paint); }, { passive: true });
})();
