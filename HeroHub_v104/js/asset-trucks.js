// Tools & Equipment: assign a tool to a truck (as well as to a person). An "Assign Truck" entry in hub_asset_events
// marks the tool On Truck with the truck's name (assetBuildInventory in js/app.js reads it); a Check Out or Check In
// takes it off the truck again. The truck list is every truck Hero HQ knows: the defaults, trucks people are assigned
// in the Team Directory, trucks from inspections, and any truck a tool is already on.
(function(){
  'use strict';
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }

  function truckNames(inv){
    var seen = {}, out = [];
    function add(t){ t = String(t || '').trim(); var k = t.toLowerCase(); if(!t || seen[k]) return; seen[k] = 1; out.push(t); }
    (window.TRUCK_DEFAULTS || ['Truck 1', 'Truck 2', 'Truck 3', 'Truck 4', 'Truck 5']).forEach(add);
    (window.empProfileData || []).forEach(function(p){ if(p) add(p.truck); });
    try{ ((typeof truckRows !== 'undefined' && truckRows) || []).forEach(function(x){ add(x.truck); }); }catch(e){}
    Object.keys(inv || {}).forEach(function(k){ if(inv[k].truck) add(inv[k].truck); });
    return out.sort(function(a, b){ return a.localeCompare(b, undefined, { numeric: true }); });
  }
  // Who drives each truck (Team Directory), shown beside the truck name.
  function drivers(){
    var m = {};
    (window.empProfileData || []).forEach(function(p){ if(p && p.truck && p.name){ var k = String(p.truck).trim().toLowerCase(); (m[k] = m[k] || []).push(String(p.name).trim()); } });
    return m;
  }

  // With no screen attached (the React Equipment page calls these): the truck list, who drives each, and the two saves.
  function base(item, tag){ return { tag: tag, asset: item.asset || '', category: item.category || 'Other', condition: item.condition || 'Good', date: assetToday(),
    lastService: item.lastService || '', nextService: item.nextService || '', serviceInterval: item.serviceInterval || '', hours: item.hours || '', ts: Date.now(), createdBy: assetCurrentUserName() }; }
  function plain(m){ var e = new Error(m); e.plain = true; return e; }
  function find(tag){
    if(typeof assetCanManageAssignments === 'function' && !assetCanManageAssignments()) throw plain('Only managers can assign tools to trucks.');
    var item = assetBuildInventory()[tag]; if(!item) throw plain('That tool wasn’t found. Refresh and try again.');
    return item;
  }
  window.assetTruckData = {
    names: function(){ return truckNames(assetBuildInventory()); },
    drivers: drivers,
    // Puts the tool on a truck. Returns the saved event.
    assign: async function(tag, truck, note){
      tag = String(tag || '').toUpperCase(); truck = String(truck || '').trim(); note = String(note || '').trim();
      var item = find(tag); if(!truck) throw plain('Pick a truck.');
      var e = Object.assign(base(item, tag), { id: 'asset-truck-' + Date.now(), type: 'Assign Truck', status: 'On Truck', truck: truck, employee: '',
        notes: note || ('Assigned to ' + truck + (item.status === 'Checked Out' && item.employee ? ' (checked in from ' + item.employee + ')' : '')) });
      await assetSaveEntry(e); return e;
    },
    // Takes it off its truck, back to Available.
    takeOff: async function(tag, note){
      tag = String(tag || '').toUpperCase(); note = String(note || '').trim();
      var item = find(tag), cur = item.truck || 'the truck';
      var e = Object.assign(base(item, tag), { id: 'asset-truck-' + Date.now(), type: 'Check In', status: 'Available', employee: '', truck: '', notes: 'Taken off ' + cur + (note ? ': ' + note : '') });
      await assetSaveEntry(e); return e;
    }
  };

  window.assetOpenTruckPanel = function(tag){
    if(typeof assetCanManageAssignments === 'function' && !assetCanManageAssignments()){ hhNotice('Only managers can assign tools to trucks.'); return; }
    tag = String(tag || '').toUpperCase();
    var inv = assetBuildInventory(), item = inv[tag]; if(!item){ hhNotice('That tool wasn’t found. Refresh and try again.'); return; }
    var names = truckNames(inv), who = drivers(), cur = item.status === 'On Truck' ? item.truck : '';
    var d = $('asset-truck-dialog');
    if(!d){ d = document.createElement('div'); d.id = 'asset-truck-dialog'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    var opener = document.activeElement;
    d.innerHTML = '<div class="sa-dialog-card at-card" role="dialog" aria-modal="true" aria-labelledby="at-t"><div class="sa-dialog-head"><h5 id="at-t">Assign to truck</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>'
      + '<form class="sa-dialog-body hq-event-form" novalidate>'
      + '<div class="at-tool"><span class="sa-avatar is-primary">' + ic('tool', 22) + '</span><div><strong>' + esc(item.asset || 'Unnamed tool') + '</strong><span>' + esc(tag) + ', ' + esc(item.category || 'Other')
        + (item.status === 'Checked Out' && item.employee ? ', out with ' + esc(item.employee) : cur ? ', on ' + esc(cur) : '') + '</span></div></div>'
      + '<fieldset class="at-trucks"><legend class="field-label">Which truck?</legend><div class="at-grid">'
        + names.map(function(t){ var dr = who[t.toLowerCase()];
            return '<label class="at-truck' + (t === cur ? ' is-current' : '') + '"><input type="radio" name="at-truck" value="' + esc(t) + '"' + (t === cur ? ' checked' : '') + '><span class="at-ic">' + ic('truck', 22) + '</span><strong>' + esc(t) + '</strong><small>' + (t === cur ? 'On it now' : dr ? esc(dr.join(', ')) : ' ') + '</small></label>'; }).join('')
        + '<label class="at-truck at-other"><input type="radio" name="at-truck" value="__other"><span class="at-ic">' + ic('plus', 20) + '</span><strong>Another truck</strong><small>Type its name</small></label>'
      + '</div><input class="field-input at-other-name" id="at-other" type="text" maxlength="40" placeholder="Truck name, e.g. Truck 6" hidden></fieldset>'
      + '<div class="field-row"><label class="field-label" for="at-note">Note <span class="up-opt">(optional)</span></label><input class="field-input" id="at-note" type="text" maxlength="160" placeholder="Where it rides, e.g. left side box"></div>'
      + (item.status === 'Checked Out' && item.employee ? '<p class="at-warn">' + ic('info', 16) + '<span>It’s checked out to ' + esc(item.employee) + '. Assigning it to a truck checks it back in from them.</span></p>' : '')
      + '<p class="up-err" id="at-err" role="alert" hidden></p>'
      + '<div class="sb-dialog-actions hq-event-actions">'
        + (cur ? '<button type="button" class="btn-secondary at-off" data-off>Take off ' + esc(cur) + '</button>' : '<button type="button" class="btn-secondary" data-x>Cancel</button>')
        + '<button type="submit" class="btn-primary" data-save>Assign to truck</button></div></form></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    d.querySelectorAll('input[name="at-truck"]').forEach(function(r){ r.onchange = function(){
      d.querySelectorAll('.at-truck').forEach(function(l){ l.classList.toggle('is-on', l.querySelector('input').checked); });
      var o = $('at-other'); o.hidden = r.value !== '__other' || !r.checked; if(!o.hidden) o.focus();
    }; });
    var busy = function(b, on, label){ if(!b) return; b.disabled = on; if(label) b.textContent = label; };
    var off = d.querySelector('[data-off]');
    if(off) off.onclick = async function(){
      busy(off, true, 'Saving…');
      try{
        await window.assetTruckData.takeOff(tag, $('at-note').value);
        close(); assetRenderAll(); hhNotice(tag + ' is off ' + cur + ' and back to Available.', 'success');
      }catch(e){ busy(off, false, 'Take off ' + cur); var er = $('at-err'); er.textContent = 'That didn’t save. Check your signal and try again.'; er.hidden = false; }
    };
    d.querySelector('form').onsubmit = async function(e){
      e.preventDefault();
      var er = $('at-err'); er.hidden = true;
      var pick = d.querySelector('input[name="at-truck"]:checked'), truck = pick ? pick.value : '';
      if(truck === '__other') truck = $('at-other').value.trim();
      if(!truck){ er.textContent = pick ? 'Type the truck’s name.' : 'Pick a truck.'; er.hidden = false; return; }
      if(truck === cur){ close(); return; }
      var btn = d.querySelector('[data-save]'); busy(btn, true, 'Saving…');
      var note = $('at-note').value.trim();
      try{
        await window.assetTruckData.assign(tag, truck, note);
        close(); assetRenderAll(); hhNotice(tag + ' is now on ' + truck + '.', 'success');
      }catch(ex){ busy(btn, false, 'Assign to truck'); er.textContent = 'That didn’t save. Check your signal and try again.'; er.hidden = false; }
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var f = d.querySelector('input[name="at-truck"]:checked') || d.querySelector('input[name="at-truck"]'); if(f) f.focus(); }, 60);
  };
})();
