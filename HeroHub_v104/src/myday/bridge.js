// How the rest of the app reaches the React My Day page. Home's My Day card, the command palette ("Start My Day",
// "End My Day") and On-Time's Test Mode call window.foOpenMyDay(mode); opening the screen from the menu or dock
// starts it too (the page watches the screen). The mode asked for waits here until the screen opens.
let page = null, wanted = null;
const queue = [];

function flush() {
  if (!page) return;
  while (queue.length) { const [name, args] = queue.shift(); try { page[name].apply(null, args); } catch (e) { console.warn('Hero HQ: my day', name, e); } }
}
export const bridge = {
  attach(p) { page = p; flush(); },
  detach() { page = null; },
  ask(name, ...args) { queue.push([name, args]); flush(); },
  want(mode) { wanted = mode || null; },
  pending() { const m = wanted; wanted = null; return m; }
};
