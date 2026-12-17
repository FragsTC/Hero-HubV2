// The Calendar page, drawn in React on the same time grid as Home's Team calendar card (home/ui/ScheduleView.jsx).
// The legacy file (js/company-calendar.js) still owns the data, the live updates and every save; this page reads
// hqCal.data() and redraws when 'hq:cal' fires. One switch per device gives the page back to the legacy drawing:
// add ?cal=old to the address (?cal=new turns this back on).
import React from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AuthProvider } from '../shell/AuthContext.jsx';
import { CalendarPage } from './CalendarPage.jsx';
import '../home/home.css';
import './cal.css';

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

export function startCal() {
  const api = { on: () => mode() === 'new', mode };
  if (api.on()) mount();
  return api;
}
