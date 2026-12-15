// Motion for Hero HQ, with GSAP (js/vendor/gsap.min.js) and its Flip plugin (js/vendor/Flip.min.js).
// All of it is extra: without GSAP, or when the phone asks for reduced motion, every change below happens at once,
// exactly as before. Mockup: the "HeroHQ, with motion" artifact.
//
//   Screens   a tab fades up in under a fifth of a second (people tap tabs all day); any other page slides in.
//   Tab bar   the white pill grows from the old tab into the new one instead of jumping (phone pill bar).
//   Leaderboard (phones, js/page-leaderboard.js calls lbBefore and lbAfter around each render)
//             first open: rows rise in turn, bars fill, points count up.
//             a new period or new points: rows glide to their new rank, bars and points move from the old values,
//             and points you just earned float up off your row.
//   Cheers    a small burst around the heart when you cheer (js/shop-tv.js already pops the heart).
//   Leaderboard extras: a crown on first place that drops onto a new leader, arrows on rows for who moved since the
//             last period, and a one-time reveal the first time you see a new Tech of the Month.
//   Boards    cards that stay glide into the gap a done card leaves, or make room for a new one (js/boards.js).
//   Chat      a conversation that moves glides to its new place; a new unread count pops (js/layout.js).
//   My Day    the step bar fills from the last step and the next step slides in (js/fieldops.js).
//
// window.hqMotion = { lbBefore(board), lbAfter(board, before, entering), burst(el, colours), reduced() }
(function(){
  var G = window.gsap, F = window.Flip;
  function reduced(){ try{ return matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){ return false; } }
  if(!G) return;
  if(F) G.registerPlugin(F);
  var EASE = 'power3.out';

  // ---------- particles ----------
  function burst(el, cols, n, dist){
    if(reduced() || !el || !el.getBoundingClientRect) return;
    var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    n = n || 10; dist = dist || 30;
    for(var i = 0; i < n; i++){
      var d = document.createElement('i');
      d.setAttribute('aria-hidden', 'true');
      d.style.cssText = 'position:fixed;left:' + x + 'px;top:' + y + 'px;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;pointer-events:none;z-index:2100;background:' + cols[i % cols.length];
      document.body.appendChild(d);
      var a = Math.PI * 2 * i / n + Math.random() * .4, k = dist * (.6 + Math.random() * .6);
      G.to(d, { x: Math.cos(a) * k, y: Math.sin(a) * k, scale: 0, duration: .6, ease: 'power2.out', onComplete: d.remove.bind(d) });
    }
  }

  // ---------- numbers ----------
  function num(el){ return +String(el && el.textContent || '').replace(/[^\d.-]/g, '') || 0; }
  function countTo(el, from, to, delay){
    if(!el || from === to) return;
    var o = { v: from }, pre = String(el.textContent).match(/^[^\d-]*/)[0];
    G.to(o, { v: to, duration: .8, delay: delay || 0, ease: 'power2.out', onUpdate: function(){ el.textContent = pre + Math.round(o.v).toLocaleString(); } });
  }

  // ---------- screens ----------
  // Watch the screens instead of wrapping goTo: app.js wraps goTo several times, and hubSwitchTab skips it.
  var fromBar = 0, booted = false;
  document.addEventListener('pointerdown', function(e){ if(e.target.closest && e.target.closest('.m3-nav')) fromBar = Date.now(); }, true);
  function moves(scr){
    // The page's own header (.pgh) already rises in with CSS; fixed parts (buttons pinned to the screen) stay put,
    // since a transform on them would make them jump.
    return [].filter.call(scr.children, function(c){
      if(c.classList.contains('pgh') || c.hidden) return false;
      var p = getComputedStyle(c).position; return p !== 'fixed' && p !== 'sticky';
    });
  }
  function showScreen(scr){
    if(!booted || reduced() || scr.id === 'login') return;
    if(document.documentElement.classList.contains('hq-vt')) return; // the page crossfade (js/hq-pagefade.js) covers it
    var tab = scr.id === 'home' || Date.now() - fromBar < 800, kids = moves(scr);
    G.killTweensOf(scr); G.killTweensOf(kids);
    G.fromTo(scr, { opacity: 0 }, { opacity: 1, duration: tab ? .18 : .24, ease: 'power2.out', clearProps: 'opacity' });
    if(kids.length) G.fromTo(kids, tab ? { y: 8 } : { x: 24 }, { x: 0, y: 0, duration: tab ? .22 : .3, ease: EASE, clearProps: 'transform' });
  }
  var screenObs = new MutationObserver(function(list){
    list.forEach(function(m){
      var s = m.target, was = (' ' + (m.oldValue || '') + ' ').indexOf(' active ') >= 0;
      if(!was && s.classList.contains('active')) showScreen(s);
    });
  });
  function watchScreens(){ document.querySelectorAll('.screen').forEach(function(s){ if(s.__hqm) return; s.__hqm = 1; screenObs.observe(s, { attributes: true, attributeFilter: ['class'], attributeOldValue: true }); }); }

  // ---------- phone tab bar ----------
  // The current tab is a white pill wider than the rest. Keep the bar's last layout so that when aria-current moves,
  // Flip can grow the new pill out of the old one.
  var barState = null, barTimer = 0;
  function barButtons(){ return document.querySelectorAll('.m3-nav.md-pillnav .m3-nav-i'); }
  function keepBar(){ var bs = barButtons(); if(!F || !bs.length) return; bs.forEach(function(x){ x.setAttribute('data-flip-id', 'nav-' + x.getAttribute('data-m3-go')); }); barState = F.getState(bs); }
  // paintNav rewrites aria-current often with the same value; only a real change of tab animates.
  var barCur = null, barBusy = false;
  function curTab(){ var c = document.querySelector('.m3-nav.md-pillnav .m3-nav-i[aria-current="page"]'); return c ? c.getAttribute('data-m3-go') : null; }
  var barObs = new MutationObserver(function(){
    var now = curTab(); if(now === barCur) return;
    var was = barCur; barCur = now;
    if(!F || !barState || !was || !now || barBusy || reduced()){ if(!barBusy) keepBar(); return; }
    var bs = barButtons(), st = barState; barBusy = true;
    G.set(bs, { overflow: 'hidden' });
    F.from(st, { targets: bs, duration: .32, ease: 'power3.inOut', onComplete: function(){ G.set(bs, { clearProps: 'overflow' }); barBusy = false; keepBar(); } });
  });
  function watchBar(){
    var nav = document.querySelector('.m3-nav'); if(!nav || nav.__hqm) return;
    nav.__hqm = 1; barObs.observe(nav, { attributes: true, subtree: true, attributeFilter: ['aria-current'] }); barCur = curTab(); keepBar();
  }
  addEventListener('resize', function(){ clearTimeout(barTimer); barTimer = setTimeout(keepBar, 200); });

  // ---------- leaderboard (phones) ----------
  function rowsOf(board){ return board.querySelectorAll('.lbp-every .lbp-row[data-k]'); }
  function lbBefore(board){
    if(!F || reduced()) return null;
    var rows = rowsOf(board); if(!rows.length) return null;
    var vals = {}, bars = {}, pod = {};
    rows.forEach(function(r){ var k = r.getAttribute('data-k'), b = r.querySelector('.lbp-bar i'); r.setAttribute('data-flip-id', 'lb-' + k); vals[k] = num(r.querySelector('.pc-amt')); bars[k] = b ? b.style.getPropertyValue('--w') : ''; });
    board.querySelectorAll('.pgx-pc[data-k]').forEach(function(p){ pod[p.getAttribute('data-k')] = num(p.querySelector('b')); });
    var me = board.querySelector('.lbp-row.is-me');
    var h = board.querySelector('.lbp-every .pc-h'), cr = board.querySelector('.pgx-crown');
    return { leader: cr ? cr.parentNode.getAttribute('data-k') : null, rows: true, state: F.getState(rows), vals: vals, bars: bars, pod: pod, me: me && me.getAttribute('data-k'), head: h ? h.textContent : '' };
  }
  function lbEnter(board){
    var rows = rowsOf(board); if(!rows.length) return;
    G.from(rows, { opacity: 0, y: 8, duration: .25, ease: EASE, clearProps: 'opacity,transform' });
    rows.forEach(function(r, i){
      var b = r.querySelector('.lbp-bar i'), a = r.querySelector('.pc-amt');
      if(b) G.from(b, { scaleX: 0, transformOrigin: '0 50%', duration: .25, ease: EASE, clearProps: 'transform' });
      if(a){ var to = num(a); a.textContent = '0'; countTo(a, 0, to, .3 + i * .05); }
    });
    G.from(board.querySelectorAll('.lbp-every .lbp-mv'), { opacity: 0, x: -6, duration: .2, ease: 'power2.out', delay: .1, clearProps: 'opacity,transform' });
    var cr = board.querySelector('.pgx-crown');
    if(cr) G.from(cr, { y: -6, opacity: 0, duration: .25, ease: EASE, delay: .1, clearProps: 'opacity,transform' });
  }
  function lbUpdate(board, mo){
    var rows = rowsOf(board);
    rows.forEach(function(r){ r.setAttribute('data-flip-id', 'lb-' + r.getAttribute('data-k')); });
    F.from(mo.state, { targets: rows, duration: .6, ease: 'power3.inOut', stagger: .02, absolute: false,
      onEnter: function(els){ return G.fromTo(els, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: .35, ease: EASE }); } });
    rows.forEach(function(r){
      var k = r.getAttribute('data-k'), b = r.querySelector('.lbp-bar i'), a = r.querySelector('.pc-amt');
      if(!(k in mo.vals)) return;
      if(b && mo.bars[k]) G.fromTo(b, { width: mo.bars[k] }, { width: b.style.getPropertyValue('--w'), duration: .25, ease: EASE, clearProps: 'width' });
      if(a){ var to = num(a); a.textContent = mo.vals[k].toLocaleString(); countTo(a, mo.vals[k], to); }
    });
    board.querySelectorAll('.pgx-pc[data-k]').forEach(function(p){
      var k = p.getAttribute('data-k'), b = p.querySelector('b'), av = p.querySelector('.pgx-pa');
      if(k in mo.pod){ if(b){ var to = num(b); b.textContent = mo.pod[k].toLocaleString(); countTo(b, mo.pod[k], to); } }
      else if(av) G.fromTo([av, b], { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: .4, ease: 'back.out(2)', clearProps: 'all' });
    });
    // Points you just earned float up off your row.
    var me = board.querySelector('.lbp-row.is-me'), k = me && me.getAttribute('data-k');
    if(me && k === mo.me){
      var gain = num(me.querySelector('.pc-amt')) - mo.vals[k];
      if(gain > 0) setTimeout(function(){ floatUp(me.querySelector('.pc-amt'), '+' + gain); burstIfFirst(board, mo); }, 60);
    }
    G.from(board.querySelectorAll('.lbp-every .lbp-mv'), { opacity: 0, x: -6, duration: .2, ease: 'power2.out', delay: .1, clearProps: 'opacity,transform' });
    // A new leader: the crown drops onto them.
    var cr = board.querySelector('.pgx-crown');
    if(cr && mo.leader && cr.parentNode.getAttribute('data-k') !== mo.leader) G.fromTo(cr, { y: -6, opacity: 0 }, { y: 0, opacity: 1, duration: .25, delay: .1, ease: EASE, clearProps: 'opacity,transform' });
    var h = board.querySelector('.lbp-every .pc-h');
    if(h && h.textContent !== mo.head) G.fromTo(h, { scale: 1.06 }, { scale: 1, duration: .45, ease: 'back.out(3)', transformOrigin: '0 70%', clearProps: 'transform' });
  }
  function burstIfFirst(board, mo){
    var first = rowsOf(board)[0];
    if(first && first.classList.contains('is-me') && mo.head.indexOf('#1 ') < 0) burst(board.querySelector('.lbp-every .pc-h'), ['#0074BA', '#13DEB9', '#FFC83D', '#E5484D'], 18, 56);
  }
  function floatUp(el, text){
    if(!el) return;
    var r = el.getBoundingClientRect(), f = document.createElement('span');
    f.textContent = text; f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:fixed;left:' + (r.left + r.width / 2) + 'px;top:' + r.top + 'px;transform:translateX(-50%);font:800 16px/1 var(--m-font,system-ui);color:#0A8F7E;pointer-events:none;z-index:2100';
    document.body.appendChild(f);
    G.fromTo(f, { y: 0, opacity: 1, scale: .6 }, { y: -36, opacity: 0, scale: 1.3, duration: .9, ease: 'power2.out', onComplete: f.remove.bind(f) });
  }
  function lbAfter(board, mo, entering){
    if(reduced()) return;
    if(mo && mo.rows) lbUpdate(board, mo);
    else if(entering) lbEnter(board);
  }

  // ---------- Boards (js/boards.js calls boardBefore and boardAfter around each render) ----------
  // The tick and the landing card already animate in CSS (is-ticking, is-leaving, is-land). This adds the rest: the
  // cards that stay glide into the gap a done card leaves, or make room for a new one, instead of jumping.
  function boardItems(r){ return r.querySelectorAll('.bd-kitem, .bd-citem'); }
  function tagItems(list){ var ids = {}; list.forEach(function(x){ var c = x.querySelector('[data-bd-card]'); if(c){ var id = c.getAttribute('data-bd-card'); x.setAttribute('data-flip-id', 'bd-' + id); ids[id] = 1; } }); return ids; }
  function boardBefore(r){
    if(!F || reduced()) return null;
    var list = boardItems(r); if(!list.length) return null;
    var ids = tagItems(list);
    return { state: F.getState(list), ids: ids, view: r.querySelector('.bd-kanban') ? 'k' : 'c' };
  }
  function boardAfter(r, b){
    if(!b || reduced()) return;
    var list = boardItems(r); if(!list.length || (r.querySelector('.bd-kanban') ? 'k' : 'c') !== b.view) return;
    var ids = tagItems(list), same = 0;
    for(var k in ids) if(b.ids[k]) same++;
    if(!same) return;
    F.from(b.state, { targets: list, duration: .32, ease: EASE, absolute: false, prune: true });
  }

  // ---------- Chat list (js/layout.js calls chatBefore and chatAfter when the list changes) ----------
  function chatRows(list){ return list.querySelectorAll('.m-chat-row[data-ch]'); }
  function pillN(row){ var p = row.querySelector('.m-chat-pill'); return p ? (parseInt(p.textContent, 10) || 99) : 0; }
  // Rows only glide up or down (no scaling), and only when the list is on screen. Flip's scale tweens started from
  // rows measured while the list was hidden (0 tall), which left them squashed on top of each other and cost
  // seconds of layout work on phones on every repaint.
  function chatShown(list){ if(!list || list.offsetParent === null) return false; var r = list.getBoundingClientRect(); return r.height > 0 && r.width > 0; }
  function chatBefore(list){
    if(!G || reduced() || !chatShown(list)) return null;
    var rows = chatRows(list); if(!rows.length) return null;
    var tops = {}, pills = {};
    rows.forEach(function(r){ var id = r.getAttribute('data-ch'), b = r.getBoundingClientRect(); if(b.height > 0) tops[id] = b.top; pills[id] = pillN(r); });
    return { tops: tops, pills: pills };
  }
  function chatAfter(list, b){
    if(!b || reduced() || !chatShown(list)) return;
    var rows = chatRows(list); if(!rows.length) return;
    rows.forEach(function(r){
      var id = r.getAttribute('data-ch'), was = b.tops[id];
      if(was == null) return;
      var box = r.getBoundingClientRect(); if(!box.height) return;
      var dy = was - box.top;
      if(Math.abs(dy) > 1 && Math.abs(dy) < 2000) G.fromTo(r, { y: dy }, { y: 0, duration: .4, ease: 'power3.inOut', clearProps: 'transform' });
    });
    rows.forEach(function(r){
      var id = r.getAttribute('data-ch'), was = b.pills[id] || 0, now = pillN(r), p = r.querySelector('.m-chat-pill');
      if(p && now > was) G.fromTo(p, { scale: .5, opacity: 0 }, { scale: 1, opacity: 1, duration: .4, ease: 'back.out(3)', clearProps: 'transform,opacity' });
    });
  }

  // ---------- My Day steps (js/fieldops.js calls mydayStep after each Next or Back) ----------
  // The hero's step bar is redrawn each step, so its CSS fill never gets to transition. Start the bars where they
  // were, then let css/pgx-time.css carry them to where they are now; the step's own panel slides in.
  function mydayStep(was, now){
    if(reduced()) return;
    var dir = now > was ? 1 : -1, lis = document.querySelectorAll('#myd-hero .md-hsteps li');
    if(lis.length){
      var keep = [].map.call(lis, function(li){ return li.className; });
      lis.forEach(function(li, i){ var k = i + 1; li.className = k < was ? 'dn' : k === was ? 'cur' : ''; });
      void lis[0].offsetWidth;
      lis.forEach(function(li, i){ li.className = keep[i]; });
    }
    var big = document.querySelector('#myd-hero .md-hbig');
    if(big) G.fromTo(big, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .3, ease: EASE, clearProps: 'transform,opacity' });
    var root = document.getElementById('fo-myday-root');
    if(root && root.children.length) G.fromTo(root.children, { opacity: 0, x: 24 * dir }, { opacity: 1, x: 0, duration: .32, ease: EASE, stagger: .03, clearProps: 'transform,opacity' });
  }

  // ---------- Tech of the Month (js/tech-month.js) ----------
  // Named once a month, so the first time each person sees the new name it gets a short reveal: the medal turns in,
  // the name rises, a small burst. Seen months are remembered on this phone only.
  var TOM_KEY = 'hq-tom-seen';
  function tomSeen(){ try{ return localStorage.getItem(TOM_KEY) || ''; }catch(e){ return ''; } }
  function tomReveal(host){
    var m = host.getAttribute('data-month'), name = host.querySelector('.hq-tom-main strong'), medal = host.querySelector('.hq-tom-medal');
    if(!m || !name || !medal || tomSeen() === m) return;
    try{ localStorage.setItem(TOM_KEY, m); }catch(e){}
    if(reduced()) return;
    G.timeline()
      .fromTo(medal, { scale: .4, rotate: -40, opacity: 0 }, { scale: 1, rotate: 0, opacity: 1, duration: .6, ease: 'back.out(2.2)', clearProps: 'transform,opacity' })
      .fromTo(host.querySelectorAll('.hq-tom-main > *'), { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: .4, ease: EASE, stagger: .06, clearProps: 'transform,opacity' }, '-=.3')
      .add(function(){ burst(medal, ['#0074BA', '#13DEB9', '#FFC83D', '#E5484D'], 18, 48); }, .35);
  }
  var tomObs = window.IntersectionObserver ? new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting && e.intersectionRatio > .6) tomReveal(e.target); }); }, { threshold: [.6] }) : null;
  function watchTom(){ var t = document.getElementById('hq-tom'); if(t && tomObs && !t.__hqm){ t.__hqm = 1; tomObs.observe(t); } }

  // ---------- cheers ----------
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-hq-cheer]'); if(!b) return;
    setTimeout(function(){ if(b.classList.contains('is-pop')) burst(b, ['#E5484D', '#FF8A8E', '#FFC83D'], 8, 22); }, 0);
  });

  function boot(){ watchScreens(); watchBar(); watchTom(); booted = true; }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ setTimeout(boot, 0); }); else setTimeout(boot, 0);
  // The tab bar is built after sign-in; pick it up when it appears.
  var tries = 0, t = setInterval(function(){ watchBar(); watchScreens(); watchTom(); if(++tries > 40 || document.querySelector('.m3-nav.md-pillnav')) clearInterval(t); }, 500);

  window.hqMotion = { lbBefore: lbBefore, lbAfter: lbAfter, boardBefore: boardBefore, boardAfter: boardAfter, chatBefore: chatBefore, chatAfter: chatAfter, mydayStep: mydayStep, burst: burst, reduced: reduced };
})();

// Home plays its entrance once per visit to the app; after that, coming back to Home shows it settled.
(function(){
  function seen(){ setTimeout(function(){ document.documentElement.classList.add('hq-home-seen'); }, 2000); }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', seen); else seen();
})();
