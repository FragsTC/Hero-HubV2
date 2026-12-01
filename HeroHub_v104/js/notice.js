// Hero HQ notices: every alert() becomes an in-app message in plain language. Technical errors are translated into
// what happened and what to do, with the original detail tucked under "Details". "Fill in…" messages also mark the
// empty required fields and move to the first one.
(function(){
  'use strict';
  var REWRITE = {
    'Please fill in all fields.': 'Pick who it’s for, a category and an amount above 0.',
    'Please enter employee and truck.': 'Add the truck and who’s inspecting before you submit.',
    'Asset not found.': 'That tool isn’t in the inventory. Check the tag, or add it with Add tool.',
    'Manager access required to assign tools.': 'Only managers can assign tools. Ask a manager to do it.',
    'Manager access required to edit assets.': 'Only managers can edit tools. Ask a manager to do it.',
    'Manager access required.': 'Only managers can do that.',
    'Name is required.': 'Add their name before saving.',
    'Select an asset first.': 'Pick a tool first.',
    'Select an employee profile.': 'Pick who the tool is for.',
    'Please enter a teammate and recognition note.': 'Add a teammate and what they did.',
    'Please fill in title and message.': 'Add a title and a message.',
    'Please enter a consumable item name.': 'Add the supply’s name.',
    'Could not remove this entry. Please check connection and try again.': 'Couldn’t remove that entry. Check your signal and try again.',
    'That file could not be opened.': 'That file couldn’t be opened. It may have been removed, or your sign-in expired. Refresh and try again.'
  };
  function friendly(detail){
    var d = String(detail || '');
    if(/failed to fetch|networkerror|network request failed|load failed|timeout|offline/i.test(d)) return 'No connection. Check your signal and try again.';
    if(/row-level security|permission denied|42501|not allowed|unauthori[sz]ed|403/i.test(d)) return 'You don’t have permission to do that. Ask a manager if it needs changing.';
    if(/jwt|token|session|expired|401/i.test(d)) return 'You were signed out. Sign in again and retry.';
    if(/duplicate key|already exists|23505/i.test(d)) return 'That already exists. Refresh to see the latest.';
    if(/too large|payload|maximum allowed size|file size/i.test(d)) return 'That file is too big. Try a smaller one (under 5 MB).';
    if(/mime|content type|not supported|invalid file/i.test(d)) return 'That type of file isn’t supported. Try a JPG, PNG or PDF.';
    if(/rate limit|429|too many/i.test(d)) return 'Too many tries in a row. Wait a minute and try again.';
    return 'Something went wrong. Try again in a moment.';
  }
  function classify(msg){
    if(/^(could\s?n’?t|could not|couldn't|error)/i.test(msg)) return 'error';
    if(/(enabled|sent|saved|added|updated|copied)[.!]?$/i.test(msg) && !/not/i.test(msg)) return 'success';
    if(/^(please|choose|say|select|type|add|pick|enter)\b|required|can’?'?t be negative|are lower than/i.test(msg)) return 'check';
    return 'info';
  }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  var ICON = {
    error: '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>',
    check: '<path d="M12 7v6M12 16.5v.5"/><path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    success: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.5 2.5L16 9.5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>'
  };
  var TITLE = { error: 'Couldn’t finish that', check: 'Almost there', success: 'Done', info: 'Heads up' };
  function host(){
    var h = document.getElementById('hq-notices');
    if(!h){ h = document.createElement('div'); h.id = 'hq-notices'; h.className = 'hq-notices'; document.body.appendChild(h); }
    return h;
  }
  // Mark empty required fields in the open dialog (or the current screen) and move to the first.
  function markEmpty(){
    var ae = document.activeElement, scope = (ae && ae !== document.body && ae.closest && ae.closest('form, dialog, .sa-dialog, .sb-dialog, .emp-profile-modal, .card, .m-card, .screen.active'))
      || document.querySelector('.screen.active') || document;
    var fields = [];
    scope.querySelectorAll('label').forEach(function(l){
      if(!/\*/.test(l.textContent)) return;
      var f = l.htmlFor ? document.getElementById(l.htmlFor) : (l.parentElement && l.parentElement.querySelector('input, select, textarea'));
      if(f) fields.push(f);
    });
    scope.querySelectorAll('[required], [aria-required="true"]').forEach(function(f){ fields.push(f); });
    var first = null;
    fields.forEach(function(f){
      if(!f.matches('input, select, textarea') || /^(hidden|checkbox|radio|button|submit)$/.test(f.type) || f.disabled || f.offsetParent === null || String(f.value || '').trim()) return;
      f.classList.add('is-invalid'); f.setAttribute('aria-invalid', 'true'); if(!first) first = f;
    });
    if(first){ try{ first.focus({ preventScroll: true }); first.scrollIntoView({ block: 'center', behavior: 'smooth' }); }catch(e){} }
  }
  document.addEventListener('input', function(e){ var t = e.target; if(t && t.classList && t.classList.contains('is-invalid') && String(t.value || '').trim()){ t.classList.remove('is-invalid'); t.removeAttribute('aria-invalid'); } }, true);
  document.addEventListener('change', function(e){ var t = e.target; if(t && t.classList && t.classList.contains('is-invalid') && String(t.value || '').trim()){ t.classList.remove('is-invalid'); t.removeAttribute('aria-invalid'); } }, true);

  window.hhNotice = function(message, kind){
    var raw = String(message == null ? '' : message), msg = REWRITE[raw] || raw, k = kind || classify(msg), title = TITLE[k], body = msg, detail = '';
    var m = /^(could\s?n’?t[^:]*|could not[^:]*|couldn't[^:]*):\s*([\s\S]+)$/i.exec(msg);
    if(m){ title = m[1].replace(/^could not/i, 'Couldn’t').replace(/^couldn't/i, 'Couldn’t'); detail = m[2]; body = friendly(detail); k = 'error'; }
    else if(k === 'error'){ title = msg.replace(/\.$/, ''); body = ''; }
    var h = host(), n = document.createElement('div');
    n.className = 'hq-notice is-' + k; n.setAttribute('role', k === 'error' ? 'alert' : 'status');
    n.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[k] + '</svg>'
      + '<div class="hq-notice-text"><strong>' + esc(title) + '</strong>' + (body && body !== title ? '<span>' + esc(body) + '</span>' : '')
      + (detail ? '<details><summary>Details</summary><code>' + esc(detail) + '</code></details>' : '') + '</div>'
      + '<button type="button" class="hq-notice-x" aria-label="Dismiss">×</button>';
    var close = function(){ n.classList.add('is-out'); setTimeout(function(){ n.remove(); }, 200); };
    n.querySelector('.hq-notice-x').onclick = close;
    h.appendChild(n);
    while(h.children.length > 3) h.firstChild.remove();
    var ms = { error: 9000, check: 6000, success: 3500, info: 6000 }[k], t = setTimeout(close, ms);
    n.addEventListener('mouseenter', function(){ clearTimeout(t); });
    n.addEventListener('focusin', function(){ clearTimeout(t); });
    if(k === 'check') markEmpty();
  };
  window.alert = function(m){ window.hhNotice(m); };
})();
