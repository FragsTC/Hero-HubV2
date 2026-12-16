// Online now: who else has Hero HQ open, for managers and admins (css/online-now.css).
// The list is the chat's live presence (window.tcOnlineList, js/app.js), which fires 'hq-online' on every change.
//  - window.hqOnline.faces(cls): the small overlapping faces, a button that opens the sheet ('' when no one else is on).
//  - window.hqOnline.dot(uid, name): the green dot for a face drawn elsewhere ('' when that person is not on).
//  - window.hqOnline.open(): phones and the Duo get a bottom sheet; desktop's top-bar faces open a small list instead.
(function(){
  'use strict';
  var TINTS = ['#CFE5F6', '#FBE4D6', '#DCF2E8', '#FAF0CC', '#DCEBF7'];
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function me(){ return window.authUser || {}; }
  function key(s){ return String(s || '').trim().toLowerCase(); }
  function initials(n){ return String(n || '').trim().split(/\s+/).map(function(p){ return p.charAt(0); }).join('').slice(0, 2).toUpperCase() || '?'; }
  function tint(s){ var h = 0; s = String(s || ''); for(var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return TINTS[h % TINTS.length]; }
  function canSee(){ return /manager|admin|owner/.test(key(me().role)); }

  // Everyone online but you, by name.
  function list(){
    var mine = me().uid, myName = key(me().username), seen = {}, out = [];
    var raw = []; try{ raw = window.tcOnlineList ? window.tcOnlineList() : []; }catch(e){}
    raw.forEach(function(o){
      if(!o || !o.uid || o.uid === mine || (myName && key(o.name) === myName) || seen[o.uid]) return;
      seen[o.uid] = 1; out.push({ uid: o.uid, name: o.name || 'Teammate' });
    });
    return out.sort(function(a, b){ return a.name.localeCompare(b.name); });
  }
  function isOn(uid, name){
    var l = list(), k = key(name);
    return l.some(function(o){ return (uid && o.uid === uid) || (k && key(o.name) === k); });
  }
  function dot(uid, name){ return isOn(uid, name) ? '<i class="hq-on-dot" aria-hidden="true"></i>' : ''; }
  function face(o, cls){ return '<span class="hq-on-av ' + (cls || '') + '" style="background:' + tint(o.name) + '">' + esc(initials(o.name)) + '<i class="hq-on-dot"></i></span>'; }
  function label(l){ return l.length + (l.length === 1 ? ' person' : ' people') + ' online now: ' + l.map(function(o){ return o.name; }).join(', '); }

  function faces(cls){
    if(!canSee()) return '';
    var l = list(); if(!l.length) return '';
    var shown = l.slice(0, 3), more = l.length - shown.length;
    return '<button type="button" class="hq-on-stk ' + (cls || '') + '" data-hq-online aria-label="' + esc(label(l)) + '">' +
      shown.map(function(o){ return face(o); }).join('') + (more ? '<span class="hq-on-av is-more">+' + more + '</span>' : '') + '</button>';
  }

  function rows(l, withMsg){
    return l.map(function(o){
      return '<div class="hq-on-row">' + face(o, 'is-lg') + '<span class="hq-on-n">' + esc(o.name) + '</span>' +
        (withMsg ? '<button type="button" class="btn-secondary hq-on-msg" data-hq-msg="' + esc(o.uid) + '">Message</button>' : '') + '</div>';
    }).join('');
  }
  function message(uid){
    try{ if(window.goTo) window.goTo('teamchat'); }catch(e){}
    setTimeout(function(){ try{ if(window._tcSetCh) window._tcSetCh('dm-' + uid); }catch(e){} }, 60);
  }
  var sheet = null;
  function open(){
    var l = list();
    var body = l.length ? '<div class="hq-on-list">' + rows(l, true) + '</div>' : '<p class="hq-on-empty">No one else has Hero HQ open right now.</p>';
    if(sheet) try{ sheet.close(); }catch(e){}
    if(!window.hhSheet) return;
    sheet = window.hhSheet({ title: 'Online now' + (l.length ? ', ' + l.length : ''), body: body, onClose: function(){ sheet = null; } });
    sheet.body.addEventListener('click', function(e){
      var b = e.target.closest('[data-hq-msg]'); if(!b) return;
      var uid = b.getAttribute('data-hq-msg'); sheet.close(); message(uid);
    });
  }

  // ---- desktop: faces in the top bar, left of the bell, with a small list under them ----
  function paintTop(){
    var bell = document.getElementById('m-bell-top'); if(!bell) return;
    var host = document.getElementById('hq-on-top');
    if(!host){ host = document.createElement('div'); host.id = 'hq-on-top'; host.className = 'hq-on-top'; bell.parentNode.insertBefore(host, bell); }
    var html = faces('is-top');
    host.hidden = !html;
    host.innerHTML = html + '<div class="hq-on-pop" id="hq-on-pop" role="dialog" aria-label="Online now" hidden></div>';
  }
  function togglePop(btn){
    var pop = document.getElementById('hq-on-pop'); if(!pop) return;
    var l = list(), show = pop.hidden;
    if(show) pop.innerHTML = '<b class="hq-on-pt">Online now, ' + l.length + '</b>' + rows(l, true);
    pop.hidden = !show; btn.setAttribute('aria-expanded', String(show));
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest('[data-hq-online]');
    if(b){ e.preventDefault(); if(b.classList.contains('is-top')) togglePop(b); else open(); return; }
    var m = e.target.closest('#hq-on-pop [data-hq-msg]');
    if(m){ var pop = document.getElementById('hq-on-pop'); if(pop) pop.hidden = true; message(m.getAttribute('data-hq-msg')); return; }
    var pop2 = document.getElementById('hq-on-pop');
    if(pop2 && !pop2.hidden && !e.target.closest('#hq-on-top')){ pop2.hidden = true; var t = document.querySelector('#hq-on-top [data-hq-online]'); if(t) t.setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('keydown', function(e){
    if(e.key !== 'Escape') return;
    var pop = document.getElementById('hq-on-pop'); if(!pop || pop.hidden) return;
    pop.hidden = true; var t = document.querySelector('#hq-on-top [data-hq-online]'); if(t){ t.setAttribute('aria-expanded', 'false'); t.focus(); }
  });

  var tm = 0;
  function changed(){
    clearTimeout(tm);
    tm = setTimeout(function(){
      var pop = document.getElementById('hq-on-pop'), wasOpen = pop && !pop.hidden;
      paintTop();
      if(wasOpen){ var b = document.querySelector('#hq-on-top [data-hq-online]'); if(b) togglePop(b); }
      try{ if(window.hqMobDash && document.body.classList.contains('mdash-on')) window.hqMobDash.render(); }catch(e){}
    }, 150);
  }
  document.addEventListener('hq-online', changed);
  window.addEventListener('hh-signed-in', changed);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintTop); else paintTop();

  window.hqOnline = { list: list, isOn: isOn, dot: dot, faces: faces, open: open, paint: changed };
})();
