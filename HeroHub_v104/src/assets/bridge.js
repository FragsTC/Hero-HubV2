// How the rest of the app reaches the React Equipment page. The command palette, notifications ('#assets:<id>'),
// Home, scanned stickers (#asset=TAG) and the old buttons all call the legacy window.assetTab / fdTools* / HHLabels /
// HHScan functions; while the React page is on, those lead here. An ask that comes before the page has mounted
// waits until it has.
let page = null;
const queue = [];

function flush() {
  if (!page) return;
  while (queue.length) { const [name, args] = queue.shift(); try { page[name].apply(null, args); } catch (e) { console.warn('Hero HQ: equipment', name, e); } }
}
export const bridge = {
  attach(p) { page = p; flush(); },
  detach() { page = null; },
  ask(name, ...args) { queue.push([name, args]); flush(); }
};
