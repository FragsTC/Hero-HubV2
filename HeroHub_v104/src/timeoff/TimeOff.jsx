// The Time off page (React). It draws inside the legacy screen (#timeoff > .tool-body), so goTo('timeoff'), the menu,
// the phone header and every link to it behave as before. Three tabs: My requests, Team, Review (admins and managers,
// with the waiting count).
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon, HaloToggleGroup, Loading } from '../home/ui/index.jsx';
import { PageHero } from '../chrome/PageHero.jsx';
import { Empty } from './ui.jsx';
import * as M from './model.js';
import { useTimeOff } from './store.js';
import { BalanceCard, MyRequestsCard } from './Mine.jsx';
import { WeekCard, MonthCard, SoonCard } from './Team.jsx';
import { WaitingCard, AllCard, BalancesCard, WeatherCard, SickSheet } from './Review.jsx';
import { RequestSheet, useRequestDraft } from './RequestSheet.jsx';

const PHONE = '(max-width: 1023px)';
function usePhone() {
  return useSyncExternalStore(fn => { const q = window.matchMedia(PHONE); q.addEventListener('change', fn); return () => q.removeEventListener('change', fn); },
    () => window.matchMedia(PHONE).matches);
}
// Outside asks (the phone's + button, a notification, the menu's "Review time off") arrive as events.
export const OPEN_REQUEST = 'hq:timeoff-request', OPEN_PANE = 'hq:timeoff-pane';

export function TimeOff() {
  const S = useTimeOff(), phone = usePhone();
  const [pane, setPane] = useState('mine'), [req, setReq] = useState(false), [sick, setSick] = useState(false);
  const [draft, setDraft] = useRequestDraft(S);
  const mgr = M.isManager(S), waiting = M.waitingOnMe(S).length;
  useEffect(() => {
    const a = () => { setDraft(d => (d.picked.length ? d : { ...d, ...(() => { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth() }; })() })); setReq(true); };
    const b = e => { const p = e && e.detail; if (p === 'review' || p === 'team' || p === 'mine') setPane(p); };
    document.addEventListener(OPEN_REQUEST, a); document.addEventListener(OPEN_PANE, b);
    return () => { document.removeEventListener(OPEN_REQUEST, a); document.removeEventListener(OPEN_PANE, b); };
  }, []);
  useEffect(() => { if (window.hqShell && window.hqShell.timeoff) window.hqShell.timeoff.pane = pane; }, [pane]);
  // Someone who isn't a manager (any more) can't stay on Review.
  useEffect(() => { if (pane === 'review' && S.ready && !mgr) setPane('mine'); }, [pane, mgr, S.ready]);
  const tabs = [{ id: 'mine', label: 'My requests' }, { id: 'team', label: 'Team' }].concat(mgr ? [{ id: 'review', label: 'Review', n: waiting }] : []);
  const myName = M.staffName(S, S.me.uid, S.me.name);
  const sub = !S.me.uid ? 'Sign in to see your time off'
    : pane === 'review' ? (waiting ? waiting + ' request' + (waiting === 1 ? '' : 's') + ' waiting on you' : 'Nothing waiting on you')
    : (() => { const b = M.balance(S, S.me.uid); return b.available + ' hrs of PTO left this year'; })();
  // Phones: the blue header holds the one figure for this tab, or a sentence when there is none.
  const left = S.ready && S.me.uid ? M.balance(S, S.me.uid) : null;
  return (
    <div className="rh rt" data-rt-pane={pane}>
      <PageHero icon="calendar-event" title="Time Off" sub={left ? left.annual + ' hrs a year' : ''} className="rt-hero">
        {pane === 'review'
          ? (waiting ? <div className="pgh-big">{waiting}<u>waiting on you</u></div> : <div className="pgh-big is-say">Nothing waiting on you</div>)
          : left ? <div className="pgh-big">{left.available}<u>hrs left</u></div>
            : <div className="pgh-big is-say">{S.me.uid ? 'Your time off' : 'Sign in to see your time off'}</div>}
      </PageHero>
      <header className="rh-top rt-top">
        <div><h1>Time Off</h1><p className="rt-sub">{sub}</p></div>
        <div className="rh-top-acts">
          <button type="button" className="rh-btn is-primary rt-new" onClick={() => document.dispatchEvent(new CustomEvent(OPEN_REQUEST))} data-rt-new disabled={!S.me.uid}>
            <Icon name="plus" size={16} /><span>Request time off</span></button>
        </div>
      </header>
      <div className="rt-tabs"><HaloToggleGroup id="rt-tabs" label="Time off" value={pane} onChange={setPane} options={tabs} /></div>
      {!S.ready ? <div className="rh-card rt-card"><Loading rows={4} /></div>
        : S.error && !S.at ? <div className="rh-card rt-card"><Empty title="Couldn’t load time off" sub="Check your signal, then try again." icon="info" /></div>
        : !S.me.uid ? <div className="rh-card rt-card"><Empty title="Sign in first" sub="Sign in to see your requests." icon="lock" /></div>
        : pane === 'mine' ? (
          <div className="rt-grid2 is-mine">
            <BalanceCard S={S} staffId={S.me.uid} name={myName} />
            <MyRequestsCard S={S} staffId={S.me.uid} name={myName} phone={phone} />
          </div>
        ) : pane === 'team' ? (
          <div className="rt-grid2 is-team">
            <WeekCard S={S} />
            <MonthCard S={S} />
            <SoonCard S={S} />
          </div>
        ) : (
          <div className="rt-grid2 is-review">
            <WaitingCard S={S} />
            <BalancesCard S={S} />
            <AllCard S={S} onSick={() => setSick(true)} />
            <WeatherCard />
          </div>
        )}
      {S.me.uid && <RequestSheet S={S} open={req} onClose={() => setReq(false)} draft={draft} setDraft={setDraft} />}
      {mgr && <SickSheet S={S} open={sick} onClose={() => setSick(false)} />}
    </div>
  );
}
