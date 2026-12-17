// Hero HQ Tools & Equipment tabs:
//   All equipment - every tool with Check out / Return on its row and a side panel (js/field-tools.js); managers get
//                   Add tool, Maintenance and Print labels there.
//   My tools      - what you have out, each with a Return button.
//   Supplies      - managers: supply levels, "Reorder now" first, quick +/- counts.
//   Activity log, Tool rules.
// The old Check out / Check in forms and the manager Inventory table are still there as sub-pages (scans, QR stickers
// and old links use them), and the old tab names still work (assetTab('check-in'), 'consumables', 'move', ...).
(function(){
  'use strict';
  var PANELS = { all:'asset-all', 'my-tools':'asset-my-tools', inventory:'asset-inventory', supplies:'asset-consumables', add:'asset-add', log:'asset-log', maintenance:'asset-maintenance', rules:'asset-rules' };
  var ALL = ['asset-all','asset-checkout','asset-checkin','asset-add','asset-my-tools','asset-inventory','asset-log','asset-rules','asset-maintenance','asset-consumables'];
  var SUB = { add:['all','All equipment','Add tool'], maintenance:['all','All equipment','Maintenance'], inventory:['all','All equipment','Inventory table'], move:['all','All equipment','Check out / in'] };
  var MGR_ONLY = { inventory:1, supplies:1, add:1, maintenance:1 };
  var moveMode = 'out';
  function $(id){ return document.getElementById(id); }
  function mgr(){ try{ return assetCanManageAssignments(); }catch(e){ return false; } }
  function inv(){ try{ return assetBuildInventory(); }catch(e){ return {}; } }
  function toast(m, c){ if(typeof pwShowToast === 'function') pwShowToast(m, c || 'green'); }

  window.assetTab = function(tab){
    if(tab === 'check-out'){ moveMode = 'out'; tab = 'move'; }
    else if(tab === 'check-in'){ moveMode = 'in'; tab = 'move'; }
    else if(tab === 'consumables') tab = 'supplies';
    if(!PANELS[tab] && tab !== 'move') tab = 'all';
    var isMgr = mgr();
    if(MGR_ONLY[tab] && !isMgr) tab = 'all';
    assetCurrentTab = tab === 'move' ? (moveMode === 'in' ? 'check-in' : 'check-out') : (tab === 'supplies' ? 'consumables' : tab);
    var show = tab === 'move' ? (moveMode === 'in' ? 'asset-checkin' : 'asset-checkout') : PANELS[tab];
    ALL.forEach(function(id){ var el = $(id); if(el) el.style.display = id === show ? 'block' : 'none'; });
    var top = SUB[tab] ? SUB[tab][0] : tab;
    document.querySelectorAll('#asset-tabs .toggle-btn').forEach(function(b){
      var t = b.getAttribute('data-at');
      b.classList.toggle('on', t === top); b.setAttribute('aria-selected', String(t === top));
      if(b.classList.contains('hq-mgr-tab')) b.hidden = !isMgr;
    });
    var sw = $('asset-move-switch');
    if(sw){ sw.hidden = tab !== 'move'; var rl = sw.querySelector('.hq-move-rules'); if(rl) rl.hidden = true; sw.querySelectorAll('[data-mode]').forEach(function(b){ var on = b.getAttribute('data-mode') === moveMode; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); }); }
    var sn = $('asset-subnav');
    if(sn){
      sn.hidden = !SUB[tab];
      if(SUB[tab]){ window.assetSubParent = SUB[tab][0]; $('asset-subnav-back').textContent = SUB[tab][1]; $('asset-subnav-title').textContent = SUB[tab][2]; if(typeof saFillIcons === 'function') saFillIcons(sn); }
    }
    try{ assetStartLive(); }catch(e){}
    try{ assetPrefillUser(); }catch(e){}
    try{ assetRenderAll(); }catch(e){}
    if(tab === 'add'){ var t = $('a-new-tag'); if(t){ if(!t.dataset.manual && !t.value) assetUsedForChanged(); else assetSuggestTag(); } }
  };
  window.assetMoveMode = function(m){ moveMode = m === 'in' ? 'in' : 'out'; window.assetTab('move'); };

  // One form: a tool that's out goes to Check in, a tool that's in goes to Check out.
  function wireAutoSwitch(){
    var out = $('a-tag-out'), inn = $('a-tag-in');
    if(out && !out.__hqSw){ out.__hqSw = 1; out.addEventListener('change', function(){
      var tag = out.value.trim().toUpperCase(), it = inv()[tag];
      if(it && it.status === 'Checked Out'){
        if(inn){ inn.value = tag; }
        out.value = ''; var eq = $('a-equip-out'); if(eq) eq.value = '';
        window.assetMoveMode('in');
        toast(tag + ' is out' + (it.employee ? ' with ' + it.employee : '') + ', so this is a check in');
      }
    }); }
    if(inn && !inn.__hqSw){ inn.__hqSw = 1; inn.addEventListener('change', function(){
      var tag = inn.value.trim().toUpperCase(), it = inv()[tag];
      if(it && it.status === 'Available'){
        if(out){ out.value = tag; out.dispatchEvent(new Event('change')); }
        inn.value = '';
        window.assetMoveMode('out');
        toast(tag + ' is in the shop, so this is a check out');
      }
    }); }
  }
  window.assetQuickReturn = function(tag){
    if(typeof window.fdToolsReturn === 'function'){ window.fdToolsReturn(tag); return; }
    var inn = $('a-tag-in'); if(inn) inn.value = tag;
    window.assetMoveMode('in');
    setTimeout(function(){ var c = $('a-cond-in'); if(c) c.focus(); var p = $('asset-checkin'); if(p && p.scrollIntoView) p.scrollIntoView({ behavior:'smooth', block:'start' }); }, 60);
  };
  window.assetLogMaintenanceFor = function(tag){
    window.assetTab('maintenance');
    var f = $('a-maint-tag'); if(f){ f.value = tag; setTimeout(function(){ f.scrollIntoView({ behavior:'smooth', block:'center' }); }, 60); }
  };

  // Supplies: items at or under their reorder level first, with +/- to update the count.
  function key(s){ return assetNormalize(s).replace(/[^a-z0-9]+/g, '-'); }
  window.assetRenderConsumables = function(){
    var listEl = $('asset-consumables-list'), summaryEl = $('asset-consumables-summary');
    if(!listEl && !summaryEl) return;
    var items = assetBuildConsumables();
    var lowF = function(i){ return Number(i.threshold) > 0 && Number(i.qty) <= Number(i.threshold); };
    var low = items.filter(lowF), ok = items.filter(function(i){ return !lowF(i); });
    if(summaryEl) summaryEl.innerHTML = '<div class="asset-summary-grid"><div><strong>' + items.length + '</strong><span>Supplies</span></div><div class="' + (low.length ? 'is-low' : '') + '"><strong>' + low.length + '</strong><span>Reorder now</span></div><div><strong>' + ok.length + '</strong><span>In stock</span></div></div>';
    if(!listEl) return;
    var row = function(i){
      var k = assetHtml(key(i.item)), u = assetHtml(i.unit || '');
      return '<div class="hq-supply' + (lowF(i) ? ' is-low' : '') + '"><button type="button" class="hq-supply-name" onclick="assetConsumableEdit(&quot;' + k + '&quot;)" title="Edit details"><strong>' + assetHtml(i.item || 'Supply') + '</strong><span>Reorder at ' + assetHtml(i.threshold) + ' ' + u + (i.date ? ', updated ' + assetHtml(i.date) : '') + (i.notes ? ', ' + assetHtml(i.notes) : '') + '</span></button>'
        + '<div class="hq-supply-qty"><button type="button" class="m-icon-btn" aria-label="One less ' + assetHtml(i.item) + '" onclick="assetConsumableAdjust(&quot;' + k + '&quot;,-1)">−</button><span><strong>' + assetHtml(i.qty) + '</strong> ' + u + '</span><button type="button" class="m-icon-btn" aria-label="One more ' + assetHtml(i.item) + '" onclick="assetConsumableAdjust(&quot;' + k + '&quot;,1)">+</button></div></div>';
    };
    listEl.innerHTML = items.length
      ? (low.length ? '<div class="hq-supply-head is-low">Reorder now</div>' + low.map(row).join('') : '') + (ok.length ? '<div class="hq-supply-head">In stock</div>' + ok.map(row).join('') : '')
      : '<div class="m-empty"><strong>No supplies tracked yet</strong><span>Add soap, SH, gloves, hoses and other supplies below to see when to reorder.</span></div>';
  };
  function find(k){ return assetBuildConsumables().filter(function(i){ return key(i.item) === k; })[0]; }
  var adjusting = {};
  window.assetConsumableAdjust = async function(k, d){
    var i = find(k); if(!i || adjusting[k]) return;
    adjusting[k] = 1;
    var qty = Math.max(0, Number(i.qty || 0) + d);
    var e = { id:'consumable-' + k + '-' + Date.now(), type:'Consumable', status: qty <= Number(i.threshold) ? 'Needs Reorder' : 'Available', tag:'CONSUMABLE', asset:i.item, item:i.item, unit:i.unit, qty:qty, threshold:Number(i.threshold || 0), notes:i.notes || '', date:assetToday(), ts:Date.now(), createdBy:assetCurrentUserName() };
    try{ await assetSaveEntry(e); assetRenderAll(); }
    catch(err){ alert('Couldn’t update ' + i.item + ': ' + err.message); }
    adjusting[k] = 0;
  };
  window.assetConsumableEdit = function(k){
    var i = find(k); if(!i) return;
    var set = function(id, v){ var el = $(id); if(el) el.value = v; };
    set('a-cons-name', i.item); set('a-cons-unit', i.unit || ''); set('a-cons-qty', i.qty); set('a-cons-threshold', i.threshold); set('a-cons-notes', i.notes || '');
    var f = $('a-cons-name'); if(f){ f.scrollIntoView({ behavior:'smooth', block:'center' }); f.focus(); }
  };

  function init(){
    wireAutoSwitch();
    var cur = typeof assetCurrentTab === 'string' && assetCurrentTab !== 'check-out' ? assetCurrentTab : 'all';
    window.assetTab(cur);
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  // Role is known only after sign-in: re-apply tab visibility then.
  var prior = window.hhAfterSignIn;
  // (The React Equipment page, html.hq-rassets, shows tabs by role itself.)
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(function(){ if(document.documentElement.classList.contains('hq-rassets')) return; try{ window.assetTab(assetCurrentTab); }catch(e){} }, 500); };
})();
