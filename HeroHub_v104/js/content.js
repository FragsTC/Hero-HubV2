// Hero HQ editable wording. Any element marked data-hq-text="key" shows the app's built-in text until an admin
// edits it; the edited text lives in hub_content (id = key, data.body) and reaches everyone live. Admins get a
// small Edit button on each block and a "Wording" list in the Admin Panel. Text is never treated as HTML:
// each line becomes a paragraph, lines starting "- " become bullets, and **like this** is bold.
(function(){
  'use strict';
  var LABELS = {
    'dash.subtitle': ['Dashboard', 'Welcome card subtitle'],
    'myday.intro': ['Start / End Day', 'Instructions'],
    'assets.rules': ['Tools & equipment', 'Tool rules'],
    'assets.checkout-note': ['Tools & equipment', 'Check-out note'],
    'assets.checkin-note': ['Tools & equipment', 'Check-in note'],
    'assets.supplies-intro': ['Tools & equipment', 'Supplies intro'],
    'truck.intro': ['Truck inspections', 'Instructions'],
    'timeoff.policy': ['Time Off', 'Policy note'],
    'heroclub.rec-intro': ['Dashboard', 'Shout outs intro']
  };
  var overrides = {}, loaded = false, unsub = null;
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 18) : ''; }
  function isAdmin(){ var u = window.authUser || {}; return String(u.role || '').toLowerCase() === 'admin'; }
  function editMode(){ try{ return localStorage.getItem('hq-wording-mode') === '1'; }catch(e){ return false; } }
  function els(key){ return document.querySelectorAll('[data-hq-text="' + key + '"]'); }

  function inline(t){ return esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); }
  function render(body, isInline){
    var lines = String(body || '').replace(/\r/g, '').split('\n');
    if(isInline) return inline(lines.filter(function(l){ return l.trim(); }).join(' '));
    var out = [], list = [];
    function flush(){ if(list.length){ out.push('<ul class="hq-text-list">' + list.map(function(l){ return '<li>' + inline(l) + '</li>'; }).join('') + '</ul>'); list = []; } }
    lines.forEach(function(l){
      var t = l.trim(); if(!t){ flush(); return; }
      var m = /^[-•*]\s+(.*)$/.exec(t);
      if(m) list.push(m[1]); else { flush(); out.push('<p>' + inline(t) + '</p>'); }
    });
    flush();
    return out.join('');
  }
  // Built-in HTML -> editable text (strong -> **bold**, li -> "- ", blocks and <br> -> new lines).
  function toText(node){
    var out = '';
    (function walk(n){
      n.childNodes.forEach(function(c){
        if(c.nodeType === 3){ out += c.nodeValue.replace(/\s+/g, ' '); return; }
        if(c.nodeType !== 1 || c.classList.contains('hq-text-edit')) return;
        var tag = c.tagName;
        if(tag === 'BR'){ out += '\n'; return; }
        if(tag === 'STRONG' || tag === 'B'){ out += '**' + c.textContent.trim() + '** '; return; }
        var block = /^(P|DIV|LI|UL|OL|H\d)$/.test(tag);
        if(block) out += '\n';
        if(tag === 'LI') out += '- ';
        walk(c);
        if(block) out += '\n';
      });
    })(node);
    return out.split('\n').map(function(l){ return l.replace(/\s+/g, ' ').replace(/\*\* +$/, '**').trim(); }).filter(function(l, i, a){ return l || (i > 0 && a[i - 1]); }).join('\n').trim();
  }

  function init(){
    document.querySelectorAll('[data-hq-text]').forEach(function(el){
      if(el.__hqDefault != null) return;
      var c = el.cloneNode(true); c.querySelectorAll('.hq-intro-got, .hq-text-edit').forEach(function(x){ x.remove(); });
      el.__hqDefault = c.innerHTML; el.__hqDefaultText = toText(c);
    });
  }
  function apply(){
    init();
    Object.keys(LABELS).forEach(function(key){
      els(key).forEach(function(el){
        var body = overrides[key], isIn = el.hasAttribute('data-hq-inline');
        var html = body != null ? render(body, isIn) : el.__hqDefault;
        if(el.__hqShown !== html){ el.innerHTML = html; el.__hqShown = html; }
        el.classList.toggle('hq-text-custom', body != null);
        var btn = el.querySelector(':scope > .hq-text-edit');
        if(isAdmin() && editMode()){
          if(!btn){ btn = document.createElement('button'); btn.type = 'button'; btn.className = 'hq-text-edit' + (isIn ? ' is-inline' : ''); btn.innerHTML = ic('pen-new', 14) + '<span>Edit</span>'; btn.setAttribute('aria-label', 'Edit this wording'); btn.onclick = function(e){ e.stopPropagation(); open(key); }; el.appendChild(btn); }
        }else if(btn) btn.remove();
      });
    });
    renderAdminList();
    try{ document.dispatchEvent(new CustomEvent('hq:wording-changed')); }catch(e){}
  }
  async function load(){
    if(!window.HubDB || !window.authUser) return;
    try{
      var map = await HubDB.getMap('hub_content'); overrides = {};
      Object.keys(map || {}).forEach(function(k){ var d = map[k]; if(LABELS[k] && d && typeof d.body === 'string') overrides[k] = d.body; });
      loaded = true; apply();
    }catch(e){ console.warn('Hero HQ: could not load edited wording', e); }
    if(!unsub && HubDB.subscribe) unsub = HubDB.subscribe('hub_content', function(){ clearTimeout(load.t); load.t = setTimeout(load, 300); });
  }

  function dlg(){
    var d = document.getElementById('hq-text-dlg');
    if(!d){
      d = document.createElement('div'); d.id = 'hq-text-dlg'; d.className = 'sa-dialog'; d.hidden = true;
      d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'hq-text-title');
      d.addEventListener('click', function(e){ if(e.target === d) close(); });
      d.addEventListener('keydown', function(e){ if(e.key === 'Escape') close(); });
      document.body.appendChild(d);
    }
    return d;
  }
  function close(){ var d = document.getElementById('hq-text-dlg'); if(d) d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); }
  function open(key){
    if(!isAdmin()) return;
    // The React Admin page (src/admin) has its own Edit sheet; the page's Edit buttons open it while it is on.
    if(window.hqWordingUI && window.hqWordingUI.open){ window.hqWordingUI.open(key); return; }
    init();
    var el = els(key)[0], lab = LABELS[key] || ['', key], isIn = el && el.hasAttribute('data-hq-inline');
    var cur = overrides[key] != null ? overrides[key] : (el ? el.__hqDefaultText : '');
    var d = dlg();
    d.innerHTML = '<div class="sa-dialog-card"><div class="sa-dialog-head"><h5 id="hq-text-title">Edit: ' + esc(lab[0]) + ', ' + esc(lab[1]) + '</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>'
      + '<div class="sa-dialog-body"><textarea class="field-input hq-text-area" rows="' + (isIn ? 2 : 9) + '" maxlength="' + (isIn ? 80 : 8000) + '">' + esc(cur) + '</textarea>'
      + '<p class="sa-help">' + (isIn ? 'One short line.' : 'Each new line is a paragraph. Start a line with <strong>- </strong> for a bullet. Wrap words in <strong>**two stars**</strong> to make them bold.') + ' Everyone sees the change right away.</p>'
      + '<div class="hq-text-preview-label">Preview</div><div class="hq-text-preview"></div>'
      + '<div class="hq-text-actions">' + (overrides[key] != null ? '<button type="button" class="btn-secondary" data-reset>Reset to original</button>' : '<span></span>') + '<button type="button" class="btn-primary" data-save>Save</button></div></div></div>';
    var ta = d.querySelector('textarea'), pv = d.querySelector('.hq-text-preview');
    var paint = function(){ pv.innerHTML = render(ta.value, isIn) || '<p class="m-muted">(empty)</p>'; };
    ta.oninput = paint; paint();
    d.querySelector('[data-x]').onclick = close;
    d.querySelector('[data-save]').onclick = async function(){
      var body = ta.value.replace(/\r/g, '').trim(); if(!body){ alert('Type some wording, or use Reset to original.'); return; }
      this.disabled = true;
      try{ await HubDB.put('hub_content', key, { body: body }); overrides[key] = body; apply(); close(); if(typeof pwShowToast === 'function') pwShowToast('✓ Wording saved', 'green'); }
      catch(e){ alert('Couldn’t save: ' + e.message); }
      this.disabled = false;
    };
    var rs = d.querySelector('[data-reset]');
    if(rs) rs.onclick = async function(){
      if(!await hqConfirm('Put the original wording back?', { ok: 'Put it back' })) return;
      try{ await HubDB.remove('hub_content', key); delete overrides[key]; apply(); close(); if(typeof pwShowToast === 'function') pwShowToast('✓ Original wording restored', 'green'); }
      catch(e){ alert('Couldn’t reset: ' + e.message); }
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ ta.focus(); }, 60);
  }

  // Admin Panel: every editable block in one list.
  function renderAdminList(){
    if(document.documentElement.classList.contains('hq-radmin')) return;   // the React Admin page lists them itself
    var host = document.getElementById('hq-wording-list');
    if(!host){
      var anchor = document.getElementById('admin-dashboard-section'); if(!anchor || !isAdmin()) return;
      var sec = document.createElement('div'); sec.className = 'form-section hq-wording'; sec.id = 'hq-wording';
      sec.innerHTML = '<div class="section-label">Wording</div><p class="sa-help">Change the instructions and rules people see. Each one shows the original until you edit it.</p><label class="hq-wording-mode"><span class="sb-switch-wrap"><input type="checkbox" id="hq-wording-toggle" onchange="hhWordingMode(this.checked)"> <span>Show Edit buttons on the pages too</span></span></label><div id="hq-wording-list"></div>';
      anchor.parentNode.insertBefore(sec, anchor.nextSibling);
      host = document.getElementById('hq-wording-list');
    }
    var sec2 = document.getElementById('hq-wording'); if(sec2) sec2.hidden = !isAdmin();
    var tg = document.getElementById('hq-wording-toggle'); if(tg) tg.checked = editMode();
    host.innerHTML = Object.keys(LABELS).map(function(k){
      var l = LABELS[k], custom = overrides[k] != null;
      return '<div class="hq-wording-row"><div><strong>' + esc(l[1]) + '</strong><span>' + esc(l[0]) + (custom ? ', <em>edited</em>' : ', original') + '</span></div><button type="button" class="btn-secondary" onclick="hhEditWording(\'' + k + '\')">' + ic('pen-new', 16) + '<span>Edit</span></button></div>';
    }).join('');
  }

  window.hhEditWording = open;
  // For the React Admin page: the list, the saved text and the saves. Read again on 'hq:wording-changed'.
  async function save(key, body){ body = String(body || '').replace(/\r/g, '').trim(); await HubDB.put('hub_content', key, { body: body }); overrides[key] = body; apply(); }
  async function reset(key){ await HubDB.remove('hub_content', key); delete overrides[key]; apply(); }
  window.hqWording = {
    labels: function(){ return Object.keys(LABELS).map(function(k){ return { key: k, page: LABELS[k][0], name: LABELS[k][1], custom: overrides[k] != null }; }); },
    text: function(key){ init(); var el = els(key)[0]; return overrides[key] != null ? overrides[key] : (el ? el.__hqDefaultText || '' : ''); },
    custom: function(key){ return overrides[key] != null; },
    inline: function(key){ var el = els(key)[0]; return !!(el && el.hasAttribute('data-hq-inline')); },
    // Safe HTML for the preview: every character of the text is escaped first.
    preview: function(body, isInline){ return render(body, isInline); },
    editMode: editMode,
    setEditMode: function(on){ window.hhWordingMode(on); },
    isAdmin: isAdmin,
    save: save,
    reset: reset
  };
  window.hhWordingMode = function(on){ try{ on ? localStorage.setItem('hq-wording-mode', '1') : localStorage.removeItem('hq-wording-mode'); }catch(e){} apply(); };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(load, 700); };
  if(window.authUser) setTimeout(load, 700);
})();
