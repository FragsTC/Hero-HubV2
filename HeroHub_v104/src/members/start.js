// Started by src/main.jsx once the shell is up. The page is its own file, so a problem in it cannot touch the rest
// of the app; it is a new page, so there is no older version to fall back to.
export function startMembers(shell) {
  shell.members = { mounted: false };
  import('./index.jsx').then(g => { shell.members.mounted = g.mountMembers(); })
    .catch(e => console.warn('Hero HQ: the Members page did not load', e));
}
