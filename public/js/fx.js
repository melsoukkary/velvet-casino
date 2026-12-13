// Shared animation engine: particles on one full-screen canvas, time-based tweens, wheel spins.
// Everything is driven by elapsed time (not frame count), so it looks the same at 60, 120 or 144 Hz,
// and tweens finish on time even if the tab was in the background.

// Motion: the player's own choice wins; until they make one, the device setting is used.
const MOTION_KEY = 'vc_motion'; // 'full' | 'reduced'
const mq = matchMedia('(prefers-reduced-motion: reduce)');
const choice = () => { try { return localStorage.getItem(MOTION_KEY); } catch { return null; } };
export const reduced = () => document.documentElement.classList.contains('reduce-motion');
export const deviceReduced = () => mq.matches;
export const motionChosen = () => choice() !== null;
const applyMotion = () => document.documentElement.classList.toggle('reduce-motion', choice() ? choice() === 'reduced' : mq.matches);
export function setMotion(full) { try { localStorage.setItem(MOTION_KEY, full ? 'full' : 'reduced'); } catch { /* private mode */ } applyMotion(); }
mq.addEventListener('change', applyMotion);
applyMotion();
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const pickOf = (a) => a[(Math.random() * a.length) | 0];

export const ease = {
  linear: (k) => k,
  out: (k) => 1 - Math.pow(1 - k, 3),
  outQuint: (k) => 1 - Math.pow(1 - k, 5),
  in: (k) => k * k * k,
  inOut: (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
  back: (k) => { const c = 1.6, x = k - 1; return 1 + (c + 1) * x * x * x + c * x * x; },
};

// Calls fn(easedProgress, rawProgress) every frame, always ends with exactly fn(1, 1).
export function tween(ms, fn, curve = ease.out) {
  return new Promise((resolve) => {
    if (reduced()) { fn(1, 1); resolve(); return; }
    const t0 = performance.now();
    let done = false;
    const end = () => { if (done) return; done = true; clearTimeout(timer); fn(1, 1); resolve(); };
    const timer = setTimeout(end, ms + 80); // background tabs don't get animation frames
    const step = () => {
      if (done) return;
      const k = (performance.now() - t0) / ms;
      if (k >= 1) return end();
      fn(curve(k), k);
      requestAnimationFrame(step);
    };
    step();
  });
}

// Repeats fn every `ms` while `el` is on the page. Returns a stop function.
export function ticker(fn, ms, el) {
  const id = setInterval(() => { if (el && !el.isConnected) clearInterval(id); else fn(); }, ms);
  return () => clearInterval(id);
}

// Spins `el` from one angle to another and calls onTick each time a segment passes the pointer.
export async function spin(el, from, to, ms, { seg = 0, onTick = null, curve = ease.outQuint } = {}) {
  el.style.transition = 'none';
  let last = seg ? Math.floor(from / seg + 0.5) : 0;
  let lastAt = 0;
  await tween(ms, (e, k) => {
    const a = from + (to - from) * e;
    el.style.transform = `rotate(${a}deg)`;
    if (!seg || !onTick || k >= 1 || !el.isConnected) return;
    const n = Math.floor(a / seg + 0.5);
    const now = performance.now();
    if (n !== last && now - lastAt > 45) { lastAt = now; onTick(); }
    last = n;
  }, curve);
}

// Restart a CSS animation class.
export function replay(el, cls, ms = 0) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  if (ms) { clearTimeout(el['_t' + cls]); el['_t' + cls] = setTimeout(() => el.classList.remove(cls), ms); }
}

// -------------------------------- Particles ----------------------------------
const MAX = 900;
let parts = [];
let running = false;
let lastT = 0;
let W = 0, H = 0, dpr = 1;

function fit(c) {
  const d = Math.min(2, devicePixelRatio || 1);
  if (W === innerWidth && H === innerHeight && d === dpr && c.width) return;
  W = innerWidth; H = innerHeight; dpr = d;
  c.width = Math.round(W * d); c.height = Math.round(H * d);
}

function drawPart(g, p) {
  const a = Math.min(1, p.life / p.fade);
  g.globalAlpha = a * (p.alpha ?? 1);
  if (p.kind === 'ring') {
    const k = 1 - p.life / p.max;
    g.strokeStyle = p.c; g.lineWidth = p.w * (1 - k);
    g.beginPath(); g.arc(p.x, p.y, p.r * ease.out(k), 0, TAU); g.stroke();
    return;
  }
  g.save();
  g.translate(p.x, p.y);
  if (p.kind === 'spark') {
    g.rotate(Math.atan2(p.vy, p.vx));
    g.fillStyle = p.c;
    const len = Math.min(26, Math.hypot(p.vx, p.vy) * 0.035) + 2;
    g.fillRect(-len, -p.r / 2, len, p.r);
  } else if (p.kind === 'dot') {
    g.fillStyle = p.c; g.beginPath(); g.arc(0, 0, p.r, 0, TAU); g.fill();
  } else if (p.kind === 'coin') {
    g.rotate(p.rot * 0.3);
    g.scale(Math.max(0.12, Math.abs(Math.cos(p.rot))), 1); // tumbling in 3D
    g.fillStyle = '#b7791f'; g.beginPath(); g.arc(0, 0, p.r, 0, TAU); g.fill();
    g.fillStyle = '#f5c542'; g.beginPath(); g.arc(0, 0, p.r * 0.84, 0, TAU); g.fill();
    g.fillStyle = '#fff2b3'; g.beginPath(); g.arc(-p.r * 0.25, -p.r * 0.25, p.r * 0.3, 0, TAU); g.fill();
  } else if (p.kind === 'shard') {
    g.rotate(p.rot); g.fillStyle = p.c;
    g.beginPath(); g.moveTo(-p.r, p.r * 0.7); g.lineTo(p.r * 0.9, p.r * 0.4); g.lineTo(0, -p.r); g.closePath(); g.fill();
  } else { // confetti paper
    g.rotate(p.rot); g.scale(1, Math.cos(p.rot * 1.7));
    g.fillStyle = p.c; g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
  }
  g.restore();
}

function loop(now) {
  const c = document.getElementById('fx');
  const g = c.getContext('2d');
  fit(c);
  const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
  lastT = now;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  for (const p of parts) {
    if (p.wait > 0) { p.wait -= dt; continue; }
    p.life -= dt;
    if (p.kind !== 'ring') {
      if (p.to) { // homing (coins flying to the balance)
        const k = 1 - Math.max(0, p.life) / p.max, e = ease.inOut(k);
        p.x = p.x0 + (p.to.x - p.x0) * e + p.bx * Math.sin(Math.PI * k);
        p.y = p.y0 + (p.to.y - p.y0) * e + p.by * Math.sin(Math.PI * k);
      } else {
        p.vy += p.gravity * dt;
        const d = Math.exp(-p.drag * dt);
        p.vx *= d; p.vy *= d;
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      p.rot += p.vr * dt;
    }
    if (p.life > 0) drawPart(g, p);
  }
  g.globalAlpha = 1;
  parts = parts.filter((p) => p.life > 0 && p.y < H + 60);
  if (parts.length) requestAnimationFrame(loop);
  else { running = false; g.clearRect(0, 0, W, H); }
}
function add(list) {
  if (reduced() || document.hidden || !document.getElementById('fx')) return;
  parts.push(...list);
  if (parts.length > MAX) parts.splice(0, parts.length - MAX);
  if (!running) { running = true; lastT = performance.now(); requestAnimationFrame(loop); }
}

export function centerOf(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
}

export const GOLD = ['#fff2b3', '#f5c542', '#d99a1e', '#ffffff'];
export const FIRE = ['#fff7d6', '#fde047', '#fb923c', '#ef4444', '#7f1d1d'];

// Burst of particles at a point. `angle`/`spread` in radians (default: every direction).
export function burst(x, y, { n = 24, colors = GOLD, speed = 320, size = 4, gravity = 600, drag = 1.6, life = 0.9, kind = 'spark', angle = 0, spread = TAU, wait = 0 } = {}) {
  add(Array.from({ length: n }, () => {
    const a = angle + (Math.random() - 0.5) * spread;
    const v = speed * rnd(0.35, 1);
    const l = life * rnd(0.6, 1.1);
    return { kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity, drag, r: size * rnd(0.6, 1.3), c: pickOf(colors), rot: rnd(0, TAU), vr: rnd(-9, 9), life: l, max: l, fade: l * 0.5, wait };
  }));
}
export function ring(x, y, { color = '#f5c542', r = 90, w = 6, life = 0.5, wait = 0 } = {}) {
  add([{ kind: 'ring', x, y, r, w, c: color, life, max: life, fade: life, wait }]);
}
// Same as burst + ring, centred on an element. Does nothing once the element has left the page.
export function pop(el, { color = null, r = null, ...opts } = {}) {
  if (!el || !el.isConnected) return;
  const p = centerOf(el);
  burst(p.x, p.y, opts);
  if (color) ring(p.x, p.y, { color, r: r || Math.max(p.w, p.h) * 0.9 });
}
export function explode(el, scale = 1) {
  if (!el || !el.isConnected) return;
  const p = centerOf(el);
  burst(p.x, p.y, { n: 46, colors: FIRE, speed: 620 * scale, size: 5, life: 0.8, gravity: 300, drag: 2.4 });
  burst(p.x, p.y, { n: 16, colors: ['#57534e', '#78716c', '#44403c'], speed: 220 * scale, size: 13 * scale, life: 0.9, gravity: -120, drag: 2.5, kind: 'dot' });
  ring(p.x, p.y, { color: '#fb923c', r: 150 * scale, w: 12, life: 0.45 });
  ring(p.x, p.y, { color: '#fff7d6', r: 90 * scale, w: 6, life: 0.3 });
}

export function confetti(amount = 120) {
  const colors = ['#f5c542', '#c2334f', '#f2566b', '#fde68a', '#1f8a9c', '#fff3dc', '#ffffff'];
  // Two cannons from the bottom corners plus a pop in the middle.
  const side = Math.round(amount * 0.35);
  const o = { colors, size: 5.5, gravity: 900, drag: 1.1, life: 2.4, kind: 'paper', spread: 0.8 };
  burst(0, innerHeight * 0.9, { ...o, n: side, speed: 1250, angle: -1.05 });
  burst(innerWidth, innerHeight * 0.9, { ...o, n: side, speed: 1250, angle: -Math.PI + 1.05 });
  burst(innerWidth / 2, innerHeight * 0.42, { ...o, n: amount - side * 2, speed: 780, angle: -Math.PI / 2, spread: 2.6 });
}

// Coins shooting up from the bottom and raining down again.
export function coinFountain(n = 60, seconds = 1.2) {
  for (let i = 0; i < n; i++) {
    burst(innerWidth * rnd(0.12, 0.88), innerHeight + 20, { n: 1, kind: 'coin', size: rnd(9, 17), speed: rnd(1100, 1750), angle: -Math.PI / 2, spread: 0.35, gravity: 1500, drag: 0.25, life: 2.8, wait: (i / n) * seconds });
  }
}

// Coins fly from an element (or point) into the balance in the nav bar.
export function coinsToBalance(from, n = 8) {
  const box = document.getElementById('balance');
  if (!box || !from || !from.isConnected) return;
  const a = centerOf(from), b = centerOf(box);
  add(Array.from({ length: n }, (_, i) => {
    const x0 = a.x + rnd(-50, 50), y0 = a.y + rnd(-30, 30), life = rnd(0.6, 0.85);
    return { kind: 'coin', x: x0, y: y0, x0, y0, to: { x: b.x - b.w / 2 + 20, y: b.y }, bx: rnd(-140, 140), by: rnd(20, 120), rot: rnd(0, TAU), vr: rnd(8, 16), r: rnd(8, 11), life, max: life, fade: 0.08, wait: i * 0.045 };
  }));
}
