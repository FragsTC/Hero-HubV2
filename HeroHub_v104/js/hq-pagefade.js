// Page changes: one soft crossfade with the View Transitions API (Chrome, Edge, Safari 18+, Firefox 144+).
// The header, menu and tab bar look the same in both pictures, so they hold still; only the page body fades.
// It replaces the old layered entrances (screen fade, GSAP slide, page header rise, card stagger): css/hq-calm.css
// turns those off while html.hq-vt is set, and js/ui.js and js/hq-motion.js skip them.
// No View Transitions, or reduced motion on: no class, no fade, pages switch at once as before.
// Phones and the Duo also switch at once (see worth()); the old layered entrances stay off there too.
// Turn off for one browser: localStorage.setItem('hq-no-pagefade', '1').
(function(){
  var root = document.documentElement;
  function reduced(){ try{ return matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){ return false; } }
  function off(){ try{ return localStorage.getItem('hq-no-pagefade') === '1'; }catch(e){ return false; } }
  function able(){ return typeof document.startViewTransition === 'function' && !reduced() && !off(); }
  function mark(){ root.classList.toggle('hq-vt', able()); }
  mark();
  try{ matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', mark); }catch(e){}

  var loadT = Date.now(), inside = false, last = null;
  function current(){ return document.querySelector('.screen.active'); }
  function worth(name, id){
    if(inside || !able() || document.visibilityState !== 'visible') return false;
    if(Date.now() - loadT < 4000) return false;            // start-up code showing the first page: no fade
    if(root.classList.contains('m-theme-reveal')) return false;
    // Phones and the Duo (the dock at the bottom or side): no crossfade. Each page has its own header there, so the
    // two pictures showed through each other mid-fade and the dock ghosted. Pages switch at once, like a native tab bar.
    if(document.body.classList.contains('md-pill-on')) return false;
    var to = name === 'hubSwitchTab' ? (id === 'home' || !id ? 'home' : '') : id;
    if(!to || to === 'login') return false;
    var target = document.getElementById(to), now = current();
    if(!target || !target.classList.contains('screen')) return false;
    if(window.hqLazyPending && window.hqLazyPending(to)) return false; // files load first; the real open fades
    return !(now === target && target.offsetParent !== null);  // already there
  }
  function wrap(name){
    var prior = window[name];
    if(typeof prior !== 'function' || prior.__hqFade) return;
    var w = function(id){
      var self = this, args = arguments;
      if(!worth(name, id)) return prior.apply(self, args);
      var t;
      try{
        root.classList.add('hq-vt-nav');
        t = document.startViewTransition(function(){
          inside = true;
          try{ prior.apply(self, args); } finally{ inside = false; }
        });
      }catch(e){ root.classList.remove('hq-vt-nav'); return prior.apply(self, args); }
      last = t;
      t.finished.catch(function(){}).then(function(){ if(last === t) root.classList.remove('hq-vt-nav'); });
    };
    for(var k in prior) if(Object.prototype.hasOwnProperty.call(prior, k)) w[k] = prior[k];
    w.__hqFade = true; window[name] = w;
  }
  // Other scripts keep wrapping goTo for a few seconds after load; stay the outermost wrapper so everything they do
  // happens inside the one transition. A copy further in sees `inside` and passes straight through.
  function hook(){ wrap('goTo'); wrap('hubSwitchTab'); }
  hook();
  document.addEventListener('DOMContentLoaded', hook);
  window.addEventListener('load', hook);
  var n = 0, t = setInterval(function(){ hook(); if(++n > 40) clearInterval(t); }, 250);
})();
