// Hero HQ Residential Quote: a three-step flow (Customer, Services, Review & send).
// Services are tap-to-add cards with − / + steppers; a receipt (desktop) or a bottom bar (phones) keeps the total in
// view and counts it up; the review screen is what the homeowner sees, and it texts, prints or saves the quote.
// Saved quotes live in hub_res_quotes (admins, managers and sales; see the calculator repo's migrations).
// The quote in progress is kept on this device so a refresh or a call doesn't lose it.
(function(){
  'use strict';
  var TABLE = 'hub_res_quotes', DRAFT_KEY = 'hq-rq-draft', STEP_KEY = 'hq-rq-step';
  var GROUPS = [['win', 'Windows'], ['gut', 'Gutters'], ['ext', 'Exterior']];
  var SVCS = [
    { k: 'intex', g: 'win', name: 'Interior & exterior', rate: 15, per: 'window', units: 'windows', ic: 'window', chips: [5, 10] },
    { k: 'ext', g: 'win', name: 'Exterior only', rate: 9, per: 'window', units: 'windows', ic: 'window', chips: [5, 10] },
    { k: 'screen', g: 'win', name: 'Screen detailing', rate: 8, per: 'screen', units: 'screens', ic: 'screen', chips: [5, 10] },
    { k: 'sill', g: 'win', name: 'Sill detailing', rate: 8, per: 'sill', units: 'sills', ic: 'sill', chips: [5, 10] },
    { k: 'grid', g: 'win', name: 'Gridded windows', rate: 1.75, per: 'grid', units: 'grids', ic: 'grid', chips: [10, 25] },
    { k: 'storm', g: 'win', name: 'Storm windows', rate: 85, per: 'window', units: 'windows', ic: 'storm', chips: [] },
    { k: 'sky', g: 'win', name: 'Skylights', rate: 15, per: 'skylight', units: 'skylights', ic: 'sky', chips: [] },
    { k: 'solar', g: 'win', name: 'Solar panels', rate: 15, per: 'panel', units: 'panels', ic: 'solar', chips: [5, 10] },
    { k: 'porch', g: 'win', name: 'Screened porch', rate: 75, per: 'porch', units: 'porches', ic: 'porch', chips: [], flat: true },
    { k: 'gutter', g: 'gut', name: 'Gutter cleaning', rate: 0.07, sqft: true, ic: 'gutter' },
    { k: 'guard', g: 'gut', name: 'Guard brush-off', rate: 0.045, sqft: true, ic: 'guard' },
    { k: 'hw', g: 'ext', name: 'House washing', rate: 0.15, sqft: true, ic: 'house' },
    { k: 'pw', g: 'ext', name: 'Pressure washing', rate: 0.19, sqft: true, ic: 'drops' },
    { k: 'roof', g: 'ext', name: 'Roof washing', rate: 0.50, sqft: true, ic: 'roof' }
  ];
  var BY = {}; SVCS.forEach(function(s){ BY[s.k] = s; });
  var SQFT_CHIPS = [1000, 2000, 3000];

  var P = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
  var IC = {
    window: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 3v18M4 12h16"/>',
    screen: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 7.5h16M4 12h16M4 16.5h16M8 3v18M12 3v18M16 3v18" opacity=".45"/>',
    sill: '<rect x="5" y="3" width="14" height="14" rx="1.5"/><path d="M12 3v14M5 10h14M3 20h18" /><path d="M3 20l2-3h14l2 3" opacity=".6"/>',
    grid: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M9.3 3v18M14.7 3v18"/>',
    storm: '<rect x="3" y="2.5" width="18" height="19" rx="2"/><rect x="6.5" y="6" width="11" height="12" rx="1" opacity=".6"/>',
    sky: '<path d="M2.5 13L12 4.5l9.5 8.5"/><path d="M9 8.6l3-2.6 3 2.6v3.4H9z"/><path d="M5 11v9.5h14V11"/>',
    solar: '<path d="M4.5 18l3-12h9l3 12z"/><path d="M5.8 12h12.4M12 6v12M3 21h18"/>',
    porch: '<path d="M3 10.5L12 4l9 6.5"/><path d="M5 9v11h14V9"/><path d="M9 20v-6h6v6M9 17h6" opacity=".6"/>',
    gutter: '<path d="M3 8h18"/><path d="M4 8v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M17 13v5a2 2 0 0 0 2 2h1"/>',
    guard: '<path d="M3 8h18"/><path d="M4 8v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M7 5.5l1 2.5M11 5l.5 3M15 5.5l-.5 2.5M18.5 6L17 8" opacity=".6"/>',
    house: '<path d="M3 11L12 4l9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-5h4v5"/>',
    drops: '<path d="M8 3.5S4.5 8 4.5 10.5a3.5 3.5 0 0 0 7 0C11.5 8 8 3.5 8 3.5z"/><path d="M16.5 10.5S13 15 13 17.5a3.5 3.5 0 0 0 7 0c0-2.5-3.5-7-3.5-7z"/>',
    roof: '<path d="M2 13L12 5l10 8"/><path d="M5 11V6h2.5v3"/><path d="M6 16h12M8 19.5h8" opacity=".6"/>',
    send: '<path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4z"/>',
    print: '<path d="M6 9V3h12v6"/><path d="M6 18H4.5A1.5 1.5 0 0 1 3 16.5v-5A2.5 2.5 0 0 1 5.5 9h13a2.5 2.5 0 0 1 2.5 2.5v5a1.5 1.5 0 0 1-1.5 1.5H18"/><rect x="6" y="14" width="12" height="7" rx="1"/>',
    save: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3l-5.5 2.9 1-6.2L3 9.6l6.2-.9z"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4" opacity=".6"/>',
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6" opacity=".6"/>',
    calc: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>'
  };
  // The app's Solar icons where it has one (js/icons.js), else the local set.
  function sic(n, size){ return window.hhIcon ? window.hhIcon(n, size || 20) : ic(n === 'chevron-right' ? 'arrow' : 'calc', size); }
  function ic(n, size){ return '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) + '" ' + P + ' aria-hidden="true">' + (IC[n] || '') + '</svg>'; }

  function esc(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return '&#' + c.charCodeAt(0) + ';'; }); }
  function $(id){ return document.getElementById(id); }
  function cents(n){ return Math.round((Number(n) || 0) * 100) / 100; }
  // Lists and totals of many quotes read in whole dollars, so $1,628 sits next to $408, not $1,627.50.
  function moneyW(n){ return '$' + Math.round(Number(n) || 0).toLocaleString('en-US'); }
  function money(n){ n = cents(n); return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function num(n){ return (Number(n) || 0).toLocaleString('en-US'); }
  function rateText(s){ return s.sqft ? '$' + s.rate + ' per sq ft' : s.flat ? money(s.rate) + ' flat' : money(s.rate) + ' per ' + s.per; }
  function qtyText(s, q){ return s.sqft ? num(q) + ' sq ft' : '× ' + num(q); }
  function todayLocal(){ var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function niceDate(iso){ if(!iso) return ''; var d = new Date(iso + 'T12:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  function reduced(){ return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function me(){ var u = window.authUser || {}; return u.username || u.displayName || ''; }
  function phoneFmt(v){ var d = String(v || '').replace(/\D/g, ''); if(d.length === 11 && d[0] === '1') d = d.slice(1); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : String(v || '').trim(); }
  function firstName(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }
  function initials(n){ var p = String(n || '').trim().split(/\s+/).filter(Boolean); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }

  // Hero Club numbers come from the Hero Club page's own plan list (js/app.js), so the two never disagree.
  function club(){
    var monthly = 54, lo = 10, hi = 20;
    try{
      /* global PLANS */
      if(typeof PLANS !== 'undefined'){
        var ms = [], ds = [];
        Object.keys(PLANS).forEach(function(size){ Object.keys(PLANS[size]).forEach(function(t){ var p = PLANS[size][t]; if(p.monthly) ms.push(p.monthly); var d = parseFloat(p.addonDiscount); if(d) ds.push(d); }); });
        if(ms.length) monthly = Math.min.apply(null, ms);
        if(ds.length){ lo = Math.min.apply(null, ds); hi = Math.max.apply(null, ds); }
      }
    }catch(e){}
    return { monthly: monthly, lo: lo, hi: hi };
  }

  // The React page (src/quote, html.hq-rquote) draws this page; this file keeps the quote, the prices, the saved list
  // and the saves (window.hqQuote below) and says hq:quote-changed whenever there is something new to draw.
  function reactOn(){ return document.documentElement.classList.contains('hq-rquote'); }
  function say(){ try{ document.dispatchEvent(new CustomEvent('hq:quote-changed')); }catch(e){} }

  // ---------- state ----------
  function blank(){ return { id: null, name: '', address: '', phone: '', email: '', date: todayLocal(), notes: '', items: {}, on: {}, savedAt: 0, dirty: false }; }
  var Q = blank(), step = 1, group = 'win', saved = [], savedLoaded = false, savedQuery = '';
  try{ var d0 = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); if(d0 && typeof d0 === 'object') Q = Object.assign(blank(), d0); }catch(e){}
  try{ step = Math.min(3, Math.max(1, parseInt(sessionStorage.getItem(STEP_KEY), 10) || 1)); }catch(e){}
  function keep(){ try{ localStorage.setItem(DRAFT_KEY, JSON.stringify(Q)); sessionStorage.setItem(STEP_KEY, String(step)); }catch(e){} }
  function touch(){ Q.dirty = true; keep(); }

  function lines(){
    var out = [];
    SVCS.forEach(function(s){ var q = Math.max(0, Number(Q.items[s.k]) || 0); if(q > 0) out.push({ k: s.k, name: s.name, qty: q, amount: cents(q * s.rate) }); });
    return out;
  }
  function total(){ return cents(lines().reduce(function(t, l){ return t + l.amount; }, 0)); }
  function groupCount(g){ return SVCS.filter(function(s){ return s.g === g && (Q.on[s.k] || (Number(Q.items[s.k]) || 0) > 0); }).length; }

  // ---------- motion ----------
  var shown = {};
  function countTo(el, to){
    if(!el) return;
    var key = el.dataset.count || el.id || 'x', from = shown[key];
    if(from == null || reduced() || from === to){ shown[key] = to; el.textContent = money(to); return; }
    var t0 = performance.now(), dur = 420;
    cancelAnimationFrame(el.__raf);
    (function stepF(t){
      var k = Math.min(1, (t - t0) / dur), v = from + (to - from) * (1 - Math.pow(1 - k, 3));
      el.textContent = money(k < 1 ? Math.round(v) : to); shown[key] = k < 1 ? v : to;
      if(k < 1) el.__raf = requestAnimationFrame(stepF);
    })(t0);
    el.classList.remove('rq-bump'); void el.offsetWidth; el.classList.add('rq-bump');
  }
  function replay(el, cls){ if(!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  // ---------- steps ----------
  var STEPS = [[1, 'Customer', 'Customer'], [2, 'Services', 'Services'], [3, 'Review & send', 'Review']];
  function paintSteps(){
    if(reactOn()){ say(); return; }
    paintHero();
    var nav = $('rq-steps'); if(!nav) return;
    nav.innerHTML = STEPS.map(function(s){
      var st = s[0] < step ? 'is-done' : s[0] === step ? 'is-on' : '';
      return '<button type="button" class="rq-step ' + st + '" data-step="' + s[0] + '"' + (s[0] === step ? ' aria-current="step"' : '') + '><i>' + (s[0] < step ? ic('check', 14) : s[0]) + '</i><span class="rq-long">' + s[1] + '</span><span class="rq-short">' + s[2] + '</span></button>';
    }).join('');
  }
  // ---------- page hero (phones and small tablets, under 1024px; js/page-hero.js) ----------
  // The total leads and counts up as services go in; the three steps run across the card (tap one to jump to it).
  // Built once and then updated in place, so it doesn't replay its entrance on every step.
  function ph(){ return !!(window.hqHero && window.hqHero.phone && window.hqHero.phone()); }
  function heroSub(){ return Q.name ? 'For ' + Q.name : 'New quote'; }   // who it's for leads the header
  function heroCount(){ var n = lines().length; return n === 1 ? '1 service' : n + ' services'; }
  function heroSteps(){
    return STEPS.map(function(x){
      var st = x[0] < step ? ' is-done' : x[0] === step ? ' is-on' : '';
      return '<button type="button" class="rq-step rqh-step' + st + '" data-step="' + x[0] + '"' + (x[0] === step ? ' aria-current="step"' : '') + '><i></i><small>' + x[2] + '</small></button>';
    }).join('');
  }
  function paintHero(){
    if(reactOn()) return;
    var body = $('pricing-body'); if(!body) return;
    var w = $('rq-hero-wrap');
    if(!ph()){ if(w) w.innerHTML = ''; return; }
    if(!w){ w = document.createElement('div'); w.id = 'rq-hero-wrap'; body.insertBefore(w, body.firstChild); }
    if(!w.querySelector('.pgh')){
      w.innerHTML = window.hqHero({ icon: 'calculator', title: 'Residential', sub: heroSub(), cls: 'rqh', label: 'Residential Quote',
        body: '<div class="pgh-big"><span id="rq-h-total" data-count="hero">$0</span></div><div class="pgh-sub"><span class="rqh-n">' + heroCount() + '</span></div>' +
          '<nav class="rqh-steps" aria-label="Quote steps">' + heroSteps() + '</nav>' });
      shown.hero = 0;
    } else {
      var sb = w.querySelector('.pgh-subt'); if(sb) sb.textContent = heroSub();
      var n = w.querySelector('.rqh-n'); if(n && n.textContent !== heroCount()){ n.textContent = heroCount(); }
      var nav = w.querySelector('.rqh-steps'); if(nav && nav.getAttribute('data-s') !== String(step)) nav.innerHTML = heroSteps();
    }
    var nav2 = w.querySelector('.rqh-steps'); if(nav2) nav2.setAttribute('data-s', String(step));
    if(shown.hero == null) shown.hero = Number(String((w.querySelector('#rq-h-total') || {}).textContent || '').replace(/[^\d.]/g, '')) || 0;
    var tt = total(), te = $('rq-h-total');
    // No price to show yet: say what to do, not "$0".
    if(te){ te.classList.toggle('is-empty', !tt); if(!tt){ shown.hero = 0; te.textContent = 'Pick the services'; } else countTo(te, tt); }
  }
  function go(n, opts){
    n = Math.min(3, Math.max(1, n));
    var dir = n > step ? 'r' : n < step ? 'l' : '';
    step = n; keep(); paintSteps(); render(dir);
    if(!(opts && opts.noScroll)){ var scr = $('pricing'); if(scr && scr.getBoundingClientRect().top < 0) window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); }
  }

  function render(dir){
    if(reactOn()){ say(); return; }
    var stage = $('rq-stage'); if(!stage) return;
    var html = ph() ? (step === 1 ? pCustomer() : step === 2 ? pServices() : pReview()) + pSaved() : step === 1 ? viewCustomer() : step === 2 ? viewServices() : viewReview();
    stage.innerHTML = '<div class="rq-view rq-view-' + step + (dir && !reduced() ? ' rq-enter-' + dir : '') + '">' + html + '</div>';
    var v = stage.firstChild;
    if(dir && !reduced()) requestAnimationFrame(function(){ requestAnimationFrame(function(){ v.classList.remove('rq-enter-' + dir); }); });
    shown = {};
    after();
  }
  function after(){
    paintBar();
    if(step === 1 || ph()){ paintSaved(); if(!savedLoaded) loadSaved(); }
    if(step === 2){ paintReceipt(true); }
    if(step === 3){ var h = $('rq-rev-total'); if(h){ shown['rev'] = 0; countTo(h, total()); } }
  }

  // ---------- phones (under 1024px): the mockup's cards ----------
  // Step 1 asks for name, address and phone (email, date and notes fold under them); step 2 lists the services as rows
  // with − and +; step 3 lists what's in the quote. Back and Next sit under the card, and Saved quotes stays at the bottom.
  var moreOpen = null;
  // Home-style card heads (css/pp-cards.css): a small label, with a link pill or a hint on the right.
  function pHead(title, right){ return '<div class="pc-top"><h2 class="pc-l rq-h">' + title + '</h2>' + (right || '') + '</div>'; }
  function pCustomer(){
    if(moreOpen == null) moreOpen = !!(String(Q.email || '').trim() || String(Q.notes || '').trim());
    return '<div class="rq-s1 rqp">' +
      '<section class="rq-card rq-cust-card rqp-card pc pc-b" aria-label="Who’s it for?">' + pHead('Who’s it for?', '<button type="button" class="pc-go" data-go="2">Skip to price first' + sic('chevron-right', 15) + '</button>') +
        '<div class="rqp-form">' +
          field('rq-name', 'Customer name', 'text', Q.name, 'Customer’s name', ' autocomplete="off" data-k="name"') +
          field('rq-address', 'Address', 'text', Q.address, 'Street and city', ' autocomplete="off" data-k="address"') +
          field('rq-phone', 'Phone', 'tel', Q.phone, 'Phone number', ' inputmode="tel" autocomplete="off" data-k="phone"') +
          '<button type="button" class="rqp-more" data-act="more" aria-expanded="' + moreOpen + '" aria-controls="rqp-extra">' + ic('plus', 16) + '<span>Email, date and notes</span></button>' +
          '<div class="rqp-extra" id="rqp-extra"' + (moreOpen ? '' : ' hidden') + '>' +
            field('rq-email', 'Email', 'email', Q.email, 'Optional', ' inputmode="email" autocomplete="off" data-k="email"') +
            field('rq-date', 'Date', 'date', Q.date, '', ' data-k="date"') +
            '<div class="field-row"><label class="field-label" for="rq-notes">Notes</label><textarea class="field-input rq-notes" id="rq-notes" data-k="notes" rows="2" placeholder="Gate code, dog in the yard, second-story windows…">' + esc(Q.notes) + '</textarea></div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<div class="rqp-two"><button type="button" class="rqp-go" data-go="2">Next: services</button></div>' +
    '</div>';
  }
  function pSvc(s){
    var q = Math.max(0, Number(Q.items[s.k]) || 0), on = !!(Q.on[s.k] || q > 0);
    return '<div class="rq-svc rqp-svc' + (on ? ' is-on' : '') + '" data-k="' + s.k + '">' +
      '<div class="rqp-svc-t"><b>' + esc(s.name) + '</b><small>' + rateText(s) + '</small></div>' +
      '<div class="rq-stepper rqp-qty">' +
        '<button type="button" class="rq-round" data-step="-1" aria-label="Less ' + esc(s.name) + '">' + ic('minus', 18) + '</button>' +
        '<label class="rq-qty"><input type="number" inputmode="numeric" min="0" step="' + (s.sqft ? 100 : 1) + '" value="' + q + '" data-qty="' + s.k + '" aria-label="' + esc(s.sqft ? s.name + ' square feet' : s.name + ', number of ' + s.units) + '"></label>' +
        '<button type="button" class="rq-round" data-step="1" aria-label="More ' + esc(s.name) + '">' + ic('plus', 18) + '</button></div></div>';
  }
  function pServices(){
    return '<div class="rq-s2 rqp">' +
      '<section class="rq-card rqp-card pc pc-b" aria-label="Services">' + pHead('Services', '<span class="rqs-hint">Tap − or +</span>') + tabs() +
        '<div class="rq-grid rqp-grid" id="rq-grid">' + SVCS.filter(function(s){ return s.g === group; }).map(pSvc).join('') + '</div>' +
      '</section>' +
      '<div class="rqp-two"><button type="button" class="rqp-back" data-go="1">Back</button><button type="button" class="rqp-go" data-go="3">Next: review</button></div>' +
    '</div>';
  }
  function pReview(){
    var ls = lines(), c = club(), ok = Q.savedAt && !Q.dirty;
    var items = ls.length ? ls.map(function(l){ var s = BY[l.k]; return '<li><span><b>' + esc(l.name) + '</b><small>' + (s.sqft ? num(l.qty) + ' sq ft × $' + s.rate : num(l.qty) + ' ' + esc(s.units || '') + ' × ' + money(s.rate)) + '</small></span><b>' + money(l.amount) + '</b></li>'; }).join('')
      : '<li class="rq-r-empty">No services yet. <button type="button" class="rq-link" data-go="2">Add services</button></li>';
    return '<div class="rq-s3 rqp">' +
      '<div class="rq-sheet" id="rq-sheet">' +
        '<div class="rq-hero"><div class="rq-print-brand">Window Hero, Estimate</div>' +
          '<small>' + (Q.name ? 'Estimate for ' + esc(Q.name) : 'Estimate') + '</small><b>' + money(total()) + '</b>' +
          (Q.address ? '<span class="rq-hero-addr">' + esc(Q.address) + '</span>' : '') +
          '<div class="rq-hero-pills"><span>' + (ls.length === 1 ? '1 service' : ls.length + ' services') + '</span><span>' + esc(niceDate(Q.date)) + '</span>' + (me() ? '<span>' + esc(me()) + '</span>' : '') + '</div></div>' +
        '<section class="rq-card rq-incl rqp-card">' + pHead(esc(Q.name || 'Quote'), Q.address ? '<span>' + esc(Q.address) + '</span>' : '') +
          '<ul class="rq-items rqp-items">' + items + '</ul>' +
          (Q.notes ? '<p class="rq-rev-notes"><b>Notes</b> ' + esc(Q.notes) + '</p>' : '') + '</section>' +
      '</div>' +
      '<div class="rqp-two"><button type="button" class="rqp-back" data-go="2">Back</button><button type="button" class="rqp-go" data-act="save" id="rq-save-big"><span>' + (ok ? 'Saved' : Q.id ? 'Save changes' : 'Save quote') + '</span></button></div>' +
      '<div class="rqp-acts">' +
        '<button type="button" data-act="text">' + ic('send', 18) + '<span>Text it</span></button>' +
        '<button type="button" data-act="print">' + ic('print', 18) + '<span>Print or PDF</span></button>' +
        '<button type="button" data-act="club">' + ic('star', 18) + '<span>Hero Club from $' + c.monthly + '/mo</span></button>' +
        '<button type="button" data-act="new">' + ic('plus', 18) + '<span>New quote</span></button>' +
        (Q.id ? '<button type="button" class="is-del" data-del="' + esc(Q.id) + '">' + ic('trash', 18) + '<span>Delete</span></button>' : '') +
      '</div>' +
    '</div>';
  }
  // Saved quotes (phones and laptops): the total quoted as the headline, then a whole-row button per quote with its
  // name, the day it was saved and the amount. Delete is on the quote itself (open it, then Delete).
  function savedCard(phone){
    return '<section class="rq-card rq-saved-card pc pc-b' + (phone ? ' rqp-card' : '') + '" aria-label="Saved quotes">' + pHead('Saved quotes') +
      '<div class="pc-h" id="rq-saved-h" hidden></div><div class="pc-s" id="rq-saved-count"></div>' +
      '<label class="rq-search rqs-search" id="rqp-search" hidden>' + ic('search', 18) + '<input type="search" id="rq-saved-q" placeholder="Search name or address" value="' + esc(savedQuery) + '" aria-label="Search saved quotes"></label>' +
      '<ul class="pc-rows rqs-list" id="rq-saved"><li class="rq-saved-empty">Loading…</li></ul></section>';
  }
  function pSaved(){ return savedCard(true); }

  // ---------- step 1: customer ----------
  function field(id, label, type, val, ph, extra){
    return '<div class="field-row"><label class="field-label" for="' + id + '">' + label + '</label><input class="field-input" id="' + id + '" type="' + type + '" value="' + esc(val) + '" placeholder="' + esc(ph || '') + '"' + (extra || '') + '></div>';
  }
  function viewCustomer(){
    return '<div class="rq-s1">' +
      '<section class="rq-card rq-cust-card pc pc-b" aria-label="Who’s it for?">' + pHead('Who’s it for?') +
        '<p class="pc-s rq-sub">Fill in what you have. You can skip this to price a job first.</p>' +
        '<div class="rq-form">' +
          field('rq-name', 'Customer name', 'text', Q.name, 'Customer’s name', ' autocomplete="off" data-k="name"') +
          field('rq-phone', 'Phone', 'tel', Q.phone, 'Phone number', ' inputmode="tel" autocomplete="off" data-k="phone"') +
          '<div class="rq-wide">' + field('rq-address', 'Address', 'text', Q.address, 'Street and city', ' autocomplete="off" data-k="address"') + '</div>' +
          field('rq-email', 'Email', 'email', Q.email, 'Optional', ' inputmode="email" autocomplete="off" data-k="email"') +
          field('rq-date', 'Date', 'date', Q.date, '', ' data-k="date"') +
          '<div class="rq-wide field-row"><label class="field-label" for="rq-notes">Notes</label><textarea class="field-input rq-notes" id="rq-notes" data-k="notes" rows="2" placeholder="Gate code, dog in the yard, second-story windows…">' + esc(Q.notes) + '</textarea></div>' +
        '</div>' +
        '<div class="rq-row-end">' + (Q.id || lines().length ? '<button type="button" class="btn-secondary rq-new" data-act="new">New quote</button>' : '') +
          '<button type="button" class="btn-primary rq-next" data-go="2">Next: services ' + ic('arrow', 18) + '</button></div>' +
      '</section>' +
      savedCard(false) +
    '</div>';
  }
  async function loadSaved(){
    if(!window.HubDB) return;
    try{ saved = await HubDB.list(TABLE, { limit: 200 }); savedLoaded = true; }
    catch(e){ savedLoaded = true; saved = []; var ul = $('rq-saved'); if(ul) ul.innerHTML = '<li class="rq-saved-empty">Saved quotes couldn’t load. Check your signal and reopen this page.</li>'; return; }
    saved.sort(function(a, b){ return (b.savedAt || b.ts || 0) - (a.savedAt || a.ts || 0); });
    paintSaved();
  }
  function paintSaved(){
    if(reactOn()){ say(); return; }
    var ul = $('rq-saved'); if(!ul || !savedLoaded) return;
    var q = savedQuery.trim().toLowerCase();
    var rows = saved.filter(function(s){ return !q || ((s.name || '') + ' ' + (s.address || '')).toLowerCase().indexOf(q) >= 0; });
    var sum = saved.reduce(function(t, s){ return t + (Number(s.total) || 0); }, 0);
    var h = $('rq-saved-h'), c = $('rq-saved-count');
    if(h){ h.hidden = false; h.innerHTML = saved.length ? esc(moneyW(sum)) + ' <small>quoted</small>' : 'No saved quotes yet'; }
    if(c) c.textContent = saved.length ? (saved.length === 1 ? '1 saved quote' : saved.length + ' saved quotes') : 'Quotes you save show up here, so anyone on the sales team can pick one back up.';
    // Search shows once the list is long (or while a search is on).
    var sr = $('rqp-search'); if(sr) sr.hidden = !(saved.length > 6 || savedQuery);
    if(!rows.length){ ul.innerHTML = saved.length ? '<li class="rq-saved-empty">No quotes match “' + esc(savedQuery) + '”.</li>' : ''; return; }
    var chev = sic('chevron-right', 16);
    ul.innerHTML = rows.slice(0, 40).map(function(s){
      var when = s.savedAt ? new Date(s.savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : niceDate(s.date);
      return '<li><button type="button" class="pc-r rqs-row' + (s.id === Q.id ? ' is-current' : '') + '" data-open="' + esc(s.id) + '"' + (s.id === Q.id ? ' aria-current="true"' : '') + '>' +
        '<span class="pc-ic">' + sic('calculator', 20) + '</span><span class="pc-t"><b>' + esc(s.name || s.address || 'No name') + '</b><span>' + (when ? 'Saved ' + esc(when) : 'Saved') + (s.textedAt ? ', texted' : '') + '</span></span>' +
        '<span class="pc-amt">' + moneyW(s.total || 0) + '</span>' + chev + '</button></li>';
    }).join('');
  }
  async function openSaved(id){
    var s = saved.filter(function(x){ return x.id === id; })[0]; if(!s) return;
    if(Q.dirty && lines().length && Q.id !== id && !await hqConfirm('Open this quote? The quote you’re working on hasn’t been saved.')) return;
    Q = Object.assign(blank(), { id: s.id, name: s.name || '', address: s.address || '', phone: s.phone || '', email: s.email || '', date: s.date || todayLocal(), notes: s.notes || '', items: Object.assign({}, s.items || {}), savedAt: s.savedAt || 0 });
    Object.keys(Q.items).forEach(function(k){ if(Number(Q.items[k]) > 0) Q.on[k] = true; });
    var first = SVCS.filter(function(x){ return Q.on[x.k]; })[0]; group = first ? first.g : 'win';
    keep(); go(3);
  }
  async function deleteSaved(id){
    var s = saved.filter(function(x){ return x.id === id; })[0]; if(!s) return;
    if(!await hqConfirm('Delete the quote for ' + (s.name || s.address || 'this customer') + '? This can’t be undone.')) return;
    try{ await HubDB.remove(TABLE, id); }
    catch(e){ hhNotice(/permission|policy|denied|row-level/i.test(e.message || '') ? 'Only the person who saved it, or a manager, can delete this quote.' : 'That quote couldn’t be deleted. Check your signal and try again.', 'error'); return; }
    saved = saved.filter(function(x){ return x.id !== id; });
    if(Q.id === id){ Q.id = null; Q.savedAt = 0; Q.dirty = true; keep(); }
    if(ph() && step === 3) render('');   // the Delete button goes once the quote is gone
    paintSaved(); hhNotice('Quote deleted.', 'success');
  }
  async function newQuote(){
    if(Q.dirty && lines().length && !await hqConfirm('Start a new quote? The one you’re working on hasn’t been saved.')) return;
    Q = blank(); group = 'win'; keep(); go(1); var n = $('rq-name'); if(n) n.focus();
  }

  // ---------- step 2: services ----------
  function custStrip(){
    var has = Q.name || Q.address || Q.phone;
    return '<div class="rq-cust">' +
      '<span class="rq-av is-lg">' + (has ? esc(initials(Q.name || Q.address)) : ic('pencil', 18)) + '</span>' +
      '<div class="rq-cust-txt">' + (has ? '<strong>' + esc(Q.name || 'No name yet') + '</strong><span>' + esc([Q.address, phoneFmt(Q.phone)].filter(Boolean).join(', ') || 'No address yet') + '</span>' : '<strong>No customer yet</strong><span>Add their details any time before you send it.</span>') + '</div>' +
      '<button type="button" class="rq-link" data-go="1">' + (has ? 'Edit' : 'Add customer') + '</button></div>';
  }
  function tabs(){
    return '<div class="rq-tabs" role="tablist" aria-label="Service groups">' + GROUPS.map(function(g){
      var n = groupCount(g[0]);
      return '<button type="button" role="tab" class="rq-tab' + (group === g[0] ? ' is-on' : '') + '" data-group="' + g[0] + '" aria-selected="' + (group === g[0]) + '"><span>' + g[1] + '</span>' + (n ? '<em data-badge="' + g[0] + '">' + n + '</em>' : '<em data-badge="' + g[0] + '" hidden></em>') + '</button>';
    }).join('') + '</div>';
  }
  function card(s){
    var q = Math.max(0, Number(Q.items[s.k]) || 0), on = !!(Q.on[s.k] || q > 0);
    var chips = s.sqft ? SQFT_CHIPS.map(function(v){ return '<button type="button" class="rq-chip" data-set="' + v + '">' + num(v) + '</button>'; }).join('')
      : (s.chips || []).map(function(v){ return '<button type="button" class="rq-chip" data-add="' + v + '">+' + v + '</button>'; }).join('');
    return '<div class="rq-svc' + (on ? ' is-on' : '') + '" data-k="' + s.k + '">' +
      '<div class="rq-svc-top"><span class="rq-svc-ic">' + ic(s.ic, 22) + '</span>' +
        '<span class="rq-svc-amt" data-amt="' + s.k + '">' + money(q * s.rate) + '</span>' +
        '<button type="button" class="rq-add" data-addsvc="' + s.k + '" aria-label="Add ' + esc(s.name) + '">' + ic('plus', 20) + '</button></div>' +
      '<h3>' + esc(s.name) + '</h3><span class="rq-rate">' + rateText(s) + '</span>' +
      '<div class="rq-qtyrow"><div class="rq-stepper">' +
        '<button type="button" class="rq-round" data-step="-1" aria-label="Less ' + esc(s.name) + '">' + ic('minus', 18) + '</button>' +
        '<label class="rq-qty"><input type="number" inputmode="numeric" min="0" step="' + (s.sqft ? 100 : 1) + '" value="' + (q || '') + '" placeholder="0" data-qty="' + s.k + '" aria-label="' + esc(s.sqft ? s.name + ' square feet' : s.name + ', number of ' + s.units) + '"><small>' + (s.sqft ? 'sq ft' : s.units) + '</small></label>' +
        '<button type="button" class="rq-round" data-step="1" aria-label="More ' + esc(s.name) + '">' + ic('plus', 18) + '</button></div>' +
        (chips ? '<div class="rq-chips">' + chips + '</div>' : '') + '</div></div>';
  }
  function grid(){ return '<div class="rq-grid" id="rq-grid">' + SVCS.filter(function(s){ return s.g === group; }).map(card).join('') + '</div>'; }
  function viewServices(){
    return custStrip() + '<div class="rq-s2"><div class="rq-s2-main">' + tabs() + grid() + '</div>' +
      '<aside class="rq-side"><div class="rq-receipt" aria-live="polite">' +
        '<div class="rq-r-head"><span>ESTIMATE, ' + esc(niceDate(Q.date).toUpperCase()) + '</span><span>' + esc(Q.name || '') + '</span></div>' +
        '<ul class="rq-r-lines" id="rq-r-lines"></ul>' +
        '<div class="rq-r-total"><span>TOTAL</span><b id="rq-r-total" data-count="side">$0</b></div>' +
        clubLine() +
      '</div><div class="rq-side-acts"><button type="button" class="btn-primary rq-cta" data-go="3">Review &amp; send ' + ic('arrow', 18) + '</button>' +
        '<button type="button" class="btn-secondary" data-act="save">' + ic('save', 18) + '<span>' + (Q.id ? 'Save changes' : 'Save quote') + '</span></button>' +
        '<button type="button" class="btn-secondary" data-act="new">Start over</button></div></aside></div>';
  }
  function clubLine(){
    var c = club();
    return '<button type="button" class="rq-club" data-act="club"><span class="rq-club-ic">' + ic('star', 20) + '</span><span><b>Hero Club members save ' + c.lo + '–' + c.hi + '%</b> on add-on services, with plans from $' + c.monthly + '/mo. <u>Show the plans</u></span></button>';
  }
  var lastLines = {};
  function paintReceipt(initial){
    if(reactOn()){ say(); return; }
    var ul = $('rq-r-lines'), ls = lines(), now = {};
    if(!ul){
      if(!ph()) return;
      paintBar();
      GROUPS.forEach(function(g){ var b = document.querySelector('#pricing [data-badge="' + g[0] + '"]'); if(!b) return; var n = groupCount(g[0]); var was = b.textContent; b.textContent = n || ''; b.hidden = !n; if(n && String(n) !== was) replay(b, 'rq-bump'); });
      return;
    }
    ul.innerHTML = ls.length ? ls.map(function(l){
      var s = BY[l.k], isNew = !initial && (lastLines[l.k] == null), changed = !initial && lastLines[l.k] != null && lastLines[l.k] !== l.qty;
      now[l.k] = l.qty;
      return '<li class="' + (isNew ? 'rq-new' : changed ? 'rq-chg' : '') + '"><span>' + esc(l.name) + '<em>' + qtyText(s, l.qty) + '</em></span><b>' + money(l.amount) + '</b></li>';
    }).join('') : '<li class="rq-r-empty">Tap <b>+</b> on a service to add it.</li>';
    if(initial) ls.forEach(function(l){ now[l.k] = l.qty; });
    lastLines = now;
    countTo($('rq-r-total'), total());
    paintBar();
    GROUPS.forEach(function(g){ var b = document.querySelector('#pricing [data-badge="' + g[0] + '"]'); if(!b) return; var n = groupCount(g[0]); var was = b.textContent; b.textContent = n || ''; b.hidden = !n; if(n && String(n) !== was) replay(b, 'rq-bump'); });
  }
  function paintBar(){
    if(reactOn()){ var b0 = $('rq-bar'); if(b0) b0.hidden = true; say(); return; }
    paintHero();
    var bar = $('rq-bar'); if(!bar) return;
    if(step !== 2){ bar.hidden = true; return; }
    var n = lines().length;
    if(!bar.firstChild){
      bar.innerHTML = '<div class="rq-bar-txt"><small>Estimate <span class="rq-bar-n" id="rq-bar-n"></span></small><b id="rq-bar-total" data-count="bar">$0</b></div><button type="button" class="rq-bar-go" data-go="3">Review ' + ic('arrow', 18) + '</button>';
    }
    bar.hidden = false;
    $('rq-bar-n').textContent = n === 1 ? '1 service' : n + ' services';
    countTo($('rq-bar-total'), total());
  }
  function setQty(k, v, why){
    var s = BY[k]; if(!s) return;
    v = Math.max(0, Math.round((Number(v) || 0) * 100) / 100);
    Q.items[k] = v; if(v > 0) Q.on[k] = true; touch();
    var c = document.querySelector('#rq-grid .rq-svc[data-k="' + k + '"]');
    if(c){
      var wasOn = c.classList.contains('is-on');
      c.classList.toggle('is-on', !!Q.on[k]);
      if(!wasOn && Q.on[k]) replay(c, 'rq-pop');
      var a = c.querySelector('[data-amt]'); if(a) a.textContent = money(v * s.rate);
      var inp = c.querySelector('[data-qty]'); if(inp && why !== 'typing') inp.value = v || (c.classList.contains('rqp-svc') ? 0 : '');
      if(why === 'step') replay(c.querySelector('.rq-qty'), 'rq-tick');
    }
    paintReceipt(false);
  }
  function addSvc(k){
    var s = BY[k]; Q.on[k] = true;
    var start = s.sqft ? 0 : Math.max(1, Number(Q.items[k]) || 0);
    setQty(k, start);
    var inp = document.querySelector('#rq-grid [data-qty="' + k + '"]');
    if(inp){ try{ inp.focus({ preventScroll: true }); inp.select(); }catch(e){} }
  }
  function removeSvc(k){
    Q.on[k] = false; Q.items[k] = 0; touch();
    var c = document.querySelector('#rq-grid .rq-svc[data-k="' + k + '"]'); if(c){ c.classList.remove('is-on'); var inp = c.querySelector('[data-qty]'); if(inp) inp.value = c.classList.contains('rqp-svc') ? 0 : ''; var a = c.querySelector('[data-amt]'); if(a) a.textContent = '$0'; }
    paintReceipt(false);
  }
  function switchGroup(g){
    if(g === group) return;
    var order = GROUPS.map(function(x){ return x[0]; }), dir = order.indexOf(g) > order.indexOf(group) ? 'r' : 'l';
    group = g;
    if(reactOn()){ say(); return; }
    document.querySelectorAll('#pricing .rq-tab').forEach(function(t){ var on = t.dataset.group === g; t.classList.toggle('is-on', on); t.setAttribute('aria-selected', on); });
    var old = $('rq-grid'); if(!old) return;
    var tmp = document.createElement('div'); tmp.innerHTML = ph() ? '<div class="rq-grid rqp-grid" id="rq-grid">' + SVCS.filter(function(s){ return s.g === group; }).map(pSvc).join('') + '</div>' : grid(); var nu = tmp.firstChild;
    if(!reduced()){ nu.classList.add('rq-enter-' + dir); }
    old.replaceWith(nu);
    if(!reduced()) requestAnimationFrame(function(){ requestAnimationFrame(function(){ nu.classList.remove('rq-enter-' + dir); }); });
  }

  // ---------- step 3: review & send ----------
  function viewReview(){
    var ls = lines(), c = club();
    var items = ls.length ? ls.map(function(l){ var s = BY[l.k]; return '<li><span>' + esc(l.name) + ' <em>' + qtyText(s, l.qty) + '</em><small>' + rateText(s) + '</small></span><b>' + money(l.amount) + '</b></li>'; }).join('')
      : '<li class="rq-r-empty">No services yet. <button type="button" class="rq-link" data-go="2">Add services</button></li>';
    return '<div class="rq-s3">' +
      '<div class="rq-sheet" id="rq-sheet">' +
        '<div class="rq-hero"><div class="rq-print-brand">Window Hero, Estimate</div>' +
          '<small>' + (Q.name ? 'Estimate for ' + esc(Q.name) : 'Estimate') + '</small>' +
          '<b id="rq-rev-total" data-count="rev">' + money(total()) + '</b>' +
          (Q.address ? '<span class="rq-hero-addr">' + esc(Q.address) + '</span>' : '') +
          '<div class="rq-hero-pills"><span>' + (ls.length === 1 ? '1 service' : ls.length + ' services') + '</span><span>' + esc(niceDate(Q.date)) + '</span>' + (me() ? '<span>' + esc(me()) + '</span>' : '') + '</div></div>' +
        '<section class="rq-card rq-incl"><h3 class="rq-cap">What’s included</h3><ul class="rq-items">' + items + '</ul>' +
          (ls.length ? '<div class="rq-items-total"><span>Total</span><b>' + money(total()) + '</b></div>' : '') +
          (Q.notes ? '<p class="rq-rev-notes"><b>Notes</b> ' + esc(Q.notes) + '</p>' : '') + '</section>' +
        '<section class="rq-card rq-club-card"><h3 class="rq-cap">With Hero Club</h3><p>Members get their visits on a set plan and save ' + c.lo + '–' + c.hi + '% on add-on services.</p>' +
          '<div class="rq-cmp"><div><small>Today, one time</small><b>' + money(total()) + '</b></div><div class="is-club"><small>Hero Club plans from</small><b>$' + c.monthly + '/mo</b></div></div>' +
          '<button type="button" class="rq-link" data-act="club">Compare Hero Club plans ' + ic('arrow', 16) + '</button></section>' +
      '</div>' +
      '<div class="rq-send">' +
        '<button type="button" class="rq-send-btn" data-act="text"><i>' + ic('send', 22) + '</i><span>Text to customer</span></button>' +
        '<button type="button" class="rq-send-btn" data-act="print"><i>' + ic('print', 22) + '</i><span>Print or PDF</span></button>' +
        '<button type="button" class="rq-send-btn" data-act="save" id="rq-save-big"><i>' + ic(Q.savedAt && !Q.dirty ? 'check' : 'save', 22) + '</i><span>' + (Q.savedAt && !Q.dirty ? 'Saved' : Q.id ? 'Save changes' : 'Save quote') + '</span></button>' +
      '</div>' +
      '<div class="rq-row-end rq-s3-foot"><button type="button" class="btn-secondary" data-go="2">' + ic('back', 18) + ' Edit services</button><button type="button" class="btn-secondary" data-act="new">New quote</button>' +
        (Q.id ? '<button type="button" class="btn-secondary rqs-del" data-del="' + esc(Q.id) + '">' + ic('trash', 18) + ' Delete</button>' : '') + '</div>' +
    '</div>';
  }

  function payload(){
    var ls = lines();
    var items = {}; ls.forEach(function(l){ items[l.k] = l.qty; });
    return { name: Q.name.trim(), address: Q.address.trim(), phone: Q.phone.trim(), email: Q.email.trim(), date: Q.date, notes: Q.notes.trim(),
      items: items, lines: ls, total: total(), seller: me(), savedAt: Date.now() };
  }
  var saving = false;
  async function save(quiet, extra){
    if(saving) return false;
    if(!lines().length){ if(!quiet) hhNotice('Add at least one service before saving.', 'error'); return false; }
    if(!window.HubDB){ hhNotice('Saving isn’t available right now. Refresh and try again.', 'error'); return false; }
    saving = true; markSaving(true);
    try{
      var id = Q.id || HubDB.newId();
      var data = Object.assign(payload(), extra || {});
      if(Q.id){ var prev = saved.filter(function(x){ return x.id === Q.id; })[0]; if(prev && prev.textedAt && !data.textedAt) data.textedAt = prev.textedAt; }
      await HubDB.put(TABLE, id, data);
      Q.id = id; Q.savedAt = data.savedAt; Q.dirty = false; keep();
      data.id = id; saved = [data].concat(saved.filter(function(x){ return x.id !== id; }));
      if(!quiet) hhNotice('Quote saved' + (Q.name ? ' for ' + Q.name : '') + '.', 'success');
      return true;
    }catch(e){
      hhNotice(/permission|policy|denied|row-level/i.test(e.message || '') ? 'Your account can’t save quotes. Ask an admin to check your role.' : 'The quote couldn’t be saved. Check your signal and try again. It’s still kept on this device.', 'error');
      return false;
    }finally{ saving = false; markSaving(false); }
  }
  function markSaving(on){
    if(reactOn()){ say(); return; }
    document.querySelectorAll('#pricing [data-act="save"]').forEach(function(b){
      b.disabled = on;
      var span = b.querySelector('span');
      if(on){ if(span) span.textContent = 'Saving…'; return; }
      var ok = Q.savedAt && !Q.dirty;
      if(span) span.textContent = ok ? 'Saved' : Q.id ? 'Save changes' : 'Save quote';
      var i = b.querySelector('i'); if(i) i.innerHTML = ic(ok ? 'check' : 'save', 22);
      if(ok) replay(b, 'rq-saved-pop');
    });
  }
  function smsBody(){
    var ls = lines(), who = firstName(Q.name), from = firstName(me());
    var out = 'Hi' + (who ? ' ' + who : '') + ', here’s your Window Hero estimate' + (Q.address ? ' for ' + Q.address : '') + ':\n';
    ls.forEach(function(l){ var s = BY[l.k]; out += '• ' + l.name + ' (' + (s.sqft ? num(l.qty) + ' sq ft' : num(l.qty)) + '): ' + money(l.amount) + '\n'; });
    out += 'Total: ' + money(total()) + '\n';
    out += 'Reply here with any questions or to book a date.' + (from ? ' – ' + from + ', Window Hero' : ' – Window Hero');
    return out;
  }
  async function textCustomer(){
    if(!lines().length){ hhNotice('Add at least one service first.', 'error'); return; }
    var digits = Q.phone.replace(/[^\d+]/g, '');
    if(digits.replace(/\D/g, '').length < 10){ hhNotice('Add the customer’s phone number first.', 'error'); go(1); setTimeout(function(){ var p = $('rq-phone'); if(p) p.focus(); }, 300); return; }
    var href = 'sms:' + digits + (/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? '&' : '?') + 'body=' + encodeURIComponent(smsBody());
    var a = document.createElement('a'); a.href = href; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    var ok = await save(true, { textedAt: Date.now() });
    if(ok) hhNotice('Opened your messages app. The quote is saved.', 'success');
  }
  function printQuote(){
    if(!lines().length){ hhNotice('Add at least one service first.', 'error'); return; }
    document.body.classList.add('rq-printing');
    var done = function(){ document.body.classList.remove('rq-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function(){ window.print(); setTimeout(done, 1500); }, 30);
  }

  // ---------- events ----------
  document.addEventListener('click', function(e){
    if(reactOn()) return;
    var root = $('pricing'); if(!root || !root.contains(e.target)) return;
    var t = e.target.closest('button, [data-open]'); if(!t) return;
    if(t.dataset.go){ go(Number(t.dataset.go)); return; }
    if(t.classList.contains('rq-step')){ go(Number(t.dataset.step)); return; }
    if(t.dataset.group){ switchGroup(t.dataset.group); return; }
    if(t.dataset.addsvc){ addSvc(t.dataset.addsvc); return; }
    if(t.dataset.open){ openSaved(t.dataset.open); return; }
    if(t.dataset.del){ deleteSaved(t.dataset.del); return; }
    var svc = t.closest('.rq-svc');
    if(svc){
      var k = svc.dataset.k, cur = Number(Q.items[k]) || 0, s = BY[k];
      if(t.dataset.step){
        var d = Number(t.dataset.step) * (s.sqft ? 100 : 1);
        if(d < 0 && cur <= 0){ removeSvc(k); return; }
        setQty(k, cur + d, 'step'); return;
      }
      if(t.dataset.add){ setQty(k, cur + Number(t.dataset.add), 'step'); replay(t, 'rq-tick'); return; }
      if(t.dataset.set){ setQty(k, Number(t.dataset.set), 'step'); replay(t, 'rq-tick'); return; }
    }
    var act = t.dataset.act;
    if(act === 'save') save(false).then(function(ok){ if(ok && ph() && step === 3) render(''); else if(ok && step === 1) paintSaved(); });
    else if(act === 'new') newQuote();
    else if(act === 'text') textCustomer();
    else if(act === 'print') printQuote();
    else if(act === 'more'){ moreOpen = !moreOpen; t.setAttribute('aria-expanded', moreOpen); var ex = $('rqp-extra'); if(ex){ ex.hidden = !moreOpen; if(moreOpen){ var em = $('rq-email'); if(em) em.focus(); } } }
    else if(act === 'club'){ if(typeof window.goTo === 'function') window.goTo('heroclub'); }
  });
  // Tapping the body of a service that isn't added yet adds it.
  document.addEventListener('click', function(e){
    if(reactOn()) return;
    var c = e.target.closest && e.target.closest('#rq-grid .rq-svc:not(.is-on)'); if(!c || e.target.closest('button')) return;
    addSvc(c.dataset.k);
  });
  document.addEventListener('input', function(e){
    if(reactOn()) return;
    var t = e.target; if(!t || !t.closest || !t.closest('#pricing')) return;
    if(t.dataset.qty){ setQty(t.dataset.qty, t.value, 'typing'); return; }
    if(t.id === 'rq-saved-q'){ savedQuery = t.value; paintSaved(); return; }
    if(t.dataset.k && t.closest('.rq-cust-card')){ Q[t.dataset.k] = t.value; touch(); }
  });
  document.addEventListener('focusout', function(e){ if(reactOn()) return; var t = e.target; if(t && t.id === 'rq-phone' && t.value.trim()){ var f = phoneFmt(t.value); if(f !== t.value){ t.value = f; Q.phone = f; keep(); } } });
  document.addEventListener('focusin', function(e){ if(reactOn()) return; var t = e.target; if(t && t.dataset && t.dataset.qty) try{ t.select(); }catch(x){} });
  document.addEventListener('keydown', function(e){
    if(reactOn()) return;
    var t = e.target; if(!t || !t.closest || !t.closest('#pricing')) return;
    if(e.key === 'Enter' && t.tagName === 'INPUT' && t.closest('.rq-cust-card')){ e.preventDefault(); go(2); }
    if(e.key === 'Enter' && t.dataset && t.dataset.qty){ e.preventDefault(); t.blur(); }
  });
  // Nothing on this screen should leave the total bar showing on other screens.
  function syncBar(){ var scr = $('pricing'), bar = $('rq-bar'); if(!bar) return; var vis = scr && scr.classList.contains('active') && step === 2 && !reactOn(); bar.hidden = !vis; }
  setInterval(syncBar, 600);

  // Data only, for the React page (src/quote). The prices and every sum are this file's: lines(), total() and
  // lineAmount(); the page only draws them.
  window.hqQuote = {
    SVCS: SVCS, GROUPS: GROUPS, SQFT_CHIPS: SQFT_CHIPS, STEPS: STEPS,
    state: function(){ return { Q: Q, step: step, group: group, saved: saved, savedLoaded: savedLoaded, savedQuery: savedQuery, saving: saving,
      lines: lines(), total: total(), club: club(), me: me() }; },
    lineAmount: function(k){ var s = BY[k]; return s ? cents(Math.max(0, Number(Q.items[k]) || 0) * s.rate) : 0; },
    groupCount: groupCount,
    go: function(n){ go(n, { noScroll: true }); },
    setGroup: switchGroup,
    setField: function(k, v){ if(!/^(name|address|phone|email|date|notes)$/.test(k)) return; Q[k] = String(v == null ? '' : v); touch(); say(); },
    formatPhone: function(){ var f = phoneFmt(Q.phone); if(Q.phone.trim() && f !== Q.phone){ Q.phone = f; keep(); say(); } },
    // Quantities: set one, type one, or step it the way − and + do (100 sq ft or 1 at a time; − at nothing removes it).
    setQty: function(k, v, typing){ setQty(k, v, typing ? 'typing' : 'step'); },
    add: function(k){ addSvc(k); },
    remove: function(k){ removeSvc(k); },
    bump: function(k, dir){ var s = BY[k]; if(!s) return; var cur = Number(Q.items[k]) || 0, d = dir * (s.sqft ? 100 : 1); if(d < 0 && cur <= 0) removeSvc(k); else setQty(k, cur + d, 'step'); },
    plus: function(k, n){ setQty(k, (Number(Q.items[k]) || 0) + Number(n), 'step'); },
    save: function(){ return save(false); },
    text: textCustomer, print: printQuote, newQuote: newQuote, open: openSaved, remove_saved: deleteSaved,
    loadSaved: function(){ savedLoaded = false; return loadSaved(); },
    setQuery: function(q){ savedQuery = String(q || ''); say(); },
    // Wording the previous page used, so both pages read the same.
    rateText: rateText, qtyText: qtyText, money: money, moneyW: moneyW, num: num, niceDate: niceDate, phoneFmt: phoneFmt, initials: initials,
    // The legacy drawing, for the per-device fallback when the React page cannot load.
    drawLegacy: function(){ paintSteps(); render(''); }
  };
  function init(){ paintSteps(); render(''); }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  // Fresh saved list each time the page is opened.
  // The page can be built before anyone signs in, so the saved list (and the bar) refresh each time it opens.
  function watchScreen(){
    var scr = $('pricing'); if(!scr || scr.__rqWatch) return; scr.__rqWatch = true;
    var was = scr.classList.contains('active');
    new MutationObserver(function(){
      var now = scr.classList.contains('active');
      if(now && !was){ savedLoaded = false; if(step === 1) loadSaved(); else setTimeout(loadSaved, 400); paintBar(); }
      was = now;
    }).observe(scr, { attributes: true, attributeFilter: ['class'] });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchScreen); else watchScreen();
  if(window.matchMedia){ var hmq = window.matchMedia('(max-width: 1023px)'); var onH = function(){ paintHero(); render(''); }; if(hmq.addEventListener) hmq.addEventListener('change', onH); else if(hmq.addListener) hmq.addListener(onH); }
})();
