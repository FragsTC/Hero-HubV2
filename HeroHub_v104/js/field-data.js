// Hero HQ field screens: shared data and drawings for Start / End Day, Tools & Equipment and Truck Inspections.
//
// Truck details (model, plate, pickup or van, in service or in the shop) are one admin-edited settings entry in
// hub_content (id "truck.fleet", data.trucks = [{name, model, plate, kind, active}]), like the pre-trip checklist
// ("truck.checklist"). Only admins may write hub_content (its RLS policy), so "Edit trucks" shows for admins.
// Until an admin saves a list, the trucks are the built-in Truck 1-5 plus any truck seen on an inspection, with no
// details. Everything else about a truck is worked out from records the app already keeps:
//   status today   - out of service (newest unresolved Out of Service inspection), in the shop (marked by an admin),
//                    on the road (a PW Hours Start today with no End after it), else in the yard;
//   last inspection, open issues - hub_truck_inspections;  engine hours - the newest PW Hours reading or inspection.
(function(){
  'use strict';
  var KEY = 'truck.fleet', MAX = 40;
  var fleet = null, fleetLoaded = false, live = false, listeners = [];

  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 20) : ''; }
  function norm(v){ return String(v || '').trim().toLowerCase(); }
  function num(v){ var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : NaN; }
  function role(){ return String((window.authUser || {}).role || '').toLowerCase(); }
  function isAdmin(){ return role() === 'admin'; }
  function today(){ return typeof assetToday === 'function' ? assetToday() : new Date().toISOString().split('T')[0]; }
  function tag(t){ return String(t || '').trim().toUpperCase(); }

  // ---------- formatting ----------
  function fmtH(n){ n = num(n); return isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—'; }
  function clock(ts){
    if(!ts) return '';
    var s = new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return s.replace(/\s?AM$/i, 'a').replace(/\s?PM$/i, 'p');
  }
  function shortDate(d){ return d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''; }
  function dateOf(ts){ var d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  // "Today 6:41a", "Dec 2", "Dec 2, 5:48p" (withTime)
  function when(date, ts, withTime){
    date = date || (ts ? dateOf(ts) : '');
    if(!date) return '';
    if(date === today()) return 'Today' + (ts ? ' ' + clock(ts) : '');
    return shortDate(date) + (withTime && ts ? ', ' + clock(ts) : '');
  }
  function first(name){ return String(name || '').trim().split(/\s+/)[0] || ''; }
  function initials(name){ return String(name || '?').trim().split(/\s+/).map(function(p){ return p.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?'; }

  // ---------- drawings ----------
  // Equipment category -> icon (js/icons.js).
  function catIcon(cat){
    var c = String(cat || '');
    if(/ladder/i.test(c)) return 'ladder';
    if(/water fed|pole/i.test(c)) return 'pole';
    if(/generator/i.test(c)) return 'generator';
    if(/hose|reel/i.test(c)) return 'hose';
    if(/squeegee|scrubber|belt|boab/i.test(c)) return 'squeegee';
    if(/gutter/i.test(c)) return 'gutter';
    if(/safety|harness/i.test(c)) return 'harness';
    if(/truck|vehicle/i.test(c)) return 'pickup';
    if(/drone/i.test(c)) return 'tool';
    if(/manual|document/i.test(c)) return 'document';
    if(/pressure|washer|surface/i.test(c)) return 'washer';
    return 'tool';
  }
  // A tool's icon from its category, falling back to its name ("Hose reel" filed under Pressure Washer is a hose).
  function itemIcon(item){
    var n = String((item && item.asset) || '');
    if(/ladder/i.test(n)) return 'ladder';
    if(/hose|reel/i.test(n)) return 'hose';
    if(/generator/i.test(n)) return 'generator';
    if(/squeegee/i.test(n)) return 'squeegee';
    if(/harness/i.test(n)) return 'harness';
    if(/\bpole\b/i.test(n)) return 'pole';
    return catIcon(item && item.category);
  }
  function truckNo(name){ var m = /(\d+)\s*$/.exec(String(name || '')); return m ? m[1] : String(name || '?').trim().charAt(0).toUpperCase(); }
  // Side view of a window-cleaning rig (tank and reel in the bed, ladder on the rack) or a van; unit number on the door.
  function truckArt(name, kind, w){
    w = w || 96; var h = Math.round(w * 30 / 64), n = esc(truckNo(name));
    var wheels = '<circle cx="14" cy="22.5" r="3.8"/><circle cx="50" cy="22.5" r="3.8"/><circle cx="14" cy="22.5" r="1.1" opacity=".5"/><circle cx="50" cy="22.5" r="1.1" opacity=".5"/>';
    var ground = '<path d="M2 27H62" opacity=".22" stroke-dasharray="2 3"/>', body, extra, label;
    if(kind === 'van'){
      body = 'M4 22.5V8Q4 5 7 5H44Q45.4 5 46.3 6L52.2 12.4L58.6 14Q60 14.4 60 16V21.5Q60 22.5 59 22.5H55.6A5.6 5.6 0 0 0 44.4 22.5H19.6A5.6 5.6 0 0 0 8.4 22.5Z';
      extra = '<path d="M42 7.6H44.2Q44.8 7.6 45.2 8.1L49.6 12.8H42Z" opacity=".5"/><path d="M41.5 6V20M24 6V20" opacity=".5"/><path d="M7 2H40M7 3.6H40" opacity=".5"/><path d="M11 2V3.6M17 2V3.6M23 2V3.6M29 2V3.6M35 2V3.6" opacity=".5"/>';
      label = '<text x="33" y="16.6" font-size="6.6" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="Inter, sans-serif">' + n + '</text>';
    } else {
      body = 'M4 22.5V15Q4 14 5 14H33V8Q33 6 35 6H46Q47.6 6 48.4 7.4L51.8 13.4L58.4 14.6Q60 14.9 60 16.5V21.5Q60 22.5 59 22.5H55.6A5.6 5.6 0 0 0 44.4 22.5H19.6A5.6 5.6 0 0 0 8.4 22.5Z';
      extra = '<path d="M35.5 8.4H45.4Q46 8.4 46.3 8.9L49 13.4H35.5Z" opacity=".5"/><rect x="7" y="9" width="13" height="5" rx="2" opacity=".5"/><circle cx="26.5" cy="11" r="2.8" opacity=".5"/><path d="M5 2.5H47M5 4.6H47" opacity=".5"/><path d="M10 2.5V4.6M16 2.5V4.6M22 2.5V4.6M28 2.5V4.6M34 2.5V4.6M40 2.5V4.6" opacity=".5"/><path d="M7 14V4.6M31 14V4.6" opacity=".5"/>';
      label = '<text x="39.6" y="20.4" font-size="5.8" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="Inter, sans-serif">' + n + '</text>';
    }
    return '<svg class="fd-truck-art" width="' + w + '" height="' + h + '" viewBox="0 0 64 30" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + ground +
      '<path d="' + body + '" fill="currentColor" fill-opacity=".1"/>' + extra + wheels + label + '</g></svg>';
  }

  // ---------- the fleet (hub_content truck.fleet) ----------
  function clean(list){
    var seen = {}, out = [];
    (Array.isArray(list) ? list : []).forEach(function(t){
      var name = String((t && t.name) || '').replace(/\s+/g, ' ').trim().slice(0, 40), k = name.toLowerCase();
      if(!name || seen[k]) return; seen[k] = 1;
      out.push({ name: name, model: String(t.model || '').trim().slice(0, 60), plate: String(t.plate || '').trim().toUpperCase().slice(0, 16),
        kind: t.kind === 'van' ? 'van' : 'pickup', active: t.active !== false });
    });
    return out.slice(0, MAX);
  }
  async function loadFleet(force){
    if(fleetLoaded && !force) return fleet;
    try{ var r = window.HubDB && HubDB.get ? await HubDB.get('hub_content', KEY) : null; fleet = r && Array.isArray(r.trucks) ? clean(r.trucks) : null; }
    catch(e){ fleet = fleet || null; }
    fleetLoaded = true;
    if(!live && window.HubDB && HubDB.subscribe){
      live = true;
      HubDB.subscribe('hub_content', function(p){
        var id = p && (p.new && p.new.id || p.old && p.old.id);
        if(id && id !== KEY) return;
        clearTimeout(loadFleet.t); loadFleet.t = setTimeout(function(){ loadFleet(true).then(notify); }, 300);
      });
    }
    return fleet;
  }
  function notify(){ listeners.slice().forEach(function(fn){ try{ fn(); }catch(e){ console.warn(e); } }); }
  function onChange(fn){ listeners.push(fn); }
  // Trucks in order. With a saved fleet: exactly those. Without: Truck 1-5 plus trucks seen on recent inspections.
  function trucks(insp){
    if(fleet && fleet.length) return fleet.slice();
    var seen = {}, out = [];
    function add(t){ t = String(t || '').trim(); var k = t.toLowerCase(); if(!t || seen[k]) return; seen[k] = 1; out.push({ name: t, model: '', plate: '', kind: 'pickup', active: true }); }
    (window.TRUCK_DEFAULTS || ['Truck 1', 'Truck 2', 'Truck 3', 'Truck 4', 'Truck 5']).forEach(add);
    (insp || []).slice().sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }).forEach(function(x){ add(x.truck); });
    return out;
  }
  function detail(name){
    var k = norm(name), hit = (fleet || []).filter(function(t){ return norm(t.name) === k; })[0];
    return hit || { name: String(name || ''), model: '', plate: '', kind: 'pickup', active: true };
  }
  function subtitle(d){ return [d.model, d.plate].filter(Boolean).join(', '); }

  // ---------- what's happening with a truck ----------
  function sameTruck(a, b){ return tag(a) === tag(b); }
  function inspFor(insp, name){ return (insp || []).filter(function(x){ return sameTruck(x.truck, name); }).sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }); }
  function issueList(x){
    // One line per failed check (with its note and photos when the inspection recorded them), else the note itself.
    var byLabel = {}; (x.issues || []).forEach(function(i){ if(i && i.label) byLabel[i.label] = i; });
    var out = (x.failedItems || []).map(function(l){
      var i = byLabel[l] || {};
      return { label: l, note: i.note || '', files: i.files || [], must: (x.groundingFailed || []).indexOf(l) >= 0, insp: x };
    });
    if(!out.length && String(x.notes || '').trim()) out.push({ label: '', note: String(x.notes).trim(), files: [], must: false, insp: x });
    return out;
  }
  function openIssues(insp, name){
    return inspFor(insp, name).filter(function(x){ return x.status === 'Needs Review' || x.status === 'Out of Service'; })
      .reduce(function(a, x){ return a.concat(issueList(x)); }, []);
  }
  function readings(pw, insp, name){
    var out = [];
    (pw || []).forEach(function(p){
      if(!sameTruck(p.truck, name)) return;
      var v = num(p.type === 'End' ? p.end : p.start);
      if(isFinite(v)) out.push({ value: v, ts: p.ts || 0, date: p.date, kind: p.type === 'End' ? 'End' : 'Start', who: p.employee || '' });
    });
    (insp || []).forEach(function(x){
      if(!sameTruck(x.truck, name)) return;
      var v = num(x.hours != null ? x.hours : x.odometer);
      if(isFinite(v) && !(x.source === 'myday')) out.push({ value: v, ts: x.ts || 0, date: x.date, kind: 'Inspection', who: x.employee || '' });
    });
    return out.sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); });
  }
  function openStart(pw, name){
    var t = today(), starts = (pw || []).filter(function(p){ return p.type === 'Start' && p.date === t && sameTruck(p.truck, name); }).sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); });
    var s = starts[starts.length - 1]; if(!s) return null;
    var ended = (pw || []).some(function(p){ return p.type === 'End' && p.date === t && sameTruck(p.truck, name) && (p.ts || 0) > (s.ts || 0); });
    return ended ? null : s;
  }
  function state(name, pw, insp){
    var d = detail(name), list = inspFor(insp, name), last = list[0] || null;
    // Out of service until a manager resolves it (a later passing inspection doesn't clear it): truckOutOfService() in app.js.
    var oos = (typeof truckOutOfService === 'function' ? truckOutOfService(insp || []) : list.filter(function(x){ return x.status === 'Out of Service'; }))
      .filter(function(x){ return sameTruck(x.truck, name); })[0] || null;
    var r = readings(pw, insp, name);
    return { name: name, detail: d, last: last, oos: oos, inactive: d.active === false, shop: !!oos || d.active === false,
      inUse: openStart(pw, name), hours: r[0] || null, readings: r, issues: openIssues(insp, name),
      inspectedToday: !!(last && last.date === today()) };
  }
  function lastResult(x){
    if(!x) return { dot: 'idle', text: 'No inspection yet' };
    var st = x.status || 'Complete';
    if(st === 'Out of Service') return { dot: 'bad', text: 'Failed' + ((x.groundingFailed || [])[0] ? ' ' + String(x.groundingFailed[0]).replace(/ (inspected|working|checked)$/i, '').toLowerCase() : '') };
    if(st === 'Needs Review'){ var n = (x.failedItems || []).length; return { dot: 'warn', text: n ? n + ' issue' + (n === 1 ? '' : 's') : 'Passed, 1 note' }; }
    if(st === 'Resolved') return { dot: 'ok', text: 'Resolved' };
    return { dot: 'ok', text: 'Passed' };
  }
  // The truck someone drives most: the one on most of their last 20 PW Hours starts (ties: the most recent).
  function usualTruck(pw, person){
    person = person || {};
    var mine = (pw || []).filter(function(p){
      if(p.type !== 'Start' || !p.truck) return false;
      if(p.staff_id && person.staff_id) return p.staff_id === person.staff_id;
      return norm(p.employee) === norm(person.employee);
    }).sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }).slice(0, 20);
    var count = {}, firstSeen = {};
    mine.forEach(function(p, i){ var k = tag(p.truck); count[k] = (count[k] || 0) + 1; if(firstSeen[k] === undefined) firstSeen[k] = { i: i, name: String(p.truck).trim() }; });
    var best = Object.keys(count).sort(function(a, b){ return (count[b] - count[a]) || (firstSeen[a].i - firstSeen[b].i); })[0];
    return best ? firstSeen[best].name : '';
  }

  // ---------- "Edit trucks" (admins) ----------
  var draft = [];
  function openEditor(seed){
    if(!isAdmin()){ if(window.hhNotice) hhNotice('Only an admin can edit the truck list.'); return; }
    draft = (seed || trucks([])).map(function(t){ return Object.assign({}, t); });
    var opener = document.activeElement;
    var d = document.getElementById('fd-fleet-dlg');
    if(!d){ d = document.createElement('div'); d.id = 'fd-fleet-dlg'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    d.innerHTML = '<div class="sa-dialog-card fd-fleet-card" role="dialog" aria-modal="true" aria-labelledby="fd-fleet-t"><div class="sa-dialog-head"><h5 id="fd-fleet-t">Edit trucks</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>' +
      '<div class="sa-dialog-body"><p class="sa-help">Model and plate show on Start my day and Truck Inspections. Turn off <strong>In service</strong> while a truck is in the shop: nobody can pick it until it’s back.</p>' +
      '<ul class="fd-fleet-list" id="fd-fleet-list"></ul>' +
      '<button type="button" class="btn-secondary fd-fleet-add" id="fd-fleet-add">' + ic('plus', 18) + ' Add a truck</button>' +
      '<p class="sa-err" id="fd-fleet-err" role="alert" hidden></p>' +
      '<div class="fo-dialog-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="button" class="btn-primary" id="fd-fleet-save">Save trucks</button></div></div></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    document.getElementById('fd-fleet-add').onclick = function(){
      if(draft.length >= MAX){ err('Up to ' + MAX + ' trucks.'); return; }
      var n = draft.length + 1; while(draft.some(function(t){ return norm(t.name) === 'truck ' + n; })) n++;
      draft.push({ name: 'Truck ' + n, model: '', plate: '', kind: 'pickup', active: true }); paint();
      var ins = d.querySelectorAll('[data-f="name"]'); if(ins.length) ins[ins.length - 1].focus();
    };
    document.getElementById('fd-fleet-save').onclick = async function(){
      var items = clean(draft);
      if(!items.length){ err('Keep at least one truck.'); return; }
      if(items.length < draft.filter(function(t){ return String(t.name || '').trim(); }).length){ err('Two trucks have the same name.'); return; }
      var btn = this; btn.disabled = true; btn.textContent = 'Saving…';
      try{ await HubDB.put('hub_content', KEY, { trucks: items }); fleet = items; fleetLoaded = true; close(); notify(); if(window.pwShowToast) pwShowToast('✓ Trucks saved', 'green'); }
      catch(x){ err('Couldn’t save: ' + (x && x.message || x)); btn.disabled = false; btn.textContent = 'Save trucks'; }
    };
    paint();
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var f = d.querySelector('[data-f="model"]'); if(f) f.focus(); }, 50);
  }
  // Saves the truck list with no screen attached (the React Trucks page uses it). A problem with the list throws an
  // error marked plain.
  async function saveFleet(list){
    function plain(m){ var e = new Error(m); e.plain = true; return e; }
    if(!isAdmin()) throw plain('Only an admin can edit the truck list.');
    var items = clean(list);
    if(!items.length) throw plain('Keep at least one truck.');
    if(items.length < (list || []).filter(function(t){ return String((t && t.name) || '').trim(); }).length) throw plain('Two trucks have the same name.');
    await HubDB.put('hub_content', KEY, { trucks: items }); fleet = items; fleetLoaded = true; notify();
    return items;
  }
  function err(m){ var e = document.getElementById('fd-fleet-err'); if(e){ e.textContent = m; e.hidden = !m; } }
  function paint(){
    var ul = document.getElementById('fd-fleet-list'); if(!ul) return;
    ul.innerHTML = draft.map(function(t, i){
      return '<li class="fd-fleet-row' + (t.active === false ? ' is-off' : '') + '"><span class="fd-fleet-art">' + truckArt(t.name, t.kind, 56) + '</span>' +
        '<div class="fd-fleet-fields"><label><span>Name</span><input class="field-input" data-f="name" data-i="' + i + '" maxlength="40" value="' + esc(t.name) + '"></label>' +
        '<label><span>Model</span><input class="field-input" data-f="model" data-i="' + i + '" maxlength="60" placeholder="2020 Ford F-250" value="' + esc(t.model) + '"></label>' +
        '<label><span>Plate</span><input class="field-input" data-f="plate" data-i="' + i + '" maxlength="16" placeholder="KHR-4471" value="' + esc(t.plate) + '"></label>' +
        '<label><span>Type</span><select class="field-input" data-f="kind" data-i="' + i + '"><option value="pickup"' + (t.kind !== 'van' ? ' selected' : '') + '>Pickup</option><option value="van"' + (t.kind === 'van' ? ' selected' : '') + '>Van</option></select></label></div>' +
        '<div class="fd-fleet-side"><label class="fd-fleet-on"><input type="checkbox" role="switch" data-f="active" data-i="' + i + '"' + (t.active !== false ? ' checked' : '') + '><span>In service</span></label>' +
        '<button type="button" class="m-icon-btn" data-del="' + i + '" aria-label="Remove ' + esc(t.name) + '">' + ic('trash', 18) + '</button></div></li>';
    }).join('') || '<li class="fd-fleet-empty">No trucks yet. Add one below.</li>';
    ul.querySelectorAll('[data-f]').forEach(function(el){
      var i = +el.getAttribute('data-i'), f = el.getAttribute('data-f');
      el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', function(){
        draft[i][f] = el.type === 'checkbox' ? el.checked : el.value;
        if(f === 'active') el.closest('li').classList.toggle('is-off', !el.checked);
        if(f === 'kind' || f === 'name'){ var a = el.closest('li').querySelector('.fd-fleet-art'); if(a) a.innerHTML = truckArt(draft[i].name, draft[i].kind, 56); }
      });
    });
    ul.querySelectorAll('[data-del]').forEach(function(b){ b.onclick = function(){ draft.splice(+b.getAttribute('data-del'), 1); paint(); }; });
  }

  // Width classes for a screen root (css/page-field.css): fd-lt900 hides side panels, fd-lt800 is the phone layout,
  // fd-lt520 the narrowest. From the root's own width, so the sidebar's space is accounted for.
  var ro = null;
  function sizeClasses(el){ var w = el.getBoundingClientRect().width; if(!w) return; [900, 800, 520].forEach(function(n){ el.classList.toggle('fd-lt' + n, w <= n); }); }
  function watch(el){
    if(!el || el.__fdWatch) return; el.__fdWatch = 1;
    el.classList.add('fd'); sizeClasses(el);
    if(window.ResizeObserver){ ro = ro || new ResizeObserver(function(list){ list.forEach(function(x){ sizeClasses(x.target); }); }); ro.observe(el); }
    else window.addEventListener('resize', function(){ sizeClasses(el); });
  }

  window.HQField = {
    watch: watch, sizeClasses: sizeClasses,
    esc: esc, ic: ic, num: num, norm: norm, fmtH: fmtH, clock: clock, when: when, shortDate: shortDate, dateOf: dateOf, first: first, initials: initials,
    catIcon: catIcon, itemIcon: itemIcon, truckArt: truckArt, truckNo: truckNo,
    loadFleet: loadFleet, onChange: onChange, trucks: trucks, detail: detail, subtitle: subtitle,
    state: state, lastResult: lastResult, readings: readings, openIssues: openIssues, issueList: issueList, usualTruck: usualTruck, inspFor: inspFor,
    canEditFleet: isAdmin, editFleet: openEditor, saveFleet: saveFleet, FLEET_MAX: MAX
  };
})();
