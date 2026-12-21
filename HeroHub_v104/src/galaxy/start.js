// Started by src/main.jsx once the shell is up. The page is its own file, so a problem in it cannot touch the rest
// of the app; it is a new page, so there is no older version to fall back to.
export function startGalaxy(shell) {
  shell.galaxy = { mounted: false };
  import('./index.jsx').then(g => { shell.galaxy.mounted = g.mountGalaxy(); })
    .catch(e => console.warn('Hero HQ: the customer galaxy did not load', e));
}
