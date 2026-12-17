// The Settings page. Sections come from sections.js; this file only lays them out: two columns and a wide row on
// laptops, one list on phones with the rarely used ones behind "Profile, version and more". js/settings.js keeps the
// data and the saves (window.hqSettings) and says when something changed ('hq:settings-changed').
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { SPRING } from '../home/ui/index.jsx';
import { useAuth } from '../shell/AuthContext.jsx';
import { useTick } from '../lib/use-tick.js';
import { sectionsFor } from './sections.js';
import { Ic, initialsOf } from './parts.jsx';

const EVENTS = ['hq:settings-changed', 'hh-theme-change', 'hh-notify-change', 'hq-passkey-change', 'hq-sm-setup-change', 'hq:shoptv-changed', 'hq:quick-changed', 'hq-xmas-change'];
const isPhone = () => !!(window.hqHero && window.hqHero.phone && window.hqHero.phone());

function usePhone() {
  const [p, setP] = useState(isPhone);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia('(max-width: 1023px)'), f = () => setP(isPhone());
    if (mq.addEventListener) mq.addEventListener('change', f); else if (mq.addListener) mq.addListener(f);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', f); else if (mq.removeListener) mq.removeListener(f); };
  }, []);
  return p;
}

// The phone header: the blue page hero (js/page-hero.js draws it, so it matches every other page) with who you are.
function Hero({ st, user }) {
  const h = window.hqSettings, staff = st.staff || {};
  const name = staff.display_name || (user && user.username) || 'You';
  const title = staff.title || h.roleLabel(user && user.role);
  const seen = useRef(false);
  const cls = 'st-hero' + (seen.current ? ' is-settled' : '');
  seen.current = true;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const html = window.hqHero ? window.hqHero({
    icon: 'settings', title: 'Settings', sub: 'This device', cls,
    body: '<div class="st-me"><span class="st-me-av" aria-hidden="true">' + esc(initialsOf(name)) + '</span><div class="st-me-t"><b>' + esc(name) + '</b><small>' + esc(title) + '</small></div>' +
      '<button type="button" class="st-me-edit rst-me-edit" aria-label="Edit your profile in the Team Directory">Edit</button></div>'
  }) : '';
  const onClick = e => { if (e.target.closest && e.target.closest('.rst-me-edit')) window.goTo('profiles'); };
  return <div className="rst-hero" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Draw({ list, props }) {
  return list.map(s => { const C = s.C; return <C key={s.id} {...props} />; });
}

export function SettingsPage() {
  useTick(EVENTS);
  const { user, role } = useAuth();
  const phone = usePhone();
  const [more, setMore] = useState(false);
  const h = window.hqSettings;
  if (!h) return null;
  const st = h.state();
  const ctx = { role, admin: role === 'admin', mgr: role === 'admin' || role === 'manager', phone };
  const list = sectionsFor(ctx);
  const props = { phone, st, user, ctx };

  if (!phone) {
    return (
      <div className="rst rst-desk">
        <h1 className="rst-h1">Settings</h1>
        <div className="st-grid">
          <div className="st-col"><Draw list={list.filter(s => s.col === 'left')} props={props} /></div>
          <div className="st-col"><Draw list={list.filter(s => s.col === 'right')} props={props} /></div>
        </div>
        <Draw list={list.filter(s => s.col === 'wide')} props={props} />
      </div>
    );
  }

  const demo = h.demo();
  return (
    <div className="rst rst-phone">
      <Hero st={st} user={user} />
      <div className="st-list"><Draw list={list.filter(s => s.phone === 'main')} props={props} /></div>
      <m.button type="button" className="st-update" disabled={st.updating} onClick={() => h.getLatest()} whileTap={st.updating ? undefined : { scale: 0.98 }} transition={SPRING}>
        <Ic name="refresh" size={20} /><span>{st.updating ? 'Getting the latest…' : 'Get latest version'}</span><small>{h.version()}</small>
      </m.button>
      <m.button type="button" className="st-signout" onClick={() => h.signOut()} whileTap={{ scale: 0.98 }} transition={SPRING}>
        <Ic name="logout" size={20} />{demo ? 'Exit demo' : 'Sign out'}
      </m.button>
      <button type="button" className="st-verline" aria-expanded={more} aria-controls="rst-more" onClick={() => setMore(v => !v)}>
        Hero HQ {h.version()}<span>{more ? 'Hide details' : 'Profile, version and more'}</span>
      </button>
      <AnimatePresence initial={false}>
        {more && (
          <m.div key="more" className="st-list" id="rst-more" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={SPRING}>
            <Draw list={list.filter(s => s.phone === 'more')} props={props} />
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
