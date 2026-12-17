// The eight event colours as small squares. A colour's name (Name colors) shows in its label and tooltip.
import React from 'react';
import { accent } from '../home/ui/ScheduleView.jsx';

export function Swatches({ value, onPick, hint }) {
  const P = window.hqCalModel.PAL, names = (window.hqCal && window.hqCal.colorNames) || {};
  return (
    <div className="cp-sw">
      <small>Color {hint}</small>
      <div role="group" aria-label="Color">
        {Object.keys(P).map(k => <button key={k} type="button" aria-pressed={k === value} aria-label={P[k][0] + (names[k] ? ': ' + names[k] : '')} title={P[k][0] + (names[k] ? ': ' + names[k] : '')} style={{ '--c': accent(k) }} onClick={() => onPick(k)} />)}
      </div>
    </div>
  );
}

