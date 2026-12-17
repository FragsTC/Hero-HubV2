// How the legacy Boards files and the rest of the app reach the React page (window.hqBoardsUI): the item panel
// (hqBoards.openItem: notifications, #boards?item=, Home, the Workspace rows), sheets the Workspace or the project flow
// would open, "Add to <manager>" and Board settings. An ask that comes before the page has mounted waits until it has.
let page = null;
const queue = [];

function flush() {
  if (!page) return;
  while (queue.length) { const [name, args] = queue.shift(); try { page[name].apply(null, args); } catch (e) { console.warn('Hero HQ: boards', name, e); } }
}
export const bridge = {
  attach(p) { page = p; flush(); },
  detach() { page = null; },
  ask(name, ...args) { queue.push([name, args]); flush(); }
};
export const ui = {
  openItem: id => bridge.ask('openItem', id),
  wsSheet: s => bridge.ask('wsSheet', s),
  sendTo: uid => bridge.ask('sendTo', uid),
  settings: () => bridge.ask('settings')
};
