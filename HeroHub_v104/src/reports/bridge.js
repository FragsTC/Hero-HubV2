// How js/reports.js reaches the React page's sheets while it is on (window.hqReportsUI): hqReportIncident,
// hqReportExpense, hqIncidentResolve and hqExpenseSet(id, 'declined'). An ask that comes before the page has mounted
// waits until it has.
let page = null;
const queue = [];
function flush() {
  if (!page) return;
  while (queue.length) { const [name, args] = queue.shift(); try { page[name].apply(null, args); } catch (e) { console.warn('Hero HQ: field reports', name, e); } }
}
export const bridge = {
  attach(p) { page = p; flush(); },
  detach() { page = null; },
  ask(name, ...args) { queue.push([name, args]); flush(); }
};
export const ui = {
  incident: () => bridge.ask('incident'),
  expense: () => bridge.ask('expense'),
  resolve: id => bridge.ask('resolve', id),
  decline: id => bridge.ask('decline', id)
};
