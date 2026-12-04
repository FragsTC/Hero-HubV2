// Hero HQ icon rail (very wide screens, css/panel-theme.css): a slim island left of the menu with one button per
// menu section. It reads the menu that js/layout.js paints (.m-nav-sec[data-section]) and keeps no list of its own:
// a section the menu hides is missing here too, and the section holding the page you're on is lit.
(function(){
  'use strict';
  var rail = null, shown = '', due = 0, watched = null;
  function side(){ return document.getElementById('hh-desktop-sidebar'); }
  function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sections(){
    var s = side(); if(!s || s.hidden) return [];
    return [].filter.call(s.querySelectorAll('.m-nav-sec[data-section]'), function(sec){
      return [].some.call(sec.querySelectorAll('.m-nav-item'), function(it){ return getComputedStyle(it).display !== 'none'; });
    });
  }
  function items(sec){ return [].filter.call(sec.querySelectorAll('.m-nav-item > button[data-go]'), function(b){ return getComputedStyle(b.parentNode).display !== 'none'; }); }
  function paint(){
    due = 0;
    var s = side(), secs = sections();
    if(!secs.length){ if(rail) rail.hidden = true; return; }
    if(!rail){
      rail = document.createElement('nav'); rail.id = 'pt-rail'; rail.setAttribute('aria-label', 'Menu sections');
      rail.addEventListener('click', click);
      document.body.appendChild(rail);
    }
    var logo = s.querySelector('.m-side-logo img');
    var html = '<button type="button" class="pt-rail-logo" data-rail-home aria-label="Hero HQ dashboard" title="Dashboard">' + (logo ? '<img src="' + esc(logo.getAttribute('src')) + '" alt="">' : '') + '</button><div class="pt-rail-list">';
    secs.forEach(function(sec){
      var name = sec.getAttribute('data-section'), first = items(sec)[0], ic = first && first.querySelector('.hh-desktop-icon');
      var here = !!sec.querySelector('.m-nav-item > button[data-go].active'), busy = !!sec.querySelector('.m-nav-badge');
      html += '<button type="button" class="pt-rail-btn' + (here ? ' is-here' : '') + '" data-rail="' + esc(name) + '" title="' + esc(name) + '" aria-label="' + esc(name) + (busy ? ', has items waiting' : '') + '"' + (here ? ' aria-current="true"' : '') + '>' +
        (ic ? ic.innerHTML : '') + (busy ? '<i class="pt-rail-dot" aria-hidden="true"></i>' : '') + '</button>';
    });
    html += '</div>';
    if(html !== shown){ rail.innerHTML = html; shown = html; }
    rail.hidden = false;
  }
  function soon(){ if(!due) due = requestAnimationFrame(paint); }
  function click(e){
    var s = side(); if(!s) return;
    if(e.target.closest('[data-rail-home]')){ var brand = s.querySelector('.m-brand'); if(brand) brand.click(); return; }
    var btn = e.target.closest('[data-rail]'); if(!btn) return;
    var sec = s.querySelector('.m-nav-sec[data-section="' + btn.getAttribute('data-rail') + '"]'); if(!sec) return;
    var list = items(sec);
    // One page in the section: go there. Several: open the section in the menu and show where it is.
    if(list.length === 1){ list[0].click(); return; }
    var fold = sec.querySelector('.m-nav-fold');
    if(fold && fold.getAttribute('aria-expanded') === 'false') fold.click();
    sec.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    sec.classList.remove('pt-rail-hit'); void sec.offsetWidth; sec.classList.add('pt-rail-hit');
    setTimeout(function(){ sec.classList.remove('pt-rail-hit'); }, 1200);
    if(list[0]) list[0].focus({ preventScroll: true });
  }
  // The menu is built after sign-in: wait for it, then follow every repaint of it.
  function watch(){
    var s = side();
    if(s && s !== watched){
      watched = s;
      new MutationObserver(soon).observe(s, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
    }
    soon();
  }
  if(!window.MutationObserver) return;
  new MutationObserver(watch).observe(document.body, { childList: true });
  watch();
})();
