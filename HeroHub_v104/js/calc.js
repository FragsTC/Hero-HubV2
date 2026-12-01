// Pricing Calculator inside Hero HQ: the commercial window and drone calculator (its own app, same Supabase project
// and logins) opens in a Hero HQ page, and the dashboard's "Recent quotes" widget lists the latest saved quotes.
(function(){
  'use strict';
  var CALC_URL = 'https://drone-quote-calculator.vercel.app';
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 18) : ''; }
  var current = '/';

  function load(path){
    var f = $('hq-calc-frame'), wrap = $('hq-calc-wrap'); if(!f) return;
    current = path || '/';
    wrap.classList.add('is-loading');
    f.src = CALC_URL + current;
    document.querySelectorAll('#hq-calc-nav [data-path]').forEach(function(b){ var on = b.getAttribute('data-path') === current; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', String(on)); });
  }
  // Open the calculator page at a path ("/", "/quotes", "/quotes/<id>").
  window.hqCalcOpen = function(path){
    if(typeof window.goTo === 'function') window.goTo('calc');
    load(path || '/');
  };
  window.hqCalcNewTab = function(){ window.open(CALC_URL + current, '_blank', 'noopener'); };

  function wire(){
    var f = $('hq-calc-frame'), screen = $('calc'); if(!f || !screen || f.__wired) return;
    f.__wired = true;
    f.addEventListener('load', function(){ $('hq-calc-wrap').classList.remove('is-loading'); });
    // Load the calculator the first time its page opens, not with the rest of Hero HQ.
    new MutationObserver(function(){ if(screen.classList.contains('active') && !f.getAttribute('src')) load('/'); })
      .observe(screen, { attributes: true, attributeFilter: ['class'] });
  }

  // ---------- Recent quotes widget ----------
  function money(n){ return n == null || isNaN(n) ? '—' : '$' + Math.round(Number(n)).toLocaleString('en-US'); }
  function ago(iso){
    var d = new Date(iso), s = (Date.now() - d) / 1000;
    if(isNaN(s)) return '';
    if(s < 3600) return Math.max(1, Math.round(s / 60)) + ' min ago';
    if(s < 86400) return Math.round(s / 3600) + ' h ago';
    if(s < 86400 * 7) return Math.round(s / 86400) + ' d ago';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function who(email){ var n = String(email || '').split('@')[0]; return n ? n.charAt(0).toUpperCase() + n.slice(1) : 'Someone'; }
  async function loadQuotes(){
    var list = $('hq-quotes-list'); if(!list || !window.HubDB || !HubDB.client) return;
    try{
      var r = await HubDB.client.from('quotes').select('id,name,customer,city,st,price,annual,updated_by_email,created_by_email,updated_at').order('updated_at', { ascending: false }).limit(5);
      if(r.error) throw r.error;
      render(r.data || []);
    }catch(e){
      list.innerHTML = '<div class="hq-quotes-empty"><strong>Couldn’t load quotes</strong><span>Check your signal, then tap Refresh.</span></div>';
    }
  }
  function render(rows){
    var list = $('hq-quotes-list'); if(!list) return;
    if(!rows.length){ list.innerHTML = '<div class="hq-quotes-empty"><strong>No quotes yet</strong><span>Quotes saved in the calculator show up here.</span></div>'; return; }
    list.innerHTML = rows.map(function(q){
      var place = [q.city, q.st].filter(Boolean).join(', ');
      return '<button type="button" class="hq-quote-row" onclick="hqCalcOpen(\'/quotes/' + esc(q.id) + '\')">'
        + '<span class="hq-quote-ic">' + ic('building-skyscraper', 18) + '</span>'
        + '<span class="hq-quote-main"><strong>' + esc(q.name || q.customer || 'Untitled quote') + '</strong><span>' + esc([q.customer && q.name ? q.customer : '', place].filter(Boolean).join(' · ') || 'No address yet') + '</span></span>'
        + '<span class="hq-quote-side"><strong>' + money(q.price) + '</strong><span>' + esc(who(q.updated_by_email || q.created_by_email)) + ' · ' + esc(ago(q.updated_at)) + '</span></span>'
        + '</button>';
    }).join('');
  }
  window.hqQuotesRefresh = loadQuotes;
  window.hqQuotesRender = render;

  function init(){ wire(); }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(loadQuotes, 900); };
  if(window.authUser) setTimeout(loadQuotes, 900);
})();
