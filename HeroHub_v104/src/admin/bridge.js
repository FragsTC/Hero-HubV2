// Which wording block the Edit sheet has open. js/content.js hands its Edit buttons here (window.hqWordingUI), so the
// Edit buttons on the pages themselves open the same React sheet while this page is on.
const subs = new Set();
let key = '';
export const wordingUi = {
  get: () => key,
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
  open(k) { key = k || ''; subs.forEach(f => f()); },
  close() { key = ''; subs.forEach(f => f()); }
};
