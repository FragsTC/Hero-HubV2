// Customisable pre-trip checklist. Admins add, remove, rename and reorder the truck checks, and choose which are
// "Must pass" (an unchecked must-pass item takes the truck out of service). The list is saved in hub_content
// (id "truck.checklist", data.items = [{label, grounding}]) and reaches everyone live; it drives the Truck
// Inspection form (reads TRUCK_CHECKS from app.js). Past inspections keep the
// items they were done with. Until an admin saves a list, the built-in six checks are used.
(function(){
  'use strict';
  var KEY = 'truck.checklist', MAX = 30;
  var DEFAULTS = (window.TRUCK_CHECKS || []).map(function(c){ return { label: c.label, grounding: !!c.grounding }; });
  var live = false;

  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 20) : ''; }
  function isAdmin(){ return String((window.authUser || {}).role || '').toLowerCase() === 'admin'; }
  function clean(items){
    var seen = {}, out = [];
    (Array.isArray(items) ? items : []).forEach(function(c){
      var l = String((c && c.label) || '').replace(/\s+/g, ' ').trim().slice(0, 60), k = l.toLowerCase();
      if(!l || seen[k]) return; seen[k] = 1; out.push({ label: l, grounding: !!c.grounding });
    });
    return out.slice(0, MAX);
  }

  // Put the list in place everywhere it shows.
  function apply(items){
    items = clean(items); if(!items.length) items = DEFAULTS;
    if(!window.TRUCK_CHECKS) return;
    TRUCK_CHECKS.length = 0; items.forEach(function(c){ TRUCK_CHECKS.push({ label: c.label, grounding: c.grounding }); });
    var box = document.querySelector('#truckinspect .truck-checklist');
    if(box){
      var was = {}; box.querySelectorAll('.ti-check').forEach(function(c){ if(c.checked) was[c.value] = 1; });
      box.innerHTML = TRUCK_CHECKS.map(function(c){
        return '<label class="sa-switch-row' + (c.grounding ? ' is-grounding' : '') + '"><span>' + esc(window.hqCheckName ? window.hqCheckName(c.label) : c.label) + (c.grounding ? ' <em class="fo-must">Must Pass</em>' : '') + '</span><input type="checkbox" class="ti-check" value="' + esc(c.label) + '" role="switch"' + (c.grounding ? ' data-grounding="1"' : '') + (was[c.label] ? ' checked' : '') + '></label>';
      }).join('');
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
    addEditButton();
    if(window.hqOnChecklistChange) try{ window.hqOnChecklistChange(); }catch(e){}
  }

  async function load(){
    if(!window.HubDB || !window.authUser) return;
    try{
      var r = await HubDB.client.from('hub_content').select('data').eq('id', KEY).maybeSingle();
      if(r && r.data && r.data.data && Array.isArray(r.data.data.items)) apply(r.data.data.items); else apply(DEFAULTS);
    }catch(e){ apply(DEFAULTS); }
    if(!live && HubDB.subscribe){ live = true; HubDB.subscribe('hub_content', function(){ clearTimeout(load.t); load.t = setTimeout(load, 300); }); }
  }

  function addEditButton(){
    var head = document.querySelector('#truckinspect [data-pane="2"] .sa-pane-head'); if(!head) return;
    var b = $('ti-edit-checks');
    if(!isAdmin()){ if(b) b.remove(); return; }
    if(b) return;
    b = document.createElement('button'); b.type = 'button'; b.id = 'ti-edit-checks'; b.className = 'btn-secondary sa-small-btn';
    b.innerHTML = ic('edit', 16) + ' Edit list'; b.onclick = function(){ openEditor(); };
    var wrap = head.querySelector('.ti-head-actions');
    if(!wrap){ wrap = document.createElement('div'); wrap.className = 'ti-head-actions'; var allGood = head.querySelector('button'); if(allGood) wrap.appendChild(allGood); head.appendChild(wrap); }
    wrap.insertBefore(b, wrap.firstChild);
  }

  // ---------- the editor ----------
  var draft = [];
  function openEditor(){
    if(!isAdmin()) return;
    draft = TRUCK_CHECKS.map(function(c){ return { label: c.label, grounding: !!c.grounding }; });
    var opener = document.activeElement;
    var d = $('ti-checks-dlg');
    if(!d){ d = document.createElement('div'); d.id = 'ti-checks-dlg'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    d.innerHTML = '<div class="sa-dialog-card ti-ed-card" role="dialog" aria-modal="true" aria-labelledby="ti-ed-t"><div class="sa-dialog-head"><h5 id="ti-ed-t">Edit the pre-trip checklist</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>' +
      '<div class="sa-dialog-body"><p class="sa-help">Changes apply to the next truck inspection. Turn on <strong>Must pass</strong> for anything the truck can’t be driven without: if it isn’t checked, the truck goes out of service.</p>' +
      '<ul class="ti-ed-list" id="ti-ed-list"></ul>' +
      '<form class="ti-ed-add" id="ti-ed-add"><input class="field-input" id="ti-ed-new" maxlength="60" placeholder="Add a check, e.g. Ladder racks secure" autocomplete="off" aria-label="New check"><button type="submit" class="btn-secondary">' + ic('plus', 18) + ' Add</button></form>' +
      '<p class="sa-err" id="ti-ed-err" hidden></p>' +
      '<div class="sa-dialog-actions ti-ed-actions"><button type="button" class="ti-ed-reset" id="ti-ed-reset">Reset to the original six</button><span></span><button type="button" class="btn-secondary" data-x>Cancel</button><button type="button" class="btn-primary" id="ti-ed-save">Save checklist</button></div></div></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    $('ti-ed-add').onsubmit = function(e){
      e.preventDefault(); var i = $('ti-ed-new'), v = i.value.replace(/\s+/g, ' ').trim(); if(!v) return;
      if(draft.some(function(c){ return c.label.toLowerCase() === v.toLowerCase(); })){ err('“' + v + '” is already on the list.'); return; }
      if(draft.length >= MAX){ err('Up to ' + MAX + ' checks.'); return; }
      draft.push({ label: v.slice(0, 60), grounding: false }); i.value = ''; err(''); paint(); i.focus();
    };
    $('ti-ed-reset').onclick = async function(){ if(await hqConfirm('Put back the original six checks? Your edits in this window are lost.')){ draft = DEFAULTS.map(function(c){ return { label: c.label, grounding: c.grounding }; }); paint(); } };
    $('ti-ed-save').onclick = async function(){
      var items = clean(draft);
      if(!items.length){ err('Keep at least one check.'); return; }
      var btn = this; btn.disabled = true; btn.textContent = 'Saving…';
      try{ await HubDB.put('hub_content', KEY, { items: items }); apply(items); close(); if(window.pwShowToast) pwShowToast('✓ Checklist saved', 'green'); }
      catch(x){ err('Couldn’t save: ' + (x && x.message || x)); btn.disabled = false; btn.textContent = 'Save checklist'; }
    };
    paint();
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var f = $('ti-ed-new'); if(f) f.focus(); }, 50);
  }
  function err(m){ var e = $('ti-ed-err'); if(e){ e.textContent = m; e.hidden = !m; } }
  function paint(){
    var ul = $('ti-ed-list'); if(!ul) return;
    ul.innerHTML = draft.map(function(c, i){
      return '<li class="ti-ed-row' + (c.grounding ? ' is-must' : '') + '">' +
        '<span class="ti-ed-move"><button type="button" data-up="' + i + '" aria-label="Move ' + esc(c.label) + ' up"' + (i ? '' : ' disabled') + '>' + ic('chevron-left', 16) + '</button><button type="button" data-down="' + i + '" aria-label="Move ' + esc(c.label) + ' down"' + (i < draft.length - 1 ? '' : ' disabled') + '>' + ic('chevron-right', 16) + '</button></span>' +
        '<input class="field-input" data-label="' + i + '" maxlength="60" value="' + esc(c.label) + '" aria-label="Check ' + (i + 1) + '">' +
        '<label class="ti-ed-must"><input type="checkbox" data-must="' + i + '"' + (c.grounding ? ' checked' : '') + '><span>Must Pass</span></label>' +
        '<button type="button" class="ti-ed-del" data-del="' + i + '" aria-label="Remove ' + esc(c.label) + '">' + ic('trash', 18) + '</button></li>';
    }).join('') || '<li class="ti-ed-empty">No checks yet. Add one below.</li>';
    ul.querySelectorAll('[data-label]').forEach(function(inp){ inp.oninput = function(){ draft[+inp.getAttribute('data-label')].label = inp.value; }; });
    ul.querySelectorAll('[data-must]').forEach(function(cb){ cb.onchange = function(){ draft[+cb.getAttribute('data-must')].grounding = cb.checked; cb.closest('li').classList.toggle('is-must', cb.checked); }; });
    ul.querySelectorAll('[data-del]').forEach(function(b){ b.onclick = function(){ draft.splice(+b.getAttribute('data-del'), 1); paint(); }; });
    ul.querySelectorAll('[data-up]').forEach(function(b){ b.onclick = function(){ var i = +b.getAttribute('data-up'); var t = draft[i - 1]; draft[i - 1] = draft[i]; draft[i] = t; paint(); var f = ul.querySelector('[data-up="' + (i - 1) + '"]'); if(f && !f.disabled) f.focus(); }; });
    ul.querySelectorAll('[data-down]').forEach(function(b){ b.onclick = function(){ var i = +b.getAttribute('data-down'); var t = draft[i + 1]; draft[i + 1] = draft[i]; draft[i] = t; paint(); var f = ul.querySelector('[data-down="' + (i + 1) + '"]'); if(f && !f.disabled) f.focus(); }; });
  }
  // The same save with no screen attached (the React Trucks page uses it).
  window.hqTruckChecklist = {
    MAX: MAX, clean: clean,
    defaults: function(){ return DEFAULTS.map(function(c){ return { label: c.label, grounding: c.grounding }; }); },
    current: function(){ return (window.TRUCK_CHECKS || []).map(function(c){ return { label: c.label, grounding: !!c.grounding }; }); },
    save: async function(list){
      if(!isAdmin()){ var e0 = new Error('Only an admin can edit the checklist.'); e0.plain = true; throw e0; }
      var items = clean(list);
      if(!items.length){ var e1 = new Error('Keep at least one check.'); e1.plain = true; throw e1; }
      await HubDB.put('hub_content', KEY, { items: items }); apply(items);
      return items;
    }
  };
  window.hqTruckChecklistEdit = openEditor;

  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(load, 400); };
  if(window.authUser) setTimeout(load, 400);
})();
