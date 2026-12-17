// Project flow: where each node sits when nobody has moved it, and the connector between two nodes.
// Pure functions (no DOM), so the layout and the paths can be checked on their own.

export const SIZE = {
  root: [300, 112], notes: [264, 158], label: [132, 30], task: [264, 88], person: [236, 58], more: [264, 40]
};
export const MAX_TASKS = 7;
const PAD = 32, INDENT = 28;

// data = window.hqWs.flow(projectId). Returns { nodes: [{ id, kind, x, y, w, h, ... }], edges: [{ id, from, to, type }], w, h }.
export function autoLayout(data) {
  const nodes = [], edges = [];
  const add = (id, kind, x, y, more) => { const [w, h] = SIZE[kind]; const n = Object.assign({ id, kind, x, y, w, h }, more); nodes.push(n); return n; };
  const link = (from, to, type) => edges.push({ id: from + '>' + to, from, to, type });

  // The project sits centred over its two branches, so both connectors leave it as matching curves.
  const teamX = PAD + INDENT + SIZE.task[0] + 72;
  const mid = (PAD + teamX + SIZE.label[0]) / 2;
  const root = add('root', 'root', Math.round(mid - SIZE.root[0] / 2), PAD);
  add('notes', 'notes', root.x + root.w + 64, PAD);
  link('root', 'notes', 'side');

  const rowY = root.y + root.h + 64;
  const open = data.tasks.filter(t => !t.done), done = data.tasks.filter(t => t.done);
  const tl = add('tasks', 'label', PAD, rowY, { text: 'Tasks', n: open.length });
  link('root', 'tasks', 'branch');
  let y = tl.y + tl.h + 18;
  open.slice(0, MAX_TASKS).forEach(t => { add('t:' + t.id, 'task', PAD + INDENT, y, { task: t }); link('tasks', 't:' + t.id, 'trunk'); y += SIZE.task[1] + 14; });
  if (open.length > MAX_TASKS) { add('more', 'more', PAD + INDENT, y, { text: (open.length - MAX_TASKS) + ' more open', list: 'open' }); link('tasks', 'more', 'trunk'); y += SIZE.more[1] + 14; }
  if (done.length) { add('done', 'more', PAD + INDENT, y, { text: done.length + ' done', list: 'done' }); link('tasks', 'done', 'trunk'); y += SIZE.more[1] + 14; }
  if (!data.tasks.length) { add('empty', 'more', PAD + INDENT, y, { text: 'No tasks yet', list: 'add' }); link('tasks', 'empty', 'trunk'); y += SIZE.more[1] + 14; }

  const pl = add('team', 'label', teamX, rowY, { text: 'Team', n: data.team.length });
  link('root', 'team', 'branch');
  let py = pl.y + pl.h + 18;
  data.team.forEach(p => { add('p:' + p.uid, 'person', teamX + INDENT, py, { person: p }); link('team', 'p:' + p.uid, 'trunk'); py += SIZE.person[1] + 12; });

  return { nodes, edges, ...extent(nodes) };
}

export function extent(nodes) {
  let w = 0, h = 0;
  nodes.forEach(n => { w = Math.max(w, n.x + n.w); h = Math.max(h, n.y + n.h); });
  return { w: w + PAD, h: h + PAD };
}

const r1 = n => Math.round(n * 10) / 10;

// The connector from box a to box b: { d, tip: [x, y], from: [x, y] }. Types:
//   trunk   down the parent's left edge, then a rounded turn into the child's left side (a list of children)
//   branch  an S-curve from the parent's bottom edge to the child's top edge
//   side    a short curve between facing sides (a note beside its task)
// A node that has been dragged somewhere the tidy route cannot reach falls back to a plain curve between the nearest sides.
export function edgePath(type, a, b) {
  if (type === 'trunk') {
    const sx = a.x + 14, sy = a.y + a.h, ex = b.x, ey = b.y + b.h / 2;
    if (ex >= sx + 12 && ey >= sy + 12) return { d: `M${r1(sx)} ${r1(sy)}V${r1(ey - 10)}Q${r1(sx)} ${r1(ey)} ${r1(sx + 10)} ${r1(ey)}H${r1(ex)}`, from: [sx, sy], tip: [ex, ey] };
  }
  const below = b.y >= a.y + a.h, above = b.y + b.h <= a.y;
  if (type !== 'side' && (below || above)) {
    const sx = type === 'branch' ? clamp(b.x + b.w / 2, a.x + 24, a.x + a.w - 24) : a.x + a.w / 2;
    const sy = below ? a.y + a.h : a.y, ex = b.x + b.w / 2, ey = below ? b.y : b.y + b.h;
    const k = Math.max(18, Math.abs(ey - sy) / 2) * (below ? 1 : -1);
    return { d: `M${r1(sx)} ${r1(sy)}C${r1(sx)} ${r1(sy + k)} ${r1(ex)} ${r1(ey - k)} ${r1(ex)} ${r1(ey)}`, from: [sx, sy], tip: [ex, ey] };
  }
  const right = b.x + b.w / 2 >= a.x + a.w / 2;
  const sx = right ? a.x + a.w : a.x, ex = right ? b.x : b.x + b.w;
  const sy = a.y + Math.min(a.h / 2, 36), ey = b.y + Math.min(b.h / 2, 36);
  const k = Math.max(18, Math.abs(ex - sx) / 2) * (right ? 1 : -1);
  return { d: `M${r1(sx)} ${r1(sy)}C${r1(sx + k)} ${r1(sy)} ${r1(ex - k)} ${r1(ey)} ${r1(ex)} ${r1(ey)}`, from: [sx, sy], tip: [ex, ey] };
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// Saved positions ({ id: [x, y] }) laid over the automatic ones. Positions for nodes that no longer exist are ignored.
export function place(layout, saved) {
  const nodes = layout.nodes.map(n => { const p = saved && saved[n.id]; return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]) ? Object.assign({}, n, { x: Math.max(0, p[0]), y: Math.max(0, p[1]), moved: true }) : n; });
  return { nodes, edges: layout.edges, ...extent(nodes) };
}
