// A plain status panel for checking the shell's bridges on a real device. Open it by adding #/__shell to the
// address; nothing in the app links to it.
import React, { useEffect, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { usePresence } from './hooks.js';
import { hubdbReady, outboxWrapped } from '../lib/hubdb.js';
import { prefs } from '../lib/prefs.js';
import { goToBridgeInstalled, leaveReact } from '../lib/navigation.js';
import { isDemo } from '../lib/deep-links.js';
import { runLiveChecks } from '../lib/live-checks.js';

const box = { position: 'fixed', inset: 0, zIndex: 99999, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(8,16,32,.55)' };
const card = { width: 'min(460px,100%)', maxHeight: '90vh', overflow: 'auto', background: 'var(--m-surface,#fff)', color: 'var(--m-text,#111)', border: '1px solid var(--m-border,#d9dee7)', borderRadius: 16, padding: 20, font: '14px/1.5 var(--m-font,Inter,system-ui,sans-serif)' };
const row = { display: 'flex', justifyContent: 'space-between', gap: 16, padding: '8px 0', borderTop: '1px solid var(--m-border,#e6e9ef)' };

function Row({ label, value, ok }) {
  return (
    <div style={row} data-shell-row={label}>
      <span style={{ color: 'var(--m-text-2,#5b6472)' }}>{label}</span>
      <strong style={{ textAlign: 'right', color: ok === false ? 'var(--m-error,#b3261e)' : 'inherit' }}>{value}</strong>
    </div>
  );
}

export function ShellStatus() {
  const { user, role } = useAuth();
  const online = usePresence();
  const [keys, setKeys] = useState(null);
  const [live, setLive] = useState(null);
  const [running, setRunning] = useState(false);
  const run = () => { setRunning(true); setLive([]); runLiveChecks(setLive).finally(() => setRunning(false)); };
  useEffect(() => {
    let live = true;
    if (user) prefs.all().then(d => { if (live) setKeys(Object.keys(d || {})); }, () => { if (live) setKeys(false); });
    return () => { live = false; };
  }, [user]);
  const wrapped = outboxWrapped();
  return (
    <div style={box} role="dialog" aria-modal="true" aria-label="Hero HQ shell status" data-shell-status>
      <div style={card}>
        <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>Hero HQ shell status</h2>
        <p style={{ margin: '0 0 12px', color: 'var(--m-text-2,#5b6472)' }}>Checks that the React shell and the existing app are connected.</p>
        <Row label="Version" value={String(window.HERO_HUB_VERSION || 'Unknown')} />
        <Row label="Signed in as" value={user ? (user.name || user.username || user.uid) + ' (' + role + ')' : 'Nobody'} />
        <Row label="Database" value={hubdbReady() ? 'Connected' : 'Not ready'} ok={hubdbReady()} />
        <Row label="Offline outbox" value={wrapped ? 'In front of the database' : 'Missing'} ok={wrapped} />
        <Row label="Saved preferences" value={!user ? 'Sign in first' : keys === null ? 'Loading…' : keys === false ? 'Could not load' : keys.length ? keys.join(', ') : 'None saved yet'} ok={keys !== false} />
        <Row label="Online now" value={String(online.length)} />
        <Row label="React screens" value={goToBridgeInstalled() ? 'Some' : 'None yet'} />
        <Row label="Demo mode" value={isDemo() ? 'On' : 'Off'} />
        <h3 style={{ margin: '20px 0 4px', fontSize: 15 }}>Live checks</h3>
        <p style={{ margin: '0 0 8px', color: 'var(--m-text-2,#5b6472)' }}>Runs against the real database as you. Saves one test preference and removes it; changes nothing else.</p>
        {(live || []).map(r => <Row key={r.label} label={r.label} value={r.value} ok={r.ok} />)}
        <button type="button" className="btn-primary" data-shell-run style={{ marginTop: 12, minHeight: 44, width: '100%' }} disabled={running || !user} onClick={run}>{running ? 'Checking…' : !user ? 'Sign in to run live checks' : live ? 'Run again' : 'Run live checks'}</button>
        <button type="button" className="btn-secondary" data-shell-close style={{ marginTop: 8, minHeight: 44, width: '100%' }} onClick={leaveReact}>Close</button>
      </div>
    </div>
  );
}
