// Hero HQ shout outs from anywhere: a small "Send a shout out" pop-up (dashboard Hero Feed, Team profiles, Hero Club),
// and the newest shout outs on the dashboard's Hero Feed card. Shout outs live in hub_recognition; the database
// notifies the teammate (bell + push) from data.to_id, or from an exact staff-name match on data.to.
(function(){
  'use strict';
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 20) : ''; }
  function me(){ return window.authUser || {}; }
  // Pop-up notes go through the shared snackbar (its timing and look); alert() only if it is missing.
  function note(msg, kind){ if(typeof window.hhSnack === 'function') window.hhSnack(msg, { kind: kind || 'ok' }); else if(kind === 'error') alert(msg); else if(typeof pwShowToast === 'function') pwShowToast(msg, 'green'); }
  function norm(s){ return String(s || '').trim().toLowerCase(); }
  async function staffList(){
    try{ return ((await HubDB.staffDirectory()) || []).filter(function(s){ return s.active && s.display_name && s.user_id !== me().uid; }); }
    catch(e){ return []; }
  }
  // Staff id for a typed name (exact, ignoring case), or '' when none or several match.
  async function idForName(name){
    var hits = (await staffList()).filter(function(s){ return norm(s.display_name) === norm(name); });
    return hits.length === 1 ? hits[0].user_id : '';
  }
  async function save(to, toId, reason){
    var id = Date.now() + '-' + Math.random().toString(36).slice(2);
    var payload = { id: id, to: to, to_id: toId || '', reason: reason, from: typeof assetCurrentUserName === 'function' ? assetCurrentUserName() : '',
      date: typeof assetToday === 'function' ? assetToday() : new Date().toISOString().slice(0, 10), ts: Date.now() };
    await HubDB.put('hub_recognition', id, payload);
    try{ window.hhV18RecognitionCache = null; }catch(e){}
    if(typeof hhV18LoadRecognition === 'function') hhV18LoadRecognition(true);
    note('Shout out sent to ' + to);
  }

  function dlg(){
    var d = document.getElementById('hq-shout');
    if(!d){
      d = document.createElement('div'); d.id = 'hq-shout'; d.className = 'sa-dialog'; d.hidden = true;
      d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'hq-shout-title');
      d.addEventListener('click', function(e){ if(e.target === d) close(); });
      d.addEventListener('keydown', function(e){ if(e.key === 'Escape') close(); });
      document.body.appendChild(d);
    }
    return d;
  }
  function close(){ var d = document.getElementById('hq-shout'); if(d) d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); }

  async function open(name){
    var d = dlg(), staff = await staffList(), pre = norm(name), found = false;
    var tv = !!(window.hqShopTv && window.hqShopTv.canUse());
    var opts = staff.map(function(s){ var sel = pre && norm(s.display_name) === pre; if(sel) found = true; return '<option value="' + esc(s.user_id) + '"' + (sel ? ' selected' : '') + '>' + esc(s.display_name) + '</option>'; });
    if(name && !found) opts.unshift('<option value="" data-name="' + esc(name) + '" selected>' + esc(name) + '</option>');
    d.innerHTML = '<div class="sa-dialog-card"><div class="sa-dialog-head"><h5 id="hq-shout-title">Send a shout out</h5><button type="button" class="m-icon-btn" aria-label="Close">' + ic('x', 22) + '</button></div>'
      + '<div class="sa-dialog-body"><p class="sa-dialog-lead">Call out a teammate who helped out, led a crew, worked safely or looked after a customer. They\u2019ll get a notification.</p>'
      + '<div class="field-row"><label class="field-label" for="hq-shout-to">Teammate <span class="sa-req">*</span></label><select class="field-input" id="hq-shout-to"><option value="">Choose a teammate\u2026</option>' + opts.join('') + '</select></div>'
      + '<div class="field-row"><label class="field-label" for="hq-shout-why">What did they do? <span class="sa-req">*</span></label><textarea class="field-input" id="hq-shout-why" rows="3" maxlength="400" placeholder="Stayed late to finish the Smith job and left it spotless"></textarea>'
      + (tv ? '<p class="stv-hint" id="hq-shout-tv-hint" hidden><span>' + esc(window.hqShopTv.hint) + '</span><em id="hq-shout-tv-n"></em></p>' : '') + '</div>'
      // Managers: also show it full screen on the shop TV (js/shop-tv.js; hub_tv_command needs a teammate from the list).
      + (tv ? '<div class="hq-shout-tv"><div><strong id="hq-shout-tv-l">Show on the shop TV</strong><span>Full screen on the TV for a few seconds</span></div><button type="button" role="switch" class="sb-switch" id="hq-shout-tv" aria-checked="false" aria-labelledby="hq-shout-tv-l"><span></span></button></div>' : '')
      + '<button type="button" class="btn-primary hq-shout-send">' + ic('star', 18) + '<span>Send shout out</span></button></div></div>';
    d.querySelector('.m-icon-btn').onclick = close;
    var sw = d.querySelector('#hq-shout-tv'), why = d.querySelector('#hq-shout-why');
    var tvOn = function(){ return !!(sw && sw.getAttribute('aria-checked') === 'true'); };
    var count = function(){ var n = d.querySelector('#hq-shout-tv-n'); if(n) n.textContent = why.value.length + '/' + window.hqShopTv.maxShout; };
    if(sw){
      sw.onclick = function(){
        var on = !tvOn(), max = window.hqShopTv.maxShout;
        sw.setAttribute('aria-checked', String(on)); sw.classList.toggle('is-on', on);
        why.maxLength = on ? max : 400;
        if(on && why.value.length > max) why.value = why.value.slice(0, max);
        d.querySelector('#hq-shout-tv-hint').hidden = !on; count();
      };
      why.addEventListener('input', count);
    }
    d.querySelector('.hq-shout-send').onclick = async function(){
      var sel = d.querySelector('#hq-shout-to'), opt = sel.options[sel.selectedIndex], why = d.querySelector('#hq-shout-why').value.trim();
      var to = opt && (opt.getAttribute('data-name') || (sel.value ? opt.textContent : ''));
      if(!to){ sel.focus(); note('Choose a teammate.', 'error'); return; }
      if(!why){ d.querySelector('#hq-shout-why').focus(); note('Say what they did.', 'error'); return; }
      var b = this; b.disabled = true;
      var toId = sel.value || await idForName(to), onTv = tvOn();
      try{ await save(to, toId, why); close(); }
      catch(e){ note('Couldn\u2019t send the shout out: ' + e.message, 'error'); b.disabled = false; return; }
      if(onTv){
        if(!toId) note('Shout out sent. It can\u2019t show on the TV: pick the teammate from the list.', 'error');
        else try{ await window.hqShopTv.sendShout(toId, why); note('Shout out sent to ' + to + ' and the shop TV'); }
        catch(e){ note('Shout out sent, but it couldn\u2019t show on the TV: ' + ((e && e.message) || 'try again'), 'error'); }
      }
      b.disabled = false;
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ var f = d.querySelector(name && (found || name) ? '#hq-shout-why' : '#hq-shout-to'); if(f) f.focus(); }, 60);
  }

  // Dashboard Hero Feed: the three newest shout outs, above the other company activity.
  function renderDash(data){
    var el = document.getElementById('hh-hero-shouts'); if(!el) return;
    var rows = Object.values(data || {}).filter(function(r){ return r && r.kind !== 'tech_of_month'; }).sort(function(a, b){ return (b.ts || 0) - (a.ts || 0); }).slice(0, 3);
    el.innerHTML = rows.map(function(r){
      return '<div class="hh-v23-feed-item good hq-shout-item"><span class="hq-shout-star">' + ic('star', 18) + '</span><div><strong>' + esc((r.from || 'A teammate') + ' \u2192 ' + (r.to || 'a teammate')) + '</strong><span>' + esc(r.reason || 'Great work') + '</span></div></div>';
    }).join('');
  }

  window.hhShoutOpen = open;
  window.hhShoutSave = save;
  window.hhShoutIdForName = idForName;
  window.hhShoutRenderDash = renderDash;
})();
