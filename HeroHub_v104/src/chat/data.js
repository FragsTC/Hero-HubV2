// Reads the engine: conversations, people, colours and pictures.
import general from './img/general.webp';
import generalNight from './img/general-n.webp';
import jobs from './img/jobs.webp';
import scheduling from './img/scheduling.webp';
import sales from './img/sales.webp';
import touchup from './img/touchup.webp';
import supplies from './img/supplies.webp';
import groupsPic from './img/groups.webp';
import project from './img/project.webp';
import tGeneral from './img/t-general.webp';
import tGeneralNight from './img/t-general-n.webp';
import tJobs from './img/t-jobs.webp';
import tScheduling from './img/t-scheduling.webp';
import tSales from './img/t-sales.webp';
import tTouchup from './img/t-touchup.webp';
import tSupplies from './img/t-supplies.webp';
import tProject from './img/t-project.webp';

// Each channel is a room in the shop: the picture, its small copy, and which part of it shows in the banner and the tile.
const ROOMS = {
  general: { big: general, sm: tGeneral, nightBig: generalNight, nightSm: tGeneralNight, pos: '50% 36%', tile: '50% 40%' },
  jobs: { big: jobs, sm: tJobs, pos: '50% 82%', tile: '50% 80%' },
  scheduling: { big: scheduling, sm: tScheduling, pos: '50% 32%', tile: '16% 60%' },
  sales: { big: sales, sm: tSales, pos: '50% 74%', tile: '96% 60%' },
  touchup: { big: touchup, sm: tTouchup, pos: '60% 34%', tile: '60% 34%' },
  supplies: { big: supplies, sm: tSupplies, pos: '50% 62%', tile: '22% 60%' }
};
export function room(id, dark) { const r = ROOMS[id] || ROOMS.general; return { big: (dark && r.nightBig) || r.big, sm: (dark && r.nightSm) || r.sm, pos: r.pos, tile: r.tile }; }
export const GROUP_ROOM = { big: groupsPic, pos: '50% 92%' };
export const PROJECT_PIC = { big: project, sm: tProject, pos: '50% 40%' };

export const eng = () => window.hqChatEngine;
export const media = () => window.hqChatMedia;
export const me = () => window.authUser || {};
export const isMgr = () => /^(admin|manager)$/i.test(me().role || '');
export const cur = () => window.tcCurrentChannel || 'general';
export const kindOf = id => /^gr-/.test(id) ? 'group' : /^pj-/.test(id) ? 'project' : /^dm-/.test(id) ? 'dm' : 'channel';
export const first = n => String(n || '').split(' ')[0];
export function initials(n) { const w = String(n || '').trim().split(/\s+/).filter(Boolean); if (!w.length) return '?'; return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : w[0].slice(0, 2)).toUpperCase(); }

// A person's colour, the same everywhere in chat. White text reads on all of them.
const COLORS = ['#0b7a65', '#8a5a00', '#a03a2c', '#2d6db3', '#00707f', '#5b6b2a', '#35506e', '#9a4a6a', '#4b5f86', '#7a4b2f'];
export function colorOf(n) { let h = 7; const s = String(n || ''); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return COLORS[h % COLORS.length]; }

export const online = () => (window.tcOnlineList ? window.tcOnlineList() : []).map(o => o.uid);
export const staff = () => (window.tcStaffAll ? window.tcStaffAll() : []);
const ROLES = { admin: 'Administrator', manager: 'Manager', sales: 'Sales', field: 'Field tech' };
export const titleOf = p => (p && (p.title || ROLES[p.role])) || '';

// "7:09" today, "Yesterday", a weekday this week, else "Nov 28".
export function listTime(ts) {
  if (!ts) return '';
  const d = new Date(ts), n = new Date(), day = 864e5, start = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  if (ts >= start) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
  if (ts >= start - day) return 'Yesterday';
  if (ts >= start - 6 * day) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
export const clock = ts => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
// A message in one line: its words without the quoted line, or "Photo" / "Video".
export function line(msg) { if (!msg) return ''; if (msg.deleted) return 'Message deleted'; return eng().split(msg.text).text || media().label(msg) || ''; }
export function preview(msg, dm) { if (!msg) return ''; const mine = msg.sender === eng().user(); return (mine ? 'You: ' : dm ? '' : first(msg.sender) + ': ') + line(msg); }

export function channels() {
  const my = eng().user(), seen = window.tcLastSeen || {};
  return (window.TC_CHANNELS_REF || []).filter(c => !c.isSettings).map(c => {
    const ms = (window.tcMessages || {})[c.id] || [], last = ms[ms.length - 1];
    return { id: c.id, name: c.label, last, ts: last && last.ts, unread: ms.filter(x => x.ts > (seen[c.id] || 0) && x.sender !== my && !x.pending && !x.deleted).length };
  });
}
// The newest photo posted in a conversation (projects use it as their picture).
export function newestPhoto(id) {
  const ms = (window.tcMessages || {})[id] || [];
  for (let i = ms.length - 1; i >= 0; i--) { const a = (ms[i].attachments || []).filter(x => x && !media().isVideo(x.type) && (x.path || x.local)).pop(); if (a) return a; }
  return null;
}
// Everyone in a conversation: { uid, name, title }.
export function people(id) {
  const all = staff(), by = {}, k = kindOf(id); all.forEach(p => { by[p.user_id] = p; });
  const list = k === 'group' ? window.tcGroupMembers(id) : k === 'project' ? window.tcProjectMembers(id)
    : k === 'dm' ? [{ uid: me().uid, name: eng().user() }, { uid: id.slice(3), name: window.tcDmName(id) }] : all.map(p => ({ uid: p.user_id, name: p.display_name }));
  return list.filter(p => p.uid).map(p => ({ uid: p.uid, name: by[p.uid] ? by[p.uid].display_name : p.name, title: titleOf(by[p.uid]) }));
}
export const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
