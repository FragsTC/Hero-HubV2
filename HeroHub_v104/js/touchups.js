// Touch-ups (Operations > Touch-ups): return visits to fix a job, from the moment the call center, a customer call, a
// text or an email reports one until it is fixed. Each one moves Reported -> Scheduled -> Fixed. Managers and the
// office log them, set the date, give the verdict (Our miss / Not our fault / Goodwill) and mark them fixed; a tech
// sees only the ones they were on. Only "Our miss" (or no verdict yet) costs the crew the +5 no touch-ups bonus.
// Database: public.hub_callbacks (data jsonb), docs/migrations/20261207200000_hub_touchups.sql: techs read only their
// own, the crew is notified when one is logged, and managers hear at 8 AM on weekdays about ones still without a date
// two days after they came in. Photos go in the private bucket hub-asset-uploads.
(function(){
  'use strict';
  var BUCKET = 'hub-asset-uploads';
  var rows = [], loaded = false, loading = false, loadErr = '', chan = null, filter = 'open', staffList = [];
  var MISS = [['streaks', 'Streaks'], ['missed', 'Missed windows'], ['screens', 'Screens'], ['back', 'Back windows'], ['sills', 'Sills and tracks'], ['gutters', 'Gutters'], ['pw', 'Pressure washing'], ['other', 'Other']];
  var SRC = [['cc', 'Call center', 'users'], ['call', 'Customer call', 'chat'], ['text', 'Text', 'messages'], ['mail', 'Email', 'mail']];
  var VERDICT = [['our', 'Our miss'], ['not', 'Not our fault'], ['good', 'Goodwill']];
  function $(id){ return document.getElementById(id); }
  function db(){ return window.HubDB && window.HubDB.client; }
  function me(){ var a = window.authUser || {}; return a.uid || a.id || a.user_id || ''; }
  function myName(){ var a = window.authUser || {}; return a.username || a.displayName || a.email || ''; }
  function isMgr(){ var r = String((window.authUser || {}).role || '').toLowerCase(); return r === 'admin' || r === 'manager'; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function ic(n, z){ return window.hhIcon ? window.hhIcon(n, z || 18) : ''; }
  function snack(m, o){ if(window.hhSnack) return window.hhSnack(m, o || {}); if(window.hhToast) window.hhToast(m); }
  function errText(e){ var m = e && (e.message || e.error_description) || String(e || ''); return m.replace(/^.*?:\s*(?=[A-Z])/, ''); }
  function key(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today(){ return key(new Date()); }
  function addDays(k, n){ var d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return key(d); }
  function daysAgo(k){ return Math.round((new Date(today() + 'T12:00:00') - new Date(k + 'T12:00:00')) / 864e5); }
  function fmtDate(k){ if(!k) return ''; var t = today(); if(k === t) return 'Today'; if(k === addDays(t, 1)) return 'Tomorrow'; if(k === addDays(t, -1)) return 'Yesterday'; return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : many); }
  function initials(n){ var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function first(n){ return String(n || '').split(' ')[0]; }
  function name(list, k){ var x = list.filter(function(i){ return i[0] === k; })[0]; return x ? x[1] : ''; }
  // Avatar tints from the name, so a person keeps one colour everywhere on the page.
  function tint(n){ var h = 0; String(n || '').split('').forEach(function(c){ h = (h * 31 + c.charCodeAt(0)) % 360; }); return 'hsl(' + h + ' 45% 42%)'; }
  function mondayOf(k){ var d = new Date(k + 'T12:00:00'), w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return key(d); }

  // ---------- state ----------
  function st(r){ return r.status === 'fixed' ? 'fixed' : r.status === 'scheduled' ? 'scheduled' : 'open'; }
  function reportedOn(r){ return /^\d{4}-\d{2}-\d{2}$/.test(r.reported || '') ? r.reported : key(new Date(r.at)); }
  function late(r){ return st(r) === 'open' && daysAgo(reportedOn(r)) >= 2; }
  function mine(r){ return (r.crew || []).indexOf(me()) >= 0; }
  function counts(r){ return r.verdict !== 'not' && r.verdict !== 'good'; }   // costs the no touch-ups bonus
  function visible(){ return isMgr() ? rows : rows.filter(mine); }
  function rank(r){ var s = st(r); return s === 'fixed' ? 3 : late(r) ? 0 : s === 'open' ? 1 : 2; }
  function sorted(list){
    return list.slice().sort(function(a, b){
      return rank(a) - rank(b) || (st(a) === 'scheduled' ? String(a.schedDate || '').localeCompare(String(b.schedDate || '')) : 0) ||
        (st(a) === 'fixed' ? String(b.fixedOn || '').localeCompare(String(a.fixedOn || '')) : reportedOn(a).localeCompare(reportedOn(b)));
    });
  }

  // ---------- data ----------
  async function load(){
    if(!db() || !window.authUser) return;
    if(!loaded){ loading = true; loadErr = ''; paintStatus(); }
    var res;
    try{
      res = await Promise.race([
        db().from('hub_callbacks').select('id, data, created_by, created_by_name, created_at').order('created_at', { ascending: false }).limit(500),
        new Promise(function(_, rej){ setTimeout(function(){ var e = new Error('It’s taking too long to reach Hero HQ. Try again in a moment.'); e.slow = true; rej(e); }, 20000); })
      ]);
    }catch(e){ res = { error: e }; }
    if(res.error){
      if(window.console) console.warn('Hero HQ: touch-ups', res.error);
      loading = false;
      if(!loaded){ loadErr = navigator.onLine === false ? 'You’re offline. Touch-ups will load when you’re back online.' : (res.error.slow ? res.error.message : 'Check your connection and try again.'); paintStatus(); }
      return;
    }
    rows = (res.data || []).map(function(x){ return Object.assign({}, x.data || {}, { id: x.id, by: x.created_by, byName: x.created_by_name, at: x.created_at }); });
    loaded = true; loading = false; loadErr = '';
    paint();
    if(!chan && db().channel){
      chan = db().channel('hub-touchups-' + Math.random().toString(36).slice(2))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_callbacks' }, function(){ clearTimeout(load.t); load.t = setTimeout(load, 250); })
        .subscribe();
    }
  }
  async function staff(){
    if(staffList.length) return staffList;
    try{ var s = window.HubDB && HubDB.staffDirectory ? await HubDB.staffDirectory() : []; staffList = (s || []).filter(function(x){ return x.active !== false && x.user_id; }).sort(function(a, b){ return String(a.display_name).localeCompare(String(b.display_name)); }); }catch(e){}
    return staffList;
  }
  function stripped(r){ var d = Object.assign({}, r); ['id', 'by', 'byName', 'at'].forEach(function(k){ delete d[k]; }); return d; }
  async function save(r, changes){
    var res = await db().from('hub_callbacks').update({ data: Object.assign(stripped(r), changes) }).eq('id', r.id);
    if(res.error) throw res.error;
    Object.assign(r, changes); paint();
  }
  async function uploadPhotos(files){
    var out = [];
    for(var i = 0; i < files.length; i++){
      var f = files[i]; if(!/^image\//.test(f.type)) continue;
      if(f.size > 15 * 1024 * 1024){ snack('“' + f.name + '” is too big (over 15 MB), so it was left out.', { kind: 'error' }); continue; }
      out.push(await HubDB.upload(BUCKET, 'touchups/' + today() + '/' + Date.now() + '-' + i + '-' + f.name.replace(/[^\w.\-]+/g, '-'), f));
    }
    return out;
  }

  // ---------- pieces ----------
  function avs(r){ return '<span class="tu-avs" aria-label="Crew: ' + esc((r.crewNames || []).join(', ') || 'not set') + '">' + (r.crewNames || []).slice(0, 3).map(function(n){ return '<span class="tu-av" style="background:' + tint(n) + '" title="' + esc(n) + '">' + esc(initials(n)) + '</span>'; }).join('') + '</span>'; }
  function verdictTag(r){
    if(r.verdict === 'our') return '<span class="tu-tag is-bad">Our miss</span>';
    if(r.verdict === 'not') return '<span class="tu-tag">Not our fault</span>';
    if(r.verdict === 'good') return '<span class="tu-tag is-info">Goodwill</span>';
    return isMgr() ? '<span class="tu-tag is-warn">Needs verdict</span>' : '';
  }
  function missTags(r){ return (r.miss || []).map(function(k){ return '<span class="tu-tag is-plain">' + esc(name(MISS, k) || k) + '</span>'; }).join(''); }
  function whenLine(r){
    var s = st(r), rep = reportedOn(r), d = daysAgo(rep);
    if(s === 'fixed') return '<em class="is-g">Fixed</em>' + (r.fixedOn ? ' ' + esc(fmtDate(r.fixedOn)) : '') + (r.fixedBy ? ' by ' + esc(first(r.fixedBy)) : '');
    if(s === 'scheduled') return '<em class="is-y">' + esc(r.schedDate ? fmtDate(r.schedDate) : 'Scheduled') + '</em>' + (r.schedWho ? ', ' + esc(first(r.schedWho)) : '');
    return (late(r) ? '<em>Overdue.</em> ' : '') + 'Reported ' + (d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago');
  }
  var ICON = { open: ['alert-triangle', 'is-r'], scheduled: ['calendar-event', 'is-y'], fixed: ['check', 'is-g'] };
  function rowHtml(r){
    var s = st(r), i = ICON[s];
    return '<button type="button" class="tu-row' + (late(r) ? ' is-late' : '') + '" data-tu-open="' + esc(r.id) + '">' +
      '<span class="tu-ri ' + i[1] + '" aria-hidden="true">' + ic(i[0], 20) + '</span>' +
      '<span class="tu-rm"><b>' + esc(r.customer || 'Touch-up') + '</b><span class="tu-rs">' + (r.address ? esc(r.address) + '<br>' : '') + whenLine(r) + '</span>' +
      '<span class="tu-rt">' + missTags(r) + verdictTag(r) + avs(r) + '</span></span></button>';
  }

  // ---------- the page header (phones) ----------
  function weekMine(){ var w0 = mondayOf(today()); return rows.filter(function(r){ return mine(r) && counts(r) && r.jobDate && r.jobDate >= w0; }); }
  function heroHtml(){
    if(!window.hqHero) return '';
    if(!isMgr()){
      var wk = weekMine();
      return hqHero({ icon: 'squeegee', title: 'Touch-ups', sub: 'Your jobs', cls: 'pgx-tu', body: wk.length
        ? '<div class="pgh-big">' + wk.length + '<u>' + 'this week' + '</u></div><p class="pgh-sub">The +5 no touch-ups bonus is off for this week. A new week starts Monday.</p>'
        : '<div class="pgh-big tu-calm">None this week</div><p class="pgh-sub">Your +5 no touch-ups bonus is on track.</p>' });
    }
    var op = rows.filter(function(r){ return st(r) !== 'fixed'; }), lt = rows.filter(late).length, sc = rows.filter(function(r){ return st(r) === 'scheduled'; }).length;
    return hqHero({ icon: 'squeegee', title: 'Touch-ups', sub: op.length ? (lt ? lt + ' overdue for a date' : 'Nothing overdue') : 'All caught up', cls: 'pgx-tu', body: op.length
      ? '<div class="pgh-big">' + op.length + '<u>open</u></div><div class="pgh-chips">' + (op.length - sc ? '<span class="pgh-chip' + (lt ? ' red' : '') + '">' + plural(op.length - sc, 'needs a date', 'need a date') + '</span>' : '') + (sc ? '<span class="pgh-chip">' + sc + ' scheduled</span>' : '') + '</div>'
      : '<div class="pgh-big tu-calm">Nothing open</div><p class="pgh-sub">When the call center or a customer reports a miss, log it here.</p>' });
  }

  // ---------- desktop summary, list, patterns ----------
  function summaryHtml(){
    if(!isMgr()) return '';
    var op = rows.filter(function(r){ return st(r) !== 'fixed'; }), lt = rows.filter(late).length, wk0 = today(), wk1 = addDays(wk0, 7);
    var sc = rows.filter(function(r){ return st(r) === 'scheduled' && r.schedDate && r.schedDate >= wk0 && r.schedDate < wk1; }).length;
    var mo = today().slice(0, 7), fx = rows.filter(function(r){ return st(r) === 'fixed' && String(r.fixedOn || '').slice(0, 7) === mo; }).length;
    var t = function(n, l, cls){ return '<div class="tu-sum-t"><b class="' + (cls || '') + '">' + n + '</b><span>' + l + '</span></div>'; };
    return '<div class="tu-sum">' + t(op.length, 'Open') + t(lt, 'Overdue for a date', lt ? 'is-bad' : '') + t(sc, 'Scheduled this week') + t(fx, 'Fixed this month') + '</div>';
  }
  function listHtml(){
    var list = visible(), mgr = isMgr();
    var tabs = mgr ? [['open', 'Open'], ['date', 'No date'], ['scheduled', 'Scheduled'], ['fixed', 'Fixed']] : [];
    var nOpen = rows.filter(function(r){ return st(r) !== 'fixed'; }).length;
    if(mgr) list = list.filter(function(r){ var s = st(r); return filter === 'open' ? s !== 'fixed' : filter === 'date' ? s === 'open' : s === filter; });
    else list = list.filter(function(r){ return daysAgo(reportedOn(r)) <= 60 || st(r) !== 'fixed'; });
    var head = mgr ? '<div class="tu-head"><div class="m3-tabs is-fill tu-tabs" role="tablist" aria-label="Show">' + tabs.map(function(c){
        var on = filter === c[0];
        return '<button type="button" class="m3-tab" role="tab" data-tu-filter="' + c[0] + '" aria-selected="' + on + '">' + c[1] + (c[0] === 'open' && nOpen ? '<span class="m3-tab-n">' + nOpen + '</span>' : '') + '</button>';
      }).join('') + '</div><button type="button" class="btn-primary tu-new-btn" data-tu-new>' + ic('plus', 20) + '<span>Log a touch-up</span></button></div>'
      : '<div class="tu-ch"><h3 class="m-card-title">Yours, last 60 days</h3></div>';
    var none = mgr ? { open: ['Nothing open', 'Every touch-up has been fixed.'], date: ['Nothing waiting for a date', 'Touch-ups move to Scheduled once they have a date.'], scheduled: ['Nothing scheduled', 'Set a date on a touch-up and it shows here.'], fixed: ['Nothing fixed yet', 'Fixed touch-ups show here.'] }[filter]
      : ['No touch-ups', 'Touch-ups on jobs you worked show here. Only ones marked “Our miss” cost the bonus.'];
    return '<section class="tu-card tu-listcard" aria-label="Touch-ups">' + head + (list.length ? '<div class="tu-list">' + sorted(list).map(rowHtml).join('') + '</div>' : '<div class="tu-none"><b>' + none[0] + '</b><p>' + none[1] + '</p></div>') +
      (!mgr ? '<p class="tu-note">' + ic('check', 18) + '<span>Only touch-ups marked “Our miss” cost the +5 no touch-ups bonus.</span></p>' : '') + '</section>';
  }
  function patternsHtml(){
    if(!isMgr()) return '';
    var since = addDays(today(), -30), list = rows.filter(function(r){ return reportedOn(r) >= since; });
    var ours = list.filter(function(r){ return r.verdict === 'our'; }).length, per = {}, miss = {};
    list.filter(counts).forEach(function(r){ (r.crewNames || []).forEach(function(n){ per[n] = (per[n] || 0) + 1; }); (r.miss || []).forEach(function(k){ miss[k] = (miss[k] || 0) + 1; }); });
    var people = Object.keys(per).sort(function(a, b){ return per[b] - per[a] || a.localeCompare(b); }).slice(0, 6), top = people.length ? per[people[0]] : 1;
    var ms = Object.keys(miss).sort(function(a, b){ return miss[b] - miss[a]; }).slice(0, 4);
    return '<section class="tu-card tu-pat" aria-label="Last 30 days"><div class="tu-ch"><h3 class="m-card-title">Last 30 days</h3><span class="tu-only">Managers only</span></div>' +
      (list.length ? '<p class="tu-quiet">' + plural(list.length, 'touch-up', 'touch-ups') + ', ' + ours + ' marked our miss. Only our misses cost the +5.</p>' +
        '<div class="tu-bars">' + people.map(function(n){ return '<div class="tu-bar"><b>' + esc(first(n)) + '</b><i><u style="width:' + Math.round(per[n] / top * 100) + '%"></u></i><em>' + per[n] + '</em></div>'; }).join('') + '</div>' +
        (ms.length ? '<div class="tu-rt tu-most"><span>Most missed:</span>' + ms.map(function(k){ return '<span class="tu-tag is-plain">' + esc(name(MISS, k) || k) + ' ' + miss[k] + '</span>'; }).join('') + '</div>' : '')
        : '<div class="tu-none"><b>A clean month</b><p>No touch-ups in the last 30 days.</p></div>') + '</section>';
  }

  // ---------- painting ----------
  function paintStatus(){
    var box = $('touchups-root'); if(!box || loaded) return;
    var err = !loading && loadErr;
    var hero = window.hqHero ? (err
      ? hqHero({ icon: 'squeegee', title: 'Touch-ups', sub: 'Not loaded', cls: 'pgx-tu', body: '<div class="pgh-big tu-calm">Couldn’t load touch-ups</div><p class="pgh-sub">' + esc(loadErr) + '</p><button type="button" class="pgh-btn" data-tu-retry>' + ic('refresh', 20) + '<span>Try again</span></button>' })
      : hqHero({ icon: 'squeegee', title: 'Touch-ups', sub: 'Loading…', cls: 'pgx-tu', body: '<p class="pgh-sub" role="status">Loading touch-ups…</p>' })) : '';
    box.innerHTML = '<div class="tu-page">' + hero + (err ? '<section class="tu-card tu-state" role="alert"><b>Couldn’t load touch-ups</b><p>' + esc(loadErr) + '</p><button type="button" class="btn-secondary" data-tu-retry>Try again</button></section>'
      : '<section class="tu-card m-skel-card tu-state" aria-busy="true"><span class="m-skel m-skel-line" style="width:40%"></span><span class="m-skel m-skel-block"></span></section>') + '</div>';
  }
  function render(){
    var box = $('touchups-root'); if(!box || !loaded) return;
    box.innerHTML = '<div class="tu-page' + (isMgr() ? ' is-mgr' : '') + '">' + heroHtml() + '<div class="tu-cols"><div class="tu-main">' + summaryHtml() + listHtml() + '</div>' + (isMgr() ? '<div class="tu-side">' + patternsHtml() + '</div>' : '') + '</div></div>';
  }
  function paint(){ render(); renderHome(); navCount(); }
  function navCount(){
    if(!window.hhNavCount) return;
    var n = isMgr() ? rows.filter(function(r){ return st(r) === 'open'; }).length : rows.filter(function(r){ return mine(r) && st(r) !== 'fixed'; }).length;
    try{ window.hhNavCount('touchups', n); }catch(e){}
  }
  // Home: a card for managers while touch-ups are open (red when one is overdue for a date).
  function renderHome(){
    var dash = $('employee-dashboard'); if(!dash) return;
    var box = $('tu-home');
    if(!box){ box = document.createElement('div'); box.id = 'tu-home'; box.className = 'tu-home'; var h = dash.querySelector('.ed-head'); dash.insertBefore(box, h ? h.nextSibling : dash.firstChild); }
    var op = isMgr() ? rows.filter(function(r){ return st(r) !== 'fixed'; }) : [], lt = op.filter(late).length;
    box.hidden = !op.length;
    box.innerHTML = op.length ? '<div class="tu-notice' + (lt ? ' is-late' : '') + '"><span class="tu-lead">' + ic('squeegee', 20) + '</span><span class="tu-tx"><b>' + plural(op.length, 'open touch-up', 'open touch-ups') + (lt ? ', ' + lt + ' overdue' : '') + '</b><small>' + esc(op.slice(0, 3).map(function(r){ return r.customer; }).join(', ')) + '</small></span><button type="button" class="btn-primary" data-tu-go>Open</button></div>' : '';
  }

  // ---------- one touch-up ----------
  function openOne(r){
    if(!window.hhSheet || !r) return;
    var mgr = isMgr(), s = st(r), body = document.createElement('div'); body.className = 'tu-detail'; wireDates(body);
    var step = function(lab, cls){ return '<div class="' + cls + '"><i></i>' + esc(lab) + '</div>'; };
    var src = name(SRC, r.source);
    body.innerHTML = '<div class="tu-dh"><div><h3>' + esc(r.customer || 'Touch-up') + '</h3>' + (r.address ? '<p>' + esc(r.address) + '</p>' : '') + (r.issue ? '<p>' + esc(r.issue) + '</p>' : '') + '</div>' + (late(r) ? '<span class="tu-tag is-bad">Overdue</span>' : '') + '</div>' +
      '<div class="tu-steps">' + step('Reported ' + fmtDate(reportedOn(r)), 'is-done') + step(s === 'open' ? 'Schedule' : 'Scheduled' + (r.schedDate ? ' ' + fmtDate(r.schedDate) : ''), s === 'open' ? 'is-now' : 'is-done') + step(s === 'fixed' ? 'Fixed' + (r.fixedOn ? ' ' + fmtDate(r.fixedOn) : '') : 'Fixed', s === 'fixed' ? 'is-done' : s === 'scheduled' ? 'is-now' : '') + '</div>' +
      '<div class="tu-rt">' + missTags(r) + '</div>' +
      '<dl class="tu-kv">' + (src ? '<dt>Came in by</dt><dd>' + esc(src) + '</dd>' : '') + (r.smJob ? '<dt>ServiceMinder</dt><dd>' + esc(r.smJob) + '</dd>' : '') +
        (r.jobDate ? '<dt>Original job</dt><dd>' + esc(fmtDate(r.jobDate)) + '</dd>' : '') + '<dt>Crew</dt><dd>' + esc((r.crewNames || []).join(', ') || 'Not set') + '</dd>' +
        (r.byName && mgr ? '<dt>Logged by</dt><dd>' + esc(r.byName) + '</dd>' : '') +
        ((r.photos || []).length ? '<dt>Photos</dt><dd>' + r.photos.map(function(p, i){ return '<button type="button" class="tu-link" data-tu-photo="' + esc(p) + '">Photo ' + (i + 1) + '</button>'; }).join(' ') + '</dd>' : '') + '</dl>' +
      (mgr ? '<div class="tu-form"><div class="tu-lab" id="tu-v-lab">Verdict <small>Only “Our miss” costs the crew the +5 no touch-ups bonus.</small></div><div class="m3-chips" role="radiogroup" aria-labelledby="tu-v-lab">' + VERDICT.map(function(v){ return '<button type="button" class="m3-chip" role="radio" data-tu-v="' + v[0] + '" aria-checked="' + (r.verdict === v[0]) + '">' + v[1] + '</button>'; }).join('') + '</div>' +
        (s !== 'fixed' ? '<div class="tu-two">' + dateField('tu-sched', 'Return visit', r.schedDate || '', 'Pick a day', { min: today() }) + '<label class="m3-field"><span>Who’s going (optional)</span><select id="tu-who"><option value="">Not set</option></select></label></div>' + calBox('tu-sched') : '') + '</div>'
        : '<p class="tu-quiet">' + (r.verdict === 'not' || r.verdict === 'good' ? 'This one doesn’t count against your bonus.' : r.verdict === 'our' ? 'Marked “Our miss”, so it counts against the +5 for that week.' : 'A manager hasn’t given a verdict yet.') + '</p>');
    body.addEventListener('click', function(e){
      var p = e.target.closest('[data-tu-photo]'); if(p){ HubDB.fileUrl(BUCKET, p.getAttribute('data-tu-photo')).then(function(u){ if(u) window.open(u, '_blank', 'noopener'); else snack('That photo couldn’t be opened.', { kind: 'error' }); }); return; }
      var v = e.target.closest('[data-tu-v]'); if(v){ var on = v.getAttribute('aria-checked') !== 'true'; body.querySelectorAll('[data-tu-v]').forEach(function(x){ x.setAttribute('aria-checked', String(x === v && on)); }); }
    });
    if(mgr && s !== 'fixed') staff().then(function(list){ var sel = body.querySelector('#tu-who'); if(!sel) return; list.forEach(function(p){ var o = document.createElement('option'); o.value = p.display_name || ''; o.textContent = p.display_name || p.email; if(p.display_name && p.display_name === r.schedWho) o.selected = true; sel.appendChild(o); }); });
    function picked(){ var b = body.querySelector('[data-tu-v][aria-checked="true"]'); return b ? b.getAttribute('data-tu-v') : ''; }
    function saveDetail(fix){
      var ch = { verdict: picked() };
      var d = body.querySelector('#tu-sched'), w = body.querySelector('#tu-who');
      if(d){ ch.schedDate = d.value; ch.schedWho = w ? w.value : ''; if(s !== 'fixed') ch.status = d.value ? 'scheduled' : 'open'; }
      if(fix){ ch.status = 'fixed'; ch.fixedOn = today(); ch.fixedBy = (w && w.value) || r.schedWho || myName(); }
      return save(r, ch).then(function(){ snack(fix ? 'Marked fixed' : ch.status === 'scheduled' && s === 'open' ? 'Scheduled for ' + fmtDate(ch.schedDate) : 'Touch-up saved'); return true; })
        .catch(function(e){ snack('Couldn’t save: ' + errText(e), { kind: 'error' }); return false; });
    }
    var actions = !mgr ? [{ label: 'Close', kind: 'text', run: function(){} }]
      : s === 'fixed' ? [{ label: 'Delete', kind: 'text', run: function(){ remove(r, sheet); return false; } }, { label: 'Reopen', kind: 'outlined', run: function(){ return save(r, { status: r.schedDate ? 'scheduled' : 'open', fixedOn: '', fixedBy: '' }).then(function(){ snack('Reopened'); return true; }); } }, { label: 'Save', kind: 'filled', run: function(){ return saveDetail(false); } }]
      : [{ label: 'Delete', kind: 'text', run: function(){ remove(r, sheet); return false; } }, { label: 'Mark fixed', kind: 'outlined', run: function(){ return saveDetail(true); } }, { label: 'Save', kind: 'filled', run: function(){ return saveDetail(false); } }];
    var sheet = window.hhSheet({ title: 'Touch-up', body: body, wide: 520, actions: actions });
  }
  async function remove(r, sheet){
    var ok = window.hqConfirm ? await window.hqConfirm('Delete this touch-up?\n\n' + (r.customer || '')) : window.confirm('Delete this touch-up?');
    if(!ok) return;
    var res = await db().from('hub_callbacks').delete().eq('id', r.id);
    if(res.error){ snack('Couldn’t delete: ' + errText(res.error), { kind: 'error' }); return; }
    rows = rows.filter(function(x){ return x !== r; }); paint(); if(sheet) sheet.close(); snack('Touch-up deleted');
  }


  // ---------- date fields: the app's own month calendar (js/hq-datepick.js), not the browser's ----------
  // A read-only field shows the day; the chosen YYYY-MM-DD sits in a hidden input with the field's id, so .value works as before.
  function dateField(id, label, val, ph, lim){
    return '<label class="m3-field tu-datef"><span>' + esc(label) + '</span><input type="text" readonly id="' + id + '-show" data-tu-date="' + id + '" value="' + esc(val ? fmtLong(val) : '') + '" placeholder="' + esc(ph) + '" aria-haspopup="dialog" aria-expanded="false"' +
      (lim.min ? ' data-min="' + lim.min + '"' : '') + (lim.max ? ' data-max="' + lim.max + '"' : '') + '></label><input type="hidden" id="' + id + '" value="' + esc(val) + '">';
  }
  function calBox(id){ return '<div class="tu-cal" id="' + id + '-cal" hidden></div>'; }
  function fmtLong(k){ return new Date(k + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); }
  function wireDates(body){
    body.addEventListener('click', function(e){
      var f = e.target.closest('[data-tu-date]'); if(f){ toggleCal(body, f); return; }
      var c = e.target.closest('[data-tu-clear]'); if(c){ var id = c.getAttribute('data-tu-clear'); setDate(body, id, ''); }
    });
    body.addEventListener('keydown', function(e){ var f = e.target.closest && e.target.closest('[data-tu-date]'); if(f && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown')){ e.preventDefault(); toggleCal(body, f); } });
  }
  function setDate(body, id, k){
    var h = body.querySelector('#' + id), show = body.querySelector('#' + id + '-show'), cal = body.querySelector('#' + id + '-cal');
    h.value = k; show.value = k ? fmtLong(k) : ''; if(cal){ cal.hidden = true; cal.innerHTML = ''; } show.setAttribute('aria-expanded', 'false'); show.focus();
  }
  function toggleCal(body, f){
    var id = f.getAttribute('data-tu-date'), cal = body.querySelector('#' + id + '-cal'); if(!cal || !window.hqDatePick) return;
    body.querySelectorAll('.tu-cal').forEach(function(x){ if(x !== cal){ x.hidden = true; x.innerHTML = ''; } });
    body.querySelectorAll('[data-tu-date]').forEach(function(x){ if(x !== f) x.setAttribute('aria-expanded', 'false'); });
    if(!cal.hidden){ cal.hidden = true; cal.innerHTML = ''; f.setAttribute('aria-expanded', 'false'); return; }
    cal.hidden = false; f.setAttribute('aria-expanded', 'true');
    var pick = document.createElement('div'), min = f.getAttribute('data-min'), max = f.getAttribute('data-max'), cur = body.querySelector('#' + id).value;
    cal.appendChild(pick);
    window.hqDatePick(pick, { value: cur, onPick: function(k){
      if(min && k < min){ snack('Pick today or a later day.', { kind: 'error' }); return; }
      if(max && k > max){ snack('The job can’t be in the future.', { kind: 'error' }); return; }
      setDate(body, id, k);
    } });
    if(cur){ var b = document.createElement('button'); b.type = 'button'; b.className = 'tu-link tu-clear'; b.setAttribute('data-tu-clear', id); b.textContent = 'Clear date'; cal.appendChild(b); }
    setTimeout(function(){ var d = pick.querySelector('[tabindex="0"]'); if(d) d.focus(); cal.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30);
  }

  // ---------- log a touch-up ----------
  function chipGroup(id, list, multi, icons){
    return '<div class="m3-chips tu-chips" id="' + id + '" role="' + (multi ? 'group' : 'radiogroup') + '">' + list.map(function(x, i){
      return '<button type="button" class="m3-chip" role="' + (multi ? 'checkbox' : 'radio') + '" data-v="' + esc(x[0]) + '" aria-checked="false">' + (icons && x[2] ? ic(x[2], 16) : '') + esc(x[1]) + '</button>'; }).join('') + '</div>';
  }
  function openForm(){
    if(!window.hhSheet || !isMgr()) return;
    var body = document.createElement('div'); body.className = 'tu-form'; wireDates(body);
    body.innerHTML = '<label class="m3-field"><span>Customer name <i class="tu-req">*</i></span><input id="tu-customer" maxlength="120" autocomplete="off" placeholder="First and last name"></label>' +
      '<label class="m3-field"><span>Address <i class="tu-req">*</i></span><input id="tu-address" maxlength="200" autocomplete="off" placeholder="Street, city"></label>' +
      '<div class="tu-lab" id="tu-miss-lab">What was missed <i class="tu-req">*</i></div>' + chipGroup('tu-miss', MISS, true) +
      '<label class="m3-field"><span>Details (optional)</span><textarea id="tu-issue" rows="2" maxlength="500" placeholder="Which windows, what the customer said"></textarea></label>' +
      '<div class="tu-lab">Came in by</div>' + chipGroup('tu-src', SRC, false, true) +
      '<div class="tu-two">' + dateField('tu-job', 'Original job', '', 'Pick a day', { max: today() }) + '<label class="m3-field"><span>ServiceMinder job (optional)</span><input id="tu-sm" maxlength="40" autocomplete="off" placeholder="Job number"></label></div>' + calBox('tu-job') +
      '<div class="tu-lab">Crew</div><div class="m3-chips tu-chips" id="tu-crew" role="group"><span class="tu-quiet">Loading the team…</span></div>' +
      '<label class="tu-photo"><input type="file" id="tu-photos" accept="image/*" multiple>' + ic('camera', 20) + '<span>Add a photo</span><small>optional</small></label>';
    body.addEventListener('click', function(e){
      var c = e.target.closest('.tu-chips [data-v]'); if(!c) return;
      var g = c.parentNode, multi = g.getAttribute('role') === 'group', on = c.getAttribute('aria-checked') !== 'true';
      if(!multi) g.querySelectorAll('[data-v]').forEach(function(x){ x.setAttribute('aria-checked', 'false'); });
      c.setAttribute('aria-checked', String(multi ? on : true));
    });
    body.querySelector('#tu-photos').addEventListener('change', function(){ var n = this.files.length, l = body.querySelector('.tu-photo span'); l.textContent = n ? plural(n, 'photo', 'photos') + ' added' : 'Add a photo'; });
    staff().then(function(list){
      var g = body.querySelector('#tu-crew'); if(!g) return;
      var techs = list.filter(function(p){ return !/^(sales)$/.test(String(p.role || '')); });
      g.innerHTML = techs.length ? techs.map(function(p){ var n = p.display_name || p.email || ''; return '<button type="button" class="m3-chip tu-crewchip" role="checkbox" data-v="' + esc(p.user_id) + '" data-name="' + esc(n) + '" aria-checked="false"><span class="tu-av" style="background:' + tint(n) + '">' + esc(initials(n)) + '</span>' + esc(first(n)) + '</button>'; }).join('') : '<span class="tu-quiet">Couldn’t load the team.</span>';
    });
    function on(id){ return Array.prototype.slice.call(body.querySelectorAll('#' + id + ' [aria-checked="true"]')); }
    function submit(){
      var customer = body.querySelector('#tu-customer').value.trim(), address = body.querySelector('#tu-address').value.trim(), miss = on('tu-miss').map(function(b){ return b.getAttribute('data-v'); });
      if(!customer || !address || !miss.length){ snack(!customer ? 'Add the customer’s name.' : !address ? 'Add the address.' : 'Pick what was missed.', { kind: 'error' }); var f = body.querySelector(!customer ? '#tu-customer' : !address ? '#tu-address' : '#tu-miss [data-v]'); if(f) f.focus(); return false; }
      var crew = on('tu-crew'), src = on('tu-src')[0], files = body.querySelector('#tu-photos').files;
      return uploadPhotos(files).then(function(photos){
        var data = { customer: customer, address: address, miss: miss, missNames: miss.map(function(k){ return name(MISS, k); }), issue: body.querySelector('#tu-issue').value.trim(),
          source: src ? src.getAttribute('data-v') : '', smJob: body.querySelector('#tu-sm').value.trim(), jobDate: body.querySelector('#tu-job').value,
          reported: today(), crew: crew.map(function(b){ return b.getAttribute('data-v'); }), crewNames: crew.map(function(b){ return b.getAttribute('data-name'); }),
          status: 'open', verdict: '', photos: photos };
        return db().from('hub_callbacks').insert({ id: HubDB.newId(), data: data }).then(function(res){
          if(res.error) throw res.error;
          snack('Touch-up logged' + (crew.length ? '. The crew has been told.' : '')); filter = 'open'; load(); return true;
        });
      }).catch(function(e){ snack('Couldn’t log it: ' + errText(e), { kind: 'error' }); return false; });
    }
    window.hhSheet({ title: 'Log a touch-up', body: body, wide: 520, actions: [{ label: 'Cancel', kind: 'text', run: function(){} }, { label: 'Log touch-up', kind: 'filled', run: submit }] });
    setTimeout(function(){ var c = body.querySelector('#tu-customer'); if(c) c.focus(); }, 250);
  }

  // ---------- wiring ----------
  document.addEventListener('click', function(e){
    var t = e.target.closest && e.target.closest('[data-tu-open],[data-tu-new],[data-tu-filter],[data-tu-retry],[data-tu-go]'); if(!t) return;
    if(t.hasAttribute('data-tu-retry')){ if(!loading){ t.disabled = true; load(); } return; }
    if(t.hasAttribute('data-tu-go')){ if(window.goTo) window.goTo('touchups'); return; }
    if(t.hasAttribute('data-tu-filter')){ filter = t.getAttribute('data-tu-filter'); render(); return; }
    if(t.hasAttribute('data-tu-new')){ openForm(); return; }
    var r = rows.filter(function(x){ return x.id === t.getAttribute('data-tu-open'); })[0]; if(r) openOne(r);
  });
  window.addEventListener('online', function(){ if(!loaded && !loading && loadErr) load(); });
  function openId(id){
    if(!id) return; var tries = 0;
    (function go(){ var r = rows.filter(function(x){ return x.id === id; })[0]; if(r) openOne(r); else if(tries++ < 20) setTimeout(go, 300); })();
  }
  function start(){
    var fabTries = 0;
    (function fab(){ if(window.hhFab) window.hhFab('touchups', { label: 'Log a touch-up', icon: 'plus', show: isMgr, run: openForm }); else if(fabTries++ < 40) setTimeout(fab, 100); })();
    var tries = 0;
    (function wait(){ if(window.authUser && db()){ load(); } else if(tries++ < 120) setTimeout(wait, 500); })();
  }
  window.addEventListener('hh:signed-in', function(){ rows = []; loaded = false; filter = 'open'; staffList = []; if(chan && db()){ try{ db().removeChannel(chan); }catch(e){} chan = null; } load(); });
  // "Reported 2 days ago" and overdue move on at midnight without a database change.
  setInterval(function(){ if(loaded) paint(); }, 600000);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.hqTouchups = { reload: load, open: openId, add: openForm, rows: function(){ return rows; } };
  window.hqLogTouchup = function(){ if(window.goTo) window.goTo('touchups'); setTimeout(openForm, 120); };
})();
