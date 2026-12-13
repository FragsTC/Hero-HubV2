// A month calendar to pick a date (or a from-to range) by tapping, instead of typing into a date field.
// window.hqDatePick(box, { value: 'YYYY-MM-DD' | { from, to }, range: false, onPick(ymd | { from, to }),
//   disabled(ymd) -> true to grey a day out (it can't be picked), onStart(ymd) on a range's first tap })
// Renders into box; arrows step months; arrow keys move between days (Enter picks). Range: first tap is the start,
// second tap the end (a tap before the start restarts the range).
(function(){
  'use strict';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'], WDL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function pad(n){ return String(n).padStart(2, '0'); }
  function key(y, m, d){ return y + '-' + pad(m + 1) + '-' + pad(d); }
  function today(){ var t = new Date(); return key(t.getFullYear(), t.getMonth(), t.getDate()); }
  function ok(s){ return typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) ? s : ''; }
  function arrow(dir){ return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (dir < 0 ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6') + '"/></svg>'; }

  window.hqDatePick = function(box, o){
    o = o || {};
    var range = !!o.range, v = o.value || (range ? {} : '');
    var sel = range ? { from: ok(v.from), to: ok(v.to) } : { one: ok(v) };
    var start = (range ? sel.from : sel.one) || today();
    var y = +start.slice(0, 4), m = +start.slice(5, 7) - 1, focusKey = start;
    function inRange(k){ return range && sel.from && sel.to && k > sel.from && k < sel.to; }
    function draw(keepFocus){
      var first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(), t = today(), cells = '';
      if(focusKey.slice(0, 7) !== key(y, m, 1).slice(0, 7)) focusKey = key(y, m, Math.min(+focusKey.slice(8, 10) || 1, days));
      for(var i = 0; i < first; i++) cells += '<span class="hdp-x" aria-hidden="true"></span>';
      for(var d = 1; d <= days; d++){
        var k = key(y, m, d), on = range ? (k === sel.from || k === sel.to) : k === sel.one, off = !!(o.disabled && o.disabled(k));
        var cls = 'hdp-d' + (on ? ' on' : '') + (k === t ? ' is-today' : '') + (inRange(k) ? ' in' : '') + (range && k === sel.from && sel.to ? ' rs' : '') + (range && k === sel.to && sel.from ? ' re' : '') + (off ? ' is-off' : '');
        cells += '<button type="button" class="' + cls + '" data-hdp="' + k + '" tabindex="' + (k === focusKey ? 0 : -1) + '" aria-pressed="' + on + '"' + (off ? ' aria-disabled="true"' : '') + ' aria-label="' + WDL[new Date(y, m, d).getDay()] + ', ' + MONTHS[m] + ' ' + d + ', ' + y + (k === t ? ', today' : '') + (off ? ', not available' : '') + '">' + d + '</button>';
      }
      var hint = range ? (sel.from && !sel.to ? 'Now tap the last day' : 'Tap the first day') : '';
      box.innerHTML = '<div class="hdp" role="group" aria-label="Calendar"><div class="hdp-h"><button type="button" class="hdp-nav" data-hdp-step="-1" aria-label="Previous month">' + arrow(-1) + '</button>' +
        '<b aria-live="polite">' + MONTHS[m] + ' ' + y + '</b><button type="button" class="hdp-nav" data-hdp-step="1" aria-label="Next month">' + arrow(1) + '</button></div>' +
        '<div class="hdp-w" aria-hidden="true">' + WD.map(function(w){ return '<span>' + w + '</span>'; }).join('') + '</div><div class="hdp-g">' + cells + '</div>' +
        (hint ? '<p class="hdp-hint">' + hint + '</p>' : '') + '</div>';
      if(keepFocus){ var f = box.querySelector('[data-hdp="' + focusKey + '"]'); if(f) f.focus(); }
    }
    function step(n){ m += n; if(m < 0){ m = 11; y--; } if(m > 11){ m = 0; y++; } draw(false); }
    function pick(k){
      if(!range){ sel.one = k; draw(false); if(o.onPick) o.onPick(k); return; }
      if(!sel.from || sel.to || k < sel.from){ sel.from = k; sel.to = ''; draw(true); if(o.onStart) o.onStart(k); return; }
      sel.to = k; draw(true); if(o.onPick) o.onPick({ from: sel.from, to: sel.to });
    }
    box.addEventListener('click', function(e){
      var s = e.target.closest('[data-hdp-step]'); if(s){ step(+s.getAttribute('data-hdp-step')); return; }
      var d = e.target.closest('[data-hdp]'); if(d){ focusKey = d.getAttribute('data-hdp'); if(d.getAttribute('aria-disabled')){ draw(true); return; } pick(focusKey); }
    });
    box.addEventListener('keydown', function(e){
      var d = e.target.closest && e.target.closest('[data-hdp]'); if(!d) return;
      var mv = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]; if(!mv) return;
      e.preventDefault();
      var c = new Date(+focusKey.slice(0, 4), +focusKey.slice(5, 7) - 1, +focusKey.slice(8, 10) + mv);
      focusKey = key(c.getFullYear(), c.getMonth(), c.getDate()); y = c.getFullYear(); m = c.getMonth(); draw(true);
    });
    draw(false);
    return { set: function(val){ if(range){ sel.from = ok(val && val.from); sel.to = ok(val && val.to); } else sel.one = ok(val); draw(false); } };
  };
})();
