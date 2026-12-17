// How the rest of the app reaches the React Uniforms page while it is on (window.hqUniformsUI): the Edit link on a
// profile (hqUniformEditAllotment) and "Add your first item". An ask that comes before the page has mounted waits.
let page = null;
const queue = [];
function flush() {
  if (!page) return;
  while (queue.length) { const [name, args] = queue.shift(); try { page[name].apply(null, args); } catch (e) { console.warn('Hero HQ: uniforms', name, e); } }
}
export const bridge = {
  attach(p) { page = p; flush(); },
  detach() { page = null; },
  ask(name, ...args) { queue.push([name, args]); flush(); }
};
export const ui = {
  editAllotment: id => bridge.ask('editAllotment', id),
  addItem: () => bridge.ask('addItem')
};
