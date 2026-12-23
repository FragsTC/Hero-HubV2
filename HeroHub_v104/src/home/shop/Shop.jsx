// The walk-in shop: the top of Home on a computer. Outside is a storefront; click the door and you walk into the front
// office, where the week is on the wall and five glass doors lead to the Supply Room, Garage, Lockers, Break Room and
// Sales. Everything on a sign, tag or screen is live and comes from the same records as the pages it leads to; a thing
// nobody has entered yet is drawn empty and says so. Home's cards stay below it, Needs you among them.
//
// The rooms are pictures (img/, 1280 x 730 units); the words and buttons are laid over them as real text, placed in
// those units. Walking is one push toward the door, then the next room arrives; reduced motion only fades.
// The first visit of the day starts outside. After that Home opens in the front office.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as m from 'motion/react-m';
import { useAuth } from '../../shell/AuthContext.jsx';
import { EASE, KIT } from '../../lib/motion-kit.jsx';
import { go, useHomeVisible, useWeather } from '../data/legacy.js';
import { Pills } from '../ui/index.jsx';
import { ymd } from '../util.js';
import { allOf, pictureOf } from './images.js';
import { DOORS, isDark, skyOf } from './model.js';
import { useCrew, useOffice, useQuotes, useSupplies, useTrucks, useBoard, useNotes } from './data.js';
import { Office, Outside } from './Office.jsx';
import { Garage, Lockers, Sales, SupplyRoom } from './Rooms.jsx';
import { BreakRoom } from './BreakRoom.jsx';
import './shop.css';

const SEEN = 'hq-shop-day';
const ROOMS = [['out', 'Outside'], ['office', 'Front office'], ['supply', 'Supply Room'], ['garage', 'Garage'], ['lockers', 'Lockers'], ['breakroom', 'Break Room'], ['sales', 'Sales']];
const PUSH = { duration: 0.6, ease: [0.5, 0, 0.75, 0.4] };

function firstRoom() { try { return localStorage.getItem(SEEN) === ymd() ? 'office' : 'out'; } catch (e) { return 'office'; } }

// Which picture of the outdoors to use: evening after sunset, rain when it is raining now, else day.
function useSky() {
  const w = useWeather();
  const [dark, setDark] = useState(() => isDark());
  useEffect(() => { const t = setInterval(() => setDark(isDark()), 300000); return () => clearInterval(t); }, []);
  const now = w && w.model && w.model.hours && w.model.hours[0];
  return skyOf(dark, now ? now.code : null);
}

export default function Shop({ pulse }) {
  const { user, isManager: mgr } = useAuth();
  const sky = useSky(), visible = useHomeVisible();
  const [room, setRoom] = useState(firstRoom), [going, setGoing] = useState('');
  const title = useRef(null), moved = useRef(false), scroll = useRef(null);

  const office = useOffice(pulse), supplies = useSupplies(mgr), trucks = useTrucks(mgr), crew = useCrew(), board = useBoard(), notes = useNotes(), quotes = useQuotes(mgr);

  const enter = useCallback(k => {
    moved.current = true; setGoing(''); setRoom(k);
    if (k !== 'out') try { localStorage.setItem(SEEN, ymd()); } catch (e) { /* this visit only */ }
  }, []);
  const walk = k => { if (!going) setGoing(k); };
  // After a move the room's name takes the focus, so a keyboard or a screen reader is in the new room too.
  useEffect(() => { if (moved.current && title.current) title.current.focus({ preventScroll: true }); if (scroll.current) scroll.current.scrollLeft = 0; }, [room]);
  // The next pictures are fetched once Home is up and idle, so a door never opens on a blank room.
  useEffect(() => {
    if (!visible) return undefined;
    const run = () => allOf(sky).forEach(src => { const i = new Image(); i.decoding = 'async'; i.src = src; });
    const t = setTimeout(run, 1800);
    return () => clearTimeout(t);
  }, [sky, visible]);

  const signs = { supply: supplies.sign, garage: trucks.sign, lockers: crew.sign, breakroom: notes.sign || board.sign, sales: quotes.sign };
  const lines = {
    out: 'Click the door to walk in.', office: office.line, supply: supplies.line, garage: trucks.line, lockers: crew.line, breakroom: board.line, sales: quotes.line
  };
  const more = {
    office: null, out: null,
    supply: supplies.none && mgr ? ['Add supplies', () => go('assets', () => window.hqSupplyEdit && window.hqSupplyEdit(''))] : ['Open supplies', supplies.openPage],
    garage: ['Open Trucks', () => go('truckinspect')], lockers: ['Open Team Directory', () => go('profiles')],
    breakroom: mgr ? ['Log a win', () => window.lbAddEntry && window.lbAddEntry()] : ['Open Leaderboard', () => go('leaderboard')],
    sales: mgr ? ['New quote', () => go('pricing')] : null
  }[room];
  const options = useMemo(() => ROOMS.filter(r => mgr || r[0] !== 'sales').map(r => ({ id: r[0], label: r[1] })), [mgr]);
  const name = ROOMS.find(r => r[0] === room)[1];
  const [src, blur] = pictureOf(room, sky);
  const origin = room === 'out' ? '50% 60%' : (DOORS[going] ? DOORS[going] / 12.8 : 50) + '% 58%';

  return (
    <section className="sf" aria-label="The shop" data-sf={room} data-sf-sky={sky}>
      <div className="sf-top">
        <div className="sf-where">
          <h2 ref={title} tabIndex={-1}>{name}</h2>
          <p data-sf-line>{lines[room]}</p>
        </div>
        <div className="sf-nav">
          {more && <button type="button" className="rh-icon-btn" onClick={more[1]} data-sf-more>{more[0]}</button>}
          <Pills id="shop" label="Rooms" options={options} value={room} onChange={enter} />
        </div>
      </div>
      <div className="sf-scroll" ref={scroll}>
        <div className={'sf-stage is-' + room}>
          <m.div key={room} className="sf-room" style={{ transformOrigin: origin }} initial={moved.current ? { opacity: 0, scale: 0.95 } : false}
            animate={going ? { opacity: 0, scale: 2.7, transition: { scale: PUSH, opacity: { duration: 0.28, delay: 0.32, ease: 'linear' } } } : { opacity: 1, scale: 1, transition: { ...KIT.move, duration: 0.4, ease: EASE } }}
            onAnimationComplete={() => { if (going) enter(going); }}>
            <img className="sf-pic" src={src} alt="" style={{ backgroundImage: 'url(' + blur + ')' }} />
            {room === 'out' && <Outside onWalk={() => walk('office')} />}
            {room === 'office' && <Office o={office} signs={signs} mgr={mgr} onWalk={walk} />}
            {room === 'supply' && <SupplyRoom s={supplies} mgr={mgr} />}
            {room === 'garage' && <Garage t={trucks} />}
            {room === 'lockers' && <Lockers c={crew} />}
            {room === 'breakroom' && <BreakRoom b={board} n={notes} user={user} mgr={mgr} />}
            {room === 'sales' && <Sales q={quotes} />}
          </m.div>
        </div>
      </div>
    </section>
  );
}
