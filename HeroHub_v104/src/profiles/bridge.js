// Which Team Directory sheet is open. The legacy entry points (empProfileEdit, empProfileOpenEditor, hqTeamAdd, the
// phone's + button) are pointed here by index.jsx, so every way in opens the React sheet.
const subs = new Set();
let state = { sheet: '', id: '' };
function set(s) { state = s; subs.forEach(f => f()); }
export const ui = {
  get: () => state,
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
  edit(id) { set({ sheet: 'edit', id: id || '' }); },
  blank() { set({ sheet: 'edit', id: '' }); },
  add() {
    if (!(window.hqTeamData && window.hqTeamData.isAdmin())) { if (window.hhSnack) window.hhSnack('Only an admin can add people.', { kind: 'error' }); return; }
    set({ sheet: 'add', id: '' });
  },
  close() { set({ sheet: '', id: '' }); }
};
