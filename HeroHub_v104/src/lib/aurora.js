// The quiet animated background: slow bands of Hero HQ blue drifting over a dark ground, drawn by one small WebGL
// shader. Desktop only: the sign-in brand panel (src/login, shown from 960px wide) and the shop TV (src/tv). Plain
// JavaScript with no imports, so tv.html can load it without the React bundle.
//
// It is built to cost little: the picture is drawn small (a third to a half of the box, 640px wide at most) and
// stretched, which suits soft shapes; it runs at 30 frames a second; it stops while the tab is hidden or the canvas
// is not shown; and under "reduce motion" it draws one still frame. Without WebGL, or if the graphics context is
// lost, the canvas is hidden and whatever is behind it (the flat panel colour, the TV's light blobs) shows instead.
//
//   const stop = startAurora(canvas, { ground: '#003B64', speed: 1, strength: 1, onState: (on) => {} });
const FRAG = `precision highp float;
uniform vec2 r; uniform float t; uniform float k; uniform vec3 g0; uniform vec3 g1; uniform vec3 hi;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.02 + vec2(3.1, 1.7); a *= .5; } return s; }
void main(){
  vec2 uv = gl_FragCoord.xy / r; vec2 p = (gl_FragCoord.xy - .5 * r) / r.y;
  vec2 q = vec2(fbm(p * 1.1 + vec2(0., t * .05)), fbm(p * 1.1 + vec2(5.2, -t * .04)));
  float f = fbm(p * 1.3 + q * 1.7 + vec2(t * .02, 0.));
  vec3 c = mix(g0, g1, uv.y);
  c = mix(c, vec3(0., .455, .729), smoothstep(.34, .78, f) * .62 * k);
  c += hi * pow(smoothstep(.56, .92, f), 2.) * .2 * k;
  c *= 1. - .3 * dot(p, p);
  c += (h(gl_FragCoord.xy + fract(t)) - .5) / 128.;
  gl_FragColor = vec4(c, 1.);
}`;
const VERT = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }';

// '#rrggbb' or 'rgb(r, g, b)' to [r, g, b] in 0..1; anything else gives the fallback.
export function rgb(colour, fallback) {
  const s = String(colour || '').trim();
  let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) { const v = parseInt(m[1], 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; }
  m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(s);
  if (m) return [m[1] / 255, m[2] / 255, m[3] / 255];
  return fallback || [0.043, 0.082, 0.125];
}

export function startAurora(canvas, opts = {}) {
  const say = (on) => { try { if (opts.onState) opts.onState(on); } catch (e) { /* the caller's problem */ } };
  const off = () => { canvas.style.display = 'none'; say(false); return () => {}; };
  if (!canvas || !canvas.getContext) return () => {};
  let gl = null;
  try { gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: !!opts.fastOnly }); } catch (e) { gl = null; }
  if (!gl) return off();
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return off();
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ['r', 't', 'k', 'g0', 'g1', 'hi'].forEach((n) => { U[n] = gl.getUniformLocation(pr, n); });

  const ground = rgb(opts.ground), top = opts.top ? rgb(opts.top) : ground.map((v) => Math.min(1, v * 1.25 + 0.02));
  gl.uniform3fv(U.g0, ground); gl.uniform3fv(U.g1, top); gl.uniform3fv(U.hi, rgb(opts.glow, [0.353, 0.722, 0.941]));
  gl.uniform1f(U.k, opts.strength == null ? 1 : opts.strength);

  const speed = opts.speed == null ? 1 : opts.speed, scale = opts.scale || 0.5, gap = 1000 / (opts.fps || 30);
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let raf = 0, t = 40, last = 0, drawn = '', dead = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden || now - last < gap - 2) return;
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) { last = now; return; }                    // not on screen (a phone, or another screen is showing)
    const still = !!(mq && mq.matches) || !!(opts.paused && opts.paused());
    if (!still) t += Math.min(0.1, (now - (last || now)) / 1000) * speed;
    last = now;
    const k = Math.min(scale, 640 / cw), w = Math.max(2, Math.round(cw * k)), h = Math.max(2, Math.round(ch * k));
    if (still && drawn === w + 'x' + h) return;
    drawn = w + 'x' + h;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(U.r, w, h); gl.uniform1f(U.t, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function lost(e) { e.preventDefault(); stop(); canvas.style.display = 'none'; say(false); }
  function stop() { if (dead) return; dead = true; cancelAnimationFrame(raf); canvas.removeEventListener('webglcontextlost', lost); }
  canvas.addEventListener('webglcontextlost', lost);
  canvas.style.display = '';
  say(true);
  // Only tick while the canvas is on screen: after sign-in the panel is hidden and nothing runs at all.
  let io = null;
  if (window.IntersectionObserver) {
    io = new IntersectionObserver((list) => {
      const on = list[list.length - 1].isIntersecting;
      cancelAnimationFrame(raf); raf = 0; last = 0;
      if (on && !dead) raf = requestAnimationFrame(frame);
    });
    io.observe(canvas);
  } else raf = requestAnimationFrame(frame);
  return () => { if (io) io.disconnect(); stop(); };
}

// One switch per device, like the page fallbacks: ?aurora=off turns the moving background off, ?aurora=on brings it back.
export function auroraWanted() {
  try {
    const q = new URLSearchParams(location.search).get('aurora');
    if (q === 'off') localStorage.setItem('hq-aurora', 'off'); else if (q === 'on') localStorage.removeItem('hq-aurora');
    return localStorage.getItem('hq-aurora') !== 'off';
  } catch (e) { return true; }
}
