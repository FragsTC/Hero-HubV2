# Hero Hub 7.0.0: moved from Firebase to Supabase

Hero Hub now runs on the same Supabase project as the pricing calculator: one login per person for both, and the
database itself decides who can see and change what. Data starts fresh; nothing was copied from Firebase.

## What changed for people using it

- **Sign in with your work email and password.** The same login works in the pricing calculator. The old
  username login ("Tim"), invite codes and Face ID sign-in are gone; iPhones still fill in a saved password with
  Face ID.
- **Forgot password?** emails a reset link.
- **Admin Panel**: add a person (name, email, role, temporary password), change their role, rename them, send a
  password reset, or turn their access off. Roles: Admin, Manager, Sales, Field Tech.
- **Managers** can now approve time off, edit profiles and assets, post announcements and remove leaderboard
  entries (before, only the admin could).
- **Team Chat** updates live instead of every 3 seconds.
- **Emergency contacts** on employee profiles are visible only to admins, managers and the person themselves.
- **Time off balances and the company calendar** are shared by everyone, not saved on one phone.
- **Phone push notifications are off for now.** Unread badges and in-app alerts still work.
- **Direct messages** were never reachable in the app and were removed.

## Fixed

- Dashboard counts (urgent, acknowledgements, assets out, PTO) never filled in.
- Leaving chat wiped everyone's "online" status.
- Checked-out assets showed "Held by Unknown".
- Pricing calculator accepted negative quantities; commercial quotes treated 0 as the example building.
- Leaderboard was blank until a tab was tapped; its name list was hard-coded.
- PTO panels and pricing section headers were unreadable in dark mode.
- The location question popped up over the dashboard; it is now under the weather card's ⚙.
- Field techs saw the Admin tab and manager panels on phones.
- The "Text Tim" reset link went to a 555 placeholder number.

## Going live

1. Upload this folder to Netlify as usual.
2. Sign in as tim.cook@windowhero.com with the pricing calculator password (or use "Forgot password?").
3. In the Admin Panel, add each employee. They sign in with their email and the temporary password, then choose
   their own with "Forgot password?".
4. In Supabase, Authentication > URL Configuration: add the Hero Hub site address to **Redirect URLs**, so
   password reset links open Hero Hub.
5. When everyone is in, turn off the Firebase projects (window-hero-chat, window-hero-requestoff).

The database changes live in the pricing calculator repo, `supabase/migrations/20261130*_hub_*.sql`, and are
already applied.
