// The crash flight: the rocket leaves the city at night, climbs through the clouds and ends up
// in deep space, with the rising curve behind it. The scenery depends only on the multiplier.
// Shared by Crash and Live Crash. Call draw() every frame; it keeps its own clock.
import { reduced } from './fx.js';
import { spriteCanvas } from './sprites.js';

const TAU = Math.PI * 2;
const COLORS = { run: '#ffd166', crash: '#ff5a4f', cash: '#4ade80' };
// Sky colours [top, bottom] at each stage of the climb, by log2 of the multiplier.
const SKY = [
  [0, [26, 14, 46], [120, 44, 62]],
  [0.8, [22, 20, 66], [86, 58, 112]],
  [1.8, [10, 12, 44], [34, 44, 104]],
  [3, [6, 6, 22], [24, 14, 58]],
  [5, [8, 3, 20], [58, 10, 60]],
];
const lerp = (a, b, k) => a + (b - a) * k;
function sky(level) {
  let i = 0;
  while (i < SKY.length - 2 && level > SKY[i + 1][0]) i++;
  const a = SKY[i], b = SKY[i + 1], k = Math.min(1, Math.max(0, (level - a[0]) / (b[0] - a[0])));
  return [1, 2].map((j) => `rgb(${a[j].map((v, n) => Math.round(lerp(v, b[j][n], k))).join(',')})`);
}

export function makeGraph(canvas, K) {
  const g = canvas.getContext('2d');
  const rocket = spriteCanvas('rocket', 192);
  const stars = Array.from({ length: 130 }, () => ({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8, p: Math.random() * TAU }));
  const clouds = Array.from({ length: 9 }, (_, i) => ({ x: Math.random(), y: i / 9, s: 0.5 + Math.random() * 0.9 }));
  const city = Array.from({ length: 34 }, (_, i) => ({ h: 0.06 + Math.random() * 0.15, lit: Array.from({ length: 12 }, () => Math.random() > 0.55), tall: i % 7 === 3 }));
  // One soft cloud, drawn once and stamped many times.
  const puff = document.createElement('canvas'); puff.width = 256; puff.height = 128;
  { const p = puff.getContext('2d'); for (const [x, y, r] of [[70, 76, 44], [120, 58, 54], [176, 74, 46], [220, 86, 28], [34, 88, 26]]) { const q = p.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,225,235,.55)'); q.addColorStop(1, 'rgba(255,225,235,0)'); p.fillStyle = q; p.beginPath(); p.arc(x, y, r, 0, TAU); p.fill(); } }
  let W = 0, H = 0;
  let parts = [], boomed = false;
  let last = performance.now();
  let lastPhase = '', phaseAt = 0, emit = 0, level = 0, travel = 0;

  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function planet(x, y, r, c1, c2, ringColor) {
    const q = g.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    q.addColorStop(0, c1); q.addColorStop(1, c2);
    if (ringColor) { g.save(); g.translate(x, y); g.rotate(-0.35); g.strokeStyle = ringColor; g.lineWidth = r * 0.16; g.beginPath(); g.ellipse(0, 0, r * 1.75, r * 0.42, 0, Math.PI, TAU); g.stroke(); g.restore(); }
    g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    if (ringColor) { g.save(); g.translate(x, y); g.rotate(-0.35); g.strokeStyle = ringColor; g.lineWidth = r * 0.16; g.beginPath(); g.ellipse(0, 0, r * 1.75, r * 0.42, 0, 0, Math.PI); g.stroke(); g.restore(); }
  }

  function scenery(now, dt, speed) {
    const [top, bottom] = sky(level);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, top); bg.addColorStop(1, bottom);
    g.fillStyle = bg; g.fillRect(-20, -20, W + 40, H + 40);
    // Nebula glow, only far out.
    const deep = Math.min(1, Math.max(0, (level - 2.4) / 1.6));
    if (deep > 0) {
      for (const [x, y, r, c] of [[0.25, 0.35, 0.5, '236,72,153'], [0.78, 0.6, 0.55, '99,102,241'], [0.6, 0.15, 0.35, '245,158,11']]) {
        const q = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * W);
        q.addColorStop(0, `rgba(${c},${0.2 * deep})`); q.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = q; g.fillRect(0, 0, W, H);
      }
    }
    // Stars: more of them the higher it gets, stretching into streaks with speed.
    g.strokeStyle = '#fff'; g.lineCap = 'round';
    const bright = 0.35 + Math.min(1, level / 2) * 0.65;
    for (const s of stars) {
      s.x -= speed * s.z * dt * 0.8; s.y += speed * s.z * dt * 0.5;
      if (s.x < 0) { s.x += 1; s.y = Math.random(); }
      if (s.y > 1) { s.y -= 1; s.x = Math.random(); }
      const len = speed * s.z * 30;
      g.globalAlpha = bright * s.z * (0.65 + 0.35 * Math.sin(now / 500 + s.p)); g.lineWidth = s.z * 2;
      g.beginPath(); g.moveTo(s.x * W, s.y * H); g.lineTo(s.x * W + len + 0.1, s.y * H - len * 0.62); g.stroke();
    }
    g.globalAlpha = 1;
    // Moon and planets slide past as the multiplier passes them.
    const pass = (at, span, fn) => { const k = (level - at) / span; if (k > -0.6 && k < 1.6) fn(k); };
    pass(0.3, 1.8, (k) => planet(W * (0.86 - k * 0.12), H * (0.1 + k * 0.5), H * 0.085, '#fffbe8', '#cdb892'));
    pass(2, 1.8, (k) => planet(W * (0.2 - k * 0.08), H * (-0.1 + k * 0.75), H * 0.13, '#ffb27a', '#7c2440', 'rgba(255,214,150,.65)'));
    pass(3.6, 2, (k) => planet(W * (0.8 - k * 0.1), H * (-0.15 + k * 0.8), H * 0.18, '#7df0e0', '#123c74'));
    // Clouds around 1.3x to 3x.
    const cl = Math.max(0, 1 - Math.abs(level - 0.85) / 0.95);
    if (cl > 0) for (const c of clouds) {
      c.y += (speed * 0.42 + 0.004) * dt * c.s; c.x -= speed * 0.22 * dt;
      if (c.y > 1.15) { c.y = -0.2; c.x = Math.random(); }
      g.globalAlpha = cl * 0.55; const w = W * 0.42 * c.s; g.drawImage(puff, ((c.x + 1.2) % 1.2) * W - w * 0.6, c.y * H - w * 0.25, w, w / 2);
    }
    g.globalAlpha = 1;
    // The city falls away after launch.
    const sink = level * H * 0.62;
    if (sink < H * 0.4) {
      const bw = W / city.length;
      city.forEach((b, i) => {
        const h = (b.h + (b.tall ? 0.08 : 0)) * H, x = i * bw, y = H - h + sink;
        g.fillStyle = '#170a1c'; g.fillRect(x, y, bw + 1, h + 4);
        g.fillStyle = '#ffcf7a';
        for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) if (b.lit[r * 3 + c] && 8 + r * 11 < h - 4) { g.globalAlpha = 0.5; g.fillRect(x + 4 + c * ((bw - 8) / 3), y + 8 + r * 11, 2.6, 4); }
        g.globalAlpha = 1;
      });
    }
  }

  // phase: 'idle' | 'run' | 'crash' | 'cash'. mult = value at the tip of the curve.
  function draw(phase, mult = 1) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize();
    if (!W || !H) return;
    const calm = reduced();
    if (phase !== lastPhase) { lastPhase = phase; phaseAt = now; if (phase === 'idle' || phase === 'run') { parts = []; boomed = false; } }
    const since = (now - phaseAt) / 1000;
    const lg = Math.log(Math.max(1, mult));
    const elapsed = phase === 'idle' ? 0 : lg / K;
    const speed = calm || phase === 'crash' ? 0 : phase === 'run' ? 0.08 + Math.min(1.1, lg * 0.3) : 0.012;
    // Ease back down to the city between rounds instead of cutting.
    const want = phase === 'idle' ? 0 : lg / Math.LN2;
    level = calm ? want : level + (want - level) * Math.min(1, dt * (phase === 'idle' ? 2.4 : 8));
    travel += speed * dt;

    g.save();
    if (phase === 'crash' && since < 0.5 && !calm) { const p = (1 - since / 0.5) * 16; g.translate((Math.random() - 0.5) * p, (Math.random() - 0.5) * p); }
    scenery(now, dt, speed);

    const maxT = Math.max(10000, elapsed * 1.15);
    const maxM = Math.max(2, mult * 1.2);
    const X = (t) => 50 + (t / maxT) * (W - 120);
    const Y = (m) => H - 34 - ((m - 1) / (maxM - 1)) * (H - 100);
    g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '600 11px system-ui';
    // A "nice" step keeps the grid readable at any multiplier.
    const raw = (maxM - 1) / 5, pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const stepM = [1, 2, 5, 10].map((k) => k * pow).find((v) => v >= raw);
    for (let i = 0, m = 1; m <= maxM && i < 12; i++, m = 1 + i * stepM) { g.beginPath(); g.moveTo(50, Y(m)); g.lineTo(W - 20, Y(m)); g.stroke(); g.fillText((stepM < 1 ? m.toFixed(1) : Math.round(m)) + 'x', 12, Y(m) + 4); }

    const color = COLORS[phase] || COLORS.run;
    const tx = phase === 'idle' ? X(0) + 16 : X(elapsed), ty = phase === 'idle' ? H - 62 + (calm ? 0 : Math.sin(now / 500) * 2) : Y(mult);
    let ang = -Math.PI / 2;
    if (phase !== 'idle') {
      g.beginPath(); g.moveTo(X(0), Y(1));
      for (let i = 1; i <= 80; i++) { const t = (elapsed * i) / 80; g.lineTo(X(t), Y(Math.exp(K * t))); }
      // Glow without shadowBlur: wide translucent strokes under a bright core.
      g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = color;
      g.globalAlpha = 0.1; g.lineWidth = 26; g.stroke();
      g.globalAlpha = 0.22; g.lineWidth = 12; g.stroke();
      g.globalAlpha = 1; g.lineWidth = 5; g.stroke();
      g.strokeStyle = '#fff'; g.globalAlpha = 0.75; g.lineWidth = 1.6; g.stroke(); g.globalAlpha = 1;
      g.lineTo(tx, Y(1)); g.closePath();
      const fill = g.createLinearGradient(0, ty, 0, H);
      fill.addColorStop(0, color + '66'); fill.addColorStop(1, color + '00');
      g.fillStyle = fill; g.fill();
      ang = Math.atan2(Y(Math.exp(K * (elapsed + 100))) - ty, X(elapsed + 100) - tx);
    }

    if (phase === 'run' && !calm) {
      emit += dt * (110 + Math.min(120, lg * 50));
      while (emit > 1) {
        emit--;
        const a = ang + Math.PI + (Math.random() - 0.5) * 0.55, v = 90 + Math.random() * 190, smoke = Math.random() < 0.35;
        parts.push({ x: tx - Math.cos(ang) * 24, y: ty - Math.sin(ang) * 24, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: smoke ? 1.1 : 0.45, max: smoke ? 1.1 : 0.45, r: smoke ? 7 : 2.5 + Math.random() * 4.5, hue: 50 - Math.random() * 34, smoke });
      }
    }
    if (phase === 'crash' && since < 0.1 && !boomed && !calm) {
      boomed = true;
      for (let i = 0; i < 130; i++) { const a = Math.random() * TAU, v = 60 + Math.random() * 560, l = 0.5 + Math.random() * 1.1, smoke = i % 4 === 0; parts.push({ x: tx, y: ty, vx: Math.cos(a) * v * (smoke ? 0.4 : 1), vy: Math.sin(a) * v * (smoke ? 0.4 : 1), life: l, max: l, r: smoke ? 16 : 2 + Math.random() * 6, hue: Math.random() * 50, smoke }); }
    }
    for (const p of parts) {
      p.life -= dt; if (p.life <= 0) continue;
      p.vx *= Math.exp(-2.2 * dt); p.vy = p.vy * Math.exp(-2.2 * dt) + (p.smoke ? -10 : 60) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const k = p.life / p.max;
      if (p.smoke) { g.globalAlpha = k * 0.2; g.fillStyle = '#e9d8e4'; g.beginPath(); g.arc(p.x, p.y, p.r * (1.8 - k), 0, TAU); g.fill(); } else {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = k; g.fillStyle = `hsl(${p.hue} 100% ${42 + k * 30}%)`;
        g.beginPath(); g.arc(p.x, p.y, p.r * k + 0.4, 0, TAU); g.fill();
        g.globalCompositeOperation = 'source-over';
      }
    }
    g.globalAlpha = 1;
    parts = parts.filter((p) => p.life > 0);

    if (phase === 'crash') {
      if (since < 0.8 && !calm) {
        const k = 1 - since / 0.8;
        if (since < 0.14) { g.globalAlpha = 0.55 * (1 - since / 0.14); g.fillStyle = '#fff3d0'; g.fillRect(-20, -20, W + 40, H + 40); }
        for (const [sp, c] of [[330, '#fff1c4'], [210, '#ff9b45']]) { g.globalAlpha = k * 0.9; g.strokeStyle = c; g.lineWidth = 12 * k; g.beginPath(); g.arc(tx, ty, 14 + since * sp, 0, TAU); g.stroke(); }
        g.globalAlpha = 1;
      }
    } else if (rocket.ready) {
      const size = Math.max(54, Math.min(84, W * 0.1));
      g.save();
      g.translate(tx, ty);
      const halo = g.createRadialGradient(0, 0, 0, 0, 0, size);
      halo.addColorStop(0, 'rgba(255,209,102,.5)'); halo.addColorStop(1, 'rgba(255,209,102,0)');
      if (phase === 'run') { g.fillStyle = halo; g.fillRect(-size, -size, size * 2, size * 2); }
      g.rotate(ang + Math.PI / 2 + (phase === 'run' && !calm ? Math.sin(now / 50) * 0.035 : 0));
      g.drawImage(rocket, -size / 2, -size / 2, size, size);
      g.restore();
    }
    g.restore();
  }
  return { resize, draw };
}
