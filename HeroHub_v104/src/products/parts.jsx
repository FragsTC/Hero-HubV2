// Small parts the Products page and its sheets share.
import React, { useState } from 'react';
import { Icon } from '../home/ui/index.jsx';
import { F } from './data.js';

// A product's photo (a signed link from js/products.js), or the tag icon when it has none or it fails to load.
export function Thumb({ p, cls }) {
  const f = F(), u = f && p ? f.thumbUrl(p) : '';
  const [bad, setBad] = useState(false);
  return <span className={'pr-thumb' + (cls ? ' ' + cls : '')} aria-hidden="true">{u && !bad ? <img src={u} alt="" loading="lazy" onError={() => setBad(true)} /> : null}<Icon name="tag" size={20} /></span>;
}
