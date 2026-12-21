// The Workspace page (screen id 'boards'): Today, Tasks and Projects, with the board view under Projects. Laptops
// get underline tabs, the date and a New button; phones get the blue page header and a sliding switch. The data and
// every save stay in js/workspace.js and js/boards.js; this page draws them and holds the sheets.
import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useMedia } from '../checks/useMedia.js';
import { Seg, Icon, SPRING } from './parts.jsx';
import { Today } from './Today.jsx';
import { Tasks } from './Tasks.jsx';
import { Projects } from './Projects.jsx';
import { WsSheet } from './WsSheets.jsx';
import { ItemPanel } from './ItemPanel.jsx';
import { Settings } from './Settings.jsx';
import { SendTo } from './SendTo.jsx';
import { bridge } from './bridge.js';
import { W, useVersion } from './store.js';

const TABS = [['today', 'Today'], ['tasks', 'Tasks'], ['projects', 'Projects']];

function unread() { try { return window.hhNotify && typeof window.hhNotify.unread === 'function' ? window.hhNotify.unread() : 0; } catch (e) { return 0; } }

function Hero({ sub }) {
  const n = unread();
  return (
    <m.section className="pgh ws-hero" aria-label="Workspace" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
      <div className="pgh-notch">
        <button type="button" className="pgh-rb" data-pgh="search" aria-label="Search"><Icon name="search" size={20} /></button>
        <button type="button" className="pgh-rb" data-pgh="bell" aria-label={'Notifications' + (n ? ', ' + n + ' unread' : '')}><Icon name="bell" size={20} /><i className="pgh-dot" hidden={!n} /></button>
      </div>
      <div className="pgh-who">
        <span className="pgh-ic" aria-hidden="true"><Icon name="layout-kanban" size={22} /></span>
        <div className="pgh-tt"><h1 className="pgh-title">Workspace</h1><span className="pgh-subt">{sub}</span></div>
      </div>
    </m.section>
  );
}

export function BoardsPage() {
  useVersion();
  const desk = useMedia('(min-width: 1024px)');
  const [sheet, setSheet] = useState(null), [item, setItem] = useState(null), [settings, setSettings] = useState(false), [send, setSend] = useState(null);
  useEffect(() => {
    bridge.attach({
      openItem: id => setItem(id),
      wsSheet: s => setSheet(s),
      sendTo: uid => setSend(uid),
      settings: () => setSettings(true)
    });
    return () => bridge.detach();
  }, []);
  const ws = W();
  if (!ws || !window.authUser || !ws.h.allowed()) return null;
  const S = ws.state, h = ws.h, D = ws.data;
  const act = {
    done: id => D.finish(id), open: id => D.openTask(id), clear: ids => D.clearNew(ids), setDue: (id, day) => D.setDue(id, day), moveLate: () => D.moveLate(),
    status: id => setSheet({ kind: 'status', id }), date: id => setSheet({ kind: 'date', id }), sheet: s => setSheet(s),
    tab: t => D.show(t), proj: id => D.set('proj', id), settings: () => setSettings(true)
  };
  const tab = S.tab || 'today';
  const newBtn = tab === 'projects'
    ? <m.button type="button" className="ws-newbtn" data-ws-newproj whileTap={{ scale: 0.97 }} onClick={() => setSheet({ kind: 'project' })}><Icon name="plus" size={16} /><span>New project</span></m.button>
    : <m.button type="button" className="ws-newbtn" data-ws-new whileTap={{ scale: 0.97 }} onClick={() => setSheet({ kind: 'new' })}><Icon name="plus" size={16} /><span>New task</span></m.button>;
  let body;
  if (S.err) body = <div className="ws-err" role="alert">{S.err}</div>;
  else if (!S.loaded) body = <div className="ws-loading" aria-busy="true">Loading…</div>;
  else body = tab === 'today' ? <Today act={act} desk={desk} /> : tab === 'tasks' ? <Tasks act={act} desk={desk} /> : <Projects act={act} desk={desk} />;
  return (
    <div className={'ws rb-ws' + (desk ? ' is-desk' : '')} data-rb-page>
      {desk
        ? <div className="ws-top"><nav className="ws-tabs" role="tablist" aria-label="Workspace">
            {TABS.map(x => <button key={x[0]} type="button" role="tab" data-ws-tab={x[0]} aria-selected={x[0] === tab} className={x[0] === tab ? 'on' : undefined} onClick={() => D.show(x[0])}>
              {x[1]}{x[0] === tab ? <m.i className="rb-uline" layoutId="rb-uline" transition={SPRING} aria-hidden="true" /> : null}</button>)}
          </nav><span className="ws-date">{h.longDate(h.today())}</span>{newBtn}</div>
        : <><Hero sub={S.loaded ? h.countLine() : (S.err ? 'Couldn’t load' : 'Loading…')} />
            <div className="ws-tabrow"><Seg items={TABS} cur={tab} onPick={t => D.show(t)} label="Workspace" attr="data-ws-tab" /></div>
            <button type="button" hidden data-ws-new aria-label="New task" onClick={() => setSheet({ kind: 'new' })} /></>}
      <AnimatePresence mode="wait" initial={false}>
        <m.div key={tab} className="ws-body" data-ws-view={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={SPRING}>{body}</m.div>
      </AnimatePresence>
      <WsSheet s={sheet} close={() => setSheet(null)} />
      {item ? <ItemPanel key={item} id={item} close={() => setItem(null)} /> : null}
      {settings ? <Settings close={() => setSettings(false)} /> : null}
      {send ? <SendTo key={send} uid={send} close={() => setSend(null)} /> : null}
    </div>
  );
}
