// Hero HQ consistency pass: one page title per screen with the page's main action beside it, one segmented-control
// shape, no tab bar when there is only one tab.
(function(){
  'use strict';
  function run(){
    // Page-level buttons marked data-topbar-action move into their screen's header row.
    document.querySelectorAll('[data-topbar-action]').forEach(function(btn){
      var screen = btn.closest('.screen'), bar = screen && screen.querySelector('.tool-topbar');
      // Already in its row, or shown in the top bar after the page name (js/layout.js placePageActions).
      if(!bar || btn.parentNode === bar || btn.closest('#m-crumb-actions')) return;
      btn.classList.add('hq-topbar-action'); bar.appendChild(btn);
      // Phones show a short label so the page title keeps its room.
      if(!btn.querySelector('.hq-act-label')){
        var lbl = [].filter.call(btn.childNodes, function(n){ return n.nodeType === 3 && n.nodeValue.trim(); })[0];
        if(lbl){ var sp = document.createElement('span'); sp.textContent = lbl.nodeValue.trim(); btn.replaceChild(sp, lbl); }
        var spans = btn.querySelectorAll('span'), last = spans[spans.length - 1]; if(last) last.classList.add('hq-act-label');
      }
      var short = btn.id === 'ann-new-btn' ? 'New' : (btn.classList.contains('timeoff-manager-shortcut') ? 'Review' : '');
      btn.setAttribute('data-short', short); var lab = btn.querySelector('.hq-act-label'); if(lab) lab.setAttribute('data-short', short);
    });
    // Check out / Check in: the two buttons become one segmented control (same shape as Start / End my day).
    var sw = document.getElementById('asset-move-switch');
    if(sw && !sw.querySelector('.hq-seg')){
      var seg = document.createElement('span'); seg.className = 'hq-seg'; seg.setAttribute('role', 'tablist');
      sw.querySelectorAll('[data-mode]').forEach(function(b){ seg.appendChild(b); });
      sw.insertBefore(seg, sw.firstChild);
    }
    // A tab bar with a single tab says nothing.
    document.querySelectorAll('.sb-hc-tabs').forEach(function(t){ t.hidden = t.querySelectorAll('.sb-hc-tab').length < 2; });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();

  // Hero Club banner: the four numbers come from the live plan prices (app.js PLANS), so they stay right when prices change.
  function heroClubStats(){
    try{
      if(typeof PLANS === 'undefined') return;
      var all = [], tiers = {};
      Object.keys(PLANS).forEach(function(size){ Object.keys(PLANS[size]).forEach(function(t){ tiers[t] = 1; all.push(PLANS[size][t]); }); });
      if(!all.length) return;
      var set = function(id, v){ var el = document.getElementById(id); if(el) el.textContent = v; };
      var vis = all.map(function(p){ return p.visits; }), lo = Math.min.apply(null, vis), hi = Math.max.apply(null, vis);
      set('hc-stat-tiers', Object.keys(tiers).length);
      set('hc-stat-save', 'Up to ' + Math.round(Math.max.apply(null, all.map(function(p){ return p.discount || 0; })) * 100) + '%');
      set('hc-stat-from', 'From $' + Math.min.apply(null, all.map(function(p){ return p.monthly; })));
      set('hc-stat-visits', lo === hi ? String(lo) : lo + ' to ' + hi);
    }catch(e){}
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', heroClubStats); else heroClubStats();

  // Adapt: on phones, data tables become stacked rows. Each cell gets its column name as a label.
  function labelTables(root){
    (root || document).querySelectorAll('table.m-table:not(.lb-table)').forEach(function(t){
      var heads = [].map.call(t.querySelectorAll('thead th'), function(th){ return th.textContent.trim(); });
      if(!heads.length) return;
      t.classList.add('hq-stack');
      t.querySelectorAll('tbody tr').forEach(function(tr){
        if(tr.cells.length !== heads.length) return;
        [].forEach.call(tr.cells, function(td, i){ if(!td.hasAttribute('data-label') && heads[i]) td.setAttribute('data-label', heads[i]); });
      });
    });
  }
  // Distill: show only what needs attention.
  var OPTIONAL_TILES = ['mcc-upcoming-pto', 'mcc-unread-msgs', 'mcc-jobs-at-risk', 'hh-v23-kpi-certs', 'home-milestone-count'];
  var EMPTY_WIDGETS = { action: /no pending actions/i, maint: /no maintenance due/i, herofeed: /no recent activity/i, certs: /no certification alerts|no expiring/i };
  function distill(){
    // Manager overview: five core tiles always; the rest only when they have something.
    OPTIONAL_TILES.forEach(function(id){
      var v = document.getElementById(id), tile = v && v.closest('.hh-mo-tile'); if(!tile) return;
      var n = parseInt(String(v.textContent).replace(/[^0-9]/g, ''), 10);
      tile.hidden = !(n > 0);
    });
    var t = document.getElementById('mcc-today-list'), nx = document.getElementById('mcc-next-list'), lists = t && t.closest('.hh-mo-lists');
    if(lists) lists.hidden = /^\s*no\b/i.test(t.textContent) && (!nx || /^\s*no\b/i.test(nx.textContent));
    // Dashboard widgets with nothing in them get an is-empty class (styling hook only; they stay visible, see polish.css).
    Object.keys(EMPTY_WIDGETS).forEach(function(id){
      var w = document.querySelector('.hq-w[data-w="' + id + '"]'); if(!w) return;
      var txt = w.textContent || '', items = w.querySelectorAll('li, .ed-alert, .hh-feed-item, .hh-v23-row, .cert-row').length;
      w.classList.toggle('is-empty', EMPTY_WIDGETS[id].test(txt) && !items);
    });
    // (Intro tip cards were removed from every page; see the .hq-text-intro rule in css/materialm.css.)
  }
  // A refresh (pulling down on a phone) keeps your place: the page you were on reopens instead of the dashboard.
  // Startup can send the app to the dashboard more than once and at different times, so for a few seconds after
  // sign-in any jump to another page is put back, until the person taps or types something themselves.
  var restoreTo = ''; try{ restoreTo = sessionStorage.getItem('hq-screen') || ''; }catch(e){}
  // A link that names a page (a notification, a scanned label) wins over the remembered one.
  // The sign-in screen is never a place to come back to (it was, and signing in then bounced back to it).
  if(restoreTo === 'home' || restoreTo === 'login' || /^#./.test(location.hash || '')) restoreTo = '';
  var restoreUntil = 0;
  function revealRestore(){ document.documentElement.classList.remove('hq-restoring'); }
  if(!restoreTo) revealRestore();
  function stopRestore(){ restoreTo = ''; revealRestore(); }
  ['pointerdown', 'keydown'].forEach(function(t){ document.addEventListener(t, function(){ if(restoreUntil && window.authUser) stopRestore(); }, true); });
  function tryRestore(){
    if(!restoreTo || !window.authUser) return;
    if(restoreUntil && Date.now() > restoreUntil){ stopRestore(); return; }
    var el = document.getElementById(restoreTo), on = document.querySelector('.screen.active');
    if(!el){ stopRestore(); return; }
    if(on && on.id === restoreTo) revealRestore();
    if((!on || on.id !== restoreTo) && typeof window.goTo === 'function') window.goTo(restoreTo);
  }
  function armRestore(){
    if(!restoreTo || restoreUntil) return;
    restoreUntil = Date.now() + 4000;
    [0, 150, 500, 1200, 2500].forEach(function(ms){ setTimeout(tryRestore, ms); });
  }
  function watchScreens(){
    document.querySelectorAll('.screen').forEach(function(sc){
      if(sc.__hqWatch) return; sc.__hqWatch = true;
      new MutationObserver(function(){
        if(!sc.classList.contains('active')) return;
        if(restoreTo && sc.id === restoreTo) revealRestore();
        if(restoreTo && restoreUntil && Date.now() <= restoreUntil && sc.id !== restoreTo){ setTimeout(tryRestore, 0); return; }
        if(sc.id === 'login' || !window.authUser || !document.body.classList.contains('hub-authenticated')) return;
        try{ sessionStorage.setItem('hq-screen', sc.id); }catch(e){}
      }).observe(sc, { attributes: true, attributeFilter: ['class'] });
    });
  }
  var priorAfter = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){
    if(priorAfter) try{ priorAfter(); }catch(e){}
    armRestore();
  };
  // Signed in before this file loaded: start now.
  if(window.authUser) setTimeout(armRestore, 0);
  var queued = false;
  new MutationObserver(function(){ if(queued) return; queued = true; requestAnimationFrame(function(){ queued = false; labelTables(); distill(); }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  labelTables(); distill(); watchScreens();
})();
