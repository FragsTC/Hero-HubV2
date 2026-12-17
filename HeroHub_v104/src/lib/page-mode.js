// The per-device switch every converted page has: the React page is the default, and for one release
// ?<key>=old in the address brings back the previous page on this device (?<key>=new turns React back on).
// Imported from src/main.jsx before the legacy scripts run, so the html class is set before they look at it; while it
// is set, the legacy file draws nothing and keeps only the data and the saves.
export function pageMode(key, cls) {
  const KEY = 'hq-' + key;
  function mode() {
    try {
      const q = new URLSearchParams(location.search).get(key);
      if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
      return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
    } catch (e) { return 'new'; }
  }
  const reactOn = () => mode() === 'new';
  function setMode(m) {
    try { if (m === 'old') localStorage.setItem(KEY, 'old'); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ }
    location.reload();
  }
  try { document.documentElement.classList.toggle(cls, reactOn()); } catch (e) { /* no DOM: nothing to mark */ }
  return { mode, reactOn, setMode, cls };
}
