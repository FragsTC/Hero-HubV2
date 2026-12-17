// The Admin page: today at a glance (only the counts above 0), what needs you, what's checked out, recent activity,
// where people are managed now, and the Wording list. js/app.js works out the numbers (adminDashboardLoad ->
// window.hqAdminDash, 'hq:admin-changed'), js/team-admin.js the attention rows (window.hqAdminAttention) and
// js/content.js keeps the wording (window.hqWording). Nothing is saved from here except the wording.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { Button, Icon, SPRING, Ticker } from '../home/ui/index.jsx';
import { useTick } from '../lib/use-tick.js';
import { wordingUi } from './bridge.js';

const STATS = [
  { k: 'checked', label: 'Checked out', one: 'tool checked out', many: 'tools checked out', icon: 'tool', tone: 'sky', go: 'out' },
  { k: 'repair', label: 'Needs repair', one: 'needs repair', many: 'need repair', icon: 'tool', tone: 'peach', go: 'repair' },
  { k: 'unread', label: 'Unread news', one: 'unread post', many: 'unread posts', icon: 'speakerphone', tone: 'butter', go: 'news' },
  { k: 'pending', label: 'Time off waiting', one: 'time off request', many: 'time off requests', icon: 'calendar-event', tone: 'mint', go: 'timeoff' }
];
function go(where) {
  if (where === 'out' || where === 'repair') {
    window.goTo('assets');
    setTimeout(() => {
      if (window.assetTab) window.assetTab('inventory');
      if (where === 'repair') { const s = document.getElementById('asset-status-filter'); if (s) { s.value = 'Needs Repair'; if (window.assetRenderInventory) window.assetRenderInventory(); } }
    }, 250);
  } else if (where === 'news') window.goTo('announcements');
  else if (where === 'timeoff') { window.goTo('timeoff'); setTimeout(() => { if (window.hqTimeoffPane) window.hqTimeoffPane('review'); }, 250); }
  else if (where === 'truck') { window.goTo('truckinspect'); setTimeout(() => { if (window.truckSetFilter) window.truckSetFilter('oos'); }, 250); }
}
const count = (d, k) => { const v = d && d[k]; return Array.isArray(v) ? v.length : v == null ? null : +v; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function usePhone() {
  const q = '(max-width: 1023px)';
  const [p, setP] = useState(() => !!(window.matchMedia && window.matchMedia(q).matches));
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(q), f = () => setP(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', f); else mq.addListener(f);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', f); else mq.removeListener(f); };
  }, []);
  return p;
}

function Glance({ d }) {
  const ready = !!d && !d.error;
  const vals = STATS.map(s => count(d, s.k));
  const shown = STATS.map((s, i) => !ready || vals[i] == null || vals[i] > 0);
  if (ready && !shown.some(Boolean)) {
    return <div className="rad-quiet" data-rad-glance><b>All quiet today</b><p>No tools out, nothing needs repair, no unread news and no time off waiting.</p></div>;
  }
  return (
    <div className="rad-glance" data-rad-glance>
      {STATS.map((s, i) => shown[i] && (
        <m.button key={s.k} type="button" className="rad-stat" data-rad-stat={s.k} onClick={() => go(s.go)} whileTap={{ scale: 0.97 }} transition={SPRING}>
          <span className={'rad-ic is-' + s.tone}><Icon name={s.icon} size={18} /></span>
          <b>{vals[i] == null ? '–' : <Ticker value={vals[i]} />}</b>
          <small>{s.label}</small>
        </m.button>
      ))}
      {ready && shown.filter(Boolean).length < STATS.length && <p className="rad-rest">Everything else is clear.</p>}
    </div>
  );
}

function Rows({ list, empty }) {
  if (!list.length) return <p className="rad-empty">{empty}</p>;
  return (
    <ul className="rad-list">
      <AnimatePresence initial={false}>
        {list.map(x => (
          <m.li key={x.key} layout="position" initial={false} exit={{ opacity: 0 }} transition={SPRING}>
            {x.go ? (
              <button type="button" className="rad-row is-go" onClick={() => go(x.go)} aria-label={(x.act ? x.act + ': ' : '') + x.t}>
                {x.lead}<span className="rad-t"><b>{x.t}</b>{x.s && <small>{x.s}</small>}</span>{x.act && <span className="rad-act">{x.act}</span>}<Icon name="chevron-right" size={16} />
              </button>
            ) : (
              <div className="rad-row">{x.lead}<span className="rad-t"><b>{x.t}</b>{x.s && <small>{x.s}</small>}</span>{x.end}</div>
            )}
          </m.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

function Wording() {
  useTick(['hq:wording-changed']);
  const w = window.hqWording;
  if (!w || !w.isAdmin()) return null;
  const on = w.editMode();
  return (
    <section className="rad-sec" id="rad-wording" aria-labelledby="rad-wording-t">
      <h2 className="rad-h" id="rad-wording-t">Wording</h2>
      <p className="rad-sub">Change the instructions and rules people see. Each one shows the original until you edit it.</p>
      <div className="rad-row rad-swrow">
        <span className="rad-t"><b>Show Edit buttons on the pages too</b><small>Only admins see them.</small></span>
        <m.button type="button" role="switch" aria-checked={on} aria-label="Show Edit buttons on the pages too" className={'rpf-sw' + (on ? ' is-on' : '')} onClick={() => w.setEditMode(!on)} whileTap={{ scale: 0.94 }} transition={SPRING}>
          <m.span className="rpf-sw-k" initial={false} animate={{ x: on ? 18 : 0 }} transition={SPRING} />
        </m.button>
      </div>
      <ul className="rad-list">
        {w.labels().map(l => (
          <li key={l.key}>
            <div className="rad-row" data-rad-word={l.key}>
              <span className="rad-t"><b>{l.name}</b><small>{l.page}, {l.custom ? <em>edited</em> : 'original'}</small></span>
              <Button kind="ghost" icon="edit" onClick={() => wordingUi.open(l.key)}>Edit</Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AdminPage({ open }) {
  useTick(['hq:admin-changed']);
  const phone = usePhone();
  const [att, setAtt] = useState(null);
  const [busy, setBusy] = useState(false);
  const d = window.hqAdminDash || null;
  const stamp = d && d.at;
  useEffect(() => {
    if (!open || !window.hqAdminAttention) return undefined;
    let live = true;
    window.hqAdminAttention().then(a => { if (live) setAtt(a); }, () => { if (live) setAtt({ repair: [], timeoff: [], trucks: [], log: [], error: true }); });
    return () => { live = false; };
  }, [open, stamp]);
  const refresh = async () => {
    if (busy) return; setBusy(true);
    try { if (window.hh51ResetDashCache) window.hh51ResetDashCache(); await window.adminDashboardLoad(); } finally { setBusy(false); }
  };

  const a = att || { repair: [], timeoff: [], trucks: [], log: [] };
  const need = a.repair.map((x, i) => ({ key: 'r' + i + x.tag, t: x.title, s: x.sub, act: 'Fix', go: 'repair', lead: <span className="rad-ic is-peach"><Icon name="tool" size={18} /></span> }))
    .concat(a.timeoff.map((x, i) => ({ key: 't' + (x.id || i), t: x.title, s: x.sub, act: 'Review', go: 'timeoff', lead: <span className="rad-ic is-butter"><Icon name="calendar-event" size={18} /></span> })))
    .concat(a.trucks.map((x, i) => ({ key: 'k' + i + x.truck, t: x.title, s: x.sub, act: 'Open', go: 'truck', lead: <span className="rad-ic is-peach"><Icon name="truck" size={18} /></span> })));
  const out = ((d && d.checked) || []).slice(0, 6).map((i, n) => ({ key: 'o' + n + i.tag, t: i.tag + ', ' + (i.asset || 'Asset'), s: 'Held by ' + (i.employee || 'not recorded') + (i.lastDate ? ', ' + i.lastDate : ''), lead: <span className="rad-ic is-sky"><Icon name="tool" size={18} /></span> }));
  const log = a.log.map((e, n) => ({ key: 'l' + n + e.who + e.when, t: e.who, s: e.what, lead: <span className="rad-av" aria-hidden="true">{String(e.who || '?').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase()}</span>, end: <span className="rad-when">{e.when}</span> }));
  const hero = phone && typeof window.hqHero === 'function' ? window.hqHero({ icon: 'shield-check', title: 'Admin', sub: 'Today at a glance', cls: 'rad-hero pgx-still' }) : '';

  return (
    <div className="rh rad" data-no-tc>
      {hero && <div className="rad-herobox" dangerouslySetInnerHTML={{ __html: hero }} />}
      <h1 className="rad-h1">Admin</h1>
      <div className="rad-top">
        <h2 className="rad-h">Today at a glance</h2>
        <span className="rad-gap" />
        <Button kind="ghost" icon="refresh" busy={busy} onClick={refresh}>{busy ? 'Refreshing…' : 'Refresh'}</Button>
      </div>
      {d && d.error && <p className="rc-err" role="alert"><Icon name="alert-triangle" size={16} />Couldn’t load today’s numbers. Check your signal and tap Refresh.</p>}
      <Glance d={d} />
      <div className="rad-cols">
        <section className="rad-sec" aria-labelledby="rad-need-t">
          <h2 className="rad-h" id="rad-need-t">Needs attention{need.length ? <small> {need.length}</small> : null}</h2>
          {att ? <Rows list={need} empty="Nothing needs you. Repairs, time off requests and trucks out of service show up here." /> : <p className="rad-empty">Loading…</p>}
        </section>
        <section className="rad-sec" aria-labelledby="rad-out-t">
          <h2 className="rad-h" id="rad-out-t">Checked out{out.length ? <small> {count(d, 'checked')}</small> : null}</h2>
          {d ? <Rows list={out} empty="No tools are checked out." /> : <p className="rad-empty">Loading…</p>}
        </section>
      </div>
      {log.length > 0 && (
        <section className="rad-sec" aria-labelledby="rad-log-t">
          <h2 className="rad-h" id="rad-log-t">Recent activity</h2>
          <Rows list={log} empty="" />
        </section>
      )}
      <section className="rad-sec rad-moved">
        <span className="rad-ic is-sky"><Icon name="users" size={20} /></span>
        <span className="rad-t"><b>People are managed in Team Directory</b><small>Add people, change their access, switch sign-in off and send reset links from each person’s profile.</small></span>
        <Button onClick={() => window.goTo('profiles')}>Open Team Directory</Button>
      </section>
      <Wording />
    </div>
  );
}
