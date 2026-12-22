// Photo and receipt links on a service, drawn the way the rest of the app draws attachments (assetFileLinks in js/app.js).
import React from 'react';
import { plural } from './data.js';

export function Files({ files }) {
  if (typeof window.assetFileLinks !== 'function') return <small>{plural(files.length, 'photo')}</small>;
  return <span className="rk-files" dangerouslySetInnerHTML={{ __html: window.assetFileLinks(files) }} />;
}
