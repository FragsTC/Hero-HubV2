// Project flow: where each card sits when nobody has moved it, and the connector between two cards.
// Pure functions (no DOM), so the layout and the paths can be checked on their own.
//
// The shape follows the reference board: a small chip on top, the project under it, a note chip beside it, then a
// bracket that splits to the task list on the left and the team on the right, where the people hang in a chain.

export const SIZE = { chip: [250, 30], root: [300, 118], notes: [232, 34], group: [312, 0], label: [112, 26], person: [248, 82] };
export const MAX_TASKS = 5;
export const TASK_H = 90;
const PAD = 32;

// How tall the task list card is: its header, the tasks it shows, and one line each for "more" and "done".
export function groupHeight(shown, extras) { return 62 + (shown ? shown * (TASK_H + 8) : 44) + extras * 30 + 8; }

// data = window.hqWs.flow(projectId). Returns { nodes: [{ id, kind, x, y, w, h, step }], edges: [{ id, from, to, type, step }], w, h }.
// `step` is the order things appear in: a connector draws, then the card it leads to shows.
export function autoLayout(data) {
  const nodes = [], edges = [];
  const add = (id, kind, x, y, step, more) => { const [w, h] = SIZE[kind]; const n = Object.assign({ id, kind, x: Math.round(x), y: Math.round(y), w, h, step }, more); nodes.push(n); return n; };
  const link = (from, to, type, step) => edges.push({ id: from + '>' + to, from, to, type, step });

  const open = data.tasks.filter(t => !t.done), done = data.tasks.length - open.length;
  const shown = open.slice(0, MAX_TASKS), extras = (open.length > shown.length ? 1 : 0) + (done ? 1 : 0);
  const groupX = PAD, teamX = PAD + SIZE.group[0] + 88;
  const mid = (groupX + SIZE.group[0] / 2 + teamX + SIZE.person[0] / 2) / 2;

  const top = add('top', 'chip', mid - SIZE.chip[0] / 2, PAD - 4, 0);
  const root = add('root', 'root', mid - SIZE.root[0] / 2, top.y + top.h + 34, 2);
  link('top', 'root', 'drop', 1);
  add('notes', 'notes', root.x + root.w + 52, root.y + (root.h - SIZE.notes[1]) / 2, 4);
  link('root', 'notes', 'side', 3);

  const rowY = root.y + root.h + 72;
  add('tasks', 'group', groupX, rowY, 4, { h: groupHeight(shown.length, extras), shown, more: open.length - shown.length, done });
  link('root', 'tasks', 'bracket', 3);
  const label = add('team', 'label', teamX + (SIZE.person[0] - SIZE.label[0]) / 2, rowY - 14, 4, { n: data.team.length });
  link('root', 'team', 'bracket', 3);
  let prev = 'team', y = label.y + label.h + 22, step = 5;
  data.team.forEach(p => { add('p:' + p.uid, 'person', teamX, y, step + 1, { person: p }); link(prev, 'p:' + p.uid, 'drop', step); prev = 'p:' + p.uid; y += SIZE.person[1] + 26; step += 2; });

  return { nodes, edges, ...extent(nodes) };
}

export function extent(nodes) {
  let w = 0, h = 0;
  nodes.forEach(n => { w = Math.max(w, n.x + n.w); h = Math.max(h, n.y + n.h); });
  return { w: w + PAD, h: h + PAD };
}

const r1 = n => Math.round(n * 10) / 10;

// The connector from box a to box b: { d, from: [x, y], tip: [x, y] }.
//   drop     straight down from the bottom of one card to the top of the next
//   bracket  down from the parent, a rounded turn sideways, and a rounded turn down into the child
//   side     straight across between facing sides (the note chip)
// `loose` is a card that has been dragged off its place: its connector becomes a plain curve between the nearest
// sides. The tidy routes also fall back to that curve when the two cards are not where the route needs them.
export function edgePath(type, a, b, loose) {
  if (!loose) {
    const sx = a.x + a.w / 2, sy = a.y + a.h, ex = b.x + b.w / 2, ey = b.y;
    if (type === 'drop' && Math.abs(ex - sx) < 1.5 && ey > sy) return { d: `M${r1(sx)} ${r1(sy)}V${r1(ey)}`, from: [sx, sy], tip: [ex, ey] };
    if (type === 'bracket' && ey - sy >= 40 && Math.abs(ex - sx) >= 28) {
      const r = 12, my = sy + Math.min(30, (ey - sy) / 2), s = ex < sx ? -1 : 1;
      return { d: `M${r1(sx)} ${r1(sy)}V${r1(my - r)}Q${r1(sx)} ${r1(my)} ${r1(sx + s * r)} ${r1(my)}H${r1(ex - s * r)}Q${r1(ex)} ${r1(my)} ${r1(ex)} ${r1(my + r)}V${r1(ey)}`, from: [sx, sy], tip: [ex, ey] };
    }
    if (type === 'side') {
      const y1 = a.y + a.h / 2, y2 = b.y + b.h / 2;
      if (Math.abs(y1 - y2) < 1.5 && b.x > a.x + a.w) return { d: `M${r1(a.x + a.w)} ${r1(y1)}H${r1(b.x)}`, from: [a.x + a.w, y1], tip: [b.x, y2] };
    }
  }
  const below = b.y >= a.y + a.h + 8, above = b.y + b.h <= a.y - 8;
  if (type !== 'side' && (below || above)) {
    const sx = a.x + a.w / 2, sy = below ? a.y + a.h : a.y, ex = b.x + b.w / 2, ey = below ? b.y : b.y + b.h;
    const k = Math.max(22, Math.abs(ey - sy) * 0.55) * (below ? 1 : -1);
    return { d: `M${r1(sx)} ${r1(sy)}C${r1(sx)} ${r1(sy + k)} ${r1(ex)} ${r1(ey - k)} ${r1(ex)} ${r1(ey)}`, from: [sx, sy], tip: [ex, ey] };
  }
  const right = b.x + b.w / 2 >= a.x + a.w / 2;
  const sx = right ? a.x + a.w : a.x, ex = right ? b.x : b.x + b.w;
  const sy = a.y + Math.min(a.h / 2, 40), ey = b.y + Math.min(b.h / 2, 40);
  const k = Math.max(22, Math.abs(ex - sx) / 2) * (right ? 1 : -1);
  return { d: `M${r1(sx)} ${r1(sy)}C${r1(sx + k)} ${r1(sy)} ${r1(ex - k)} ${r1(ey)} ${r1(ex)} ${r1(ey)}`, from: [sx, sy], tip: [ex, ey] };
}

// Saved positions ({ id: [x, y] }) laid over the automatic ones. Positions for cards that no longer exist are ignored.
export function place(layout, saved) {
  const nodes = layout.nodes.map(n => { const p = saved && saved[n.id]; return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]) ? Object.assign({}, n, { x: Math.max(0, p[0]), y: Math.max(0, p[1]), moved: true }) : n; });
  return { nodes, edges: layout.edges, ...extent(nodes) };
}
