// The top of the Members page on a computer: every request and member as a holo card, in the same carousel as the Team
// Directory (src/profiles/Deck.jsx and HoloCard.jsx). The plan sets the card's edge and art: gold, silver or bronze.
// Requests come first. The card in the middle is the member picked in the list below, and the other way round; what
// you can do with them sits right under it. Ended members stay in the list only.
import React from 'react';
import { Deck } from '../profiles/Deck.jsx';
import { HoloShell, useDesk } from '../profiles/HoloCard.jsx';
import { ini } from '../profiles/data.js';
import { day, daysBetween, planName, priceLine, sourceLine, tagOf } from './model.js';

const EDGE = { gold: 1, silver: 2, bronze: 3 };

function MemberCard({ x, now, tilt }) {
  const req = x.status === 'request', price = priceLine(x);
  const left = x.ends_on ? Math.max(0, daysBetween(now, x.ends_on)) : null;
  const sub = [planName(x.plan) + (req ? ' request' : ' member'), x.city].filter(Boolean).join(' · ');
  const stats = req ? null : [[String(x.done), x.done === 1 ? 'Visit done' : 'Visits done'], [x.next ? day(x.next, x.next) : 'None', 'Next visit'], [left == null ? '–' : String(left), left === 1 ? 'Day left' : 'Days left']];
  return (
    <HoloShell id={x.id} top={EDGE[x.plan]} tilt={tilt} label={[x.name, sub, tagOf(x, now)].join(', ')}>
      <div className={'rpf-holo-art rmb-art is-' + x.plan}>
        <i className="rpf-holo-ring is-a" aria-hidden="true" /><i className="rpf-holo-ring is-b" aria-hidden="true" />
        <img className="rpf-holo-mark" src="assets/hero-hq-mark-white.svg" alt="" width="60" height="28" draggable="false" decoding="async" />
        <span className="rpf-holo-place">{tagOf(x, now)}</span>
        <span className="rpf-holo-ini" aria-hidden="true">{ini(x.name)}</span>
      </div>
      <div className="rpf-holo-body">
        <b className="rpf-holo-name">{x.name}</b>
        <span className="rpf-holo-sub">{sub}</span>
        <span className="rpf-holo-since">{req ? sourceLine(x, now) : x.start_on ? 'Plan year since ' + day(x.start_on, now) : 'No plan year dates'}</span>
        <i className="rpf-holo-line" aria-hidden="true" />
        {stats ? <span className="rpf-holo-stats">{stats.map(s => <span key={s[1]}><b>{s[0]}</b><small>{s[1]}</small></span>)}</span>
          : <span className="rpf-holo-none">Not a member until you confirm</span>}
        {(price || (req && x.note)) && <span className="rpf-holo-skills">{price || x.note}</span>}
      </div>
    </HoloShell>
  );
}

export function MemberDeck({ list, at, now, onPick, panel }) {
  const desk = useDesk();
  return (
    <div className="rmb-deck" data-rmb-deck={list[at].id}>
      <Deck id="rmb" label="Member cards" one="member" list={list} at={at} onPick={onPick} desk={desk} phone={false}
        card={(p, tilt) => <MemberCard x={p} now={now} tilt={tilt} />}
        face={p => <span className={'rmb-face is-' + p.plan + (p.status === 'request' ? ' is-req' : '')}>{ini(p.name)}</span>} panel={panel} />
    </div>
  );
}
