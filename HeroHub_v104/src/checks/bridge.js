// How the rest of the app reaches the React Checks page: a notification opens '#checks:<id>' (js/notify.js calls
// hqChecks.open), the phone FAB and the Add sheet call hqLogCheck, and Home's Checks card opens a check. The page
// attaches its handlers once it has mounted; an ask that comes earlier, or before the checks have loaded, waits.
let page = null, isReady = false, waiting = null, wantForm = false;

function tryOpen() {
  if (!waiting || !page || !isReady) return;
  const id = waiting;
  if (page.open(id)) waiting = null;
  else waiting = null;   // not one this person can see (or deleted): nothing to open
}
export const bridge = {
  attach(p) { page = p; if (wantForm) { wantForm = false; p.form(); } tryOpen(); },
  detach() { page = null; isReady = false; },
  ready() { isReady = true; tryOpen(); },
  open(id) { if (!id) return; waiting = id; tryOpen(); },
  form() { if (page) page.form(); else wantForm = true; },
  rows() { return page ? page.rows() : []; }
};
