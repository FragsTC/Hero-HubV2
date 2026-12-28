// The galaxy itself: every customer as one dot on a 2D canvas (src/galaxy/model.js says where each dot goes and why).
// The canvas is a picture of the data; the keyboard way in is the search box and the lists beside it, which select
// the same customers.
//
// Each dot is a small see-through picture made once per colour and size, then stamped with light added to light, so
// dots glow where their edges meet. Behind them: a bright core and star dust (scenery).
//
// Motion: the dots fly out from the core when the page opens, the galaxy turns once in 4 minutes, and the stars
// twinkle. The turn eases to a stop under the pointer (so a dot can be caught) and while zoomed in. Nothing is drawn
// while the tab is hidden or the page is closed, and people who ask for less motion get a still picture.
// About 30 draws a second at most.
//
// Zoom: the buttons, a double click, or a pinch (Ctrl or Cmd + wheel). A plain wheel still scrolls the page.
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, animate, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { GROUPS, GROUP, R_OUT, SWIRL, radiusFor, rnd, ago, money } from './model.js';

const TURN = Math.PI * 2 / 240, ROLL = -0.16, MAX_ZOOM = 8, NAMES_AT = 2.6;
const FONT = 'Inter, system-ui, sans-serif', NAVY = '#0b1520';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function mix(hex, to, t) {
  const a = parseInt(hex.slice(1), 16), b = parseInt(to.slice(1), 16), ch = s => Math.round((a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * t);
  return '#' + (1 << 24 | ch(16) << 16 | ch(8) << 8 | ch(0)).toString(16).slice(1);
}
// One stamp: r is the dot's radius in canvas pixels. See-through at the edge, bright in the middle.
function stamp(cache, color, r, glow) {
  r = Math.max(1, Math.round(r * 4) / 4);
  const key = color + r + (glow ? 'g' : '');
  let s = cache.get(key); if (s) return s;
  const half = Math.ceil(glow ? r * 3.2 : r * 1.7 + 1), c = document.createElement('canvas');
  c.width = c.height = half * 2;
  const x = c.getContext('2d'), halo = x.createRadialGradient(half, half, r * 0.6, half, half, half);
  halo.addColorStop(0, color + (glow ? '66' : '55')); halo.addColorStop(0.45, color + (glow ? '26' : '20')); halo.addColorStop(1, color + '00');
  x.fillStyle = halo; x.fillRect(0, 0, half * 2, half * 2);
  const f = x.createRadialGradient(half, half, 0, half, half, r);
  f.addColorStop(0, mix(color, '#ffffff', 0.75) + 'f2'); f.addColorStop(0.32, mix(color, '#ffffff', 0.25) + 'd0'); f.addColorStop(0.85, color + '8c'); f.addColorStop(1, color + '50');
  x.fillStyle = f; x.beginPath(); x.arc(half, half, r, 0, 7); x.fill();
  s = { c, half }; cache.set(key, s);
  return s;
}

// The look behind the dots: light along each arm, and fine dust. It is only scenery (no customer is a speck of dust),
// so it stays blue, small and faint. Painted once, flat, then turned and tilted as one picture.
const SKY = 2000;
function scenery(data) {
  const make = paint => { const c = document.createElement('canvas'); c.width = c.height = SKY; const x = c.getContext('2d'); x.translate(SKY / 2, SKY / 2); x.scale(SKY / 1000, SKY / 1000); x.globalCompositeOperation = 'lighter'; paint(x); return c; };
  const R = rnd(4427), bell = () => (R() + R() + R() - 1.5) / 1.5;
  const lane = () => { let t = R(), i = 0; while (i < data.share.length - 1 && t > data.share[i]) t -= data.share[i++]; return data.lanes[i]; };
  const tint = r => { const t = r / R_OUT, q = R(); return t < 0.22 ? (q < 0.6 ? '#ffffff' : '#ffc9ec') : t < 0.5 ? (q < 0.5 ? '#7fdcff' : q < 0.8 ? '#5aa2ff' : '#c9a6ff') : (q < 0.7 ? '#3f7dff' : '#49c9e8'); };
  const arms = make(x => {
    // Long thin streaks that follow the turn of the arms.
    for (let i = 0; i < 260; i++) {
      const l = lane(), r0 = 40 + R() * 330, len = 40 + R() * 130, off = bell() * l.half, color = tint(r0 + len / 2);
      const glow = 0.03 + R() * 0.05, wide = Math.min(1.5 + R() * R() * 26, l.half * 26);
      // Brightest and widest in the middle, gone at both ends. Butt ends drawn piece by piece, so nothing doubles up.
      x.strokeStyle = color;
      for (let s = 0; s < 40; s++) {
        const swell = Math.sin((s + 0.5) / 40 * Math.PI); x.globalAlpha = glow * swell; x.lineWidth = wide * (0.35 + 0.65 * swell); x.beginPath();
        for (let q = 0; q <= 1; q++) { const r = r0 + len * (s + q) / 40, a = l.mid + r * SWIRL + off; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        x.stroke();
      }
    }
    for (let i = 0; i < 15000; i++) {
      const l = lane(), r = 24 + Math.pow(R(), 0.62) * (R_OUT + 14), a = l.mid + r * SWIRL + bell() * l.half * 1.15;
      x.fillStyle = tint(r); x.globalAlpha = 0.2 + R() * 0.55; const s = 0.4 + R() * R() * 0.9; x.fillRect(Math.cos(a) * r, Math.sin(a) * r, s, s);
    }
  });
  // A thinner veil that turns a little faster, so the galaxy has depth when it moves.
  const veil = make(x => {
    for (let i = 0; i < 6500; i++) { const r = 20 + Math.pow(R(), 0.8) * 465, a = R() * 6.2832, s = 0.4 + R() * 0.6; x.fillStyle = tint(r); x.globalAlpha = 0.14 + R() * 0.4; x.fillRect(Math.cos(a) * r, Math.sin(a) * r, s, s); }
  });
  const far = Array.from({ length: 150 }, () => [R(), R(), 0.4 + R() * 0.7, 0.15 + R() * 0.45, R() * 6.28]);
  return { arms, veil, far };
}

export function Stage({ data, gone, pass, pick, onPick, open, townOn }) {
  const cv = useRef(null), st = useRef({ rot: 0.5, speed: 1, t: 0, intro: 0, hover: null, over: false, dirty: true, z: 1, px: 0, py: 0, to: { z: 1, px: 0, py: 0 }, drag: null });
  const [tip, setTip] = useState(null), [zoomed, setZoomed] = useState(1);
  const still = useReducedMotion();
  const live = useRef({}); live.current = { data, gone, pass, pick, townOn, still, open };
  useEffect(() => { st.current.dirty = true; }, [data, gone, pass, pick, townOn]);

  // Opening: the customers fly out from the core.
  useEffect(() => {
    const S = st.current; if (!open) return undefined;
    if (still) { S.intro = 1; S.dirty = true; return undefined; }
    S.intro = 0;
    const run = animate(0, 1, { duration: 2.4, ease: [0.33, 1, 0.68, 1], onUpdate: v => { S.intro = v; S.dirty = true; } });
    return () => run.stop();
  }, [open, still]);

  // Where to go next: zoom z with the stage point under (x, y) staying put. px, py = the pan, in CSS pixels.
  function aim(z, x, y) {
    const S = st.current, c = cv.current, w = c.clientWidth, h = c.clientHeight, t = S.to; z = clamp(z, 1, MAX_ZOOM);
    if (x == null) { x = w / 2; y = h / 2; }
    const f = z / t.z;
    pan(z, x - w / 2 - (x - w / 2 - t.px) * f, y - h / 2 - (y - h / 2 - t.py) * f);
  }
  function pan(z, px, py, now) {
    const S = st.current, c = cv.current, mx = c.clientWidth / 2 * (z - 1), my = c.clientHeight / 2 * (z - 1);
    S.to = { z, px: clamp(px, -mx, mx), py: clamp(py, -my, my) };
    if (now || live.current.still) Object.assign(S, S.to);
    S.dirty = true; S.hover = null; setTip(null); setZoomed(z);
  }

  useEffect(() => {
    const canvas = cv.current; if (!canvas || !open) return undefined;
    let raf = 0, last = 0, stampsAt = 0, sky = null, skyFor = null, slow = 0, light = false; const stamps = new Map();
    function draw() {
      const L = live.current, S = st.current, w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      const began = performance.now(), dpr = Math.min(light ? 1 : 2, window.devicePixelRatio || 1), z = S.z;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      // The disc is tilted back and rolled a little. It is as wide as the stage allows, and leans just enough to fill the height.
      const co = Math.cos(ROLL), si = Math.sin(ROLL), hx = (w - 96) / 2 / R_OUT, hy = (h - 76) / 2 / R_OUT;
      const kx0 = Math.min(hx / Math.hypot(co, 0.6 * si), hy / Math.hypot(si, 0.42 * co)), lean = clamp(Math.sqrt(Math.max(0, hy * hy / kx0 / kx0 - si * si)) / co, 0.42, 0.72);
      const kd = kx0 * Math.sqrt(lean) * Math.pow(z, 0.62), kx = kx0 * z, ky = kx * lean, cx = w / 2 + S.px, cy = h / 2 + S.py;
      const at = (r, a) => { const x = Math.cos(a) * r * kx, y = Math.sin(a) * r * ky; return [cx + x * co - y * si, cy + x * si + y * co]; };
      if (stamps.size > 900 || stampsAt !== dpr) { stamps.clear(); stampsAt = dpr; }
      if (skyFor !== L.data) { sky = scenery(L.data); skyFor = L.data; }
      const c = canvas.getContext('2d'), e = S.intro;
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      c.fillStyle = '#cfe0ff';
      sky.far.forEach(f => { c.globalAlpha = f[3] * (0.75 + 0.25 * Math.sin(S.t * 0.9 + f[4])); c.beginPath(); c.arc(f[0] * w, f[1] * h, f[2], 0, 7); c.fill(); });
      // Scenery and core, in the plane of the disc. Zoomed in, the dust thins out and leaves the stage to the customers.
      c.globalCompositeOperation = 'lighter';
      const flat = turn => { c.setTransform(dpr, 0, 0, dpr, cx * dpr, cy * dpr); c.rotate(ROLL); c.scale(kx, ky); c.rotate(turn); };
      const dust = e * clamp(1.25 - z * 0.25, 0.25, 1);
      flat(S.rot - (1 - e) * 1.6); c.globalAlpha = dust; c.drawImage(sky.arms, -500, -500, 1000, 1000);
      if (!light) { flat(S.rot * 1.6); c.globalAlpha = dust * 0.8; c.drawImage(sky.veil, -500, -500, 1000, 1000); }
      flat(0); c.globalAlpha = (0.94 + 0.06 * Math.sin(S.t * 0.7)) / Math.pow(z, 0.9);
      [[250, [[0, 'rgba(120,170,255,.5)'], [0.35, 'rgba(110,120,255,.2)'], [1, 'rgba(60,110,255,0)']]], [70, [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,240,252,.8)'], [0.6, 'rgba(214,170,255,.3)'], [1, 'rgba(120,150,255,0)']]]].forEach(g => {
        const f = c.createRadialGradient(0, 0, 0, 0, 0, g[0]); g[1].forEach(q => f.addColorStop(q[0], q[1])); c.fillStyle = f; c.beginPath(); c.arc(0, 0, g[0], 0, 7); c.fill();
      });
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const rings = [[12, '12 months since the last job'], [24, '24 months']];
      c.strokeStyle = 'rgba(190,208,240,.3)'; c.lineWidth = 1; c.setLineDash([3, 6]);
      rings.forEach(g => { const rr = radiusFor(g[0]); c.beginPath(); c.ellipse(cx, cy, rr * kx, rr * ky, ROLL, 0, 7); c.stroke(); });
      c.setLineDash([]);

      const list = L.data.list, hidden = [], by = {}, seen = [];
      GROUPS.forEach(g => { by[g.key] = []; });
      for (let i = 0; i < list.length; i++) {
        if (L.gone.has(i)) continue;   // archived: not on the stage at all
        const d = list[i], p = at(d.r * e, d.ang + S.rot - (1 - e) * 2.4);
        d.x = p[0]; d.y = p[1]; d.pr = d.size * kd;
        if (d.x < -40 || d.y < -40 || d.x > w + 40 || d.y > h + 40) continue;
        (L.pass(d) ? by[d.group] : hidden).push(d);
      }
      c.globalAlpha = 0.09; c.fillStyle = '#8aa0bd'; c.beginPath();
      hidden.forEach(d => { const r = Math.max(0.8, d.pr * 0.8); c.moveTo(d.x + r, d.y); c.arc(d.x, d.y, r, 0, 7); }); c.fill();
      c.globalAlpha = 1;
      // Stamped in canvas pixels, light added to light. Lapsed first, Hero Club last, so the customers we most want to see are never buried.
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'lighter';
      ['lapsed', 'active', 'due', 'bronze', 'silver', 'gold'].forEach(key => {
        const club = GROUP[key].club;
        by[key].forEach(d => { const s = stamp(stamps, d.color, d.pr * (club ? 1.15 : 1) * dpr, club || d.big); c.globalAlpha = 0.86 + 0.14 * Math.sin(S.t * (0.8 + d.i % 7 * 0.22) + d.i); c.drawImage(s.c, d.x * dpr - s.half, d.y * dpr - s.half); seen.push(d); });
      });
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      [[L.pick, 6, 2], [S.hover, 4, 1.5]].forEach(x => {
        const d = x[0] == null ? null : list[x[0]]; if (!d || !L.pass(d)) return;
        c.strokeStyle = '#ffffff'; c.lineWidth = x[2]; c.beginPath(); c.arc(d.x, d.y, d.pr + x[1], 0, 7); c.stroke();
      });

      // Words go last, each on its own dark plate, so a dot never runs through them. A word that would land on another is left out.
      const used = [[0, h - 64, 220, h]];   // the zoom buttons (bottom left: the floating Quick button lives bottom right)
      function words(text, x, y, font, color, must) {
        c.font = font; const tw = c.measureText(text).width / 2 + 7, box = [x - tw, y - 11, x + tw, y + 11];
        if (!must && used.some(u => box[0] < u[2] && box[2] > u[0] && box[1] < u[3] && box[3] > u[1])) return;
        used.push(box);
        c.fillStyle = 'rgba(11,21,32,.8)'; c.beginPath(); if (c.roundRect) c.roundRect(box[0], box[1], tw * 2, 22, 7); else c.rect(box[0], box[1], tw * 2, 22); c.fill();
        c.fillStyle = color; c.fillText(text, x, y + 0.5);
      }
      c.textAlign = 'center'; c.textBaseline = 'middle';
      L.data.arms.forEach((name, i) => {
        const p = at(R_OUT + 18, L.data.lanes[i].mid + R_OUT * SWIRL + S.rot), x = p[0], y = p[1];
        if (z > 1.05 && (x < 0 || y < 0 || x > w || y > h)) return;
        words(name, clamp(x, 52, w - 52), clamp(y, 16, h - 16), '700 14px ' + FONT, L.townOn(name) ? '#eaeff4' : 'rgba(234,239,244,.35)', true);
      });
      rings.forEach(g => { const p = at(radiusFor(g[0]), Math.PI / 2); if (p[1] > 0 && p[1] < h) words(g[1], p[0], p[1], '600 13px ' + FONT, '#b4c3da', true); });
      // Close in, the biggest spenders on screen get their names.
      if (z >= NAMES_AT) seen.filter(d => d.x > 60 && d.x < w - 60 && d.y > 14 && d.y < h - 34).sort((a, b) => b.spend - a.spend).slice(0, Math.round(10 * z))
        .forEach(d => words(d.name + '  ' + money(d.spend), d.x, d.y + d.pr + 15, '500 12px ' + FONT, '#dbe4f0'));
      S.dirty = false; canvas.dataset.cgxTurn = S.rot.toFixed(4);
      // A computer that cannot keep up (no graphics chip) gets a plainer picture: normal sharpness and no veil.
      slow = performance.now() - began > 24 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 12 && !light) { light = true; S.dirty = true; }
    }
    function tick(now) {
      raf = requestAnimationFrame(tick);
      const S = st.current, L = live.current, going = Math.abs(S.to.z - S.z) > 0.002 || Math.abs(S.to.px - S.px) > 0.3 || Math.abs(S.to.py - S.py) > 0.3;
      if (document.hidden || (!going && now - last < 31)) return;
      const dt = Math.min(0.1, (now - (last || now)) / 1000);
      if (going) { const e = 1 - Math.exp(-dt * 12); S.z += (S.to.z - S.z) * e; S.px += (S.to.px - S.px) * e; S.py += (S.to.py - S.py) * e; S.dirty = true; }
      else if (S.z !== S.to.z) { Object.assign(S, S.to); S.dirty = true; }
      if (!L.still) {
        S.speed += ((S.over || S.to.z > 1 ? 0 : 1) - S.speed) * (1 - Math.exp(-dt * 6)); if (S.speed < 0.01) S.speed = 0;
        S.rot += dt * TURN * S.speed; S.t += dt; S.dirty = true;
      }
      last = now;
      if (S.dirty) draw();
    }
    // React's wheel listener is passive, and a pinch has to be kept from zooming the whole browser.
    function wheel(e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault(); const b = canvas.getBoundingClientRect();
      aim(st.current.to.z * Math.exp(-clamp(e.deltaY, -60, 60) * 0.012), e.clientX - b.left, e.clientY - b.top);
    }
    canvas.addEventListener('wheel', wheel, { passive: false });
    st.current.dirty = true;
    raf = requestAnimationFrame(tick);
    const ro = window.ResizeObserver ? new ResizeObserver(() => { st.current.dirty = true; }) : null;
    if (ro) ro.observe(canvas);
    return () => { cancelAnimationFrame(raf); canvas.removeEventListener('wheel', wheel); if (ro) ro.disconnect(); };
  }, [open]);

  // Zoomed in, a customer picked from a list may be off the stage: bring them to the middle.
  useEffect(() => {
    const S = st.current, c = cv.current, d = pick == null || gone.has(pick) ? null : data.list[pick]; if (!d || !c || S.to.z <= 1) return;
    if (d.x < 40 || d.y < 40 || d.x > c.clientWidth - 40 || d.y > c.clientHeight - 40) pan(S.to.z, S.px + c.clientWidth / 2 - d.x, S.py + c.clientHeight / 2 - d.y);
  }, [pick, data]);

  function at(e) {
    const canvas = cv.current, b = canvas.getBoundingClientRect(); if (!b.width) return null;
    const x = e.clientX - b.left, y = e.clientY - b.top, list = data.list;
    // The nearest edge wins, so a small dot beside a big one can still be caught.
    let best = null, bd = 10;
    for (let i = 0; i < list.length; i++) { const d = list[i]; if (!pass(d)) continue; const q = Math.hypot(d.x - x, d.y - y) - (d.pr || 0); if (q < bd) { bd = q; best = d; } }
    return best;
  }
  function down(e) { const S = st.current; if (e.button === 0 && S.to.z > 1) S.drag = { x: e.clientX, y: e.clientY, px: S.to.px, py: S.to.py, moved: false }; }
  function move(e) {
    const S = st.current, g = S.drag;
    S.over = true;
    if (g && e.buttons & 1) {
      if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
      g.moved = true; pan(S.to.z, g.px + e.clientX - g.x, g.py + e.clientY - g.y, true); return;
    }
    const d = at(e), id = d ? d.i : null;
    if (id === S.hover) return;
    S.hover = id; S.dirty = true;
    setTip(d ? { id, x: d.x, y: d.y, flip: d.x > cv.current.clientWidth - 280, name: d.name, line: GROUP[d.group].label + ' · ' + (d.city || 'No town') + ' · ' + ago(d.months) + ' · ' + money(d.spend) } : null);
  }
  function leave() { const S = st.current; S.over = false; S.hover = null; S.drag = null; S.dirty = true; setTip(null); }
  function click(e) { const S = st.current, dragged = S.drag && S.drag.moved; S.drag = null; if (dragged) return; const d = at(e); if (d) onPick(d.i); }
  function twice(e) { const b = cv.current.getBoundingClientRect(); aim(st.current.to.z * 2, e.clientX - b.left, e.clientY - b.top); }

  return (
    <div className="cgx-stage">
      <canvas ref={cv} className="cgx-canvas" role="img" data-cgx-dots={data.list.length - gone.size} data-cgx-zoom={zoomed.toFixed(2)} style={{ cursor: tip ? 'pointer' : zoomed > 1 ? 'grab' : 'default' }}
        aria-label={'Galaxy of ' + (data.list.length - gone.size).toLocaleString('en-US') + ' customers. Recent customers are near the middle and lapsed customers are on the rim, one arm per town. Use the search and the lists beside it to open a customer.'}
        onMouseDown={down} onMouseMove={move} onMouseLeave={leave} onClick={click} onDoubleClick={twice} />
      <div className="cgx-zoom" role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom out" data-cgx-zoom-out disabled={zoomed <= 1} onClick={() => aim(st.current.to.z / 1.6)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg></button>
        <button type="button" aria-label="Zoom in" data-cgx-zoom-in disabled={zoomed >= MAX_ZOOM} onClick={() => aim(st.current.to.z * 1.6)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg></button>
        {zoomed > 1 ? <button type="button" className="cgx-zoom-all" data-cgx-zoom-reset onClick={() => pan(1, 0, 0)}>Show all</button> : null}
      </div>
      <AnimatePresence>
        {tip ? (
          <m.div key={tip.id} className={'cgx-tip' + (tip.flip ? ' is-left' : '')} style={{ left: tip.x, top: tip.y }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}>
            <b>{tip.name}</b><span>{tip.line}</span>
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
