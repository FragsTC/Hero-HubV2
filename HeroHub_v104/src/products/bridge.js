// How the rest of the app reaches the React Products page while it is on (window.hqProductsUI): the phone's Add product
// button and anything that asks for a sheet. An ask that comes before the page has mounted waits until it has.
let page = null;
const queue = [];
function flush() {
  if (!page) return;
  while (queue.length) { const [name, args] = queue.shift(); try { page[name].apply(null, args); } catch (e) { console.warn('Hero HQ: products', name, e); } }
}
export const bridge = {
  attach(p) { page = p; flush(); },
  detach() { page = null; },
  ask(name, ...args) { queue.push([name, args]); flush(); }
};
export const ui = {
  on: true,
  add: () => bridge.ask('edit', null),
  edit: id => bridge.ask('edit', id),
  adjust: (id, place) => bridge.ask('adjust', id, place),
  topup: () => bridge.ask('topup')
};
