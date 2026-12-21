// The galaxy itself: every customer as one dot on a 2D canvas (src/galaxy/model.js says where each dot goes and why).
// The canvas is a picture of the data; the keyboard way in is the search box and the lists beside it, which select
// the same customers.
//
// Cost: dots are drawn in one path per colour, about 30 times a second while the galaxy turns, and only when
// something changed otherwise. It turns one full circle in 8 minutes, stops while the pointer is over it (so a dot
// can be caught), while the tab is hidden, while the page is closed, and for people who ask for less motion.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { GROUPS, GROUP, radiusFor, ago } from './model.js';

const W = 940, H = 660, TILT = 0.7, TURN = Math.PI * 2 / 480;
const FONT = 'Inter, system-ui, sans-serif';

export function Stage({ data, pass, pick, onPick, open, townOn }) {
  const cv = useRef(null), st = useRef({ rot: 0.5, hover: null, over: false, dirty: true });
  const [tip, setTip] = useState(null);
  const still = useReducedMotion();
  const live = useRef({}); live.current = { data, pass, pick, townOn, still, open };
  useEffect(() => { st.current.dirty = true; }, [data, pass, pick, townOn]);

  useEffect(() => {
    const canvas = cv.current; if (!canvas || !open) return undefined;
    let raf = 0, last = 0;
    function draw() {
      const L = live.current, S = st.current, w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      const c = canvas.getContext('2d'), k = Math.min(w / W, h / H), cx = w / 2, cy = h / 2 - 8 * k;
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      const glow = c.createRadialGradient(cx, cy, 0, cx, cy, 130 * k);
      glow.addColorStop(0, 'rgba(90,184,240,.26)'); glow.addColorStop(1, 'rgba(90,184,240,0)');
      c.fillStyle = glow; c.beginPath(); c.arc(cx, cy, 130 * k, 0, 7); c.fill();
      // The two rings that give the distance a scale.
      c.font = '600 13px ' + FONT; c.textAlign = 'center';
      [[12, '12 months since the last job'], [24, '24 months']].forEach(ring => {
        const rr = radiusFor(ring[0]) * k;
        c.strokeStyle = 'rgba(163,179,204,.24)'; c.lineWidth = 1; c.setLineDash([3, 6]);
        c.beginPath(); c.ellipse(cx, cy, rr, rr * TILT, 0, 0, 7); c.stroke(); c.setLineDash([]);
        c.fillStyle = '#9aabc6'; c.fillText(ring[1], cx, cy + rr * TILT + 17);
      });
      const list = L.data.list, hidden = [], by = {};
      GROUPS.forEach(g => { by[g.key] = []; });
      for (let i = 0; i < list.length; i++) {
        const d = list[i], a = d.ang + S.rot;
        d.x = cx + Math.cos(a) * d.r * k; d.y = cy + Math.sin(a) * d.r * k * TILT;
        (L.pass(d) ? by[d.group] : hidden).push(d);
      }
      const path = (ds, grow) => { c.beginPath(); for (let i = 0; i < ds.length; i++) { const d = ds[i], r = Math.max(0.9, d.size * k * grow); c.moveTo(d.x + r, d.y); c.arc(d.x, d.y, r, 0, 7); } c.fill(); };
      c.globalAlpha = 0.07; c.fillStyle = '#8aa0bd'; path(hidden, 1);
      // Lapsed first, Hero Club last, so the customers we most want to see are never buried.
      ['lapsed', 'active', 'due', 'bronze', 'silver', 'gold'].forEach(key => {
        const ds = by[key]; if (!ds.length) return;
        c.fillStyle = GROUP[key].color;
        if (GROUP[key].club) { c.globalAlpha = 0.16; path(ds, 2.6); }
        c.globalAlpha = GROUP[key].club ? 1 : key === 'active' ? 0.8 : 0.9; path(ds, GROUP[key].club ? 1.15 : 1);
      });
      c.globalAlpha = 1;
      [[L.pick, 7, 2], [S.hover, 5, 1.5]].forEach(x => {
        const d = x[0] == null ? null : list[x[0]]; if (!d || !L.pass(d)) return;
        c.strokeStyle = '#ffffff'; c.lineWidth = x[2]; c.beginPath(); c.arc(d.x, d.y, d.size * k + x[1], 0, 7); c.stroke();
      });
      c.font = '700 14px ' + FONT;
      L.data.arms.forEach((name, i) => {
        const r = 300, a = i * L.data.step + r * 0.0048 + S.rot;
        const x = cx + Math.cos(a) * (r + 70) * k, y = cy + Math.sin(a) * (r + 70) * k * TILT;
        c.fillStyle = L.townOn(name) ? '#eaeff4' : 'rgba(234,239,244,.3)';
        c.fillText(name, Math.max(56, Math.min(w - 56, x)), Math.max(22, Math.min(h - 84, y)));
      });
      S.dirty = false;
    }
    function tick(now) {
      raf = requestAnimationFrame(tick);
      if (document.hidden || now - last < 31) return;
      const S = st.current, L = live.current, turning = !L.still && !S.over;
      if (turning) { S.rot += Math.min(0.1, (now - (last || now)) / 1000) * TURN; S.dirty = true; }
      last = now;
      if (S.dirty) draw();
    }
    st.current.dirty = true;
    raf = requestAnimationFrame(tick);
    const ro = window.ResizeObserver ? new ResizeObserver(() => { st.current.dirty = true; }) : null;
    if (ro) ro.observe(canvas);
    return () => { cancelAnimationFrame(raf); if (ro) ro.disconnect(); };
  }, [open]);

  function at(e) {
    const canvas = cv.current, b = canvas.getBoundingClientRect(); if (!b.width) return null;
    const x = e.clientX - b.left, y = e.clientY - b.top, list = data.list;
    let best = null, bd = 144;
    for (let i = 0; i < list.length; i++) { const d = list[i]; if (!pass(d)) continue; const q = (d.x - x) * (d.x - x) + (d.y - y) * (d.y - y); if (q < bd) { bd = q; best = d; } }
    return best;
  }
  function move(e) {
    const S = st.current, d = at(e), id = d ? d.i : null;
    S.over = true;
    if (id === S.hover) return;
    S.hover = id; S.dirty = true;
    setTip(d ? { id, x: d.x, y: d.y, name: d.name, line: GROUP[d.group].label + ' · ' + (d.city || 'No town') + ' · ' + ago(d.months) } : null);
  }
  function leave() { const S = st.current; S.over = false; S.hover = null; S.dirty = true; setTip(null); }

  return (
    <div className="cgx-stage">
      <canvas ref={cv} className="cgx-canvas" role="img" data-cgx-dots={data.list.length} style={{ cursor: tip ? 'pointer' : 'default' }}
        aria-label={'Galaxy of ' + data.list.length.toLocaleString('en-US') + ' customers. Recent customers are near the middle and lapsed customers are on the rim, one arm per town. Use the search and the lists beside it to open a customer.'}
        onMouseMove={move} onMouseLeave={leave} onClick={e => { const d = at(e); if (d) onPick(d.i); }} />
      <AnimatePresence>
        {tip ? (
          <m.div key={tip.id} className="cgx-tip" style={{ left: tip.x, top: tip.y }} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}>
            <b>{tip.name}</b><span>{tip.line}</span>
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
