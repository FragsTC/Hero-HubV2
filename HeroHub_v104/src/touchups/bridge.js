// How the rest of the app reaches the React Touch-Ups page. js/touchups.js hands its dialogs here while the React page
// is on (window.hqTouchupsUI): the FAB, Home's "Log a touch-up", notifications ('#touchups:<id>'), the menu. An ask
// that comes before the page has mounted waits until it has.
let page = null;
const queue = [];

function flush() {
  if (!page) return;
  while (queue.length) { const [name, args] = queue.shift(); try { page[name].apply(null, args); } catch (e) { console.warn('Hero HQ: touch-ups', name, e); } }
}
export const bridge = {
  attach(p) { page = p; flush(); },
  detach() { page = null; },
  ask(name, ...args) { queue.push([name, args]); flush(); }
};
export const ui = {
  open: id => bridge.ask('open', id),
  add: () => bridge.ask('add'),
  problem: (id, pre, patKey) => bridge.ask('problem', id, pre, patKey),
  rate: () => bridge.ask('rate')
};
