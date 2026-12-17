// Hero HQ Christmas theme (css/hq-xmas.css). Temporary: on through XMAS_END, the Holiday Rush card's last day
// (HOLIDAY_END in src/home/data/loaders.js), then it stops on its own. Delete this file and css/hq-xmas.css after that.
// Loaded in <head> without defer so the colours are right on the first paint. It:
//   1. sets html[data-season="christmas"] while the date is on or before XMAS_END (local time),
//   2. draws the frame: a pine garland band around the window with ONE string of lights laid on it. The garland, the
//      wire and the bulb caps are one SVG; the glass of the bulbs is split over four more SVGs that twinkle at their own
//      pace (opacity on whole layers, so the phone only fades layers and never repaints them). Redrawn on resize.
// Settings > Appearance has a Christmas switch (js/settings.js, via window.hqXmas.set). It is per device, kept in
// localStorage 'hq-xmas'. ?xmas=0 / ?xmas=1 do the same from the address bar; the browser tests use them.
(function () {
  'use strict';
  var XMAS_END = '2027-01-05';
  var KEY = 'hq-xmas';
  var root = document.documentElement;

  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function pref() {
    try {
      var q = new URLSearchParams(location.search).get('xmas');
      if (q === '0') localStorage.setItem(KEY, 'off');
      if (q === '1') localStorage.removeItem(KEY);
      return localStorage.getItem(KEY);
    } catch (e) { return null; }
  }
  // Automated browsers (the test suite) get the normal app unless the URL asks for ?xmas=1.
  var forced = /[?&]xmas=1(&|$)/.test(location.search);
  if ((navigator.webdriver && !forced) || ymd(new Date()) > XMAS_END || /(^|\/)tv(\.html)?$/.test(location.pathname)) {
    window.hqXmas = { end: XMAS_END, inSeason: false, on: function () { return false; }, set: function () {} };
    return;
  }
  if (pref() !== 'off') root.setAttribute('data-season', 'christmas');

  var NS = 'http://www.w3.org/2000/svg';
  var COLS = ['#E8263F', '#F7C948', '#2BB368', '#3D9BEB', '#FF8A1F'];
  var TW = [[1.6, 0], [1.9, -.7], [2.2, -1.3], [1.75, -.4]];   // twinkle [length, delay] per layer, like the card's bulbs
  function el(n, a) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); return e; }
  function rnd(i) { var x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); }
  function f1(n) { return n.toFixed(1); }

  // Foldable iPhone (body.hq-side-r/-l, js/m3.js): the side dock lives in the status-bar strip, so the garland wraps
  // only the page and leaves that strip outside it. Returns [left, right] strip widths.
  var probe = null;
  function strip() {
    var b = document.body;
    if (!b || !b.classList.contains('hq-side')) return [0, 0];
    if (!probe) { probe = document.createElement('div'); probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
      b.appendChild(probe); }
    var cs = getComputedStyle(probe);
    return [b.classList.contains('hq-side-l') ? parseFloat(cs.paddingLeft) || 0 : 0, b.classList.contains('hq-side-r') ? parseFloat(cs.paddingRight) || 0 : 0];
  }
  function key() { var s = strip(); return (root.clientWidth || innerWidth) + 'x' + innerHeight + ':' + s.join(','); }
  function draw() {
    [].slice.call(document.querySelectorAll('#xm-frame, .xm-bulbs')).forEach(function (n) { n.remove(); });
    if (root.getAttribute('data-season') !== 'christmas') return;
    var S = strip(), W = (root.clientWidth || innerWidth) - S[0] - S[1], H = innerHeight;
    var F = parseFloat(getComputedStyle(root).getPropertyValue('--xm-frame')) || 38, phone = F < 30;
    var R = phone ? 30 : 22, inset = phone ? 6 : 12, gap = phone ? 30 : 44, sag = phone ? 3 : 5, bl = phone ? .55 : .88;
    var dark = root.getAttribute('data-theme') === 'dark';
    var box = { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'aria-hidden': 'true', focusable: 'false' };

    var svg = el('svg', box); svg.id = 'xm-frame';
    var defs = el('defs', {}); svg.appendChild(defs);
    // The band: the whole window minus a rounded inner window.
    var ix = F, iy = F, iw = W - 2 * F, ih = H - 2 * F;
    var inner = 'M' + (ix + R) + ' ' + iy + 'H' + (ix + iw - R) + 'A' + R + ' ' + R + ' 0 0 1 ' + (ix + iw) + ' ' + (iy + R) + 'V' + (iy + ih - R) +
      'A' + R + ' ' + R + ' 0 0 1 ' + (ix + iw - R) + ' ' + (iy + ih) + 'H' + (ix + R) + 'A' + R + ' ' + R + ' 0 0 1 ' + ix + ' ' + (iy + ih - R) +
      'V' + (iy + R) + 'A' + R + ' ' + R + ' 0 0 1 ' + (ix + R) + ' ' + iy + 'Z';
    var band = 'M0 0H' + W + 'V' + H + 'H0Z' + inner;
    svg.appendChild(el('path', { d: band, 'fill-rule': 'evenodd', fill: dark ? '#071209' : '#0F3B27' }));
    svg.appendChild(el('path', { d: inner, fill: 'none', stroke: '#C9962A', 'stroke-width': 1.5, 'stroke-opacity': .9 }));

    // The wire's line: a rounded rectangle `inset` in from the edge, walked by distance so the bulbs are evenly
    // spaced and turn the corners with the rest of the string. at(t) gives the point and the inward direction.
    var a = inset, b = inset, w = W - 2 * inset, h = H - 2 * inset, r = Math.max(R + F - inset - 4, 8);
    var segs = [['L', a + r, b, a + w - r, b], ['A', a + w - r, b + r, -Math.PI / 2, 0], ['L', a + w, b + r, a + w, b + h - r], ['A', a + w - r, b + h - r, 0, Math.PI / 2],
      ['L', a + w - r, b + h, a + r, b + h], ['A', a + r, b + h - r, Math.PI / 2, Math.PI], ['L', a, b + h - r, a, b + r], ['A', a + r, b + r, Math.PI, 1.5 * Math.PI]];
    var lens = segs.map(function (s) { return s[0] === 'L' ? Math.hypot(s[3] - s[1], s[4] - s[2]) : r * Math.PI / 2; });
    var P = lens.reduce(function (x, y) { return x + y; }, 0);
    function at(t) {
      t = ((t % P) + P) % P;
      for (var i = 0; i < segs.length - 1 && t > lens[i]; i++) t -= lens[i];
      var s = segs[i], k = t / lens[i];
      if (s[0] === 'L') { var dx = (s[3] - s[1]) / lens[i], dy = (s[4] - s[2]) / lens[i]; return [s[1] + (s[3] - s[1]) * k, s[2] + (s[4] - s[2]) * k, -dy, dx]; }
      var ang = s[3] + (s[4] - s[3]) * k; return [s[1] + r * Math.cos(ang), s[2] + r * Math.sin(ang), -Math.cos(ang), -Math.sin(ang)];
    }

    // Garland: short needles in five greens along the band, clipped to it.
    var cp = el('clipPath', { id: 'xm-band' }); cp.appendChild(el('path', { d: band, 'clip-rule': 'evenodd' })); defs.appendChild(cp);
    var gar = el('g', { 'clip-path': 'url(#xm-band)', 'stroke-linecap': 'round', 'stroke-width': phone ? 1.6 : 2.2 }); svg.appendChild(gar);
    var greens = dark ? ['#1F5A3A', '#2C7A4E', '#174A2F', '#3A8F5F', '#0F3B27'] : ['#1B5E3A', '#2E7D4F', '#134A2D', '#3F9663', '#0E4A2A'];
    var off = F / 2 - inset, paths = greens.map(function () { return ''; });
    for (var i = 0, n = Math.round(P / 2); i < n; i++) {
      var p = at(i * 2), ang0 = Math.atan2(p[3], p[2]);
      for (var k = 0; k < 3; k++) {
        var j = i * 3 + k, an = ang0 + (rnd(j) - .5) * 2.8 + (rnd(j + 7) > .5 ? .8 : -.8), len = (phone ? 7 : 12) + rnd(j + 3) * (phone ? 4 : 8);
        var sp = (rnd(j + 11) - .5) * (phone ? 9 : 18), cx = p[0] + p[2] * (off + sp), cy = p[1] + p[3] * (off + sp);
        paths[j % 5] += 'M' + f1(cx) + ' ' + f1(cy) + 'l' + f1(Math.cos(an) * len) + ' ' + f1(Math.sin(an) * len);
      }
    }
    paths.forEach(function (d, c) { gar.appendChild(el('path', { d: d, stroke: greens[c], fill: 'none' })); });

    // The wire, sagging a little between bulbs.
    var count = Math.max(8, Math.round(P / gap)), step = P / count, wd = '';
    for (var m = 0; m <= count * 8; m++) {
      var q = at(m * step / 8), dip = sag * Math.sin(Math.PI * ((m % 8) / 8));
      wd += (m ? 'L' : 'M') + f1(q[0] + q[2] * dip) + ' ' + f1(q[1] + q[3] * dip);
    }
    svg.appendChild(el('path', { d: wd + 'Z', fill: 'none', stroke: dark ? '#2C5A40' : '#245A3B', 'stroke-width': phone ? 1.4 : 2, 'stroke-linejoin': 'round' }));
    svg.appendChild(el('path', { d: wd + 'Z', fill: 'none', stroke: '#3C6B4F', 'stroke-width': .6, 'stroke-opacity': .7 }));

    // Bulbs: the cap stays on the frame layer; the glass and its glow go on one of four twinkle layers.
    var caps = el('g', { fill: '#2E4F3C' }); svg.appendChild(caps);
    var layers = TW.map(function (tw, li) {
      var s = el('svg', box); s.setAttribute('class', 'xm-bulbs');
      s.style.setProperty('--xm-d', tw[0] + 's'); s.style.setProperty('--xm-delay', tw[1] + 's');
      var d = el('defs', {}); s.appendChild(d);
      COLS.forEach(function (c, ci) {
        var g = el('radialGradient', { id: 'xg' + li + '-' + ci });
        g.appendChild(el('stop', { offset: '0', 'stop-color': c, 'stop-opacity': dark ? .7 : .55 }));
        g.appendChild(el('stop', { offset: '1', 'stop-color': c, 'stop-opacity': 0 }));
        d.appendChild(g);
      });
      return s;
    });
    for (var bI = 0; bI < count; bI++) {
      var t = at(bI * step + step / 2), ci = bI % COLS.length, li = (bI * 3 + (bI >> 2)) % 4;
      var bx = t[0] + t[2] * sag, by = t[1] + t[3] * sag, rot = Math.atan2(t[3], t[2]) * 180 / Math.PI - 90 + ((bI % 3) - 1) * 7;
      var tf = 'translate(' + f1(bx) + ' ' + f1(by) + ') rotate(' + f1(rot) + ') scale(' + bl + ')';
      caps.appendChild(el('rect', { x: -3.2, y: -1, width: 6.4, height: 6, rx: 1.3, transform: tf }));
      var g = el('g', { transform: tf });
      g.appendChild(el('circle', { cx: 0, cy: 13, r: 15, fill: 'url(#xg' + li + '-' + ci + ')' }));
      g.appendChild(el('path', { d: 'M0 4C5.5 4 6.5 10 6 14C5.4 19 2.6 22 0 22C-2.6 22-5.4 19-6 14C-6.5 10-5.5 4 0 4Z', fill: COLS[ci] }));
      g.appendChild(el('ellipse', { cx: -2.2, cy: 10, rx: 1.4, ry: 3.2, fill: '#fff', 'fill-opacity': .55 }));
      layers[li].appendChild(g);
    }
    [svg].concat(layers).forEach(function (n) { n.style.left = S[0] + 'px'; n.style.width = W + 'px'; document.body.appendChild(n); });
  }

  var raf = 0, last = '';
  function soon() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function () {
      var k = key();
      if (k === last && document.getElementById('xm-frame')) return;
      last = k; draw();
    });
  }
  function start() {
    draw(); last = key();
    addEventListener('resize', soon);
    // Light and dark draw the band in different greens.
    new MutationObserver(function () { last = ''; soon(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    // The Duo folding or unfolding moves the status-bar strip (js/m3.js toggles body.hq-side*).
    new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  // The Settings switch: on or off on this device, right away.
  function set(on) {
    try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch (e) {}
    if (on) root.setAttribute('data-season', 'christmas'); else root.removeAttribute('data-season');
    last = ''; if (document.body) draw();
    try { document.dispatchEvent(new CustomEvent('hq-xmas-change', { detail: { on: !!on } })); } catch (e) {}
  }
  window.hqXmas = { end: XMAS_END, inSeason: true, on: function () { return root.getAttribute('data-season') === 'christmas'; }, set: set,
    redraw: function () { last = ''; soon(); } };
})();
