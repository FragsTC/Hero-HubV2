// Stat kit: the shared parts for numbers at a glance. Stat cards, progress rings and two flow charts.
// The ideas come from BoardUI's stat cards and funnel card and from Evil Charts' radial and flow charts; nothing is
// copied from either (both are Tailwind + shadcn, and the funnel is a paid BoardUI part). Everything here is drawn in
// the house kit: plain CSS (stat-kit.css), inline SVG and motion/react.
// House rules these parts keep:
//  - no bar graphs, no icon tiles, no pills: a stat is a label, one figure and one line of context;
//  - over target is good news: a ring at or past 100% closes and turns green;
//  - only transform, opacity and SVG stroke move, once, when the numbers arrive. Nothing loops.
// Colours come from --sk-* custom properties so a page can map them to its own palette (Home uses the app tokens;
// the Upsells deck maps them to its own in upsells.css).
import React from 'react';
import { useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { Ticker } from '../home/ui/index.jsx';
import { DUR, EASE, KIT } from './motion-kit.jsx';
import './stat-kit.css';

// Timings come from the motion kit (src/lib/motion-kit.jsx), the one place the app's motion is set.
const ARC = KIT.settle, GROW = KIT.settle;

// A progress ring. `value` of `max`; the middle holds whatever is passed (by default the percent).
export function ProgressRing({ value, max, size = 64, stroke = 7, label, children, tone }) {
  const pct = max > 0 ? value / max : 0, over = max > 0 && pct >= 1;
  const r = (size - stroke) / 2, c = size / 2;
  const say = label || (max > 0 ? Math.round(pct * 100) + ' percent' : 'No target set');
  return (
    <span className={'sk-ring' + (over ? ' is-over' : '') + (tone ? ' is-' + tone : '')} style={{ width: size, height: size }} role="img" aria-label={say} data-sk-ring={over ? 'over' : 'under'}>
      <svg width={size} height={size} viewBox={'0 0 ' + size + ' ' + size} aria-hidden="true">
        <circle cx={c} cy={c} r={r} fill="none" strokeWidth={stroke} className="sk-ring-track" />
        {max > 0 && (
          <m.circle cx={c} cy={c} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" className="sk-ring-fill" transform={'rotate(-90 ' + c + ' ' + c + ')'}
            initial={{ pathLength: 0 }} animate={{ pathLength: Math.max(0.001, Math.min(1, pct)) }} transition={ARC} />
        )}
      </svg>
      <span className="sk-ring-mid">{children !== undefined ? children : max > 0 ? Math.round(pct * 100) + '%' : '\u2013'}</span>
    </span>
  );
}

// "Up 12% vs last month" as plain coloured text. `good` says which direction is good news (up by default).
export function Delta({ pct, what, good = 'up' }) {
  if (pct == null || !isFinite(pct)) return null;
  const n = Math.round(pct), flat = n === 0, up = n > 0;
  const tone = flat ? '' : (up ? good === 'up' : good === 'down') ? ' is-good' : ' is-off';
  return (
    <span className={'sk-delta' + tone} data-sk-delta={flat ? 'flat' : up ? 'up' : 'down'}>
      {!flat && <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d={up ? 'M5 1l4.2 7.5H.8z' : 'M5 9L.8 1.5h8.4z'} fill="currentColor" /></svg>}
      <b>{flat ? 'Same' : Math.abs(n) + '%'}</b>{what ? ' ' + (flat ? 'as ' : 'vs ') + what : ''}
    </span>
  );
}

// One stat: a label, one figure, one line of context, and a ring when the figure has a target.
//   value   a number (counts up) or a ready string ("5 of 12")
//   ring    { value, max, label }   delta { pct, what, good }   note  the one line under the figure
export function StatCard({ id, label, value, format, ring, delta, note, tone, onClick }) {
  const over = ring && ring.max > 0 && ring.value >= ring.max;
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} className={'sk-stat' + (over ? ' is-over' : '') + (tone ? ' is-' + tone : '')} onClick={onClick} data-sk-stat={id}>
      {ring && <ProgressRing value={ring.value} max={ring.max} label={ring.label} size={ring.size} stroke={ring.stroke} />}
      <span className="sk-stat-t">
        <span className="sk-stat-l">{label}</span>
        {typeof value === 'number' ? <Ticker value={value} format={format} className="sk-stat-n" /> : <span className="sk-stat-n">{value}</span>}
        {(delta || note) && <span className="sk-stat-c">{delta && <Delta {...delta} />}{note}</span>}
      </span>
    </Tag>
  );
}

// The row the stats sit in: 1, 2 or all across by the width it is given, with hairlines between (no boxes).
export function StatRow({ label, children }) {
  const n = React.Children.toArray(children).filter(Boolean).length;
  return (
    <div className="sk-row" role="group" aria-label={label} data-sk-row>
      <div className="sk-row-in" style={{ '--sk-n': n }}>{children}</div>
    </div>
  );
}

// A funnel drawn as a flow: one block per stage, sized by its count, with a tapered band running into the next and
// the share that made it through written between them. A stage marked `ghost` is one the app can't count yet: it is
// drawn as a dashed outline and takes no part in the maths.
//   stages  [{ id, label, value, note, ghost }]
export function FlowChart({ stages, label, format }) {
  const reduce = useReducedMotion();
  const fmt = format || (n => Math.round(n).toLocaleString('en-US'));
  const real = stages.filter(s => !s.ghost), top = Math.max.apply(null, real.map(s => s.value).concat([1]));
  const W = 100, B = 58, H = 100, mid = H / 2;   // each stage is 100 wide: a 58 block, then a 42 taper
  const hOf = s => (s.ghost ? 34 : Math.max(10, (s.value / top) * 88));
  const n = stages.length, total = n * W - (W - B);
  const say = stages.map(s => s.label + ': ' + (s.ghost ? s.note || 'not tracked' : fmt(s.value))).join(', ');
  return (
    <div className="sk-flow" role="img" aria-label={(label ? label + '. ' : '') + say} data-sk-flow>
      <div className="sk-flow-heads" style={{ gridTemplateColumns: stages.map((s, i) => (i === n - 1 ? B : W) + 'fr').join(' ') }} aria-hidden="true">
        {stages.map(s => (
          <div key={s.id} className={'sk-flow-head' + (s.ghost ? ' is-ghost' : '')} data-sk-stage={s.id}>
            <span className="sk-flow-l">{s.label}</span>
            <span className="sk-flow-n">{s.ghost ? '?' : fmt(s.value)}</span>
            {s.note && <span className="sk-flow-c">{s.note}</span>}
          </div>
        ))}
      </div>
      <div className="sk-flow-art" aria-hidden="true">
        <svg viewBox={'0 0 ' + total + ' ' + H} preserveAspectRatio="none">
          {stages.map((s, i) => {
            const x = i * W, h = hOf(s), nx = stages[i + 1], nh = nx ? hOf(nx) : 0, x1 = x + B, x2 = x + W, cx = (x1 + x2) / 2;
            return (
              <g key={s.id}>
                {nx && (
                  <m.path className={'sk-flow-taper' + (nx.ghost ? ' is-ghost' : '')}
                    d={'M' + x1 + ' ' + (mid - h / 2) + ' C' + cx + ' ' + (mid - h / 2) + ' ' + cx + ' ' + (mid - nh / 2) + ' ' + x2 + ' ' + (mid - nh / 2) +
                      ' L' + x2 + ' ' + (mid + nh / 2) + ' C' + cx + ' ' + (mid + nh / 2) + ' ' + cx + ' ' + (mid + h / 2) + ' ' + x1 + ' ' + (mid + h / 2) + ' Z'}
                    initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: DUR.medium, delay: 0.12 + i * 0.1, ease: EASE }} />
                )}
                <m.rect className={'sk-flow-block is-' + Math.min(i, 3) + (s.ghost ? ' is-ghost' : '')} x={x} y={mid - h / 2} width={B} height={h} rx="2.5"
                  vectorEffect="non-scaling-stroke" initial={reduce ? false : { opacity: 0, scaleY: 0.4 }} animate={{ opacity: 1, scaleY: 1 }} transition={Object.assign({ delay: i * 0.1 }, GROW)} />
              </g>
            );
          })}
        </svg>
        {stages.slice(1).map((s, i) => {
          const prev = stages[i];
          if (s.ghost || prev.ghost || !(prev.value > 0)) return null;
          return <span key={s.id} className="sk-flow-pct" style={{ left: ((i * W + B + (W - B) / 2) / total) * 100 + '%' }} data-sk-pct={s.id}>{Math.round((s.value / prev.value) * 100)}%</span>;
        })}
      </div>
    </div>
  );
}

// One total splitting into where it went (a small Sankey): the source band on the left, one band per outcome on the
// right, joined by ribbons as thick as their share.
//   source  { label, value, note }     parts  [{ id, label, value, note, tone: 'ok' | 'wait' | 'off' }]
export function SplitFlow({ source, parts, label, format }) {
  const reduce = useReducedMotion();
  const fmt = format || (n => Math.round(n).toLocaleString('en-US'));
  const live = parts.filter(p => p.value > 0);
  const sum = live.reduce((a, p) => a + p.value, 0);
  const H = 120, W = 300, GAP = 10, BW = 14, MIN = 9;
  // Left: the parts stacked with no gaps (one band). Right: the same heights spread out with gaps between.
  const room = H - GAP * Math.max(0, live.length - 1);
  let hs = live.map(p => Math.max(MIN, (p.value / (sum || 1)) * room));
  const scale = room / (hs.reduce((a, b) => a + b, 0) || 1); hs = hs.map(h => h * scale);
  const leftH = hs.reduce((a, b) => a + b, 0), leftTop = (H - leftH) / 2;
  let ly = leftTop, ry = 0;
  const bands = live.map((p, i) => { const b = { p, h: hs[i], ly, ry }; ly += hs[i]; ry += hs[i] + GAP; return b; });
  const say = source.label + ' ' + fmt(source.value) + ': ' + parts.map(p => p.label + ' ' + fmt(p.value)).join(', ');
  return (
    <div className="sk-split" role="img" aria-label={(label ? label + '. ' : '') + say} data-sk-split>
      <div className="sk-split-src" aria-hidden="true">
        <span className="sk-flow-l">{source.label}</span>
        <span className="sk-flow-n">{fmt(source.value)}</span>
        {source.note && <span className="sk-flow-c">{source.note}</span>}
      </div>
      <div className="sk-split-art" aria-hidden="true">
        <svg viewBox={'0 0 ' + W + ' ' + H} preserveAspectRatio="none">
          {bands.map((b, i) => {
            const x1 = BW, x2 = W - BW, cx = W / 2;
            return (
              <g key={b.p.id} className={'sk-split-g is-' + (b.p.tone || 'ok')}>
                <m.path className="sk-split-rib" d={'M' + x1 + ' ' + b.ly + ' C' + cx + ' ' + b.ly + ' ' + cx + ' ' + b.ry + ' ' + x2 + ' ' + b.ry + ' L' + x2 + ' ' + (b.ry + b.h) +
                  ' C' + cx + ' ' + (b.ry + b.h) + ' ' + cx + ' ' + (b.ly + b.h) + ' ' + x1 + ' ' + (b.ly + b.h) + ' Z'}
                  initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: DUR.slow, delay: 0.1 + i * 0.08, ease: EASE }} />
                <rect className="sk-split-end" x={W - BW} y={b.ry} width={BW} height={b.h} rx="2" />
                <rect className="sk-split-start" x="0" y={b.ly} width={BW} height={b.h} />
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="sk-split-parts" aria-hidden="true">
        {parts.map(p => (
          <li key={p.id} className={'is-' + (p.tone || 'ok') + (p.value > 0 ? '' : ' is-none')} data-sk-part={p.id}>
            <i />
            <span className="sk-flow-l">{p.label}</span>
            <span className="sk-split-n">{fmt(p.value)}</span>
            <span className="sk-flow-c">{p.note || (sum > 0 ? Math.round((p.value / sum) * 100) + '%' : '')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
