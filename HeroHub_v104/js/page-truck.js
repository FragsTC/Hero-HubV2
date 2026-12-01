// Hero HQ Truck Inspections, simplified: one card instead of a 3-step wizard. Truck (with quick picks of recent
// trucks), the checklist as big tap tiles, notes, a live result line, Submit. Who/when sit in a small "Inspector"
// line. History is folded away for field staff and open for managers. Saving still goes through truckSubmitInspection.
(function(){
  'use strict';
  function $(id){ return document.getElementById(id); }
  function outcome(){
    var oc = $('ti-outcome'); if(!oc || typeof truckInspectionOutcome !== 'function') return;
    oc.innerHTML = truckOutcomeHtml(truckInspectionOutcome(truckChecked('.ti-check'), ($('ti-notes') || {}).value));
    var n = truckChecked('.ti-check').length, t = document.querySelectorAll('.ti-check').length, c = $('ti-count');
    if(c) c.textContent = n + ' of ' + t + ' checked';
  }
  function setup(){
    var root = $('ti-stepper'); if(!root || root.classList.contains('ti-simple')) return;
    root.classList.add('ti-simple');
    root.querySelectorAll('[data-pane]').forEach(function(p){ p.hidden = false; });
    // Who/when: a one-line summary, editable under a disclosure.
    var pane1 = root.querySelector('[data-pane="1"]'), rows = pane1 ? pane1.querySelectorAll('.row2') : [];
    if(rows.length === 2){
      var title = pane1.querySelector('.sa-card-title'); if(title) title.textContent = 'Inspect a truck';
      var odo = $('ti-odo').closest('.field-row'), truck = $('ti-truck').closest('.field-row');
      var top = document.createElement('div'); top.className = 'row2 ti-top'; top.appendChild(truck); top.appendChild(odo);
      var chips = document.createElement('div'); chips.className = 'ti-chips'; chips.id = 'ti-truck-chips'; truck.appendChild(chips);
      var hint = document.createElement('p'); hint.className = 'sa-help ti-swap'; hint.textContent = 'Using a different truck today? Tap another one or type it in.'; truck.appendChild(hint);
      var who = document.createElement('details'); who.className = 'ti-who';
      who.innerHTML = '<summary><span id="ti-who-line">Inspector</span><em>Change</em></summary>';
      var wrap = document.createElement('div'); wrap.className = 'row2';
      wrap.appendChild($('ti-employee').closest('.field-row')); wrap.appendChild($('ti-date').closest('.field-row'));
      who.appendChild(wrap);
      rows[0].remove(); rows[1].remove();
      pane1.appendChild(who); pane1.insertBefore(top, who);
      $('ti-odo').placeholder = 'Optional';
    }
    var p2 = root.querySelector('[data-pane="2"] .sa-card-title'); if(p2) p2.innerHTML = 'Checklist <small id="ti-count"></small>';
    var p3 = root.querySelector('[data-pane="3"] .sa-card-title'); if(p3) p3.textContent = 'Anything to report?';
    root.addEventListener('change', function(e){ if(e.target.classList && e.target.classList.contains('ti-check')) outcome(); });
    var notes = $('ti-notes'); if(notes) notes.addEventListener('input', outcome);
    ['ti-employee', 'ti-date'].forEach(function(id){ var f = $(id); if(f) f.addEventListener('input', whoLine); f && f.addEventListener('change', whoLine); });
    whoLine(); outcome();
  }
  function whoLine(){
    var l = $('ti-who-line'); if(!l) return;
    var d = ($('ti-date') || {}).value, name = (($('ti-employee') || {}).value || '').trim() || 'Pick who';
    var when = d ? (d === assetToday() ? 'Today' : new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : 'Today';
    l.innerHTML = 'Inspector: <b>' + assetHtml(name) + '</b> · ' + when;
  }
  // The truck a person used most recently (trucks go home with their drivers).
  window.hhMyLastTruck = function(staffId, name){
    var u = window.authUser || {}; staffId = staffId || u.uid; name = String(name || u.username || '').toLowerCase();
    var rows = (typeof truckRows !== 'undefined' && truckRows) || [];
    for(var i = 0; i < rows.length; i++){ var x = rows[i]; if((staffId && x.staff_id === staffId) || (!x.staff_id && name && String(x.employee || '').toLowerCase() === name)) return String(x.truck || '').trim(); }
    return '';
  };
  // The person's assigned truck (Team Directory), else the truck they used last.
  window.hhMyTruck = function(staffId, name){
    var u = window.authUser || {}; staffId = staffId || u.uid; var n = String(name || u.username || '').trim().toLowerCase();
    var rows = window.empProfileData || [], p = null;
    for(var i = 0; i < rows.length && !p; i++){ var x = rows[i]; if(x && x.truck && ((staffId && (x.staffId === staffId || x.id === 'login-' + staffId)) || (n && String(x.name || '').trim().toLowerCase() === n))) p = x; }
    return p ? { truck: String(p.truck).trim(), assigned: true } : { truck: window.hhMyLastTruck(staffId, name), assigned: false };
  };
  window.hhFillTruckList = function(){
    var dl = document.getElementById('hq-truck-list'); if(!dl) return;
    var seen = {}, names = [];
    ((typeof truckRows !== 'undefined' && truckRows) || []).forEach(function(x){ var t = String(x.truck || '').trim(); if(t && !seen[t.toLowerCase()]){ seen[t.toLowerCase()] = 1; names.push(t); } });
    (window.empProfileData || []).forEach(function(x){ var t = String(x.truck || '').trim(); if(t && !seen[t.toLowerCase()]){ seen[t.toLowerCase()] = 1; names.push(t); } });
    dl.innerHTML = names.sort().map(function(t){ return '<option value="' + assetHtml(t) + '">'; }).join('');
  };
  function chips(){
    var box = $('ti-truck-chips'); if(!box || typeof truckRows === 'undefined') return;
    var my = window.hhMyTruck(), mine = my.truck, seen = {}, list = [];
    if(mine){ seen[mine.toLowerCase()] = 1; list.push(mine); }
    truckRows.forEach(function(x){ var t = String(x.truck || '').trim(); if(t && !seen[t.toLowerCase()] && list.length < 5){ seen[t.toLowerCase()] = 1; list.push(t); } });
    var f = $('ti-truck'); if(f && !f.value && mine) f.value = mine;
    box.innerHTML = list.map(function(t){ var my = t === mine; return '<button type="button" class="ti-chip' + (f && f.value === t ? ' on' : '') + '" data-t="' + assetHtml(t) + '">' + (my ? '<b>' + (window.hhMyTruck().assigned ? 'Your truck' : 'Last used') + '</b> \u00b7 ' : '') + assetHtml(t) + '</button>'; }).join('');
    box.querySelectorAll('.ti-chip').forEach(function(b){ b.onclick = function(){ $('ti-truck').value = b.getAttribute('data-t'); box.querySelectorAll('.ti-chip').forEach(function(x){ x.classList.toggle('on', x === b); }); }; });
  }
  // No more steps: keep every part visible and the Submit button showing.
  window.truckStep = function(){ setup(); var s = $('ti-submit'); if(s) s.hidden = false; outcome(); whoLine(); };
  window.truckNewInspection = function(){ window.truckStep(); var el = $('ti-stepper'); if(el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  var render = window.truckRenderInspections;
  window.truckRenderInspections = function(){
    render.apply(this, arguments); chips();
    var h = $('ti-history'), c = $('ti-history-count');
    if(c) c.textContent = truckRows.length ? truckRows.length + ' total' : '';
    if(h && !h.__init){ h.__init = 1; if(assetCanManageAssignments()) h.open = true; }
  };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ window.truckStep(); }); else window.truckStep();
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(function(){ whoLine(); var h = $('ti-history'); if(h && assetCanManageAssignments()) h.open = true; }, 800); };
})();
