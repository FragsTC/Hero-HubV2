// How the rest of the app reaches the React Trucks page. The menu's Repairs / Maintenance links, the notifications
// ('#truckinspect:<repair id>', '#truckinspect:maint'), Team admin's "out of service" link and Home all call the old
// window.fi* / truckSetFilter functions; while the React page is on, those lead here. An ask that comes before the page
// has mounted or loaded its data waits until it has.
let page = null, isReady = false;
const queue = [];

function flush() {
  if (!page || !isReady) return;
  while (queue.length) { const [name, args] = queue.shift(); try { page[name].apply(null, args); } catch (e) { console.warn('Hero HQ: trucks', name, e); } }
}
export const bridge = {
  attach(p) { page = p; flush(); },
  detach() { page = null; isReady = false; },
  ready() { isReady = true; flush(); },
  ask(name, ...args) { queue.push([name, args]); flush(); }
};
