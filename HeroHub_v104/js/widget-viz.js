// Dashboard widgets, each showing its own data (after dashboard widget kits like Panora): every widget gets the same
// header (a solid colour chip with its icon, a title and a short live subtitle) and one visual made for its job:
//   Shout outs        this month's count + a column per week for the last 8 weeks + the latest people recognised
//   Upsells to approve  money waiting + this month's approved vs waiting as a progress bar
//   Recent quotes     total of the latest quotes + a bar per quote
//   Weather           the next 12 hours as a temperature line (hover for each hour) with the chance of rain under it
//   My Tools          tools with you, out with the team, on trucks and in the shop as one segmented bar
//   Maintenance       tools coming due as bars counting down to their service date
// The widgets' own content (lists, buttons, calendars) stays as it was; this adds the header and the visual and
// keeps them current (data reloads every 2 minutes and whenever a widget redraws). Styles: css/widget-viz.css.
// Chart colours were checked for colour-blind separation and contrast (dataviz validator), light and dark:
// light #0074BA #0F9E86 #D98A00 #E0457B · dark #3E95DB #2DB596 #C98A2B #E8648F. Every multi-part visual has a legend.
(function(){
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  function $(s, r){ return (r || document).querySelector(s); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function me(){ return window.authUser || {}; }
  function isMgr(){ var r = String(me().role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function norm(s){ return String(s || '').trim().toLowerCase(); }
  function money(n){ n = Number(n) || 0; return '$' + (n >= 10000 ? (Math.round(n / 100) / 10) + 'K' : Math.round(n).toLocaleString('en-US')); }
  function num(n){ return Number(n || 0).toLocaleString('en-US'); }
  function first(n){ return String(n || '').trim().split(/\s+/)[0] || ''; }
  function initials(n){ var p = String(n || '').trim().split(/\s+/); return ((p[0] || '').charAt(0) + (p[1] || '').charAt(0)).toUpperCase() || '?'; }
  function pct(a, b){ return b > 0 ? Math.round(a / b * 100) : 0; }

  // ---------- the header: chip + title + live subtitle ----------
  // [widget, title selector, icon, chip colour class]
  var HEADS = [
    ['shoutouts', '#hq-shout-h', 'star', 'c-amber'],
    ['upsellq', '#hq-upq-title', 'dollar', 'c-teal'],
    ['calendar', '#hq-cal-title', 'calendar-event', 'c-blue'],
    ['manager', '#hh-mo-title', 'clipboard-check', 'c-blue'],
    ['quotes', '#hq-quotes-title', 'calculator', 'c-blue'],
    ['weather', '#hh-wx-title', 'weather', 'c-glass'],
    ['mytools', '.hh-v23-panel-head strong', 'tool', 'c-amber'],
    ['herofeed', '.hh-v23-panel-head strong', 'speakerphone', 'c-pink'],
    ['certs', '.hh-v23-panel-head strong', 'medal', 'c-amber'],
    ['action', '.ed-section-title', 'alert-triangle', 'c-pink'],
    ['maint', '.ed-section-title', 'settings', 'c-amber']
  ];
  function head(w, sel, icon, cls){
    var t = $(sel, w); if(!t) return null;
    var wrap = t.closest('.hq-shout-head > div, .hq-upq-head > div, .hq-cal-titles, .hh-mo-head > div, .hq-quotes-head > div, .ow-head > div, .hh-v23-panel-head > div') || t;
    var row = wrap.parentElement; if(!row) return null;
    // A title sitting straight in the card (Action required, Maintenance): give it a header row of its own.
    if(wrap === t && !/head/.test(row.className || '')){
      var hr = t.previousElementSibling && t.previousElementSibling.classList.contains('wv-hrow') ? t.previousElementSibling : null;
      if(!hr){ hr = document.createElement('div'); hr.className = 'wv-hrow'; row.insertBefore(hr, t); hr.appendChild(t); }
      row = hr;
    }
    if(!row.querySelector(':scope > .wv-chip')){
      var chip = document.createElement('span'); chip.className = 'wv-chip ' + cls; chip.setAttribute('aria-hidden', 'true'); chip.innerHTML = ic(icon, 20);
      row.insertBefore(chip, wrap); row.classList.add('wv-head'); wrap.classList.add('wv-titles'); t.classList.add('wv-title');
    }
    return wrap;
  }
  // A short live line under the title (the widget's own longer description is hidden).
  function sub(wrap, text){
    if(!wrap) return;
    var s = wrap.querySelector(':scope > .wv-sub');
    if(!s){ s = document.createElement('span'); s.className = 'wv-sub'; var t = wrap.querySelector('.wv-title'); if(t && t.parentElement === wrap) t.insertAdjacentElement('afterend', s); else wrap.appendChild(s); }
    if(s.textContent !== text) s.textContent = text;
    wrap.classList.add('has-wv-sub');
  }
  // The visual sits right after the widget's header.
  function slot(w, key, afterSel){
    var card = Array.prototype.filter.call(w.children, function(c){ return !c.classList.contains('hq-w-ctl'); })[0]; if(!card) return null;
    var el = card.querySelector(':scope > .wv-' + key);
    if(!el){ el = document.createElement('div'); el.className = 'wv wv-' + key; var after = afterSel ? card.querySelector(afterSel) : null; if(after) after.insertAdjacentElement('afterend', el); else card.appendChild(el); }
    return el;
  }
  function put(el, html){ if(el && el.__h !== html){ el.innerHTML = html; el.__h = html; } }

  // ---------- chart pieces ----------
  // Big number with a unit and an optional note
  function figure(value, unit, note){ return '<div class="wv-fig"><b>' + value + '</b>' + (unit ? '<span>' + unit + '</span>' : '') + (note ? '<em>' + note + '</em>' : '') + '</div>'; }
  // One whole split into parts, with a legend row per part: [{label, n, cls}]
  function segBar(parts, label){
    var total = parts.reduce(function(t, p){ return t + p.n; }, 0);
    var bar = total ? parts.filter(function(p){ return p.n > 0; }).map(function(p){ return '<i class="' + p.cls + '" style="flex:' + p.n + '" title="' + esc(p.label + ': ' + p.n) + '"></i>'; }).join('') : '<i class="is-empty" style="flex:1"></i>';
    return '<div class="wv-seg" role="img" aria-label="' + esc(label + ': ' + parts.map(function(p){ return p.label + ' ' + p.n; }).join(', ')) + '">' + bar + '</div>'
      + '<ul class="wv-legend">' + parts.map(function(p){ return '<li><i class="' + p.cls + '"></i><span>' + esc(p.label) + '</span><b>' + num(p.n) + '</b><em>' + pct(p.n, total) + '%</em></li>'; }).join('') + '</ul>';
  }
  // Progress toward a whole, with the rest hatched
  function meter(done, of, label, cls){
    var p = of > 0 ? Math.min(100, done / of * 100) : 0;
    return '<div class="wv-meter ' + (cls || '') + '" role="img" aria-label="' + esc(label) + '"><i style="width:' + p.toFixed(1) + '%"></i></div>';
  }
  // Columns: values, labels, the index to accent
  function columns(vals, labels, hot, unit){
    var max = Math.max.apply(null, vals.concat([1]));
    return '<div class="wv-cols" role="img" aria-label="' + esc(labels.map(function(l, i){ return l + ' ' + vals[i] + (unit ? ' ' + unit : ''); }).join(', ')) + '">'
      + vals.map(function(v, i){ var h = v ? Math.max(8, v / max * 100) : 0; return '<div class="wv-col' + (i === hot ? ' is-hot' : '') + '" data-tip="' + esc(labels[i] + ': ' + v + (unit ? ' ' + unit : '')) + '"><i style="height:' + h.toFixed(1) + '%"></i><span>' + esc(labels[i]) + '</span></div>'; }).join('') + '</div>';
  }
  // Horizontal bars with the name and the value: [{name, v, sub}]
  function hbars(items, fmt){
    var max = Math.max.apply(null, items.map(function(x){ return x.v; }).concat([1]));
    return '<ul class="wv-hbars">' + items.map(function(x){ return '<li><div class="wv-hb-top"><span>' + esc(x.name) + (x.sub ? ' <small>' + esc(x.sub) + '</small>' : '') + '</span><b>' + fmt(x.v) + '</b></div><div class="wv-hb"><i style="width:' + Math.max(2, x.v / max * 100).toFixed(1) + '%"></i></div></li>'; }).join('') + '</ul>';
  }
  function avatars(names){ return '<div class="wv-avs">' + names.slice(0, 5).map(function(n, i){ return '<span class="wv-av a' + (i % 4) + '" title="' + esc(n) + '">' + esc(initials(n)) + '</span>'; }).join('') + '</div>'; }

  // ---------- data (each loader keeps its last result; reloads at most every 2 minutes) ----------
  var cache = {}, stamp = {};
  async function data(key, fn){
    if(cache[key] && Date.now() - (stamp[key] || 0) < 120000) return cache[key];
    try{ cache[key] = await fn(); stamp[key] = Date.now(); }catch(e){ if(!cache[key]) cache[key] = null; }
    return cache[key];
  }
  function weekStart(d){ var x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }

  // ---------- each widget ----------
  async function vShoutouts(w, wrap){
    var map = await data('rec', function(){ return HubDB.getMap('hub_recognition'); }); if(!map) return;
    var list = Object.keys(map).map(function(k){ return map[k]; }).filter(function(r){ return r && r.kind !== 'tech_of_month'; })
      .map(function(r){ return { to: r.to || '', ts: Number(r.ts) || Date.parse(r.createdAt || r.date || '') || 0 }; }).filter(function(r){ return r.ts; }).sort(function(a, b){ return b.ts - a.ts; });
    var now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime(), mPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    var thisMonth = list.filter(function(r){ return r.ts >= m0; }).length, lastMonth = list.filter(function(r){ return r.ts >= mPrev && r.ts < m0; }).length;
    var ws = weekStart(now).getTime(), vals = [], labels = [];
    for(var i = 7; i >= 0; i--){ var a = ws - i * 7 * 864e5, b = a + 7 * 864e5; vals.push(list.filter(function(r){ return r.ts >= a && r.ts < b; }).length); labels.push(i === 0 ? 'Now' : new Date(a).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' })); }
    sub(wrap, thisMonth + ' this month' + (lastMonth || thisMonth ? ' · ' + (thisMonth >= lastMonth ? '+' : '') + (thisMonth - lastMonth) + ' vs last month' : ''));
    var people = []; list.forEach(function(r){ if(r.to && people.indexOf(r.to) < 0) people.push(r.to); });
    put(slot(w, 'shout', '.hq-shout-head'), '<div class="wv-row">' + figure(num(thisMonth), thisMonth === 1 ? 'shout out' : 'shout outs', 'this month') + (people.length ? '<div class="wv-side"><small>Recently recognised</small>' + avatars(people) + '</div>' : '') + '</div>' + columns(vals, labels, 7, 'shout outs'));
  }

  async function vUpsells(w, wrap){
    var rows = await data('ups', async function(){ var r = await HubDB.client.from('hub_upsells').select('data, created_at').order('created_at', { ascending: false }).limit(500); if(r.error) throw r.error; return (r.data || []).map(function(x){ return Object.assign({}, x.data || {}, { at: Date.parse(x.created_at) }); }); });
    if(!rows) return;
    var m0 = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
    var waiting = rows.filter(function(x){ return (x.status || 'submitted') === 'submitted'; });
    var month = rows.filter(function(x){ return x.at >= m0; });
    var appr = month.filter(function(x){ return x.status === 'approved'; }).reduce(function(t, x){ return t + (Number(x.amount) || 0); }, 0);
    var wait = waiting.reduce(function(t, x){ return t + (Number(x.amount) || 0); }, 0);
    sub(wrap, waiting.length ? waiting.length + ' waiting on you' : 'Nothing waiting');
    put(slot(w, 'ups', '.hq-upq-head'), '<div class="wv-row">' + figure(money(wait), 'waiting', waiting.length + ' upsell' + (waiting.length === 1 ? '' : 's')) + '<div class="wv-side wv-r"><small>Approved this month</small><b class="wv-mini">' + money(appr) + '</b></div></div>'
      + meter(appr, appr + wait, 'Approved this month ' + money(appr) + ' of ' + money(appr + wait) + ' logged', 'is-teal')
      + '<div class="wv-meter-cap"><span>' + (appr + wait ? pct(appr, appr + wait) + '% approved' : 'No upsells this month yet') + '</span><span>' + money(appr + wait) + ' logged</span></div>');
  }

  // Recent quotes: the total up top, and a value bar inside each of the list's own rows (they still open the quote).
  function vQuotes(w, wrap){
    var rows = Array.prototype.slice.call(w.querySelectorAll('.hq-quote-row'));
    var vals = rows.map(function(r){ var t = (r.querySelector('.hq-quote-side strong') || {}).textContent || ''; return Number(t.replace(/[^0-9.]/g, '')) || 0; });
    if(!rows.length){ sub(wrap, 'From the pricing calculator'); put(slot(w, 'quotes', '.hq-quotes-head'), ''); return; }
    var total = vals.reduce(function(a, b){ return a + b; }, 0), max = Math.max.apply(null, vals.concat([1]));
    sub(wrap, 'Latest ' + rows.length + ' from the pricing calculator');
    put(slot(w, 'quotes', '.hq-quotes-head'), figure(money(total), 'quoted', 'across the latest ' + rows.length));
    rows.forEach(function(r, i){ var b = r.querySelector(':scope > .wv-qbar'); if(!b){ b = document.createElement('span'); b.className = 'wv-qbar'; b.setAttribute('aria-hidden', 'true'); b.innerHTML = '<i></i>'; r.appendChild(b); } b.firstChild.style.width = Math.max(2, vals[i] / max * 100).toFixed(1) + '%'; });
  }

  function vWeather(w){
    var p = window.hqWxPayload; if(!p || !p.hourly || !p.hourly.time) return;
    var H = p.hourly, now = Date.now(), pts = [];
    for(var i = 0; i < H.time.length && pts.length < 13; i++){ var t = Date.parse(H.time[i]); if(t >= now - 3600e3) pts.push({ t: t, temp: Number(H.temperature_2m[i]), rain: Number((H.precipitation_probability || [])[i] || 0) }); }
    if(pts.length < 3) return;
    var W = 600, Ht = 120, padY = 18, lo = Math.min.apply(null, pts.map(function(x){ return x.temp; })), hi = Math.max.apply(null, pts.map(function(x){ return x.temp; }));
    if(hi - lo < 4){ hi += 2; lo -= 2; }
    var X = function(i){ return 8 + i * (W - 16) / (pts.length - 1); }, Y = function(v){ return padY + (hi - v) / (hi - lo) * (Ht - padY * 2); };
    var d = 'M' + X(0) + ' ' + Y(pts[0].temp);
    for(var k = 1; k < pts.length; k++){ var x0 = X(k - 1), x1 = X(k), y0 = Y(pts[k - 1].temp), y1 = Y(pts[k].temp), cx = (x0 + x1) / 2; d += ' C' + cx + ' ' + y0 + ' ' + cx + ' ' + y1 + ' ' + x1 + ' ' + y1; }
    var hr = function(t){ return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric' }).replace(' ', '').toLowerCase(); };
    var hiI = 0; pts.forEach(function(x, i){ if(x.temp > pts[hiI].temp) hiI = i; });
    var svg = '<svg class="wv-line" viewBox="0 0 ' + W + ' ' + Ht + '" preserveAspectRatio="none" aria-hidden="true">'
      + '<path class="wv-area" d="' + d + ' L' + X(pts.length - 1) + ' ' + Ht + ' L' + X(0) + ' ' + Ht + 'Z"/><path class="wv-stroke" d="' + d + '"/></svg>'
      + '<span class="wv-dot is-now" style="left:' + (X(0) / W * 100) + '%;top:' + (Y(pts[0].temp) / Ht * 100) + '%"></span>'
      + '<span class="wv-dot" style="left:' + (X(hiI) / W * 100) + '%;top:' + (Y(pts[hiI].temp) / Ht * 100) + '%"></span>'
      + '<span class="wv-lab" style="left:' + (X(hiI) / W * 100) + '%;top:' + (Y(pts[hiI].temp) / Ht * 100) + '%">' + Math.round(pts[hiI].temp) + '°</span>';
    var hits = pts.map(function(x, i){ return '<i data-tip="' + esc(hr(x.t) + ' · ' + Math.round(x.temp) + '°F · ' + Math.round(x.rain) + '% rain') + '" style="left:' + (X(i) / W * 100) + '%"></i>'; }).join('');
    var rain = '<div class="wv-rain" aria-hidden="true">' + pts.map(function(x){ return '<i style="height:' + Math.max(2, x.rain) + '%" title="' + Math.round(x.rain) + '%"></i>'; }).join('') + '</div>';
    var axis = '<div class="wv-axis">' + pts.map(function(x, i){ return '<span>' + (i === 0 ? 'Now' : i % 3 === 0 ? hr(x.t) : '') + '</span>'; }).join('') + '</div>';
    var maxRain = Math.max.apply(null, pts.map(function(x){ return x.rain; }));
    var el = slot(w, 'wx', '.ow-main');
    put(el, '<div class="wv-wx-head"><strong>Next 12 hours</strong><span><i class="k-temp"></i>Temperature</span><span><i class="k-rain"></i>Chance of rain · up to ' + Math.round(maxRain) + '%</span></div>'
      + '<div class="wv-chart" role="img" aria-label="' + esc('Next 12 hours: ' + pts.map(function(x){ return hr(x.t) + ' ' + Math.round(x.temp) + ' degrees, ' + Math.round(x.rain) + '% rain'; }).join('; ')) + '">' + svg + '<div class="wv-hits">' + hits + '</div></div>' + rain + axis);
    w.classList.add('has-wv-wx');
  }

  function vMyTools(w, wrap){
    if(typeof assetBuildInventory !== 'function') return;
    var inv = assetBuildInventory(), items = Object.keys(inv).map(function(k){ return inv[k]; }).filter(function(i){ return i && i.status !== 'Retired' && !/consumable/i.test(i.tag || ''); });
    if(!items.length) return;
    var mine = norm(me().username), withMe = 0, others = 0, trucks = 0, shop = 0, repair = 0;
    items.forEach(function(i){
      if(i.status === 'Needs Repair') repair++;
      else if(i.status === 'On Truck') trucks++;
      else if(i.status === 'Checked Out'){ if(norm(i.employee) === mine) withMe++; else others++; }
      else shop++;
    });
    sub(wrap, withMe + ' with you · ' + items.length + ' tools in all');
    put(slot(w, 'tools', '.hh-v23-panel-head'), figure(num(withMe), withMe === 1 ? 'tool with you' : 'tools with you', '')
      + segBar([{ label: 'With you', n: withMe, cls: 'k1' }, { label: 'Out with the team', n: others, cls: 'k2' }, { label: 'On trucks', n: trucks, cls: 'k3' }, { label: 'In the shop', n: shop, cls: 'k0' }, { label: 'Needs repair', n: repair, cls: 'k4' }].filter(function(p){ return p.n > 0 || p.cls === 'k1'; }), 'Where the tools are'));
  }

  function vMaint(w, wrap){
    if(typeof assetBuildInventory !== 'function') return;
    var inv = assetBuildInventory(), today = new Date(); today.setHours(0, 0, 0, 0);
    var due = Object.keys(inv).map(function(k){ return inv[k]; }).filter(function(i){ return i && i.nextService && i.status !== 'Retired'; })
      .map(function(i){ var d = Math.round((Date.parse(i.nextService + 'T12:00:00') - today.getTime()) / 864e5); return { name: i.asset || i.tag, tag: i.tag, days: d }; })
      .filter(function(x){ return isFinite(x.days) && x.days <= 30; }).sort(function(a, b){ return a.days - b.days; });
    var over = due.filter(function(x){ return x.days < 0; }).length;
    sub(wrap, due.length ? due.length + ' due in the next 30 days' + (over ? ' · ' + over + ' overdue' : '') : 'Nothing due in the next 30 days');
    w.classList.toggle('has-wv-maint', !!due.length);
    if(!due.length){ put(slot(w, 'maint', '.wv-hrow'), ''); return; }
    put(slot(w, 'maint', '.wv-hrow'), '<ul class="wv-hbars is-due">' + due.slice(0, 4).map(function(x){
      var left = Math.max(0, 30 - Math.max(0, x.days)), cls = x.days < 0 ? 'is-over' : x.days <= 7 ? 'is-soon' : '';
      return '<li class="' + cls + '"><div class="wv-hb-top"><span>' + esc(x.name) + ' <small>' + esc(x.tag || '') + '</small></span><b>' + (x.days < 0 ? Math.abs(x.days) + ' d overdue' : x.days === 0 ? 'Today' : x.days + ' d') + '</b></div>'
        + '<div class="wv-hb"><i style="width:' + (x.days < 0 ? 100 : left / 30 * 100).toFixed(1) + '%"></i></div></li>';
    }).join('') + '</ul>');
  }

  function subs(w, id, wrap){
    var txt = '';
    if(id === 'calendar') txt = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) + ' · events, weather and who’s out';
    if(id === 'manager'){ var c = ($('#mcc-staffing-coverage') || {}).textContent || ''; txt = c && c !== '—' ? c.replace(/\s/g, '') + ' working today' : 'Staffing, time off and equipment'; }
    if(id === 'weather'){ var loc = ($('#hh-v36-forecast-location') || {}).textContent || ''; txt = loc; }
    if(id === 'herofeed') txt = 'Company activity';
    if(id === 'certs') txt = 'Expiring in the next 60 days';
    if(id === 'action'){ var n = w.querySelectorAll('#action-required > *:not(.empty-state)').length; txt = n ? n + ' waiting on you' : 'Nothing waiting on you'; }
    if(txt) sub(wrap, txt);
  }

  // ---------- run ----------
  var busy = false;
  async function run(){
    var dash = document.getElementById('hq-dash'); if(!dash || busy || !window.HubDB || !me().uid) return;
    busy = true;
    try{
      for(var i = 0; i < HEADS.length; i++){
        var h = HEADS[i], w = dash.querySelector('.hq-w[data-w="' + h[0] + '"]'); if(!w) continue;
        var wrap = head(w, h[1], h[2], h[3]); if(!wrap) continue;
        var visible = w.offsetParent !== null;
        try{
          if(h[0] === 'shoutouts'){ if(visible) await vShoutouts(w, wrap); }
          else if(h[0] === 'upsellq'){ if(visible && isMgr()) await vUpsells(w, wrap); }
          else if(h[0] === 'quotes'){ if(visible && isMgr()) vQuotes(w, wrap); }
          else if(h[0] === 'weather'){ vWeather(w); subs(w, 'weather', wrap); }
          else if(h[0] === 'mytools') vMyTools(w, wrap);
          else if(h[0] === 'maint') vMaint(w, wrap);
          else subs(w, h[0], wrap);
        }catch(e){ console.warn('Hero HQ: widget', h[0], e); }
      }
      // Team today / activity / feed: a chip on each of the three cards
      [['#m-team-today .m-card-title', 'users', 'c-blue'], ['#m-widgets > .m-card:nth-child(2) .m-card-title', 'activity', 'c-teal'], ['#m-widgets > .m-card:nth-child(3) .m-card-title', 'history', 'c-pink']].forEach(function(x){
        var t = $(x[0]); if(!t || t.parentElement.querySelector('.wv-chip')) return;
        var chip = document.createElement('span'); chip.className = 'wv-chip is-sm ' + x[2]; chip.setAttribute('aria-hidden', 'true'); chip.innerHTML = ic(x[1], 16);
        t.parentElement.insertBefore(chip, t); t.parentElement.classList.add('wv-head');
      });
    } finally { busy = false; }
  }

  // Hover read-outs for any mark with data-tip (columns, the weather line)
  var tip = null;
  document.addEventListener('pointerover', function(e){
    var m = e.target.closest && e.target.closest('.wv [data-tip]'); if(!m){ if(tip) tip.hidden = true; return; }
    if(!tip){ tip = document.createElement('div'); tip.className = 'wv-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
    tip.textContent = m.getAttribute('data-tip'); tip.hidden = false;
    var r = m.getBoundingClientRect(); tip.style.left = (r.left + r.width / 2) + 'px'; tip.style.top = (r.top - 8 + window.scrollY) + 'px';
    m.classList.add('is-hover'); m.addEventListener('pointerleave', function off(){ m.classList.remove('is-hover'); m.removeEventListener('pointerleave', off); if(tip) tip.hidden = true; });
  });

  var t0 = 0;
  function soon(){ clearTimeout(t0); t0 = setTimeout(run, 400); }
  function start(){
    var dash = document.getElementById('hq-dash'); if(!dash){ setTimeout(start, 600); return; }
    run();
    if(!dash.__wv){ dash.__wv = true; new MutationObserver(function(muts){ if(muts.some(function(m){ return !(m.target.closest && m.target.closest('.wv, .wv-head')); })) soon(); }).observe(dash, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] }); }
  }
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(start, 1200); setTimeout(run, 4000); };
  if(window.authUser) setTimeout(start, 1200);
  setInterval(function(){ if(document.visibilityState === 'visible') run(); }, 120000);
  window.hqWidgetViz = { refresh: function(){ cache = {}; run(); } };
})();
