// Supplies, redesigned: a card per supply with a tank that fills and drains, big +/- buttons, Restock with quick amounts,
// "about N days left" from real usage, a reorder list to copy or text, category filters, and an Add / edit dialog with
// the supply's history. Each change is still a hub_asset_events row of type "Consumable" (item, unit, qty, threshold),
// so the managers' low-supply notification (migration hub_low_supply) works as before; category and "full at" ride along.
(function(){
  'use strict';
  var CATS = [['chemicals','Chemicals','waterdrops'],['cleaning','Cleaning','brush'],['ppe','PPE & safety','shield-check'],['parts','Hoses & parts','tool'],['other','Other','tag']];
  var UNITS = ['gal','case','box','each','ft','roll','bag','pair'];
  var filter = 'all', search = '', busy = {}, filledOnce = false;
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 20) : ''; }
  function keyOf(s){ return assetNormalize(s).replace(/[^a-z0-9]+/g, '-'); }
  function num(v){ var n = Number(v); return isFinite(n) ? n : 0; }
  function fmtQty(n){ n = Math.round(num(n) * 10) / 10; return String(n); }
  function catOf(c){ return CATS.filter(function(x){ return x[0] === c; })[0] || guessCat(''); }
  function guessCat(name){
    var n = String(name || '').toLowerCase();
    if(/\bsh\b|bleach|hypo|chem|surfactant|degreaser|acid|oxalic|cleaner/.test(n)) return CATS[0];
    if(/soap|squeegee|rubber|scrub|towel|rag|blade|sponge/.test(n)) return CATS[1];
    if(/glove|glass(es)?|goggle|mask|respirator|vest|harness|ppe/.test(n)) return CATS[2];
    if(/hose|nozzle|tip|fitting|o-?ring|filter|pump|wand|reel/.test(n)) return CATS[3];
    return CATS[4];
  }
  function ago(ts){ if(!ts) return ''; var s = (Date.now() - ts) / 1000; if(s < 3600) return Math.max(1, Math.round(s / 60)) + ' min ago'; if(s < 86400) return Math.round(s / 3600) + ' h ago'; if(s < 86400 * 7) return Math.round(s / 86400) + ' d ago'; return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }

  // Every supply with its full history (oldest first), current values from the newest save.
  function supplies(){
    var by = {};
    (typeof assetEntries === 'function' ? assetEntries() : []).forEach(function(e){
      if(!e || e.type !== 'Consumable') return;
      var name = e.item || e.asset || ''; var k = keyOf(name); if(!k) return;
      (by[k] = by[k] || []).push(e);
    });
    return Object.keys(by).map(function(k){
      var h = by[k].sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); }), cur = h[h.length - 1];
      if(cur.removed) return null;
      var qty = num(cur.qty), thr = num(cur.threshold);
      var maxSeen = h.reduce(function(m, e){ return Math.max(m, num(e.qty)); }, 0);
      var par = num(cur.par) || Math.max(maxSeen, thr * 3, qty, 1);
      // usage: every drop in the last 30 days
      var cutoff = Date.now() - 30 * 864e5, used = 0, prev = null;
      h.forEach(function(e){ if(prev && (e.ts || 0) >= cutoff){ var d = num(prev.qty) - num(e.qty); if(d > 0) used += d; } prev = e; });
      var first = h.filter(function(e){ return (e.ts || 0) >= cutoff; })[0];
      var spanDays = first ? Math.max(1, (Date.now() - first.ts) / 864e5) : 30;
      var perDay = used > 0 ? used / Math.min(30, Math.max(spanDays, 3)) : 0;
      var cat = cur.category ? catOf(cur.category) : guessCat(name);
      return { key: k, item: cur.item || cur.asset, unit: cur.unit || '', qty: qty, threshold: thr, par: par, notes: cur.notes || '', vendor: cur.vendor || '', container: cur.container || '',
        cat: cat, history: h, last: cur, perDay: perDay, daysLeft: perDay > 0 ? qty / perDay : null,
        state: thr > 0 && qty <= thr ? 'low' : thr > 0 && qty <= thr * 1.5 ? 'warn' : 'ok' };
    }).filter(Boolean).sort(function(a, b){ var o = { low: 0, warn: 1, ok: 2 }; return o[a.state] - o[b.state] || a.item.localeCompare(b.item); });
    function name(e){ return e.item || e.asset || ''; }
  }
  function find(k){ return supplies().filter(function(s){ return s.key === k; })[0]; }

  async function save(s, changes, extra){
    var qty = Math.max(0, Math.round(num(changes.qty != null ? changes.qty : s.qty) * 100) / 100);
    var thr = num(changes.threshold != null ? changes.threshold : s.threshold);
    var e = { id: 'consumable-' + s.key + '-' + Date.now(), type: 'Consumable', status: thr > 0 && qty <= thr ? 'Needs Reorder' : 'Available', tag: 'CONSUMABLE',
      asset: changes.item || s.item, item: changes.item || s.item, unit: changes.unit != null ? changes.unit : s.unit, qty: qty, threshold: thr,
      par: changes.par != null ? num(changes.par) : (num(s.last.par) || 0), category: changes.category || s.cat[0], notes: changes.notes != null ? changes.notes : s.notes,
      vendor: s.vendor || '', container: changes.container != null ? changes.container : (s.container || ''),
      delta: Math.round((qty - s.qty) * 100) / 100, note: (extra && extra.note) || '', date: assetToday(), ts: Date.now(), createdBy: assetCurrentUserName() };
    if(changes.removed) e.removed = true;
    await assetSaveEntry(e);
    return e;
  }

  // ---------- quick changes ----------
  // Taps count straight away on screen; a short pause after the last tap saves them as one change.
  var pend = {}, timers = {}, lastTap = 0, pressing = false, deferT = null;
  function anyPending(){ return Object.keys(pend).some(function(k){ return pend[k]; }) || Object.keys(busy).some(function(k){ return busy[k]; }); }
  // A finger or mouse held on a card: the grid must not be redrawn under it, or the tap is lost.
  document.addEventListener('pointerdown', function(e){ if(e.target.closest && e.target.closest('.hq-sup-card')) pressing = true; }, true);
  ['pointerup', 'pointercancel'].forEach(function(t){ document.addEventListener(t, function(){ pressing = false; }, true); });
  window.hqSupplyStep = function(k, d){
    lastTap = Date.now();
    var s = find(k); if(!s) return;
    var shown = s.qty + (pend[k] || 0);
    if(d < 0 && shown <= 0) return;
    pend[k] = (pend[k] || 0) + d;
    bump(k, s, shown + d);
    clearTimeout(timers[k]);
    timers[k] = setTimeout(function(){ flush(k); }, 600);
  };
  async function flush(k){
    if(busy[k]){ clearTimeout(timers[k]); timers[k] = setTimeout(function(){ flush(k); }, 300); return; }
    var d = pend[k] || 0; if(!d) return;
    var s = find(k); if(!s){ pend[k] = 0; return; }
    busy[k] = 1; pend[k] = 0;
    try{
      var e = await save(s, { qty: s.qty + d });
      if(!pend[k]) assetRenderAll();
      if(d < 0 && e.status === 'Needs Reorder' && s.state !== 'low') hhNotice(s.item + ' is at its reorder level. Managers have been told.', 'info');
    }catch(err){ hhNotice('Couldn’t update ' + s.item + ': ' + (err && err.message || '')); assetRenderAll(); }
    busy[k] = 0;
  }
  // Show the new count and level on the card without redrawing the page.
  function bump(k, s, qty){
    var c = document.querySelector('.hq-sup-card[data-k="' + k + '"]'); if(!c) return;
    var q = c.querySelector('.hq-sup-num'); if(q){ q.textContent = fmtQty(qty); q.classList.remove('is-bump'); void q.offsetWidth; q.classList.add('is-bump'); }
    var f = c.querySelector('.hq-sup-fill'); if(f) f.style.setProperty('--fill', Math.max(0, Math.min(100, s.par ? qty / s.par * 100 : 0)).toFixed(1) + '%');
    var minus = c.querySelector('.hq-sup-btn'); if(minus) minus.disabled = qty <= 0;
  }
  // Leaving the page (or the app) saves any taps still waiting.
  document.addEventListener('visibilitychange', function(){ if(document.hidden) Object.keys(pend).forEach(function(k){ if(pend[k]){ clearTimeout(timers[k]); flush(k); } }); });

  // ---------- dialogs ----------
  function dialog(title, body, okLabel, onOk, wide){
    var opener = document.activeElement, d = $('hq-sup-dlg');
    if(!d){ d = document.createElement('div'); d.id = 'hq-sup-dlg'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    d.innerHTML = '<div class="sa-dialog-card' + (wide ? ' hq-sup-dlg-wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="hq-sup-t"><div class="sa-dialog-head"><h5 id="hq-sup-t">' + esc(title) + '</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>'
      + '<form class="sa-dialog-body hq-event-form" novalidate>' + body + (okLabel ? '<div class="sb-dialog-actions hq-event-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary" data-save>' + esc(okLabel) + '</button></div>' : '') + '</form></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    d.querySelectorAll('.hq-chips').forEach(function(g){ g.querySelectorAll('button').forEach(function(b){ b.onclick = function(){ g.querySelectorAll('button').forEach(function(x){ var on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-checked', String(on)); }); if(g.onpick) g.onpick(b); }; }); });
    d.querySelector('form').onsubmit = async function(e){
      e.preventDefault(); var btn = d.querySelector('[data-save]'); if(!btn) return; var lab = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
      try{ if(await onOk(d) !== false) close(); }catch(err){ hhNotice('Couldn’t save: ' + (err && err.message || '')); }
      btn.disabled = false; btn.textContent = lab;
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var f = d.querySelector('[autofocus], input, .hq-chips .is-on'); if(f) f.focus(); }, 60);
    return d;
  }
  function chips(name, list, on){ return '<div class="hq-chips hq-wx-reasons" role="radiogroup" data-name="' + name + '">' + list.map(function(x){ return '<button type="button" role="radio" class="hq-wx-reason' + (x[0] === on ? ' is-on' : '') + '" aria-checked="' + (x[0] === on) + '" data-v="' + esc(x[0]) + '">' + (x[2] ? ic(x[2], 16) + ' ' : '') + esc(x[1]) + '</button>'; }).join('') + '</div>'; }
  function chipVal(d, n){ var b = d.querySelector('.hq-chips[data-name="' + n + '"] .is-on'); return b ? b.getAttribute('data-v') : ''; }

  window.hqSupplyRestock = function(k){
    var s = find(k); if(!s) return;
    var need = Math.max(0, Math.ceil(s.par - s.qty));
    dialog('Restock ' + s.item, '<p class="sa-help">On hand now: <strong>' + fmtQty(s.qty) + ' ' + esc(s.unit) + '</strong>' + (need ? '. Full is about ' + fmtQty(s.par) + ' ' + esc(s.unit) + '.' : '') + '</p>'
      + '<div class="field-row"><span class="field-label">How much did you add?</span>' + chips('add', [['1','+1'],['5','+5'],['10','+10']].concat(need > 0 && [1,5,10].indexOf(need) < 0 ? [[String(need), '+' + need + ' (fill up)']] : []), need > 0 ? String(need) : '5') + '</div>'
      + '<div class="row2"><div class="field-row"><label class="field-label" for="hq-sup-add">Or type an amount</label><input class="field-input" id="hq-sup-add" type="number" inputmode="decimal" min="0" step="0.5" placeholder="e.g. 12"></div>'
      + '<div class="field-row"><label class="field-label" for="hq-sup-set">Or set the exact count</label><input class="field-input" id="hq-sup-set" type="number" inputmode="decimal" min="0" step="0.5" placeholder="' + fmtQty(s.qty) + '"></div></div>',
      'Restock', async function(d){
        var set = d.querySelector('#hq-sup-set').value, typed = d.querySelector('#hq-sup-add').value;
        var qty = set !== '' ? num(set) : s.qty + (typed !== '' ? num(typed) : num(chipVal(d, 'add')));
        if(qty < 0){ hhNotice('The count can’t be below 0.'); return false; }
        var e = await save(s, { qty: qty }, { note: 'Restocked' });
        assetRenderAll();
        if(s.state === 'low' && e.status !== 'Needs Reorder' && window.hhConfetti) try{ window.hhConfetti(document.querySelector('.hq-sup-card[data-k="' + k + '"] .hq-sup-tank')); }catch(x){}
        hhNotice(s.item + ': ' + fmtQty(qty) + ' ' + s.unit + ' on hand.', 'success');
      });
  };

  window.hqSupplyEdit = function(k){
    var s = k ? find(k) : null, isNew = !s;
    var cat = s ? s.cat[0] : 'chemicals', unit = s ? s.unit : 'gal';
    var hist = '';
    if(s){
      // weekly usage, last 6 weeks (real drops only)
      var weeks = [0,0,0,0,0,0], prev = null, now = Date.now();
      s.history.forEach(function(e){ if(prev){ var d = num(prev.qty) - num(e.qty), w = Math.floor((now - (e.ts || 0)) / (7 * 864e5)); if(d > 0 && w < 6) weeks[5 - w] += d; } prev = e; });
      var mx = Math.max.apply(null, weeks) || 1;
      hist = '<div class="hq-sup-hist"><div class="field-label">Used per week (last 6 weeks)</div><div class="hq-sup-bars" role="img" aria-label="Weekly use: ' + weeks.map(fmtQty).join(', ') + ' ' + esc(s.unit) + '">'
        + weeks.map(function(v, i){ return '<div><span style="height:' + Math.round(v / mx * 100) + '%"></span><small>' + (i === 5 ? 'This wk' : (5 - i) + 'w') + '</small><b>' + fmtQty(v) + '</b></div>'; }).join('') + '</div>'
        + '<div class="field-label">Recent changes</div><ul class="hq-sup-log">' + s.history.slice(-8).reverse().map(function(e, i, arr){
            var d = e.delta != null ? num(e.delta) : null;
            return '<li><span>' + esc(e.createdBy || 'Someone') + ', ' + esc(ago(e.ts)) + '</span><b class="' + (d > 0 ? 'is-up' : d < 0 ? 'is-down' : '') + '">' + (d == null ? fmtQty(e.qty) + ' ' + esc(e.unit || '') : (d > 0 ? '+' : '') + fmtQty(d) + ', now ' + fmtQty(e.qty)) + '</b></li>';
          }).join('') + '</ul></div>';
    }
    dialog(isNew ? 'Add a supply' : s.item,
      '<div class="field-row"><label class="field-label" for="hq-sup-name">Name <span class="sa-req">*</span></label><input class="field-input" id="hq-sup-name" maxlength="60" placeholder="e.g. SH (sodium hypochlorite)" value="' + esc(s ? s.item : '') + '"' + (isNew ? ' autofocus' : '') + '></div>'
      + '<div class="field-row"><span class="field-label">Kind</span>' + chips('cat', CATS, cat) + '</div>'
      + '<div class="field-row"><span class="field-label">Counted in</span>' + chips('unit', UNITS.map(function(u){ return [u, u]; }).concat(unit && UNITS.indexOf(unit) < 0 ? [[unit, unit]] : []), unit) + '</div>'
      + '<div class="hq-sup-3"><div class="field-row"><label class="field-label" for="hq-sup-qty">On hand</label><input class="field-input" id="hq-sup-qty" type="number" inputmode="decimal" min="0" step="0.5" value="' + (s ? fmtQty(s.qty) : '') + '" placeholder="0"></div>'
      + '<div class="field-row"><label class="field-label" for="hq-sup-thr">Reorder at</label><input class="field-input" id="hq-sup-thr" type="number" inputmode="decimal" min="0" step="0.5" value="' + (s ? fmtQty(s.threshold) : '') + '" placeholder="e.g. 5"></div>'
      + '<div class="field-row"><label class="field-label" for="hq-sup-par">Full at</label><input class="field-input" id="hq-sup-par" type="number" inputmode="decimal" min="0" step="0.5" value="' + (s && num(s.last.par) ? fmtQty(s.last.par) : '') + '" placeholder="optional"></div></div>'
      + '<div class="field-row"><label class="field-label" for="hq-sup-notes">Notes</label><input class="field-input" id="hq-sup-notes" maxlength="160" placeholder="Where it’s kept, where to buy it" value="' + esc(s ? s.notes : '') + '"></div>'
      + '<p class="sa-help">Managers get a notification when it drops to the reorder level. “Full at” sets how full the tank looks.</p>'
      + hist + (s ? '<button type="button" class="btn-ghost hq-sup-remove" data-remove>Stop tracking this supply</button>' : ''),
      isNew ? 'Add supply' : 'Save', async function(d){
        var name = d.querySelector('#hq-sup-name').value.trim();
        if(!name){ hhNotice('Add the supply’s name.'); return false; }
        var vals = { item: name, category: chipVal(d, 'cat'), unit: chipVal(d, 'unit'), qty: num(d.querySelector('#hq-sup-qty').value), threshold: num(d.querySelector('#hq-sup-thr').value), par: num(d.querySelector('#hq-sup-par').value), notes: d.querySelector('#hq-sup-notes').value.trim() };
        if(isNew){
          if(find(keyOf(name))){ hhNotice(name + ' is already tracked. Tap it to change it.'); return false; }
          await save({ key: keyOf(name), item: name, unit: vals.unit, qty: 0, threshold: 0, notes: '', cat: catOf(vals.category), last: {} }, vals, { note: 'Added' });
        } else await save(s, vals);
        assetRenderAll();
        hhNotice((isNew ? 'Added ' : 'Saved ') + name + '.', 'success');
      }, !!s);
    var rm = document.querySelector('#hq-sup-dlg [data-remove]');
    if(rm) rm.onclick = async function(){
      if(!window.confirm('Stop tracking ' + s.item + '? Its history stays in the log.')) return;
      try{ await save(s, { removed: true }); document.querySelector('#hq-sup-dlg [data-x]').click(); assetRenderAll(); hhNotice('Stopped tracking ' + s.item + '.', 'success'); }
      catch(err){ hhNotice('Couldn’t remove it: ' + (err && err.message || '')); }
    };
  };

  window.hqSupplyReorderList = function(){
    var low = supplies().filter(function(s){ return s.state !== 'ok'; });
    var lines = low.map(function(s){ var buy = Math.max(1, Math.ceil(s.par - s.qty)); return { s: s, buy: buy, text: s.item + ': ' + buy + ' ' + s.unit + ' (have ' + fmtQty(s.qty) + ')' }; });
    var text = 'Window Hero supply order ' + new Date().toLocaleDateString('en-US') + '\n' + lines.map(function(l){ return '• ' + l.text; }).join('\n');
    dialog('Reorder list', lines.length
      ? '<p class="sa-help">Everything at or near its reorder level, with how much gets it back to full.</p><ul class="hq-sup-order">' + lines.map(function(l){ return '<li class="is-' + l.s.state + '"><span>' + ic(l.s.cat[2], 18) + esc(l.s.item) + '</span><b>' + l.buy + ' ' + esc(l.s.unit) + '</b><small>have ' + fmtQty(l.s.qty) + '</small></li>'; }).join('') + '</ul>'
        + '<div class="hq-sup-order-actions"><button type="button" class="btn-primary" data-copy>' + ic('document', 18) + ' Copy list</button><a class="btn-secondary" href="sms:?&body=' + encodeURIComponent(text) + '">' + ic('send', 18) + ' Text it</a></div>'
      : '<div class="hq-quotes-empty"><strong>Nothing to reorder</strong><span>Every supply is above its reorder level. Nice.</span></div>', '', null);
    var cp = document.querySelector('#hq-sup-dlg [data-copy]');
    if(cp) cp.onclick = async function(){ try{ await navigator.clipboard.writeText(text); hhNotice('Reorder list copied.', 'success'); }catch(e){ hhNotice('Couldn’t copy. Select the list and copy it instead.'); } };
  };
  window.hqSupplyFilter = function(f){ filter = f; render(); };
  window.hqSupplySearch = function(q){ search = q; render(true); };

  // ---------- the tab ----------
  function tank(s){
    var pct = Math.max(0, Math.min(100, s.par ? s.qty / s.par * 100 : 0)), mark = s.par && s.threshold ? Math.min(100, s.threshold / s.par * 100) : 0;
    return '<div class="hq-sup-tank is-' + s.state + '" role="img" aria-label="' + esc(s.item) + ': ' + fmtQty(s.qty) + ' ' + esc(s.unit) + ' of about ' + fmtQty(s.par) + '">'
      + '<div class="hq-sup-fill" style="--fill:' + pct.toFixed(1) + '%"><i></i></div>' + (mark ? '<div class="hq-sup-mark" style="bottom:' + mark.toFixed(1) + '%"></div>' : '') + '</div>';
  }
  function card(s){
    if(pend[s.key]){ s = Object.assign({}, s, { qty: Math.max(0, s.qty + pend[s.key]) }); }
    var left = s.daysLeft == null ? 'No use logged in 30 days' : s.daysLeft < 1 ? 'Less than a day left' : '≈ ' + Math.round(s.daysLeft) + ' day' + (Math.round(s.daysLeft) === 1 ? '' : 's') + ' left';
    var d = s.last && s.last.delta != null ? num(s.last.delta) : null;
    return '<article class="hq-sup-card is-' + s.state + '" data-k="' + esc(s.key) + '">'
      + tank(s)
      + '<div class="hq-sup-body">'
      + '<button type="button" class="hq-sup-title" onclick="hqSupplyEdit(\'' + esc(s.key) + '\')" aria-label="' + esc(s.item) + ': details and history"><span class="hq-sup-cat">' + ic(s.cat[2], 16) + esc(s.cat[1]) + '</span><strong>' + esc(s.item) + '</strong></button>'
      + '<div class="hq-sup-count"><span class="hq-sup-num">' + fmtQty(s.qty) + '</span><span class="hq-sup-unit">' + esc(s.unit) + '</span>' + (s.state === 'low' ? '<span class="hq-sup-badge">Reorder</span>' : s.state === 'warn' ? '<span class="hq-sup-badge is-warn">Getting low</span>' : '') + '</div>'
      + '<p class="hq-sup-meta">' + (s.threshold ? 'Reorder at ' + fmtQty(s.threshold) + ', ' : '') + esc(left) + '</p>'
      + (s.last && s.last.ts ? '<p class="hq-sup-meta">' + esc(s.last.createdBy || '') + (d ? ' ' + (d > 0 ? '+' : '') + fmtQty(d) : '') + ', ' + esc(ago(s.last.ts)) + '</p>' : '')
      + '<div class="hq-sup-actions"><button type="button" class="hq-sup-btn" aria-label="Used one ' + esc(s.unit) + ' of ' + esc(s.item) + '" onclick="hqSupplyStep(\'' + esc(s.key) + '\',-1)"' + (s.qty <= 0 ? ' disabled' : '') + '>−</button>'
      + '<button type="button" class="hq-sup-btn" aria-label="Add one ' + esc(s.unit) + ' of ' + esc(s.item) + '" onclick="hqSupplyStep(\'' + esc(s.key) + '\',1)">+</button>'
      + '<button type="button" class="hq-sup-restock" onclick="hqSupplyRestock(\'' + esc(s.key) + '\')">Restock</button></div>'
      + '</div></article>';
  }
  // Cards keep the order they were first shown in while the page is open, so a card never jumps away mid-tap when it
  // turns low; the low-first order applies again the next time Supplies is opened.
  var order = [];
  function render(keepFocus){
    // While the React Equipment page is on (html.hq-rassets) it draws Supplies from window.hqSupplyData instead.
    if(document.documentElement.classList.contains('hq-rassets')) return;
    var host = $('asset-consumables-list'); if(!host) return;
    // Busy tapping (or a save still going): redraw a moment later instead of under the person's finger.
    if(keepFocus !== true && host.firstChild && (pressing || Date.now() - lastTap < 1500 || anyPending())){
      clearTimeout(deferT); deferT = setTimeout(function(){ render(); }, 500); return;
    }
    clearTimeout(deferT);
    var all = supplies();
    if(!host.offsetParent) order = [];
    all.forEach(function(s){ if(order.indexOf(s.key) < 0) order.push(s.key); });
    all.sort(function(a, b){ return order.indexOf(a.key) - order.indexOf(b.key); });
    var low = all.filter(function(s){ return s.state === 'low'; }), warn = all.filter(function(s){ return s.state === 'warn'; });
    var shown = all.filter(function(s){ return (filter === 'all' || (filter === 'low' ? s.state !== 'ok' : s.cat[0] === filter)) && (!search || s.item.toLowerCase().indexOf(search.toLowerCase()) >= 0); });
    var sum = $('asset-consumables-summary');
    if(sum){
      var healthy = all.length ? Math.round((all.length - low.length) / all.length * 100) : 100;
      sum.innerHTML = '<div class="hq-sup-top">'
        + '<div class="hq-sup-health" style="--p:' + healthy + '"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5"/><circle cx="18" cy="18" r="15.5" class="is-fg"/></svg><div><strong>' + healthy + '%</strong><span>stocked</span></div></div>'
        + '<div class="hq-sup-stats"><button type="button" class="hq-sup-stat is-low' + (low.length ? '' : ' is-zero') + '" onclick="hqSupplyFilter(\'low\')"><strong>' + low.length + '</strong><span>Reorder now</span></button>'
        + '<div class="hq-sup-stat is-warn"><strong>' + warn.length + '</strong><span>Getting low</span></div><div class="hq-sup-stat"><strong>' + all.length + '</strong><span>Supplies</span></div></div>'
        + '<div class="hq-sup-cta"><button type="button" class="btn-primary" onclick="hqSupplyEdit()">' + ic('plus', 18) + ' Add supply</button><button type="button" class="btn-secondary" onclick="hqSupplyReorderList()">' + ic('clipboard-check', 18) + ' Reorder list' + (low.length + warn.length ? ' (' + (low.length + warn.length) + ')' : '') + '</button></div></div>'
        + (all.length ? '<div class="hq-sup-filters"><div class="hq-sup-chips" role="group" aria-label="Show">'
          + [['all','All'],['low','Needs reorder']].concat(CATS.map(function(c){ return [c[0], c[1]]; })).filter(function(f){ return f[0] === 'all' || f[0] === 'low' || all.some(function(s){ return s.cat[0] === f[0]; }); })
              .map(function(f){ return '<button type="button" class="hq-sup-chip' + (filter === f[0] ? ' is-on' : '') + '" aria-pressed="' + (filter === f[0]) + '" onclick="hqSupplyFilter(\'' + f[0] + '\')">' + esc(f[1]) + '</button>'; }).join('')
          + '</div><label class="hq-sup-search">' + ic('search', 18) + '<input type="search" placeholder="Find a supply" value="' + esc(search) + '" oninput="hqSupplySearch(this.value)" aria-label="Find a supply"></label></div>' : '');
      if(keepFocus){ var si = sum.querySelector('.hq-sup-search input'); if(si){ si.focus(); si.setSelectionRange(search.length, search.length); } }
    }
    host.className = 'hq-sup-grid';
    host.innerHTML = !all.length
      ? '<div class="hq-sup-empty">' + ic('waterdrops', 40) + '<strong>Nothing on the shelf yet</strong><span>Add the supplies you go through: SH, soap, gloves, squeegee rubbers, hoses. Then tap − as you use them and Hero HQ tells you when to reorder.</span><button type="button" class="btn-primary" onclick="hqSupplyEdit()">' + ic('plus', 18) + ' Add your first supply</button></div>'
      : shown.length ? shown.map(card).join('') : '<div class="hq-quotes-empty"><strong>No supplies match</strong><span>Try another filter or search.</span></div>';
    if(filledOnce) host.querySelectorAll('.hq-sup-fill').forEach(function(f){ f.classList.add('is-in'); });
    else { filledOnce = true; requestAnimationFrame(function(){ host.querySelectorAll('.hq-sup-fill').forEach(function(f){ f.classList.add('is-in'); }); }); }
  }
  // The supplies and the save with no screen attached (the React Equipment page uses these).
  window.hqSupplyData = { list: supplies, find: find, save: save, keyOf: keyOf, catOf: catOf, guessCat: guessCat, fmtQty: fmtQty, num: num, ago: ago, CATS: CATS, UNITS: UNITS };
  window.assetRenderConsumables = function(){ render(); };
  window.assetConsumableEdit = function(k){ window.hqSupplyEdit(k); };
  window.assetConsumableAdjust = function(k, d){ return window.hqSupplyStep(k, d); };
  if(document.readyState !== 'loading') setTimeout(render, 0); else document.addEventListener('DOMContentLoaded', function(){ setTimeout(render, 0); });
})();
