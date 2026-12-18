// How the rest of the app reaches the React page's sheet while it is on: pwTab('start' | 'end' | 'log') from the
// search's "Log start of day" action, the phone's + button and old links. An ask that comes before the page has
// mounted waits until it has.
let page = null;
const queue = [];
function flush() {
  if (!page) return;
  while (queue.length) { const [name, args] = queue.shift(); try { page[name].apply(null, args); } catch (e) { console.warn('Hero HQ: pressure washer hours', name, e); } }
}
export const bridge = {
  attach(p) { page = p; flush(); },
  detach() { page = null; },
  ask(name, ...args) { queue.push([name, args]); flush(); }
};
