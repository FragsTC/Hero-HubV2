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

  var tries = 0, coverT = 0, answered = false;
  // The page you're on inside the calculator: reopened after a refresh and by "New tab". Its sign-in page never is.
  function setCurrent(path){
    if(typeof path !== 'string' || path.charAt(0) !== '/' || /^\/login\b/.test(path)) return;
    current = path; try{ sessionStorage.setItem('hq-calc-path', current); }catch(e){}
  }
  function cover(text){
    var wrap = $('hq-calc-wrap'), msg = $('hq-calc-msg'); if(!wrap) return;
    clearTimeout(coverT);
    if(text){ wrap.classList.add('is-loading'); if(msg) msg.textContent = text;
      // A calculator that never answers (an older version) is shown as it is after a while.
      coverT = setTimeout(function(){ if(!answered) failed('The calculator didn\u2019t answer. Check your signal and try again, or open it in a new tab.'); else wrap.classList.remove('is-loading'); }, 12000); }
    else wrap.classList.remove('is-loading');
  }
  function failed(why){
    cover('');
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
    fit();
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

  // ---------- Recent quotes widget ----------
  function money(n){ return n == null || isNaN(n) ? '—' : '$' + Math.round(Number(n)).toLocaleString('en-US'); }
  function ago(iso){
    if(!iso) return '';
    var d = new Date(iso), s = (Date.now() - d) / 1000;
    if(isNaN(s)) return '';
    if(s < 3600) return Math.max(1, Math.round(s / 60)) + ' min ago';
    if(s < 86400) return Math.round(s / 3600) + ' h ago';
    if(s < 86400 * 7) return Math.round(s / 86400) + ' d ago';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function who(email){ var n = String(email || '').split('@')[0]; return n ? n.charAt(0).toUpperCase() + n.slice(1) : 'Someone'; }
  // Recent quotes, one list for the desktop widget and the phone Home (js/mob-dash.js): commercial and drone quotes
  // (quotes) and residential quotes (hub_res_quotes, the Residential Quote page), newest first.
  // Each: { kind: 'c' | 'r', id, title, sub, total, who, at (ms) }.
  async function recentQuotes(limit){
    var c = window.HubDB && HubDB.client; if(!c) return [];
    var res = await Promise.all([
      c.from('quotes').select('id,name,customer,city,st,price,annual,updated_by_email,created_by_email,updated_at').order('updated_at', { ascending: false }).limit(25),
      HubDB.list ? Promise.resolve(HubDB.list('hub_res_quotes', { limit: 200 })).catch(function(){ return null; }) : null
    ]);
    if(res[0] && res[0].error && !res[1]) throw res[0].error;
    var q = [];
    if(res[0] && !res[0].error) (res[0].data || []).forEach(function(r){
      var place = [r.city, r.st].filter(Boolean).join(', ');
      q.push({ kind: 'c', id: r.id, title: r.name || r.customer || 'Commercial quote', sub: [r.customer && r.name ? r.customer : '', place].filter(Boolean).join(', '), total: Number(r.price || 0), who: who(r.updated_by_email || r.created_by_email), at: Date.parse(r.updated_at) || 0 });
    });
    var rq = res[1]; (Array.isArray(rq) ? rq : rq ? Object.keys(rq).map(function(k){ var x = rq[k]; if(x && !x.id) x.id = k; return x; }) : []).forEach(function(r){
      if(!r) return;
      q.push({ kind: 'r', id: r.id, title: r.name || 'Residential quote', sub: r.address || 'Residential', total: Number(r.total || 0), who: r.seller || r.createdBy || '', at: Number(r.savedAt || r.ts || 0) || Date.parse(r.savedAt) || 0 });
    });
    q.sort(function(x, y){ return y.at - x.at; });
    return limit ? q.slice(0, limit) : q;
  }
  window.hqRecentQuotes = recentQuotes;
  async function loadQuotes(){
    var list = $('hq-quotes-list'); if(!list || !window.HubDB || !HubDB.client) return;
    // Only admins and managers have the widget (and may read quotes).
    var role = String((window.authUser || {}).role || '').toLowerCase(); if(role !== 'admin' && role !== 'manager') return;
    try{ render(await recentQuotes(5)); }
    catch(e){
      list.innerHTML = '<div class="hq-quotes-empty"><strong>Couldn’t load quotes</strong><span>Check your signal, then tap Refresh.</span></div>';
    }
  }
  function render(rows){
    var list = $('hq-quotes-list'); if(!list) return;
    var lead = document.querySelector('#hq-quotes-card .hq-quotes-head p'); if(lead) lead.textContent = 'Residential, commercial and drone quotes, newest first.';
    if(!rows.length){ list.innerHTML = '<div class="hq-quotes-empty"><strong>No quotes yet</strong><span>Quotes saved in Residential Quote or the calculator show up here.</span></div>'; return; }
    list.innerHTML = rows.map(function(q){
      return '<button type="button" class="hq-quote-row" data-quote="' + esc(q.id) + '" data-kind="' + q.kind + '">'
        + '<span class="hq-quote-ic">' + ic(q.kind === 'r' ? 'calculator' : 'building-skyscraper', 18) + '</span>'
        + '<span class="hq-quote-main"><strong>' + esc(q.title) + '</strong><span>' + esc(q.sub || 'No address yet') + '</span></span>'
        + '<span class="hq-quote-side"><strong>' + money(q.total) + '</strong><span>' + esc([q.who, q.at ? ago(new Date(q.at).toISOString()) : ''].filter(Boolean).join(', ')) + '</span></span>'
        + '</button>';
    }).join('');
  }
  document.addEventListener('click', function(e){
    var row = e.target.closest && e.target.closest('.hq-quote-row[data-quote]');
    if(row && row.getAttribute('data-kind') === 'r'){ if(window.goTo) window.goTo('pricing'); }
    else if(row) hqCalcOpen('/quotes/' + encodeURIComponent(row.getAttribute('data-quote')));
  });
  window.hqQuotesRefresh = loadQuotes;

  // Phones: the same blue page header as every other page, kept short so the calculator gets the screen.
  // "Quote" / "Commercial & drone" replaces the long name that the top bar cut to "Commercial & Drone ...".
  var heroMQ = window.matchMedia ? window.matchMedia('(max-width: 1023px)') : null;
  function paintHero(){
    var scr = $('calc'); if(!scr || !window.hqHero) return;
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
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(loadQuotes, 900); };
  if(window.authUser) setTimeout(loadQuotes, 900);
})();
