// Pages few people open load their scripts the first time someone opens them, instead of on
// every app start: Boards, Forms, Weekly summary (digest), Field Reports, Residential Quote (pricing), Bids, Leaderboard
// and On-Time.
// goTo() (js/app.js) asks hqLazyGate(id) first: for one of these pages that isn't loaded yet it loads the files, then
// opens the page (unless the person went somewhere else meanwhile), so each page's own "screen opened" code runs as
// before (Boards opens at once and fills in when its script is in). Until a page's script has loaded, the names other files call (hqBoards, hqForms, hqOpenDigest,
// hqReportsTab) are stand-ins that load the page's files and then pass the call on.
// The files are still in the service worker's precache (offline keeps working); they load from there.
// Their stylesheets still load at startup (without holding up the first paint): some of their rules and keyframes
// are used by other pages too (e.g. m-fade in css/boards.css).
// window.hqNeed(page) -> Promise (loads a page's files once); window.hqLoadScript(path) -> Promise (any one script).
(function(){
  'use strict';
  var me = document.currentScript, m = /[?&]v=([^&#]+)/.exec((me && me.src) || '');
  var V = m ? m[1] : '';
  function url(p){ return p + (V ? '?v=' + V : ''); }
  var PAGES = {
    boards: { js: ['js/boards.js', 'js/boards-item.js', 'js/boards-admin.js', 'js/workspace-model.js', 'js/workspace.js'],
      // The page opens at once, as before; js/boards.js fills it when it loads (its goTo hook, added within 100 ms,
      // starts a page that is already open). Stand-in calls wait for that hook.
      openNow: true, ready: function(){ return !!(window.goTo && window.goTo.__hqBoards); } },
    forms: { js: ['js/forms.js'] },
    digest: { js: ['js/digest.js'] },
    reports: { js: ['js/reports.js'] },
    pricing: { js: ['js/page-quote.js'] },
    bids: { js: ['js/bids.js'] },
    leaderboard: { js: ['js/page-leaderboard.js'] },
    ontime: { js: ['js/ontime.js'] }
  };
  var scripts = {}, needs = {};

  // No signal and the service worker not in charge of this page yet (the first visit): the precache still has the
  // file, so read it from there.
  function fromCache(path){
    if(!window.caches || !caches.match) return Promise.resolve(null);
    return caches.match(new URL('/' + url(path), location.href).href).then(function(r){ return r ? r.text() : null; }, function(){ return null; });
  }
  function loadScript(path){
    if(scripts[path]) return scripts[path];
    scripts[path] = new Promise(function(res, rej){
      var s = document.createElement('script');
      s.src = url(path); s.async = false;   // in order, like the deferred tags they replace
      s.onload = function(){ res(); };
      s.onerror = function(){
        if(s.parentNode) s.parentNode.removeChild(s);
        fromCache(path).then(function(text){
          if(text == null){ delete scripts[path]; rej(new Error('Could not load ' + path)); return; }
          var b = document.createElement('script'); b.text = text + '\n//# sourceURL=' + url(path); document.head.appendChild(b); res();
        });
      };
      document.head.appendChild(s);
    });
    return scripts[path];
  }
  function waitReady(p){
    if(!p.ready) return Promise.resolve();
    return new Promise(function(res){
      var t0 = Date.now();
      (function poll(){ if(p.ready() || Date.now() - t0 > 3000) res(); else setTimeout(poll, 20); })();
    });
  }
  function need(page){
    var p = PAGES[page]; if(!p) return Promise.resolve();
    if(needs[page]) return needs[page];
    // One after another (each may need the one before).
    needs[page] = (p.js || []).reduce(function(chain, f){ return chain.then(function(){ return loadScript(f); }); }, Promise.resolve())
      .then(function(){ return waitReady(p); })
      .then(function(){ p.loaded = true; flushStubs(page); }, function(err){ delete needs[page]; throw err; });
    return needs[page];
  }
  window.hqNeed = need;
  window.hqLoadScript = loadScript;

  function activeId(){ var a = document.querySelector('.screen.active'); return a ? a.id : ''; }
  function say(msg){
    try{ if(typeof window.hhSnack === 'function') return window.hhSnack(msg, { kind: 'error' }); if(typeof window.hhToast === 'function') return window.hhToast(msg, 'error'); }catch(e){}
  }
  // true while goTo(id) would first load the page's files (js/hq-pagefade.js waits for the real open to fade).
  window.hqLazyPending = function(id){ var p = PAGES[id]; return !!(p && !p.loaded && !p.openNow); };
  // Called by goTo(id) once the access check has passed. true: the page opens when its files have loaded.
  var seq = 0;
  window.hqLazyGate = function(id){
    seq++;
    var p = PAGES[id]; if(!p || p.loaded) return false;
    if(p.openNow){ need(id).catch(function(err){ if(window.console) console.warn('Hero HQ:', err && err.message); say('Couldn’t open that page. Check your connection and try again.'); }); return false; }
    var mine = seq, from = activeId();
    need(id).then(function(){
      // Only if nothing else was opened meanwhile (another goTo, or the dashboard).
      if(mine === seq && activeId() === from && typeof window.goTo === 'function') window.goTo(id);
    }, function(err){
      if(window.console) console.warn('Hero HQ:', err && err.message);
      if(mine === seq) say('Couldn’t open that page. Check your connection and try again.');
    });
    return true;
  };

  // ---------- stand-ins until a page's script loads ----------
  var stubs = {};   // page -> [{ name, obj, after(real) }]
  function forward(page, name, method){
    return function(){
      var args = arguments, stub = window[name];
      return need(page).then(function(){
        var real = window[name];
        if(!real || real === stub || real.__hqLazy) return;
        var fn = method ? real[method] : real;
        if(typeof fn === 'function') return fn.apply(method ? real : window, args);
      });
    };
  }
  function stubFn(page, name){
    var f = forward(page, name, null); f.__hqLazy = true; window[name] = f;
  }
  function stubObj(page, name, methods, extra, after){
    var o = extra || {};
    methods.forEach(function(k){ o[k] = forward(page, name, k); });
    o.__hqLazy = true; window[name] = o;
    (stubs[page] = stubs[page] || []).push({ name: name, obj: o, after: after });
  }
  function flushStubs(page){
    (stubs[page] || []).forEach(function(s){ var real = window[s.name]; if(real && real !== s.obj && s.after) try{ s.after(real); }catch(e){} });
    stubs[page] = [];
  }

  // Boards (js/layout.js menu links, js/notify.js links). No onChange here: js/dash-desk.js asks for it at startup,
  // when js/boards.js used to be not loaded yet either, so its listener was never added; keep it that way.
  stubObj('boards', 'hqBoards', ['open', 'openItem', 'newItem', 'sendTo', 'load', 'render', 'addItem', 'flushDeletes', 'markDone', 'setDue', 'markSeen'], {
    state: { boards: [], items: [], loaded: false, loading: false }
  });

  // Forms (js/layout.js menu): the menu lists the forms people can fill in, from the copy saved on this device.
  var FORMS_CACHE = 'hh-form-templates-v1';
  stubObj('forms', 'hqForms', ['start', 'home', 'fill', 'open', 'manage', 'edit', 'load', 'render'], {
    state: { view: 'home' },
    templates: function(){
      var list = null; try{ list = JSON.parse(localStorage.getItem(FORMS_CACHE) || 'null'); }catch(e){}
      if(!Array.isArray(list)) list = [{ id: 'damage-waiver', title: 'Damage waiver', archived: false }];
      return list.filter(function(t){ return t && !t.archived; }).map(function(t){ return { id: t.id, title: t.title || 'Form' }; });
    }
  });

  stubFn('digest', 'hqOpenDigest');     // js/notify.js: #digest:<week>
  stubFn('reports', 'hqReportsTab');    // js/notify.js: #reports:<tab>

  // A board item link while the app is open (#boards?item=<id>); js/boards.js handles it itself once loaded.
  window.addEventListener('hashchange', function(){
    if(PAGES.boards.loaded) return;
    var h = /^#boards\?item=([\w-]{1,40})$/.exec(location.hash || '');
    if(!h || !window.authUser) return;
    need('boards').then(function(){ try{ window.dispatchEvent(new HashChangeEvent('hashchange')); }catch(e){} });
  });
})();
