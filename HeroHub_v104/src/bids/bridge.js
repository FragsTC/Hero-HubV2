// How js/bids.js reaches the React page's sheets while it is on (window.hqBidsUI): a bid opened from a notification,
// the search, the FAB or hqBids.add(). An ask that comes before the page has mounted waits until it has.
let page = null;
const queue = [];
function flush() {
  if (!page) return;
  while (queue.length) { const [name, args] = queue.shift(); try { page[name].apply(null, args); } catch (e) { console.warn('Hero HQ: bids', name, e); } }
}
export const bridge = {
  attach(p) { page = p; flush(); },
  detach() { page = null; },
  ask(name, ...args) { queue.push([name, args]); flush(); }
};
export const ui = {
  open: id => bridge.ask('open', id),
  form: id => bridge.ask('form', id)
};
