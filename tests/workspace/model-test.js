// Workspace model: plain Node asserts. Run: node tests/workspace/model-test.js
const assert = require('assert');
const M = require('../../HeroHub_v104/js/workspace-model.js');

const TIM = 'u-tim', RYAN = 'u-ryan';
const boards = [
  { id: 'b-tim', owner: TIM, owner_name: 'Tim Cook', name: 'Tim' },
  { id: 'b-ryan', owner: RYAN, owner_name: 'Ryan Lee', name: 'Ryan' },
];
const lab = (id, name, extra) => Object.assign({ id, name }, extra || {});
const statusLabels = [lab('s1', 'Not started'), lab('s2', 'Working on it'), lab('s3', 'Stuck'), lab('s4', 'Done', { done: true })];
const priLabels = [lab('p0', 'Urgent'), lab('p1', 'High'), lab('p2', 'Medium'), lab('p3', 'Low')];
const columns = [
  { id: 't-st', board_id: 'b-tim', builtin: 'status', type: 'label', settings: { labels: statusLabels } },
  { id: 't-pr', board_id: 'b-tim', builtin: 'priority', type: 'label', settings: { labels: priLabels } },
  { id: 't-du', board_id: 'b-tim', builtin: 'due', type: 'date', settings: {} },
  { id: 't-pp', board_id: 'b-tim', type: 'person', pos: 1, settings: {} },
  { id: 'r-st', board_id: 'b-ryan', builtin: 'status', type: 'label', settings: { labels: statusLabels.map(l => Object.assign({}, l, { id: 'r' + l.id })) } },
  { id: 'r-pr', board_id: 'b-ryan', builtin: 'priority', type: 'label', settings: { labels: priLabels.map(l => Object.assign({}, l, { id: 'r' + l.id })) } },
  { id: 'r-du', board_id: 'b-ryan', builtin: 'due', type: 'date', settings: {} },
];
const groups = [
  { id: 'g-in', board_id: 'b-tim', name: 'Inbox', kind: 'inbox' },
  { id: 'g-bids', board_id: 'b-tim', name: 'Bids', kind: 'group' },
  { id: 'g-done', board_id: 'b-tim', name: 'Done', kind: 'group' },
  { id: 'g-r', board_id: 'b-ryan', name: 'Field crews', kind: 'group' },
];
const item = (id, board, vals, extra) => Object.assign({ id, board_id: board, group_id: board === 'b-tim' ? 'g-bids' : 'g-r', title: 'Item ' + id, vals: vals || {}, checklist: [] }, extra || {});
const items = [
  item('a', 'b-tim', { 't-pr': 'p0', 't-du': '2026-12-15' }),
  item('b', 'b-tim', { 't-pr': 'p0', 't-st': 's3', 't-du': '2026-12-17' }),
  item('c', 'b-tim', { 't-st': 's4' }, { group_id: 'g-done' }),
  item('d', 'b-ryan', { 'r-pr': 'rp1', 'r-du': '2026-12-14' }),
  item('e', 'b-tim', { 't-pp': RYAN, 't-du': '2026-12-16' }),
  item('f', 'b-tim', {}, { checklist: [{ id: 'x', t: 'one', done: true }, { id: 'y', t: 'two', done: false }] }),
];
const today = '2026-12-15';
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('PASS ' + name); };

t('bucketOf', () => {
  assert.strictEqual(M.bucketOf('2026-12-14', today), 'late');
  assert.strictEqual(M.bucketOf('2026-12-15', today), 'today');
  assert.strictEqual(M.bucketOf('2026-12-20', today), 'week');
  assert.strictEqual(M.bucketOf('2026-12-21', today), 'later');
  assert.strictEqual(M.bucketOf('', today), 'none');
});

const tasks = M.toTasks({ boards, columns, groups, items, me: TIM, today });
const by = id => tasks.find(x => x.id === id);

t('toTasks maps labels per board', () => {
  assert.strictEqual(by('d').pri, 1);
  assert.strictEqual(by('d').priName, 'High');
  assert.strictEqual(by('d').ownerUid, RYAN);
  assert.strictEqual(by('d').bucket, 'late');
  assert.strictEqual(by('d').daysLate, 1);
  assert.strictEqual(by('b').stuck, true);
  assert.strictEqual(by('c').done, true);
  assert.strictEqual(by('a').done, false);
  assert.strictEqual(by('f').pri, 4);
  assert.strictEqual(by('f').bucket, 'none');
  assert.deepStrictEqual(by('f').steps, { done: 1, total: 2 });
  assert.strictEqual(by('a').project, 'Bids');
});

t('toTasks owner = person column, else board owner', () => {
  assert.strictEqual(by('e').ownerUid, RYAN);
  assert.strictEqual(by('a').ownerUid, TIM);
});

t('sortTasks: bucket, then priority, then due', () => {
  const ids = M.sortTasks(tasks.filter(x => !x.done)).map(x => x.id);
  assert.deepStrictEqual(ids, ['d', 'a', 'b', 'e', 'f']);
});

t('topTask: my stuck urgent beats my plain urgent', () => {
  assert.strictEqual(M.topTask(tasks, TIM).id, 'b');
  assert.strictEqual(M.topTask([], TIM), null);
});

t('newFor', () => {
  const now = '2026-12-15T12:00:00Z';
  const activity = [
    { item_id: 'a', actor: RYAN, actor_name: 'Ryan', kind: 'status', created_at: '2026-12-15T10:00:00Z' },
    { item_id: 'a', actor: RYAN, actor_name: 'Ryan', kind: 'due', created_at: '2026-12-15T11:00:00Z' },
    { item_id: 'b', actor: TIM, actor_name: 'Tim', kind: 'status', created_at: '2026-12-15T11:00:00Z' },
    { item_id: 'f', actor: RYAN, actor_name: 'Ryan', kind: 'step_done', created_at: '2026-12-14T09:00:00Z' },
    { item_id: 'd', actor: 'u-x', actor_name: 'X', kind: 'status', created_at: '2026-12-15T11:00:00Z' },
    { item_id: 'a', actor: RYAN, actor_name: 'Ryan', kind: 'title', created_at: '2026-11-20T11:00:00Z' },
  ];
  const seen = [{ item_id: 'f', seen_at: '2026-12-14T10:00:00Z' }];
  const withNew = tasks.map(x => x.id === 'e' ? Object.assign({}, x, { raw: Object.assign({}, x.raw, { checkin_new: true }), ownerUid: TIM }) : x);
  const out = M.newFor({ me: TIM, tasks: withNew, activity, seen, now });
  const ids = out.map(x => x.task.id).sort();
  assert.deepStrictEqual(ids, ['a', 'e']);
  const a = out.find(x => x.task.id === 'a');
  assert.strictEqual(a.at, '2026-12-15T11:00:00Z');
  assert.strictEqual(a.why, 'Ryan due');
});

t('weekLanes', () => {
  const wk = [
    { id: '1', due: '2026-12-15', done: false, bucket: 'today' },
    { id: '2', due: '2026-12-15', done: false, bucket: 'today' },
    { id: '3', due: '2026-12-17', done: false, bucket: 'week' },
    { id: '4', due: '2026-12-11', done: false, bucket: 'late' },
    { id: '5', due: '', done: false, bucket: 'none' },
    { id: '6', due: '2026-12-30', done: false, bucket: 'later' },
  ];
  const lanes = M.weekLanes(wk, '2026-12-14');
  const L = id => lanes.find(x => x.task.id === id);
  assert.strictEqual(L('4'), undefined); // late from before this week: summarised, not on the grid
  assert.strictEqual(L('1').day, 1);
  assert.notStrictEqual(L('1').lane, L('2').lane);
  assert.strictEqual(L('3').day, 3);
  assert.strictEqual(L('3').lane, 0);
  assert.strictEqual(L('5'), undefined);
  assert.strictEqual(L('6'), undefined);
});

t('weekLanes caps each day and counts the rest', () => {
  const wk = [];
  for (let i = 0; i < 7; i++) wk.push({ id: 'm' + i, due: '2026-12-14', done: false, bucket: 'late' });
  wk.push({ id: 'w', due: '2026-12-16', done: false, bucket: 'week' });
  const out = M.weekLanes(wk, '2026-12-14', { max: 3 });
  assert.strictEqual(out.filter(x => x.day === 0).length, 3);
  assert.ok(out.every(x => x.lane < 3));
  assert.strictEqual(out.more[0], 4);
  assert.strictEqual(out.find(x => x.task.id === 'w').lane, 0); // one-day chips: Wed is free
  assert.strictEqual(M.lateBefore(wk.concat([{ id: 'old', due: '2026-12-01', done: false, bucket: 'late' }]), '2026-12-14').length, 1);
});

t('weekLanes workdays only: weekend tasks are counted, not placed', () => {
  const wk = [{ id: 'f', due: '2026-12-18', done: false }, { id: 's', due: '2026-12-19', done: false }, { id: 'u', due: '2026-12-20', done: false }];
  const out = M.weekLanes(wk, '2026-12-14', { days: 5 });
  assert.deepStrictEqual(out.map(x => x.task.id), ['f']);
  assert.strictEqual(out.weekend, 2);
});

t('doneThisWeek', () => {
  const rows = M.doneThisWeek(tasks, '2026-12-14');
  assert.strictEqual(rows.length, 4);
  assert.strictEqual(rows[0].priName, 'Urgent');
  assert.strictEqual(rows[0].open, 2);
});

t('projectStats', () => {
  const g = [{ id: 'g1', name: 'Bids', kind: 'group' }, { id: 'gi', name: 'Inbox', kind: 'inbox' }, { id: 'gd', name: 'Done', kind: 'group' }];
  const ts = [
    { groupId: 'g1', done: true, bucket: 'none', ownerUid: TIM },
    { groupId: 'g1', done: false, bucket: 'late', ownerUid: RYAN, due: '2026-12-10' },
    { groupId: 'g1', done: false, bucket: 'week', ownerUid: TIM, due: '2026-12-17' },
    { groupId: 'g1', done: false, bucket: 'none', ownerUid: TIM },
  ];
  const s = M.projectStats(g, ts);
  assert.strictEqual(s.length, 1);
  assert.strictEqual(s[0].pct, 25);
  assert.strictEqual(s[0].open, 3);
  assert.strictEqual(s[0].late, 1);
  assert.deepStrictEqual(s[0].ownerUids.sort(), [RYAN, TIM]);
  assert.strictEqual(s[0].done, 1);
  assert.strictEqual(s[0].total, 4);
  assert.strictEqual(s[0].onTrack, 2);   // open and not late
  assert.strictEqual(s[0].next, '2026-12-17');   // earliest open date that isn't late
});

t('toProjects: real projects with progress, team, late and next date', () => {
  const ps = [
    { id: 'p1', name: 'Spring HOA push', owner: TIM, members: [RYAN], due: '2027-03-01', status: 'active' },
    { id: 'p2', name: 'Empty one', owner: RYAN, members: [], due: null, status: 'active' },
    { id: 'p3', name: 'Old', owner: TIM, members: [], status: 'done' },
  ];
  const ts = [
    { id: 'a', projectId: 'p1', done: true, bucket: 'none', ownerUid: TIM },
    { id: 'b', projectId: 'p1', done: false, bucket: 'late', ownerUid: RYAN, due: '2026-12-10' },
    { id: 'c', projectId: 'p1', done: false, bucket: 'week', ownerUid: TIM, due: '2026-12-17' },
    { id: 'd', projectId: 'p1', done: false, bucket: 'none', ownerUid: TIM },
    { id: 'e', projectId: null, done: false, bucket: 'none', ownerUid: TIM },
  ];
  const out = M.toProjects(ps, ts, { b: 1 });
  assert.deepStrictEqual(out.map(p => p.id), ['p1', 'p2', 'p3']);   // active first, done last
  const p1 = out[0];
  assert.strictEqual(p1.total, 4); assert.strictEqual(p1.done, 1); assert.strictEqual(p1.pct, 25);
  assert.strictEqual(p1.late, 1); assert.strictEqual(p1.onTrack, 2); assert.strictEqual(p1.open, 3);
  assert.strictEqual(p1.next, '2026-12-17');
  assert.strictEqual(p1.newCount, 1);
  assert.deepStrictEqual(p1.team.sort(), [RYAN, TIM].sort());   // lead + members + task owners, once each
  assert.strictEqual(out[1].total, 0); assert.strictEqual(out[1].pct, 0);
  assert.strictEqual(M.toProjects([{ id: 'x', status: 'archived', name: 'A' }], []).length, 0);   // archived hidden
});

t('toTasks carries projectId', () => {
  const ts = M.toTasks({ boards: [{ id: 'b', owner: TIM }], columns: [], groups: [], items: [{ id: 'i', board_id: 'b', title: 'x', project_id: 'p1' }, { id: 'j', board_id: 'b', title: 'y' }], me: TIM, today: '2026-12-15' });
  assert.strictEqual(ts[0].projectId, 'p1'); assert.strictEqual(ts[1].projectId, null);
});

t('goalRows: this month only, percent capped for the bar, real numbers kept', () => {
  const gs = [{ id: 'g1', title: 'Revenue', month: '2026-12-01', target: 60000, current: 72000, unit: '$' },
    { id: 'g2', title: 'Old', month: '2026-11-01', target: 5, current: 1 }];
  const out = M.goalRows(gs, '2026-12-15');
  assert.strictEqual(out.length, 1); assert.strictEqual(out[0].pct, 100); assert.strictEqual(out[0].current, 72000);
});

console.log(pass + ' passed');
