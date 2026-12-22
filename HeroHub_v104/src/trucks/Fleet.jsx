// Two small things every part of the Trucks page draws: a truck's line drawing and a status with its square dot.
import React from 'react';
import { F } from './data.js';

export function Art({ name, kind, w }) {
  const html = F() ? F().truckArt(name, kind, w || 64) : '';
  return <span className="rk-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
export function Tone({ tone, children }) {
  return <span className={'rk-st is-' + (tone || 'idle')}><i />{children}</span>;
}
