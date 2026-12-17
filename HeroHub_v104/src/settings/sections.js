// Every Settings section, in one list. To add a section, add one entry here (or call addSection() from another file
// before the page draws): nothing else in the page needs to change.
//
//   id      the section's name, also used as its React key
//   order   where it sits; lower comes first (leave gaps of 10 so a new one can slot in between)
//   col     on laptops: 'left' or 'right' column, or 'wide' for full width under the two columns
//   phone   on phones: 'main' (the list under the header) or 'more' (behind "Profile, version and more")
//   show    (ctx) => true when this person should see it. ctx = { role, admin, mgr, phone }
//   C       the component. It gets { phone, st, user, ctx }: st is window.hqSettings.state()
import { Appearance, Notifications, SignIn, Profile, About, Errors } from './basics.jsx';
import { ShopTv, CrewGoal, ServiceMinder } from './manager.jsx';
import { QuickSettings } from '../quick/QuickSettings.jsx';

const all = () => true;
const tvReady = ctx => ctx.mgr && !!window.hqShopTvData;

const LIST = [
  { id: 'look', order: 10, col: 'left', phone: 'main', show: all, C: Appearance },
  { id: 'quick', order: 15, col: 'left', phone: 'main', show: all, C: QuickSettings },
  { id: 'push', order: 20, col: 'left', phone: 'main', show: all, C: Notifications },
  { id: 'signin', order: 30, col: 'left', phone: 'main', show: all, C: SignIn },
  { id: 'profile', order: 40, col: 'right', phone: 'more', show: all, C: Profile },
  { id: 'about', order: 50, col: 'right', phone: 'more', show: all, C: About },
  { id: 'shoptv', order: 60, col: 'right', phone: 'main', show: tvReady, C: ShopTv },
  { id: 'goal', order: 70, col: 'right', phone: 'main', show: tvReady, C: CrewGoal },
  { id: 'errors', order: 80, col: 'wide', phone: 'more', show: ctx => ctx.admin, C: Errors },
  { id: 'smx', order: 90, col: 'wide', phone: 'more', show: () => { const a = window.hqSmSetup && window.hqSmSetup.api; return !!(a && a.allowed()); }, C: ServiceMinder }
];

export function addSection(entry) {
  const i = LIST.findIndex(s => s.id === entry.id);
  if (i >= 0) LIST[i] = { ...LIST[i], ...entry }; else LIST.push({ show: all, col: 'left', phone: 'main', order: 100, ...entry });
}
// The sections this person sees, in order.
export function sectionsFor(ctx) {
  return LIST.filter(s => { try { return s.show(ctx); } catch (e) { return false; } }).sort((a, b) => a.order - b.order);
}
