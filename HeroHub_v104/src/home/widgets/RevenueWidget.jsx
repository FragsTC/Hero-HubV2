// RevenueWidget: Tim's Revenue card layout (Dec 17). The figure, goal line, goal bar and one row per day (or per week
// in Month) on the left; four metric tiles, the total and Open Jobs on the right. Home renders it inside its Card
// (embedded) through WeekPulse.jsx, which feeds real ServiceMinder numbers; on its own it draws its own frame and header.
//
//   <RevenueWidget size="auto" data={...} onOpenJobs={fn} onSelectDay={fn} />
//
// size: 's' | 'm' | 'l' | 'auto' (default). Auto follows the widget's own width with a ResizeObserver, so a card that is
// L on a laptop but narrow on a phone still gets the narrow layout. Type scales with clamp(..cqi..) on the container.
// Motion: LazyMotion + m, and only transform and opacity are animated (scaleX on the goal bar, y/opacity on the
// figure, scale on press). useReducedMotion() turns every one of them off. No hover lifts and no idle loops (Home rule).
// Timeframe and mode can be controlled (timeframe/onTimeframeChange, mode/onModeChange) or left to the widget.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LazyMotion, domAnimation, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { HaloToggleGroup } from '../ui/HaloToggleGroup.jsx';
import './RevenueWidget.css';

export const DEFAULT_DATA = {
  periodLabel: 'This week',
  dateRange: 'Dec 14 \u2013 18',
  headlineAmount: 19902,
  goalAmount: 27000,
  goalPercent: 74,
  goalLabel: 'weekly goal',
  toGoAmount: 7098,
  paceLabel: 'On pace',
  paceTone: 'ok',
  doneSoFar: 9029,
  jobsBooked: 75,
  averageJob: 265,
  neededPerDay: 3549,
  totalBooked: 19902,
  activeDayId: 'thu',
  days: [
    { id: 'mon', label: 'Mon', jobs: 6, amount: 1568, isToday: false },
    { id: 'tue', label: 'Tue', jobs: 13, amount: 3757, isToday: false },
    { id: 'wed', label: 'Wed', jobs: 23, amount: 5160, isToday: false },
    { id: 'thu', label: 'Thu', jobs: 20, amount: 4828, isToday: true },
    { id: 'fri', label: 'Fri', jobs: 13, amount: 4590, isToday: false },
  ],
};

const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export function formatCurrency(val) { return fmt.format(Math.round(Number(val) || 0)); }

// Width steps for size="auto". Under 420px one column; under 700px the tiles sit beside the rows only when they fit.
const STEP_S = 420, STEP_L = 700;

// The effective size: the explicit prop, or the widget's live width when size is "auto".
export function useCardSize(explicitSize, ref) {
  const fixed = explicitSize && explicitSize !== 'auto' ? explicitSize : null;
  const [measured, setMeasured] = useState('l');
  useEffect(() => {
    if (fixed) return undefined;
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const pick = w => setMeasured(w < STEP_S ? 's' : w < STEP_L ? 'm' : 'l');
    pick(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(entries => {
      for (const e of entries) pick((e.contentBoxSize && e.contentBoxSize[0] && e.contentBoxSize[0].inlineSize) || e.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fixed, ref]);
  return fixed || measured;
}

const TIMEFRAMES = [{ id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }];
const MODES = [{ id: 'booked', label: 'Booked' }, { id: 'done', label: 'Done' }];

// The two switches. Home puts these in its card header; the standalone widget puts them in its own.
export function RevenueControls({ id = 'rev', size = 'l', timeframe, onTimeframeChange, mode, onModeChange }) {
  return (
    <div className="rev-controls">
      <HaloToggleGroup id={id + '-span'} label="Period" value={timeframe} onChange={onTimeframeChange} options={TIMEFRAMES} />
      {size !== 's' && <HaloToggleGroup id={id + '-mode'} label="Which dollars" value={mode} onChange={onModeChange} options={MODES} />}
    </div>
  );
}

// State that is controlled when the parent passes value + onChange, and the widget's own otherwise.
function useMaybeControlled(value, onChange, initial) {
  const [own, setOwn] = useState(initial);
  const controlled = value !== undefined;
  return [controlled ? value : own, v => { if (!controlled) setOwn(v); if (onChange) onChange(v); }];
}

function PencilIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" />
    </svg>
  );
}

export function RevenueWidget({
  size = 'auto',
  data = DEFAULT_DATA,
  onOpenJobs,
  onSelectDay,
  onEditGoal,
  timeframe: timeframeProp,
  onTimeframeChange,
  mode: modeProp,
  onModeChange,
  embedded = false,
  id = 'rev',
  className = '',
}) {
  const reduce = useReducedMotion();
  const rootRef = useRef(null);
  const resolvedSize = useCardSize(size, rootRef);
  const [timeframe, setTimeframe] = useMaybeControlled(timeframeProp, onTimeframeChange, 'week');
  const [mode, setMode] = useMaybeControlled(modeProp, onModeChange, 'booked');
  const days = data.days || [];
  const fallbackDay = (days.find(d => d.isToday) || days.find(d => !d.isPast) || days[days.length - 1] || {}).id;
  const [pickedDay, setPickedDay] = useState(null);
  const [selectedKpi, setSelectedKpi] = useState(null);
  // A pick only holds while that row exists (switching Week to Month swaps every row).
  const selectedDay = days.find(d => d.id === pickedDay) || days.find(d => d.id === data.activeDayId) || days.find(d => d.id === fallbackDay) || null;
  useEffect(() => { setSelectedKpi(null); }, [timeframe]);

  const headline = data.headlineAmount != null ? data.headlineAmount : mode === 'booked' ? data.totalBooked : data.doneSoFar;
  const ratio = Math.min(1, Math.max(0, (Number(data.goalPercent) || 0) / 100));
  const over = (Number(data.goalPercent) || 0) >= 100;
  const unit = data.unitLabel || 'day';

  const kpis = useMemo(() => data.kpis || [
    { id: 'done', label: 'Done so far', value: formatCurrency(data.doneSoFar), note: 'Completed and billed' },
    { id: 'jobs', label: 'Jobs booked', value: String(data.jobsBooked), note: selectedDay ? selectedDay.label + ': ' + selectedDay.jobs + ' jobs' : '' },
    { id: 'avg', label: 'Average job', value: formatCurrency(data.averageJob), note: 'Per booked work order' },
    { id: 'needed', label: 'Needed per ' + unit, value: formatCurrency(data.neededPerDay), note: formatCurrency(data.toGoAmount) + ' remaining' },
  ], [data, selectedDay, unit]);

  const press = reduce ? undefined : { scale: 0.985 };
  const tap = reduce ? { duration: 0 } : { type: 'spring', stiffness: 600, damping: 32 };
  const pickDay = day => { setPickedDay(day.id); if (onSelectDay) onSelectDay(day); };
  const when = data.periodLabel + (data.dateRange ? ' \u00b7 ' + data.dateRange : '');

  const body = (
    <section ref={rootRef} data-size={resolvedSize} aria-label={embedded ? undefined : 'Revenue'}
      className={'rev-widget rev-widget--' + resolvedSize + (embedded ? ' rev-widget--embedded' : '') + (className ? ' ' + className : '')}>
      {!embedded && (
        <header className="rev-header">
          <div className="rev-title-group">
            <h2 className="rev-title">Revenue</h2>
            {resolvedSize === 'l' && <span className="rev-subtitle-inline">{when}</span>}
          </div>
          <RevenueControls id={id} size={resolvedSize} timeframe={timeframe} onTimeframeChange={setTimeframe} mode={mode} onModeChange={setMode} />
        </header>
      )}

      <div className="rev-body">
        <div className="rev-primary-col">
          {(embedded || resolvedSize !== 'l') && <div className="rev-date-line">{when}</div>}

          <div className="rev-hero-row">
            <m.div key={timeframe + '-' + mode + '-' + headline} className="rev-hero-amount tabular-nums" data-rev-headline
              initial={reduce ? false : { opacity: 0.6, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={reduce ? { duration: 0 } : { duration: 0.25, ease: [0.23, 1, 0.32, 1] }}>
              {formatCurrency(headline)}
            </m.div>
            {data.paceLabel && (
              <span className={'rev-pace-badge is-' + (data.paceTone || 'ok')}>
                <span aria-hidden="true">{data.paceTone === 'warn' ? '\u2193' : '\u2713'}</span>
                <span>{data.paceLabel}</span>
              </span>
            )}
          </div>

          <div className="rev-goal-meta tabular-nums" data-rev-goal>
            <span><strong>{data.goalPercent}%</strong> of {formatCurrency(data.goalAmount)} {data.goalLabel || 'weekly goal'}</span>
            <span aria-hidden="true">{'\u00b7'}</span>
            <span className={data.toGoAmount > 0 ? '' : 'rev-ok-t'}>{data.toGoAmount > 0 ? formatCurrency(data.toGoAmount) + ' to go' : formatCurrency(-data.toGoAmount) + ' over'}</span>
            {onEditGoal && (
              <button type="button" className="rev-edit-btn" onClick={onEditGoal} aria-label="Change the weekly goal"><PencilIcon /></button>
            )}
          </div>

          {/* The goal bar: a full-width fill scaled on X from the left, so only transform animates. */}
          <div className="rev-progress-track" role="img" aria-label={data.goalPercent + ' percent of the goal'}>
            <m.div className={'rev-progress-fill' + (over ? ' is-over' : '')} initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: ratio }}
              transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 240, damping: 30 }} />
          </div>

          <div className="rev-days-list" role="listbox" aria-label={timeframe === 'month' ? 'Revenue by week' : 'Revenue by day'}>
            {days.map(day => {
              const on = selectedDay && day.id === selectedDay.id;
              return (
                <m.button key={day.id} type="button" role="option" aria-selected={!!on} data-rev-day={day.id} onClick={() => pickDay(day)}
                  whileTap={press} transition={tap}
                  className={'rev-day-card' + (on ? ' is-selected' : '') + (day.isToday ? ' is-today' : '') + (day.isPast ? ' is-past' : '')}>
                  {on && <m.span className="rev-active-accent" aria-hidden="true" initial={reduce ? false : { scaleY: 0, opacity: 0 }} animate={{ scaleY: 1, opacity: 1 }} transition={tap} />}
                  <span className="rev-day-left">
                    <span className="rev-day-name">{day.label}</span>
                    {day.sub && resolvedSize !== 's' && <span className="rev-day-sub tabular-nums">{day.sub}</span>}
                    <span className="rev-jobs-tag tabular-nums">{day.jobsText || (day.jobs + ' ' + (resolvedSize === 's' ? 'j' : day.jobs === 1 ? 'job' : 'jobs'))}</span>
                    {day.isToday && <span className="rev-today-tag">{day.todayLabel || 'Today'}</span>}
                  </span>
                  <span className="rev-day-amount tabular-nums">{formatCurrency(day.amount)}</span>
                </m.button>
              );
            })}
          </div>
        </div>

        {resolvedSize !== 's' ? (
          <aside className="rev-kpi-col" aria-label="Key revenue numbers">
            <div className="rev-kpi-stack">
              {kpis.map(k => {
                const active = selectedKpi === k.id;
                return (
                  <m.button key={k.id} type="button" data-rev-kpi={k.id} aria-pressed={active} onClick={() => setSelectedKpi(active ? null : k.id)}
                    whileTap={press} transition={tap} className={'rev-kpi-tile' + (active ? ' is-active' : '')}>
                    <span className="rev-kpi-label">{k.label}</span>
                    <span className="rev-kpi-value tabular-nums">{k.value}</span>
                    {active && k.note && (
                      <m.span className="rev-kpi-note" initial={reduce ? false : { opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={reduce ? { duration: 0 } : { duration: 0.15 }}>{k.note}</m.span>
                    )}
                  </m.button>
                );
              })}
            </div>
            <div className="rev-total-box">
              <div>
                <div className="rev-total-label">{data.totalLabel || 'Total booked'}</div>
                <div className="rev-total-value tabular-nums" data-rev-total>{formatCurrency(data.totalBooked)}</div>
              </div>
              <m.button type="button" onClick={onOpenJobs} whileTap={reduce ? undefined : { scale: 0.97 }} transition={tap} className="rev-open-jobs-btn">
                <span>Open jobs</span><span className="rev-arrow" aria-hidden="true">{'\u2192'}</span>
              </m.button>
            </div>
          </aside>
        ) : (
          <footer className="rev-compact-footer">
            <span className="rev-compact-stat tabular-nums">
              <span>Done {formatCurrency(data.doneSoFar)}</span><span aria-hidden="true">{'\u00b7'}</span><span>{data.jobsBooked} jobs</span>
            </span>
            <button type="button" onClick={onOpenJobs} className="rev-compact-link">Open jobs <span className="rev-arrow" aria-hidden="true">{'\u2192'}</span></button>
          </footer>
        )}
      </div>
    </section>
  );
  // Home already loads the full feature set under one strict LazyMotion; features are registered globally, so this
  // wrapper only matters when the widget is used on its own.
  return <LazyMotion features={domAnimation}>{body}</LazyMotion>;
}

export default RevenueWidget;
