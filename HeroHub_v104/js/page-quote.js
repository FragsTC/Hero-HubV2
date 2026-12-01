// Hero HQ Residential Quote: service cards with − / + steppers, a live summary that lists what's on the quote,
// the total that counts up, and highlighted cards for services in use. The math stays in pCalc / sbPricingLines.
(function(){
  'use strict';
  var shown = 0, raf = 0;
  function money(n){ return '$' + Math.round(n).toLocaleString('en-US'); }
  function totalNow(){ var t = 0; document.querySelectorAll('#pricing-body .rq-qty').forEach(function(el){ t += Math.max(0, parseFloat(el.value) || 0) * (parseFloat(el.dataset.rate) || 0); }); return t; }
  function animateTotal(to){
    var el = document.getElementById('p-total'); if(!el) return;
    cancelAnimationFrame(raf);
    if(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches){ shown = to; el.textContent = money(to); return; }
    var from = shown, t0 = performance.now();
    (function step(t){ var k = Math.min(1, (t - t0) / 350), v = from + (to - from) * (1 - Math.pow(1 - k, 3)); el.textContent = money(v); shown = v; if(k < 1) raf = requestAnimationFrame(step); else { shown = to; el.textContent = money(to); } })(t0);
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  }
  window.rqRefresh = function(){
    var list = [], picked = document.getElementById('rq-picked');
    document.querySelectorAll('#pricing-body .rq-item').forEach(function(card){
      var inp = card.querySelector('.rq-qty'), q = Math.max(0, parseFloat(inp.value) || 0), amt = q * (parseFloat(inp.dataset.rate) || 0);
      card.classList.toggle('is-on', q > 0);
      if(q > 0) list.push('<li><span>' + card.querySelector('strong').textContent + ' <em>× ' + q.toLocaleString('en-US') + '</em></span><b>' + money(amt) + '</b></li>');
    });
    if(picked) picked.innerHTML = list.length ? list.join('') : '<li class="rq-picked-empty">Add services to build the quote.</li>';
    animateTotal(totalNow());
  };
  window.rqStep = function(id, d){
    var el = document.getElementById(id); if(!el) return;
    var v = Math.max(0, (parseFloat(el.value) || 0) + d); el.value = String(Math.round(v * 100) / 100);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    var card = el.closest('.rq-item'); if(card){ card.classList.remove('tap'); void card.offsetWidth; card.classList.add('tap'); }
  };
  // pCalc writes the total as text; let our count-up own the display instead.
  var calc = window.pCalc;
  window.pCalc = function(){ calc.apply(this, arguments); window.rqRefresh(); };
  document.addEventListener('input', function(e){ if(e.target && e.target.classList && e.target.classList.contains('rq-qty')) setTimeout(window.rqRefresh, 0); });
  document.addEventListener('focusin', function(e){ if(e.target && e.target.classList && e.target.classList.contains('rq-qty') && e.target.value === '0') e.target.select(); });
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.rqRefresh); else window.rqRefresh();
})();
