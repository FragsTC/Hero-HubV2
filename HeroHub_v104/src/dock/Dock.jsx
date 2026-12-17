// The dock on screen: Tim's items for the person signed in, the open page marked, redrawn when the page or the
// menu's rules change (the legacy menu fires 'hq:nav'; screens change on hashchange and on goTo).
import React from 'react';
import { useAuth } from '../shell/AuthContext.jsx';
import { ToolbarDock } from './ToolbarDock.jsx';
import { heroDockItems, currentScreen } from './items.jsx';

export function Dock() {
  const { signedIn } = useAuth();
  const [cur, setCur] = React.useState(currentScreen);
  React.useEffect(() => {
    let t = 0;
    const look = () => { clearTimeout(t); t = setTimeout(() => setCur(currentScreen()), 60); };
    document.addEventListener('hq:nav', look);
    window.addEventListener('hashchange', look);
    document.addEventListener('click', look, true);
    document.addEventListener('keyup', look);
    look();
    return () => { clearTimeout(t); document.removeEventListener('hq:nav', look); window.removeEventListener('hashchange', look); document.removeEventListener('click', look, true); document.removeEventListener('keyup', look); };
  }, []);
  if (!signedIn) return null;
  return <div className="tdk-dock" role="toolbar" aria-label="Quick pages"><ToolbarDock items={heroDockItems(cur)} /></div>;
}
