// Hero HQ shared parts (8.48.0): confirm dialog, help hints, copy button,
// action menu, tags input, swipe to act, quantity stepper, password meter.
// Each part is plain DOM and follows the calm motion rules in css/hq-ui.css.
(function(){
  'use strict';
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n, s){ return typeof window.hhIcon === 'function' ? window.hhIcon(n, s || 22) : ''; }

  // ---------- confirm dialog ----------
  // hqConfirm(message, { title, ok, cancel, danger }) -> Promise<boolean>
  // The first line of message becomes the title when no title is given.
  var DANGER = /\b(delete|remove|turn off|leave|archive|discard)\b/i;
  window.hqConfirm = function(message, o){
    o = o || {};
    var msg = String(message == null ? '' : message), title = o.title, body = msg;
    if(!title){
      var parts = msg.split(/\n\s*\n/); title = parts.shift(); body = parts.join('\n\n');
      // One long paragraph: the first sentence is the title, the rest sits under it.
      var m = /^(.{8,120}?[?.!])\s+([\s\S]+)$/.exec(title);
      if(m){ title = m[1]; body = m[2] + (body ? '\n\n' + body : ''); }
    }
    var danger = o.danger != null ? !!o.danger : DANGER.test(title);
    var okLabel = o.ok || (danger ? (title.match(DANGER) || ['OK'])[0].replace(/^./, function(c){ return c.toUpperCase(); }) : 'OK');
    return new Promise(function(resolve){
      var back = document.activeElement;
      var scrim = document.createElement('div');
      scrim.className = 'hq-dlg-scrim';
      scrim.innerHTML = '<div class="hq-dlg' + (danger ? ' is-danger' : '') + '" role="alertdialog" aria-modal="true" aria-labelledby="hq-dlg-t" aria-describedby="hq-dlg-p">'
        + '<div class="hq-dlg-ic" aria-hidden="true">' + icon(danger ? 'alert-triangle' : 'info', 22) + '</div>'
        + '<h3 id="hq-dlg-t">' + esc(title) + '</h3>' + (body ? '<p id="hq-dlg-p">' + esc(body) + '</p>' : '')
        + '<div class="hq-dlg-b"><button type="button" class="btn-secondary hq-dlg-no">' + esc(o.cancel || 'Cancel') + '</button>'
        + '<button type="button" class="btn-primary hq-dlg-ok">' + esc(okLabel) + '</button></div></div>';
      var done = false;
      function close(v){
        if(done) return; done = true;
        document.removeEventListener('keydown', key, true);
        scrim.classList.add('is-out');
        setTimeout(function(){ scrim.remove(); try{ if(back && back.focus) back.focus(); }catch(e){} }, 120);
        resolve(v);
      }
      function key(e){
        if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(false); }
        else if(e.key === 'Tab'){
          var f = scrim.querySelectorAll('button'), a = f[0], z = f[f.length - 1];
          if(e.shiftKey && document.activeElement === a){ e.preventDefault(); z.focus(); }
          else if(!e.shiftKey && document.activeElement === z){ e.preventDefault(); a.focus(); }
        }
      }
      scrim.addEventListener('click', function(e){ if(e.target === scrim) close(false); });
      scrim.querySelector('.hq-dlg-no').onclick = function(){ close(false); };
      scrim.querySelector('.hq-dlg-ok').onclick = function(){ close(true); };
      document.addEventListener('keydown', key, true);
      document.body.appendChild(scrim);
      // Danger: focus Cancel so Enter never deletes by accident.
      (danger ? scrim.querySelector('.hq-dlg-no') : scrim.querySelector('.hq-dlg-ok')).focus();
    });
  };

  // ---------- help hints: any element with data-tip ----------
  var tip = null, tipFor = null, tipTimer = null;
  function showTip(el){
    var text = el.getAttribute('data-tip'); if(!text) return;
    if(!tip){ tip = document.createElement('div'); tip.className = 'hq-tip'; tip.setAttribute('role', 'tooltip'); tip.id = 'hq-tip'; document.body.appendChild(tip); }
    tip.textContent = text; tipFor = el; el.setAttribute('aria-describedby', 'hq-tip');
    var r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    var x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    var y = r.top - h - 8; if(y < 8) y = r.bottom + 8;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    tip.classList.add('is-on');
  }
  function hideTip(){ clearTimeout(tipTimer); if(tip) tip.classList.remove('is-on'); if(tipFor){ tipFor.removeAttribute('aria-describedby'); tipFor = null; } }
  document.addEventListener('mouseover', function(e){
    var el = e.target.closest && e.target.closest('[data-tip]');
    if(el === tipFor) return; hideTip();
    if(el){ tipTimer = setTimeout(function(){ showTip(el); }, 350); }
  });
  document.addEventListener('focusin', function(e){ var el = e.target.closest && e.target.closest('[data-tip]'); hideTip(); if(el && el.matches(':focus-visible')) showTip(el); });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('scroll', hideTip, true);
  // Touch: a tap on a help button shows its hint for a few seconds.
  document.addEventListener('click', function(e){
    var el = e.target.closest && e.target.closest('.hq-help[data-tip]');
    if(!el) return; e.preventDefault(); showTip(el); clearTimeout(tipTimer); tipTimer = setTimeout(hideTip, 3500);
  });
  window.hqHelp = function(text){ return '<button type="button" class="hq-help" data-tip="' + esc(text) + '" aria-label="' + esc(text) + '">?</button>'; };

  // ---------- copy button: data-copy="text" ----------
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-copy]');
    if(!b) return;
    var text = b.getAttribute('data-copy');
    var ok = function(){
      var label = b.getAttribute('data-copy-label') || b.textContent;
      if(!b.hasAttribute('data-copy-label')) b.setAttribute('data-copy-label', label);
      b.classList.add('hq-copied'); b.textContent = 'Copied';
      clearTimeout(b._hqT); b._hqT = setTimeout(function(){ b.classList.remove('hq-copied'); b.textContent = b.getAttribute('data-copy-label'); }, 1600);
    };
    try{ if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function(){}); }catch(err){}
    ok();
  });

  // ---------- action menu ----------
  // hqMenu(anchorEl, [{ label, icon, danger, run }, '-' ...])
  var openMenu = null;
  function closeMenu(){ if(!openMenu) return; var m = openMenu; openMenu = null; m.el.remove(); document.removeEventListener('mousedown', m.out, true); document.removeEventListener('keydown', m.key, true); try{ m.anchor.setAttribute('aria-expanded', 'false'); m.anchor.focus(); }catch(e){} }
  window.hqMenu = function(anchor, items){
    if(openMenu && openMenu.anchor === anchor){ closeMenu(); return; }
    closeMenu();
    var el = document.createElement('div'); el.className = 'hq-menu'; el.setAttribute('role', 'menu');
    (items || []).forEach(function(it){
      if(it === '-'){ el.appendChild(document.createElement('hr')); return; }
      var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem');
      if(it.danger) b.className = 'is-danger';
      b.innerHTML = (it.icon ? icon(it.icon, 18) : '') + '<span>' + esc(it.label) + '</span>';
      b.onclick = function(){ closeMenu(); try{ if(it.run) it.run(); }catch(e){ if(window.console) console.error(e); } };
      el.appendChild(b);
    });
    document.body.appendChild(el);
    var r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    var x = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)), y = r.bottom + 6;
    if(y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 6);
    el.style.left = x + 'px'; el.style.top = y + 'px';
    var btns = function(){ return Array.prototype.slice.call(el.querySelectorAll('button')); };
    var m = { el: el, anchor: anchor,
      out: function(e){ if(!el.contains(e.target) && !anchor.contains(e.target)) closeMenu(); },
      key: function(e){
        var bs = btns(), i = bs.indexOf(document.activeElement);
        if(e.key === 'Escape'){ e.preventDefault(); closeMenu(); }
        else if(e.key === 'ArrowDown'){ e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
        else if(e.key === 'ArrowUp'){ e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
        else if(e.key === 'Tab'){ closeMenu(); }
      } };
    openMenu = m; anchor.setAttribute('aria-haspopup', 'menu'); anchor.setAttribute('aria-expanded', 'true');
    document.addEventListener('mousedown', m.out, true); document.addEventListener('keydown', m.key, true);
    var first = btns()[0]; if(first) first.focus();
  };
  window.addEventListener('resize', closeMenu);

  // ---------- tags input ----------
  // hqTags(container, { value: [], placeholder, suggest: [], onChange(list) }) -> { get(), set(list) }
  window.hqTags = function(box, o){
    o = o || {}; var list = (o.value || []).slice();
    box.classList.add('hq-tags'); box.innerHTML = '';
    var input = document.createElement('input'); input.type = 'text'; input.placeholder = o.placeholder || 'Add a tag'; input.setAttribute('aria-label', o.placeholder || 'Add a tag');
    if(o.suggest && o.suggest.length){ var dl = document.createElement('datalist'); dl.id = 'hq-tags-' + Math.random().toString(36).slice(2, 8); dl.innerHTML = o.suggest.map(function(s){ return '<option value="' + esc(s) + '">'; }).join(''); box.appendChild(dl); input.setAttribute('list', dl.id); }
    function paint(){
      Array.prototype.slice.call(box.querySelectorAll('.hq-tag')).forEach(function(t){ t.remove(); });
      list.forEach(function(t, i){
        var s = document.createElement('span'); s.className = 'hq-tag';
        s.innerHTML = esc(t) + '<button type="button" aria-label="Remove ' + esc(t) + '">×</button>';
        s.querySelector('button').onclick = function(e){ e.stopPropagation(); list.splice(i, 1); paint(); change(); input.focus(); };
        box.insertBefore(s, input);
      });
    }
    function change(){ if(o.onChange) try{ o.onChange(list.slice()); }catch(e){} }
    function add(v){ v = String(v || '').trim().replace(/,$/, ''); if(!v) return; if(list.some(function(x){ return x.toLowerCase() === v.toLowerCase(); })) return; list.push(v); paint(); change(); }
    input.addEventListener('keydown', function(e){
      if(e.key === 'Enter' || e.key === ','){ e.preventDefault(); add(input.value); input.value = ''; }
      else if(e.key === 'Backspace' && !input.value && list.length){ list.pop(); paint(); change(); }
    });
    input.addEventListener('blur', function(){ if(input.value.trim()){ add(input.value); input.value = ''; } });
    box.addEventListener('click', function(e){ if(e.target === box) input.focus(); });
    box.appendChild(input); paint();
    return { get: function(){ return list.slice(); }, set: function(v){ list = (v || []).slice(); paint(); }, input: input };
  };

  // ---------- swipe to act ----------
  // hqSwipe(rowEl, { right: { label, color, run }, left: { label, color, run } })
  // Swipe past 35% of the row to act. Buttons stay in the row for mouse and keyboard.
  window.hqSwipe = function(row, o){
    if(!row || row._hqSwipe || !('ontouchstart' in window)) return;
    row._hqSwipe = true;
    var face = document.createElement('div'); face.className = 'hq-swipe-face';
    while(row.firstChild) face.appendChild(row.firstChild);
    var under = document.createElement('div'); under.className = 'hq-swipe-under'; under.setAttribute('aria-hidden', 'true');
    under.innerHTML = '<span class="is-r">' + esc(o.right ? o.right.label : '') + '</span><span class="is-l">' + esc(o.left ? o.left.label : '') + '</span>';
    row.classList.add('hq-swipe'); row.appendChild(under); row.appendChild(face);
    var x0 = 0, y0 = 0, dx = 0, on = false, locked = null;
    row.addEventListener('touchstart', function(e){ var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; dx = 0; on = true; locked = null; }, { passive: true });
    row.addEventListener('touchmove', function(e){
      if(!on) return; var t = e.touches[0], mx = t.clientX - x0, my = t.clientY - y0;
      if(locked === null){ if(Math.abs(mx) < 8 && Math.abs(my) < 8) return; locked = Math.abs(mx) > Math.abs(my); }
      if(!locked) { on = false; return; }
      if((mx > 0 && !o.right) || (mx < 0 && !o.left)) mx = mx / 4;
      dx = mx; row.classList.add('is-drag');
      face.style.transform = 'translateX(' + dx + 'px)';
      var side = dx > 0 ? o.right : o.left, w = row.offsetWidth;
      under.style.background = side ? side.color : 'transparent';
      under.querySelector('.is-r').style.opacity = dx > 0 ? Math.min(1, dx / (w * .35)) : 0;
      under.querySelector('.is-l').style.opacity = dx < 0 ? Math.min(1, -dx / (w * .35)) : 0;
    }, { passive: true });
    row.addEventListener('touchend', function(){
      if(!on && !locked) return; on = false; row.classList.remove('is-drag');
      var w = row.offsetWidth, side = dx > 0 ? o.right : o.left;
      if(side && Math.abs(dx) > w * .35){
        face.style.transform = 'translateX(' + (dx > 0 ? w : -w) + 'px)';
        setTimeout(function(){ try{ side.run(); }catch(e){ if(window.console) console.error(e); } face.style.transform = ''; }, 200);
      } else { face.style.transform = ''; }
      dx = 0;
    });
  };

  // ---------- quantity stepper ----------
  // hqQty(inputEl, { min, max }) wraps a number input with - and + buttons.
  window.hqQty = function(input, o){
    if(!input || input._hqQty) return; input._hqQty = true; o = o || {};
    var min = o.min != null ? o.min : (input.min !== '' ? +input.min : 0), max = o.max != null ? o.max : (input.max !== '' ? +input.max : 99);
    var wrap = document.createElement('span'); wrap.className = 'hq-qty';
    input.parentNode.insertBefore(wrap, input);
    var minus = document.createElement('button'), plus = document.createElement('button');
    minus.type = plus.type = 'button'; minus.textContent = '−'; plus.textContent = '+';
    minus.setAttribute('aria-label', 'Less'); plus.setAttribute('aria-label', 'More');
    wrap.appendChild(minus); wrap.appendChild(input); wrap.appendChild(plus);
    input.setAttribute('inputmode', 'numeric');
    function v(){ var n = parseInt(input.value, 10); return isNaN(n) ? min : n; }
    function sync(){ minus.disabled = v() <= min; plus.disabled = v() >= max; }
    function set(n){ input.value = Math.max(min, Math.min(max, n)); sync(); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); }
    minus.onclick = function(){ set(v() - 1); }; plus.onclick = function(){ set(v() + 1); };
    input.addEventListener('input', sync); sync();
  };

  // ---------- password strength ----------
  // hqPwMeter(inputEl) adds a four-step bar and the rules under a new-password field.
  window.hqPwMeter = function(input){
    if(!input || input._hqPw) return; input._hqPw = true;
    var box = document.createElement('div'); box.className = 'hq-pw'; box.setAttribute('aria-live', 'polite');
    box.innerHTML = '<div class="hq-pw-bar" aria-hidden="true"><i></i><i></i><i></i><i></i></div><ul>'
      + '<li data-r="len">8 or more characters</li><li data-r="num">A number</li><li data-r="case">Upper and lower case</li><li data-r="sym">A symbol</li></ul>';
    input.insertAdjacentElement('afterend', box);
    function score(){
      var s = input.value || '', r = { len: s.length >= 8, num: /\d/.test(s), 'case': /[a-z]/.test(s) && /[A-Z]/.test(s), sym: /[^A-Za-z0-9]/.test(s) };
      var n = 0; Object.keys(r).forEach(function(k){ var li = box.querySelector('[data-r="' + k + '"]'); li.classList.toggle('ok', r[k]); if(r[k]) n++; });
      box.setAttribute('data-s', s ? String(Math.max(1, n)) : '0');
    }
    input.addEventListener('input', score); score();
  };

  // Password fields marked for it get the meter on their own.
  function autoMeters(){ Array.prototype.forEach.call(document.querySelectorAll('input[type=password][data-hq-meter]'), window.hqPwMeter); }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoMeters); else autoMeters();
})();
