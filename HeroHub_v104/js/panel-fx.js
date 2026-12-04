// Hero HQ glass cards on wide screens. This file is the one place that knows which elements are cards.
// It marks each with .pt-card; css/panel-theme.css styles only that mark (glass, lit edge, lift).
// Where there is a mouse, the card under the pointer also gets --mx / --my (pixels from its top-left corner)
// and the stylesheet draws a soft light there.
(function(){
  'use strict';
  var CARDS = [
    '.hq-tile', '.hq-pb-card',
    '#hq-dash > .hq-w > :is(.hq-prio-card, .hq-shout-card, .hq-upq-card, .hq-today-card, .hq-cal-card, .hh-mo-card, .hq-quotes-card, .fo-myday-card, .ed-panel, .hh-v23-panel)',
    '#hq-dash #m-widgets > .m-card', '#hq-dash .ed-grid > .ed-card', '#hq-dash .hh75-action-cards'
  ].map(function(s){ return s + ':not(.pt-card)'; }).join(', ');

  // Pages repaint their cards whenever data lands, so keep marking: at most once a frame, before it is drawn.
  var due = 0;
  function mark(){ due = 0; var list = document.querySelectorAll(CARDS); for(var i = 0; i < list.length; i++) list[i].classList.add('pt-card'); }
  function soon(){ if(!due) due = requestAnimationFrame(mark); }
  mark();
  if(window.MutationObserver) new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

  if(!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  var raf = 0, ev = null;
  function paint(){
    raf = 0; if(!ev || !ev.target || !ev.target.closest) return;
    // A board card sits inside the High priority card: light both.
    var el = ev.target.closest('.pt-card');
    while(el){
      var r = el.getBoundingClientRect();
      el.style.setProperty('--mx', Math.round(ev.clientX - r.left) + 'px');
      el.style.setProperty('--my', Math.round(ev.clientY - r.top) + 'px');
      el = el.parentElement ? el.parentElement.closest('.pt-card') : null;
    }
  }
  document.addEventListener('pointermove', function(e){ if(window.innerWidth < 1024) return; ev = e; if(!raf) raf = requestAnimationFrame(paint); }, { passive: true });
})();
