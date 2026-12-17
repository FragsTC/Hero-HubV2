/* Workspace model: turns every manager's board rows into one flat task list for Today and Tasks.
   Pure functions, no DOM and no database. Browser: window.hqWsModel. Node: module.exports (tests). */
(function(root){
  'use strict';
  var BUCKETS = ['late', 'today', 'week', 'later', 'none'];
  var PRI_NAMES = ['Urgent', 'High', 'Medium', 'Low'];

  function ymd(v){ return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; }
  function dayNum(s){ var p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5; }
  function fromNum(n){ var d = new Date(n * 864e5); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  function addDays(s, n){ return fromNum(dayNum(s) + n); }
  // Monday of the week holding s (weeks run Monday to Sunday).
  function weekStartOf(s){ var n = dayNum(s), dow = (new Date(n * 864e5).getUTCDay() + 6) % 7; return fromNum(n - dow); }
  function labelsOf(col){ return (col && col.settings && Array.isArray(col.settings.labels)) ? col.settings.labels : []; }
  function labelOf(col, id){ return labelsOf(col).filter(function(l){ return l && l.id === id; })[0] || null; }

  function bucketOf(due, today){
    var d = ymd(due); if(!d) return 'none';
    if(d < today) return 'late';
    if(d === today) return 'today';
    var sunday = addDays(weekStartOf(today), 6);
    return d <= sunday ? 'week' : 'later';
  }

  function priRank(name){
    var i = PRI_NAMES.map(function(n){ return n.toLowerCase(); }).indexOf(String(name || '').trim().toLowerCase());
    if(i >= 0) return i;
    if(/normal/i.test(name || '')) return 2;
    return name ? 3 : 4;
  }

  function isDoneGroup(g){ return !!g && g.kind !== 'inbox' && /\bdone\b|finished|complete/i.test(String(g.name || '')); }

  function toTasks(o){
    var byBoard = {}, groupsById = {};
    (o.boards || []).forEach(function(b){ byBoard[b.id] = { board: b, cols: [] }; });
    (o.columns || []).forEach(function(c){ if(byBoard[c.board_id]) byBoard[c.board_id].cols.push(c); });
    (o.groups || []).forEach(function(g){ groupsById[g.id] = g; });
    return (o.items || []).filter(function(it){ return byBoard[it.board_id]; }).map(function(it){
      var bb = byBoard[it.board_id], cols = bb.cols, vals = it.vals || {};
      var bi = function(b){ return cols.filter(function(c){ return c.builtin === b; })[0] || null; };
      var st = bi('status'), pr = bi('priority'), du = bi('due');
      var person = cols.filter(function(c){ return c.type === 'person'; }).sort(function(a, b){ return (a.hidden ? 1 : 0) - (b.hidden ? 1 : 0) || (a.pos || 0) - (b.pos || 0); })[0];
      var sl = st ? labelOf(st, vals[st.id]) : null, pl = pr ? labelOf(pr, vals[pr.id]) : null;
      var due = du ? ymd(vals[du.id]) : '';
      var pv = person ? vals[person.id] : null; if(Array.isArray(pv)) pv = pv[0];
      var g = groupsById[it.group_id] || null;
      var done = !!(sl && sl.done) || (!st && !!it.done_at);
      var steps = Array.isArray(it.checklist) ? it.checklist : [];
      var bucket = bucketOf(due, o.today);
      return {
        id: it.id, boardId: it.board_id,
        ownerUid: pv || bb.board.owner, ownerName: pv ? '' : (bb.board.owner_name || ''),
        groupId: it.group_id || null, project: g ? g.name : '', projectId: it.project_id || null, title: it.title || '',
        due: due, bucket: bucket, daysLate: bucket === 'late' ? dayNum(o.today) - dayNum(due) : 0,
        pri: pl ? priRank(pl.name) : 4, priName: pl ? (pl.name || '') : '',
        stuck: !!(sl && /stuck|blocked/i.test(sl.name || '')), done: done,
        status: sl ? { id: sl.id, name: sl.name || '', color: sl.color || '', done: !!sl.done } : null, hasStatus: !!st && !st.hidden,
        groupPos: g ? (Number(g.pos) || 0) : 1e9,
        steps: { done: steps.filter(function(s){ return s && s.done; }).length, total: steps.length },
        repeat: it.repeat || null, raw: it
      };
    });
  }

  function cmp(a, b){
    return BUCKETS.indexOf(a.bucket) - BUCKETS.indexOf(b.bucket) || a.pri - b.pri ||
      (a.due || '9999').localeCompare(b.due || '9999') || String(a.title).localeCompare(String(b.title));
  }
  function sortTasks(ts){ return (ts || []).slice().sort(cmp); }

  function topTask(ts, me){
    var mine = (ts || []).filter(function(t){ return !t.done && t.ownerUid === me; });
    if(!mine.length) return null;
    return mine.sort(function(a, b){ return (b.stuck ? 1 : 0) - (a.stuck ? 1 : 0) || cmp(a, b); })[0];
  }

  function describe(row){
    var bi = root && root.hqBoardsItem;
    if(bi && typeof bi.describeActivity === 'function'){ try{ var s = bi.describeActivity(row); if(s) return s; }catch(e){} }
    return (row.actor_name || 'Someone') + ' ' + row.kind;
  }

  function newFor(o){
    var since = Date.parse(o.now) - 14 * 864e5, seen = {}, byId = {}, latest = {};
    (o.seen || []).forEach(function(s){ seen[s.item_id] = Date.parse(s.seen_at); });
    (o.tasks || []).forEach(function(t){ if(t.ownerUid === o.me && !t.done) byId[t.id] = t; });
    (o.activity || []).forEach(function(a){
      if(!byId[a.item_id] || a.actor === o.me) return;
      var at = Date.parse(a.created_at);
      if(!(at >= since) || (seen[a.item_id] && at <= seen[a.item_id])) return;
      if(!latest[a.item_id] || at > Date.parse(latest[a.item_id].created_at)) latest[a.item_id] = a;
    });
    var out = Object.keys(latest).map(function(id){ var a = latest[id]; return { task: byId[id], why: describe(a), at: a.created_at }; });
    Object.keys(byId).forEach(function(id){
      var t = byId[id];
      if(latest[id] || !(t.raw && t.raw.checkin_new)) return;
      out.push({ task: t, why: 'Added by a Claude check-in', at: t.raw.updated_at || t.raw.created_at || o.now });
    });
    return out.sort(function(a, b){ return String(b.at).localeCompare(String(a.at)); });
  }

  // Open tasks due inside this week, one day wide, at most opts.max per day; out.more[day] counts the rest.
  // Tasks late from before the week are left out here (see lateBefore): with a real backlog they would bury Monday.
  function weekLanes(ts, weekStart, opts){
    // opts.days: how many days from weekStart are shown (5 = Mon to Fri); tasks due later in the week are counted in placed.weekend.
    var end = addDays(weekStart, 6), max = (opts && opts.max) || Infinity, nd = (opts && opts.days) || 7, placed = [], per = {};
    placed.more = {}; placed.weekend = 0;
    var rows = (ts || []).filter(function(t){ return !t.done && t.due && t.due >= weekStart && t.due <= end; })
      .map(function(t){ return { task: t, day: dayNum(t.due) - dayNum(weekStart) }; })
      .filter(function(r){ if(r.day < nd) return true; placed.weekend++; return false; });
    rows.sort(function(a, b){ return a.day - b.day || cmp(a.task, b.task); });
    rows.forEach(function(r){
      var n = per[r.day] || 0;
      if(n >= max){ placed.more[r.day] = (placed.more[r.day] || 0) + 1; return; }
      per[r.day] = n + 1;
      placed.push({ task: r.task, day: r.day, lane: n });
    });
    return placed;
  }
  function lateBefore(ts, weekStart){
    return (ts || []).filter(function(t){ return !t.done && t.due && t.due < weekStart; }).sort(cmp);
  }

  function doneThisWeek(ts, weekStart){
    var start = Date.parse(weekStart + 'T00:00:00');
    return PRI_NAMES.map(function(name, i){
      var rows = (ts || []).filter(function(t){ return t.pri === i; });
      var done = rows.filter(function(t){ return t.done && (!t.raw || !t.raw.done_at || Date.parse(t.raw.done_at) >= start); }).length;
      return { pri: i, priName: name, done: done, open: rows.filter(function(t){ return !t.done; }).length };
    });
  }

  function projectStats(groups, ts){
    return (groups || []).filter(function(g){ return g.kind !== 'inbox' && g.kind !== 'none' && !isDoneGroup(g); }).map(function(g){
      var rows = (ts || []).filter(function(t){ return t.groupId === g.id; });
      if(!rows.length) return null;
      var done = rows.filter(function(t){ return t.done; }).length, owners = {};
      rows.forEach(function(t){ if(t.ownerUid) owners[t.ownerUid] = 1; });
      var late = rows.filter(function(t){ return !t.done && t.bucket === 'late'; }).length;
      var next = rows.filter(function(t){ return !t.done && t.due && t.bucket !== 'late'; }).map(function(t){ return t.due; }).sort()[0] || null;
      return { groupId: g.id, name: g.name, pct: Math.round(done * 100 / rows.length), open: rows.length - done, done: done, total: rows.length,
        late: late, onTrack: rows.length - done - late, next: next, ownerUids: Object.keys(owners) };
    }).filter(Boolean);
  }

  // Real projects (hub_projects): each with progress over the tasks tagged to it. Active first, then done; archived hidden.
  // newIds: { taskId: 1 } for tasks that are new for me, so a project can show how many of its tasks are new.
  function toProjects(projects, ts, newIds){
    newIds = newIds || {};
    var order = { active: 0, done: 1 };
    return (projects || []).filter(function(p){ return p && p.status !== 'archived'; }).map(function(p){
      var rows = (ts || []).filter(function(t){ return t.projectId === p.id; });
      var done = rows.filter(function(t){ return t.done; }).length;
      var late = rows.filter(function(t){ return !t.done && t.bucket === 'late'; }).length;
      var team = {}; [p.owner].concat(p.members || []).concat(rows.map(function(t){ return t.ownerUid; })).forEach(function(u){ if(u) team[u] = 1; });
      var next = rows.filter(function(t){ return !t.done && t.due && t.bucket !== 'late'; }).map(function(t){ return t.due; }).sort()[0] || null;
      return { id: p.id, name: p.name || '', owner: p.owner || null, members: p.members || [], due: ymd(p.due) || null, status: p.status || 'active',
        total: rows.length, done: done, open: rows.length - done, late: late, onTrack: rows.length - done - late,
        pct: rows.length ? Math.round(done * 100 / rows.length) : 0, next: next, team: Object.keys(team),
        newCount: rows.filter(function(t){ return !t.done && newIds[t.id]; }).length, raw: p };
    }).sort(function(a, b){ return (order[a.status] || 0) - (order[b.status] || 0) || (a.due || '9999').localeCompare(b.due || '9999') || a.name.localeCompare(b.name); });
  }

  // This month's goals for the bars: pct is capped at 100 for the bar; current and target stay real.
  function goalRows(goals, today){
    var month = String(today || '').slice(0, 7);
    return (goals || []).filter(function(g){ return g && String(g.month || '').slice(0, 7) === month; }).map(function(g){
      var target = Number(g.target) || 0, cur = Number(g.current) || 0;
      return { id: g.id, title: g.title || '', target: target, current: cur, unit: g.unit || '', pct: target > 0 ? Math.min(100, Math.round(cur * 100 / target)) : 0, raw: g };
    }).sort(function(a, b){ return a.title.localeCompare(b.title); });
  }

  var api = { bucketOf: bucketOf, toTasks: toTasks, sortTasks: sortTasks, topTask: topTask, newFor: newFor, describe: describe,
    weekLanes: weekLanes, lateBefore: lateBefore, doneThisWeek: doneThisWeek, projectStats: projectStats, toProjects: toProjects, goalRows: goalRows,
    weekStartOf: weekStartOf, addDays: addDays, ymd: ymd, isDoneGroup: isDoneGroup, PRI_NAMES: PRI_NAMES };
  if(typeof module === 'object' && module.exports) module.exports = api;
  else root.hqWsModel = api;
})(typeof window !== 'undefined' ? window : this);
