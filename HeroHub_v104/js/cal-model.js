/* Company Calendar model: dates, times, overlap layout and colors.
   Pure functions, no DOM. Used by company-calendar.js and timeoff.js. */
(function (root) {
  'use strict';
  var PAL = {
    blue:  ['Hero blue', '#0074BA', '#0a84d0'],
    sky:   ['Sky',       '#1E7FBF', '#2A9FE0'],
    navy:  ['Navy',      '#10202E', '#5A6F8A'],
    teal:  ['Teal',      '#0B7A65', '#14907a'],
    green: ['Green',     '#2F7D3E', '#3f9a50'],
    gold:  ['Gold',      '#A86E00', '#c08a1a'],
    coral: ['Coral',     '#C8384F', '#e0566b'],
    slate: ['Slate',     '#5F6B76', '#6f7d8a']
  };
  var TYPE_COLOR = { event: 'blue', meeting: 'navy', training: 'teal', other: 'slate', outlook: 'sky' };

  function colorKey(ev) {
    ev = ev || {};
    if (ev.color && PAL[ev.color]) return ev.color;
    return TYPE_COLOR[ev.type] || 'blue';
  }
  function colorOf(ev, dark) { return PAL[colorKey(ev)][dark ? 2 : 1]; }

  function toMin(s) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var h = +m[1], mm = +m[2];
    if (h > 23 || mm > 59) return null;
    return h * 60 + mm;
  }
  function evTimes(ev) {
    ev = ev || {};
    var s = toMin(ev.start);
    if (ev.allDay === true || s == null) return { allDay: true, s: 0, e: 0 };
    var e = toMin(ev.end);
    if (e == null) e = s + 60; else if (e <= s) e = s + 30;
    return { allDay: false, s: s, e: e };
  }
  function range(a, b) {
    var p = function (m) { return m >= 720 ? 'PM' : 'AM'; };
    var t = function (m) { var h = Math.floor(m / 60) % 12 || 12, mm = m % 60; return h + (mm ? ':' + String(mm).padStart(2, '0') : ''); };
    return p(a) === p(b) ? t(a) + ' – ' + t(b) + ' ' + p(b) : t(a) + ' ' + p(a) + ' – ' + t(b) + ' ' + p(b);
  }

  function parse(k) { var a = String(k).split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); }
  function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function addDays(k, n) { var d = parse(k); d.setDate(d.getDate() + n); return key(d); }
  function monday(k) { var w = parse(k).getDay(); return addDays(k, w === 0 ? -6 : 1 - w); }
  function weekDays(mon) { return [0, 1, 2, 3, 4].map(function (i) { return addDays(mon, i); }); }
  function weekLabel(mon) {
    var a = parse(mon), b = parse(addDays(mon, 4));
    if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear())
      return a.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    var f = function (d) { return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }); };
    return f(a) + ' – ' + f(b);
  }

  /* Overlap groups get columns. cascade: later columns step right 18px
     instead of splitting the width (for narrow day columns). */
  function layoutDay(items, opts) {
    opts = opts || {};
    var h0 = opts.h0 != null ? opts.h0 : 420, h1 = opts.h1 != null ? opts.h1 : 1080;
    var px = (opts.hourPx || 72) / 60, minH = 18, maxTop = (h1 - h0) * px;
    var list = (items || []).map(function (it) { return { id: it.id, s: it.s, e: it.e }; })
      .sort(function (a, b) { return a.s - b.s || b.e - a.e; });
    var out = [], grp = [], end = -1;
    function flush() {
      var cols = [];
      grp.forEach(function (e) {
        var c = cols.findIndex(function (x) { return x <= e.s; });
        if (c < 0) { c = cols.length; cols.push(0); }
        cols[c] = e.e; e.col = c;
      });
      grp.forEach(function (e) { e.cols = cols.length; out.push(e); });
      grp = [];
    }
    list.forEach(function (e) { if (e.s >= end && grp.length) flush(); grp.push(e); end = Math.max(end, e.e); });
    if (grp.length) flush();
    return out.map(function (e) {
      var s = Math.max(h0, Math.min(e.s, h1)), en = Math.max(h0, Math.min(e.e, h1));
      var top = (s - h0) * px, height = Math.max(minH, (en - s) * px);
      if (top + height > maxTop) top = Math.max(0, maxTop - height);
      var left, width;
      if (opts.cascade) { left = e.col ? (2 + e.col * 18) + 'px' : '0px'; width = e.col ? 'calc(100% - ' + (2 + e.col * 18) + 'px)' : '100%'; }
      else { width = 'calc(' + (100 / e.cols) + '% - 4px)'; left = 'calc(' + (100 / e.cols * e.col) + '% + 2px)'; }
      return { id: e.id, s: e.s, e: e.e, top: top, height: height, col: e.col, cols: e.cols, left: left, width: width,
        clampedStart: e.s < h0, clampedEnd: e.e > h1 };
    });
  }

  function initials(name) {
    var p = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!p.length) return '?';
    return ((p[0][0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }

  var api = { PAL: PAL, TYPE_COLOR: TYPE_COLOR, colorKey: colorKey, colorOf: colorOf, toMin: toMin, evTimes: evTimes,
    range: range, parse: parse, key: key, addDays: addDays, monday: monday, weekDays: weekDays, weekLabel: weekLabel,
    layoutDay: layoutDay, initials: initials };
  root.hqCalModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
