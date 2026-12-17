// Touch-Ups by Week as two lines (no bars: Tim reads bar charts as noise). The grey line is every touch-up, the blue
// line is the ones that were our miss. Fix dates from Problems and fixes stand as dashed markers. Tap or hover a week
// (or arrow through it with the keyboard) and the line above the chart says what happened that week.
// Nothing moves on its own: the lines fade in when the numbers change, the week marker slides when you pick a week.
import React, { useMemo, useState } from 'react';
import * as m from 'motion/react-m';
import { SPRING } from '../home/ui/index.jsx';
import { money, num, plural, shortDate } from './data.js';

function niceTop(max, measure) {
  if (max <= 0) return 3;
  if (measure === 'count') return Math.max(1, Math.ceil(max / 3)) * 3;
  const raw = max / 3, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  let s = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10; s *= p; if (max >= 3 && s < 1) s = 1;
  return s * 3;
}
function tick(v, measure) { return measure === 'cost' ? (v >= 1000 ? '$' + num(v / 1000, v % 1000 ? 1 : 0) + 'k' : '$' + Math.round(v)) : v % 1 ? num(v, 1) : String(v); }

export function WeekChart({ data, marks, measure, foot, phone }) {
  const n = data.length;
  const [pick, setPick] = useState(null);
  const at = pick == null || pick >= n ? n - 1 : pick;
  const max = Math.max(0, ...data.map(d => d.tot)), top = niceTop(max, measure);
  const W = 1000, H = 200;
  const x = i => (n > 1 ? i / (n - 1) * W : W / 2), y = v => H - v / top * H;
  const line = vals => vals.map((v, i) => (v == null ? null : x(i).toFixed(1) + ',' + y(v).toFixed(1))).filter(Boolean).join(' ');
  const tot = useMemo(() => line(data.map(d => (d.seg ? d.tot : null))), [data, top]);
  const our = useMemo(() => line(data.map(d => (d.seg ? d.seg.our + d.seg.pend : null))), [data, top]);
  const sig = data.map(d => Math.round(d.tot * 100)).join(',') + '|' + measure;
  const val = v => (measure === 'cost' ? money(v) : measure === 'per' ? num(v, 2) + ' per $10k' : plural(Math.round(v), 'touch-up', 'touch-ups'));
  const d = data[at], s = d && d.seg;
  const say = !d ? '' : !s ? 'No revenue logged that week' : measure === 'count'
    ? plural(d.c, 'touch-up', 'touch-ups') + (d.c ? ': ' + [s.our ? s.our + ' our miss' : '', s.pend ? s.pend + ' no verdict yet' : '', s.not ? s.not + ' not our fault' : '', s.good ? s.good + ' goodwill' : ''].filter(Boolean).join(', ') : '')
    : val(d.tot) + (d.tot ? ', ' + val(s.our + s.pend) + ' our miss' : '');
  const key = e => {
    const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'Home' ? -n : e.key === 'End' ? n : 0;
    if (!dx) return; e.preventDefault(); setPick(Math.max(0, Math.min(n - 1, at + dx)));
  };
  // Fix-marker labels: each takes the first of two lanes where the label before it has room to end, so two fixes a few weeks apart
  // never overlap; a label near the right edge opens to the left.
  const LBL = phone ? 4 : 6, lane = {}, laneEnd = [-1e9, -1e9], room = {};
  const mk = Object.keys(marks).map(Number).sort((a, b) => a - b);
  mk.forEach(i => { const l = i - laneEnd[0] >= LBL ? 0 : i - laneEnd[1] >= LBL ? 1 : (laneEnd[0] <= laneEnd[1] ? 0 : 1); lane[i] = l; laneEnd[l] = i; });
  mk.forEach(i => { const nx = mk.find(j => j > i && lane[j] === lane[i]); room[i] = (nx == null ? n : nx) - i; });
  const showLab = i => (phone ? i === 0 || i === Math.floor(n / 2) || i === n - 1 : (i % 4 === 0 && i < n - 3) || i === n - 1);
  const pct = i => (x(i) / W * 100) + '%';
  return (
    <div className={'rtu-chart' + (phone ? ' is-phone' : '')}>
      <p className="rtu-read" aria-live="polite"><b>Week of {d ? shortDate(d.w.a) : ''}</b><span>{say}</span></p>
      <div className="rtu-plot" tabIndex={0} role="group" aria-label={'Touch-Ups by Week, last ' + n + ' weeks. Arrow keys pick a week.'} onKeyDown={key}>
        {[0, 1, 2, 3].map(i => <div key={i} className="rtu-gl" style={{ bottom: (i / 3 * 100) + '%' }}><span>{tick(Math.round(top / 3 * i * 100) / 100, measure)}</span></div>)}
        {Object.keys(marks).map(Number).map(i => (
          <div key={'f' + i} className={'rtu-fixm' + (lane[i] ? ' is-lane2' : '') + (i > n * 0.7 && room[i] >= n - i ? ' is-end' : '')}
            style={{ left: pct(i) }} title={marks[i].title}><span>{marks[i].title}</span></div>
        ))}
        <m.div key={sig} className="rtu-lines" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
          <svg viewBox={'0 0 ' + W + ' ' + H} preserveAspectRatio="none" aria-hidden="true">
            <polyline className="rtu-ln-all" points={tot} fill="none" vectorEffect="non-scaling-stroke" />
            <polyline className="rtu-ln-our" points={our} fill="none" vectorEffect="non-scaling-stroke" />
          </svg>
        </m.div>
        {/* As wide as the plot, so x as a percentage moves the marker to the week (a transform, no left). */}
        <m.div className="rtu-wk" aria-hidden="true" initial={false} animate={{ x: pct(at) }} transition={SPRING}>
          {s && <i className="rtu-dot is-all" style={{ bottom: (d.tot / top * 100) + '%' }} />}
          {s && <i className="rtu-dot is-our" style={{ bottom: ((s.our + s.pend) / top * 100) + '%' }} />}
        </m.div>
        <div className="rtu-hits" style={{ gridTemplateColumns: 'repeat(' + n + ', 1fr)' }}>
          {data.map((w, i) => <span key={i} onPointerEnter={() => setPick(i)} onClick={() => setPick(i)} data-rtu-week={i} />)}
        </div>
      </div>
      <div className="rtu-xl" aria-hidden="true">{data.map((w, i) => showLab(i) ? <span key={i} style={{ left: pct(i) }}>{shortDate(w.w.a)}</span> : null)}</div>
      <div className="rtu-leg">
        <span><i className="is-all" />All touch-ups</span><span><i className="is-our" />Our miss (and no verdict yet)</span>
        <span className="rtu-gap" />
        {foot && <span className="rtu-legf">{foot.lead}{foot.bold && <b>{foot.bold}</b>}{foot.tail}</span>}
      </div>
    </div>
  );
}
