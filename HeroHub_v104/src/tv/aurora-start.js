// Starts the shop TV's animated background (src/lib/aurora.js): the same slow blue drift as the sign-in screen, calmer.
// It replaces the three drifting light blobs while it runs (css/tv.css .aur-on). The blobs stay as the fallback: no
// WebGL, tv.html?aurora=off, or low-power mode (tv.html?lite, or js/tv.js's own slow-frame check) shows them instead.
// DESIGN.md's Shop TV rules already allow the slow background drift to loop.
import { startAurora, auroraWanted } from '../lib/aurora.js';

const canvas = document.getElementById('aur'), root = document.documentElement;
if (canvas && auroraWanted()) {
  // The canvas is display:none until .aur-on is set, so the class goes on from onState before the first frame.
  startAurora(canvas, { ground: '#04070C', top: '#0A1522', speed: 0.6, strength: 0.8, scale: 1 / 3,
    onState: (on) => root.classList.toggle('aur-on', on) });
}
