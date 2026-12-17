// Hero HQ cheers and the shop TV controls.
//   Cheers   - a heart on each approved upsell and logged win (Leaderboard "Recent wins", the Home Activity feed).
//              window.hqCheer(target) toggles your cheer through hub_cheer_toggle and resolves true when it is now on.
//              window.hqCheers.ready() loads hub_cheers; hqCheers.button(target, ownerId) is the heart's markup ('' on
//              your own entry); hqCheers.target(ledgerRow) is 'upsell:<id>' for an upsell's mirror row, else 'win:<id>'.
//              Cheers never notify, so phones don't buzz all day.
//   Shop TV  - managers and admins only, in Settings (js/settings.js draws the page; this adds its own section and
//              puts it back after each redraw). Week | Month (hub_tv_set_mode), Start huddle and Send a shout-out
//              (hub_tv_command), Demo Mode (hub_tv_set_demo: the TV shows made-up people with every feature on a
//              loop; nothing fake is saved), Make a new code (hub_tv_new_code). The new code is shown once, as the TV link, a QR
//              code and Copy; it is never stored on this device and is gone when you leave Settings.
//              hub_tv_status says only the mode and whether a code exists, never the code.
//   Crew goal - managers and admins, a section right under Shop TV: the crew's weekly or monthly target and up to 4
//              rewards along the bar (hub_tv_goal_get / hub_tv_goal_save), with a live preview of the TV's goal bar.
(function(){
  'use strict';
  // The TV link is on the site Hero HQ is open on (production gives the production link, a preview a preview link).
  function tvAddr(){ return location.host + '/tv'; }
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
      '.stv-demo-sw { border: 0; padding: 0; cursor: pointer; }',
      '.stv-demo-sw:focus-visible { outline: 2px solid var(--m-primary); outline-offset: 2px; }',
      '.stv-demo-sw[disabled] { opacity: .5; cursor: default; }',
      '.stv-demo-try { display: inline-block; margin-top: 2px; color: var(--m-primary-text, var(--m-primary)); font-weight: 600; text-decoration: none; }',
      '.stv-demo-try:hover { text-decoration: underline; }',
      // Settings > Shop TV: connection (Home card style) and the Connect a TV sheet
      '.stv-conn { width: 100%; padding: 16px; border-radius: 22px; background: var(--m-surface-2); border: 1px solid var(--m-border); }',
      '.stv-conn-l { font-size: 13.5px; font-weight: 600; color: var(--m-text-2); }',
      '.stv-conn-h { margin-top: 2px; font-size: 24px; line-height: 1.15; font-weight: 800; letter-spacing: -.025em; color: var(--m-text); }',
      '.stv-conn-s { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 6px; font-size: 13px; font-weight: 600; color: var(--m-text-2); }',
      '.stv-conn-s i { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; background: #2FAE74; }',
      '.stv-conn-s .is-off { background: var(--m-text-3); }',
      '.stv-conn-a { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }',
      '.stv-conn-a .fx-btn { min-height: 44px; }',
      '.stv-conn-a .is-danger { color: var(--m-on-tint-error); }',
      '.stv-err { font-size: 13px; color: var(--m-text-2); }',
      '.stv-pair p { margin: 0; font-size: 14px; color: var(--m-text-2); }',
      '.stv-boxes { display: flex; align-items: center; gap: 7px; margin-top: 16px; }',
      '.stv-boxes input { flex: 1 1 0; min-width: 0; width: 100%; height: 60px; padding: 0; border-radius: 12px; border: 1.5px solid var(--m-border-strong); background: var(--m-surface-2); color: var(--m-text); text-align: center; font: 700 26px var(--m-font, Inter, sans-serif); text-transform: uppercase; caret-color: var(--m-primary); }',
      '.stv-boxes input:focus { outline: none; border-color: var(--m-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--m-primary) 22%, transparent); }',
      '.stv-boxes .stv-dash { flex: none; width: 10px; height: 2px; border-radius: 2px; background: var(--m-border-strong); }',
      '.stv-pair.is-bad .stv-boxes input { border-color: var(--m-error); }',
      '.stv-pair-n { margin-top: 10px !important; font-size: 13px !important; color: var(--m-text-3) !important; }',
      '.stv-pair.is-bad .stv-pair-n { color: var(--m-on-tint-error) !important; }',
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
  // The React Settings page (src/settings, html.hq-rsettings) draws Shop TV and Crew goal itself: then this file keeps
  // the data and the saves (window.hqShopTvData) and fires 'hq:shoptv-changed' where it used to paint.
  function reactOn(){ return document.documentElement.classList.contains('hq-rsettings'); }
  function emit(){ try{ document.dispatchEvent(new CustomEvent('hq:shoptv-changed')); }catch(e){} }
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
  // Demo Mode: the TV picks it up on its next update (about 15 seconds). tv.html?demo previews it on this device only.
  function demoHtml(){
    var on = !!(S.status && S.status.demo);
    return '<span class="stv-demo-c"><button type="button" role="switch" class="sb-switch stv-demo-sw' + (on ? ' is-on' : '') + '" aria-checked="' + on + '" aria-label="Demo Mode on the shop TV" data-stv-demo' + (S.status && !S.busy.demo ? '' : ' disabled') + '><span></span></button></span>';
  }
  function when(iso){
    var d = new Date(iso); if(isNaN(d)) return '';
    var t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), today = new Date();
    return d.toDateString() === today.toDateString() ? 'since ' + t : 'since ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function connHtml(){
    var head, sub, acts;
    if(S.statusErr){ head = 'Couldn’t check the TV'; sub = '<span class="stv-err">Check your signal. <button type="button" class="fx-link" data-stv-retry>Try again</button></span>'; acts = ''; }
    else if(!S.status){ head = 'Checking…'; sub = ''; acts = ''; }
    else if(S.status.has_code){
      head = 'TV connected';
      var by = S.status.connected_by ? 'Connected by ' + esc(String(S.status.connected_by).split(/\s+/)[0]) : (S.status.connected_at ? '' : 'Connected with a TV link');
      sub = '<span><i></i>Showing the board</span>' + (S.status.connected_at ? '<span>' + esc(when(S.status.connected_at)) + '</span>' : '') + (by ? '<span>' + by + '</span>' : '');
      acts = '<button type="button" class="fx-btn" data-stv-connect>Connect a different TV</button><button type="button" class="fx-btn is-danger" data-stv-disc' + (S.busy.disc ? ' disabled' : '') + '>Disconnect</button>';
    } else {
      head = 'No TV connected';
      sub = '<span>Open ' + esc(tvAddr()) + ' on the TV to get a code.</span>';
      acts = '<button type="button" class="fx-btn primary" data-stv-connect>' + TV_ICON + 'Connect a TV</button>';
    }
    return '<div class="stv-conn" aria-live="polite"><div class="stv-conn-l">TV</div><div class="stv-conn-h">' + head + '</div>' + (sub ? '<div class="stv-conn-s">' + sub + '</div>' : '') + (acts ? '<div class="stv-conn-a">' + acts + '</div>' : '') + '</div>';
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
      + row('Demo Mode', 'Made-up people on the TV, with every feature playing on a loop. Nothing fake is saved. Turn it off to go back to the real board. <a class="stv-demo-try" href="/tv.html?demo" target="_blank" rel="noopener">Preview on this device</a>', demoHtml(), 'is-stack-sm')
      + row('Morning huddle', 'Plays the huddle on the TV now.', '<button type="button" class="fx-btn" data-stv-huddle>' + ic('users', 18) + 'Start huddle</button>', 'is-stack-sm')
      + row('Send a shout-out', 'Shows full screen on the TV for a few seconds.',
        '<form class="stv-shout" data-stv-form novalidate><select class="fx-input" id="stv-shout-to" aria-label="Teammate">' + staffOpts() + '</select>'
        + '<textarea class="fx-input" id="stv-shout-text" rows="2" maxlength="' + SHOUT_MAX + '" aria-label="What did they do?" placeholder="What did they do?" aria-describedby="stv-shout-hint"></textarea>'
        + '<p class="stv-hint" id="stv-shout-hint"><span>' + esc(SHOUT_HINT) + '</span><em id="stv-shout-n">0/' + SHOUT_MAX + '</em></p>'
        + '<button type="submit" class="fx-btn primary" data-stv-shout>' + ic('star', 18) + 'Send to the TV</button></form>', 'is-stack')
      + '<div id="stv-code-box">' + codeBox() + '</div>';
  }
  function codeBox(){ return connHtml(); }
  function paintCode(){ emit(); var b = S.sec && S.sec.querySelector('#stv-code-box'); if(b) b.innerHTML = codeBox(); }
  function paintMode(){ emit(); var c = S.sec && S.sec.querySelector('.stv-mode'); if(c) c.outerHTML = modeHtml(); }
  function paintDemo(){ emit(); var c = S.sec && S.sec.querySelector('.stv-demo-c'); if(c) c.outerHTML = demoHtml(); }

  // js/settings.js redraws #hq-settings whenever something changes; put the section back each time, after Sign-in on
  // phones and in the second column on laptops.
  function place(){
    var root = $('hq-settings'); if(!root || !S.sec) return;
    var at = ph() ? root.querySelector('.st-list') : (root.querySelectorAll('.st-col')[1] || root.querySelector('.st-grid') || root);
    if(at && S.sec.parentNode !== at) at.appendChild(S.sec);
    // Crew goal sits right under Shop TV.
    if(G.sec && S.sec.parentNode && S.sec.nextSibling !== G.sec){ S.sec.parentNode.insertBefore(G.sec, S.sec.nextSibling); if(G.loaded) requestAnimationFrame(gLabels); }
  }
  function open(){
    if(!isMgr()){ if(S.sec && S.sec.parentNode) S.sec.parentNode.removeChild(S.sec); S.sec = null; gOpen(); return; }
    addCss();
    gOpen();
    S.status = null; S.statusErr = false;
    if(reactOn()){
      emit(); loadStatus();
      HubDB.staffDirectory().then(function(l){ S.staff = l || []; emit(); }).catch(function(){});
      return;
    }
    if(!S.sec){ S.sec = document.createElement('section'); S.sec.className = 'fx-card st-sec stv'; S.sec.id = 'st-shoptv'; S.sec.setAttribute('aria-labelledby', 'st-shoptv-t'); }
    S.sec.innerHTML = sectionHtml(); place();
    loadStatus();
    HubDB.staffDirectory().then(function(l){ S.staff = l || []; var sel = S.sec && S.sec.querySelector('#stv-shout-to'); if(sel && !sel.value) sel.innerHTML = staffOpts(); }).catch(function(){});
  }
  async function loadStatus(){
    try{ S.status = (await rpc('hub_tv_status')) || { mode: 'w', has_code: false }; S.statusErr = false; }
    catch(e){ S.status = null; S.statusErr = true; }
    paintMode(); paintDemo(); paintCode();
  }
  function leave(){}

  async function setMode(m){
    if(!S.status || S.status.mode === m || S.busy.mode) return;
    var was = S.status.mode; S.status.mode = m; S.busy.mode = 1; paintMode();
    try{ await rpc('hub_tv_set_mode', { p_mode: m }); snack(m === 'm' ? 'The TV shows the month' : 'The TV shows the week'); }
    catch(e){ S.status.mode = was; paintMode(); snack('Couldn’t change the TV: ' + reason(e), 'error'); }
    S.busy.mode = 0;
  }
  async function setDemo(){
    if(!S.status || S.busy.demo) return;
    var on = !S.status.demo; S.status.demo = on; S.busy.demo = 1; paintDemo();
    try{ await rpc('hub_tv_set_demo', { p_on: on }); snack(on ? 'Demo Mode is on. The TV switches in a few seconds.' : 'Demo Mode is off. The TV goes back to the real board.'); }
    catch(e){ S.status.demo = !on; snack('Couldn’t change Demo Mode: ' + reason(e), 'error'); }
    S.busy.demo = 0; paintDemo();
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
  // Connect a TV: the TV shows a six-character code (tv.html); typing it here makes that TV the shop TV.
  var OK = /[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/;
  function connect(){
    if(!window.hhSheet) return;
    var body = document.createElement('div'); body.className = 'stv-pair';
    body.innerHTML = '<p>Type the code on the TV screen.</p><div class="stv-boxes" role="group" aria-label="TV code">'
      + [0, 1, 2, 3, 4, 5].map(function(i){ return (i === 3 ? '<span class="stv-dash" aria-hidden="true"></span>' : '') + '<input type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="1" aria-label="Character ' + (i + 1) + ' of 6" id="stv-pc-' + i + '">'; }).join('')
      + '</div><p class="stv-pair-n" id="stv-pair-n">' + (S.status && S.status.has_code ? 'Connecting replaces the TV that’s on now.' : 'Letters and numbers. Capitals don’t matter.') + '</p>';
    var ins = [].slice.call(body.querySelectorAll('input'));
    function val(){ return ins.map(function(x){ return x.value; }).join(''); }
    function note(t, bad){ body.classList.toggle('is-bad', !!bad); body.querySelector('#stv-pair-n').textContent = t; }
    function fill(from, text){
      var ch = String(text || '').toUpperCase().split('').filter(function(c){ return OK.test(c); });
      var i = from; ch.forEach(function(c){ if(i < 6){ ins[i].value = c; i++; } });
      (ins[Math.min(i, 5)]).focus();
      if(val().length === 6) submit();
    }
    ins.forEach(function(inp, i){
      inp.addEventListener('input', function(){ var v = inp.value; inp.value = ''; if(body.classList.contains('is-bad')) note('Letters and numbers. Capitals don’t matter.'); fill(i, v); });
      inp.addEventListener('keydown', function(e){
        if(e.key === 'Backspace' && !inp.value && i > 0){ e.preventDefault(); ins[i - 1].value = ''; ins[i - 1].focus(); }
        else if(e.key === 'ArrowLeft' && i > 0){ e.preventDefault(); ins[i - 1].focus(); }
        else if(e.key === 'ArrowRight' && i < 5){ e.preventDefault(); ins[i + 1].focus(); }
        else if(e.key === 'Enter'){ e.preventDefault(); submit(); }
      });
      inp.addEventListener('paste', function(e){ var t = (e.clipboardData || window.clipboardData).getData('text'); if(t){ e.preventDefault(); fill(i, t); } });
    });
    var busy = false, sheet;
    async function submit(){
      var c = val();
      if(c.length < 6){ note('Type all six characters.', true); ins[c.length].focus(); return false; }
      if(busy) return false; busy = true; sheet.setBusy(true); note('Connecting…');
      try{
        S.status = (await rpc('hub_tv_pair_claim', { p_code: c })) || S.status; S.statusErr = false;
        paintCode(); snack('TV connected'); sheet.close(); return true;
      }catch(e){
        note(reason(e), true); ins.forEach(function(x){ x.value = ''; }); ins[0].focus(); return false;
      }finally{ busy = false; try{ sheet.setBusy(false); }catch(e2){} }
    }
    sheet = window.hhSheet({ title: 'Connect a TV', body: body, wide: 440, actions: [{ label: 'Connect', run: function(){ submit(); return false; } }] });
    setTimeout(function(){ ins[0].focus(); }, 60);
  }
  async function disconnect(){
    var ok = window.hqConfirm ? await window.hqConfirm('The TV stops showing the board and goes back to its code screen.', { title: 'Disconnect the shop TV?', ok: 'Disconnect', danger: true })
      : window.confirm('Disconnect the shop TV? It goes back to its code screen.');
    if(!ok || S.busy.disc) return;
    S.busy.disc = 1; paintCode();
    try{ S.status = (await rpc('hub_tv_disconnect')) || S.status; snack('TV disconnected'); }
    catch(e){ snack('Couldn’t disconnect the TV: ' + reason(e), 'error'); }
    S.busy.disc = 0; paintCode();
  }

  // ---------- Settings > Crew goal (managers and admins, under Shop TV) ----------
  // One target the whole crew fills together, with up to 4 rewards along the bar; the shop TV shows it. Stored in
  // hub_tv (id 'tv', data.goal) through hub_tv_goal_get / hub_tv_goal_save; the database checks the same rules as here:
  // period 'w' | 'm', target 50..100000, 1..4 rewards going up, each under the target, the last one at the target,
  // names 1..40 characters, icon one of GOAL_ICONS (picked from the name; the TV draws it).
  var GOAL_MIN = 50, GOAL_MAX = 100000, GOAL_NAME = 40, GOAL_REWARDS = 4;
  var GOAL_ICONS = ['cup', 'box', 'pizza', 'gift', 'trophy', 'star'];
  var GOAL_DEF = {
    w: { target: 500, r: [[200, 'Coffee run', 'cup'], [350, 'Donut Friday', 'box'], [500, 'Pizza lunch', 'pizza']] },
    m: { target: 4000, r: [[1500, 'Coffee run', 'cup'], [2500, 'Donut Friday', 'box'], [4000, 'Shop cookout', 'trophy']] }
  };
  var G = { sec: null, loaded: false, err: false, busy: false, st: null, saved: null, have: { w: null, m: null }, hint: { w: '', m: '' } };
  function gClone(v){ return JSON.parse(JSON.stringify(v)); }
  function gFmt(n){ return (Number(n) || 0).toLocaleString('en-US'); }
  function gDef(p){ var d = GOAL_DEF[p]; return { target: d.target, r: d.r.map(function(x){ return { at: x[0], name: x[1], icon: x[2] }; }) }; }
  // The icon follows the name; a name with no match gets the trophy on the goal and a gift before it.
  function gIcon(name, last){
    var n = String(name || '').toLowerCase();
    if(/coffee|latte|espresso|tea\b|drink|smoothie|cup|starbucks/.test(n)) return 'cup';
    if(/pizza/.test(n)) return 'pizza';
    if(/donut|doughnut|bagel|cookie|biscuit|breakfast|pastr|cake|treat|snack|box/.test(n)) return 'box';
    if(/trophy|champion|cookout|party|bbq|barbecue|dinner|lunch|outing|day off/.test(n)) return 'trophy';
    if(/star|shout/.test(n)) return 'star';
    if(/gift|card|voucher|bonus|cash|swag|shirt|hat|prize/.test(n)) return 'gift';
    return last ? 'trophy' : 'gift';
  }
  // Stored goal (or null) -> the editor's state: both periods kept, so flipping This week / This month keeps what you typed.
  function gFromStored(g){
    var st = { on: false, p: 'w', w: gDef('w'), m: gDef('m') };
    if(g && typeof g === 'object'){
      var p = g.period === 'm' ? 'm' : 'w', t = Math.round(Number(g.target)) || 0;
      var r = (Array.isArray(g.rewards) ? g.rewards : []).filter(function(x){ return x && typeof x === 'object'; }).slice(0, GOAL_REWARDS).map(function(x){
        return { at: Math.round(Number(x.at)) || 0, name: String(x.name == null ? '' : x.name).slice(0, GOAL_NAME), icon: GOAL_ICONS.indexOf(x.icon) >= 0 ? x.icon : '' };
      });
      st.on = g.on !== false; st.p = p;
      if(t > 0 && r.length){ r[r.length - 1].at = t; st[p] = { target: t, r: r }; }
    }
    return st;
  }
  function gCur(){ return G.st[G.st.p]; }
  function gPayload(){
    var c = gCur(), n = c.r.length;
    return { on: !!G.st.on, period: G.st.p, target: c.target, rewards: c.r.map(function(x, i){
      var name = String(x.name || '').trim();
      return { at: i === n - 1 ? c.target : x.at, name: name, icon: x.icon && GOAL_ICONS.indexOf(x.icon) >= 0 ? x.icon : gIcon(name, i === n - 1) };
    }) };
  }
  function gDirty(){
    if(!G.saved) return false;
    var a = G.saved;
    return JSON.stringify(gPayload()) !== JSON.stringify({ on: !!a.on, period: a.p, target: a[a.p].target, rewards: a[a.p].r.map(function(x, i, l){ return { at: i === l.length - 1 ? a[a.p].target : x.at, name: String(x.name || '').trim(), icon: x.icon && GOAL_ICONS.indexOf(x.icon) >= 0 ? x.icon : gIcon(x.name, i === l.length - 1) }; }) });
  }
  // { msg, bad: [selectors of the fields it's about] } or null when the goal can be saved.
  function gCheck(){
    var c = gCur(), t = c.target, r = c.r;
    if(!(t >= GOAL_MIN && t <= GOAL_MAX)) return { msg: 'Set a target from ' + gFmt(GOAL_MIN) + ' to ' + gFmt(GOAL_MAX) + ' pts.', bad: ['[data-gk="target"]'] };
    for(var i = 0; i < r.length - 1; i++){
      if(!(r[i].at >= 1) || r[i].at >= t) return { msg: 'Each reward needs a number under the target (' + gFmt(t) + ').', bad: ['[data-gf="v"][data-gi="' + i + '"]'] };
      if(i && r[i].at <= r[i - 1].at) return { msg: 'Rewards need to go up in order.', bad: ['[data-gf="v"][data-gi="' + i + '"]'] };
    }
    for(var j = 0; j < r.length; j++) if(!String(r[j].name || '').trim()) return { msg: 'Give each reward a name.', bad: ['[data-gf="n"][data-gi="' + j + '"]'] };
    return null;
  }
  function gq(k){ return G.sec && G.sec.querySelector('[data-gk="' + k + '"]'); }
  function gHeadHtml(){
    return '<header class="st-sec-h"><span class="st-sec-ic is-warning" aria-hidden="true">' + ic('trophy', 22) + '</span><div><h3 id="st-goal-t">Crew goal</h3><p>One target the whole crew fills together. It shows on the shop TV.</p></div></header>';
  }
  function gNum(attrs, val, label, ro){
    return '<label class="stg-num' + (ro ? ' is-ro' : '') + '"><input type="text" inputmode="numeric" autocomplete="off" maxlength="6" ' + attrs + ' value="' + esc(val) + '" aria-label="' + esc(label) + '"' + (ro ? ' readonly aria-readonly="true"' : '') + '><span aria-hidden="true">pts</span></label>';
  }
  function gRowsHtml(){
    var c = gCur(), n = c.r.length;
    return c.r.map(function(x, i){
      var last = i === n - 1, nm = String(x.name || '');
      return '<div class="stg-r' + (last ? ' is-goal' : '') + '">'
        + gNum('data-gf="v" data-gi="' + i + '"', last ? c.target : x.at, 'Reward ' + (i + 1) + ' points' + (last ? ', the same as the target' : ''), last)
        + '<input type="text" class="fx-input stg-name" data-gf="n" data-gi="' + i + '" value="' + esc(nm) + '" maxlength="' + GOAL_NAME + '" placeholder="What the crew gets" aria-label="Reward ' + (i + 1) + ' name">'
        + (last ? '<span class="stg-tag" title="The last reward is the goal">Goal</span>'
          : '<button type="button" class="stg-del" data-gdel="' + i + '" aria-label="Remove ' + esc(nm.trim() || 'this reward') + '">' + ic('trash', 20) + '</button>')
        + '</div>';
    }).join('');
  }
  function gFormHtml(){
    var st = G.st, p = st.p;
    return gHeadHtml()
      + row('Show on the TV', 'The goal bar sits under the podium.',
        '<button type="button" role="switch" class="sb-switch' + (st.on ? ' is-on' : '') + '" aria-checked="' + st.on + '" aria-label="Show the crew goal on the TV" data-gk="on"><span></span></button>', 'is-stack-sm')
      + row('Goal for', 'The bar fills over the week or the month.',
        '<div class="fx-seg stg-seg" role="radiogroup" aria-label="Goal for">' + [['w', 'This week'], ['m', 'This month']].map(function(o){
          return '<button type="button" role="radio" data-gp="' + o[0] + '" aria-checked="' + (p === o[0]) + '" class="' + (p === o[0] ? 'on' : '') + '">' + o[1] + '</button>';
        }).join('') + '</div>', 'is-stack-sm')
      + row('Target', '<span data-gk="tsub">' + (p === 'w' ? 'Points the crew needs by Sunday night.' : 'Points the crew needs by the end of the month.') + '</span>',
        gNum('data-gk="target"', gCur().target, 'Target in points'), 'is-stack-sm')
      + '<div class="st-row is-stack stg-rewards"><div class="st-row-l"><strong>Rewards</strong><span>They unlock as the bar fills. The last one is the goal.</span></div>'
        + '<div class="stg-list" data-gk="list">' + gRowsHtml() + '</div>'
        + '<p class="stg-err" data-gk="err" role="alert" hidden></p>'
        + '<button type="button" class="stg-add" data-gk="add">' + ic('plus', 20) + '<span>Add a reward</span></button></div>'
      + '<div class="st-row is-stack stg-tvrow"><div class="st-row-l"><strong>On the TV</strong><span data-gk="hint">' + esc(G.hint[p] || 'The bar fills as the crew scores.') + '</span></div>'
        + '<div class="stg-tv" aria-hidden="true"><div class="stg-tv-t"><span data-gk="pl"></span><b><span data-gk="pv"></span> <small data-gk="pg"></small></b></div><div class="stg-tv-bar" data-gk="bar"></div></div></div>'
      + '<div class="st-row st-row-act stg-foot"><button type="button" class="fx-btn primary" data-gk="save">Save goal</button><button type="button" class="fx-btn" data-gk="undo">Discard changes</button></div>';
  }
  function gStateHtml(){
    if(G.err) return gHeadHtml() + '<div class="st-row"><div class="st-row-l"><strong>Couldn’t load the crew goal</strong><span>Check your signal, then try again.</span></div><div class="st-row-c"><button type="button" class="fx-btn" data-gk="retry">Try again</button></div></div>';
    return gHeadHtml() + '<div class="st-row"><div class="st-row-l"><strong>Loading the goal…</strong></div></div>';
  }
  function gDraw(){
    emit();
    if(!G.sec) return;
    if(!G.loaded){ G.sec.innerHTML = gStateHtml(); return; }
    G.sec.innerHTML = gFormHtml(); gPreview();
  }
  // The TV preview bar, the add button and the Save / Discard state follow every keystroke.
  function gPreview(){
    emit();
    if(!G.sec || !G.loaded) return;
    var p = G.st.p, c = gCur(), t = c.target || 0, have = G.have[p], n = c.r.length;
    var now = new Date(), mon = now.toLocaleDateString('en-US', { month: 'long', timeZone: 'America/New_York' });
    gq('pl').textContent = p === 'w' ? 'Shop goal' : 'Shop goal, ' + mon;
    gq('pv').textContent = have == null ? '0' : gFmt(have);
    gq('pg').textContent = '/ ' + gFmt(t) + ' pts';
    var base = t > 0 ? t : 1, h = Math.max(0, Math.min(have || 0, base));
    gq('bar').innerHTML = '<i class="stg-tv-fill" style="width:' + (h / base * 100).toFixed(2) + '%"></i>' + c.r.map(function(x, i){
      var at = i === n - 1 ? t : x.at, pos = Math.min(100, Math.max(0, at / base * 100));
      var al = pos < 14 ? ' is-l' : pos > 86 ? ' is-r' : '';
      return '<i class="stg-mk' + ((have || 0) >= at && at > 0 ? ' on' : '') + al + '" style="left:' + pos.toFixed(2) + '%"><em>' + esc(String(x.name || '').trim() || 'Reward') + '</em></i>';
    }).join('');
    gLabels();
    var add = gq('add');
    if(add){ var full = n >= GOAL_REWARDS; add.disabled = full; add.lastChild.textContent = full ? GOAL_REWARDS + ' rewards is the most' : 'Add a reward'; }
    var bad = gCheck(), e = gq('err');
    G.sec.querySelectorAll('[aria-invalid="true"]').forEach(function(x){ x.removeAttribute('aria-invalid'); });
    if(e){ e.hidden = !bad; e.textContent = bad ? bad.msg : ''; }
    if(bad) bad.bad.forEach(function(s){ var f = G.sec.querySelector(s); if(f){ f.setAttribute('aria-invalid', 'true'); if(e){ e.id = 'stg-err'; f.setAttribute('aria-describedby', 'stg-err'); } } });
    var dirty = gDirty();
    gq('save').disabled = !!bad || G.busy || !dirty;
    gq('undo').disabled = G.busy || !dirty;
  }
  // Names under the markers that would run into each other on a narrow bar: the goal's name always shows, then the
  // earliest ones that fit.
  function gLabels(){
    var ems = [].slice.call(G.sec.querySelectorAll('.stg-mk em')); if(ems.length < 2) return;
    ems.forEach(function(e){ e.style.visibility = ''; });
    var last = ems[ems.length - 1].getBoundingClientRect(), prev = null;
    if(!last.width) return;
    ems.slice(0, -1).forEach(function(e){
      var r = e.getBoundingClientRect();
      if((prev && r.left < prev.right + 6) || r.right > last.left - 6){ e.style.visibility = 'hidden'; return; }
      prev = r;
    });
  }
  async function gLoad(){
    G.err = false;
    try{
      var g = await rpc('hub_tv_goal_get');
      G.saved = gFromStored(g); G.st = gClone(G.saved); G.loaded = true;
    }catch(e){ if(!G.loaded){ G.err = true; } }
    gDraw();
    gLoadPoints();
  }
  // Crew points so far this week and month (hub_points, the same totals the TV uses) and a line for the hint.
  async function gLoadPoints(){
    if(!window.hqPoints || !window.hqPointRange) return;
    var sum = function(l){ return (l || []).reduce(function(a, r){ return a + (Number(r.total) || 0); }, 0); };
    var get = function(per, back){ var r = window.hqPointRange(per, back); return window.hqPoints(r.from, r.to).then(sum); };
    try{
      var res = await Promise.all([get('week', 0), get('month', 0), get('week', 1), get('week', 2), get('week', 3), get('week', 4), get('month', 1)]);
      G.have.w = res[0]; G.have.m = res[1];
      var weeks = res.slice(2, 6), avg = Math.round(weeks.reduce(function(a, b){ return a + b; }, 0) / 4), lm = res[6];
      var r1 = window.hqPointRange('month', 1), lmName = new Date(r1.from.getTime() + 864e5).toLocaleDateString('en-US', { month: 'long', timeZone: 'America/New_York' });
      G.hint.w = avg > 0 ? 'The crew averaged ' + gFmt(avg) + ' pts a week over the last 4 weeks.' : 'The bar fills as the crew scores.';
      G.hint.m = lm > 0 ? 'The crew made ' + gFmt(lm) + ' pts in ' + lmName + '.' : 'The bar fills as the crew scores.';
    }catch(e){ return; }
    var h = gq('hint'); if(h && G.st) h.textContent = G.hint[G.st.p];
    gPreview();
  }
  function gOpen(){
    if(!isMgr()){ if(G.sec && G.sec.parentNode) G.sec.parentNode.removeChild(G.sec); G.sec = null; return; }
    if(reactOn()){ if(G.loaded && gDirty()){ emit(); return; } emit(); gLoad(); return; }
    if(!G.sec){ G.sec = document.createElement('section'); G.sec.className = 'fx-card st-sec stg'; G.sec.id = 'st-goal'; G.sec.setAttribute('aria-labelledby', 'st-goal-t'); }
    // A half-edited goal survives leaving Settings and coming back; otherwise read it fresh.
    if(G.loaded && gDirty()){ gDraw(); return; }
    if(!G.loaded) gDraw();
    gLoad();
  }
  async function gSave(){
    if(G.busy || gCheck()) return;
    var payload = gPayload();
    G.busy = true; gPreview();
    try{
      var g = await rpc('hub_tv_goal_save', { p_goal: payload });
      // Keep the other period's draft; the stored one replaces this period's.
      var other = G.st.p === 'w' ? 'm' : 'w', keep = gClone(G.st[other]);
      G.saved = gFromStored(g || payload); G.saved[other] = keep; G.st = gClone(G.saved);
      G.busy = false; gDraw();
      snack(payload.on ? 'Goal saved. The TV shows it now' : 'Goal saved. It’s off the TV for now');
    }catch(e){
      G.busy = false; gPreview();
      snack('Couldn’t save the goal: ' + reason(e), 'error');
    }
  }
  function gClick(b){
    var st = G.st;
    if(b.hasAttribute('data-gp')){ var p = b.getAttribute('data-gp'); if(p === st.p) return; st.p = p; gDraw(); var nb = G.sec.querySelector('[data-gp="' + p + '"]'); if(nb) nb.focus(); }
    else if(b.getAttribute('data-gk') === 'on'){ st.on = !st.on; b.classList.toggle('is-on', st.on); b.setAttribute('aria-checked', String(st.on)); gPreview(); }
    else if(b.hasAttribute('data-gdel')){
      var c = gCur(), i = +b.getAttribute('data-gdel'); if(i >= c.r.length - 1) return;
      c.r.splice(i, 1); gq('list').innerHTML = gRowsHtml(); gPreview();
      var f = G.sec.querySelector('[data-gf="n"][data-gi="' + Math.max(0, i - 1) + '"]') || gq('add'); if(f) f.focus();
    }
    else if(b.getAttribute('data-gk') === 'add'){
      var r = gCur().r; if(r.length >= GOAL_REWARDS) return;
      var prev = r.length > 1 ? r[r.length - 2].at : 0, at = Math.round((prev + gCur().target) / 2 / 10) * 10;
      r.splice(r.length - 1, 0, { at: at, name: '', icon: '' });
      gq('list').innerHTML = gRowsHtml(); gPreview();
      var nf = G.sec.querySelector('[data-gf="n"][data-gi="' + (r.length - 2) + '"]'); if(nf) nf.focus();
    }
    else if(b.getAttribute('data-gk') === 'save') gSave();
    else if(b.getAttribute('data-gk') === 'undo'){ G.st = gClone(G.saved); gDraw(); snack('Changes discarded'); }
    else if(b.getAttribute('data-gk') === 'retry'){ G.err = false; gDraw(); gLoad(); }
  }
  function gInput(t){
    if(!G.st) return;
    var c = gCur(), digits = function(){ var v = t.value.replace(/\D/g, '').slice(0, 6); if(v !== t.value) t.value = v; return +v || 0; };
    if(t.getAttribute('data-gk') === 'target'){
      c.target = digits(); c.r[c.r.length - 1].at = c.target;
      var lastIn = G.sec.querySelector('.stg-r.is-goal [data-gf="v"]'); if(lastIn) lastIn.value = c.target;
    }
    else if(t.getAttribute('data-gf') === 'v'){ var i = +t.getAttribute('data-gi'); if(i < c.r.length - 1) c.r[i].at = digits(); }
    else if(t.getAttribute('data-gf') === 'n'){
      var k = +t.getAttribute('data-gi'), x = c.r[k]; if(!x) return;
      x.name = t.value.slice(0, GOAL_NAME); x.icon = gIcon(x.name, k === c.r.length - 1);
      var del = G.sec.querySelector('[data-gdel="' + k + '"]'); if(del) del.setAttribute('aria-label', 'Remove ' + (x.name.trim() || 'this reward'));
    }
    else return;
    gPreview();
  }
  document.addEventListener('click', function(e){
    if(!G.sec || !G.sec.contains(e.target)) return;
    var b = e.target.closest('button'); if(!b || b.disabled) return;
    gClick(b);
  });
  document.addEventListener('input', function(e){ if(G.sec && G.sec.contains(e.target)) gInput(e.target); });
  var gRz = 0;
  window.addEventListener('resize', function(){ clearTimeout(gRz); gRz = setTimeout(function(){ if(G.sec && G.loaded && G.sec.isConnected) gLabels(); }, 150); });
  // Enter in a field saves, as in a form.
  document.addEventListener('keydown', function(e){
    if(e.key !== 'Enter' || !G.sec || !G.sec.contains(e.target) || e.target.tagName !== 'INPUT') return;
    e.preventDefault(); var s = gq('save'); if(s && !s.disabled) gSave();
  });

  document.addEventListener('click', function(e){
    if(!S.sec || !S.sec.contains(e.target)) return;
    var b = e.target.closest('button'); if(!b || b.disabled) return;
    if(b.hasAttribute('data-stv-mode')) setMode(b.getAttribute('data-stv-mode'));
    else if(b.hasAttribute('data-stv-demo')) setDemo();
    else if(b.hasAttribute('data-stv-huddle')) huddle(b);
    else if(b.hasAttribute('data-stv-connect')) connect();
    else if(b.hasAttribute('data-stv-disc')) disconnect();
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

  // ---------- data for the React Settings page (src/settings/ShopTv.jsx) ----------
  // Every action resolves when done and reports with the same snack as before; state() is read again on
  // 'hq:shoptv-changed'. Disconnect asks nothing here: the page confirms first.
  window.hqShopTvData = {
    tvAddr: tvAddr,
    state: function(){ return { status: S.status, statusErr: S.statusErr, staff: S.staff, busy: Object.assign({}, S.busy) }; },
    open: open,
    retry: function(){ S.statusErr = false; emit(); return loadStatus(); },
    setMode: setMode,
    setDemo: setDemo,
    huddle: async function(){
      if(S.busy.huddle) return; S.busy.huddle = 1; emit();
      try{ await rpc('hub_tv_command', { p_kind: 'huddle', p_staff_id: null, p_text: null }); snack('Huddle started on the TV'); }
      catch(e){ snack('Couldn’t start the huddle: ' + reason(e), 'error'); }
      S.busy.huddle = 0; emit();
    },
    // Resolves true when sent.
    shout: async function(id, text){
      text = String(text || '').trim();
      if(!id){ snack('Choose a teammate.', 'error'); return false; }
      if(!text){ snack('Say what they did.', 'error'); return false; }
      if(S.busy.shout) return false; S.busy.shout = 1; emit();
      var ok = true;
      try{ await sendShout(id, text); snack('Shout-out sent to the TV'); }
      catch(e){ ok = false; snack('Couldn’t send the shout-out: ' + reason(e), 'error'); }
      S.busy.shout = 0; emit();
      return ok;
    },
    okChar: function(c){ return OK.test(c); },
    // Throws with the reason when the code is wrong.
    claim: async function(code){
      S.status = (await rpc('hub_tv_pair_claim', { p_code: String(code || '').toUpperCase() })) || S.status; S.statusErr = false;
      emit(); snack('TV connected');
    },
    disconnect: async function(){
      if(S.busy.disc) return; S.busy.disc = 1; emit();
      try{ S.status = (await rpc('hub_tv_disconnect')) || S.status; snack('TV disconnected'); }
      catch(e){ snack('Couldn’t disconnect the TV: ' + reason(e), 'error'); }
      S.busy.disc = 0; emit();
    },
    reason: reason,
    goal: {
      MIN: GOAL_MIN, MAX: GOAL_MAX, NAME: GOAL_NAME, REWARDS: GOAL_REWARDS,
      state: function(){ return { loaded: G.loaded, err: G.err, busy: G.busy, st: G.st ? gClone(G.st) : null, have: Object.assign({}, G.have), hint: Object.assign({}, G.hint), dirty: G.loaded ? gDirty() : false, check: G.loaded ? gCheck() : null }; },
      // fn(editable state): change the draft (st.on, st.p, st[st.p].target, st[st.p].r[i]); the last reward follows the target.
      edit: function(fn){ if(!G.st) return; fn(G.st); var c = gCur(); if(c.r.length) c.r[c.r.length - 1].at = c.target; emit(); },
      // A reward's name; its icon follows the name, as on the legacy page.
      rename: function(i, name){ var c = gCur(), x = c && c.r[i]; if(!x) return; x.name = String(name || '').slice(0, GOAL_NAME); x.icon = gIcon(x.name, i === c.r.length - 1); emit(); },
      addReward: function(){ var r = gCur().r; if(r.length >= GOAL_REWARDS) return -1; var prev = r.length > 1 ? r[r.length - 2].at : 0, at = Math.round((prev + gCur().target) / 2 / 10) * 10; r.splice(r.length - 1, 0, { at: at, name: '', icon: '' }); emit(); return r.length - 2; },
      removeReward: function(i){ var c = gCur(); if(i >= c.r.length - 1) return; c.r.splice(i, 1); emit(); },
      save: gSave,
      discard: function(){ G.st = gClone(G.saved); emit(); snack('Changes discarded'); },
      retry: function(){ G.err = false; emit(); return gLoad(); },
      fmt: gFmt
    }
  };
})();
