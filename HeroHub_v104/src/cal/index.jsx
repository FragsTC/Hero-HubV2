// The Calendar page, drawn in React on the same time grid as Home's Team calendar card (home/ui/ScheduleView.jsx).
// The legacy file (js/company-calendar.js) still owns the data, the live updates and every save; this page reads
// hqCal.data() and redraws when 'hq:cal' fires. One switch per device gives the page back to the legacy drawing:
// add ?cal=old to the address (?cal=new turns this back on).
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { CalendarPage } from './CalendarPage.jsx';
import { EventSheet } from './EventSheet.jsx';
import { WeatherSheet } from './WeatherSheet.jsx';
import { useSheets, openEvent, openWeather } from './sheets.js';
import '../home/home.css';
import '../checks/checks.css';
import './cal.css';
import './sheets.css';

const KEY = 'hq-cal-page';
function mode() {
  try {
    const q = new URLSearchParams(location.search).get('cal');
    if (q === 'old') localStorage.setItem(KEY, 'old'); else if (q === 'new') localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === 'old' ? 'old' : 'new';
  } catch (e) { return 'new'; }
}

let tries = 0;
function mount() {
  const card = document.querySelector('#calendar .hq-cal-card');
  if (!card || !window.hqCal || !window.hqCal.data || !window.hqCalModel) { if (tries++ < 80) setTimeout(mount, 150); return; }
  if (card.__react) return;
  card.__react = true; card.__cal = null;
  card.className = 'hq-cal-card cp-host';
  card.innerHTML = '';
  createRoot(card).render(
    <AuthProvider>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user"><CalendarPage /></MotionConfig>
      </LazyMotion>
    </AuthProvider>
  );
}

// The event form and the weather call as React sheets. They have their own root so the floating Event button,
// the Time off page and anything else that calls addCompanyEvent / callWeatherDay gets them too, wherever it is.
function Sheets() {
  const s = useSheets();
  return <><EventSheet state={s.ev} /><WeatherSheet state={s.wx} /></>;
}
let sheetsOn = false, sheetTries = 0;
function mountSheets() {
  if (sheetsOn) return;
  if (!window.hqEventData || !window.hqWeatherData || !window.hqCalModel) { if (sheetTries++ < 80) setTimeout(mountSheets, 150); return; }
  sheetsOn = true;
  const el = document.createElement('div'); el.id = 'hq-cal-sheets'; document.body.appendChild(el);
  createRoot(el).render(
    <AuthProvider>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user"><Sheets /></MotionConfig>
      </LazyMotion>
    </AuthProvider>
  );
  // The legacy dialogs stay for ?cal=old; with the React page on, the same calls open the sheets.
  window.addCompanyEventLegacy = window.addCompanyEvent;
  window.callWeatherDayLegacy = window.callWeatherDay;
  window.addCompanyEvent = opts => openEvent(opts);
  window.callWeatherDay = () => {
    if (!window.hqWeatherData.isManager()) { if (window.hhNotice) window.hhNotice('Only managers can call a weather day.'); return; }
    openWeather();
  };
}

export function startCal() {
  const api = { on: () => mode() === 'new', mode, openEvent, openWeather };
  if (api.on()) { mount(); mountSheets(); }
  return api;
}
