// Hero HQ cheers and the shop TV controls.
//   Cheers   - a heart on each approved upsell and logged win (Leaderboard "Recent wins", the Home Activity feed).
//              window.hqCheer(target) toggles your cheer through hub_cheer_toggle and resolves true when it is now on.
//              window.hqCheers.ready() loads hub_cheers; hqCheers.button(target, ownerId) is the heart's markup ('' on
//              your own entry); hqCheers.target(ledgerRow) is 'upsell:<id>' for an upsell's mirror row, else 'win:<id>'.
//              Cheers never notify, so phones don't buzz all day.
//   Shop TV  - managers and admins only, in Settings (js/settings.js draws the page; this adds its own section and
//              puts it back after each redraw). Week | Month (hub_tv_set_mode), Start huddle and Send a shout-out
//              (hub_tv_command), Make a new code (hub_tv_new_code). The new code is shown once, as the TV link, a QR
//              code and Copy; it is never stored on this device and is gone when you leave Settings.
//              hub_tv_status says only the mode and whether a code exists, never the code.
(function(){
  'use strict';
  // The TV link is on the site Hero HQ is open on (production gives the production link, a preview a preview link).
  function tvUrl(){ return location.origin + '/tv.html#'; }
  var SHOUT_MAX = 120, SHOUT_HINT = 'No prices or customer names — this shows on the TV.';
  function $(id){ return document.getElementById(id); }
  function esc(v){ return window.hhEsc ? window.hhEsc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s){ return window.hhIcon ? window.hhIcon(n, s || 20) : ''; }
  function me(){ return window.authUser || {}; }
  function isMgr(){ var r = String(me().role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function snack(msg, kind){ if(window.hhSnack) window.hhSnack(msg, { kind: kind || 'ok' }); }
  function reason(e){ return (e && (e.message || e.details)) || 'check your signal and try again'; }
  async function rpc(fn, args){
    var r = await HubDB.client.rpc(fn, args || {});
    if(r && r.error) throw r.error;
    return r ? r.data : null;
  }
  function addCss(){
    if($('stv-css')) return;
    var s = document.createElement('style'); s.id = 'stv-css';
    s.textContent = [
      // the heart
      '.hq-cheer { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-width: 36px; height: 32px; padding: 0 8px; border: 0; border-radius: var(--m-pill, 9999px); background: transparent; color: var(--m-text-3); font: inherit; font-size: 13px; font-weight: 600; font-feature-settings: "tnum" 1; cursor: pointer; flex: none; transition: transform 90ms cubic-bezier(.2,.8,.2,1), background 150ms; -webkit-tap-highlight-color: transparent; }',
      '.hq-cheer svg { width: 20px; height: 20px; flex: none; }',
      '.hq-cheer svg path { fill: transparent; transition: fill 150ms; }',
      '.hq-cheer[data-n="0"] .hq-cheer-n { display: none; }',
      '.hq-cheer[aria-pressed="true"] { background: var(--m-error-light); color: var(--m-on-tint-error); }',
      '.hq-cheer[aria-pressed="true"] svg path { fill: var(--m-error); stroke: var(--m-error); }',
      '.hq-cheer:focus-visible { outline: 2px solid var(--m-primary); outline-offset: 2px; }',
      '.hq-cheer:active { transform: translateY(1px); }',
      '@media (hover: hover) and (pointer: fine) { .hq-cheer:hover { background: var(--m-hover); } .hq-cheer[aria-pressed="true"]:hover { background: var(--m-error-light); } }',
      '@media (pointer: coarse) { .hq-cheer { min-width: 44px; height: 44px; } }',
      '.hq-cheer.is-pop svg { animation: hq-cheer-pop 240ms cubic-bezier(.2,.8,.2,1); }',
      '@keyframes hq-cheer-pop { 0% { transform: scale(.8); } 100% { transform: scale(1); } }',
      '@media (prefers-reduced-motion: reduce) { .hq-cheer, .hq-cheer svg path { transition: none; } .hq-cheer.is-pop svg { animation: none; } }',
      // Leaderboard "Recent wins"
      '.hq-cheers { margin: 0 0 20px; padding: 18px 20px 12px; border-radius: 24px; background: var(--m-surface); border: 1px solid var(--m-border); box-shadow: var(--m-shadow); color: var(--m-text); }',
      '.hq-cheers-h { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 0 0 6px; }',
      '.hq-cheers-h h3 { margin: 0; font-size: 15px; font-weight: 600; color: var(--m-text); }',
      '.hq-cheers-h span { font-size: 13px; color: var(--m-text-3); }',
      '.hq-cheers ul { list-style: none; margin: 0; padding: 0; }',
      '.hq-cheers li { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 1px solid var(--m-border); min-width: 0; }',
      '.hq-cheers li:first-child { border-top: 0; }',
      '.hq-cheers-av { width: 34px; height: 34px; flex: none; border-radius: 50%; display: grid; place-items: center; background: var(--m-primary-light); color: var(--m-on-tint-primary); font-size: 13px; font-weight: 700; }',
      '.hq-cheers-t { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }',
      '.hq-cheers-t b { font-size: 14px; font-weight: 600; color: var(--m-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.hq-cheers-t span { font-size: 13px; color: var(--m-text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.hq-cheers-t .hq-cheer-who { color: var(--m-text-3); }',
      '.hq-cheers-t .hq-cheer-who:empty { display: none; }',
      '.pgm .hq-cheers { border: 0; box-shadow: none; background: var(--pgm-c); padding: 16px; margin: 0 0 12px; }',
      '.pgm .hq-cheers-h h3 { font-size: 17px; font-weight: 700; letter-spacing: -.01em; }',
      '.m-feed li .hq-cheer { margin: -6px 0; }',
      // Shout-out sheet: "Show on the shop TV" (js/shoutout.js, managers)
      '.hq-shout-tv { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 14px; margin: 0 0 16px; border-radius: var(--m-radius-md, 12px); background: var(--m-surface-2); }',
      '.hq-shout-tv div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
      '.hq-shout-tv strong { font-size: 14px; font-weight: 600; color: var(--m-text); }',
      '.hq-shout-tv div span { font-size: 13px; color: var(--m-text-2); }',
      '.hq-shout-tv .sb-switch { border: 0; padding: 0; cursor: pointer; }',
      '.hq-shout-tv .sb-switch:focus-visible { outline: 2px solid var(--m-primary); outline-offset: 2px; }',
      '#hq-shout .stv-hint { margin: 6px 0 0; }',
      // Settings > Shop TV
      '.stv-shout { display: grid; gap: 10px; width: 100%; }',
      '.stv-shout textarea.fx-input { height: auto; min-height: 72px; padding: 10px 14px; resize: vertical; line-height: 1.5; }',
      '.stv-hint { display: flex; justify-content: space-between; gap: 12px; margin: -4px 0 0; font-size: 13px; color: var(--m-text-2); }',
      '.stv-hint em { font-style: normal; color: var(--m-text-3); font-feature-settings: "tnum" 1; white-space: nowrap; }',
      '.stv-shout .fx-btn { justify-self: start; }',
      '.stv-none { font-size: 13px; color: var(--m-text-2); }',
      '.stv-link { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 16px; align-items: center; width: 100%; padding: 14px; border-radius: var(--m-radius-md, 12px); background: var(--m-surface-2); }',
      '.stv-qr { width: 132px; height: 132px; padding: 6px; border-radius: 10px; background: #fff; }',
      '.stv-qr svg { display: block; width: 100%; height: 100%; }',
      '.stv-link-t { display: grid; gap: 8px; min-width: 0; }',
      '.stv-link-t b { font-size: 14px; font-weight: 600; color: var(--m-text); }',
      '.stv-url { font-size: 13px; line-height: 1.45; color: var(--m-text); word-break: break-all; user-select: all; -webkit-user-select: all; font-feature-settings: "tnum" 1; }',
      '.stv-link-t span { font-size: 13px; color: var(--m-text-2); }',
      '.stv-link-t .fx-btn { justify-self: start; }',
      '.stv-ic svg { width: 22px; height: 22px; }',
      '@media (max-width: 520px) { .stv-link { grid-template-columns: minmax(0, 1fr); justify-items: center; text-align: center; } .stv-link-t, .stv-link-t .fx-btn { justify-self: stretch; } .stv-qr { width: 168px; height: 168px; } }'
    ].join('\n');
    document.head.appendChild(s);
  }

  // ---------- cheers ----------
  // Solar-style line heart (the shared icon set has none); filled when you have cheered.
  var HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5c-1 0-2-.77-3.04-1.59C6.02 16.59 2 13.43 2 9.14 2 4.4 7.5 1.03 12 5.7c4.5-4.67 10-1.3 10 3.44 0 4.29-4.02 7.45-6.96 9.77C14 19.73 13 20.5 12 20.5Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  var C = { map: {}, names: {}, at: 0, p: null };
  // target -> [staff ids who cheered], oldest first.
  async function loadCheers(){
    var rows = [], staff = [];
    try{ rows = await HubDB.list('hub_cheers'); }catch(e){ rows = []; }
    try{ staff = (await HubDB.staffDirectory()) || []; }catch(e){ staff = []; }
    var map = {};
    rows.slice().sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); }).forEach(function(r){
      if(!r || !r.target || !r.staff_id) return;
      var l = map[r.target] = map[r.target] || [];
      if(l.indexOf(r.staff_id) < 0) l.push(r.staff_id);
    });
    staff.forEach(function(s){ if(s && s.user_id) C.names[s.user_id] = s.display_name || ''; });
    C.map = map; C.at = Date.now();
  }
  function ready(force){
    if(force || !C.p || Date.now() - C.at > 10000) C.p = loadCheers();
    live();
    return C.p;
  }
  // Live: another person's cheer (or un-cheer) changes the hearts on screen without a redraw.
  var liveOn = false, liveT = 0;
  function live(){
    if(liveOn || !window.HubDB || typeof HubDB.subscribe !== 'function') return;
    liveOn = true;
    try{
      HubDB.subscribe('hub_cheers', function(){
        clearTimeout(liveT);
        liveT = setTimeout(function(){
          var p = C.p = loadCheers();
          p.then(function(){
            var seen = {};
            document.querySelectorAll('[data-hq-cheer],[data-hq-cheer-who]').forEach(function(e){
              var t = e.getAttribute('data-hq-cheer') || e.getAttribute('data-hq-cheer-who');
              if(t && !seen[t] && !busy[t]){ seen[t] = 1; paint(t); }
            });
          }).catch(function(){});
        }, 250);
      });
    }catch(e){ liveOn = false; }
  }
  function target(row){
    if(!row) return '';
    var c = row.category;
    if(c === 'jobs' || c === 'revenue') return '';
    if(row.source === 'upsell') return row.upsell_id ? 'upsell:' + row.upsell_id : '';
    return row.id ? 'win:' + row.id : '';
  }
  function whoText(t){
    var l = C.map[t] || [], uid = me().uid, mine = l.indexOf(uid) >= 0;
    var names = l.filter(function(x){ return x !== uid; }).map(function(x){ return C.names[x] || 'A teammate'; });
    if(mine) names.unshift('You');
    if(!names.length) return '';
    var shown = names.length > 3 ? names.slice(0, 2).concat([(names.length - 2) + ' more']) : names;
    return (shown.length > 1 ? shown.slice(0, -1).join(', ') + ' and ' + shown[shown.length - 1] : shown[0]) + ' cheered';
  }
  function state(t){ var l = C.map[t] || []; return { n: l.length, on: l.indexOf(me().uid) >= 0 }; }
  function label(t, owner){ var s = state(t), nm = C.names[owner] || 'this'; return (s.on ? 'Take back your cheer for ' : 'Cheer for ') + nm + ' (' + s.n + ' cheer' + (s.n === 1 ? '' : 's') + ')'; }
  function button(t, owner){
    if(!t || !owner || owner === me().uid) return '';
    addCss();
    var s = state(t), who = whoText(t);
    return '<button type="button" class="hq-cheer" data-hq-cheer="' + esc(t) + '" data-owner="' + esc(owner) + '" data-n="' + s.n + '" aria-pressed="' + s.on + '" aria-label="' + esc(label(t, owner)) + '"' + (who ? ' title="' + esc(who) + '"' : '') + '>' + HEART + '<span class="hq-cheer-n">' + s.n + '</span></button>';
  }
  function paint(t){
    var s = state(t), who = whoText(t);
    document.querySelectorAll('[data-hq-cheer]').forEach(function(b){
      if(b.getAttribute('data-hq-cheer') !== t) return;
      b.setAttribute('data-n', s.n); b.setAttribute('aria-pressed', String(s.on));
      b.setAttribute('aria-label', label(t, b.getAttribute('data-owner')));
      if(who) b.setAttribute('title', who); else b.removeAttribute('title');
      var n = b.querySelector('.hq-cheer-n'); if(n) n.textContent = s.n;
    });
    document.querySelectorAll('[data-hq-cheer-who]').forEach(function(e){ if(e.getAttribute('data-hq-cheer-who') === t) e.textContent = who; });
  }
  function setMine(t, on){
    var l = C.map[t] = (C.map[t] || []).slice(), uid = me().uid, k = l.indexOf(uid);
    if(on && k < 0) l.push(uid); if(!on && k >= 0) l.splice(k, 1);
  }
  // Toggle your cheer; resolves true when it is now on.
  window.hqCheer = async function(t){
    var on = !!(await rpc('hub_cheer_toggle', { p_target: String(t) }));
    setMine(String(t), on); paint(String(t));
    return on;
  };
  var busy = {};
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-hq-cheer]'); if(!b) return;
    e.preventDefault(); e.stopPropagation();
    var t = b.getAttribute('data-hq-cheer'); if(busy[t]) return;
    busy[t] = 1;
    var was = state(t).on;
    setMine(t, !was); paint(t);   // shows at once; the database answer settles it
    if(!was && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)){ b.classList.remove('is-pop'); void b.offsetWidth; b.classList.add('is-pop'); }
    window.hqCheer(t).catch(function(err){ setMine(t, was); paint(t); snack('Couldn’t cheer: ' + reason(err), 'error'); }).then(function(){ delete busy[t]; });
  }, true);
  // hub_cheers is live (js/hub-db.js LIVE_TABLES): see live() above.
  window.hqCheers = { ready: ready, button: button, target: target, who: whoText };

  // ---------- Settings > Shop TV (managers and admins) ----------
  var TV_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2.5"/><path d="M8 21h8" opacity=".5"/><path d="M12 17v4" opacity=".5"/></svg>';
  var S = { sec: null, status: null, statusErr: false, staff: null, link: '', busy: {} };
  function ph(){ return !!(window.hqHero && window.hqHero.phone && window.hqHero.phone()); }
  function row(l, help, ctl, extra){
    return '<div class="st-row' + (extra ? ' ' + extra : '') + '"><div class="st-row-l"><strong>' + l + '</strong>' + (help ? '<span>' + help + '</span>' : '') + '</div>' + (ctl ? '<div class="st-row-c">' + ctl + '</div>' : '') + '</div>';
  }
  function modeHtml(){
    var m = (S.status && S.status.mode) || 'w';
    return '<div class="fx-seg stv-mode" role="radiogroup" aria-label="The TV shows">' + [['w', 'Week'], ['m', 'Month']].map(function(o){
      return '<button type="button" role="radio" data-stv-mode="' + o[0] + '" aria-checked="' + (m === o[0]) + '" class="' + (m === o[0] ? 'on' : '') + '"' + (S.status ? '' : ' disabled') + '>' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  function codeHelp(){
    if(S.statusErr) return 'Couldn’t check the TV link. <button type="button" class="fx-link" data-stv-retry>Try again</button>';
    if(!S.status) return 'Checking…';
    if(S.link) return 'Open this link on the TV. It shows only this once.';
    if(!S.status.has_code) return '<span class="stv-none">No TV link yet. Make one to set up the shop TV.</span>';
    return 'The TV link is set. It shows only once, when it’s made. If you need it again, make a new code; the old link stops working.';
  }
  function linkHtml(){
    if(!S.link) return '';
    var qr = '';
    try{ var q = qrcode(0, 'M'); q.addData(S.link); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true, alt: 'QR code for the TV link' }); }catch(e){ qr = ''; }
    return '<div class="stv-link"><div class="stv-qr">' + qr + '</div><div class="stv-link-t"><b>TV link</b><span class="stv-url">' + esc(S.link) + '</span>'
      + '<button type="button" class="fx-btn" data-copy="' + esc(S.link) + '">Copy</button><span>Scan it with the TV’s browser or type it in. Keep it to the shop TV.</span></div></div>';
  }
  function staffOpts(){
    var l = (S.staff || []).filter(function(s){ return s && s.active !== false && s.display_name; });
    return '<option value="">Choose a teammate…</option>' + l.map(function(s){ return '<option value="' + esc(s.user_id) + '">' + esc(s.display_name) + '</option>'; }).join('');
  }
  function headHtml(){
    var sub = ph() ? '' : '<p>What the shop TV shows. Only managers and admins see this.</p>';
    return '<header class="st-sec-h"><span class="st-sec-ic stv-ic" aria-hidden="true">' + TV_ICON + '</span><div><h3 id="st-shoptv-t">Shop TV</h3>' + sub + '</div></header>';
  }
  function sectionHtml(){
    return headHtml()
      + row('Board', 'This week’s race or this month’s. It changes only when someone picks.', modeHtml(), 'is-stack-sm')
      + row('Morning huddle', 'Plays the huddle on the TV now.', '<button type="button" class="fx-btn" data-stv-huddle>' + ic('users', 18) + 'Start huddle</button>', 'is-stack-sm')
      + row('Send a shout-out', 'Shows full screen on the TV for a few seconds.',
        '<form class="stv-shout" data-stv-form novalidate><select class="fx-input" id="stv-shout-to" aria-label="Teammate">' + staffOpts() + '</select>'
        + '<textarea class="fx-input" id="stv-shout-text" rows="2" maxlength="' + SHOUT_MAX + '" aria-label="What did they do?" placeholder="What did they do?" aria-describedby="stv-shout-hint"></textarea>'
        + '<p class="stv-hint" id="stv-shout-hint"><span>' + esc(SHOUT_HINT) + '</span><em id="stv-shout-n">0/' + SHOUT_MAX + '</em></p>'
        + '<button type="submit" class="fx-btn primary" data-stv-shout>' + ic('star', 18) + 'Send to the TV</button></form>', 'is-stack')
      + '<div id="stv-code-box">' + codeBox() + '</div>';
  }
  function codeBox(){
    return row('TV link', codeHelp(), '<button type="button" class="fx-btn" data-stv-code' + (S.busy.code ? ' disabled' : '') + '>' + ic('qr-code', 18) + (S.busy.code ? 'Making…' : 'Make a new code') + '</button>', 'is-stack-sm') + linkHtml();
  }
  function paintCode(){ var b = S.sec && S.sec.querySelector('#stv-code-box'); if(b) b.innerHTML = codeBox(); }
  function paintMode(){ var c = S.sec && S.sec.querySelector('.stv-mode'); if(c) c.outerHTML = modeHtml(); }

  // js/settings.js redraws #hq-settings whenever something changes; put the section back each time, after Sign-in on
  // phones and in the second column on laptops.
  function place(){
    var root = $('hq-settings'); if(!root || !S.sec) return;
    var at = ph() ? root.querySelector('.st-list') : (root.querySelectorAll('.st-col')[1] || root.querySelector('.st-grid') || root);
    if(at && S.sec.parentNode !== at) at.appendChild(S.sec);
  }
  function open(){
    if(!isMgr()){ if(S.sec && S.sec.parentNode) S.sec.parentNode.removeChild(S.sec); S.sec = null; return; }
    addCss();
    S.link = ''; S.status = null; S.statusErr = false;
    if(!S.sec){ S.sec = document.createElement('section'); S.sec.className = 'fx-card st-sec stv'; S.sec.id = 'st-shoptv'; S.sec.setAttribute('aria-labelledby', 'st-shoptv-t'); }
    S.sec.innerHTML = sectionHtml(); place();
    loadStatus();
    HubDB.staffDirectory().then(function(l){ S.staff = l || []; var sel = S.sec && S.sec.querySelector('#stv-shout-to'); if(sel && !sel.value) sel.innerHTML = staffOpts(); }).catch(function(){});
  }
  async function loadStatus(){
    try{ S.status = (await rpc('hub_tv_status')) || { mode: 'w', has_code: false }; S.statusErr = false; }
    catch(e){ S.status = null; S.statusErr = true; }
    paintMode(); paintCode();
  }
  function leave(){ S.link = ''; if(S.sec){ var l = S.sec.querySelector('.stv-link'); if(l) l.remove(); paintCode(); } }

  async function setMode(m){
    if(!S.status || S.status.mode === m || S.busy.mode) return;
    var was = S.status.mode; S.status.mode = m; S.busy.mode = 1; paintMode();
    try{ await rpc('hub_tv_set_mode', { p_mode: m }); snack(m === 'm' ? 'The TV shows the month' : 'The TV shows the week'); }
    catch(e){ S.status.mode = was; paintMode(); snack('Couldn’t change the TV: ' + reason(e), 'error'); }
    S.busy.mode = 0;
  }
  async function huddle(b){
    if(S.busy.huddle) return; S.busy.huddle = 1; b.disabled = true;
    try{ await rpc('hub_tv_command', { p_kind: 'huddle', p_staff_id: null, p_text: null }); snack('Huddle started on the TV'); }
    catch(e){ snack('Couldn’t start the huddle: ' + reason(e), 'error'); }
    S.busy.huddle = 0; b.disabled = false;
  }
  // Also used by the Shout-out sheet's "Show on the shop TV" switch (js/shoutout.js).
  function sendShout(staffId, text){
    return rpc('hub_tv_command', { p_kind: 'shout', p_staff_id: String(staffId), p_text: String(text || '').trim().slice(0, SHOUT_MAX) });
  }
  async function shout(){
    var sel = $('stv-shout-to'), ta = $('stv-shout-text'), b = S.sec.querySelector('[data-stv-shout]');
    var id = sel.value, text = ta.value.trim();
    if(!id){ sel.focus(); snack('Choose a teammate.', 'error'); return; }
    if(!text){ ta.focus(); snack('Say what they did.', 'error'); return; }
    if(S.busy.shout) return; S.busy.shout = 1; b.disabled = true;
    try{ await sendShout(id, text); ta.value = ''; sel.value = ''; $('stv-shout-n').textContent = '0/' + SHOUT_MAX; snack('Shout-out sent to the TV'); }
    catch(e){ snack('Couldn’t send the shout-out: ' + reason(e), 'error'); }
    S.busy.shout = 0; b.disabled = false;
  }
  async function newCode(){
    if(S.busy.code) return;
    var ok = window.hqConfirm ? await window.hqConfirm('The TV will stop showing the board until you open the new link on it.', { title: 'Make a new TV code?', ok: 'Make a new code', danger: false })
      : window.confirm('Make a new TV code? The TV will stop showing the board until you open the new link on it.');
    if(!ok) return;
    S.busy.code = 1; paintCode();
    try{
      var code = await rpc('hub_tv_new_code');
      if(!code) throw new Error('no code came back');
      if(typeof window.qrcode !== 'function' && window.hqLoadScript) try{ await window.hqLoadScript('js/vendor/qrcode.js'); }catch(e){}
      S.link = tvUrl() + encodeURIComponent(String(code));
      if(S.status) S.status.has_code = true;
      snack('New TV code made');
    }catch(e){ snack('Couldn’t make a code: ' + reason(e), 'error'); }
    S.busy.code = 0; paintCode();
    var l = S.sec && S.sec.querySelector('.stv-link'); if(l && l.scrollIntoView) l.scrollIntoView({ block: 'nearest' });
  }

  document.addEventListener('click', function(e){
    if(!S.sec || !S.sec.contains(e.target)) return;
    var b = e.target.closest('button'); if(!b || b.disabled) return;
    if(b.hasAttribute('data-stv-mode')) setMode(b.getAttribute('data-stv-mode'));
    else if(b.hasAttribute('data-stv-huddle')) huddle(b);
    else if(b.hasAttribute('data-stv-code')) newCode();
    else if(b.hasAttribute('data-stv-retry')){ S.statusErr = false; paintCode(); loadStatus(); }
  });
  document.addEventListener('submit', function(e){ if(S.sec && e.target && e.target.matches && e.target.matches('[data-stv-form]')){ e.preventDefault(); shout(); } });
  document.addEventListener('input', function(e){ if(e.target && e.target.id === 'stv-shout-text'){ var n = $('stv-shout-n'); if(n) n.textContent = e.target.value.length + '/' + SHOUT_MAX; } });

  function watch(){
    addCss();
    var s = $('settings'), root = $('hq-settings'); if(!s || !root || s.__stvWatch) return; s.__stvWatch = 1;
    new MutationObserver(place).observe(root, { childList: true });
    var was = s.classList.contains('active');
    new MutationObserver(function(){ var now = s.classList.contains('active'); if(now && !was) open(); else if(!now && was) leave(); was = now; }).observe(s, { attributes: true, attributeFilter: ['class'] });
    if(was) open();
    if(window.matchMedia){ var mq = window.matchMedia('(max-width: 1023px)'), f = function(){
      // Crossing the breakpoint moves the section and swaps its header only, so a half-typed shout-out survives.
      if(!S.sec) return;
      var hd = S.sec.querySelector('.st-sec-h'), h = S.sec.querySelector('.st-sec-h div p'); place();
      if(hd && !!h === ph()) hd.outerHTML = headHtml();
    }; if(mq.addEventListener) mq.addEventListener('change', f); }
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();

  window.hqShopTv = { canUse: isMgr, sendShout: sendShout, maxShout: SHOUT_MAX, hint: SHOUT_HINT };
})();
