// The room you are in: the channel's picture, the job's photo, the break room for groups, or the person's colour.
import React from 'react';
import * as m from 'motion/react-m';
import { Icon } from '../home/ui/index.jsx';
import { EASE } from '../lib/motion-kit.jsx';
import { eng, room, GROUP_ROOM, PROJECT_PIC, kindOf, people, online, colorOf, initials, count, newestPhoto, me, first } from './data.js';
import { toList, setUi, getUi } from './store.js';
import { IconBtn, rectOf, useUrl } from './parts.jsx';

export function Banner({ id, dark, finding }) {
  const k = kindOf(id), name = eng().convName(id), on = online(), who = people(id);
  const job = useUrl(k === 'project' ? newestPhoto(id) : null);
  const pic = k === 'channel' ? room(id, dark) : k === 'group' ? GROUP_ROOM : job ? { big: job, pos: '50% 45%' } : PROJECT_PIC;
  const here = who.filter(p => on.indexOf(p.uid) >= 0).length, pins = window.tcPinList().length;
  let sub, live = here > 0 ? count(here, 'online', 'online') : '';
  if (k === 'dm') { const p = who.filter(x => x.uid !== me().uid)[0] || {}; const up = on.indexOf(id.slice(3)) >= 0; live = up ? 'Online' : ''; sub = p.title || (up ? '' : 'Only the two of you can read this'); }
  else if (k === 'project') { const p = window.tcProject(id) || {}; sub = [p.status === 'archived' && 'Archived', p.location, who.length ? who.length + ' on the team' : 'No team yet'].filter(Boolean).join(', '); }
  else if (k === 'group') { const o = who.filter(p => p.uid !== me().uid); sub = 'You' + (o.length ? ', ' + o.slice(0, 4).map(p => first(p.name)).join(', ') + (o.length > 4 ? ' and ' + (o.length - 4) + ' more' : '') : ''); }
  else sub = count(who.length, 'member', 'members');
  const pop = kind => e => { const u = getUi().pop; setUi({ pop: u && u.kind === kind ? null : { kind, at: rectOf(e.currentTarget) } }); };
  return (
    <header className={'cht-ban' + (k === 'dm' ? ' is-dm' : '')} style={k === 'dm' ? { '--c': colorOf(name) } : undefined}>
      {k === 'dm' ? <m.span key={id} className="cht-big" aria-hidden="true" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, ease: EASE }}>{initials(name)}</m.span>
        : <m.img key={id} src={pic.big} alt="" style={{ objectPosition: pic.pos }} initial={{ opacity: 0.3, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4, ease: EASE }} />}
      <button type="button" className="cht-back" aria-label="Back to all chats" onClick={toList}><Icon name="chevron-left" size={24} /></button>
      <div className="cht-ban-t"><h2 id="cht-name">{name}</h2><p>{sub && <span>{sub}</span>}{live && <span className="cht-live">{live}</span>}</p></div>
      <div className="cht-ban-a">
        <IconBtn icon="search" label="Search in this conversation" aria-expanded={finding} onClick={() => setUi({ pop: null, find: finding ? null : { q: '', at: -1 } })} />
        <IconBtn icon="pin" label="Pinned messages" aria-haspopup="dialog" onClick={pop('pins')}>{pins > 0 && <sup>{pins}</sup>}</IconBtn>
        <IconBtn icon="info" label="Details" aria-haspopup="dialog" onClick={() => setUi({ pop: null, sheet: { kind: 'info' } })} />
      </div>
    </header>
  );
}
