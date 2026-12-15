/* Title Case for headings, buttons, tabs, menus and navigation (owner's call, 2026-12-08), and since 2026-12-11 for
   field labels, table headers, legends, card kickers and chips too (the owner's rule: every UI label in Title Case).
   The source strings are written in Title Case; this is the safety net for labels drawn from data (a check list an
   admin typed, a board section). Sentences, hints, questions and anything people type stay as written.
   Works on the rendered page, so every screen follows without touching its markup:
   a short text in a heading or button gets each word capitalised, except small words
   (a, an, the, and, of, to, in ...) in the middle. Words that already carry a capital
   inside (iPad, HQ) or a digit are left alone. Opt out with data-no-tc on any element. */
(function(){
  'use strict';
  var TARGET = 'h1,h2,h3,h4,h5,button,[role="tab"],[role="menuitem"],[role="menuitemradio"],.m-nav-label,.m-nav-sub-t,.m-nav-more-t,.m-crumb-title,.m-menu-title,.bd-kcol-name,' +
    'label,legend,th,.field-label,.m-card-title,.pc-l,.m3-chip,.m-chip';
  var SKIP = '[data-no-tc],[contenteditable],textarea,input,select,option,script,style,svg,.bd-bc-title,.bd-tt';
  var SMALL = /^(a|an|the|and|but|or|nor|for|so|yet|of|to|in|on|at|by|as|per|via|vs|from|into|with)$/;

  function word(w, edge){
    // "on/off", "In/Out": each side of a slash is a word of its own ("On/Off").
    if(/[A-Za-z]\/[A-Za-z]/.test(w)) return w.split('/').map(function(x){ return word(x, true); }).join('/');
    var m = /^([^A-Za-z]*)([A-Za-z][\w’'-]*)(.*)$/.exec(w);
    if(!m) return w;
    var core = m[2];
    if(/\d/.test(core) || /[A-Z]/.test(core.slice(1))) return w;
    if(!edge && SMALL.test(core.toLowerCase())) return m[1] + core.toLowerCase() + m[3];
    return m[1] + core.charAt(0).toUpperCase() + core.slice(1) + m[3];
  }
  function tc(s){
    var parts = s.split(/(\s+)/), idx = [];
    for(var i = 0; i < parts.length; i++) if(parts[i] && !/^\s+$/.test(parts[i])) idx.push(i);
    idx.forEach(function(p, k){
      var prev = k ? parts[idx[k - 1]] : '';
      parts[p] = word(parts[p], k === 0 || k === idx.length - 1 || /[:–—\/]$/.test(prev));
    });
    return parts.join('');
  }
  window.hqTitleCase = tc;

  function eligible(t){
    var s = t.nodeValue, v = s.trim();
    if(!v || v.length > 48 || !/[a-z]/.test(v)) return null;
    if(/[.!]$|\.\s|@|https?:|\n/.test(v)) return null;
    var el = t.parentElement; if(!el || el.closest(SKIP)) return null;
    var host = el.closest(TARGET); if(!host) return null;
    var full = (host.textContent || '').replace(/\s+/g, ' ').trim();
    var isBtn = !/^H\d$/.test(host.tagName);
    if(isBtn ? (full.length > 36 || full.split(' ').length > 6) : full.length > 64) return null;
    return s;
  }
  function fix(root){
    if(!root) return;
    if(root.nodeType === 3){ var s = eligible(root); if(s != null){ var n = tc(s); if(n !== s) root.nodeValue = n; } return; }
    if(root.nodeType !== 1 || (root.closest && root.closest(SKIP))) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), t, list = [];
    while((t = w.nextNode())) list.push(t);
    list.forEach(function(x){ var s = eligible(x); if(s != null){ var n = tc(s); if(n !== s) x.nodeValue = n; } });
  }

  var queue = [], raf = 0;
  function flush(){ raf = 0; var q = queue; queue = []; q.forEach(fix); }
  function start(){
    fix(document.body);
    new MutationObserver(function(ms){
      ms.forEach(function(m){
        if(m.type === 'characterData') queue.push(m.target);
        else for(var i = 0; i < m.addedNodes.length; i++) queue.push(m.addedNodes[i]);
      });
      if(queue.length && !raf) raf = requestAnimationFrame(flush);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  // 2026-12-15: the review moved Hero HQ to sentence case (Tim approved the whole before and after review), so the
  // page-wide pass is off and labels show as written. hqTitleCase stays for names typed as data (board names, checks).
  // To bring Title Case back, restore the line below.
  // if(document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  void start;
})();
