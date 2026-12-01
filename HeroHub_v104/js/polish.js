// Hero HQ consistency pass: one page title per screen with the page's main action beside it, one segmented-control
// shape, no tab bar when there is only one tab.
(function(){
  'use strict';
  function run(){
    // Page-level buttons marked data-topbar-action move into their screen's header row.
    document.querySelectorAll('[data-topbar-action]').forEach(function(btn){
      var screen = btn.closest('.screen'), bar = screen && screen.querySelector('.tool-topbar');
      if(!bar || btn.parentNode === bar) return;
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
  var queued = false;
  new MutationObserver(function(){ if(queued) return; queued = true; requestAnimationFrame(function(){ queued = false; labelTables(); }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  labelTables();
})();
