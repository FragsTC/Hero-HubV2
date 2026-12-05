# Pages

## Home on phones (`#home` > `#mdash`), the key page

Entry: `HeroHub_v104/js/mob-dash.js` (498 lines). Vanilla IIFE; no imports. It reads globals other scripts define, so the
dependency tree below is "what must be loaded" rather than an import graph. Screen container: `index.html` line 220
(`#home`) and 223 (`#employee-dashboard`, whose desktop children are hidden while `#mdash` shows).

Dependencies:
- `HeroHub_v104/index.html` (screen markup, script and stylesheet order, early `data-theme` script)
- CSS (load order as in index.html)
  - `css/materialm.css` (tokens `--m-*`, Inter @font-face, `.m-card`, `.btn-primary`, depth blocks 2308-2336)
  - `css/page-hero.css` (`--hq-sparkles` motif used by `.md-hero`)
  - `css/pgx-work.css` (lines 212-216: trend tile area and peak dot)
  - `css/m3.css` (nav bar / rail base, FAB, snackbar)
  - `css/equip-requests.css` (`.eq-home` card a tech sees under the hero)
  - `css/mob-dash.css` (all `#mdash` / `md-*` styles, pill tab bar, side dock, wide phones)
  - `css/pgx-polish.css` (labelled pill tab bar, loaded last)
  - `assets/fonts/inter-latin-var.woff2`
- JS (globals mob-dash.js calls)
  - `js/icons.js` -> `hhIcon(name, size)`
  - `js/vendor/supabase.min.js`, `js/config.js`, `js/hub-db.js` -> `HubDB.client`, `HubDB.getMap`, `HubDB.list`
  - `js/app.js` -> `goTo`, `hubSwitchTab`, `assetToday`, `assetBuildInventory`, `wh541WeatherCode`, `hh36WeatherIconName`, `employeeDashboardLoad`
  - `js/auth.js` -> `authUser` (uid, username, role, email), `hhAfterSignIn`
  - `js/m3.js` -> `hhSnack`, the tab bar / rail / side dock
  - `js/layout.js` -> `hhAccountMenu` (account popover from the avatar), `#m-search-pill` (search), top bar
  - `js/notify.js` -> `hhNotify.unread()`, `hhNotify.togglePanel()`
  - `js/checks.js` -> `hqChecks.rows()`, `hqChecks.reload()` (Checks to collect)
  - `js/equip-requests.js` -> `hqEquip.rows()`, `#eq-home` card (Gear for tomorrow; tech "bring these items")
  - `js/today.js` -> `hqTruckWeek.compute`, `hqTodayData`
  - `js/page-truck.js` -> `hhMyTruck`
  - `js/fieldops.js` -> `foOpenMyDay('start'|'end')`
  - `js/boards.js` (lazy, js/lazy.js) -> `hqBoards.openItem`
  - `js/calc.js` -> `hqCalcOpen`
  - `js/shoutout.js` -> `hhShoutOpen`
- Data (Supabase): `hub_pw_logs`, `hub_truck_inspections`, `hub_calendar_events`, rpc `hub_team_time_off`,
  rpc `hub_upsell_goal`, `hub_boards`/`hub_board_columns`/`hub_board_items`, `quotes` (commercial), `hub_res_quotes`
  (residential), rpc `hub_check_receive`; techs also `hub_leaderboard`, `hub_upsells`, `hub_recognition`.

Minimal context set for a design call: `theme.md` Part 1, css/mob-dash.css 1-149 + 300-339, js/mob-dash.js 160-225 and
332-431, css/page-hero.css 133-136, plus the pill tab bar CSS (mob-dash.css 150-178, pgx-polish.css 7-15).

### Page structure (manager / admin)

Narrow phone (< 720px), one column, top to bottom (`render()` line 417):
1. `heroMgr` navy hero: notch (search, bell), avatar + "Morning, {first}" + date, "{First}'s board, this week",
   "N of M done", segmented status bar + legend, the one board item that most needs them (priority pill), then two
   buttons "Open my board" (white) and "Start day"/"End day" (blue). Sparkles under the notch.
2. "Checks to collect" section: summary card "Still with techs $X N checks" + a row per tech (initials avatar, name,
   "N days" red pill when 5+ days old, "N checks, $X", outlined "Mark received").
3. "Gear for tomorrow" (only if requests exist): 3 stat tiles Seen / Waiting / Overdue + rows with "Open".
4. "Recent quotes": 3 stat tiles (This week / Quoted / Over $1k) + card with the 3 newest quotes (icon square,
   title + Residential/Commercial pill, "$total, who, when", navy "Open").
5. Team upsells card (butter tint): "Team upsells, {Month}", "$sold of $goal", progress bar, "N% of goal" / "N days left", round arrow.
6. Floating pill tab bar.

Wide phone / foldable inner screen (720-1023px, `two()` line 405, manager branch line 410): top row = `heroMgr`
(1.1fr, account button in a top-left cut-out) | `goalCard` (1fr, search + bell in its top-right cut-out, 46px value);
below, left column = Checks to collect + Gear for tomorrow, right column = Recent quotes. Rail on the left.

### Manager render branch: quoted with line numbers

Hero (`heroMgr`):

`js/mob-dash.js` lines 203-225

```js
  function heroMgr(sh0){
    var b = S.board, sub = dateLine(), body;
    if(!b) body = '<div class="md-blabel">Your board, this week</div><div class="md-htitle" style="margin-top:4px">Loading…</div>';
    else {
      var total = b.done + b.working + b.stuck + b.todo;
      var parts = [['Done', b.done, '#5EE3A1'], ['Working', b.working, '#3FA2E8'], ['Stuck', b.stuck, '#FF6B55'], ['Not started', b.todo, 'rgba(255,255,255,.35)']];
      body = '<div class="md-blabel">' + esc(first(me().username)) + '’s board, this week</div>' +
        (b.failed || total ? '<div class="md-htitle" style="margin-top:4px">' + (b.failed ? 'Couldn\u2019t load your board' : b.done + ' of ' + total + ' done') + '</div>'
          : '<div class="md-htitle is-calm">You\u2019re all clear</div><div class="md-hsub">Nothing is assigned to you right now.</div>') +
        (total ? '<div class="md-sbar" role="img" aria-label="' + parts.map(function(p){ return p[1] + ' ' + p[0].toLowerCase(); }).join(', ') + '">' + parts.filter(function(p){ return p[1]; }).map(function(p){ return '<b style="flex:' + p[1] + ';background:' + p[2] + '"></b>'; }).join('') + '</div>' +
          '<div class="md-lg">' + parts.map(function(p){ return '<span><i style="background:' + p[2] + '"></i>' + p[0] + ' ' + p[1] + '</span>'; }).join('') + '</div>' : '');
      var top = b.items[0];
      if(top){
        var pc = priRank(top.pri) === 0 ? 'u' : priRank(top.pri) === 1 ? 'h' : 'm';
        var why = top.late ? 'Overdue since ' + DOW[dayOf(top.due).getDay()] : top.stuck ? 'Stuck, ' + top.board : top.due ? 'Due ' + (top.due === today() ? 'today' : DOW[dayOf(top.due).getDay()]) : top.board;
        body += '<button type="button" class="md-bi" data-md="item" data-id="' + esc(top.id) + '"><span class="ck" aria-hidden="true"></span><span class="t"><b>' + esc(top.title) + '</b><span>' + esc(why) + '</span></span>' + (top.pri ? '<span class="md-pr ' + pc + '">' + esc(top.pri) + '</span>' : '') + '</button>';
      }
    }
    var on = sh0.state === 'on';
    return '<section class="md-hero is-dark" aria-label="My board">' + (W ? '' : notch()) + who(greet(), sub) + body +
      '<div class="md-hbtns"><button type="button" class="md-hbtn" data-md="board">Open my board</button>' +
      '<button type="button" class="md-hbtn is-blue" data-md="' + (on ? 'end' : 'start') + '">' + ic(on ? 'sunset' : 'sunrise', 20) + (on ? 'End day' : 'Start day') + '</button></div></section>';
  }
```

Sections (`checksCard`, `equipState`, `gearCard`, `quotesCard` with its three stat tiles and quote rows, `goalCard` = Team upsells card):

`js/mob-dash.js` lines 332-385

```js
  // Manager sections.
  function checksCard(){
    var rows = ((window.hqChecks && window.hqChecks.rows ? window.hqChecks.rows() : []) || []).filter(function(r){ return r.status === 'out'; });
    if(!rows.length) return sh('Checks to collect', 'Checks', 'checks') + '<div class="md-empty">Every check has been handed in.</div>';
    var by = {};
    rows.forEach(function(r){ var k = r.created_by || r.created_by_name; if(!by[k]) by[k] = { name: r.created_by_name || 'Someone', n: 0, amt: 0, oldest: 0, ids: [] }; var g = by[k], t = Date.parse(r.created_at) || 0; g.n++; g.amt += Number(r.amount || 0); g.ids.push(r.id); if(t && (!g.oldest || t < g.oldest)) g.oldest = t; });
    var groups = Object.keys(by).map(function(k){ return by[k]; }).sort(function(a, b){ return a.oldest - b.oldest; });
    var sum = rows.reduce(function(a, r){ return a + Number(r.amount || 0); }, 0);
    return sh('Checks to collect', 'Checks', 'checks') + '<div class="md-ck"><div class="l">Still with techs</div><div class="v">' + money(sum) + ' <small>' + plural(rows.length, 'check') + '</small></div>' +
      groups.map(function(g){
        var age = g.oldest ? Math.floor((Date.now() - g.oldest) / 86400000) : 0;
        return '<div class="md-row"><span class="md-ra" style="background:' + tint(g.name) + '">' + esc(initials(g.name)) + '</span><div class="md-rt"><b>' + esc(first(g.name)) + (age >= 5 ? '<span class="md-pill r">' + age + ' days</span>' : '') + '</b><span>' + plural(g.n, 'check') + ', ' + money(g.amt) + '</span></div>' +
          '<button type="button" class="md-rcv" data-md="receive" data-ids="' + esc(g.ids.join(',')) + '" aria-label="Mark ' + esc(first(g.name)) + '’s ' + plural(g.n, 'check') + ' received">Mark received</button></div>';
      }).join('') + '</div>';
  }
  function equipState(r){
    if(r.status === 'seen') return 'seen';
    var cut = dayOf(addDays(r.job_date, -1)); cut.setHours(18, 0, 0, 0);
    return r.reminded_at || Date.now() >= cut.getTime() ? 'overdue' : 'waiting';
  }
  function gearCard(){
    var tm = addDays(today(), 1), rows = ((window.hqEquip && window.hqEquip.rows ? window.hqEquip.rows() : []) || []).filter(function(r){ return r.job_date === tm && r.status !== 'cancelled'; });
    if(!rows.length) return '';
    var c = { seen: 0, waiting: 0, overdue: 0 }; rows.forEach(function(r){ c[equipState(r)]++; });
    var list = rows.filter(function(r){ return equipState(r) !== 'seen'; }).sort(function(a, b){ return (equipState(a) === 'overdue' ? 0 : 1) - (equipState(b) === 'overdue' ? 0 : 1); });
    return sh('Gear for tomorrow', 'Requests', 'requests') +
      '<div class="md-seg3"><div class="md-mint"><b>' + c.seen + '</b><span>Seen</span></div><div class="md-butter"><b>' + c.waiting + '</b><span>Waiting</span></div><div class="is-bad"><b>' + c.overdue + '</b><span>Overdue</span></div></div>' +
      (list.length ? '<div class="md-card">' + list.slice(0, 4).map(function(r){
        var st = equipState(r), items = (r.items || []).map(function(i){ return i && (i.name || i); }).filter(Boolean);
        return '<div class="md-row"><span class="md-ra" style="background:' + tint(r.assignee_name) + '">' + esc(initials(r.assignee_name)) + '</span><div class="md-rt"><b>' + esc(items[0] || 'Equipment') + (items.length > 1 ? ' +' + (items.length - 1) : '') + '<span class="md-pill ' + (st === 'overdue' ? 'r' : 'y') + '">' + (st === 'overdue' ? 'Overdue' : 'Waiting') + '</span></b><span>' + esc([first(r.assignee_name), r.job].filter(Boolean).join(', ')) + '</span></div><button type="button" class="md-act" data-md="requests">Open</button></div>';
      }).join('') + '</div>' : '');
  }
  function quotesCard(){
    var q = S.quotes; if(!q) return sh('Recent quotes', 'Quotes', 'quotes') + '<div class="md-skel"></div>';
    if(!q.length) return sh('Recent quotes', 'Quotes', 'quotes') + '<div class="md-empty">No quotes saved yet.</div>';
    var from = dayOf(monday(today())).getTime(), wk = q.filter(function(x){ return x.at >= from; });
    var sum = wk.reduce(function(a, x){ return a + x.total; }, 0), big = wk.filter(function(x){ return x.total >= 1000; }).length;
    function when(t){ var d = new Date(t), k = ymd(d); return k === today() ? 'today' : k === addDays(today(), -1) ? 'yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
    return sh('Recent quotes', 'Quotes', 'quotes') +
      '<div class="md-seg3"><div class="md-sky"><b>' + wk.length + '</b><span>This week</span></div><div class="md-mint"><b>' + kmoney(sum) + '</b><span>Quoted</span></div><div class="md-butter"><b>' + big + '</b><span>Over $1k</span></div></div>' +
      '<div class="md-card">' + q.slice(0, 3).map(function(x){
        var mineQ = norm(x.who) === norm(me().username) || norm(x.who) === norm(String(me().email || '').split('@')[0]);
        return '<div class="md-row"><span class="md-ri ' + (x.kind === 'r' ? 'md-mint' : 'md-sky') + '">' + ic('dollar', 20) + '</span><div class="md-rt"><b>' + esc(x.title) + '<span class="md-pill ' + (x.kind === 'r' ? 'b' : 'y') + '">' + (x.kind === 'r' ? 'Residential' : 'Commercial') + '</span></b><span>' + esc([money(x.total), mineQ ? 'you' : first(x.who), x.at ? when(x.at) : ''].filter(Boolean).join(', ')) + '</span></div>' +
          '<button type="button" class="md-act" data-md="quote" data-kind="' + x.kind + '" data-id="' + esc(x.id) + '">Open</button></div>';
      }).join('') + '</div>';
  }
  function goalCard(){
    var g = S.goal || {}, sold = Number(g.sold || 0), goal = Number(g.goal || 0), t = dayOf(today());
    var left = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() - t.getDate(), pct = goal ? Math.min(100, Math.round(sold / goal * 100)) : 0;
    var month = t.toLocaleDateString([], { month: 'long' });
    return '<button type="button" class="md-goal" data-md="upsells"><div class="l">Team upsells, ' + month + '</div><div class="v">' + money(sold) + (goal ? ' <small>of ' + money(goal) + '</small>' : '') + '</div>' +
      (goal ? '<div class="md-bar"><b style="width:' + pct + '%"></b></div><div class="md-barl"><span>' + pct + '% of goal</span><span>' + plural(left, 'day') + ' left</span></div>' : '<div class="md-barl" style="margin-top:8px"><span>No goal set this month</span><span>' + plural(left, 'day') + ' left</span></div>') +
      '<span class="md-go" aria-hidden="true">' + ic('chevron-right', 18) + '</span></button>';
  }
```

Render, including `two()` (the wide two-column layout) and the manager branches (wide: line 410, narrow: line 417):

`js/mob-dash.js` lines 387-431

```js
  // ---------- render ----------
  var host = null, tick = null;
  function ensureHost(){
    var dash = $('employee-dashboard'); if(!dash) return null;
    if(!host || !host.isConnected){ host = document.createElement('div'); host.id = 'mdash'; host.setAttribute('aria-label', 'Dashboard'); dash.insertBefore(host, dash.firstChild); host.addEventListener('click', onClick); }
    return host;
  }
  function render(){
    if(!me().uid || !phone()){ document.body.classList.remove('mdash-on'); return; }
    var h = ensureHost(); if(!h) return;
    document.body.classList.add('mdash-on');
    paintHome();
    var sh0 = shift(), html, eq = $('eq-home'), dash = $('employee-dashboard');
    // The "bring these items" card (js/equip-requests.js) is a tech's to-do: keep it, under the hero.
    if(eq && dash && h.contains(eq)) dash.appendChild(eq);
    var slot = '<div class="md-eq-slot"></div>';
    W = wideNow();
    document.body.classList.toggle('mdash-wide', W);
    function two(hero, side, left, right){
      return '<div class="md-top">' + hero + '<div class="md-side">' + notch() + side + '</div></div>' +
        '<div class="md-cols"><div class="md-col">' + left + '</div><div class="md-col">' + right + '</div></div>';
    }
    if(W){
      if(isMgr()) html = two(heroMgr(sh0), goalCard(), checksCard() + gearCard(), quotesCard());
      else if(sh0.state === 'on') html = two(heroClock(sh0), upsellTrend(), slot + week() + sh('Up next', 'Calendar', 'calendar') + timeline(today(), true),
        sh('At a glance') + '<div class="md-bento">' + checksTile() + shoutTile() + '</div>');
      else { var dw = S.day || today();
        html = two(heroTechBefore(sh0), upsellTrend(), slot + week() + sh(dw === today() ? 'Today' : dayOf(dw).toLocaleDateString([], { weekday: 'long' }), 'Calendar', 'calendar') + timeline(dw, false),
          sh('At a glance') + '<div class="md-bento">' + weatherTile() + rankTile() + '</div>'); }
    } else if(isMgr()){
      html = heroMgr(sh0) + checksCard() + gearCard() + quotesCard() + goalCard();
    } else if(sh0.state === 'on'){
      html = heroClock(sh0) + slot + week() + sh('Up next', 'Calendar', 'calendar') + timeline(today(), true) +
        sh('At a glance') + '<div class="md-bento">' + checksTile() + upsellTrend() + shoutTile() + '</div>';
    } else {
      var d = S.day || today();
      html = heroTechBefore(sh0) + slot + week() + sh(d === today() ? 'Today' : dayOf(d).toLocaleDateString([], { weekday: 'long' }), 'Calendar', 'calendar') + timeline(d, false) +
        sh('At a glance') + '<div class="md-bento">' + weatherTile() + upsellTrend() + rankTile() + '</div>';
    }
    h.innerHTML = html;
    var sl = h.querySelector('.md-eq-slot'); if(sl && eq) sl.appendChild(eq);
    clearInterval(tick); tick = null;
    var clk = h.querySelector('[data-md-clock]');
    if(clk) tick = setInterval(function(){ if(!clk.isConnected){ clearInterval(tick); return; } clk.innerHTML = clockText(+clk.getAttribute('data-md-clock')); }, 1000);
  }
```

Data shapes used by the branch (from `loadMgr`, `loadBoard`, lines 104-157): `S.board = { done, working, stuck, todo,
items: [{ id, title, board, pri, due, late, stuck }], failed? }`; `S.quotes = [{ kind: 'c'|'r', id, title, total, who, at }]`;
`S.goal = { sold, goal }`; check rows `{ id, status:'out', amount, created_by, created_by_name, created_at }`;
equipment rows `{ job_date, status, reminded_at, items[], assignee_name, job }`.

### Sample content for mockups (realistic, matches the copy rules)

- Hero: "Morning, Dana" / "Thursday, December 4"; "Dana's board, this week"; "7 of 12 done"; legend Done 7, Working 3,
  Stuck 1, Not started 1; top item "Order squeegee channels" / "Overdue since Wed" / pill "High".
- Checks to collect: "$1,840 4 checks"; Marcus 2 checks, $960 (pill "6 days"); Alex 1 check, $480; Jordan 1 check, $400.
- Recent quotes tiles: 9 This week, $14.2k Quoted, 4 Over $1k; rows "Oak Park HOA" Commercial "$3,200, you, today",
  "Lee, 14 Pine St" Residential "$640, Alex, yesterday", "Brier Creek Dental" Commercial "$1,150, Jordan, Dec 2".
- Team upsells, December: "$4,320 of $6,000", 72% of goal, 27 days left.

## Other phone pages

Every other page uses the shared page header `hqHero()` (layouts.md section 6) followed by stacked `.m-card`s; their
entries are the `js/page-*.js` / feature files listed in routes.md. Not traced here.
