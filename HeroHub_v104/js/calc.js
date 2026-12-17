// Commercial & Drone Quote: the pricing calculator (its own app, same Supabase project and logins) opens in a Hero HQ
// page, and the dashboard's "Recent quotes" widget lists the latest saved quotes.
//
// Signing in: when the calculator says it isn't signed in, Hero HQ asks the hub-calc-login Edge Function for a
// one-time sign-in code for the person already signed in here, and hands it to the calculator, which trades it for its
// own session. Hero HQ's own session never leaves this page, so neither app can sign the other out.
(function(){
  'use strict';
  var CALC_URL = 'https://drone-quote-calculator.vercel.app', CALC_ORIGIN = CALC_URL;
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 18) : ''; }
  var current = '/';
  // The React page (src/calc) draws the cover, the failure card, the exit button, the phone header and the demo card
  // while html.hq-rcalc is set; this file keeps the sign-in, the iframe and the messages, and tells it what changed.
  var view = { phase: 'loading', msg: 'Opening the calculator\u2026', why: '', demo: false };
  function reactOn(){ return document.documentElement.classList.contains('hq-rcalc'); }
  function say(){ try{ document.dispatchEvent(new CustomEvent('hq:calc-changed')); }catch(e){} }

  var tries = 0, coverT = 0, answered = false;
  // The page you're on inside the calculator: reopened after a refresh and by "New tab". Its sign-in page never is.
  function setCurrent(path){
    if(typeof path !== 'string' || path.charAt(0) !== '/' || /^\/login\b/.test(path)) return;
    current = path; try{ sessionStorage.setItem('hq-calc-path', current); }catch(e){}
  }
  function cover(text){
    var wrap = $('hq-calc-wrap'), msg = $('hq-calc-msg'); if(!wrap) return;
    clearTimeout(coverT);
    if(text){ view.phase = 'loading'; view.msg = text; } else if(view.phase === 'loading') view.phase = 'ready';
    say();
    if(text){ wrap.classList.add('is-loading'); if(msg) msg.textContent = text;
      // A calculator that never answers (an older version) is shown as it is after a while.
      coverT = setTimeout(function(){ if(!answered) failed('The calculator didn\u2019t answer. Check your signal and try again, or open it in a new tab.'); else wrap.classList.remove('is-loading'); }, 12000); }
    else wrap.classList.remove('is-loading');
  }
  function failed(why){
    cover('');
    view.phase = 'failed'; view.why = why || 'Hero HQ couldn\u2019t sign you in to the calculator.'; say();
    var box = $('hq-calc-fail'); if(!box) return;
    box.hidden = false;
    $('hq-calc-fail-why').textContent = why || 'Hero HQ couldn\u2019t sign you in to the calculator.';
  }
  async function signIn(){
    if(tries >= 2){ failed('Hero HQ couldn\u2019t sign you in to the calculator. Open it in a new tab and sign in there.'); return; }
    tries++;
    cover('Signing you in\u2026');
    try{
      var r = await HubDB.client.functions.invoke('hub-calc-login', { method: 'POST' });
      if(r.error) throw r.error;
      var code = r.data && r.data.token_hash; if(!code) throw new Error((r.data && r.data.error) || 'No sign-in code');
      var f = $('hq-calc-frame'); f.contentWindow.postMessage({ type: 'hq-login', token_hash: code }, CALC_ORIGIN);
    }catch(e){
      var m = String((e && (e.context && e.context.status === 403 ? 'forbidden' : e.message)) || '');
      failed(/forbidden|403|only admins/i.test(m) ? 'Only admins and managers can use the pricing calculator.' : 'Hero HQ couldn\u2019t sign you in to the calculator. Check your signal and try again, or open it in a new tab.');
    }
  }
  window.addEventListener('message', function(e){
    var f = $('hq-calc-frame');
    if(e.origin !== CALC_ORIGIN || !f || e.source !== f.contentWindow) return;
    var d = e.data || {};
    if(d.type === 'hq-calc-ready'){
      answered = true;
      if(d.signedIn && /^\/login\b/.test(String(d.path || ''))){ load(current && !/^\/login\b/.test(current) ? current : '/', true); return; }
      setCurrent(d.path);
      if(d.signedIn){ tries = 0; cover(''); } else signIn();
    }
    else if(d.type === 'hq-calc-path'){ setCurrent(d.path); }
    else if(d.type === 'hq-calc-key'){
      if(d.key === 'Escape' && document.body.classList.contains('hq-calc-full')) hqCalcFull(false);
      else if(d.key === 'k'){ if(document.body.classList.contains('hq-calc-full')) hqCalcFull(false); if(window.hhOpenPalette) window.hhOpenPalette(); }
    }
    else if(d.type === 'hq-calc-signed-in'){ load(current, true); }
    else if(d.type === 'hq-calc-login-failed'){ failed('The calculator didn\u2019t accept the sign-in. Open it in a new tab and sign in there.'); }
  });

  function load(path, keepTries){
    var f = $('hq-calc-frame'), wrap = $('hq-calc-wrap'); if(!f) return;
    current = path || '/';
    if(!keepTries) tries = 0;
    var fb = $('hq-calc-fail'); if(fb) fb.hidden = true;
    view.why = '';
    cover('Opening the calculator\u2026');
    answered = false;
    var url = CALC_URL + current + (current.indexOf('?') < 0 ? '?' : '&') + 'hqtheme=' + theme();
    // After the first load, swap the page in place so the phone's Back button isn't filled with calculator pages.
    if(f.getAttribute('src') && f.contentWindow){ try{ f.contentWindow.location.replace(url); }catch(e){ f.src = url; } } else f.src = url;
    fit();
  }
  // Open the calculator page at a path ("/", "/quotes", "/quotes/<id>").
  window.hqCalcOpen = function(path){
    if(typeof window.goTo === 'function') window.goTo('calc');
    load(path || '/');
  };
  function theme(){ return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
  // The calculator fills the rest of the screen below Hero HQ's header.
  function fit(){
    var wrap = $('hq-calc-wrap'); if(!wrap || !wrap.offsetParent) return;
    if(document.body.classList.contains('hq-calc-full')){ wrap.style.height = ''; return; }
    var top = wrap.getBoundingClientRect().top + window.scrollY;
    wrap.style.height = Math.max(420, window.innerHeight - top - (window.innerWidth <= 640 ? 0 : 20)) + 'px';
  }
  window.addEventListener('resize', fit);
  // Full screen: Hero HQ's menu and header step aside; Exit (or Esc) brings them back.
  window.hqCalcFull = function(on){
    document.body.classList.toggle('hq-calc-full', !!on);
    fit(); say();
    if(reactOn()) return;   // the React page moves the focus once its buttons have drawn
    var b = on ? document.querySelector('.hq-calc-exit') : document.querySelector('.hq-calc-act'); if(b) b.focus();
  };
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && document.body.classList.contains('hq-calc-full')) hqCalcFull(false); });
  window.hqCalcRetry = function(){ load(current); };
  window.hqCalcNewTab = function(){ window.open(CALC_URL + current, '_blank', 'noopener'); };

  function wire(){
    var f = $('hq-calc-frame'), screen = $('calc'); if(!f || !screen || f.__wired) return;
    // Guest demo: the calculator is its own app on its own login, so the page shows a card and never loads the iframe.
    if(window.HQDemo){
      f.__wired = true;
      var wrap = $('hq-calc-wrap');
      view.demo = true; view.phase = 'ready'; say();
      if(reactOn()){ if(wrap) wrap.classList.remove('is-loading'); return; }
      if(wrap){ wrap.classList.remove('is-loading'); wrap.innerHTML = '<div class="hqd-card"><h3>The Pricing Calculator Isn\u2019t Part of the Demo</h3><p>It runs as its own app with its own sign-in. Everything else in Hero HQ is open to try.</p></div>'; }
      return;
    }
    f.__wired = true;
    // The cover comes off when the calculator reports in (signed in), not on load, so its sign-in page never flashes.
    // Hero HQ switched light/dark: the calculator follows.
    new MutationObserver(function(){ if(f.getAttribute('src') && f.contentWindow) f.contentWindow.postMessage({ type: 'hq-theme', theme: theme() }, CALC_ORIGIN); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    // Load the calculator the first time its page opens, not with the rest of Hero HQ.
    new MutationObserver(function(){
      var on = screen.classList.contains('active');
      if(!on && document.body.classList.contains('hq-calc-full')) hqCalcFull(false);
      if(on){ if(!f.getAttribute('src')){ var last = '/'; try{ last = sessionStorage.getItem('hq-calc-path') || '/'; }catch(e){} load(last); } else setTimeout(fit, 0); }
    })
      .observe(screen, { attributes: true, attributeFilter: ['class'] });
  }

  // Phones: the same blue page header as every other page, kept short so the calculator gets the screen.
  // "Quote" / "Commercial & drone" replaces the long name that the top bar cut to "Commercial & Drone ...".
  var heroMQ = window.matchMedia ? window.matchMedia('(max-width: 1023px)') : null;
  function paintHero(){
    var scr = $('calc'); if(!scr || !window.hqHero) return;
    if(reactOn()){ fit(); return; }
    var box = $('hq-calc-hero');
    if(!box){ box = document.createElement('div'); box.id = 'hq-calc-hero'; scr.insertBefore(box, scr.firstChild); }
    if(!window.hqHero.phone()){ if(box.innerHTML) box.innerHTML = ''; fit(); return; }
    if(box.firstChild) { fit(); return; }   // already drawn
    box.innerHTML = window.hqHero({ icon: 'building-skyscraper', title: 'Commercial Quote', sub: 'Saved quotes and the 3D drone measure', label: 'Commercial & Drone Quote', cls: 'hq-calc-pgh',
      body: '<div class="pgh-chips"><button type="button" class="pgh-chip" onclick="hqCalcFull(true)">Full screen</button>' +
        '<button type="button" class="pgh-chip" onclick="hqCalcNewTab()">Open in new tab</button></div>' });
    fit();
  }
  // Touch-Up Quote (the calculator in js/app.js, tuCalc): the same blue page header on phones and the Duo.
  function paintTuHero(){
    var scr = $('touchup'); if(!scr || !window.hqHero) return;
    var box = $('hq-tu-hero');
    if(!box){ box = document.createElement('div'); box.id = 'hq-tu-hero'; scr.insertBefore(box, scr.firstChild); }
    if(!window.hqHero.phone()){ if(box.innerHTML) box.innerHTML = ''; return; }
    if(box.firstChild) return;
    box.innerHTML = window.hqHero({ icon: 'brush', title: 'Touch-Up Cost', sub: 'What a return visit really costs', label: 'Touch-Up Quote' });
  }
  // Data for the React page: what the frame is doing, and the same actions as the buttons.
  window.hqCalc = {
    state: function(){ return { phase: view.phase, msg: view.msg, why: view.why, demo: view.demo, full: document.body.classList.contains('hq-calc-full') }; },
    retry: function(){ window.hqCalcRetry(); },
    newTab: function(){ window.hqCalcNewTab(); },
    full: function(on){ window.hqCalcFull(on); },
    fit: fit,
    drawLegacy: function(){
      var wrap = $('hq-calc-wrap');
      if(view.demo && wrap && !wrap.querySelector('.hqd-card')) wrap.innerHTML = '<div class="hqd-card"><h3>The Pricing Calculator Isn\u2019t Part of the Demo</h3><p>It runs as its own app with its own sign-in. Everything else in Hero HQ is open to try.</p></div>';
      if(view.phase === 'failed'){ var box = $('hq-calc-fail'); if(box){ box.hidden = false; $('hq-calc-fail-why').textContent = view.why; } }
      if(wrap) wrap.classList.toggle('is-loading', view.phase === 'loading' && !view.demo);
      var m = $('hq-calc-msg'); if(m) m.textContent = view.msg;
      paintHero();
    }
  };
  function init(){
    wire();
    paintHero(); paintTuHero();
    if(heroMQ){ if(heroMQ.addEventListener) heroMQ.addEventListener('change', paintTuHero); else if(heroMQ.addListener) heroMQ.addListener(paintTuHero); }
    if(heroMQ){ if(heroMQ.addEventListener) heroMQ.addEventListener('change', paintHero); else if(heroMQ.addListener) heroMQ.addListener(paintHero); }
    var hook = setInterval(function(){
      if(typeof window.goTo !== 'function' || window.goTo.__hqCalc) return;
      var prior = window.goTo; window.goTo = function(id){ var to = id === 'commercial' ? 'calc' : id, r = prior.apply(this, [to].concat([].slice.call(arguments, 1))); if(to === 'calc') paintHero(); if(to === 'touchup') paintTuHero(); return r; };
      window.goTo.__hqCalc = true; clearInterval(hook);
    }, 200);
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
