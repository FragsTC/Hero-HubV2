// Entry for the React shell. The build adds this file to index.html's <head> (_tools/vite-legacy.js), so it runs
// before the deferred legacy scripts: window.hqPrefs and window.hqShell exist by the time they execute. The shell
// itself starts once they have all run. If anything here fails, the legacy app carries on without it.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { whenLegacyReady, emit, HOME_REFRESH } from './lib/events.js';
import { installAuthBridge, syncAuth, getUser } from './lib/auth-store.js';
import { hubdbReady, outboxWrapped } from './lib/hubdb.js';
import { prefs } from './lib/prefs.js';
import { ensurePresence, getOnline } from './lib/presence.js';
import { classifyHash, isDemo } from './lib/deep-links.js';
import { installGoToBridge, goToBridgeInstalled, openScreen, leaveReact } from './lib/navigation.js';
import { getRouter, preRoute, registerScreen, isReactScreen, SCREENS } from './shell/router.jsx';
import { Shell } from './shell/Shell.jsx';
import { startConfirm } from './shell/confirm.jsx';
import { startUpsells } from './upsells/switch.js';
import { startChecks } from './checks/start.js';
import { startTrucks } from './trucks/start.js';
import { startPoints } from './points/start.js';
import { startAnnouncements } from './announcements/start.js';
import { startOnTime } from './ontime/start.js';
import { startMyDay } from './myday/start.js';
import { startTouchups } from './touchups/start.js';
import { startReports } from './reports/start.js';
import { startAssets } from './assets/start.js';
import { startBoards } from './boards/start.js';
import { startLogin } from './login/start.js';
import { startPwLog } from './pwlog/start.js';
import { startUniforms } from './uniforms/start.js';
import { startBids } from './bids/start.js';
import { startQuote } from './quote/start.js';
import { startHeroClub } from './heroclub/start.js';
import { startCalc } from './calc/start.js';
import { startDigest } from './digest/start.js';
import { startProducts } from './products/start.js';
import { startForms } from './forms/start.js';
import { startSettings } from './settings/start.js';
import { startProfiles } from './profiles/start.js';
import { startAdmin } from './admin/start.js';
import { startChrome } from './chrome/start.js';
import { startMembers } from './members/start.js';
import { startChat } from './chat/start.js';
import { startGalaxy } from './galaxy/start.js';

const shell = window.hqShell = {
  ready: false,
  error: null,
  // For legacy code and for checks from the console or tests.
  user: getUser,
  syncAuth,
  prefs,
  online: getOnline,
  ensurePresence,
  classifyHash,
  openScreen,
  leaveReact,
  outboxWrapped,
  goToBridged: goToBridgeInstalled,
  isReactScreen,
  // Another screen changed something Home shows.
  refreshHome: () => emit(HOME_REFRESH),
  // Adds a React page for a screen id after start-up, and makes goTo('<id>') open it.
  registerScreen(id, Component) { const r = registerScreen(id, Component); installGoToBridge(); return r; }
};

// The React Home loads as its own file after the shell is up, so a problem in it can never stop the shell or sign-in.
function startHome() {
  import('./home/index.jsx').then(home => home.mountHome())
    .catch(e => console.warn('Hero HQ: Home did not load', e));
}

// The project flow (Workspace > Projects) loads the same way: on its own, after the shell.
function startFlow() {
  import('./flow/index.jsx').then(flow => { shell.flow = flow.startFlow(); })
    .catch(e => console.warn('Hero HQ: the project flow did not load; the project list is showing', e));
}

// The desktop sidebar is its own file too. If it fails to load, the menu that was always there is still in the page.
function startSide() {
  import('./side/index.jsx').then(side => { shell.side = side.startSide(); })
    .catch(e => console.warn('Hero HQ: the new sidebar did not load; the previous menu is showing', e));
}

// The floating Quick button and its Settings card, on their own like the sidebar.
function startQuick() {
  import('./quick/index.jsx').then(q => { shell.quick = q.startQuick(); })
    .catch(e => console.warn('Hero HQ: the Quick button did not load', e));
}

// The Time off page draws inside its legacy screen the same way, with ?timeoff=old as the per-device way back.
function startTimeOff() {
  import('./timeoff/index.jsx').then(t => { shell.timeoff = t.startTimeOff(); })
    .catch(e => console.warn('Hero HQ: the new Time off page did not load; the previous page is showing', e));
}

// The Calendar page: the legacy file keeps the data and the saves, this draws it. If it fails to load, the legacy
// drawing is still there.
function startCal() {
  import('./cal/index.jsx').then(cal => { shell.cal = cal.startCal(); })
    .catch(e => console.warn('Hero HQ: the new Calendar page did not load; the previous one is showing', e));
}

// The Jobs page's Day view: the legacy page hands the day to this grid. If it fails to load, the legacy grid draws.
function startJobs() {
  import('./jobs/index.jsx').then(jobs => { shell.jobs = jobs.startJobs(); })
    .catch(e => console.warn('Hero HQ: the new Jobs day grid did not load; the previous one is showing', e));
}

function start() {
  try {
    if (!hubdbReady()) console.warn('Hero HQ: the React shell started before HubDB was ready');
    else if (!outboxWrapped() && !isDemo()) console.warn('Hero HQ: HubDB is not wrapped by the offline outbox');
    installAuthBridge();
    const first = preRoute();
    let el = document.getElementById('hq-react-root');
    if (!el) { el = document.createElement('div'); el.id = 'hq-react-root'; document.body.appendChild(el); }
    el.hidden = first.kind !== 'react';
    // goTo only needs the bridge once a screen has a React page.
    if (Object.keys(SCREENS).length) installGoToBridge();
    getRouter();
    createRoot(el).render(<Shell />);
    startConfirm();
    shell.ready = true;
    startChrome(shell);
    startHome();
    startFlow();
    startChecks(shell);
    startTrucks(shell);
    startPoints(shell);
    startSide();
    startQuick();
    startTimeOff();
    shell.upsells = startUpsells();
    startCal();
    startJobs();
    startAnnouncements(shell);
    startOnTime(shell);
    startMyDay(shell);
    startTouchups(shell);
    startReports(shell);
    startAssets(shell);
    startBoards(shell);
    startLogin(shell);
    startPwLog(shell);
    startUniforms(shell);
    startBids(shell);
    startQuote(shell);
    startHeroClub(shell);
    startCalc(shell);
    startDigest(shell);
    startProducts(shell);
    startForms(shell);
    startSettings(shell);
    startProfiles(shell);
    startAdmin(shell);
    startMembers(shell);
    startGalaxy(shell);
    startChat(shell);
  } catch (e) {
    shell.error = e;
    console.warn('Hero HQ: the React shell did not start; the rest of the app keeps running', e);
  }
}
whenLegacyReady(start);
