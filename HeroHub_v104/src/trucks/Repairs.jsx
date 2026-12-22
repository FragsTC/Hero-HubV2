// A repair's tone, and the small photo a repair or a failed check shows.
import React, { useEffect, useState } from 'react';
import { Icon } from '../home/ui/index.jsx';
import { fileUrl } from './data.js';

const TONE = { fixed: 'ok', assigned: 'pri', ordered: 'warn' };
export const repairTone = r => TONE[r.status] || (r.must ? 'bad' : 'warn');

export function Thumb({ file, icon }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let live = true; setUrl('');
    if (file && file.path) fileUrl(file.bucket, file.path).then(u => { if (live) setUrl(u || ''); });
    return () => { live = false; };
  }, [file && file.path]);
  return <span className="rk-thumb" aria-hidden="true">{url ? <img src={url} alt="" onError={() => setUrl('')} /> : <Icon name={icon} size={18} />}</span>;
}
