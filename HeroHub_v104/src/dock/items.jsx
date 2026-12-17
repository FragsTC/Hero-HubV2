// Tim's dock items (Workspace, Calendar, Upsells, Time Off, Trucks, Quick Nav), wired to Hero HQ's own navigation.
// Each `screen` is the legacy screen id that window.hqNav.go / window.goTo opens (React pages included, through the
// goTo bridge in src/lib/navigation.js). The same list drives the W / C / U / T / K keys (shortcuts.js).
import React from 'react';
import { Briefcase01Icon, Calendar03Icon, ChartIncreaseIcon, Clock01Icon, TruckIcon, Menu01Icon,
  Sun03Icon, Task01Icon, BubbleChatIcon, Money03Icon, PaintBrush02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

const ICON_PROPS = { className: 'tdk-svg', strokeWidth: 2 };
const icon = i => <HugeiconsIcon icon={i} {...ICON_PROPS} />;

export const DOCK_PAGES = [
  { id: 'workspace', screen: 'boards', label: 'Workspace', icon: Briefcase01Icon, key: 'W' },
  { id: 'calendar', screen: 'calendar', label: 'Calendar', icon: Calendar03Icon, key: 'C' },
  { id: 'upsells', screen: 'upsells', label: 'Upsells', icon: ChartIncreaseIcon, key: 'U' },
  { id: 'time-off', screen: 'timeoff', label: 'Time Off', icon: Clock01Icon, key: 'T' },
  { id: 'trucks', screen: 'truckinspect', label: 'Trucks', icon: TruckIcon, key: 'K' }
];
// What Quick Nav fans out: the other pages people open most (js/layout.js WORK), minus what is already in the dock.
export const QUICK_PAGES = [
  { id: 'myday', label: 'My Day', icon: Sun03Icon },
  { id: 'smjobs', label: 'Jobs', icon: Task01Icon },
  { id: 'teamchat', label: 'Chat', icon: BubbleChatIcon },
  { id: 'checks', label: 'Checks', icon: Money03Icon },
  { id: 'touchups', label: 'Touch-Ups', icon: PaintBrush02Icon }
];

function nav() { return window.hqNav || null; }
export function canSee(screen) { const n = nav(); return n && typeof n.canSee === 'function' ? !!n.canSee(screen) : true; }
export function currentScreen() { const n = nav(); try { return n && n.current ? n.current() : ''; } catch (e) { return ''; } }
// The same route every menu in the app takes: hqNav.go (Time off also opens the person's own view), else goTo.
export function go(screen) {
  if (!canSee(screen)) return false;
  const n = nav();
  if (n && typeof n.go === 'function') n.go(screen);
  else if (window.hqShell && window.hqShell.openScreen) window.hqShell.openScreen(screen);
  else if (typeof window.goTo === 'function') window.goTo(screen);
  else return false;
  return true;
}

// The ToolbarDockItem list for the person signed in: pages they can't open are left out.
export function heroDockItems(current) {
  const pages = DOCK_PAGES.filter(p => canSee(p.screen)).map(p => ({
    id: p.id, label: p.label, icon: icon(p.icon), shortcut: [p.key], current: current === p.screen, onClick: () => go(p.screen)
  }));
  const menu = QUICK_PAGES.filter(p => canSee(p.id)).map(p => ({ id: p.id, label: p.label, icon: icon(p.icon), current: current === p.id, onSelect: () => go(p.id) }));
  return [...pages, { id: 'menu', label: 'Quick Nav', icon: icon(Menu01Icon), toggle: true, menu: menu.length ? menu : undefined }];
}
