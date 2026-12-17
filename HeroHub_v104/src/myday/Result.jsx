// After Start / End my day: what was saved, line by line, and where to go next. A save with no signal says it will
// send by itself (js/outbox.js). The icon pops once; nothing loops.
import React from 'react';
import * as m from 'motion/react-m';
import { Icon, SPRING } from '../home/ui/index.jsx';

const Parts = ({ parts }) => parts.map((x, i) => (typeof x === 'string' ? <React.Fragment key={i}>{x}</React.Fragment> : <strong key={i}>{x.b}</strong>));

export function Result({ r, onRestart }) {
  const kind = r.ok ? 'ok' : 'warn';
  return (
    <div className={'fx-card md-res is-' + kind + ' fo-result'} data-myr-result={kind}>
      <m.span className="md-res-ic fo-result-ic" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING}>
        <Icon name={r.ok ? 'check-circle' : 'alert-triangle'} size={34} />
      </m.span>
      <h3>{r.title}</h3>
      <ul className="fo-result-list">
        {r.lines.map((l, i) => (
          <m.li key={i} className={l[0] ? 'is-ok' : 'is-bad'} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={Object.assign({}, SPRING, { delay: 0.06 * i + 0.1 })}>
            <Icon name={l[0] ? 'tick' : 'x'} size={18} /><span><Parts parts={l[1]} /></span>
          </m.li>
        ))}
      </ul>
      {r.offline && <p className="fo-offline-note"><Icon name="w-cloud" size={18} /><span>Saved on this phone. It will send when you have signal.</span></p>}
      <div className="md-res-btns">
        <button type="button" className="fx-btn" onClick={() => { if (window.goHome) window.goHome(); }}>Dashboard</button>
        <button type="button" className="fx-btn primary" onClick={onRestart}>{r.mode === 'start' ? 'Start again' : 'Done'}</button>
      </div>
    </div>
  );
}
