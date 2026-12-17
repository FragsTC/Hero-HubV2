// Tech of the Month (handbook section 25): a card above the leaderboard. Managers name one (last month's top scorer
// is suggested from hub_points(), the same points as the Leaderboard and the shop TV); it's saved in hub_recognition as kind "tech_of_month", and the database
// tells the whole team (migration hub_field_reports). Shout out lists leave these records out.
(function(){
  'use strict';
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 20) : ''; }
  function isManager(){ var r = String((window.authUser || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function monthKey(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  // Today in New York (window.hqEtToday, js/preload.js), so the month turns over on the shop's clock.
  function etToday(){ if(window.hqEtToday) return window.hqEtToday(); var d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }; }
  function lastMonth(){ var t = etToday(); return monthKey(new Date(t.y, t.m - 2, 1)); }
  function monthName(k){ var p = String(k || '').split('-'); return p.length === 2 ? new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : ''; }
  var picks = [], staff = [];

  // Last month's top scorer by hub_points() (window.hqPoints, js/preload.js): { id, name, pts } or null.
  // month is 'YYYY-MM'; the window runs from the 1st 00:00 to the next 1st, New York time.
  async function topFor(month){
    if(!window.hqPoints || !window.hqPointRange) return null;
    var p = month.split('-'), t = etToday(), back = (t.y - +p[0]) * 12 + (t.m - +p[1]);
    var r = window.hqPointRange('month', back), top = (await window.hqPoints(r.from, r.to))[0];
    return top ? { id: top.staff_id, name: top.name, pts: top.total } : null;
  }
  async function load(){
    if(!window.HubDB || !window.authUser) return;
    try{
      picks = Object.values(await HubDB.getMap('hub_recognition') || {}).filter(function(r){ return r && r.kind === 'tech_of_month'; })
        .sort(function(a, b){ return String(b.month || '').localeCompare(String(a.month || '')) || (b.ts || 0) - (a.ts || 0); });
    }catch(e){ return; }
    render();
  }
  function render(){
    var host = $('hq-tom'); if(!host) return;
    if(window.hqPointsReact && window.hqPointsReact()){ host.hidden = true; return; }   // the React Leaderboard shows it
    var cur = picks[0];
    if(!cur && !isManager()){ host.hidden = true; return; }
    host.hidden = false;
    host.setAttribute('data-month', cur ? String(cur.month || '') : '');   // js/hq-motion.js plays a reveal once per month
    host.innerHTML = cur
      ? '<div class="hq-tom-medal" aria-hidden="true">' + ic('medal', 26) + '</div><div class="hq-tom-main"><span class="hq-tom-label">Tech of the Month, ' + esc(monthName(cur.month)) + '</span><strong>' + esc(cur.to || '') + '</strong>' + (cur.reason ? '<p>' + esc(cur.reason) + '</p>' : '') + '</div>'
        + (isManager() ? '<button type="button" class="btn-secondary" onclick="hqTechOfMonth()">' + (cur.month === lastMonth() ? 'Change' : 'Name ' + esc(monthName(lastMonth()).split(' ')[0])) + '</button>' : '')
      : '<div class="hq-tom-medal" aria-hidden="true">' + ic('medal', 26) + '</div><div class="hq-tom-main"><span class="hq-tom-label">Tech of the Month</span><strong>No one named yet</strong><p>Name last month’s Tech of the Month. The whole team gets a notification.</p></div><button type="button" class="btn-primary" onclick="hqTechOfMonth()">Name Tech of the Month</button>';
  }
  window.hqTechOfMonth = async function(){
    if(!isManager()){ hhNotice('Only managers can name the Tech of the Month.'); return; }
    var month = lastMonth(), top = null;
    try{ staff = (await HubDB.staffDirectory()).filter(function(s){ return s.active !== false; }); }catch(e){}
    try{ top = await topFor(month); }catch(e){}
    var opener = document.activeElement, d = $('hq-tom-dlg');
    if(!d){ d = document.createElement('div'); d.id = 'hq-tom-dlg'; d.className = 'sa-dialog'; d.hidden = true; document.body.appendChild(d); }
    d.innerHTML = '<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="hq-tom-t"><div class="sa-dialog-head"><h5 id="hq-tom-t">Tech of the Month</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">' + ic('x', 22) + '</button></div>'
      + '<form class="sa-dialog-body hq-event-form" novalidate>'
      + '<div class="row2"><div class="field-row"><label class="field-label" for="hq-tom-month">Month</label><input class="field-input" id="hq-tom-month" type="month" value="' + month + '"></div>'
      + '<div class="field-row"><label class="field-label" for="hq-tom-who">Who <span class="sa-req">*</span></label><select class="field-input" id="hq-tom-who"><option value="">Pick a person</option>' + staff.map(function(s){ return '<option value="' + esc(s.user_id) + '"' + (top && top.id === String(s.user_id).toLowerCase() ? ' selected' : '') + '>' + esc(s.display_name) + '</option>'; }).join('') + '</select></div></div>'
      + (top ? '<p class="sa-help">Most points in ' + esc(monthName(month)) + ': <strong>' + esc(top.name) + '</strong> (' + Math.round(top.pts) + ' points). Points aren’t everything; pick who earned it.</p>' : '<p class="sa-help">No points in ' + esc(monthName(month)) + '.</p>')
      + '<div class="field-row"><label class="field-label" for="hq-tom-why">Why <span class="m-muted">(everyone sees this)</span></label><textarea class="field-input" id="hq-tom-why" rows="3" maxlength="300" placeholder="What they did that month"></textarea></div>'
      + '<div class="sb-dialog-actions hq-event-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary" data-save>Name them</button></div></form></div>';
    var close = function(){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); if(opener && opener.focus) try{ opener.focus(); }catch(e){} };
    d.querySelectorAll('[data-x]').forEach(function(b){ b.onclick = close; });
    d.onclick = function(e){ if(e.target === d) close(); };
    d.onkeydown = function(e){ if(e.key === 'Escape') close(); };
    d.querySelector('form').onsubmit = async function(e){
      e.preventDefault();
      var sel = d.querySelector('#hq-tom-who'), id = sel.value, m = d.querySelector('#hq-tom-month').value || month;
      if(!id){ hhNotice('Pick who is Tech of the Month.'); return; }
      var name = sel.options[sel.selectedIndex].textContent, btn = d.querySelector('[data-save]'); btn.disabled = true; btn.textContent = 'Saving…';
      try{
        var r = await HubDB.client.from('hub_recognition').insert({ id: 'tom-' + m + '-' + Date.now().toString(36),
          data: { kind: 'tech_of_month', month: m, to: name, to_id: id, reason: d.querySelector('#hq-tom-why').value.trim(), from: (window.authUser || {}).username || '', ts: Date.now() } });
        if(r.error) throw r.error;
      }catch(err){ btn.disabled = false; btn.textContent = 'Name them'; hhNotice('Couldn’t save: ' + (err && err.message || '')); return; }
      close(); await load();
      document.dispatchEvent(new CustomEvent('hq:tom-changed'));   // the React Leaderboard reads it again
      hhNotice(name + ' is Tech of the Month for ' + monthName(m) + '. The team has been notified.', 'success');
    };
    d.hidden = false; document.body.classList.add('sa-dialog-open');
    setTimeout(function(){ d.querySelector('#hq-tom-who').focus(); }, 60);
  };
  var prior = window.hhAfterSignIn;
  window.hhAfterSignIn = function(){ if(prior) try{ prior(); }catch(e){} setTimeout(load, 900); };
  if(window.authUser) setTimeout(load, 900);
})();
