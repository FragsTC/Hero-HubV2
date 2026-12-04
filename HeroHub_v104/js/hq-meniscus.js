// Liquid phone tab bar for Hero HQ, ported from "Meniscus" by Code and Chill (free piece,
// https://codeandchill.store/components/meniscus) to plain JS, Hero HQ blue and the app's light/dark tokens.
// The bar's top edge is one SVG path; the selected tab is a bead the surface dips beneath. A critically damped
// spring moves it (no overshoot), the dip leans with speed, and the bead can be dragged along the bar.
//
// var bar = hqMeniscus(el, { items: [{ id, label, icon (svg markup) }], index, onSelect(i, item) });
// bar.set(i, animate)  bar.badge(i, text)  bar.measure()  bar.destroy()
(function(){
  var clamp = function(v, a, b){ return v < a ? a : v > b ? b : v; };
  var smooth = function(t){ return t * t * (3 - 2 * t); };
  // Half-width of a socket: a shoulder of radius s tangent to the top edge, a bowl of radius rb centred at (., by).
  var reach = function(s, rb, by){ return Math.sqrt(Math.max(Math.pow(s + rb, 2) - Math.pow(s - by, 2), 1)); };
  var n = function(v){ return v.toFixed(2); };
  var reduced = function(){ try{ return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){ return false; } };
  var uid = 0;

  // One closed path: a rounded plate whose top edge has a socket of three tangent arcs (shoulder, bowl, shoulder).
  function socketPath(g, bx, rb, sL, sR){
    var W = g.W, H = g.H, R = g.R, by = 0;
    function wing(s, side){ var L = s + rb, sx = bx + side * reach(s, rb, by); return { sx: sx, tx: sx + ((bx - sx) / L) * s, ty: s + ((by - s) / L) * s }; }
    var A = wing(sL, -1), B = wing(sR, 1);
    var sweep = ((Math.atan2(A.ty - by, A.tx - bx) - Math.atan2(B.ty - by, B.tx - bx)) * 180) / Math.PI;
    while(sweep < 0) sweep += 360;
    return 'M0 ' + n(R) + 'A' + n(R) + ' ' + n(R) + ' 0 0 1 ' + n(R) + ' 0' +
      'L' + n(clamp(A.sx, R, W - R)) + ' 0' +
      'A' + n(sL) + ' ' + n(sL) + ' 0 0 1 ' + n(A.tx) + ' ' + n(A.ty) +
      'A' + n(rb) + ' ' + n(rb) + ' 0 ' + (sweep > 180 ? 1 : 0) + ' 0 ' + n(B.tx) + ' ' + n(B.ty) +
      'A' + n(sR) + ' ' + n(sR) + ' 0 0 1 ' + n(clamp(B.sx, R, W - R)) + ' 0' +
      'L' + n(W - R) + ' 0A' + n(R) + ' ' + n(R) + ' 0 0 1 ' + n(W) + ' ' + n(R) +
      'L' + n(W) + ' ' + n(H - R) + 'A' + n(R) + ' ' + n(R) + ' 0 0 1 ' + n(W - R) + ' ' + n(H) +
      'L' + n(R) + ' ' + n(H) + 'A' + n(R) + ' ' + n(R) + ' 0 0 1 0 ' + n(H - R) + 'Z';
  }
  var esc = function(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  window.hqMeniscus = function(dock, o){
    o = o || {};
    var items = o.items || [], stiffness = o.stiffness || 140, liquid = o.liquid == null ? 1 : o.liquid;
    var id = 'mn' + (++uid), current = clamp(o.index || 0, 0, items.length - 1);
    dock.classList.add('mn-dock');
    dock.innerHTML =
      '<span class="mn-ground" aria-hidden="true"></span>' +
      '<svg class="mn-plate" aria-hidden="true" focusable="false" preserveAspectRatio="none"><defs>' +
        '<linearGradient id="' + id + 'p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="mn-p-hi"/><stop offset="1" class="mn-p-lo"/></linearGradient>' +
        '<linearGradient id="' + id + 'r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="mn-r-hi"/><stop offset="1" class="mn-r-lo"/></linearGradient>' +
      '</defs><path fill="url(#' + id + 'p)" stroke="url(#' + id + 'r)" stroke-width="1"/></svg>' +
      '<span class="mn-bead" aria-hidden="true"></span>' +
      '<div class="mn-tabs">' + items.map(function(it, i){
        return '<button type="button" class="mn-tab" data-mn="' + i + '"' + (it.id ? ' data-m3-go="' + esc(it.id) + '"' : '') + '>' +
          '<span class="mn-ic" aria-hidden="true">' + it.icon + '<b class="mn-badge" hidden></b></span>' +
          '<span class="mn-label">' + esc(it.label) + '</span></button>';
      }).join('') + '</div>';
    var svg = dock.querySelector('.mn-plate'), path = svg.querySelector('path'), bead = dock.querySelector('.mn-bead');
    var tabs = [].slice.call(dock.querySelectorAll('.mn-tab'));
    var g = { W: 0, H: 0, R: 17, D: 44, RB: 28, S: 10, slots: [], span: 60 };
    var s = { x: 0, v: 0, target: 0, dragging: false, raf: 0, last: 0 };
    var drag = { pid: -1, startX: 0, suppress: false };

    function paint(){
      if(!g.slots.length) return;
      var q = clamp(s.v / 1100, -1, 1) * (s.dragging ? 0.5 : 1) * liquid, mag = Math.abs(q);
      var sL = clamp(g.S * (1 + 0.06 * mag + 0.4 * q), g.S * 0.55, g.S * 2.1);
      var sR = clamp(g.S * (1 + 0.06 * mag - 0.4 * q), g.S * 0.55, g.S * 2.1);
      path.setAttribute('d', socketPath(g, s.x, g.RB, sL, sR));
      var sx = 1 + 0.06 * Math.min(mag, 1);
      bead.style.transform = 'translate3d(' + s.x.toFixed(2) + 'px,0,0) scale(' + sx.toFixed(3) + ',' + (1 / sx).toFixed(3) + ')';
      g.slots.forEach(function(slot, i){
        tabs[i].style.setProperty('--mn-t', smooth(clamp(1 - Math.abs(s.x - slot) / (g.span * 0.55), 0, 1)).toFixed(3));
      });
    }
    function loop(now){
      s.raf = 0;
      var dt = Math.min((now - s.last) / 1000, 1 / 30); s.last = now;
      var K = s.dragging ? 900 : stiffness, C = 2 * Math.sqrt(K), step = dt; // critically damped: no overshoot
      while(step > 0){ var h = Math.min(step, 1 / 240); s.v += (-K * (s.x - s.target) - C * s.v) * h; s.x += s.v * h; step -= h; }
      if(Math.abs(s.x - s.target) > 0.05 || Math.abs(s.v) > 0.6 || s.dragging){ paint(); s.raf = requestAnimationFrame(loop); }
      else { s.x = s.target; s.v = 0; paint(); }
    }
    function run(){ if(s.raf) return; s.last = performance.now(); s.raf = requestAnimationFrame(loop); }
    function jumpTo(to, animate){
      s.target = to;
      if(!animate || (reduced() && !s.dragging)){ if(s.raf) cancelAnimationFrame(s.raf); s.raf = 0; s.x = to; s.v = 0; paint(); return; }
      run();
    }
    function measure(){
      var r = dock.getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height);
      if(W < 40 || H < 30) return false;
      g.slots = tabs.map(function(t){ var b = t.getBoundingClientRect(); return b.left - r.left + b.width / 2; });
      g.span = g.slots.length > 1 ? g.slots[1] - g.slots[0] : W;
      g.W = W; g.H = H; g.R = clamp(H * 0.26, 13, 22);
      var D = Math.min(H * 0.64, g.span * 0.8), room = g.slots[0] - 6;
      for(var i = 0; i < 3; i++){ var hw = reach(D * 0.22, D / 2 + 6, 0); if(hw <= room) break; D *= room / hw; }
      g.D = Math.max(Math.round(D), 30); g.S = g.D * 0.22; g.RB = g.D / 2 + 6;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      var ic = tabs[0] && tabs[0].querySelector('.mn-ic'), iy = ic ? ic.offsetTop : H / 2; // .mn-ic is centred on its top/left by translate(-50%,-50%)
      dock.style.setProperty('--mn-bead', g.D + 'px');
      dock.style.setProperty('--mn-rise', iy.toFixed(1) + 'px');
      dock.style.setProperty('--mn-r', g.R.toFixed(1) + 'px');
      return true;
    }
    function layout(){
      if(!measure()) return;
      if(s.raf) cancelAnimationFrame(s.raf); s.raf = 0;
      s.x = s.target = g.slots[current]; s.v = 0; paint();
      dock.classList.add('is-ready');
    }
    function mark(){ tabs.forEach(function(t, i){ if(i === current) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); }); }
    function set(i, animate){
      if(s.dragging) return;   // the finger wins; release picks the tab
      if(i == null || i < 0){ dock.classList.add('is-none'); tabs.forEach(function(t){ t.removeAttribute('aria-current'); }); return; }
      dock.classList.remove('is-none');
      i = clamp(i, 0, items.length - 1);
      var moved = i !== current; current = i; mark();
      if(g.slots[i] !== undefined && (moved || Math.abs(s.x - g.slots[i]) > 0.5)) jumpTo(g.slots[i], animate !== false);
    }
    function pick(i){
      if(o.onSelect && o.onSelect(i, items[i]) === false){ jumpTo(g.slots[current], true); return; }
      set(i, true);
    }

    function onClick(e){
      var b = e.target.closest('.mn-tab'); if(!b || drag.suppress) return;
      pick(+b.getAttribute('data-mn'));
    }
    function onKey(e){
      var b = e.target.closest('.mn-tab'); if(!b) return;
      var i = +b.getAttribute('data-mn'), next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if(next == null) return;
      e.preventDefault(); tabs[(next + tabs.length) % tabs.length].focus();
    }
    // Drag the bead: the surface follows the finger and snaps to the nearest tab on release.
    function onDown(e){
      if(e.button !== 0 && e.pointerType === 'mouse') return;
      drag.pid = e.pointerId; drag.startX = e.clientX; drag.suppress = false;
    }
    function onMove(e){
      if(e.pointerId !== drag.pid) return;
      if(!s.dragging && Math.abs(e.clientX - drag.startX) < 8) return;
      if(!s.dragging){ s.dragging = true; drag.suppress = true; dock.classList.add('is-drag'); dock.classList.remove('is-none'); try{ dock.setPointerCapture(drag.pid); }catch(err){} }
      e.preventDefault();
      s.target = clamp(e.clientX - dock.getBoundingClientRect().left, g.slots[0], g.slots[g.slots.length - 1]);
      run();
    }
    function release(e){
      if(e.pointerId !== drag.pid) return;
      drag.pid = -1;
      if(!s.dragging) return;
      s.dragging = false; dock.classList.remove('is-drag');
      var near = 0, nd = Infinity;
      g.slots.forEach(function(slot, i){ var d = Math.abs(s.target - slot); if(d < nd){ nd = d; near = i; } });
      pick(near);
      setTimeout(function(){ drag.suppress = false; }, 0);
    }
    var on = { click: onClick, keydown: onKey, pointerdown: onDown, pointermove: onMove, pointerup: release, pointercancel: release };
    Object.keys(on).forEach(function(k){ dock.addEventListener(k, on[k]); });

    var ro = window.ResizeObserver ? new ResizeObserver(layout) : null;
    if(ro) ro.observe(dock); else window.addEventListener('resize', layout);
    mark(); layout();
    if(o.index != null && o.index < 0) set(-1);
    if(document.fonts && document.fonts.ready) document.fonts.ready.then(layout);

    return {
      set: set,
      index: function(){ return current; },
      measure: layout,
      badge: function(i, text){
        var b = tabs[i] && tabs[i].querySelector('.mn-badge'); if(!b) return;
        b.hidden = !text; b.textContent = text || '';
        var l = items[i].label;
        if(text) tabs[i].setAttribute('aria-label', l + ', ' + text + ' new'); else tabs[i].removeAttribute('aria-label');
      },
      destroy: function(){
        if(ro) ro.disconnect(); else window.removeEventListener('resize', layout);
        if(s.raf) cancelAnimationFrame(s.raf);
        Object.keys(on).forEach(function(k){ dock.removeEventListener(k, on[k]); });
        dock.classList.remove('mn-dock', 'is-ready', 'is-none', 'is-drag');
        ['--mn-bead', '--mn-rise', '--mn-r'].forEach(function(v){ dock.style.removeProperty(v); });
        dock.innerHTML = '';
      }
    };
  };
})();
