// On-Time (Operations > On-Time, managers and admins) in React. Five tabs, as before:
//   Today       each field tech's check-in for the day; Excuse, Remove excuse, Set result
//   Scorecard   one month per tech, late starts and the bonus; tap a tech for their days; CSV exports
//   First jobs  each tech's first job on first-job days (ServiceMinder, Durham and Cary; an uploaded CSV; a manual
//               override); Edit, Fix location, Upload schedule
//   Settings    every On-Time setting; admins save, managers read
//   Test mode   (admins) a fake date, time and place for this device; test first job; the No Check-In check
// Every form and dialog is a sheet in this page (src/checks/Sheet.jsx). The calls stay in js/ontime.js.
import { PageHero } from '../chrome/PageHero.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useAuth } from '../shell/AuthContext.jsx';
import { useResource } from '../home/data/resource.js';
import { Tabs, Tag } from './ui.jsx';
import { settingsRes, boardRes, showTest, dayName, dayWords, counts } from './data.js';
import { Today } from './Today.jsx';
import { Scorecard } from './Scorecard.jsx';
import { FirstJobs } from './FirstJobs.jsx';
import { Settings } from './Settings.jsx';
import { TestMode } from './TestMode.jsx';

// Kept while the app is open, so the page reopens on the tab it was left on (like the previous page).
let lastTab = 'today';

export function OnTimePage() {
  const { user, isAdmin } = useAuth();
  const uid = (user && user.uid) || '';
  const [tab, setTab] = useState(lastTab === 'test' && !isAdmin ? 'today' : lastTab);
  const [day, setDay] = useState(null);        // Today: null = today
  const [test, setTest] = useState(showTest);
  const settings = useResource(uid ? settingsRes() : null);
  const board = useResource(uid ? boardRes(day, test) : null);
  useEffect(() => { lastTab = tab; }, [tab]);
  const who = useRef(uid);
  useEffect(() => { if (who.current !== uid) { who.current = uid; setDay(null); setTab('today'); } }, [uid]);

  const tabs = [{ id: 'today', label: 'Today' }, { id: 'score', label: 'Scorecard' }, { id: 'jobs', label: 'First jobs' }, { id: 'settings', label: 'Settings' }]
    .concat(isAdmin ? [{ id: 'test', label: 'Test mode' }] : []);
  const s = settings.data, b = board.data, c = counts(b);
  return (
    <div className="rh ro" data-no-tc data-ro-page>
      <PageHero icon="clock-hour-4" title="On-Time" sub={b ? dayName(b.day, true) : board.error ? 'Not loaded' : 'Loading…'} className="ro-hero"
        body={b && c.all > 0 ? '<p class="pgh-sub">' + (c.all - c.idle) + ' of ' + c.all + ' checked in</p>' : ''} />
      <header className="ro-top">
        <div className="ro-top-t">
          <h1 className="ro-h">On-Time</h1>
          <p className="ro-sub" data-ro-sub>
            {b ? <><span>{dayName(b.day, true)}</span><span>{dayWords(b)}</span>{c.all > 0 && <span><b>{c.all - c.idle}</b> of {c.all} checked in</span>}</>
              : board.error ? 'Not loaded' : 'Loading…'}
          </p>
        </div>
        {s && s.shadow_mode && <Tag tone="pri" title="Results are recorded and shown, not counted toward bonuses" data-ro-shadowtag>Shadow mode, not counting</Tag>}
      </header>
      <Tabs label="On-Time" tabs={tabs} value={tab} onChange={setTab} />
      <AnimatePresence mode="wait" initial={false}>
        <m.section key={tab} id="ro-panel" role="tabpanel" aria-labelledby={'ro-tab-' + tab} className="ro-panel" data-ro-panel={tab}
          initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4, transition: { duration: 0.08 } }} transition={{ duration: 0.15, ease: 'easeOut' }}>
          {tab === 'today' && <Today board={board} settings={s} day={day} setDay={setDay} test={test} setTest={setTest} />}
          {tab === 'score' && <Score />}
          {tab === 'jobs' && <FirstJobs settings={s} />}
          {tab === 'settings' && <Settings settings={settings} admin={isAdmin} />}
          {tab === 'test' && isAdmin && <TestMode settings={s} onBoardTest={() => setTest(showTest())} />}
        </m.section>
      </AnimatePresence>
    </div>
  );
}
function Score() { return <Scorecard />; }
